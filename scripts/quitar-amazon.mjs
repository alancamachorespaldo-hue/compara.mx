#!/usr/bin/env node
/**
 * Deja en null cada `linkAmz` y `precioAmz` de las páginas y los JSON públicos que no son guías de Amazon.
 * La base (`merged-admin.json`) conserva los enlaces: aquí solo se decide qué se publica.
 * Corre en los workflows de datos, antes de `sync-pausas.js` y otra vez antes de `check-site.js`,
 * porque las altas, los rescates y los catálogos copian el `linkAmz` de la base.
 *
 *   node scripts/quitar-amazon.mjs [--aplicar]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { esGuiaAmazon } from './_amazon-permitido.js';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const aplicar = process.argv.includes('--aplicar');
const lista = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', '*.html', '*.json'], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\n').filter(f => f && !/^(scripts|_interno|admin|supabase|precios)\//.test(f) && !esGuiaAmazon(f));

const RE_LINK = /((?:["']linkAmz["']|\blinkAmz)\s*:\s*)(["'])(?:https?:)(?:(?!\2)[^\n])*\2/g;
const RE_PRECIO = /((?:["']precioAmz["']|\bprecioAmz)\s*:\s*)\d+(?:\.\d+)?(?=\s*[,}\n])/g;
let total = 0, mal = 0;
for (const f of lista) {
  const abs = resolve(RAIZ, f);
  let antes;
  try { antes = readFileSync(abs, 'utf8'); } catch { continue; }
  if (!antes.includes('linkAmz') && !antes.includes('precioAmz')) continue;
  let n = 0;
  const txt = antes.replace(RE_LINK, (m, p) => { n++; return p + 'null'; }).replace(RE_PRECIO, (m, p) => { n++; return p + 'null'; });
  if (!n) continue;
  if (f.endsWith('.json')) { try { JSON.parse(txt); } catch (e) { console.log(`⚠ ${f}: quedaría roto, no se toca (${e.message})`); mal++; continue; } }
  if (aplicar) writeFileSync(abs, txt, 'utf8');
  console.log(`  ${f}: ${n}`);
  total += n;
}
console.log(`${aplicar ? 'Quitados' : 'Se quitarían'}: ${total}`);
if (mal) process.exit(1);
