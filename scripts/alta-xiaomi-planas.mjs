#!/usr/bin/env node
/**
 * alta-xiaomi-planas.mjs — da de alta los relojes y pulseras (/tecnologia/smartwatches/), los audífonos,
 * las televisiones, las freidoras o los equipos de streaming que la tienda de Xiaomi vende HOY y que no tienen su botón.
 *
 *   node scripts/alta-xiaomi-planas.mjs --tipo=relojes|audifonos|televisiones|freidoras|streaming [--solo=modelo,modelo] [--aplicar]
 *
 * Una tarjeta por modelo, con el color más barato que haya. Las características salen de `relojes`
 * `audifonos`… (la clave del tipo) en xiaomi-fichas.json (la ficha oficial, leída a mano; lo que no dice no se escribe),
 * y `ligar` dice qué tarjetas nuestras ya son ese modelo y con qué color: a esas solo se les agrega
 * el botón. Se puede repetir sin duplicar.
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { CATEGORIAS } from './categorias.js';
import { agregarProductos, anotarOfertas } from './_html-precios.js';
import { nuevaOferta, ponerOferta, validarOferta } from './tiendas.js';
import { leerModelo, mejorColor, varianteDe, enlaceDe } from './resolver-xiaomi.mjs';

const APLICAR = process.argv.includes('--aplicar');
const TIPOS = { relojes: { cat: 'tecnologia_smartwatches', marca: 'reloj' }, audifonos: { cat: 'tecnologia_audifonos', marca: 'audifono' },
  televisiones: { cat: 'televisiones', marca: 'tele' }, freidoras: { cat: 'freidoras', marca: 'freidora' }, streaming: { cat: 'streaming', marca: 'stream' } };
const TIPO = (process.argv.find((a) => a.startsWith('--tipo=')) || '').slice(7);
if (!TIPOS[TIPO]) { console.error('✗ Falta --tipo=' + Object.keys(TIPOS).join('|') + '.'); process.exit(1); }
const { cat: CAT, marca: MARCA } = TIPOS[TIPO], { file, varName } = CATEGORIAS[CAT], PAG = resolve(file);
const SOLO = process.argv.find((a) => a.startsWith('--solo='))?.slice(7).split(',');
const BASE = 'scripts/merged-admin.json', HOY = new Date().toISOString().slice(0, 10);
const leer = (f) => JSON.parse(readFileSync(f, 'utf8'));
const base = leer(BASE), arr = base[CAT], FICHAS = leer('scripts/xiaomi-fichas.json')[TIPO];
const VAR = leer('scripts/xiaomi-enlaces.json').variantes;
const parar = (t) => { console.error('✗ ' + t + ' No se escribe nada.'); process.exit(1); };
const llave = (v) => v.slug + (v.grupo ? '-' + v.grupo : '');
const tiene = (p) => (p.ofertas || []).some((o) => o.tienda === 'xiaomi');

const con = new Set();
for (const p of arr) for (const o of p.ofertas || []) { const v = o.tienda === 'xiaomi' && varianteDe(o.idExterno); if (v) con.add(llave(v)); }
const modelos = new Map();
for (const [gid, v] of Object.entries(VAR)) if (v[MARCA] && (!SOLO || SOLO.includes(llave(v))) && !modelos.has(llave(v))) modelos.set(llave(v), gid);

const leidos = new Map(), slugs = [...new Set([...modelos.values()].map((g) => VAR[g].slug))];
// De 4 en 4: con todos a la vez la tienda deja varios sin contestar.
const cola = [...slugs];
await Promise.all([1, 2, 3, 4].map(async () => { for (let s; (s = cola.shift());) try { leidos.set(s, await leerModelo(s)); } catch (e) { leidos.set(s, e); } }));

const out = { ligados: [], nuevos: [], agotados: [], sinLeer: [], sinFicha: [] };
const productos = [], ofertasPag = [];
const oferta = (m) => {
  const of = nuevaOferta('xiaomi', { precio: m.precio, link: enlaceDe(m.gid), idExterno: m.gid, estado: 'disponible', fecha: HOY });
  const mal = validarOferta(of);
  if (mal.length) parar(`${VAR[m.gid].n}: ${mal.join('; ')}.`);
  return of;
};
for (const [k, gid] of modelos) {
  const r = leidos.get(VAR[gid].slug), ficha = FICHAS[k];
  if (r instanceof Error) { out.sinLeer.push(k); continue; }
  const m = mejorColor(gid, r);
  if (!m.disponible) { if (!con.has(k)) out.agotados.push(k); continue; }
  if (!ficha) { out.sinFicha.push(k); continue; }
  if (ficha.ligar) {
    for (const [id, suGid] of Object.entries(ficha.ligar)) {
      const p = arr.find((x) => String(x.id) === id);
      if (!p || p._eliminado || !p.linkML) { out.sinFicha.push(`${k}: la tarjeta ${id} ya no está a la venta`); continue; }
      if (tiene(p)) continue;
      const x = mejorColor(suGid, r);
      ponerOferta(p, oferta(x));
      ofertasPag.push({ match: { linkML: p.linkML, id: p.id }, ofertas: p.ofertas });
      out.ligados.push(`${p.nombre} · ML $${p.precioML} · Xiaomi $${x.precio} (${VAR[x.gid].n})`);
    }
    continue;
  }
  if (con.has(k)) continue;
  if (arr.some((p) => p.id === k)) parar(`${k} ya existe en la base.`);
  const img = r.get(m.gid).img;
  if (!img) { out.sinFicha.push(`${k}: sin foto`); continue; }
  productos.push({ id: k, nombre: ficha.nombre, marca: 'Xiaomi', mlId: null, linkML: null, precioML: null, linkAmz: null, precioAmz: null, imagen: img,
    ...(CATEGORIAS[CAT].descubrir?.especsPlanas ? { img, ...ficha.especs } : { especs: ficha.especs }), activo: true, estadoML: 'xiaomi', ofertas: [oferta(m)], _altaFecha: HOY, _fichaXiaomi: `https://www.mi.com/mx/product/${VAR[gid].slug}/` });
  out.nuevos.push(`${ficha.nombre} · $${m.precio} (${VAR[m.gid].n})`);
}
for (const [k, l] of Object.entries(out)) if (l.length) console.log(`${k}: ${l.length}\n   ${l.join('\n   ')}`);

// Freidoras y streaming guardan `especs` en la base y campos sueltos en la página; solo entran los que la página ya usa.
const enPagina = productos.map((p) => ({ ...p.especs, img: p.imagen, ...p }));
const antes = readFileSync(PAG, 'utf8');
const r1 = productos.length ? agregarProductos(PAG, varName, 'plano', enPagina, { incluir: ['ofertas'], dryRun: !APLICAR }) : { ok: true, agregados: 0 };
const bien = r1.ok && r1.agregados === productos.length;
const r2 = bien && ofertasPag.length ? anotarOfertas(PAG, varName, ofertasPag, { dryRun: !APLICAR }) : { ok: true, fallos: [] };
if (!bien || !r2.ok || (r2.fallos || []).length) {
  if (APLICAR) writeFileSync(PAG, antes);
  parar('La página no quedó como se pidió: ' + JSON.stringify([r1, r2]).slice(0, 400) + '.');
}
if (!APLICAR) { console.log('Simulacro: nada escrito.'); process.exit(); }
arr.push(...productos);
writeFileSync(BASE, JSON.stringify(base, null, 2));
console.log(`Escrito: ${productos.length} tarjetas nuevas y ${ofertasPag.length} botones.`);
