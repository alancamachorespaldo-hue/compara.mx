/**
 * sync-respuestas.mjs — contesta por escrito, en cada página de categoría, la pregunta con
 * la que la gente llega: «¿cuánto cuesta esto y qué cambia entre lo barato y lo caro?».
 *
 * POR QUÉ EXISTE (2-dic-2026). Las páginas que más visitas de IA reciben son listas de
 * productos: /suplementos/proteina/ (84 usuarios en 28 días), /suplementos/creatina/ (57),
 * /electrodomesticos/cafeteras/ (34). Ninguna tiene una sola frase que conteste nada. Un
 * modelo de lenguaje no puede citar una cuadrícula de tarjetas, pero sí un párrafo con
 * cifras. Esto escribe ese párrafo —y lo mete en el FAQPage del JSON-LD, que es el formato
 * que citan— en las 28 categorías de una vez, y lo mantiene al día solo.
 *
 * LO QUE DICE sale todo de merged-admin.json, de los productos que de verdad se pueden
 * comprar hoy (activos, sin pausa, con enlace y con precio):
 *   · cuántos seguimos y entre qué precios,
 *   · la mediana, que es la cifra que contesta «¿cuánto cuesta?» mejor que el promedio
 *     (un refrigerador de $138,539 arrastra el promedio y no representa a nadie),
 *   · qué característica cambia con el precio: se compara el tercio más barato con el más
 *     caro en la característica que manda en esa categoría (la capacidad en una freidora,
 *     las pulgadas en una tele, el tipo en una cafetera),
 *   · y las marcas con más modelos.
 *
 * NO INVENTA NADA Y SE CALLA CUANDO NO SABE: la frase de la característica solo sale si el
 * dato está en al menos el 60 % del catálogo y si los dos tercios de verdad difieren. Los
 * valores fuera de rango se descartan antes de la mediana, porque un «refrigerador de 4 L»
 * es un frigobar mal clasificado y una cifra absurda en la página cuesta más que el dato.
 *
 * Uso:  node scripts/sync-respuestas.mjs [--aplicar] [--categoria=a,b] [--min=12]
 * Corre a diario en precios-por-link.yml, antes de sync-verificado.mjs.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { entradas, paginasDe } from './categorias.js';
import { nombresDe } from './_nombres.js';
import { esAccesorio } from './_accesorios.js';
import { articuloSingular, articuloPlural, soloPlural } from './_articulos.js';
import { ponerFaqLd } from './_faq-ld.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const BASE = JSON.parse(readFileSync(path.join(DIR, 'merged-admin.json'), 'utf8'));
const REPORTE = path.join(DIR, 'respuestas-report.json');

const args = process.argv.slice(2);
const val = (n) => args.find(a => a.startsWith(`--${n}=`))?.split('=')[1];
const APLICAR = args.includes('--aplicar');
const MIN = Number(val('min') || 12);          // catálogo mínimo para publicar cifras
const SOLO = (val('categoria') || '').split(',').filter(Boolean);
const VER = args.includes('--texto');   // imprime el texto y no toca nada
const COBERTURA = 0.6;                          // mínimo del catálogo con el dato

/* ── Qué característica manda en cada categoría ───────────────────────────
   Es una decisión editorial, una por categoría, y por eso está escrita y no deducida: la
   clave con más cobertura no es la que explica el precio (en laptops el 100 % tiene
   `resolucion`, y lo que mueve el precio es la RAM). `rango` descarta valores imposibles
   antes de calcular; `planas` marca las categorías que guardan las características como
   campos del producto y no dentro de `especs`. */
