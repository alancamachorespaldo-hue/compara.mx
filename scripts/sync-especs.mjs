#!/usr/bin/env node
/**
 * sync-especs.mjs — lleva las CARACTERÍSTICAS (`especs`) de merged-admin.json al array JS de la
 * página, rellenando las tarjetas que las traen vacías. (29-nov-2026)
 *
 * POR QUÉ EXISTE. `especs-por-id.mjs` captura las características desde la API (`/products/{id}`)
 * y las escribe en la BASE, pero solo `sync-html.js` las sincroniza a la página, y ese cubre 5
 * categorías (laptops, suplementos, bicis, freidoras, microondas). Las categorías nuevas
 * —smartwatches, cafeteras, televisiones, refrigeradores…— se quedaban con las especs en la base
 * y la tarjeta mostrando «Especificaciones no disponibles» aunque el dato ya existiera. Este
 * script cierra ese hueco para CUALQUIER categoría registrada en categorias.js.
 *
 * CÓMO EMPAREJA. Por `id` y, si no coincide, por `linkML` (el id de la página no es el de la base:
 * la página usa enteros sueltos y la base el `mlId`). Es la misma doble llave de `escribirPrecios`.
 *
 * SOLO RELLENA. Una clave que ya tiene valor en la tarjeta se respeta; se añaden las que la base
 * tiene y la tarjeta no, o las que están vacías. Nunca pisa la curación de la página. Tampoco
 * inventa el campo `especs`: si una tarjeta no lo tiene, se deja igual (se reporta).
 *
 * RED DE SEGURIDAD. El array se vuelve a parsear (`new Function`) antes de escribir; si una coma
 * mal puesta lo dejara roto, no se escribe nada y se dice por qué — una página con el JS roto no
 * enseña ningún producto. Las páginas de familias (celulares) se omiten: ahí el producto es una
 * variante y esto no aplica.
 *
 * Uso:
 *   node scripts/sync-especs.mjs --categoria=tecnologia_smartwatches [--aplicar]
 *   node scripts/sync-especs.mjs --categoria=cafeteras,televisiones [--aplicar]
 *   node scripts/sync-especs.mjs --todas [--aplicar]
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { entradas } from './categorias.js';
import { locateArray, topBlocks } from './_html-precios.js';
import { enRango } from './descubrir-catalogo.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const ADMIN = resolve(ROOT, 'scripts/merged-admin.json');

const APLICAR = process.argv.includes('--aplicar');
const TODAS = process.argv.includes('--todas');
const arg = n => process.argv.find(a => a.startsWith('--' + n + '='))?.split('=').slice(1).join('=');
const CATS = (arg('categoria') ?? '').split(',').filter(Boolean);

const vacio = v => v == null || String(v).trim() === '';

/** Localiza el VALOR de `especs` en el bloque —`null` o `{…}`— y lo parsea. Devuelve
    {ini, fin, cardEsp} relativo al bloque, o null si la tarjeta no tiene el campo. Las fichas
    recién publicadas por aplicar-nuevos.mjs traen `especs: null`, así que hay que cubrir ese caso. */
function hallarEspecs(block) {
  const m = block.match(/especs\s*:\s*/);
  if (!m) return null;
  const vIni = m.index + m[0].length;
  const resto = block.slice(vIni);
  if (/^null\b/.test(resto)) return { ini: vIni, fin: vIni + 4, cardEsp: {} };
  if (resto[0] !== '{') return null;
  let d = 0, str = false, esc = false;
  for (let i = vIni; i < block.length; i++) {
    const c = block[i];
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"' || c === "'") { if (!str) str = c; else if (str === c) str = false; continue; }
    if (str) continue;
    if (c === '{') d++;
    else if (c === '}') {
      d--;
      if (!d) {
        let cardEsp; try { cardEsp = new Function('return (' + block.slice(vIni, i + 1) + ')')(); } catch (_) { return null; }
        return { ini: vIni, fin: i + 1, cardEsp };
      }
    }
  }
  return null;
}

