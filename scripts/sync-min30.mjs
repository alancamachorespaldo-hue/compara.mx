#!/usr/bin/env node
/**
 * comparalo.mx · El mínimo de 30 días, en la tarjeta y en HTML para los robots
 * ---------------------------------------------------------------------------
 * Hasta ahora el histórico solo existía detrás de un clic: la tarjeta enseñaba
 * el precio de hoy y nada más, y el mínimo del mes aparecía al abrir la ventana.
 * Eso deja fuera a dos públicos a la vez: a quien no hace clic (la mayoría —
 * `historico_abrir` llevaba 2 eventos en 28 días) y a los buscadores y
 * asistentes de IA, que no ejecutan el JS que pinta las tarjetas ni el `fetch`
 * que baja el histórico.
 *
 * Este script escribe DOS cosas en cada página de listado:
 *
 *   1. `<script type="application/json" id="cl-min30">{id:[min,fecha,n]}</script>`
 *      — lo lee `cmx-list.js` para poner «Mínimo 30 d $X» bajo el precio de cada
 *      tarjeta, sin pedir nada a la red.
 *   2. Una TABLA ESTÁTICA con los 10 más baratos de la categoría, entre los
 *      marcadores `<!-- tabla30:start -->` y `<!-- tabla30:end -->`, con el
 *      precio de hoy y el mínimo de 30 días de cada uno. Es HTML de verdad, así
 *      que la ve cualquiera que no ejecute JS.
 *
 * LA VENTANA ES SOLO LA COMPARABLE, Y ESTA ES LA DECISIÓN DE FONDO. El mínimo
 * sale de `historico-precios.json` contando **únicamente los días de fuente
 * `link`**, la misma regla que ya aplica `sync-historico-texto.mjs`. Hasta el
 * 22-nov-2026 el precio del día era la oferta más barata del CATÁLOGO (API) y
 * desde el 25-nov es el de la PUBLICACIÓN de nuestro enlace: no miden lo mismo,
 * y el de catálogo es sistemáticamente más bajo.
 *
 * Qué pasaba al ignorarlo, medido el 21-dic-2026 sobre las 1,910 series
 * publicables: **el 34% tenía su mínimo en la era de la API y el 25% lo tenía
 * clavado en el primer día de la ventana**. Un mínimo que cae el día uno en una
 * de cada cuatro series no es casualidad, es la costura. En cafeteras eso
 * anunciaba «mínimo $217» junto a un precio de hoy de $409: una rebaja del 47%
 * que nunca existió. Publicar eso en la tarjeta de 25 páginas sería contar una
 * bajada inventada.
 *
 * El precio corriente del día (`actual`) sí sale del JSON publicado: ese es el
 * de hoy y no depende de la ventana.
 *
 * Esto hace que la cifra de la tarjeta pueda no ser la misma que la del mínimo
 * que marca la VENTANA del histórico, que dibuja los 30 días enteros. Es a
 * propósito y es el lado correcto del problema: la ventana enseña la serie con
 * sus huecos y su costura a la vista, y la tarjeta afirma una cifra sin
 * contexto, así que la tarjeta tiene que ser la prudente. En cuanto la costura
 * salga de los 30 días (a partir del 25-dic-2026) las dos coincidirán solas,
 * sin tocar nada.
 *
 * EL UMBRAL ES EL MISMO DE SIEMPRE: 7 registros, los de la ventana comparable.
 * Por debajo de eso las reglas del histórico dicen que no hay gráfica, así que
 * tampoco hay cifra aquí: la tarjeta no enseña el mínimo. **No se interpola y
 * no se rellena**: un hueco es un hueco.
 *
 * POR QUÉ UN BLOQUE EN LÍNEA Y NO UN `fetch`. El histórico publicado pesa 1.3 MB
 * entre las 24 categorías (68 KB solo cafeteras) y el sitio lo baja a propósito
 * SOLO cuando alguien abre la primera ventana. Pedirlo en cada carga para poner
 * una cifra en la tarjeta cambiaría esa decisión por la puerta de atrás. El
 * bloque de una categoría son ~1-2 KB y viaja con el HTML que ya se descarga.
 *
 *   node scripts/sync-min30.mjs [--check] [--dry-run]
 *
 * Corre en `precios-por-link.yml`, después de `generar-historico.js` (de donde
 * lee) y después de `sync-pausas.js` (para no anunciar un producto escondido).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { CATEGORIAS } from './categorias.js';
import { leerArray } from './_html-precios.js';
import { nombresDe } from './_nombres.js';
import { esAccesorio } from './_accesorios.js';
import { articuloPlural } from './_articulos.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const HIST = path.join(RAIZ, 'assets', 'data', 'historico');

/** `--categoria=a,b`: solo esas páginas (las claves de categorias.js). */
const SOLO = (process.argv.find((a) => a.startsWith('--categoria=')) || '').slice(12).split(',').filter(Boolean);
const soloMirar = process.argv.includes('--check') || process.argv.includes('--dry-run');