const CLAVE = {
  laptops:                 { spec: 'ram', nombre: 'la memoria RAM', unidad: ' GB', rango: [2, 256] },
  freidoras:               { spec: 'capacidad', nombre: 'la capacidad', unidad: ' L', rango: [1, 30] },
  microondas:              { spec: 'capacidad', nombre: 'la capacidad', unidad: ' L', rango: [10, 60], planas: true },
  cafeteras:               { spec: 'tipo', nombre: 'el tipo de cafetera' },
  estufas:                 { spec: 'quemadores', nombre: 'el número de quemadores', unidad: [' quemador', ' quemadores'], rango: [1, 8] },
  refrigeradores:          { spec: 'capacidadL', nombre: 'la capacidad', unidad: ' L', rango: [2, 900], planas: true },
  lavadoras:               { spec: 'capacidadKg', nombre: 'la capacidad', unidad: ' kg', rango: [3, 30], planas: true },
  // ollas sin característica: unas se miden en litros, otras en tazas y varias fichas traen cuartos de galón
  motos:                   { spec: 'cilindrada', nombre: 'la cilindrada', unidad: ' cc', rango: [50, 700] },
  hogar_sillas:            { spec: 'pesoMaxKg', nombre: 'el peso que aguanta', unidad: ' kg', rango: [60, 250] },
  hogar_comedores:         { spec: 'sillas', nombre: 'el número de sillas', unidad: ' sillas', rango: [2, 12] },
  lego:                    { spec: 'piezas', nombre: 'el número de piezas', unidad: ' piezas', rango: [10, 12000] },
  proteina:                { spec: 'contenidoGramos', nombre: 'el tamaño del bote', unidad: ' g', rango: [100, 6000] },
  creatina:                { spec: 'contenidoGramos', nombre: 'el tamaño del bote', unidad: ' g', rango: [30, 3000] },
  omega3:                  { spec: 'porciones', nombre: 'las porciones por envase', unidad: [' porción', ' porciones'], rango: [10, 800] },
  magnesio:                { spec: 'porciones', nombre: 'las porciones por envase', unidad: [' porción', ' porciones'], rango: [10, 800] },
  complejo_b:              { spec: 'porciones', nombre: 'las porciones por envase', unidad: [' porción', ' porciones'], rango: [10, 800] },
  vitamina_d:              { spec: 'porciones', nombre: 'las porciones por envase', unidad: [' porción', ' porciones'], rango: [10, 800] },
  videojuegos_consolas:    { spec: 'almacenamiento', nombre: 'el almacenamiento', unidad: ' GB', rango: [8, 4096] },
  videojuegos_controles:   { spec: 'inalambrico', nombre: 'la conexión inalámbrica', bool: 'la tiene' },
  videojuegos_juegos:      { spec: 'plataforma', nombre: 'la consola' },
  // bocinas sin característica: la potencia del mismo Echo Dot viene con 15, 20 o 3 W según la ficha
  tecnologia_audifonos:    { spec: 'cancelacionRuido', nombre: 'la cancelación de ruido', bool: 'la trae' },
  tecnologia_smartwatches: { spec: 'gps', nombre: 'el GPS', bool: 'lo trae' },
  tecnologia_camaras:      { spec: 'mp', nombre: 'la resolución', unidad: ' MP', rango: [1, 12] },
  streaming:               { spec: 'resolucion', nombre: 'la resolución' },
  televisiones:            { spec: 'pulgadas', nombre: 'el tamaño de pantalla', unidad: '"', rango: [19, 110], planas: true },
  bicis:                   { spec: 'motor', nombre: 'la potencia del motor', unidad: ' W', rango: [100, 3000] },
  bicisMontana:            { spec: 'velocidades', nombre: 'el número de velocidades', unidad: [' velocidad', ' velocidades'], rango: [1, 36] },
  bicisGravelRuta:         { spec: 'velocidades', nombre: 'el número de velocidades', unidad: [' velocidad', ' velocidades'], rango: [1, 36] },
  // salas sin característica: «cuerpos» son lugares en unas fichas y piezas en otras
  celulares_android:       { spec: 'almacenamiento', nombre: 'el almacenamiento', unidad: ' GB', rango: [16, 2048] },
  celulares_iphone:        { spec: 'almacenamiento', nombre: 'el almacenamiento', unidad: ' GB', rango: [32, 2048] },
};

/* ── utilidades ──────────────────────────────────────────────────────────── */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pesos = (n) => '$' + Math.round(n).toLocaleString('es-MX');
const vendible = (p) => p && p.activo !== false && !p._eliminado && !p.pausaML && p.linkML && p.precioML > 0;
const mediana = (xs) => { const a = xs.slice().sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };

