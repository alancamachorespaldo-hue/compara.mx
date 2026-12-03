#!/usr/bin/env node
/**
 * sync-historico-texto.mjs — escribe en el HTML, como TEXTO, lo que sabemos del precio de cada
 * categoría por haberlo seguido a diario.
 *
 * Por qué existe: el histórico ya estaba publicado, pero solo para quien hace clic.
 * `cmx-historico.js` baja assets/data/historico/<categoria>.json con `fetch` y únicamente
 * cuando alguien abre la ventana de un producto. Eso significa que el dato más valioso y más
 * nuestro —400 días de precios medidos todos los días, que ningún otro comparador mexicano
 * tiene— era invisible para Google, para Bing y sobre todo para ChatGPT, que hoy manda el 93%
 * del tráfico y no ejecuta clics. Un dato que el buscador no puede leer no te cita.
 *
 * Esto no sustituye la gráfica: la complementa con un párrafo de cifras reales en el HTML,
 * más una pregunta frecuente en el JSON-LD, que es el formato que las IA citan.
 *
 * DOS REGLAS QUE NO SE TOCAN, porque publicar una cifra falsa cuesta más que no publicarla:
 *
 * 1. **Solo se miran los días medidos igual.** Hasta el 22-nov-2026 el precio salía de la API
 *    (la oferta más barata del CATÁLOGO) y desde el 25-nov sale de la página de nuestro enlace
 *    (la publicación a la que de verdad llega el visitante). No miden lo mismo: mezclarlos
 *    fabricó 111 "saltos atípicos" el 25-nov que no fueron bajadas de precio sino un cambio de
 *    regla. Así que la ventana son los días con fuente `link` y nada más, y la página dice
 *    desde cuándo. Hoy son pocos días; cada día que pasa es uno más, sin tocar nada.
 * 2. **Los umbrales son los mismos que ya usa cmx-historico.js**: con menos de 7 observaciones
 *    no se publica ni mínimo ni máximo (solo desde cuándo seguimos el precio), y los
 *    porcentajes piden 14. Si la gráfica y el texto dijeran cosas distintas en la misma página,
 *    el que pierde credibilidad es el sitio.
 *
 *   node scripts/sync-historico-texto.mjs [--aplicar] [--check] [--min-dias=7] [--min-pct=14]
 *
 * Sin --aplicar no escribe. El bloque va entre marcadores y NO se edita a mano.
 * Reporte: scripts/historico-texto-report.json.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { entradas, paginasDe, tituloDe } from './categorias.js';
import { nombresDe } from './_nombres.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const HIST = path.join(DIR, 'historico-precios.json');
const REPORTE = path.join(DIR, 'historico-texto-report.json');

const args = process.argv.slice(2);
const num = (n, d) => { const v = args.find(a => a.startsWith(`--${n}=`))?.split('=')[1]; return v == null ? d : Number(v); };
const CHECK = args.includes('--check');
const APLICAR = args.includes('--aplicar') && !CHECK;
const MIN_DIAS = num('min-dias', 7);   // mínimo de observaciones para publicar mín/máx
const MIN_PCT = num('min-pct', 14);    // mínimo para publicar porcentajes

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
const enLetra = (iso) => { const [a, m, d] = iso.split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${a}`; };
const pesos = (n) => '$' + Math.round(n).toLocaleString('es-MX');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const H = JSON.parse(readFileSync(HIST, 'utf8'));
// El histórico guarda la serie, no el nombre, y la clave es "<categoria>|<id de la base>":
// el nombre con el que se cita un producto sale de merged-admin.json.
const BASE = JSON.parse(readFileSync(path.join(RAIZ, 'scripts', 'merged-admin.json'), 'utf8'));
function nombreDe(clave, id) {
  const lista = BASE[clave];
  if (!Array.isArray(lista)) return '';
  const pr = lista.find(x => String(x.id) === String(id));
  return pr && pr.nombre ? String(pr.nombre) : '';
}

// El artículo del plural. La regla general ("termina en -as" → las) acierta en 25 de 29
// categorías; estas cuatro son las que no, y se escriben a mano porque adivinar el género en
// español con una terminación es justo lo que produce "los freidoras".
const ARTICULO = { laptops: 'las', microondas: 'los', omega3: 'los', televisiones: 'las' };
const articuloDe = (clave, plural) =>
  ARTICULO[clave] || (/as$/i.test(String(plural).split(' ')[0]) ? 'las' : 'los');

/* ── la ventana comparable ───────────────────────────────────────────────── */
// Solo los días medidos con la misma regla. Ver la regla 1 de la cabecera.
const VENTANA = H.fechas.filter(f => H.fuentes[f] === 'link').sort();
if (!VENTANA.length) { console.log('No hay ni un día medido por enlace; no hay nada comparable que publicar.'); process.exit(0); }
const DESDE = VENTANA[0], HASTA = VENTANA[VENTANA.length - 1];
const enVentana = new Set(VENTANA);

