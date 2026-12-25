#!/usr/bin/env node
/**
 * sync-enlaces-ml.mjs — El enlace de Mercado Libre de la base es el que abre el botón de la página.
 *
 * POR QUÉ EXISTE. `aplicar-productos.mjs` guarda en la base el enlace nuevo que se pega en el
 * Centro y lleva a la página el PRECIO, pero no el enlace. La corrida de precios trabaja con el
 * de la base, así que el botón se quedaba abriendo el viejo sin que nadie lo revisara: el
 * 25-dic-2026 los de dos iPhone y un complejo B abrían un paquete de proteína Birdman.
 *
 * Solo toca un producto con el MISMO id en la base y en la página (y, en las páginas planas, con un
 * nombre que se parezca, porque hay páginas cuyo id es el de otro producto). Lo que no puede
 * emparejar lo deja como está: check-site.js falla si queda a la vista.
 *
 * Uso: node scripts/sync-enlaces-ml.mjs [--aplicar]
 * Corre ANTES de sync-pausas.js.
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { entradas } from './categorias.js';
import { locateArray, escribirPrecios } from './_html-precios.js';

const ROOT = resolve(import.meta.dirname, '..');
const APLICAR = process.argv.includes('--aplicar');
const db = JSON.parse(readFileSync(resolve(ROOT, 'scripts/merged-admin.json'), 'utf8'));

const palabras = (s) => new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .split(/[^a-z0-9]+/).filter((w) => w.length > 2));
function seParecen(a, b) {
  const x = palabras(a), y = palabras(b);
  const comunes = [...x].filter((w) => y.has(w)).length;
  return comunes / Math.max(1, Math.min(x.size, y.size)) >= 0.5;
}

let total = 0;
for (const [clave, c] of entradas()) {
  const abs = resolve(ROOT, c.file);
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, c.varName);
  if (!loc) continue;
  let texto = html.slice(loc.start, loc.end);
  const datos = new Function('return ' + texto)();
  const items = c.tipo === 'familias' ? datos.flatMap((f) => f.variantes || []) : datos;
  const base = new Map((db[c.datos] || []).map((p) => [String(p.id), p]));
  const precios = [];

  for (const it of items) {
    if (!it || !it.linkML) continue;
    const p = base.get(String(it.id));
    if (!p || !p.linkML || p.linkML === it.linkML) continue;
    if (c.tipo !== 'familias' && !seParecen(it.nombre, p.nombre)) continue;
    // Un enlace que no es único en el array no dice a qué tarjeta pertenece.
    if (texto.split(it.linkML).length !== 2 || texto.includes(p.linkML)) {
      console.log(`  ⚠ ${clave}/${it.id}: el enlace está en más de un producto; revísalo a mano`);
      continue;
    }
    texto = texto.replace(it.linkML, () => p.linkML);
    if (p.precioML > 0) precios.push({ id: p.id, linkML: p.linkML, precio: p.precioML });
    console.log(`  ${clave}/${it.id}: ${it.linkML} → ${p.linkML}`);
    total++;
  }
  if (!precios.length && texto === html.slice(loc.start, loc.end)) continue;
  new Function('return ' + texto)(); // si no parsea, lanza y no se escribe
  if (!APLICAR) continue;
  writeFileSync(abs, html.slice(0, loc.start) + texto + html.slice(loc.end));
  if (precios.length) escribirPrecios(abs, c.varName, c.tipo, precios);
}
console.log(`${total} enlace(s) ${APLICAR ? 'actualizados' : 'por actualizar (usa --aplicar)'}`);