/** Número de un valor de ficha: 7.5, "7.5 L", "1,700 W", "1 TB SSD" (→ 1024). */
function aNumero(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const tb = /([\d.,]+)\s*TB/i.exec(v);
  if (tb) return Math.round(parseFloat(tb[1].replace(/,/g, '')) * 1024);
  const m = /([\d]+(?:[.,]\d+)?)/.exec(v.replace(/,(?=\d{3}\b)/g, ''));
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Cómo se ve un número en el texto: sin decimales de más y con su unidad. */
const conUnidad = (n, u) => {
  const x = Math.round(n * 10) / 10;
  const suf = Array.isArray(u) ? (x === 1 ? u[0] : u[1]) : (u || '');
  return x.toLocaleString('es-MX') + suf;
};

/** El valor más repetido de una lista de textos. */
function moda(vals) {
  const c = {};
  for (const v of vals) c[v] = (c[v] || 0) + 1;
  const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : null;
}

/**
 * La frase de «qué cambia con el precio»: compara el tercio más barato con el más caro.
 * Devuelve null si el dato no alcanza la cobertura mínima o si los dos tercios dicen lo mismo
 * (que también es un hecho, pero no uno que valga la pena escribir).
 */
/** «es la capacidad» / «son las porciones por envase»: el verbo lo manda el nombre. */
function esSon(nombre) { return /^(las|los) /.test(nombre) ? 'son' : 'es'; }

function contraste(lista, conf, plural, art) {
  if (!conf) return null;
  const cambia = `Lo que más cambia con el precio ${esSon(conf.nombre)} ${conf.nombre}`;
  const leer = (p) => (conf.planas ? p[conf.spec] : (p.especs || {})[conf.spec]);
  const con = lista.filter(p => { const v = leer(p); return v != null && v !== ''; });
  if (con.length / lista.length < COBERTURA) return null;

  const orden = con.slice().sort((a, b) => a.precioML - b.precioML);
  const t = Math.max(1, Math.floor(orden.length / 3));
  const baratos = orden.slice(0, t), caros = orden.slice(-t);

  if (conf.unidad != null) {
    const nums = (arr) => arr.map(p => aNumero(leer(p)))
      .filter(n => n != null && (!conf.rango || (n >= conf.rango[0] && n <= conf.rango[1])));
    const b = nums(baratos), c = nums(caros);
    if (b.length < 3 || c.length < 3) return null;
    const mb = mediana(b), mc = mediana(c);
    if (!mb || !mc || mc <= mb || (mc - mb) / mc < 0.1) return null;
    return `${cambia}: en el tercio más barato lo normal son `
      + `<strong>${conUnidad(mb, conf.unidad)}</strong> y en el más caro, <strong>${conUnidad(mc, conf.unidad)}</strong>.`;
  }

  const mb = moda(baratos.map(p => String(leer(p)).trim()));
  const mc = moda(caros.map(p => String(leer(p)).trim()));
  if (!mb || !mc || mb === mc) return null;
  if (conf.bool) {
    // «domina No … domina Sí» es una tabla leída en voz alta, no una respuesta.
    const si = /^(s[ií]|true|1)$/i.test(mc);
    if (!si) return null;
    return `${cambia}: la mayoría de ${art} más barat${art === 'las' ? 'a' : 'o'}s no ${conf.bool} y la mayoría de ${art} más car${art === 'las' ? 'a' : 'o'}s sí.`;
  }
  return `${cambia}: entre ${art} más barat${art === 'las' ? 'a' : 'o'}s `
    + `domina <strong>${esc(mb)}</strong> y entre ${art} más car${art === 'las' ? 'a' : 'o'}s, <strong>${esc(mc)}</strong>.`;
}

/** Las marcas con más modelos, que es lo que contesta «¿de qué marcas hay?». */
function frasesMarcas(lista, art) {
  const c = {};
  for (const p of lista) {
    const m = String(p.marca || '').trim();
    if (!m || m.length < 2) continue;
    const n = /[A-ZÁÉÍÓÚÑ]/.test(m) ? m : m[0].toUpperCase() + m.slice(1);
    c[n] = (c[n] || 0) + 1;
  }
  const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 3).filter(([, n]) => n >= 2);
  if (top.length < 2) return null;
  return `Las marcas con más modelos son ${top.map(([m, n]) => `${esc(m)} (${n})`).join(', ').replace(/, ([^,]*)$/, ' y $1')}.`;
}

/* ── el bloque ───────────────────────────────────────────────────────────── */
const INI = '<!-- cmx-resp:start (lo escribe scripts/sync-respuestas.mjs; no editar a mano) -->';
const FIN = '<!-- cmx-resp:end -->';
const reBloque = /[ \t]*<!-- cmx-resp:start[\s\S]*?<!-- cmx-resp:end -->/;

function pregunta(clave, nombres) {
  const [uno, muchos] = nombres;
  // «unos audífono» no: si la categoría solo se nombra en plural, el nombre también va en plural.
  const plural = soloPlural(clave);
  return `¿Cuánto ${plural ? 'cuestan' : 'cuesta'} ${articuloSingular(clave, muchos)} ${plural ? muchos : uno} en México?`;
}

function parrafo(st) {
  const p = [];
  p.push(`Hoy seguimos <strong>${st.n} ${esc(st.muchos)}</strong> en Mercado Libre, de `
    + `<strong>${pesos(st.min)}</strong> a <strong>${pesos(st.max)}</strong>. `
    + `La mitad cuesta menos de <strong>${pesos(st.mediana)}</strong>.`);
  if (st.contraste) p.push(st.contraste);
  if (st.marcas) p.push(st.marcas);
  p.push(`Son precios de hoy de la publicación a la que lleva nuestro enlace; los revisamos todos los días.`);
  return p.join(' ');
}

