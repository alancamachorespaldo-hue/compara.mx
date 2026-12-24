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
 * interruptor pasa a cubrir también localhost, 127.0.0.1, ::1, *.local, *.test,
 * *.netlify.app (la copia que Netlify publica desde main) y file://. En producción (comparalo.mx) no cambia absolutamente nada.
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
 * CÓMO REVISAR EL SITIO SIN ENSUCIAR LOS NÚMEROS (2-dic-2026):
 *   · la copia local (http://localhost:8765) no manda nada, sin hacer nada;
 *   · el sitio publicado, abriendo UNA vez https://comparalo.mx/?bot=claude —
 *     queda recordado en ese navegador para todas las páginas siguientes;
 *   · para volver a medir normal en ese navegador: https://comparalo.mx/?bot=off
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

/* `.netlify.app` (21-dic-2026). El repositorio sigue conectado a Netlify, que
 * construye desde main y publica una copia del sitio en
 * radiant-creponne-2df732.netlify.app, mas un deploy preview por cada PR. Esa
 * copia lleva dentro el GA4 de PRODUCCION, asi que abrir un preview para
 * revisar un cambio metia clics de verdad en G-9TKZ4ER13X: el mismo fallo del
 * 1-dic con otro host. No es una copia local y no es comparalo.mx, asi que ni
 * el patron de arriba ni la marca ?bot=claude la cubrian. */
const LOCAL = 'location.protocol==="file:"||/^(localhost|127\\.0\\.0\\.1|\\[::1\\]|::1)$|\\.local$|\\.test$|\\.netlify\\.app$/.test(location.hostname)';

/* POR QUÉ ADEMÁS SE RECUERDA (2-dic-2026). El host cubre la copia local, pero no
 * la otra forma de ensuciar los números: revisar el sitio PUBLICADO. Ahí el host
 * es comparalo.mx y los clics cuentan como de un visitante. Para eso estaba
 * `?bot=claude`, y falla por lo mismo de siempre: hay que acordarse de pegarlo en
 * cada URL, y una revisión navega por decenas de páginas (un clic en un enlace de
 * afiliado lleva a otra URL sin el parámetro).
 *
 * Así que basta marcarlo UNA vez: `?bot=claude` queda guardado en
 * `localStorage.cmx-bot` de ese navegador y GA4 sigue apagado en las siguientes
 * páginas de ese origen hasta que se abra `?bot=off`. Deja un aviso en la consola
 * para que quien revisa sepa en qué modo está. Si localStorage no se puede usar
 * (modo privado, cookies bloqueadas) todo sigue funcionando como antes: el
 * parámetro apaga esa página y el host apaga lo local. */
/* POR QUÉ TAMBIÉN SE MIRA EL NAVEGADOR Y VALE CUALQUIER VALOR (24-dic-2026). Una
 * revisión puso la marca a mano con el valor 'claude' en vez de '1', el sitio no la
 * reconoció y se contaron ~20 páginas vistas nuestras. Ahora cualquier valor apaga, y
 * el navegador de la app de Claude (`Claude/19.5…` en su user agent) se marca solo. No
 * confundir con los rastreadores ClaudeBot y Claude-User, que no llevan `Claude/`.
 * Al emular un celular ese user agent cambia, pero la marca ya quedó guardada: por eso
 * conviene abrir primero una página del sitio a tamaño normal. */
const MARCA = 'cmx-bot';
const GUARD = '<script>(function(){try{var s=null;try{s=localStorage}catch(e){}' +
  'if(/[?&]bot=off/.test(location.search)){if(s)s.removeItem(\'' + MARCA + '\');return}' +
  'var b=/[?&]bot=claude/.test(location.search)||/ Claude\\/\\d/.test(navigator.userAgent)||!!(s&&s.getItem(\'' + MARCA + '\'));' +
  'if(b&&s)s.setItem(\'' + MARCA + '\',\'1\');' +
  'if(b||' + LOCAL + '){window[\'ga-disable-' + ID + '\']=true;' +
  'if(window.console&&console.info)console.info(\'[comparalo] GA4 apagado: revision o fuera de produccion\')}' +
  '}catch(e){}})();</script>';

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
