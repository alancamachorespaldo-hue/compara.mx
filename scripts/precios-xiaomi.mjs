#!/usr/bin/env node
/**
 * precios-xiaomi.mjs — precio y existencias de las ofertas de Xiaomi, gemelo de precios-honor.mjs.
 * Corre en precios-honor.yml (una vez al día), después de HONOR.
 *
 *   node scripts/precios-xiaomi.mjs [--aplicar] [--max-salto=25] [--umbral=2]
 *   node scripts/precios-xiaomi.mjs --vincular=<categoria>:<id>=<gid>,… [--aplicar]
 *
 * `--vincular` agrega la oferta a un producto que ya está publicado. Quien vincula responde de que
 * sea el mismo modelo; la RAM y la capacidad las comprueba el script y rechaza lo que no coincide.
 *
 * Candados: un error de lectura no toca nada; lo agotado se confirma en dos corridas (al vincular,
 * de inmediato: aún no se anunciaba) y vuelve solo; tope de salto del 25%; y si falla más de la
 * mitad de las lecturas no se escribe nada. El precio es el del color más barato con existencias, y
 * el enlace abre ese mismo color. Después de --aplicar: sync-pausas.js.
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { CATEGORIAS } from './categorias.js';
import { anotarOfertas } from './_html-precios.js';
import { nuevaOferta, ponerOferta } from './tiendas.js';
import { leerModelo, mejorColor, varianteDe, enlaceDe } from './resolver-xiaomi.mjs';

const args = process.argv.slice(2);
const val = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const APLICAR = args.includes('--aplicar');
const MAX_SALTO = Number(val('max-salto', 25)) / 100;
const UMBRAL = Math.max(1, Number(val('umbral', 2)));
const HOY = new Date().toISOString().slice(0, 10);
const BASE = 'scripts/merged-admin.json';
const base = JSON.parse(readFileSync(BASE, 'utf8'));
const deXiaomi = (p) => (Array.isArray(p.ofertas) ? p.ofertas : []).find((o) => o && o.tienda === 'xiaomi');
const n = (x) => parseInt(String(x ?? ''), 10) * (/tb/i.test(String(x)) ? 1024 : 1);

const nuevos = new Set();
for (const par of (val('vincular', '') || '').split(',').filter(Boolean)) {
  const [quien, gid] = par.split('='), [cat, id] = quien.split(':');
  const p = (base[cat] || []).find((x) => String(x.id) === id), v = varianteDe(gid);
  if (!p || !v) { console.error(`✗ ${par}: ${p ? 'ese gid no tiene enlace' : 'no está en la base'}`); process.exitCode = 1; continue; }
  const m = /(\d+)\s*(GB|TB)\s*\/\s*(\d+)\s*GB/i.exec(p.nombre || '');
  if (!m || n(m[1] + m[2]) !== v.gb || n(m[3]) !== v.ram) { console.error(`✗ ${par}: «${p.nombre}» no coincide con «${v.n}»`); process.exitCode = 1; continue; }
  ponerOferta(p, nuevaOferta('xiaomi', { link: enlaceDe(gid), idExterno: gid }));
  nuevos.add(p);
}

const filas = [];
for (const [cat, arr] of Object.entries(base)) if (Array.isArray(arr)) for (const p of arr) {
  const of = deXiaomi(p);
  if (of && (!nuevos.size || nuevos.has(p))) filas.push({ cat, p, of, v: varianteDe(of.idExterno) });
}
if (!filas.length) { console.log('Xiaomi: no hay ofertas que revisar.'); process.exit(); }

// Una lectura por modelo, de cuatro en cuatro.
const slugs = [...new Set(filas.filter((f) => f.v).map((f) => f.v.slug))], leidos = new Map();
for (let i = 0; i < slugs.length; i += 4) await Promise.all(slugs.slice(i, i + 4).map(async (s) => {
  try { leidos.set(s, await leerModelo(s)); } catch (e) { leidos.set(s, e); }
}));

const malas = slugs.filter((s) => leidos.get(s) instanceof Error).length;
if (malas * 2 > slugs.length) {
  console.error(`🚨 FRENO: fallaron ${malas} de ${slugs.length} lecturas de mi.com. No se escribe nada.`);
  process.exit(1);
}

const paginas = {};
for (const f of filas) {
  const { of, v, p, cat } = f, r = v ? leidos.get(v.slug) : new Error('su gid no está en xiaomi-enlaces.json');
  const di = (t) => console.log(`  ${p.nombre}: ${t}`);
  if (r instanceof Error) { di(`sin leer (${r.message}); no se toca`); if (!nuevos.has(p)) continue; }
  const m = r instanceof Error ? { disponible: false } : mejorColor(of.idExterno, r);
  if (!m.disponible) {
    of._fallos = (of._fallos || 0) + 1;
    if (nuevos.has(p) || of._fallos >= UMBRAL) of.estado = 'agotado';
    di(of.estado === 'agotado' ? 'agotado, no se muestra' : `sin existencias, en observación (${of._fallos}/${UMBRAL})`);
  } else {
    if (of.precio && Math.abs(m.precio - of.precio) / of.precio > MAX_SALTO) { di(`salto ${of.precio} → ${m.precio}; no se escribe`); continue; }
    if (of.precio && m.precio < of.precio) of.precioAntes = Math.max(of.precioAntes || 0, of.precio);
    else if (of.precioAntes && m.precio >= of.precioAntes) of.precioAntes = null;
    di(`${of.precio && of.precio !== m.precio ? of.precio + ' → ' : ''}$${m.precio} · ${varianteDe(m.gid).n}`);
    Object.assign(of, { precio: m.precio, idExterno: m.gid, link: enlaceDe(m.gid), estado: 'disponible', _fallos: 0 });
  }
  of.fecha = HOY;
  (paginas[cat] ||= []).push({ match: { linkML: p.linkML, id: p.id }, ofertas: p.ofertas });
}

if (!APLICAR) { console.log('Simulacro: nada escrito.'); process.exit(); }
writeFileSync(BASE, JSON.stringify(base, null, 2));
for (const [cat, items] of Object.entries(paginas)) {
  const c = CATEGORIAS[cat], r = anotarOfertas(resolve(c.file), c.varName, items);
  console.log(`${cat}: ${r.escritos}/${items.length} en la página${r.ok ? '' : ' — ' + r.motivo}`, ...(r.fallos || []).map((x) => x.match.id + ' ' + x.motivo));
  if (!r.ok || r.fallos.length) process.exitCode = 1;
}