function bloqueHtml(clave, st, nombres, sangria) {
  return `${sangria}${INI}
${sangria}<section class="cmx-histxt cmx-resp" aria-labelledby="cmx-resp-h">
${sangria}  <h2 id="cmx-resp-h">${esc(pregunta(clave, nombres))}</h2>
${sangria}  <p>${parrafo(st)}</p>
${sangria}</section>
${sangria}${FIN}`;
}

const textoPlano = (html) => html.replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/* ── por categoría ───────────────────────────────────────────────────────── */
const res = { fecha: new Date().toISOString().slice(0, 10), aplicado: APLICAR, paginas: [], sin: [] };

for (const [clave, cfg] of entradas()) {
  if (SOLO.length && !SOLO.includes(clave)) continue;
  const lista = (BASE[clave] || []).filter(vendible).filter((p) => !esAccesorio(clave, p.nombre));
  if (lista.length < MIN) { res.sin.push({ clave, motivo: `solo ${lista.length} producto(s) vendibles` }); continue; }

  const precios = lista.map(p => p.precioML).sort((a, b) => a - b);
  const nombres = nombresDe(clave, cfg.titulo);
  const art = articuloPlural(clave, nombres[1]);
  const st = {
    n: lista.length, muchos: nombres[1],
    min: precios[0], max: precios[precios.length - 1], mediana: mediana(precios),
    contraste: contraste(lista, CLAVE[clave], nombres[1], art),
    marcas: frasesMarcas(lista, art),
  };

  if (VER) { console.log(`\n### ${clave}\n${pregunta(clave, nombres)}\n${textoPlano(parrafo(st))}`); continue; }

  for (const pag of paginasDe(clave) || []) {
    const abs = path.join(RAIZ, pag.file);
    if (!existsSync(abs)) { res.sin.push({ clave, motivo: 'no existe ' + pag.file }); continue; }
    const html = readFileSync(abs, 'utf8');

    let nuevo;
    const ya = html.match(reBloque);
    if (ya) {
      const sangria = (ya[0].match(/^[ \t]*/) || [''])[0];
      nuevo = html.replace(reBloque, bloqueHtml(clave, st, nombres, sangria).replace(/\n/g, html.includes('\r\n') ? '\r\n' : '\n'));
    } else {
      // Va JUSTO ENCIMA del bloque del histórico, para que las dos preguntas se lean
      // seguidas: «cuánto cuesta» y «cuándo baja». Si esa página todavía no lo tiene, se
      // usan los mismos anclajes que usa aquel.
      const anclas = [/([ \t]*)<!-- cmx-histxt:start/, /([ \t]*)<div class="cl-below-main">/,
        /([ \t]*)<!-- cmx-related:start -->/, /([ \t]*)<!-- cmx-footer:start -->/];
      const m = anclas.map(rx => html.match(rx)).find(Boolean);
      if (!m) { res.sin.push({ clave, motivo: 'sin sitio en ' + pag.file }); continue; }
      const i = html.indexOf(m[0]);
      const eol = html.startsWith('\r\n', i) ? '\r\n' : (html.includes('\r\n') ? '\r\n' : '\n');
      const dentro = m[0].includes('cl-below-main');
      const sangria = m[1] + (dentro ? '  ' : '');
      const bloque = bloqueHtml(clave, st, nombres, sangria).replace(/\n/g, eol);
      nuevo = dentro
        ? html.slice(0, i + m[0].length) + eol + bloque + html.slice(i + m[0].length)
        : html.slice(0, i) + bloque + eol + html.slice(i);
    }

    const conFaq = ponerFaqLd(nuevo, pregunta(clave, nombres), textoPlano(parrafo(st)));
    const final = conFaq ?? nuevo;

    if (final !== html) {
      res.paginas.push({ archivo: pag.file, clave, n: st.n, conContraste: !!st.contraste, faq: !!conFaq });
      if (APLICAR) writeFileSync(abs, final);
    }
  }
}

console.log(`${APLICAR ? 'Escritas' : 'Se escribirían'} ${res.paginas.length} página(s).`);
for (const p of res.paginas.slice(0, 14)) {
  console.log(`  · ${p.archivo} — ${p.n} productos${p.conContraste ? '' : ' (sin la frase de característica)'}${p.faq ? ' · FAQ' : ''}`);
}
if (res.paginas.length > 14) console.log(`  … y ${res.paginas.length - 14} más`);
for (const s of res.sin) console.log(`  ⚠️  ${s.clave}: ${s.motivo}`);
if (!APLICAR) console.log('\n(en seco: no se escribió nada; agrega --aplicar)');

writeFileSync(REPORTE, JSON.stringify(res, null, 2));
