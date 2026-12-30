#!/usr/bin/env node
/**
 * alta-xiaomi-tablets.mjs — da de alta en /tecnologia/tablets/ las tablets que la tienda de Xiaomi
 * vende HOY y que no tienen su botón. Gemelo de alta-xiaomi.mjs (celulares).
 *
 *   node scripts/alta-xiaomi-tablets.mjs [--aplicar]
 *
 * Una tarjeta por modelo y RAM, con una opción por capacidad: en esta página la RAM es de la tarjeta.
 * Las características salen de `tablets` en xiaomi-fichas.json (la ficha oficial, leída a mano), y
 * `ligar` dice qué versión ya está publicada: a esa solo se le agrega el botón. Se puede repetir sin
 * duplicar. Después: sync-pausas, historico-tiendas y los contadores.
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { CATEGORIAS } from './categorias.js';
import { leerArray, agregarFamilias, anotarOfertas } from './_html-precios.js';
import { nuevaOferta, ponerOferta, validarOferta } from './tiendas.js';
import { leerModelo, mejorColor, varianteDe, enlaceDe } from './resolver-xiaomi.mjs';

const APLICAR = process.argv.includes('--aplicar');
const CAT = 'tecnologia_tablets', { file, varName } = CATEGORIAS[CAT], PAG = resolve(file);
const BASE = 'scripts/merged-admin.json', HOY = new Date().toISOString().slice(0, 10);
const leer = (f) => JSON.parse(readFileSync(f, 'utf8'));
const base = leer(BASE), arr = base[CAT], FICHAS = leer('scripts/xiaomi-fichas.json').tablets;
const VAR = leer('scripts/xiaomi-enlaces.json').variantes;
const pag = leerArray(PAG, varName);
if (!pag.ok) { console.error(pag.motivo); process.exit(1); }
const parar = (t) => { console.error('✗ ' + t + ' No se escribe nada.'); process.exit(1); };
const COLORES = { 'Mint Green': 'Verde menta', 'Graphite Gray': 'Gris grafito', 'Lavender Purple': 'Púrpura lavanda', 'Mist Blue': 'Azul', 'Gris Grafito': 'Gris grafito', 'Verde Pino': 'Verde pino' };
const color = (v) => {
  const c = v.n.replace(/\d+\s*GB\s*\+\s*\d+\s*[GT]B/i, '').replace(/^.*(\bPad|\d\S*|\bPro)\s+/i, '').trim();
  return COLORES[c] || c || null;
};
const llave = (v) => `${v.slug}|${v.ram}|${v.gb}|${v.grupo || ''}`;

const con = new Set();
for (const p of arr) for (const o of p.ofertas || []) { const v = o.tienda === 'xiaomi' && varianteDe(o.idExterno); if (v) con.add(llave(v)); }
const versiones = new Map();   // una por versión; el color lo decide mejorColor
for (const [gid, v] of Object.entries(VAR)) if (v.tablet && !con.has(llave(v)) && !versiones.has(llave(v))) versiones.set(llave(v), gid);

const leidos = new Map(), slugs = [...new Set([...versiones.values()].map((g) => VAR[g].slug))];
await Promise.all(slugs.map(async (s) => { try { leidos.set(s, await leerModelo(s)); } catch (e) { leidos.set(s, e); } }));

const out = { ligadas: [], nuevas: [], agotadas: [], sinLeer: [], sinFicha: [] };
const familias = new Map(), ofertasPag = [], productos = [];
const oferta = (m) => {
  const of = nuevaOferta('xiaomi', { precio: m.precio, link: enlaceDe(m.gid), idExterno: m.gid, estado: 'disponible', fecha: HOY });
  const mal = validarOferta(of);
  if (mal.length) parar(`${VAR[m.gid].n}: ${mal.join('; ')}.`);
  return of;
};
for (const gid of [...versiones.values()].sort((a, b) => VAR[a].gb - VAR[b].gb || VAR[a].ram - VAR[b].ram)) {
  const v = VAR[gid], r = leidos.get(v.slug), ficha = FICHAS[v.slug], t = `${v.slug} ${v.ram}+${v.gb}`;
  if (r instanceof Error) { out.sinLeer.push(t); continue; }
  const m = mejorColor(gid, r);
  if (!m.disponible) { out.agotadas.push(t); continue; }
  if (!ficha || v.grupo) { out.sinFicha.push(t); continue; }
  const lig = (ficha.ligar || {})[`${v.ram}+${v.gb}`];
  if (lig) {
    for (const [id, suGid] of Object.entries(lig)) {
      const p = arr.find((x) => x.id === id);
      if (!p || p._eliminado || !p.linkML) { out.sinFicha.push(`${id}: ya no está a la venta en su tarjeta`); continue; }
      const x = mejorColor(suGid, r);
      ponerOferta(p, oferta(x));
      ofertasPag.push({ match: { linkML: p.linkML, id }, ofertas: p.ofertas });
      out.ligadas.push(`${p.nombre} · ML $${p.precioML} · Xiaomi $${x.precio}`);
    }
    continue;
  }
  const kf = `${v.slug}-${v.ram}gb`, img = r.get(m.gid).img, c = color(varianteDe(m.gid));
  if (!familias.has(kf)) {
    if (pag.datos.some((f) => f.modeloBase === kf)) { out.sinFicha.push(`${t}: su tarjeta ya existe; agrega la capacidad a mano`); continue; }
    familias.set(kf, { modeloBase: kf, nombre: `${ficha.nombre}, ${v.ram} GB de RAM`, marca: 'Xiaomi', img, especs: { ...ficha.especs, ram: `${v.ram} GB` }, _opcCapacidad: [], _opcColor: [], variantes: [] });
  }
  const fam = familias.get(kf), id = `${kf}-${v.gb}gb`, of = oferta(m);
  if (arr.some((p) => p.id === id)) parar(`${id} ya existe en la base.`);
  fam.variantes.push({ id, etiqueta: v.gb >= 1024 ? `${v.gb / 1024} TB` : `${v.gb} GB`, storage: v.gb, color: c, precio: m.precio, precioML: null, linkML: null, mlId: null, estrellas: null, vendidos: null, ofertas: [of] });
  const especs = { ...fam.especs, almacenamiento: `${v.gb} GB` };
  if (c) especs.color = c;
  productos.push({ id, nombre: `${ficha.nombre} ${v.ram}GB + ${v.gb}GB`, marca: 'Xiaomi', mlId: null, linkML: null, precioML: null, linkAmz: null, precioAmz: null, imagen: img,
    especs, activo: true, estadoML: 'xiaomi', ofertas: [of], _altaFecha: HOY, _fichaXiaomi: `https://www.mi.com/mx/product/${v.slug}/`, _modeloBase: kf });
  out.nuevas.push(`${fam.nombre} · ${v.gb} GB · $${m.precio}`);
}
for (const [k, l] of Object.entries(out)) if (l.length) console.log(`${k}: ${l.length}\n   ${l.join('\n   ')}`);

const antes = readFileSync(PAG, 'utf8'), n = familias.size;
const r1 = n ? agregarFamilias(PAG, varName, [...familias.values()], { dryRun: !APLICAR }) : { ok: true, agregadas: 0 };
const bien = r1.ok && r1.agregadas === n;
const r2 = bien && APLICAR && ofertasPag.length ? anotarOfertas(PAG, varName, ofertasPag) : { ok: true, fallos: [] };
if (!bien || !r2.ok || r2.fallos.length) {
  if (APLICAR) writeFileSync(PAG, antes);
  parar('La página no quedó como se pidió: ' + JSON.stringify([r1, r2]).slice(0, 400) + '.');
}
if (!APLICAR) { console.log('Simulacro: nada escrito.'); process.exit(); }
arr.push(...productos);
writeFileSync(BASE, JSON.stringify(base, null, 2));
console.log(`Escrito: ${n} tarjetas con ${productos.length} versiones y ${ofertasPag.length} botones.`);
