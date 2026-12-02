#!/usr/bin/env node
/**
 * sync-verificado.mjs — pone en cada página de precios la fecha en que se verificaron, y
 * pone al día el `dateModified` del JSON-LD.
 *
 * Por qué existe: el sitio comprueba el precio de ~1,190 productos TODOS los días a las 6:00
 * y no lo decía en ninguna parte. El 2-dic-2026 la guía con más tráfico del sitio declaraba
 * "Actualizado: noviembre de 2026" con precios de hacía unas horas. Estábamos regalando la
 * única ventaja que tenemos sobre un artículo de revista, justo en el dato que decide una
 * compra: el visitante no sabía si el precio era de hoy o del mes pasado, y el buscador
 * tampoco.
 *
 * Dos cosas, y NO son la misma, que es lo que hay que entender antes de tocar esto:
 *
 *   · **"Precios verificados el …"** se escribe en TODA página de precios cada día, haya
 *     cambiado el precio o no. Es verdad: la corrida abrió el enlace y miró. Que un precio
 *     lleve tres semanas igual no lo vuelve viejo, lo vuelve estable, y esa es justo la
 *     información que el visitante quiere.
 *   · **`dateModified`** se mueve SOLO si la página cambió de verdad en esta corrida (se mira
 *     con git antes de escribir nada). Es la fecha de modificación del documento y ponerla a
 *     hoy en una página idéntica a la de ayer sería declararle al buscador un cambio que no
 *     existe. Eso es exactamente lo que Google llama frescura falsa, y lo cobra.
 *
 * Dónde escribe la línea, por orden: donde ya esté el bloque marcado; si no, después del
 * <div class="cl-mainhd"> de la plantilla de listado; si no, como <li> dentro de <ul
 * class="cg-meta"> de las guías; si no, justo después del </h1>. Las 45 páginas de precios
 * del sitio caen en alguna de las cuatro.
 *
 * El bloque va entre marcadores y no se edita a mano: para cambiar el texto se cambia aquí y
 * se vuelve a correr. El estilo (.cmx-verif) está en assets/css/cmx-site.css, que cargan
 * todas las páginas.
 *
 *   node scripts/sync-verificado.mjs [--aplicar] [--check] [--fecha=YYYY-MM-DD]
 *
 * Sin --aplicar no escribe: dice qué haría. --check además sale con 1 si algo falta, para CI.
 * Reporte: scripts/verificado-report.json.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { entradas, paginasDe } from './categorias.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const REPORTE_PRECIOS = path.join(DIR, 'precios-link-report.json');
const REPORTE = path.join(DIR, 'verificado-report.json');

const args = process.argv.slice(2);
const val = (n, def) => args.find(a => a.startsWith(`--${n}=`))?.split('=')[1] ?? def;
const CHECK = args.includes('--check');
const APLICAR = args.includes('--aplicar') && !CHECK;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
const enLetra = (iso) => {
  const [a, m, d] = iso.split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
};

/* ── de cuándo son los precios de cada página ────────────────────────────── */
const reporte = existsSync(REPORTE_PRECIOS)
  ? JSON.parse(readFileSync(REPORTE_PRECIOS, 'utf8')) : {};
const HOY = val('fecha', reporte.fecha || new Date().toISOString().slice(0, 10));
// `revisadas` lleva, por categoría, el día en que se abrió su último enlace. Una corrida de
// una sola categoría no debe poner la fecha de hoy en las demás: ahí seguirían los precios
// del día que se miraron.
const revisadas = reporte.revisadas || {};

/** Las páginas de precios del sitio, con la fecha que le toca a cada una. */
function objetivos() {
  const m = new Map(); // archivo → { fecha, de }
  for (const [clave] of entradas()) {
    const fecha = revisadas[clave];
    if (!fecha) continue; // categoría que esta corrida no miró
    for (const p of paginasDe(clave) || []) {
      const prev = m.get(p.file);
      // Una página puede servir a varias categorías (bicis). Manda la verificación más vieja:
      // decir "verificado hoy" cuando media página se miró la semana pasada sería mentir.
      if (!prev || fecha < prev.fecha) m.set(p.file, { fecha, de: clave });
    }
  }
  // Las guías llevan precios escritos por sync-guias-precios.js, que corre en la misma
  // corrida y bebe de la misma base. Se reconocen por la anotación que usa ese script.
  for (const f of listaGuias()) {
    if (!m.has(f)) m.set(f, { fecha: HOY, de: 'guia' });
  }
  return m;
}

function listaGuias() {
  try {
    return execFileSync('git', ['grep', '-l', '--', 'data-cmx-precio', '*/index.html'],
      { cwd: RAIZ, encoding: 'utf8' }).split('\n').map(s => s.trim()).filter(Boolean);
  } catch { return []; } // git grep sale 1 cuando no hay coincidencias
}

