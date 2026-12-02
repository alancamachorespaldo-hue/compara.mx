#!/usr/bin/env node
/* comparalo.mx — apaga GA4 cuando la página no se está viendo en producción.
 *
 * EL INTERRUPTOR YA EXISTÍA, pero solo cubría `?bot=claude`:
 *   <script>if(location.search.includes('bot=claude'))window['ga-disable-…']=true;</script>
 * Eso sirve si quien automatiza se acuerda de agregar el parámetro a CADA URL.
 *
 * POR QUÉ SE AMPLÍA (1-dic-2026). Una auditoría de los enlaces de afiliado abrió
 * la copia local en http://localhost:8765 SIN el parámetro e hizo clic en todos
 * los botones de 14 páginas: del orden de 1,000 `affiliate_click_ml` falsos en la
 * propiedad de producción, que GA4 ya no deja borrar de forma selectiva. El
 * filtro de `localhost` del Centro no los atrapa, porque mira la FUENTE de la
 * sesión y una visita local directa entra como `(direct)`.
 *
 * Acordarse de un parámetro no es una defensa; el host sí lo es. Así que el
 * interruptor pasa a cubrir también localhost, 127.0.0.1, ::1, *.local, *.test y
 * file://. En producción (comparalo.mx) no cambia absolutamente nada.
 *
 * QUÉ HACE. Deja en TODA página con GA4 una única línea canónica, justo antes
 * del <script async> de gtag.js. No quita el GA4 de ninguna página, no lo
 * reemplaza y no toca /assets/js/analytics.js: el snippet de siempre se queda
 * igual, solo queda desactivado fuera de producción.
 *
 * Va antes del <script async> a propósito: un script en línea síncrono corre
 * antes que cualquier script async, así que `ga-disable-<ID>` —el interruptor
 * oficial de Google— ya está puesto cuando gtag.js arranca y no envía NADA.
 *
 * `gtag` sigue existiendo como función, así que los `typeof gtag === 'function'`
 * repartidos por el sitio se comportan igual: los eventos se encolan en
 * dataLayer y mueren ahí.
 *
 * Es idempotente y normaliza: una página con la versión vieja del interruptor
 * (solo `bot=claude`) queda con la nueva, sin duplicados. Al crear una página
 * nueva, correrlo una vez (check-site.js falla si falta).
 *
 *   node scripts/sync-ga-local.js [--check]
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'fs';
import { join, relative, resolve, dirname, sep } from 'path';
import { fileURLToPath } from 'url';

const ID = 'G-9TKZ4ER13X';
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OMITIR = new Set(['node_modules', '.git', '.claude', '_interno', 'historico-export', 'scripts', 'admin']);

/* El <script async> de gtag.js, que es donde se ancla el interruptor. Se captura
 * la sangría de su línea para repetirla y no desalinear el <head>. */
const TAG = new RegExp('([ \\t]*)<script[^>]*src="https://www\\.googletagmanager\\.com/gtag/js\\?id=' + ID + '"[^>]*></script>');

/* Cualquier <script> en línea que ponga ga-disable: la versión vieja, la nueva, o
 * el bloque suelto de una corrida anterior de este script. Se reemplazan todos. */
const VIEJO = new RegExp('[ \\t]*<script>(?:(?!</script>).)*ga-disable-' + ID + '(?:(?!</script>).)*</script>\\r?\\n?', 'g');

const LOCAL = 'location.protocol==="file:"||/^(localhost|127\\.0\\.0\\.1|\\[::1\\]|::1)$|\\.local$|\\.test$/.test(location.hostname)';
const GUARD = '<script>if(location.search.includes(\'bot=claude\')||' + LOCAL + ')window[\'ga-disable-' + ID + '\']=true;</script>';

function paginas(dir, acc) {
  for (const e of readdirSync(dir)) {
    if (OMITIR.has(e)) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) paginas(p, acc);
    else if (e.endsWith('.html')) acc.push(p);
  }
  return acc;
}

const check = process.argv.includes('--check');
const cambiadas = [];
const faltan = [];
let alDia = 0;

for (const f of paginas(RAIZ, [])) {
  const t = readFileSync(f, 'utf8');
  const tag = t.match(TAG);
  if (!tag) continue; /* página sin el snippet de GA4: no es asunto de este script */
  const rel = relative(RAIZ, f).split(sep).join('/');

  /* Estado deseado: sin ningún interruptor viejo y con el canónico pegado al <script async>. */
  const nl = /\r\n/.test(t) ? '\r\n' : '\n';
  const limpio = t.replace(VIEJO, '');
  /* Replacer como función: así el contenido insertado nunca se reinterpreta
   * (el interruptor lleva `$` dentro de su expresión regular y `$&`/`$1` en un
   * reemplazo de texto significarían otra cosa). */
  const quiero = limpio.replace(TAG, (entera, sangria) => sangria + GUARD + nl + entera);

  if (t === quiero) { alDia++; continue; }
  if (check) { faltan.push(rel); continue; }
  writeFileSync(f, quiero);
  cambiadas.push(rel);
}

if (check) {
  if (faltan.length) {
    console.error('✗ ' + faltan.length + ' página(s) con GA4 y sin el interruptor al día:');
    faltan.slice(0, 15).forEach((f) => console.error('  · ' + f));
    if (faltan.length > 15) console.error('  … y ' + (faltan.length - 15) + ' más');
    console.error('\n  Corre: node scripts/sync-ga-local.js');
    process.exit(1);
  }
  console.log('✓ ' + alDia + ' páginas con GA4 apagado fuera de producción');
} else {
  console.log('✓ interruptor al día en ' + cambiadas.length + ' página(s); ya lo estaban ' + alDia);
}
