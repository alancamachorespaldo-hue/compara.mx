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
 * `--quitar` hace lo contrario: deja `linkAmz` en null en el array de esa página, sin tocar la
 * base. Es lo que apaga el botón de Amazon en una categoría. Hizo falta el día que se encendió
 * el botón: cuatro categorías arrastraban enlaces en su array desde antes de la baja de la
 * cuenta vieja —nadie los pintaba, así que nadie los miraba— y diez de los veinticuatro eran la
 * URL cruda de una búsqueda de Amazon, SIN `tag=` por ningún lado. Encenderlos habría publicado
 * diez botones que no pagan comisión. La base los conserva: volver a traerlos, ya en su forma
 * canónica y pasando los filtros, es correr este mismo script sin `--quitar`.
 *
 * Uso: node scripts/sync-links-amazon.mjs [--categoria=a,b|--todas] [--aplicar] [--quitar]
 * Sin `--aplicar` solo dice lo que haría. Después: `node scripts/check-site.js`.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escribirEspecs, leerArray, locateArray } from './_html-precios.js';
import { CATEGORIAS } from './categorias.js';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TAG = 'guiasdecomp01-20';
const args = process.argv.slice(2);
const aplicar = args.includes('--aplicar');
const quitar = args.includes('--quitar');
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

if (!quitar) {
  console.error('Apagado el 27-dic-2026: los enlaces de Amazon solo van en sus guías (ver scripts/_amazon-permitido.js).');
  process.exit(1);
}
const claves = todas ? Object.keys(CATEGORIAS) : (pedidas.length ? pedidas : []);
if (!claves.length) {
  console.error('Dime qué sincronizar: --categoria=cafeteras o --todas');
  process.exit(1);
}

/* Deja `linkAmz` en null en el array de la página. Mismo cinturón que el resto de la familia:
   el array se re-parsea antes de escribir y, si quedara roto, no se toca el archivo — una
   página con el JS roto no enseña NINGÚN producto, que es mucho peor que un botón de más. */
function vaciarEnlaces(abs, varName) {
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, varName);
  if (!loc) return { ok: false, motivo: `sin array ${varName}`, cambios: 0 };
  const antes = html.slice(loc.start, loc.end);
  let n = 0;
  // Solo donde HAY enlace: un `linkAmz: ""` ya está apagado, y cambiarlo a null no apaga nada
  // más — solo mete en el commit líneas que no hacían falta.
  const texto = antes.replace(/(["'`]?linkAmz["'`]?\s*:\s*)(["'`])((?:(?!\2)[\s\S])+)\2/g, (m, pre) => { n++; return pre + 'null'; });
  if (!n) return { ok: true, cambios: 0 };
  try { new Function(`return ${texto}`)(); }
  catch (e) { return { ok: false, motivo: `el array quedaría roto (${e.message}): no se tocó la página`, cambios: 0 }; }
  writeFileSync(abs, html.slice(0, loc.start) + texto + html.slice(loc.end), 'utf8');
  return { ok: true, cambios: n };
}

let totEscritos = 0, totFrenados = 0, totYa = 0;
for (const clave of claves) {
  const cat = CATEGORIAS[clave];
  if (!cat) { console.log(`⚠ ${clave}: no está en categorias.js`); continue; }
  if (quitar) {
    const abs0 = resolve(RAIZ, cat.file);
    if (!existsSync(abs0)) continue;
    const arr0 = (leerArray(abs0, cat.varName) || {}).datos || [];
    const cuantos0 = arr0.filter(p => p.linkAmz).length;
    if (!cuantos0) continue;
    if (!aplicar) { console.log(`  ${(cat.titulo || clave).padEnd(24)} quitaría ${cuantos0}`); totEscritos += cuantos0; continue; }
    const r0 = vaciarEnlaces(abs0, cat.varName);
    if (!r0.ok) { console.log(`  ⚠ ${clave}: ${r0.motivo}`); continue; }
    console.log(`  ${(cat.titulo || clave).padEnd(24)} ${r0.cambios} quitados`);
    totEscritos += r0.cambios;
    continue;
  }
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