/* ── qué cambió de verdad en esta corrida ────────────────────────────────── */
// Se mira ANTES de escribir nada: en cuanto este script toque una página, esa página
// aparecería como modificada y `dateModified` se movería en todas, que es justo lo que no
// queremos. En el workflow corre después de los generadores y antes del commit, así que esto
// es exactamente el conjunto de páginas que la corrida tocó.
function cambiadasPorLaCorrida() {
  try {
    return new Set(
      execFileSync('git', ['status', '--porcelain', '--', '*.html'], { cwd: RAIZ, encoding: 'utf8' })
        .split('\n').map(l => l.slice(3).trim()).filter(Boolean)
        .map(p => p.replace(/^"|"$/g, ''))
    );
  } catch { return new Set(); }
}

/**
 * ¿Lo único que cambió en esta página es la línea de verificación?
 *
 * Hace falta porque este script escribe una fecha que cambia cada día: en cuanto corre, las
 * 45 páginas figuran como modificadas. Si volviera a correr sobre ese árbol sucio —dos veces
 * seguidas, o a mano después de la corrida— movería `dateModified` en todas por un cambio
 * que se hizo él mismo. Con esto la regla se sostiene sola y no por el orden de los pasos:
 * una página cuyo único cambio es "verificado hoy" no cambió.
 */
function soloEsLaLinea(rel) {
  try {
    const diff = execFileSync('git', ['diff', '-U0', '--', rel], { cwd: RAIZ, encoding: 'utf8' });
    const tocadas = diff.split('\n')
      .filter(l => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l))
      .map(l => l.slice(1));
    if (!tocadas.length) return false;
    return tocadas.every(l => /cmx-verif/.test(l));
  } catch { return false; }
}

/* ── la línea visible ────────────────────────────────────────────────────── */
const INI = '<!-- cmx-verif:start (lo escribe scripts/sync-verificado.mjs; no editar a mano) -->';
const FIN = '<!-- cmx-verif:end -->';
const reBloque = /[ \t]*<!-- cmx-verif:start[\s\S]*?<!-- cmx-verif:end -->/;

function bloque(fechaIso, comoLi, sangria) {
  // En la ficha de cabecera de las guías, al lado ya pone "Precios de Mercado Libre":
  // repetir la tienda ahí sobra y alarga una fila que ya va justa.
  const texto = comoLi
    ? `Precios verificados el <time datetime="${fechaIso}">${enLetra(fechaIso)}</time>`
    : `Precios de Mercado Libre verificados el <time datetime="${fechaIso}">${enLetra(fechaIso)}</time>`;
  const cuerpo = comoLi
    ? `<li class="cmx-verif">${texto}</li>`
    : `<p class="cmx-verif">${texto}</p>`;
  return `${sangria}${INI}\n${sangria}${cuerpo}\n${sangria}${FIN}`;
}

/**
 * Inserta el bloque justo detrás de `ancla`, usando el salto de línea que YA hay ahí.
 *
 * No vale con mirar si el archivo "es CRLF": algunas páginas mezclan los dos finales, y usar
 * el mayoritario reescribía el final de la línea del ancla. Para git eso es una línea
 * modificada, así que `soloEsLaLinea()` creía que la página había cambiado de verdad y movía
 * `dateModified` en una página donde lo único nuevo era la fecha de verificación — justo la
 * frescura falsa que este script existe para no cometer. Pasaba en
 * guias/celulares/mejores-celulares-menos-5000/.
 */
function insertarTras(html, ancla, hacerBloque) {
  const i = html.indexOf(ancla) + ancla.length;
  const eol = html.startsWith('\r\n', i) ? '\r\n' : '\n';
  const bloqueTx = hacerBloque().replace(/\r?\n/g, eol);
  return html.slice(0, i) + eol + bloqueTx + html.slice(i);
}

/** Escribe el bloque donde toque. Devuelve el html nuevo, o null si no hay dónde ponerlo. */
function ponerLinea(html, fechaIso) {
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  const conEol = (t) => t.replace(/\r?\n/g, eol);

  // 1. Ya está: se reemplaza en su sitio, respetando la sangría y la forma (li o p).
  const ya = html.match(reBloque);
  if (ya) {
    const sangria = (ya[0].match(/^[ \t]*/) || [''])[0];
    const comoLi = /<li class="cmx-verif"/.test(ya[0]);
    return html.replace(reBloque, conEol(bloque(fechaIso, comoLi, sangria)));
  }
  // 2. Plantilla de listado: justo debajo del encabezado del listado.
  //    OJO: no DENTRO de cl-mainhd — sync-ofertas-cta.js reescribe ese div entero y se lo
  //    llevaría por delante.
  const mh = html.match(/([ \t]*)<div class="cl-mainhd">[\s\S]*?<\/div>/);
  if (mh) {
    return insertarTras(html, mh[0], () => bloque(fechaIso, false, mh[1]));
  }
  // 3. Guías: el último dato de la ficha de cabecera. Al final y no al principio, porque
  //    delante van el autor y la fecha de actualización del texto, que es lo que ordena la
  //    ficha; colarse antes de "Por comparalo.mx" dejaba la fila empezando por un detalle.
  const meta = html.match(/([ \t]*)<ul class="cg-meta">[\s\S]*?<\/ul>/);
  if (meta) {
    const sangria = meta[1] + '  ';
    const ultimoLi = meta[0].lastIndexOf('</li>');
    const ancla = ultimoLi >= 0
      ? html.slice(meta.index, meta.index + ultimoLi + '</li>'.length)
      : meta[1] + '<ul class="cg-meta">';
    return insertarTras(html, ancla, () => bloque(fechaIso, true, sangria));
  }
  // 4. Lo que quede: debajo del título.
  const h1 = html.match(/([ \t]*)(<h1[\s\S]*?<\/h1>)/);
  if (h1) {
    return insertarTras(html, h1[0], () => bloque(fechaIso, false, h1[1]));
  }
  return null;
}

