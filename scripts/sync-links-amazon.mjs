#!/usr/bin/env node
/**
 * LLEVA EL ENLACE DE AMAZON DE LA BASE AL ARRAY JS DE SU PÁGINA (22-dic-2026).
 *
 * Por qué hace falta un script y no lo hace el que aplica los cambios: `aplicar-productos.mjs`
 * escribe en el array de la página el PRECIO y nada más, así que los 24 enlaces de cafeteras
 * que Alan pegó en el Centro entraron en `merged-admin.json` y la página siguió sin saberlo.
 * La tarjeta del listado lee el array, no la base, de modo que el botón de Amazon no podía
 * aparecer por mucho enlace que hubiera.
 *
 * QUÉ SE ESCRIBE Y QUÉ NO
 * · Solo un enlace SANO: con ASIN, con `tag=guiasdecomp01-20` y cuyo ASIN NO esté en más de un
 *   producto de la base. Esto último no es un detalle: hay 34 ASIN repartidos entre dos o tres
 *   productos —el mismo código en un omega 3, una creatina y un magnesio—, herencia de cargas
 *   viejas que los asignaron por posición. Solo uno de cada grupo puede ser el correcto y no se
 *   sabe cuál, así que no se publica ninguno. Es la misma regla que ya aplica
 *   `generar-paginas-producto.mjs`, aquí en el otro extremo del camino.
 * · Se escribe en su FORMA CANÓNICA `/dp/<ASIN>?tag=…`, no como viene: el de la base puede
 *   traer el rastro de la búsqueda del SiteStripe, 900 caracteres que mañana apuntan a otra
 *   posición de otra lista.
 * · NUNCA se pisa un enlace que la página ya tenga. Lo hace `escribirEspecs`, que solo rellena
 *   una clave vacía, y es a propósito: en varias categorías la página y la base divergen y el
 *   bueno es el de la página (ver CLAUDE.md, el caso de los 85 links compartidos de oct-2026).
 * · No se CREA la clave: si el array de esa categoría no tiene `linkAmz`, su tarjeta no lo
 *   pinta y un campo que nadie lee solo ensucia.
 *
 * Uso: node scripts/sync-links-amazon.mjs [--categoria=a,b|--todas] [--aplicar]
 * Sin `--aplicar` solo dice lo que haría. Después: `node scripts/check-site.js`.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escribirEspecs, leerArray } from './_html-precios.js';
import { CATEGORIAS } from './categorias.js';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TAG = 'guiasdecomp01-20';
const args = process.argv.slice(2);
const aplicar = args.includes('--aplicar');
const todas = args.includes('--todas');
const pedidas = (args.find(a => a.startsWith('--categoria=')) || '').slice(12).split(',').filter(Boolean);

const asinDe = (u) => {
  const m = /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Za-z0-9]{10})(?![A-Za-z0-9])/.exec(u)
         || /[?&]asin=([A-Za-z0-9]{10})(?![A-Za-z0-9])/i.exec(u);
  return m ? m[1].toUpperCase() : null;
};

const BASE = JSON.parse(readFileSync(resolve(RAIZ, 'scripts/merged-admin.json'), 'utf8'));

/* Cuántos productos de TODA la base comparten cada ASIN. Se cuenta sobre la base entera y no
   sobre la categoría que se sincroniza: los grupos cruzan categorías, así que mirando solo
   cafeteras no se vería que ese código es también de un omega 3. */
const cuantos = new Map();
for (const lista of Object.values(BASE)) {
  if (!Array.isArray(lista)) continue;
  for (const p of lista) {
    const a = p && p.linkAmz ? asinDe(String(p.linkAmz)) : null;
    if (a) cuantos.set(a, (cuantos.get(a) || 0) + 1);
  }
}

const claves = todas ? Object.keys(CATEGORIAS) : (pedidas.length ? pedidas : []);
if (!claves.length) {
  console.error('Dime qué sincronizar: --categoria=cafeteras o --todas');
  process.exit(1);
}

let totEscritos = 0, totFrenados = 0, totYa = 0;
for (const clave of claves) {
  const cat = CATEGORIAS[clave];
  if (!cat) { console.log(`⚠ ${clave}: no está en categorias.js`); continue; }
  const conEnlace = (BASE[clave] || []).filter(p => p.linkAmz);
  if (!conEnlace.length) continue;

  const abs = resolve(RAIZ, cat.file);
  if (!existsSync(abs)) { console.log(`⚠ ${clave}: no existe ${cat.file}`); continue; }
  const arr = (leerArray(abs, cat.varName) || {}).datos || [];
  const yaTiene = new Set(arr.filter(p => p.linkAmz).map(p => String(p.id)));

  const buenos = [], frenados = [];
  for (const p of conEnlace) {
    const u = String(p.linkAmz).trim();
    const a = asinDe(u);
    if (!a) { frenados.push([p, 'no trae un ASIN']); continue; }
    if (!u.includes('tag=' + TAG)) { frenados.push([p, `no lleva tag=${TAG}`]); continue; }
    if (cuantos.get(a) > 1) { frenados.push([p, `el ASIN ${a} está en ${cuantos.get(a)} productos`]); continue; }
    if (yaTiene.has(String(p.id))) continue;   // la página ya tiene el suyo: manda el de la página
    buenos.push({ id: String(p.id), linkML: p.linkML || '', campos: { linkAmz: `https://www.amazon.com.mx/dp/${a}?tag=${TAG}` } });
  }

  const ya = conEnlace.length - buenos.length - frenados.length;
  totFrenados += frenados.length; totYa += ya;
  const tipo = cat.tipo === 'familias' ? 'familias' : 'plana';

  if (!buenos.length) {
    console.log(`  ${(cat.titulo || clave).padEnd(24)} nada que escribir (${ya} ya en la página, ${frenados.length} frenados)`);
  } else if (!aplicar) {
    console.log(`  ${(cat.titulo || clave).padEnd(24)} escribiría ${buenos.length} (${ya} ya, ${frenados.length} frenados)`);
    totEscritos += buenos.length;
  } else {
    const r = escribirEspecs(abs, cat.varName, tipo, buenos);
    if (!r.ok) { console.log(`  ⚠ ${clave}: ${r.motivo}`); continue; }
    console.log(`  ${(cat.titulo || clave).padEnd(24)} ${r.cambios} escritos (${ya} ya, ${frenados.length} frenados)`);
    totEscritos += r.cambios;
  }
  for (const [p, por] of frenados) console.log(`      ⚠ ${(p.nombre || p.id).slice(0, 46)} — ${por}`);
}

console.log(`\n${aplicar ? 'Escritos' : 'Se escribirían'}: ${totEscritos} · ya estaban: ${totYa} · frenados: ${totFrenados}`);
if (!aplicar && totEscritos) console.log('Vuelve a correrlo con --aplicar.');
