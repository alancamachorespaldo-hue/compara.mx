#!/usr/bin/env node
/**
 * importar-honor.mjs — descarga/lee el feed de HONOR (Awin) y lo deja en una BANDEJA revisable.
 *
 * NO publica nada, NO toca merged-admin.json ni ninguna página. Es el gemelo de
 * descubrir-catalogo.mjs pero para una tienda del feed de Awin en vez de la API de ML. Escribe
 * scripts/bandeja-honor.json; de ahí el Centro (fase siguiente) deja revisar, vincular con una
 * ficha de ML existente y publicar lo que Alan apruebe. Calidad sobre cantidad: nada entra solo.
 *
 * FUENTE DEL FEED (dos caminos):
 *   --feed=<ruta>   lee un .csv o .csv.gz ya descargado (lo que usamos en local).
 *   (sin --feed)    descarga de Awin con el secret AWIN_FEED_API_KEY (para GitHub Actions),
 *                   armando la URL con el feedId de tiendas.js. La key NUNCA se imprime ni se
 *                   guarda en el resultado.
 *
 * Uso:
 *   node scripts/importar-honor.mjs --feed=/ruta/honor.csv.gz [--dry-run] [--salida=scripts/bandeja-honor.json]
 *   AWIN_FEED_API_KEY=… node scripts/importar-honor.mjs            # descarga (Actions)
 *
 * QUÉ TRAE EL FEED (medido sobre las 90 filas reales, 16-dic-2026):
 *   · merchant_product_id = EAN/GTIN-13 (88/90 pasan el dígito de control, 90 únicos). Llave de cruce.
 *   · mpn                 = SKU de HONOR (no EAN). Referencia interna.
 *   · aw_deep_link        = enlace de afiliado (awin1.com/pclick). Es el botón «Ver en HONOR».
 *   · merchant_deep_link  = ficha oficial honor.com (verificación, NO es el botón).
 *   · specifications      = texto de marketing, NO estructurado. RAM/almacenamiento/color salen del nombre.
 *   · in_stock            = 1 en TODAS las filas → inútil; todo entra como estado 'sin_verificar'.
 *   · delivery_cost       = basura (== precio) → se ignora.
 *   · product_price_old   = anterior real solo si es > precio actual (13/90); si no, no hay anterior.
 *   · category_name       = basura (76/90 «Home Entertainment») → clasificamos por el nombre.
 *   · colour              = vacío → el color se intenta leer del nombre, como dato CRUDO sin validar.
 *   · El resto de características (pantalla, procesador, sistema, batería, accesorios) también
 *     sale del NOMBRE, con `_honor-especs.js`: es la única fuente estructurada que hay.
 *   · RAM virtual: «16GB(8+8)+256GB» = 8 GB físicos + 8 virtuales (nos quedamos con los físicos).
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { gunzipSync } from 'zlib';
import { TIENDAS, nuevaOferta } from './tiendas.js';
import { especsDeNombre, memoriaDe } from './_honor-especs.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] ?? true] : [a, true];
}));
const DRY = !!args['dry-run'];
const SALIDA = args.salida || 'scripts/bandeja-honor.json';

// ── CSV ──────────────────────────────────────────────────────────────────────
function parseCSV(t) {
  const rows = []; let i = 0, f = '', row = [], q = false;
  while (i < t.length) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; } f += c; i++; continue; }
    if (c === '"') { q = true; i++; continue; }
    if (c === ',') { row.push(f); f = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; i++; continue; }
    f += c; i++;
  }
  if (f.length || row.length) { row.push(f); rows.push(row); }
  return rows;
}

// ── obtener el feed ────────────────────────────────────────────────────────────
async function leerFeed() {
  if (args.feed) {
    const buf = readFileSync(args.feed);
    const txt = String(args.feed).endsWith('.gz') ? gunzipSync(buf).toString('utf8') : buf.toString('utf8');
    return { txt, origen: `archivo ${args.feed}` };
  }
  const key = process.env.AWIN_FEED_API_KEY;
  if (!key) {
    console.error('Sin --feed y sin AWIN_FEED_API_KEY: no hay de dónde leer el feed.');
    console.error('En local: node scripts/importar-honor.mjs --feed=/ruta/al/feed.csv.gz');
    process.exit(2);
  }
  const { feedId } = TIENDAS.honor;
  // columnas y formato estándar de Awin; la key NO se imprime.
  const url = `https://productdata.awin.com/datafeed/download/apikey/${key}/fid/${feedId}/format/csv/delimiter/%2C/compression/gzip/`;
  const res = await fetch(url);
  if (!res.ok) { console.error(`Descarga de Awin falló: HTTP ${res.status}`); process.exit(2); }
  const buf = Buffer.from(await res.arrayBuffer());
  let txt;
  try { txt = gunzipSync(buf).toString('utf8'); } catch { txt = buf.toString('utf8'); }
  return { txt, origen: `Awin feed ${feedId}` };
}

// ── clasificación por nombre (a categorías que YA existen) ──────────────────────
// Orden: primero las palabras de TIPO de producto (un celular/tablet en paquete puede mencionar
// "charger" o "keyboard"), y solo si no es ninguno se mira si es un accesorio suelto. Al revés,
// un «Pad X9a … US Charger» caía en accesorio por traer un cargador en la caja.
function clasificar(nombre) {
  const n = nombre.toLowerCase();
  if (/\bgarant[ií]a\b/.test(n)) return { tipo: 'garantia', categoria: null };
  if (/\b(watch|band)\b/.test(n)) return { tipo: 'producto', categoria: 'tecnologia_smartwatches' };
  if (/\b(earbuds|buds|choice|audio|aud[ií]fon)/.test(n)) return { tipo: 'producto', categoria: 'tecnologia_audifonos' };
  if (/\b(pad|tablet)\b/.test(n)) return { tipo: 'producto', categoria: 'tecnologia_tablets' };
  if (/\b(magicbook|laptop|notebook)\b/.test(n)) return { tipo: 'producto', categoria: 'laptops' };
  if (/\b(adapter|charger|cargador|case|funda|stand|cable|protector)\b/.test(n)) return { tipo: 'accesorio', categoria: null };
  return { tipo: 'producto', categoria: 'celulares_android' }; // Magic, X-series, 50/70/90/400/600e, V2/V3…
}

const COLORES = /\b(negro|blanco|gris|plata|plateado|dorado|oro|verde|azul|cian|celeste|naranja|rojo|morado|p[uú]rpura|violeta|rosa|rosado|marr[oó]n|beige|titanio|grafito|medianoche|esmeralda|zafiro|terciopelo|solar|jade|glaciar|meteoro)\b[^,/]*/i;

