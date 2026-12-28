#!/usr/bin/env node
/**
 * aplicar-amazon-guias.mjs <revision.json> [--aplicar] — lleva a las guías lo que Alan marcó en
 * «Enlaces de Amazon» del Centro.
 *
 * Entrada: {"revisionAmazon":[{"asin":"B0…","estado":"ok|agotado|otro"}]}. «agotado» y «otro»
 * ponen disponible:false; «ok» lo devuelve. Amazon nunca se abre desde aquí (sus reglas no dejan
 * revisarlo por programa): el dato es lo que vio una persona. Después corre sync-guias-amz.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { leerGuiasAmz, extraerObjeto } from './_guias-amz-datos.js';

const DIR = path.dirname(fileURLToPath(import.meta.url)), RAIZ = path.join(DIR, '..');
const APLICAR = process.argv.includes('--aplicar');
const entrada = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!entrada) { console.error('Falta el archivo con la revisión.'); process.exit(1); }
const lista = JSON.parse(fs.readFileSync(entrada, 'utf8')).revisionAmazon;
if (!Array.isArray(lista)) { console.error('Ese JSON no es de «Enlaces de Amazon»: le falta "revisionAmazon".'); process.exit(1); }
const marca = new Map();
for (const r of lista) {
  if (!/^[A-Z0-9]{10}$/.test(r.asin) || !['ok', 'agotado', 'otro'].includes(r.estado)) { console.error('Registro inválido:', JSON.stringify(r)); process.exit(1); }
  marca.set(r.asin, r.estado);
}

let cambios = 0; const vistos = new Set();
for (const g of leerGuiasAmz()) {
  const abs = path.join(RAIZ, g.archivo);
  const html = fs.readFileSync(abs, 'utf8');
  const lit = extraerObjeto(html);
  let nuevo = lit; const esperado = new Map();
  for (const p of g.productos) {
    const estado = marca.get(p.asin);
    if (!estado) continue;
    vistos.add(p.asin);
    const quiere = estado === 'ok';
    if (quiere === p.disponible) continue;
    if (p.id == null) { console.log(`  ⚠ ${g.url}: ${p.asin} no está en el arreglo de la guía; se quita a mano.`); continue; }
    // Un producto por línea: es la forma de todas las guías.
    const lineas = nuevo.split('\n');
    const i = lineas.findIndex((l) => l.includes(p.asin) && new RegExp(`\\bid:\\s*['"]${p.id}['"]`).test(l));
    if (i < 0) { console.log(`  ⚠ ${g.url}: no encontré la línea de ${p.nombre}.`); continue; }
    lineas[i] = /\bdisponible:\s*(true|false)/.test(lineas[i])
      ? lineas[i].replace(/\bdisponible:\s*(true|false)/, `disponible:${quiere}`)
      : lineas[i].replace(/(\bid:\s*(['"])[^'"]+\2,)/, `$1 disponible:${quiere},`);
    nuevo = lineas.join('\n'); esperado.set(p.id, quiere);
    console.log(`  ${quiere ? 'vuelve' : 'sale  '} ${p.nombre} (${p.asin}) · ${g.url}${estado === 'otro' ? ' · el enlace abre otro producto: falta el bueno' : ''}`);
  }
  if (!esperado.size) continue;
  const obj = Function('"use strict";return (' + nuevo + ')')();
  for (const [id, q] of esperado) if ((obj.productos.find((p) => String(p.id) === id).disponible !== false) !== q) throw new Error(`${g.url}: ${id} no quedó como se pidió`);
  if (!obj.productos.some((p) => p.disponible !== false)) console.log(`  ⚠ ${g.url} se queda sin ningún producto.`);
  cambios += esperado.size;
  if (APLICAR) fs.writeFileSync(abs, html.replace(lit, () => nuevo));
}
for (const a of marca.keys()) if (!vistos.has(a)) console.log(`  ⚠ ${a} ya no está en ninguna guía.`);
console.log(`${cambios} cambio(s)${APLICAR ? ' aplicados' : ' (simulacro: agrega --aplicar)'}`);
if (APLICAR && cambios) execFileSync(process.execPath, [path.join(DIR, 'sync-guias-amz.js')], { stdio: 'inherit' });