/* ── la ventana comparable ─────────────────────────────────────────────────
   Solo los días medidos con la misma regla (fuente `link`), y como mucho los
   últimos 30. Ver la cabecera: mezclar los días de la API con los del enlace
   fabrica rebajas que nunca ocurrieron. */
const CANON = JSON.parse(fs.readFileSync(path.join(DIR, 'historico-precios.json'), 'utf8'));
/** Id de la base por enlace: el de la página no siempre es el mismo (en streaming la base usa
 *  «streaming-6» y la página «6», y sus tarjetas salían todas sin veredicto; 26-dic-2026). */
const BASE = JSON.parse(fs.readFileSync(path.join(DIR, 'merged-admin.json'), 'utf8'));
function idsPorEnlace(cat) {
  const m = new Map();
  for (const p of Object.values(BASE[cat] || {})) if (p && p.linkML && !m.has(p.linkML)) m.set(p.linkML, p.id);
  return m;
}
/** La última serie de la cadena: si el producto cambió de publicación (`clave#2`), el mínimo de la
 *  publicación anterior no es de la que se enlaza hoy. */
function serieVigente(clave) {
  let s = CANON.series[clave];
  for (let i = 2; CANON.series[clave + '#' + i]; i++) s = CANON.series[clave + '#' + i];
  return s;
}
const VENTANA = (CANON.fechas || []).filter((f) => CANON.fuentes[f] === 'link').sort().slice(-30);
if (!VENTANA.length) {
  console.log('No hay ni un día medido por enlace: no hay ventana comparable y no se escribe nada.');
  process.exit(0);
}
const DESDE_V = VENTANA[0];
const HASTA_V = VENTANA[VENTANA.length - 1];

/** El mínimo de una serie dentro de la ventana comparable: {min, fecha, n}. */
function minComparable(serie) {
  if (!serie) return null;
  const cambios = (serie.p || []).slice().sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const tramos = serie.r || [];
  if (!cambios.length || !tramos.length) return null;
  let min = null, fecha = '', n = 0;
  const vistos = [];
  for (const f of VENTANA) {
    // Un día fuera de todo tramo es un hueco real (pausado, sin stock): no cuenta.
    if (!tramos.some(([a, b]) => f >= a && f <= b)) continue;
    let precio = null;
    for (const [cf, cp] of cambios) { if (cf <= f) precio = cp; else break; }
    if (precio == null) continue;
    n++;
    vistos.push(precio);
    if (min == null || precio < min) { min = precio; fecha = f; }
  }
  if (min == null) return null;
  // Lo «habitual» es la MEDIANA de los días registrados, no el promedio: un solo
  // día disparado movería el promedio y el veredicto con él.
  vistos.sort((a, b) => a - b);
  return { min, fecha, n, max: vistos[vistos.length - 1], habitual: vistos[Math.floor((vistos.length - 1) / 2)] };
}

/** Registros mínimos para enseñar una cifra. El mismo de `graficable()`. */
const MIN_REGISTROS = 7;
/** Filas de la tabla estática. Diez es lo que pidió el plan. */
const FILAS = 10;

const A = '<!-- tabla30:start -->';
const Z = '<!-- tabla30:end -->';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const pesos = (n) => '$' + Math.round(n).toLocaleString('es-MX');

