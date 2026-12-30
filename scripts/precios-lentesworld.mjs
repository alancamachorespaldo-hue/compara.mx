#!/usr/bin/env node
/**
 * precios-lentesworld.mjs — precio y existencias de las ofertas de LentesWorld, gemelo de
 * precios-xiaomi.mjs. Corre una vez al día en precios-honor.yml.
 *
 *   node scripts/precios-lentesworld.mjs [--aplicar] [--max-salto=25] [--umbral=2] [--feed=archivo.csv[.gz]]
 *
 * Todo sale del feed de Awin 116777 (~95,000 filas; se lee en flujo y se guarda solo lo nuestro).
 * Su `in_stock` es 1 en todas las filas, así que no dice nada: lo que sí dice algo es que la fila
 * DESAPAREZCA. Un producto que falta en dos corridas seguidas queda agotado, y vuelve solo.
 * El sitio de la tienda bloquea a los programas y el enlace de Awin nunca se abre: sería un clic falso.
 *
 * Candados: sin llave o con error de red no toca nada; un feed con menos de MIN_FILAS filas está
 * incompleto y no se usa; si falta más de la mitad de lo nuestro no se escribe nada; tope de salto.
 * La llave viaja en las URL de Awin: ninguna se imprime, ni en un error.
 */
import { createReadStream, readFileSync, writeFileSync } from 'fs';
import { Readable } from 'stream';
import { createGunzip } from 'zlib';
import { resolve } from 'path';
import { CATEGORIAS } from './categorias.js';
import { anotarOfertas } from './_html-precios.js';
import { TIENDAS } from './tiendas.js';

const args = process.argv.slice(2);
const val = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const APLICAR = args.includes('--aplicar');
const MAX_SALTO = Number(val('max-salto', 25)) / 100, UMBRAL = Math.max(1, Number(val('umbral', 2))), MIN_FILAS = 50000;
const HOY = new Date().toISOString().slice(0, 10), BASE = 'scripts/merged-admin.json', T = TIENDAS.lentesworld;
const base = JSON.parse(readFileSync(BASE, 'utf8'));

const filas = [];
for (const [cat, arr] of Object.entries(base)) if (Array.isArray(arr)) for (const p of arr) {
  const of = (Array.isArray(p.ofertas) ? p.ofertas : []).find((o) => o && o.tienda === 'lentesworld');
  if (of) filas.push({ cat, p, of });
}
if (!filas.length) { console.log('LentesWorld: no hay ofertas que revisar.'); process.exit(); }

/** Lee un CSV en flujo y llama a `fila(celdas)` por renglón. Aguanta comillas y saltos dentro de una celda. */
async function leerCSV(flujo, fila) {
  let f = [], c = '', q = false, pend = false;
  flujo.setEncoding('utf8');
  for await (const t of flujo) for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (pend) { pend = false; if (ch === '"') { c += '"'; continue; } q = false; }
    if (q) { if (ch === '"') pend = true; else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { f.push(c); c = ''; }
    else if (ch === '\n') { f.push(c); fila(f); f = []; c = ''; }
    else if (ch !== '\r') c += ch;
  }
  if (c || f.length) { f.push(c); fila(f); }
}

async function abrirFeed() {
  const local = val('feed');
  if (local) return /\.gz$/.test(local) ? createReadStream(local).pipe(createGunzip()) : createReadStream(local);
  const key = process.env.AWIN_FEED_API_KEY;
  if (!key) throw new Error('falta AWIN_FEED_API_KEY');
  const pedir = async (url, que) => {
    let r; try { r = await fetch(url, { signal: AbortSignal.timeout(600000) }); } catch { throw new Error(`no se pudo leer ${que}`); }
    if (!r.ok) throw new Error(`${que} respondió ${r.status}`);
    return r;
  };
  const lista = [];
  const r = await pedir(`https://ui.awin.com/productdata-darwin-download/publisher/${T.publisherId}/${key}/1/feedList`, 'la lista de feeds de Awin');
  await leerCSV(Readable.from([await r.text()]), (f) => lista.push(f));
  const H = lista[0].map((h) => h.replace(/^\uFEFF/, '').trim()), cId = H.findIndex((h) => /feed\s*id/i.test(h)), cUrl = H.findIndex((h) => /^url$/i.test(h));
  const mia = lista.find((f) => cId >= 0 && f[cId] === T.feedId);
  if (!mia || cUrl < 0 || !mia[cUrl]) throw new Error(`la lista de Awin no trae el feed ${T.feedId}`);
  return Readable.fromWeb((await pedir(mia[cUrl], 'el feed')).body).pipe(createGunzip());
}

