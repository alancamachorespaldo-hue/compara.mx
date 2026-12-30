#!/usr/bin/env node
/**
 * sync-amazon-cta.js — pone en los listados y en las guías con más visitas el acceso a las guías
 * de compra de Amazon de esa misma categoría (banda <aside class="cl-amzcta">, entre marcadores).
 *
 * Qué guías van en qué página lo decide _amazon-cta.js. El chip de la primera pantalla lo escribe
 * sync-ofertas-cta.js, que es el dueño de cl-mainhd; después de este script hay que correr aquel.
 * Si una página se queda sin guías que ofrecer (todos sus productos caídos), la banda se quita.
 *
 * Uso: node scripts/sync-amazon-cta.js [--check] [--dry-run]. Idempotente.
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { GRUPOS, guiasPorPagina, bandaAmazon } from './_amazon-cta.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const DRY = process.argv.includes('--dry-run') || CHECK;

const RE_BANDA = /[ \t]*<!-- cmx-amzcta:start [^>]*-->[\s\S]*?<!-- cmx-amzcta:end -->\r?\n?/;
/* Dónde va la banda, del sitio más visible al de último recurso. [marca, sangría, suelta] */
const ANCLAS = [
  [/([ \t]*)<div class="cl-below-main">\r?\n/, 'despues', false],          // listado: lo primero bajo las tarjetas
  [/([ \t]*)<section class="cg-sec cg-faq"/, 'antes', true],              // guía cg: antes de las preguntas
  [/([ \t]*)<section id="faq">/, 'antes', true],                          // guía de diseño anterior
  [/([ \t]*)<!-- cmx-related:start -->/, 'antes', true],
];

const mapa = guiasPorPagina();
const todas = [...new Set(Object.values(GRUPOS).flatMap((g) => g.paginas))];
let cambiadas = 0; const pendientes = [];

for (const file of todas) {
  const abs = join(ROOT, file);
  if (!existsSync(abs)) { console.log(`  · ${file}: no existe, se omite`); continue; }
  const antes = readFileSync(abs, 'utf8');
  const eol = antes.includes('\r\n') ? '\r\n' : '\n';
  const conEol = (t) => t.replace(/\r?\n/g, eol);
  const info = mapa.get(file);
  const seccion = file.replace(/\/index\.html$/, '').replace(/[^a-z0-9]+/gi, '_');
  let html = antes.replace(RE_BANDA, '');

  if (info) {
    const ancla = ANCLAS.find(([re]) => re.test(html));
    if (!ancla) { console.log(`  · ${file}: sin lugar donde poner la banda`); continue; }
    const [re, donde, suelta] = ancla;
    html = html.replace(re, (todo, sangria) => {
      const banda = conEol(bandaAmazon(seccion, info, donde === 'despues' ? sangria + '  ' : sangria, suelta)) + eol;
      return donde === 'despues' ? todo + banda : banda + todo;
    });
  }

  if (html === antes) continue;
  cambiadas++; pendientes.push(`${file}${info ? ` (${info.guias.length} guía${info.guias.length === 1 ? '' : 's'})` : ' (se quita: sin guías vivas)'}`);
  if (!DRY) writeFileSync(abs, html);
}

if (CHECK) {
  if (cambiadas) { console.log(`Faltan ${cambiadas} página(s) por actualizar: ${pendientes.join(', ')}`); process.exit(1); }
  console.log(`✓ ${todas.length} páginas con el acceso a las guías de Amazon al día`);
} else {
  console.log(`${DRY ? 'Cambiarían' : 'Actualizadas'}: ${cambiadas} de ${todas.length} páginas`);
  for (const f of pendientes) console.log('  · ' + f);
}