/** 2026-11-17 → «17 de noviembre». Sin Date: la cadena ya viene en hora local. */
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function fechaLarga(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${Number(m[3])} de ${MESES[Number(m[2]) - 1]}` : '';
}

/** Un campo del objeto de configuración de CmxList, tal como está escrito en el HTML. */
function campo(html, nombre) {
  const m = new RegExp('\\n\\s*' + nombre + ":\\s*'([^']+)'").exec(html);
  return m ? m[1] : '';
}

/**
 * La tabla que ven los robots. Sin clases de filtro ni botones: es el contenido,
 * no la interfaz. El `caption` dice la ventana y la fecha, porque una tabla de
 * precios sin fecha no vale nada.
 */
function tabla(filas, articulo, plural, desde, hasta, dias) {
  // «30 días» solo si de verdad son 30. Ver la cabecera: hoy la ventana
  // comparable es más corta porque la costura del 25-nov aún cae dentro.
  const rotulo = dias >= 30 ? 'mínimo de 30 días' : `mínimo desde el ${fechaLarga(desde)}`;
  const cuerpo = filas.map((f) => {
    const min = f.min == null ? '<td class="cl-t30-na">Sin histórico suficiente</td>'
      : `<td><b>${pesos(f.min)}</b>${f.minFecha ? ` <span class="cl-t30-d">el ${esc(fechaLarga(f.minFecha))}</span>` : ''}</td>`;
    const n = f.nombre + (f.link ? '' : '');
    return `        <tr><th scope="row">${f.link
      ? `<a href="${esc(f.link)}" target="_blank" rel="sponsored nofollow noopener">${esc(n)}</a>`
      : esc(n)}</th><td>${pesos(f.hoy)}</td>${min}</tr>`;
  }).join('\n');
  return `${A}
    <section class="cl-t30" aria-labelledby="cl-t30-h">
      <h2 id="cl-t30-h">Precios de hoy y ${rotulo}</h2>
      <p class="cl-t30-sub">${articulo === 'las' ? 'Las' : 'Los'} ${filas.length} ${esc(plural)} más barat${articulo === 'las' ? 'as' : 'os'} que seguimos, con lo que cuestan hoy y lo más barato que ${articulo} hemos visto desde el ${esc(fechaLarga(desde))}. Registro propio de comparalo.mx: ${dias} día${dias === 1 ? '' : 's'} medidos con la misma regla, hasta el ${esc(fechaLarga(hasta))}. Los días sin registro no se rellenan.</p>
      <table>
        <caption>Precios en Mercado Libre, en pesos mexicanos. Actualizado el ${esc(fechaLarga(hasta))}.</caption>
        <thead><tr><th scope="col">Producto</th><th scope="col">Precio de hoy</th><th scope="col">${dias >= 30 ? 'Mínimo de 30 días' : 'Mínimo del periodo'}</th></tr></thead>
        <tbody>
${cuerpo}
        </tbody>
      </table>
    </section>
    ${Z}`;
}

const hoyDe = (p) => ('precioML' in p ? p.precioML : p.precio) ?? null;
/** Los nombres son los del anuncio: hasta 200 caracteres. En la tabla caben 80. */
const corta = (s) => (s.length > 80 ? s.slice(0, 78).replace(/[\s,;:+]+\S*$/, '') + '…' : s);

const hechas = [];
const saltadas = [];
const porEscribir = [];

for (const [clave, cat] of Object.entries(CATEGORIAS)) {
  if (SOLO.length && !SOLO.includes(clave)) continue;
  const file = cat.file;
  if (!file || !fs.existsSync(path.join(RAIZ, file))) { saltadas.push(`${clave} (sin página)`); continue; }
  const abs = path.join(RAIZ, file);
  const html = fs.readFileSync(abs, 'utf8');
  if (!html.includes('CmxList')) { saltadas.push(`${clave} (sin cmx-list)`); continue; }

  // La clave del histórico es una TERCERA forma, distinta de la de categorias.js
  // y del favKey. Sale de la propia página para no llevar aquí una tabla de
  // equivalencias que se desincronice en silencio.
  const hk = campo(html, 'historico');
  if (!hk) { saltadas.push(`${clave} (la página no declara histórico)`); continue; }
  const conVeredicto = campo(html, 'tarjeta') === 'veredicto';
  // Las páginas dedicadas de bicis leen los productos de otra categoría (`datos`): su serie lleva ESA clave.
  const datos = cat.datos || clave;
  const fh = path.join(HIST, hk + '.json');
  if (!fs.existsSync(fh)) { saltadas.push(`${clave} (sin ${hk}.json)`); continue; }

  let hist;
  try { hist = JSON.parse(fs.readFileSync(fh, 'utf8')); }
  catch (e) { saltadas.push(`${clave} (${hk}.json ilegible: ${e.message})`); continue; }
  const series = hist.productos || {};

  const r = leerArray(abs, cat.varName || 'productos');
  if (!r || !r.ok) { saltadas.push(`${clave} (${(r && r.motivo) || 'sin array'})`); continue; }

  // Lo pausado SIGUE en el array: lo quita el navegador al leer el bloque `pausas`.
  // Aquí hay que quitarlo a mano o la tabla anuncia productos que ya no se venden
  // (24-dic-2026: 25 filas en 13 páginas, entre ellas un iPhone 16 Pro a $10,000).
  // Un producto sin precio tampoco entra: no hay nada que comparar.
  let pausas = {};
  try { pausas = JSON.parse((/id="pausas">([\s\S]*?)<\/script>/.exec(html) || [])[1] || '{}'); }
  catch { saltadas.push(`${clave} (bloque de pausas ilegible)`); continue; }
  const pausado = (p) => !!(pausas[p.id] && pausas[p.id].ml);
  const porEnlace = idsPorEnlace(datos);
  const blob = {};
  const filas = [];
  /* En las páginas de familias lo que tiene precio e historial es cada variante. Solo entran las que
     usan la tarjeta de veredicto: las demás se quedan como estaban. */
  const lista = r.datos.flatMap((p) => (!Array.isArray(p.variantes) ? [p]
    : !conVeredicto ? []
      : p.variantes.filter((v) => v.linkML).map((v) => {
        const g = v.storage ?? v.almacenamientoGB; // Android y iPhone lo llaman distinto
        // En tablets el nombre es el del anuncio: larguísimo y ya con la capacidad dentro.
        const ya = new RegExp('(^|\\D)' + g + '\\s?g', 'i').test(p.nombre) || (g >= 1000 && /\d\s?tb/i.test(p.nombre));
        return { ...v, nombre: corta(p.nombre) + (g >= 16 && !ya ? ' ' + (g >= 1000 ? Math.round(g / 1024) + ' TB' : g + ' GB') : '') };
      })));
  for (const p of lista) {
    // El precio de HOY sale del array de la página: es el que ve el visitante, o sea `precioML`.
    // `precio` es un campo viejo que la corrida ya no toca en las páginas planas: leerlo primero
    // publicó precios atrasados en la tabla de 14 categorías (laptops, 80 de 127; 24-dic-2026).
    const hoy = hoyDe(p);
    // El mínimo, de la ventana comparable del histórico canónico. La clave allí
    // es "<categoria>|<id de la base>", y el id de la página no siempre es el de
    // la base, así que se prueba con el de la página y, si no, con el publicado.
    const m = minComparable(serieVigente(datos + '|' + p.id)) ||
      (series[p.id] ? minComparable(serieVigente(datos + '|' + (series[p.id].dbId || p.id))) : null) ||
      (porEnlace.has(p.linkML) ? minComparable(serieVigente(datos + '|' + porEnlace.get(p.linkML))) : null);
    const vale = m && m.n >= MIN_REGISTROS;
    // El máximo y lo habitual solo viajan en las páginas con la tarjeta de veredicto
    // (`tarjeta: 'veredicto'` en su CmxList.init); en las demás el bloque no cambia.
    if (vale) blob[p.id] = conVeredicto ? [m.min, m.fecha, m.n, m.max, m.habitual] : [m.min, m.fecha, m.n];
    if (typeof hoy === 'number' && hoy > 0 && !pausado(p) && !esAccesorio(datos, p.nombre)) {
      filas.push({
        nombre: Array.isArray(p.variantes) || p.nombre?.length > 95 ? corta(p.nombre) : p.nombre || p.name || p.modelo || String(p.id),
        hoy,
        // El precio de hoy puede ser más bajo que todo lo registrado: entonces el mínimo es hoy.
        min: vale ? Math.min(m.min, hoy) : null,
        minFecha: !vale ? '' : hoy < m.min ? HASTA_V : m.fecha,
        link: p.linkML || '',
      });
    }
  }

  if (!Object.keys(blob).length && !filas.length) { saltadas.push(`${clave} (nada que escribir)`); continue; }

  // Los más baratos primero: es el orden que contesta «¿cuánto cuesta X?», que
  // es la búsqueda por la que esta tabla existe.
  filas.sort((a, b) => a.hoy - b.hoy);
  const diez = filas.slice(0, FILAS);

  let nuevo = html;

  // 1. El bloque de datos, junto al de pausas, antes del script del array.
  const tag = `<script type="application/json" id="cl-min30" data-dias="${VENTANA.length}" data-desde="${DESDE_V}">${JSON.stringify(blob)}</script>`;
  if (/<script type="application\/json" id="cl-min30"[\s\S]*?<\/script>/.test(nuevo)) {
    nuevo = nuevo.replace(/<script type="application\/json" id="cl-min30"[\s\S]*?<\/script>/, tag);
  } else if (/<script type="application\/json" id="pausas">[\s\S]*?<\/script>/.test(nuevo)) {
    nuevo = nuevo.replace(/(<script type="application\/json" id="pausas">[\s\S]*?<\/script>)/, `$1\n${tag}`);
  } else {
    saltadas.push(`${clave} (sin bloque de pausas donde anclar)`);
    continue;
  }

  // 2. La tabla, en la zona de debajo del listado.
  // El género lo decide `_articulos.js` y el nombre `_nombres.js`: son las mismas
  // piezas que usan las ofertas y las respuestas, y existen porque deducir el
  // género por la terminación falla en cuatro de 29 («los laptops»).
  const [, plural] = nombresDe(datos, cat.titulo);
  const art = articuloPlural(datos, plural);
  const bloque = diez.length ? tabla(diez, art, plural, DESDE_V, HASTA_V, VENTANA.length) : '';
  if (bloque) {
    const re = new RegExp(A.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + Z.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (re.test(nuevo)) {
      nuevo = nuevo.replace(re, bloque);
    } else if (/<div class="cl-below-main">/.test(nuevo)) {
      nuevo = nuevo.replace('<div class="cl-below-main">', `<div class="cl-below-main">\n    ${bloque}`);
    } else {
      saltadas.push(`${clave} (sin cl-below-main donde poner la tabla)`);
    }
  }

  // 3. Las cifras sueltas de la guía editorial: `<span data-hoy="…">`. Un precio escrito a mano
  // caduca en días (el 24-dic-2026 la guía de iPhone anunciaba uno de $5,601 que ya no existía).
  // Claves: `n` (modelos con oferta), `min`, `max`, o el modeloBase/id de un producto.
  if (nuevo.includes('data-hoy="')) {
    const desdeDe = new Map();
    for (const p of r.datos) {
      const precios = (Array.isArray(p.variantes) ? p.variantes : [p])
        .filter((v) => v.linkML && !pausado(v)).map(hoyDe).filter((x) => x > 0);
      desdeDe.set(String(p.modeloBase || p.id), precios.length ? Math.min(...precios) : null);
    }
    const n = [...desdeDe.values()].filter(Boolean).length;
    nuevo = nuevo.replace(/(<span data-hoy="([^"]+)">)[^<]*(<\/span>)/g, (todo, abre, k, cierra) => {
      if (k === 'n') return abre + n + cierra;
      if (k === 'min' || k === 'max') return filas.length ? abre + pesos(filas[k === 'min' ? 0 : filas.length - 1].hoy) + cierra : todo;
      const x = desdeDe.get(k);
      return abre + (x ? 'desde ' + pesos(x) : 'hoy sin oferta') + cierra;
    });
  }

  if (nuevo === html) continue;
  porEscribir.push(clave);
  if (!soloMirar) fs.writeFileSync(abs, nuevo);
  hechas.push(`${clave}: ${Object.keys(blob).length} con mínimo, tabla de ${diez.length}`);
}

const cab = `Mínimo de 30 días en la tarjeta y en HTML`;
if (soloMirar) {
  console.log(`${cab}: ${porEscribir.length} página(s) por escribir`);
} else {
  console.log(`${cab}: ${hechas.length} página(s) escritas`);
}
for (const h of hechas) console.log('  ' + h);
if (saltadas.length) {
  console.log(`  (${saltadas.length} fuera: ${saltadas.slice(0, 6).join('; ')}${saltadas.length > 6 ? '; …' : ''})`);
}