// ── parseo de RAM física / virtual / almacenamiento / modelo / color (del nombre) ──
function parseNombre(nombre, categoria) {
  const avisos = [];
  let ram = null, ramVirtual = null, almacenamiento = null;

  /* RAM física, RAM virtual y capacidad: todas salen del nombre. La regla, con sus dos trampas
     (el paréntesis a los dos lados del «GB» y la «B» final que a veces falta), vive en
     `_honor-especs.js` para que la compartan el alta y el repaso de lo ya publicado. */
  ({ ram, ramVirtual, almacenamiento } = memoriaDe(nombre));

  if (ram == null && (categoria === 'celulares_android' || categoria === 'tecnologia_tablets' || categoria === 'laptops')) {
    avisos.push('no se pudo leer RAM/almacenamiento del nombre');
  }

  // modelo: de «HONOR » hasta el primer token de RAM/GB, o la primera coma, o un guion suelto.
  let modelo = nombre.replace(/^honor\s+/i, '');
  const corte = modelo.search(/\s*\d+\s*GB|\s*\d+\+\d+|,|\s-\s|\s+5G\b|\s+Dual\b/i);
  if (corte > 0) modelo = modelo.slice(0, corte);
  modelo = modelo.trim();
  if (!modelo || modelo.length > 40) avisos.push(`modelo dudoso: "${modelo}"`);

  // color CRUDO (sin validar): solo si el nombre trae una palabra de color conocida; si no, null.
  // Mejor vacío que una basura como «+256GB». Se completa a mano en el Centro.
  let colorCrudo = null;
  const cm = nombre.match(COLORES);
  if (cm) {
    colorCrudo = cm[0].replace(/\b(dual\s*sim|dual\s*card|single\s*card|5G|liberado|-?paquete|operador|nuevo|sellado|inbox|keyboard|wifi|lte|only)\b/gi, '').replace(/[-–\s]+$/, '').trim() || null;
  }

  /* Lo que el nombre dice además de RAM/capacidad/color: pantalla, procesador, sistema, batería…
     Una sola regla, compartida con el alta y con el repaso de lo ya publicado. */
  const especs = especsDeNombre(nombre, categoria);

  return { ram, ramVirtual, almacenamiento, modelo, colorCrudo, especs, avisos };
}