/** Precios observados de una serie dentro de la ventana: [{fecha, precio}]. */
function observados(serie) {
  const cambios = (serie.p || []).slice().sort((a, b) => a[0] < b[0] ? -1 : 1);
  if (!cambios.length) return [];
  const out = [];
  for (const [ini, fin] of (serie.r || [])) {
    for (const f of VENTANA) {
      if (f < ini || f > fin) continue;
      // el precio de un día es el del último cambio en esa fecha o antes
      let precio = null;
      for (const [cf, cp] of cambios) { if (cf <= f) precio = cp; else break; }
      if (precio != null) out.push({ fecha: f, precio });
    }
  }
  return out.sort((a, b) => a.fecha < b.fecha ? -1 : 1);
}

/* ── el bloque ───────────────────────────────────────────────────────────── */
const INI = '<!-- cmx-histxt:start (lo escribe scripts/sync-historico-texto.mjs; no editar a mano) -->';
const FIN = '<!-- cmx-histxt:end -->';
const reBloque = /[ \t]*<!-- cmx-histxt:start[\s\S]*?<!-- cmx-histxt:end -->/;

/**
 * La pregunta, en plural y con su artículo. Es el <h2> y es la pregunta del FAQ, así que
 * tiene que estar bien escrita en las 29 categorías: "los freidoras" en un sitio de compras
 * es exactamente la clase de detalle que resta confianza.
 */
function pregunta(clave, nombres) {
  const muchos = nombres[1];
  if (!muchos) return '¿Cuándo bajan de precio estos productos en México?';
  return `¿Cuándo bajan de precio ${articuloDe(clave, muchos)} ${muchos} en México?`;
}

function parrafo(st, nombres) {
  const { seguidos, dias, conDatos, movidos, bajaron, enMinimo, mayor } = st;
  const muchos = nombres[1] || 'productos';
  const p = [];
  p.push(`Seguimos el precio de <strong>${seguidos} ${esc(muchos)}</strong> en Mercado Libre todos los días desde el ${enLetra(DESDE)} —${dias} ${dias === 1 ? 'día' : 'días'} de registro—, y guardamos cada lectura.`);
  if (conDatos >= 1 && movidos >= 1) {
    // Solo se cuentan los que SE HAN MOVIDO: un precio plano está a la vez en su mínimo y en
    // su máximo, así que meterlo en "está en su precio más bajo" infla la cifra sin decir nada.
    p.push(`De ${conDatos} con registro suficiente, <strong>${movidos}</strong> ${movidos === 1 ? 'ha cambiado' : 'han cambiado'} de precio en ese tiempo y el resto sigue igual que el primer día.`);
    if (bajaron || enMinimo) {
      p.push(`De los que se movieron, <strong>${bajaron}</strong> ${bajaron === 1 ? 'está hoy por debajo' : 'están hoy por debajo'} del precio más alto que ${bajaron === 1 ? 'le' : 'les'} hemos visto y <strong>${enMinimo}</strong> ${enMinimo === 1 ? 'está' : 'están'} en su precio más bajo del periodo.`);
    } else {
      // Se movieron, pero hoy ninguno está en un extremo. Decir "0 y 0" parecería un error de
      // cuenta, y decir "cambios de menos del 3 %" sería falso: pueden haberse movido más y
      // estar hoy a medio camino.
      p.push(`Hoy ninguno está en un extremo: todos quedaron entre su precio más bajo y el más alto del periodo.`);
    }
    if (mayor) {
      p.push(`La diferencia más grande ${dias >= MIN_PCT ? 'es' : 'hasta ahora es'} ${esc(mayor.nombre)}: hoy ${pesos(mayor.hoy)} frente a los ${pesos(mayor.max)} del ${enLetra(mayor.maxFecha)}.`);
    }
  } else if (conDatos >= 1) {
    p.push(`Ninguno de los ${conDatos} con registro suficiente ha cambiado de precio en ese tiempo.`);
  } else {
    p.push(`Todavía no hay suficientes lecturas para publicar mínimos y máximos; hacen falta ${MIN_DIAS} por producto.`);
  }
  p.push(`El precio que registramos es el de la publicación a la que lleva nuestro enlace, no la oferta más barata del catálogo. Abre el histórico de cualquier ficha para ver su curva.`);
  return p.join(' ');
}

