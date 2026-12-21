#!/usr/bin/env node
/**
 * Escribe en 404.html la lista de rutas REALES del sitio, sacada de sitemap.xml.
 *
 * Por qué: GitHub Pages sirve 404.html sin cambiar la URL, así que la página sabe
 * a qué dirección se intentaba entrar. Con la lista de rutas buenas puede corregir
 * sola los errores de forma (falta la barra, mayúsculas, un guion de más) en vez de
 * enseñar un 404 — que son justo los que CLAUDE.md lleva años anotando a mano
 * (`/celularesalta-gama`, `/electrodomesticosfreidoras`).
 *
 * El bloque va entre marcadores y NO se edita a mano: se vuelve a correr.
 * Las correcciones que no son de forma (una URL vieja que apunta a otra página) van
 * en CMX404_FIJAS, dentro de 404.html, y esas sí se escriben a mano con el informe
 * de GA4 del evento `page_not_found`.
 *
 * Uso: node scripts/sync-404-rutas.js [--check]
 */
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INI = '<!-- rutas404:start -->';
const FIN = '<!-- rutas404:end -->';

const sitemap = readFileSync(join(ROOT, 'sitemap.xml'), 'utf8');
const rutas = [...sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)]
  .map((m) => m[1].replace(/^https?:\/\/comparalo\.mx/i, ''))
  .filter((r) => r.startsWith('/'))
  .filter((r, i, a) => a.indexOf(r) === i)
  .sort();

if (!rutas.length) { console.error('sitemap.xml no tiene ni una <loc>'); process.exit(1); }

const bloque = `${INI}
<script>
/* Rutas reales del sitio. Las escribe scripts/sync-404-rutas.js desde sitemap.xml:
   no editar a mano. */
var CMX404_OK=${JSON.stringify(rutas)};
</script>
${FIN}`;

const file = join(ROOT, '404.html');
const html = readFileSync(file, 'utf8');
const i = html.indexOf(INI), j = html.indexOf(FIN);
if (i < 0 || j < 0) { console.error('404.html no tiene los marcadores rutas404:start/end'); process.exit(1); }

const nuevo = html.slice(0, i) + bloque + html.slice(j + FIN.length);
if (nuevo === html) { console.log(`404.html ya al día (${rutas.length} rutas)`); process.exit(0); }
if (process.argv.includes('--check')) {
  console.error('404.html desactualizado: corre node scripts/sync-404-rutas.js');
  process.exit(1);
}
writeFileSync(file, nuevo);
console.log(`404.html: ${rutas.length} rutas escritas`);