const quiero = new Set(filas.map((f) => String(f.of.idExterno))), leido = new Map();
let H = null, n = 0;
for (let i = 1; ; i++) {
  try {
    H = null; n = 0; leido.clear();
    await leerCSV(await abrirFeed(), (f) => {
      if (!H) { H = Object.fromEntries(f.map((h, k) => [h.replace(/^\uFEFF/, '').trim(), k])); return; }
      n++;
      const id = f[H.merchant_product_id];
      if (quiero.has(id)) leido.set(id, { p: f[H.aw_product_id], precio: Number(f[H.search_price]), moneda: f[H.currency], stock: f[H.in_stock] });
    });
    break;
  } catch (e) {
    const que = /^(falta|la lista|el feed|no se pudo)/.test(e.message) ? e.message : 'la descarga se cortó';
    if (i === 3 || /^falta/.test(que)) { console.error(`✗ LentesWorld: ${que}. No se toca nada.`); process.exit(1); }
    await new Promise((r) => setTimeout(r, 15000 * i));
  }
}
if (n < MIN_FILAS && !args.includes('--parcial')) { console.error(`🚨 FRENO: el feed trajo ${n} filas y se esperan más de ${MIN_FILAS}. No se escribe nada.`); process.exit(1); }
const faltan = filas.filter((f) => !leido.has(String(f.of.idExterno))).length;
if (faltan * 2 > filas.length) { console.error(`🚨 FRENO: faltan ${faltan} de ${filas.length} de nuestros productos. No se escribe nada.`); process.exit(1); }

const paginas = {}, cuenta = { iguales: 0, cambiaron: 0, agotados: 0, saltos: 0 };
for (const { cat, p, of } of filas) {
  const m = leido.get(String(of.idExterno)), di = (t) => console.log(`  ${p.nombre}: ${t}`);
  if (!m || m.stock === '0' || m.moneda !== 'MXN' || !(m.precio > 0) || !/^\d+$/.test(m.p)) {
    of._fallos = (of._fallos || 0) + 1;
    if (of._fallos >= UMBRAL) of.estado = 'agotado';
    cuenta.agotados++;
    di(of.estado === 'agotado' ? 'agotado, no se muestra' : `ya no viene en el feed, en observación (${of._fallos}/${UMBRAL})`);
  } else {
    if (of.precio && Math.abs(m.precio - of.precio) / of.precio > MAX_SALTO) { cuenta.saltos++; di(`salto ${of.precio} → ${m.precio}; no se escribe`); continue; }
    if (of.precio && m.precio < of.precio) of.precioAntes = Math.max(of.precioAntes || 0, of.precio);
    else if (of.precioAntes && m.precio >= of.precioAntes) of.precioAntes = null;
    if (of.precio !== m.precio) { cuenta.cambiaron++; di(`${of.precio} → ${m.precio}`); } else cuenta.iguales++;
    Object.assign(of, { precio: m.precio, link: `https://www.awin1.com/pclick.php?p=${m.p}&a=${T.publisherId}&m=${T.advertiserId}`, estado: 'disponible', _fallos: 0 });
  }
  of.fecha = HOY;
  (paginas[cat] ||= []).push({ match: { linkML: p.linkML, id: p.id }, ofertas: p.ofertas });
}
console.log(`LentesWorld: ${filas.length} revisados en ${n} filas ·`, JSON.stringify(cuenta));
if (!APLICAR) { console.log('Simulacro: nada escrito.'); process.exit(); }
writeFileSync(BASE, JSON.stringify(base, null, 2));
for (const [cat, items] of Object.entries(paginas)) {
  const c = CATEGORIAS[cat], r = anotarOfertas(resolve(c.file), c.varName, items);
  console.log(`${cat}: ${r.escritos}/${items.length} en la página${r.ok ? '' : ' — ' + r.motivo}`, ...(r.fallos || []).map((x) => x.match.id + ' ' + x.motivo));
  if (!r.ok || (r.fallos || []).length) process.exitCode = 1;
}