/** Serializa el objeto especs con el estilo del archivo: claves y textos entre comillas dobles. */
function serializaEspecs(obj) {
  const keys = Object.keys(obj).filter(k => obj[k] !== undefined);
  if (!keys.length) return '{}';
  const lit = v => (typeof v === 'number' || typeof v === 'boolean') ? String(v) : JSON.stringify(String(v));
  return '{\n' + keys.map(k => '      ' + JSON.stringify(k) + ': ' + lit(obj[k])).join(',\n') + '\n    }';
}

const db = JSON.parse(readFileSync(ADMIN, 'utf8'));
const objetivo = TODAS
  ? entradas()
  : entradas().filter(([clave, c]) => CATS.includes(clave) || CATS.includes(c.datos));

if (!TODAS && !CATS.length) {
  console.error('Uso: node scripts/sync-especs.mjs --categoria=a,b | --todas [--aplicar]');
  process.exit(2);
}

let totCambios = 0;
for (const [clave, cat] of objetivo) {
  const datosKey = cat.datos || clave;
  const base = db[datosKey];
  if (!Array.isArray(base)) { console.log(`· ${clave}: sin datos en la base`); continue; }
  if ((cat.tipo ?? 'plano') === 'familias') { console.log(`· ${clave}: página de familias, se omite`); continue; }
  const abs = resolve(ROOT, cat.file);
  if (!existsSync(abs)) { console.log(`· ${clave}: no existe ${cat.file}`); continue; }
  const html = readFileSync(abs, 'utf8');
  const loc = locateArray(html, cat.varName);
  if (!loc) { console.log(`· ${clave}: sin array ${cat.varName}`); continue; }
  const arrayText = html.slice(loc.start, loc.end);

  // Índice de la base con especs no vacías, por linkML (único por producto). NO por id: el id de
  // la página no es el de la base (la página numera 1,2,3… y la base usa su propio id/mlId), así
  // que casar por id metería las especs de otro producto.
  const porLink = new Map();
  for (const p of base) {
    const esp = p.especs && Object.keys(p.especs).length ? p.especs : null;
    if (esp && p.linkML) porLink.set(p.linkML, esp);
  }

  let text = arrayText, cambios = 0, sinCampo = 0, sinBase = 0;
  // De atrás hacia adelante: cada parche cambia la longitud y movería los índices siguientes.
  const blocks = topBlocks(arrayText).sort((a, b) => b.s - a.s);
  for (const b of blocks) {
    const baseEsp = b.linkML ? porLink.get(b.linkML) : undefined;
    if (!baseEsp) continue;
    const bloque = text.slice(b.s, b.e);
    const he = hallarEspecs(bloque);
    if (!he) { sinCampo++; continue; }      // la tarjeta no tiene campo especs: no lo inventamos
    const merged = { ...he.cardEsp };
    let toco = false;
    for (const k of Object.keys(baseEsp)) {
      if (vacio(baseEsp[k])) continue;
      // Lo que la categoría declara fuera de rango (una cafetera de «50 W») no pasa a la tarjeta.
      if (vacio(merged[k]) && enRango(baseEsp[k], cat.descubrir?.rangos?.[k])) { merged[k] = baseEsp[k]; toco = true; }   // la tarjeta gana si ya tiene valor
    }
    if (!toco) continue;
    const nuevoBloque = bloque.slice(0, he.ini) + serializaEspecs(merged) + bloque.slice(he.fin);
    text = text.slice(0, b.s) + nuevoBloque + text.slice(b.e);
    cambios++;
  }

  // Red de seguridad: el array tiene que seguir parseando.
  try {
    const arr = new Function('return ' + text)();
    if (!Array.isArray(arr)) throw new Error('no es un array');
  } catch (e) {
    console.log(`· ${clave}: NO se escribe, el array quedaría roto (${e.message})`);
    continue;
  }

  console.log(`· ${clave}: ${cambios} tarjetas rellenadas`
    + (sinCampo ? ` · ${sinCampo} sin campo especs (se dejan)` : ''));
  totCambios += cambios;
  if (cambios && APLICAR) {
    writeFileSync(abs, html.slice(0, loc.start) + text + html.slice(loc.end), 'utf8');
  }
}

console.log(APLICAR
  ? `\n✅ ${totCambios} tarjetas actualizadas en las páginas.`
  : `\n(ensayo) ${totCambios} tarjetas se actualizarían. Agrega --aplicar para escribir.`);