function ean13ok(s) {
  if (!/^\d{13}$/.test(s)) return false;
  const d = s.split('').map(Number); const c = d.pop();
  let sum = 0; d.forEach((n, i) => sum += n * (i % 2 ? 3 : 1));
  return (10 - (sum % 10)) % 10 === c;
}

// ── principal ───────────────────────────────────────────────────────────────
const { txt, origen } = await leerFeed();
const rows = parseCSV(txt);
const header = rows[0];
const data = rows.slice(1).filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));

const hoy = new Date().toISOString().slice(0, 10);
const items = [];
const resumen = { total: data.length, porCategoria: {}, garantias: 0, accesorios: 0, eanInvalido: 0, sinParseo: 0 };

for (const o of data) {
  const nombre = (o.product_name || '').trim();
  const { tipo, categoria } = clasificar(nombre);
  const ean = (o.merchant_product_id || '').trim();
  const precio = parseFloat(o.search_price);
  const old = parseFloat(o.product_price_old);
  const precioAntes = (isFinite(old) && isFinite(precio) && old > precio) ? old : null;

  const sp = parseNombre(nombre, categoria);
  const avisos = [...sp.avisos];
  if (ean && !ean13ok(ean) && !/^\d{14}$/.test(ean)) { avisos.push(`EAN con dígito de control inválido: ${ean}`); resumen.eanInvalido++; }
  if (tipo === 'garantia') resumen.garantias++;
  else if (tipo === 'accesorio') resumen.accesorios++;
  else resumen.porCategoria[categoria] = (resumen.porCategoria[categoria] || 0) + 1;
  if (sp.avisos.length) resumen.sinParseo++;

  const oferta = nuevaOferta('honor', {
    precio: isFinite(precio) ? precio : null,
    precioAntes,
    link: (o.aw_deep_link || '').trim() || null,
    idExterno: ean || null,     // el EAN es la llave de cruce con ML
    estado: 'sin_verificar',    // in_stock del feed no es fiable; se verifica abriendo el enlace
    fecha: hoy,
  });

  items.push({
    fuente: 'honor-awin',
    id: `honor-${ean || o.aw_product_id}`,
    awId: o.aw_product_id,
    ean: ean || null,
    mpn: (o.mpn || '').trim() || null,
    tipo,                       // producto | accesorio | garantia
    categoria,                  // clave de merged-admin.json, o null (accesorio/garantía)
    estado: 'pendiente',        // pendiente | vinculado | publicado | descartado
    mlId: null,                 // se llena al vincular con una ficha de ML
    nombre,
    marca: 'honor',
    modelo: sp.modelo || null,
    ram: sp.ram,                // RAM FÍSICA (GB)
    ramVirtual: sp.ramVirtual,  // RAM virtual/expandida (GB), informativo
    almacenamiento: sp.almacenamiento, // GB
    colorCrudo: sp.colorCrudo,  // del nombre, SIN validar
    especs: sp.especs,          // pantalla, procesador, sistema… leídos del nombre (_honor-especs.js)
    gtin: ean ? [ean] : [],
    imagen: (o.merchant_image_url || '').trim() || (o.aw_image_url || '').trim() || null,
    fichaUrl: (o.merchant_deep_link || '').trim() || null, // honor.com, solo para verificar
    parent: o.parent_product_id || null,
    oferta,
    _avisos: avisos,
  });
}

const salida = { generado: new Date().toISOString(), tienda: 'honor', origen, resumen, productos: items };

console.log(`Feed: ${origen}`);
console.log(`Filas: ${resumen.total}  ·  garantías(excluibles): ${resumen.garantias}  ·  accesorios: ${resumen.accesorios}  ·  EAN inválido: ${resumen.eanInvalido}  ·  con avisos de parseo: ${resumen.sinParseo}`);
console.log('Por categoría del sitio:');
for (const [k, v] of Object.entries(resumen.porCategoria)) console.log(`  ${k.padEnd(24)} ${v}`);

if (DRY) { console.log('\n--dry-run: no se escribió nada.'); }
else { writeFileSync(SALIDA, JSON.stringify(salida, null, 1)); console.log(`\nEscrito: ${SALIDA} (${items.length} productos)`); }