/* ── dateModified en el JSON-LD ──────────────────────────────────────────── */
const reLd = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;

/**
 * Pone `dateModified` en los nodos que describen la página (WebPage / Article y sus
 * variantes). No reserializa el bloque: toca lo justo, para que el diff del commit sea una
 * línea y no el JSON-LD entero. Si el resultado no parsea, se descarta y no se escribe nada:
 * un JSON-LD roto es peor que uno con la fecha vieja.
 */
function ponerFechaLd(html, fechaIso) {
  let tocado = false;
  const nuevo = html.replace(reLd, (todo, json) => {
    let j = json;
    if (/"dateModified"\s*:/.test(j)) {
      j = j.replace(/"dateModified"\s*:\s*"[^"]*"/g, `"dateModified":"${fechaIso}"`);
    } else {
      // Se cuelga del nodo de la página. El orden de las claves en JSON no significa nada,
      // así que basta con entrar justo después del @type.
      const reTipo = /("@type"\s*:\s*"(?:WebPage|Article|NewsArticle|BlogPosting|CollectionPage|ItemPage)")/;
      if (!reTipo.test(j)) return todo;
      j = j.replace(reTipo, `$1,"dateModified":"${fechaIso}"`);
    }
    if (j === json) return todo;
    try { JSON.parse(j); } catch { return todo; } // no lo dejamos roto
    tocado = true;
    return `<script type="application/ld+json">${j}</script>`;
  });
  return tocado ? nuevo : null;
}

/* ── la corrida ──────────────────────────────────────────────────────────── */
const cambiadas = cambiadasPorLaCorrida();
const objetivo = objetivos();
const res = { fecha: HOY, aplicado: APLICAR, paginas: [], sinSitio: [], total: 0, conFecha: 0 };

for (const [rel, { fecha, de }] of [...objetivo].sort()) {
  const abs = path.join(RAIZ, rel);
  if (!existsSync(abs)) { res.sinSitio.push({ archivo: rel, motivo: 'no existe' }); continue; }
  const antes = readFileSync(abs, 'utf8');

  const conLinea = ponerLinea(antes, fecha);
  if (conLinea == null) { res.sinSitio.push({ archivo: rel, motivo: 'sin sitio donde poner la línea' }); continue; }

  // El dateModified solo se mueve si la corrida tocó esta página de verdad: no cuenta como
  // cambio que este mismo script le haya puesto la fecha de hoy.
  const cambio = cambiadas.has(rel) && !soloEsLaLinea(rel);
  const conFecha = cambio ? ponerFechaLd(conLinea, fecha) : null;
  const despues = conFecha ?? conLinea;

  res.total++;
  if (conFecha) res.conFecha++;
  if (despues !== antes) {
    res.paginas.push({ archivo: rel, de, fecha, dateModified: !!conFecha });
    if (APLICAR) writeFileSync(abs, despues);
  }
}

const verbo = APLICAR ? 'Escritas' : 'Se escribirían';
console.log(`Verificado el ${enLetra(HOY)} — ${res.total} página(s) de precios.`);
console.log(`${verbo} ${res.paginas.length}; dateModified movido en ${res.conFecha} (las que la corrida cambió de verdad).`);
for (const p of res.paginas.slice(0, 15)) console.log(`  · ${p.archivo}${p.dateModified ? '  (+dateModified)' : ''}`);
if (res.paginas.length > 15) console.log(`  … y ${res.paginas.length - 15} más`);
for (const s of res.sinSitio) console.log(`  ⚠️  ${s.archivo}: ${s.motivo}`);
if (!APLICAR && !CHECK) console.log('\n(en seco: no se escribió nada; agrega --aplicar)');

writeFileSync(REPORTE, JSON.stringify(res, null, 2));
if (CHECK && res.sinSitio.length) process.exit(1);