function bloqueHtml(clave, st, nombres, sangria) {
  const titulo = pregunta(clave, nombres);
  return `${sangria}${INI}
${sangria}<section class="cmx-histxt" aria-labelledby="cmx-histxt-h">
${sangria}  <h2 id="cmx-histxt-h">${esc(titulo)}</h2>
${sangria}  <p>${parrafo(st, nombres)}</p>
${sangria}</section>
${sangria}${FIN}`;
}

/**
 * Mete la misma pregunta en el FAQPage del JSON-LD, que es el formato que las IA citan.
 *
 * Se reemplaza si ya está (la respuesta cambia cada día) y se añade al final si no. Solo
 * toca páginas que YA tienen un FAQPage: crear uno donde no lo había es una decisión
 * editorial de esa página, no de este script. Si el resultado no parsea, se descarta: un
 * JSON-LD roto es peor que uno sin esta pregunta.
 */
function ponerFaqLd(html, pregunta, respuesta) {
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let tocado = false;
  const salida = html.replace(re, (todo, json) => {
    if (tocado || !/"@type"\s*:\s*"FAQPage"/.test(json)) return todo;
    let j = json;
    const nodo = `{"@type":"Question","name":${JSON.stringify(pregunta)},"acceptedAnswer":{"@type":"Answer","text":${JSON.stringify(respuesta)}}}`;
    const yaRx = new RegExp(`\\{"@type":"Question","name":${JSON.stringify(pregunta).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},"acceptedAnswer":\\{"@type":"Answer","text":"[^"]*"\\}\\}`);
    if (yaRx.test(j)) j = j.replace(yaRx, nodo);
    else {
      const m = j.match(/"@type"\s*:\s*"FAQPage"\s*,\s*"mainEntity"\s*:\s*\[/);
      if (!m) return todo;
      const i = j.indexOf(m[0]) + m[0].length;
      j = j.slice(0, i) + nodo + ',' + j.slice(i);
    }
    if (j === json) return todo;
    try { JSON.parse(j); } catch { return todo; }
    tocado = true;
    return `<script type="application/ld+json">${j}</script>`;
  });
  return tocado ? salida : null;
}

/** La respuesta de la FAQ: las mismas cifras del párrafo, sin etiquetas. */
function respuestaFaq(st, nombres) {
  return parrafo(st, nombres).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

/* ── por categoría ───────────────────────────────────────────────────────── */
const res = { fecha: new Date().toISOString().slice(0, 10), desde: DESDE, hasta: HASTA, dias: VENTANA.length, aplicado: APLICAR, paginas: [], quitadas: [], sin: [] };

for (const [clave] of entradas()) {
  const series = Object.entries(H.series).filter(([k]) => k.split('|')[0] === clave);
  if (!series.length) { res.sin.push({ clave, motivo: 'sin series en el histórico' }); continue; }

  let conDatos = 0, movidos = 0, bajaron = 0, enMinimo = 0, mayor = null;
  for (const [k, s] of series) {
    const obs = observados(s);
    if (obs.length < MIN_DIAS) continue;
    conDatos++;
    const precios = obs.map(o => o.precio);
    const max = Math.max(...precios), min = Math.min(...precios);
    const hoy = obs[obs.length - 1].precio;
    if (max <= min * 1.03) continue;   // nunca se movió: no cuenta como mínimo ni como máximo
    movidos++;
    if (hoy < max * 0.97) bajaron++;
    if (hoy <= min * 1.03) enMinimo++;
    if (max > hoy && (!mayor || (1 - hoy / max) > (1 - mayor.hoy / mayor.max))) {
      mayor = { hoy, max, maxFecha: obs.find(o => o.precio === max).fecha, nombre: nombreDe(clave, k.slice(k.indexOf('|') + 1)) };
    }
  }
  if (mayor && !mayor.nombre) mayor = null; // sin nombre no se cita: un "MLM44586784" no le dice nada a nadie

  // Sin una sola serie con registro suficiente no hay nada que contar, y un bloque que solo
  // dice "todavía no hay datos" es ruido en la página: esa categoría se salta hasta que lo haya.
  // Y si la categoría ya tenía bloque de una corrida anterior, se RETIRA en vez de dejarlo
  // ahí diciendo una cifra que dejó de ser cierta.
  if (!conDatos) {
    res.sin.push({ clave, motivo: `ninguna serie llega a ${MIN_DIAS} días` });
    for (const pag of paginasDe(clave) || []) {
      const abs = path.join(RAIZ, pag.file);
      if (!existsSync(abs)) continue;
      const html = readFileSync(abs, 'utf8');
      if (!reBloque.test(html)) continue;
      res.quitadas.push({ archivo: pag.file, clave });
      if (APLICAR) writeFileSync(abs, html.replace(new RegExp(reBloque.source + '\\r?\\n'), '').replace(reBloque, ''));
    }
    continue;
  }

  const st = { seguidos: series.length, dias: VENTANA.length, conDatos, movidos, bajaron, enMinimo, mayor };
  const nombres = nombresDe(clave) || [];

  for (const pag of paginasDe(clave) || []) {
    const abs = path.join(RAIZ, pag.file);
    if (!existsSync(abs)) { res.sin.push({ clave, motivo: 'no existe ' + pag.file }); continue; }
    let html = readFileSync(abs, 'utf8');
    const eolDe = (i) => html.startsWith('\r\n', i) ? '\r\n' : '\n';

    let nuevo;
    const ya = html.match(reBloque);
    if (ya) {
      const sangria = (ya[0].match(/^[ \t]*/) || [''])[0];
      nuevo = html.replace(reBloque, bloqueHtml(clave, st, nombres, sangria).replace(/\n/g, html.includes('\r\n') ? '\r\n' : '\n'));
    } else {
      // Debajo del listado, junto a la banda de ofertas. Nunca DENTRO de cl-mainhd ni de
      // cl-ofcta: esos bloques los reescriben enteros sync-verificado y sync-ofertas-cta.
      const anclas = [/([ \t]*)<div class="cl-below-main">/, /([ \t]*)<!-- cmx-related:start -->/, /([ \t]*)<!-- cmx-footer:start -->/];
      const m = anclas.map(rx => html.match(rx)).find(Boolean);
      if (!m) { res.sin.push({ clave, motivo: 'sin sitio en ' + pag.file }); continue; }
      const i = html.indexOf(m[0]);
      const eol = eolDe(i);
      const sangria = m[1] + (m[0].includes('cl-below-main') ? '  ' : '');
      const bloque = bloqueHtml(clave, st, nombres, sangria).replace(/\n/g, eol);
      nuevo = m[0].includes('cl-below-main')
        ? html.slice(0, i + m[0].length) + eol + bloque + html.slice(i + m[0].length)
        : html.slice(0, i) + bloque + eol + html.slice(i);
    }

    const conFaq = ponerFaqLd(nuevo, pregunta(clave, nombres), respuestaFaq(st, nombres));
    const final = conFaq ?? nuevo;

    if (final !== html) {
      res.paginas.push({ archivo: pag.file, clave, seguidos: st.seguidos, conDatos, bajaron, faq: !!conFaq });
      if (APLICAR) writeFileSync(abs, final);
    }
  }
}

console.log(`Histórico comparable: ${VENTANA.length} día(s), del ${enLetra(DESDE)} al ${enLetra(HASTA)} (solo los medidos por enlace).`);
console.log(`${APLICAR ? 'Escritas' : 'Se escribirían'} ${res.paginas.length} página(s).`);
for (const p of res.paginas.slice(0, 12)) console.log(`  · ${p.archivo} — ${p.seguidos} seguidos, ${p.conDatos} con registro, ${p.bajaron} por debajo de su máximo`);
if (res.paginas.length > 12) console.log(`  … y ${res.paginas.length - 12} más`);
for (const q of res.quitadas) console.log(`  ✂️  ${q.archivo} — bloque retirado (ya no hay dato que contar)`);
for (const s of res.sin) console.log(`  ⚠️  ${s.clave}: ${s.motivo}`);
if (!APLICAR && !CHECK) console.log('\n(en seco: no se escribió nada; agrega --aplicar)');

writeFileSync(REPORTE, JSON.stringify(res, null, 2));
if (CHECK && res.sin.length) process.exit(1);
