#!/usr/bin/env node
/**
 * rehacer-sitio.mjs — lleva la base a las páginas con los MISMOS pasos de precios-por-link.yml, sin correos
 * ni redes. Lee la lista del propio workflow: con una copia, el día que se agregue un paso se olvidaría aquí.
 *
 *   node scripts/rehacer-sitio.mjs [--lista]
 */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const yml = readFileSync(new URL('../.github/workflows/precios-por-link.yml', import.meta.url), 'utf8');
const FUERA = /alertas-|redes|indexnow|avisos-celular|revision-precios/;
const todos = [...yml.matchAll(/^ +run: node (scripts\/\S+\.m?js)([^\r\n]*)$/gm)].map(m => [m[1], ...m[2].trim().split(/\s+/).filter(Boolean)]);
const ini = todos.findIndex(p => p[0].endsWith('marcar-publicados.js'));
const fin = todos.findIndex(p => p[0].endsWith('validar-datos.js'));
if (ini < 0 || fin < ini) { console.error('No reconozco los pasos de precios-por-link.yml'); process.exit(1); }
const pasos = todos.slice(ini, fin + 1).filter(p => !FUERA.test(p[0]));

if (process.argv.includes('--lista')) { pasos.forEach(p => console.log(p.join(' '))); process.exit(0); }
for (const p of pasos) {
  const r = spawnSync(process.execPath, p, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9 });
  if (r.status !== 0) { console.error(`✗ ${p.join(' ')}\n${(r.stdout || '').slice(-1500)}\n${(r.stderr || '').slice(-3000)}`); process.exit(1); }
  console.log('✓ ' + p.join(' '));
}
