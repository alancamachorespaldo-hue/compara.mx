#!/usr/bin/env node
/**
 * sync-social.mjs — lleva `estrellas` y `vendidos` de merged-admin.json al array JS de la página,
 * para que las tarjetas los pinten (lo hace `assets/js/cmx-list.js`). (29-nov-2026)
 *
 * DE DÓNDE SALEN. La tarjeta del perfil de afiliado («Calificación 4.8 de 5 estrellas. Más de
 * 10mil productos vendidos»), que `resolverAfiliado()` lee y `precios-por-link.mjs` escribe en la
 * base en cada corrida. Como no son el precio, `escribirPrecios`/`sync-html` no los sincronizan;
 * este script cierra ese hueco para CUALQUIER categoría registrada en categorias.js.
 *
 * Empareja por `linkML` (único por producto; el id de la página no es el de la base). Actualiza el
 * campo si la tarjeta ya lo tiene, lo inserta tras `precioML` si falta. Solo escribe lo que la base
 * tiene (no pisa con nulos). Parsea el array antes de escribir: si quedara roto, no escribe nada.
 * Omite las páginas de familias (celulares).
 *
 * Uso: node scripts/sync-social.mjs --categoria=a,b | --todas [--aplicar]
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { entradas } from './categorias.js';
import { locateArray, topBlocks } from './_html-precios.js';

const ROOT = resolve(import.meta.dirname, '..');
const ADMIN = resolve(ROOT, 'scripts/merged-admin.json');
const APLICAR = process.argv.includes('--aplicar');
const TODAS = process.argv.includes('--todas');
const arg = n => process.argv.find(a => a.startsWith('--' + n + '='))?.split('=').slice(1).join('=');
const CATS = (arg('categoria') ?? '').split(',').filter(Boolean);

/** Actualiza o inserta un campo numérico en el bloque, sin romper el estilo. */
function setCampo(block, key, val) {
  const rx = new RegExp('(["\']?\\b' + key + '["\']?\\s*:\\s*)(?:null|-?[\\d.]+|"[^"]*"|\'[^\']*\')');
  if (rx.test(block)) return block.replace(rx, '$1' + val);
  const trasPrecio = /(["']?\bprecioML["']?\s*:\s*(?:null|-?[\d.]+))/;
  if (trasPrecio.test(block)) return block.replace(trasPrecio, '$1, ' + key + ': ' + val);
  const trasPrecio2 = /(["']?\bprecio["']?\s*:\s*(?:null|-?[\d.]+))/;
  if (trasPrecio2.test(block)) return block.replace(trasPrecio2, '$1, ' + key + ': ' + val);
  return block.replace('{', '{ ' + key + ': ' + val + ',');
}

const db = JSON.parse(readFileSync(ADMIN, 'utf8'));
const objetivo = TODAS ? entradas() : entradas().filter(([c, cat]) => CATS.includes(c) || CATS.includes(cat.datos));
if (!TODAS && !CATS.length) { console.error('Uso: node scripts/sync-social.mjs --categoria=a,b | --todas [--aplicar]'); process.exit(2); }

let tot = 0;
for (const [clave, cat] of objetivo) {
  const base = db[cat.datos || clave];
  if (!Array.isArray(base)) { console.log(`· ${clave}: sin datos`); continue; }
  if ((cat.tipo ?? 'plano') === 'familias') { console.log(`· ${clave}: familias, se omite`); continue; }
  const abs = resolve(ROOT, cat.file);
  if (!existsSync(abs)) { console.log(`· ${clave}: no existe ${cat.file}`); continue; }
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, cat.varName);
  if (!loc) { console.log(`· ${clave}: sin array ${cat.varName}`); continue; }
  const arrayText = html.slice(loc.start, loc.end);
  const porLink = new Map();
  for (const p of base) if (p.linkML) porLink.set(p.linkML, p);
  let text = arrayText, cambios = 0;
  const blocks = topBlocks(arrayText).sort((a, b) => b.s - a.s);
  for (const b of blocks) {
    const p = b.linkML ? porLink.get(b.linkML) : null;
    if (!p) continue;
    let bloque = text.slice(b.s, b.e);
    const antes = bloque;
    if (typeof p.estrellas === 'number' && p.estrellas > 0) bloque = setCampo(bloque, 'estrellas', p.estrellas);
    if (typeof p.vendidos === 'number' && p.vendidos > 0) bloque = setCampo(bloque, 'vendidos', p.vendidos);
    if (bloque === antes) continue;
    text = text.slice(0, b.s) + bloque + text.slice(b.e);
    cambios++;
  }
  try { const arr = new Function('return ' + text)(); if (!Array.isArray(arr)) throw new Error('no es un array'); }
  catch (e) { console.log(`· ${clave}: NO se escribe, el array quedaría roto (${e.message})`); continue; }
  console.log(`· ${clave}: ${cambios} tarjetas con estrellas/ventas`);
  tot += cambios;
  if (cambios && APLICAR) writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
}
console.log(APLICAR ? `\n✅ ${tot} tarjetas actualizadas.` : `\n(ensayo) ${tot} tarjetas se actualizarían. Agrega --aplicar para escribir.`);
