#!/usr/bin/env node
// Validaciones del sitio. Uso: node scripts/check-site.js   (exit 1 si hay errores)
import { esGuiaAmazon, RE_ENLACE_AMZ } from './_amazon-permitido.js';
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, relative, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';
import { entradas, clavesDeDatos } from './categorias.js';
import { leerArray } from './_html-precios.js';
import { validarOferta, esEnlaceAwinDe } from './tiendas.js';
import { guias as todasLasGuias, cargarBase, enVenta } from './_guias.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '_interno', 'scripts', '.git', '.github', '.claude', 'admin']);
const HTML_LINK_ALLOW = /^\/?(index|aviso-afiliados|privacidad|terminos)\.html$/;
const SECTIONS = 'electrodomesticos|celulares|suplementos|bicicletas|laptops|guias';

// Contenido que no debe desaparecer (protege contra regresiones como 40259fe)
const MUST_CONTAIN = {
  'index.html': ['id="metodo"', 'leads-section'],
  'electrodomesticos/index.html': ['href="/electrodomesticos/microondas/"', 'href="/electrodomesticos/freidoras/"'],
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!SKIP_DIRS.has(name)) walk(p, out); }
    else if (name.endsWith('.html')) out.push(p);
  }
  return out;
}

const SITEMAP = new Set([...readFileSync(join(ROOT, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
const SITEMAP_EXEMPT = new Set(['celulares/comparar/index.html']);
const LAYOUT_EXEMPT = new Set(['video-resenas.html']); // herramienta interna con noindex

// ── Límites de <title> y <meta name="description"> ──────────────────────────
// Los marca Bing Webmaster Tools como ERROR, y desde nov-2026 Bing manda tráfico
// real al sitio: un título de más de 70 caracteres lo trunca o lo ignora, y de la
// descripción solo se leen los primeros 150-160. El 27-nov-2026 había 33 páginas
// fuera de rango (17 títulos y 28 descripciones) y se arreglaron todas, así que
// esto no lleva lista de excepciones: aplica a toda página indexable, sin deuda.
const TITLE_MAX = 70, DESC_MAX = 160, DESC_MIN = 25;

/* UN `Product` SIN PRECIO NO ES UN PRODUCTO PARA GOOGLE (22-dic-2026).
   Un nodo `Product` del JSON-LD tiene que llevar `offers`, `review` o
   `aggregateRating`; sin ninguno de los tres, Google lo marca como elemento
   INVÁLIDO y la página pierde el resultado enriquecido. Search Console lo
   reportó el 21-dic-2026 en `/mascotas/perros/croquetas/` y el mismo defecto
   estaba, sin avisar todavía, en `/hogar/salas/` y
   `/tecnologia/lentes-inteligentes/`: 15 elementos en total, todos escritos por
   la plantilla vieja de la skill `comparalo-mejorar-seo`.
   En un listado el item correcto es un `ListItem` con `name` a secas (lo que ya
   hacían `/laptops/` y `/electrodomesticos/cafeteras/`): dice qué hay en la
   página y no promete un precio que nadie mantiene. El `Product` con `offers`
   vive en `/precios/<sección>/<slug>/`, donde el precio lo escribe
   `generar-paginas-producto.mjs` en cada corrida.
   Mira TODO el JSON-LD, esté el nodo donde esté: suelto, en `@graph` o dentro
   del `item` de un `ListItem`, que es justo donde estaban los 15. */
function productosSinOferta(ld) {
  const fallos = [];
  const visto = new Set();
  const anda = (n) => {
    if (!n || typeof n !== 'object' || visto.has(n)) return;
    visto.add(n);
    if (Array.isArray(n)) { for (const x of n) anda(x); return; }
    const t = n['@type'];
    const tipos = Array.isArray(t) ? t : [t];
    if (tipos.includes('Product')
        && !('offers' in n) && !('review' in n) && !('aggregateRating' in n)) {
      const nom = String(n.name || '(sin nombre)').slice(0, 60);
      fallos.push(`Product sin offers/review/aggregateRating: «${nom}» `
        + '(en un listado usa { "@type": "ListItem", "position": N, "name": "…" })');
    }
    for (const k of Object.keys(n)) anda(n[k]);
  };
  anda(ld);
  return fallos;
}

const errors = [];
const err = (file, msg) => errors.push(`${file}: ${msg}`);
let pages = 0, redirects = 0;
const guias = []; // las guías cg, para validar abajo sus ids de comparación

for (const abs of walk(ROOT)) {
  const file = relative(ROOT, abs).replace(/\\/g, '/');
  const html = readFileSync(abs, 'utf8');
  const isRedirect = html.length < 3000 && /http-equiv="refresh"|location\.replace\(/i.test(html);
  isRedirect ? redirects++ : pages++;

  if (!html.includes('G-9TKZ4ER13X')) err(file, 'falta GA4 G-9TKZ4ER13X');
  // El GA4 de estas paginas es el de PRODUCCION, asi que una copia servida en
  // local manda eventos reales a la propiedad: el 1-dic-2026 una auditoria local
  // metio ~1,000 clics de afiliado falsos que GA4 ya no deja borrar. El
  // interruptor lo pone scripts/sync-ga-local.js; si falta, la pagina es una
  // fuga. Se comprueba el host, no solo el viejo 'bot=claude', porque acordarse
  // de un parametro en cada URL no es una defensa.
  // Se ancla en el <script> de gtag.js y no en el ID suelto: el ID aparece por
  // casualidad dentro de un nombre de producto ("Unifull SY-KQZG-9TKZ4ER13X"),
  // que es justo lo que le pasa desapercibido a la comprobacion de arriba.
  const cargaGA4 = html.includes('googletagmanager.com/gtag/js');
  if (cargaGA4 && !html.includes('ga-disable-G-9TKZ4ER13X')) err(file, 'GA4 sin interruptor de no-produccion (corre: node scripts/sync-ga-local.js)');
  // Dos piezas: el host (apaga la copia local) y la marca recordada (apaga una
  // revision del sitio PUBLICADO, donde el host es comparalo.mx: se abre una vez
  // con ?bot=claude y queda guardada en ese navegador). Faltando cualquiera, la
  // pagina mide de menos o de mas segun quien la abra.
  if (html.includes('ga-disable-G-9TKZ4ER13X') && !html.includes('test(location.hostname)')) err(file, 'el interruptor de GA4 esta desactualizado: no cubre localhost (corre: node scripts/sync-ga-local.js)');
  if (html.includes('ga-disable-G-9TKZ4ER13X') && !html.includes("'cmx-bot'")) err(file, 'el interruptor de GA4 no recuerda ?bot=claude entre paginas (corre: node scripts/sync-ga-local.js)');
  // Y la copia de Netlify: el repositorio sigue conectado, asi que main se
  // publica tambien en radiant-creponne-2df732.netlify.app con el GA4 de
  // produccion dentro. No es local ni es comparalo.mx, de modo que sin esta
  // comprobacion el hueco se reabre en silencio la proxima vez que alguien
  // toque el patron de hosts.
  if (html.includes('ga-disable-G-9TKZ4ER13X') && !html.includes('test(navigator.userAgent)')) err(file, 'el interruptor de GA4 no reconoce el navegador de Claude (corre: node scripts/sync-ga-local.js)');
  if (html.includes('ga-disable-G-9TKZ4ER13X') && !html.includes('netlify')) err(file, 'el interruptor de GA4 no cubre la copia de Netlify (corre: node scripts/sync-ga-local.js)');
  if (!isRedirect && file !== '404.html' && !html.includes('/js/onboarding.js')) err(file, 'falta /js/onboarding.js');

  // Único tag de afiliado de Amazon del sitio: la cuenta vigente (StoreID
  // guiasdecomp01-20). Las cuentas viejas `comparalo20-20` y `comparabici-20`
  // ya no existen, así que un enlace con cualquiera de ellas no paga comisión
  // y aquí es un error, no un aviso.
  const TAGS_OK = ['guiasdecomp01-20'];
  for (const m of html.matchAll(/[?&](?:amp;)?tag=([\w-]+)/g))
    if (!TAGS_OK.includes(m[1])) err(file, `tag de afiliado incorrecto: tag=${m[1]}`);

  // Ningún enlace a una tienda sin afiliado (25-dic-2026, regla de Alan). Mercado Libre va siempre
  // por meli.la o por nuestro perfil social; Amazon, siempre con el tag. Vale para los botones del
  // HTML y para los enlaces de los arrays JS. Excepciones: el aviso de privacidad y el JSON-LD.
  if (!/^(_interno|privacidad)\//.test(file.replace(/\\/g, '/'))) {
    for (const m of html.replace(/<script[^>]*ld\+json[^>]*>[\s\S]*?<\/script>/gi, '').matchAll(/(?:href\s*=\s*|\b(?:link|linkML|linkAmz|url|href)["']?\s*:\s*)["'](https?:\/\/(?:[\w-]+\.)*(mercadoli[bv]re|amazon)\.com(?:\.\w+)?(?:[\/?#][^"']*)?)["']/gi)) {
      const propio = m[2].toLowerCase() === 'amazon' ? /[?&](?:amp;)?tag=/.test(m[1]) : /\/social\/caal101482\?/.test(m[1]);
      if (!propio) err(file, `enlace directo a la tienda, sin afiliado: ${m[1].slice(0, 90)}`);
    }
  }

  // Enlaces de Amazon SOLO en sus guías (27-dic-2026): la lista vive en _amazon-permitido.js.
  if (!esGuiaAmazon(file) && !/^(_interno|admin|scripts|privacidad)\//.test(file.replace(/\\/g, '/')))
    for (const m of html.replace(/<script[^>]*ld\+json[^>]*>[\s\S]*?<\/script>/gi, '').matchAll(RE_ENLACE_AMZ))
      err(file, `enlace de Amazon fuera de sus guías: ${m[1].slice(0, 70)} (corre: node scripts/quitar-amazon.mjs --aplicar)`);

  // Ningún precio de Amazon escrito a mano (25-dic-2026): su programa solo deja mostrar los que da
  // su propia API. Se mira lo visible: una cifra rotulada AMZ/Amazon y una tarjeta con cifra cuyo
  // único botón es el de Amazon. En su lugar va «Consulta el precio en Amazon».
  if (!/^(_interno|admin)\//.test(file.replace(/\\/g, '/'))) {
    const visible = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
    for (const m of visible.matchAll(/\$\d[\d,.]*(?:\s|<[^>]*>|MXN|\()*(?:AMZ\b|en Amazon\b)/g))
      err(file, `precio de Amazon escrito a mano: ${m[0].replace(/<[^>]*>/g, '').slice(0, 60)}`);
    for (const m of visible.matchAll(/class="(?:card-price|prod-precio|pcard-precio|aside-prod-price)"[^>]*>((?:(?!class="(?:card-price|prod-precio|pcard-precio|aside-prod-price)"|<h[1-6]\b)[\s\S]){0,1500}?)href="https:\/\/www\.amazon\./g))
      if (/^(?:\s|<[^>]*>)*~?\$\d/.test(m[1]) && !/meli\.la|Mercado Libre|\(ML\)/.test(m[1])) err(file, `precio junto a un botón que solo va a Amazon: ${m[1].replace(/<[^>]*>/g, '').trim().slice(0, 40)}`);
  }

  // Ninguna foto servida desde Amazon en guías y artículos (26-dic-2026): su programa no deja usarlas
  // fuera de su API. Va la de Mercado Libre del mismo producto. Los listados no se miran aquí: su
  // foto sale de la base y un producto oculto puede conservar la vieja sin que nadie la vea.
  if (/^(guias|guias-compra|bicis\/[^/]+|suplementos\/([^/]+\/)?[^/]+-[^/]+)\/.*index\.html$/.test(file.replace(/\\/g, '/')))
    for (const m of html.matchAll(/https?:\/\/[\w.-]*(?:media-amazon|ssl-images-amazon)\.com\/[^"'\s)]+/g))
      err(file, `foto de Amazon: ${m[0].slice(0, 80)}`);

  for (const m of html.matchAll(/href="([^"#?]+\.html)(?:[#?][^"]*)?"/g)) {
    const h = m[1];
    if (/^https?:\/\//.test(h) && !/comparalo\.mx/.test(h)) continue;
    const path = h.replace(/^https?:\/\/(www\.)?comparalo\.mx/, '');
    if (!HTML_LINK_ALLOW.test(path)) err(file, `link a .html: ${h}`);
  }

  for (const m of html.matchAll(new RegExp(`(?:comparalo\\.mx|href=")\\/(${SECTIONS})([a-z][\\w-]*)`, 'g')))
    err(file, `URL sin barra: /${m[1]}${m[2]}`);

  if (!isRedirect) {
    for (const m of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/application\/ld\+json/.test(m[1])) {
        let ld = null;
        try { ld = JSON.parse(m[2]); } catch (e) { err(file, `JSON-LD inválido: ${e.message.slice(0, 80)}`); }
        if (ld) for (const falta of productosSinOferta(ld)) err(file, falta);
      } else if (!/type="(?!text\/javascript|module)/.test(m[1])) {
        try { new vm.Script(m[2]); } catch (e) { err(file, `error de sintaxis JS: ${e.message.slice(0, 80)}`); }
      }
    }
  }

  // Encabezado y pie compartidos (los escribe scripts/sync-site.js)
  if (!isRedirect && !LAYOUT_EXEMPT.has(file)) {
    for (const marker of ['cmx-header', 'cmx-footer'])
      if (!html.includes(`<!-- ${marker}:start -->`)) err(file, `falta el bloque ${marker}; corre node scripts/sync-site.js`);
    const ft = html.match(/<!-- cmx-footer:start -->([\s\S]*?)<!-- cmx-footer:end -->/);
    if (ft && !ft[1].includes('href="/aviso-afiliados/"')) err(file, 'el pie no enlaza al aviso de afiliados');
    if (!html.includes('/assets/css/cmx-site.css')) err(file, 'falta /assets/css/cmx-site.css');
  }

  // Sitemap: toda página indexable debe estar listada
  if (!isRedirect && file.endsWith('/index.html') && !/noindex/i.test(html) && !SITEMAP_EXEMPT.has(file)) {
    const url = 'https://comparalo.mx/' + file.replace(/index\.html$/, '');
    if (!SITEMAP.has(url)) err(file, 'no está en sitemap.xml');
  }

  // <title> y <meta name="description"> dentro de los límites de los buscadores
  // (ver TITLE_MAX / DESC_MAX arriba). Mismo alcance que el sitemap: lo que
  // puede salir en resultados de búsqueda.
  if (!isRedirect && file.endsWith('/index.html') && !/noindex/i.test(html)) {
    const tm = html.match(/<title>([^<]*)<\/title>/);
    const dm = html.match(/<meta name="description" content="([^"]*)"/);
    const t = tm ? tm[1].trim() : null;
    const d = dm ? dm[1].trim() : null;
    const mal = [];
    if (t === null) mal.push('no tiene <title>');
    else if (t.length > TITLE_MAX) mal.push(`<title> de ${t.length} caracteres (máximo ${TITLE_MAX})`);
    if (d === null) mal.push('no tiene <meta name="description">');
    else if (d.length > DESC_MAX) mal.push(`meta description de ${d.length} caracteres (máximo ${DESC_MAX})`);
    else if (d.length < DESC_MIN) mal.push(`meta description de ${d.length} caracteres (mínimo ${DESC_MIN})`);

    if (mal.length) err(file, mal.join('; '));
  }

  // Canónica autoreferencial y un solo <h1> en toda página indexable. Mismo alcance
  // que el sitemap y los metadatos. La canónica a la URL limpia propia evita el
  // conflicto www↔apex y que una página se canonicalice a otra; el <h1> único es
  // señal básica para buscadores e IA. Hoy las 117 páginas lo cumplen: esto lo
  // mantiene, sin lista de excepciones.
  if (!isRedirect && file.endsWith('/index.html') && !/noindex/i.test(html)) {
    const expected = 'https://comparalo.mx/' + file.replace(/index\.html$/, '');
    const cm = html.match(/<link[^>]+rel=["']canonical["'][^>]*>/i);
    if (!cm) err(file, 'falta <link rel="canonical">');
    else {
      const hm = cm[0].match(/href=["']([^"']+)["']/i);
      if (!hm || hm[1] !== expected) err(file, `canónica no autoreferencial: ${hm ? hm[1] : '(sin href)'} (esperada ${expected})`);
    }
    const h1 = (html.match(/<h1[\s>]/gi) || []).length;
    if (h1 !== 1) err(file, `debe haber exactamente un <h1> (hay ${h1})`);
  }

  if (html.includes('window.CMX_GUIA')) guias.push({ file, html });

  for (const needle of MUST_CONTAIN[file] || [])
    if (!html.includes(needle)) err(file, `falta contenido esperado: ${needle}`);
}

// Histórico de precios (assets/data/historico/*.json, lo escribe scripts/generar-historico.js).
// Protege la regla de transparencia: nada de fechas futuras, variaciones con pocos datos,
// estados que no corresponden al número de registros ni gráficas con menos de 7 puntos.
const HIST_DIR = join(ROOT, 'assets/data/historico');
if (existsSync(HIST_DIR)) {
  const HOY = new Date().toISOString().slice(0, 10);
  for (const name of readdirSync(HIST_DIR).filter((n) => n.endsWith('.json'))) {
    const file = 'assets/data/historico/' + name;
    let j;
    try { j = JSON.parse(readFileSync(join(HIST_DIR, name), 'utf8')); }
    catch (e) { err(file, `JSON inválido: ${e.message.slice(0, 60)}`); continue; }
    const f = j.fechas;
    if (!Array.isArray(f) || !f.length) { err(file, 'sin arreglo de fechas'); continue; }
    if (f.some((d, i) => i && d <= f[i - 1])) err(file, 'las fechas no van en orden ascendente');
    if (f[f.length - 1] > HOY) err(file, `fecha futura: ${f[f.length - 1]}`);
    if (j.ventana !== f.length) err(file, 'ventana no coincide con el número de fechas');
    for (const [id, p] of Object.entries(j.productos || {})) {
      const ref = `producto ${id}`;
      if (!(p.n > 0)) { err(file, `${ref}: sin registros`); continue; }
      if (p.n > f.length) err(file, `${ref}: más registros (${p.n}) que días de la ventana`);
      if (p.desde < f[0] || p.desde > HOY) err(file, `${ref}: "desde" fuera de la ventana (${p.desde})`);
      const esperado = p.n >= 28 ? 'completo' : p.n >= 7 ? 'parcial' : (p.estado === 'nuevo' ? 'nuevo' : 'insuficiente');
      if (p.estado !== esperado) err(file, `${ref}: estado "${p.estado}" con ${p.n} registros`);
      if (p.var !== undefined && p.n < 14) err(file, `${ref}: variación con solo ${p.n} registros`);
      if (p.n >= 7 && !(p.p || []).length) err(file, `${ref}: sin puntos para la gráfica`);
      if ((p.p || []).some(([i]) => i < 0 || i >= f.length)) err(file, `${ref}: punto fuera de la ventana`);
      if (p.min > p.actual || p.max < p.actual) err(file, `${ref}: precio actual fuera del rango min/max`);
    }
  }
}


// ── Registro de categorías ───────────────────────────────────────────────────
// Red para que una categoría nueva no se quede a medias: si está en merged-admin.json
// pero no en scripts/categorias.js, no recibe revisión de disponibilidad ni pausas, y un
// producto caído se seguiría anunciando. Y si su página no tiene el bloque de pausas,
// pausarlo en el gestor no lo quita del sitio.
{
  const ADMIN = join(ROOT, 'scripts/merged-admin.json');
  if (existsSync(ADMIN)) {
    let db = null;
    try { db = JSON.parse(readFileSync(ADMIN, 'utf8')); } catch { /* lo valida validar-datos.js */ }
    if (db) {
      const registradas = clavesDeDatos();
      for (const k of Object.keys(db)) {
        if (!Array.isArray(db[k]) || !db[k].length) continue;
        if (!registradas.includes(k))
          err('scripts/categorias.js', `la categoría "${k}" existe en merged-admin.json pero no está registrada: no recibirá precios, revisión de disponibilidad ni pausas`);
      }
    }
  }
  for (const [clave, c] of entradas()) {
    const abs = join(ROOT, c.file);
    if (!existsSync(abs)) { err('scripts/categorias.js', `${clave}: no existe la página ${c.file}`); continue; }
    const html = readFileSync(abs, 'utf8');
    if (!new RegExp(String.raw`(?:const|var|let)\s+${c.varName}\s*=\s*\[`).test(html))
      err(c.file, `${clave}: no se encontró el array ${c.varName} (lo necesitan ml-update.js y sync-pausas.js)`);
    else if (!html.includes('/*PAUSAS*/'))
      err(c.file, `${clave}: falta el bloque de pausas — corre "node scripts/sync-pausas.js"`);
  }
}

// ── El enlace que se ve es el que se revisa ─────────────────────────────────
// La corrida de precios abre los enlaces de la BASE. Si la página enseña otro, nadie comprueba su
// precio ni que siga abriendo el producto: el 25-dic-2026 había 19 creatinas con el precio de
// octubre y once botones que abrían un paquete de proteína. Se arregla con
// `sync-enlaces-ml.mjs --aplicar` y `sync-pausas.js`, o poniendo ese enlace en la base.
{
  const ADMIN = join(ROOT, 'scripts/merged-admin.json');
  let db = null;
  try { db = JSON.parse(readFileSync(ADMIN, 'utf8')); } catch { /* lo valida validar-datos.js */ }
  if (db) {
    for (const [clave, c] of entradas()) {
      const abs = join(ROOT, c.file);
      if (!existsSync(abs)) continue;
      const lec = leerArray(abs, c.varName);
      if (!lec.ok) continue; // un array ilegible ya lo dice el registro de categorías
      const tag = readFileSync(abs, 'utf8').match(/id="pausas">([\s\S]*?)<\/script>/);
      let pausas = {};
      try { pausas = JSON.parse(tag[1]); } catch { /* sin bloque de pausas: ya lo dice el registro */ }
      const enBase = new Set((db[c.datos] || []).map(p => p.linkML).filter(Boolean));
      const items = c.tipo === 'familias' ? lec.datos.flatMap(f => f.variantes || []) : lec.datos;
      for (const it of items) {
        if (!it || !it.linkML || pausas[it.id]?.ml || enBase.has(it.linkML)) continue;
        err(c.file, `${clave}/${it.id}: su enlace ${it.linkML} no está en la base, así que nadie revisa su precio — corre "node scripts/sync-enlaces-ml.mjs --aplicar" y "node scripts/sync-pausas.js"`);
      }
    }
  }
}

// ── Registro de tiendas / arreglo de ofertas ────────────────────────────────
// Red análoga a la de categorías, para el arreglo `ofertas` (HONOR y futuras marcas). Hoy no
// hay ninguna oferta en la base, así que este bloque no dispara nada: es la red que atrapará,
// en cuanto se publique la primera oferta, una tienda sin registrar en tiendas.js o una oferta
// mal formada (precio sin enlace, estado desconocido, precioAntes que no es un recorte real).
{
  const ADMIN = join(ROOT, 'scripts/merged-admin.json');
  if (existsSync(ADMIN)) {
    let db = null;
    try { db = JSON.parse(readFileSync(ADMIN, 'utf8')); } catch { /* lo valida validar-datos.js */ }
    if (db) {
      for (const [cat, arr] of Object.entries(db)) {
        if (!Array.isArray(arr)) continue;
        for (const p of arr) {
          if (!Array.isArray(p && p.ofertas) || !p.ofertas.length) continue;
          for (const o of p.ofertas) {
            for (const problema of validarOferta(o))
              err('scripts/merged-admin.json', `${cat}/${p.id}: oferta ${o && o.tienda}: ${problema}`);
          for (const o of p.ofertas) if (o && (o.tienda === 'xiaomi' || o.tienda === 'lentesworld') && !esEnlaceAwinDe(o.tienda, o.link))
            err('scripts/merged-admin.json', `${cat}/${p.id}: su enlace de ${o.tienda} no lleva nuestro seguimiento de Awin`);
          }
        }
      }
    }
  }
}

// ── Las guías comparan contra el listado de su categoría ─────────────────────
// El botón "Comparar" de una guía cg manda al listado con  url#comparar=id1,id2…
// y ese listado busca los ids en SU propio array (byId de cmx-list.js): un
// `modeloBase` que no sea un id de ese listado no abre nada. El 2-dic-2026 la guía
// de laptops llevaba un día en vivo con slugs inventados ('hp-255-g10') y el botón
// no hacía nada, sin ningún aviso. Esto lo atrapa antes de publicar.
// En las páginas de familias (celulares) el id del listado es el `modeloBase` de la
// familia (la página hace `f.id = f.modeloBase`), así que valen los dos.
for (const { file, html } of guias) {
  // Solo el array que la guía le pasa a CMX_GUIA en `familias`: otros arrays de la
  // página (los `preciosIp` que mantiene sync-guias-precios.js) también llevan
  // modeloBase, y esos son dbId de la base, no ids del listado.
  const nomFam = (html.match(/familias: *([A-Za-z0-9_$]+)/) || [])[1];
  if (!nomFam) continue;
  const fam = leerArray(join(ROOT, file), nomFam);
  if (!fam.ok) { err(file, `no se pudo leer su array ${nomFam}: ${fam.motivo}`); continue; }
  // Una ficha con `noComparar: true` no lleva boton de comparar en ningun sitio (los juegos
  // de las guias de GTA 6), asi que no tiene por que estar en el listado de consolas.
  // Una ficha con `retirado: true` es un producto que ya no se vende: sync-guias-retirados.js
  // la marca cuando desaparece del listado, y cmx-guia.js deja de pintarle botón de comparar.
  // Exigirle entonces que siga en el listado sería pedirle que no se haya muerto — y eso tumbaba
  // la corrida de precios entera (22-dic-2026, la Wellthy vegana de la guía de proteína).
  const bases = [...new Set(fam.datos.filter((p) => !p.noComparar && !p.retirado).map((p) => p.modeloBase).filter((v) => v != null).map(String))];
  if (!bases.length) continue;
  const url = (html.match(/compare: *{[^}]*url: *'([^']+)'/) || [])[1];
  if (!url) { err(file, 'tiene productos en window.CMX_GUIA pero no declara contra qué listado compara (compare.url)'); continue; }
  const pagina = url.replace(/^\//, '').replace(/\/$/, '') + '/index.html';
  const reg = entradas().find(([, c]) => c.file === pagina);
  if (!reg) { err(file, `compare.url apunta a ${url}, que no es una categoría registrada en scripts/categorias.js`); continue; }
  const arr = leerArray(join(ROOT, pagina), reg[1].varName);
  if (!arr.ok) { err(file, `no se pudo leer el listado ${pagina}: ${arr.motivo}`); continue; }
  const ids = new Set(arr.datos.flatMap((p) => [p.id, p.modeloBase]).filter((v) => v != null).map(String));
  // Un `ancla` que no existe en la pagina deja el nombre de la tarjeta sin enlace (el motor
  // no pinta enlaces a ninguna parte), asi que es un despiste silencioso: mejor avisarlo.
  for (const p of fam.datos) {
    if (p.ancla && !html.includes("id=\"sec-" + p.ancla + "\""))
      err(file, `la ficha ${p.modeloBase} declara ancla "${p.ancla}" y la página no tiene id="sec-${p.ancla}"`);
  }
  const falta = bases.filter((b) => !ids.has(b));
  if (falta.length)
    err(file, `modeloBase que no es un id de ${pagina}, así que el botón "Comparar" no abriría nada: ${falta.join(', ')}`);
}

// ── Ninguna guía manda a un enlace muerto ni enseña un precio viejo ──────────
// El 25-dic-2026 quince guías llevaban enlaces retirados y precios de octubre: nadie las
// actualizaba y nada avisaba. Un enlace de compra que se ve en una guía tiene que ser el de un
// producto en venta HOY y decir de qué producto es, que es lo que permite seguirlo cuando cambia.
// Se arregla con: sync-guias-retirados.js, sync-guias-precios.js y sync-guias-enlaces.mjs (--aplicar).
{
  const base = cargarBase();
  const vivos = new Map();
  for (const m of base.porCat.values()) for (const p of m.values()) if (enVenta(p)) vivos.set(p.linkML, p);
  for (const g of todasLasGuias()) {
    let html = readFileSync(g.abs, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const file = g.rel;
    if (g.cg) { // las fichas de CMX_GUIA: las retiradas no enseñan botón
      const nom = (html.match(/familias: *([A-Za-z0-9_$]+)/) || [])[1];
      const arr = nom ? leerArray(g.abs, nom) : null;
      for (const f of arr && arr.ok ? arr.datos : []) for (const v of (f.variantes || []).slice(0, 1)) { // el motor solo enseña la primera
        if (!v.linkML || !v.linkML.includes('meli.la')) continue;
        const p = vivos.get(v.linkML);
        if (!f.retirado && f.dbId == null) err(file, `la ficha ${f.modeloBase} no declara dbId: su precio y su enlace no se actualizarían nunca`);
        else if (!f.retirado && !p) err(file, `la ficha ${f.modeloBase} lleva a ${v.linkML}, que no es el enlace de ningún producto en venta`);
        else if (!f.retirado && Math.round(p.precioML) !== Math.round(v.precio)) err(file, `la ficha ${f.modeloBase} dice $${v.precio} y hoy cuesta $${p.precioML}`);
      }
      html = html.replace(/<script\b[\s\S]*?<\/script>/g, '');
    }
    const muertos = [...new Set(html.match(/https:\/\/meli\.la\/\w+/g) || [])].filter((l) => !vivos.has(l));
    if (muertos.length) err(file, `enlaces que no son de ningún producto en venta: ${muertos.join(', ')}`);
    const sinMarca = [...html.matchAll(/<a\b(?:[^>"]|"[^"]*")*href="https:\/\/meli\.la\/\w+"(?:[^>"]|"[^"]*")*>/g)].filter((m) => !m[0].includes('data-cmx-prod='));
    if (sinMarca.length) err(file, `${sinMarca.length} botón(es) de compra sin data-cmx-prod="<categoria>:<id>": su enlace no se actualizaría nunca`);
  }
}

// ── Compáralo eSIM (dic-2026) ────────────────────────────────────────────────
// 1) Todo plan publicado lleva un enlace de Awin de SU anunciante y de nuestro
//    publisher: un `buy_url` directo del proveedor no paga comisión, y el catálogo
//    de Wanderly lo trae en cada fila. 2) Los JSON que baja el navegador se leen.
// 3) hreflang recíproco entre las tres versiones de cada página.
{
  const dirEsim = join(ROOT, 'assets/data/esim');
  if (existsSync(dirEsim)) {
    const leer = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { err(relative(ROOT, p).replace(/\\/g, '/'), `JSON ilegible: ${e.message}`); return null; } };
    leer(join(dirEsim, 'destinos.json'));
    leer(join(dirEsim, 'tipos-cambio.json'));
    const dirPl = join(dirEsim, 'planes');
    for (const f of existsSync(dirPl) ? readdirSync(dirPl) : []) {
      const d = leer(join(dirPl, f));
      for (const p of d?.planes || []) {
        if (!esEnlaceAwinDe(p.t, p.link)) err(`assets/data/esim/planes/${f}`, `el plan ${p.id} no lleva un enlace de Awin válido de su tienda (no se publica un enlace directo)`);
        if (!p.mon || typeof p.precio !== 'number') err(`assets/data/esim/planes/${f}`, `el plan ${p.id} no trae precio y moneda originales`);
      }
    }
  }
  const manif = join(ROOT, 'scripts/esim/paginas.json');
  if (existsSync(manif)) {
    const urls = JSON.parse(readFileSync(manif, 'utf8')).paginas || [];
    const alt = new Map();
    for (const u of urls) {
      const abs = join(ROOT, u.replace(/^\//, ''), 'index.html');
      if (!existsSync(abs)) { err(u, 'página de eSIM del manifiesto que no existe'); continue; }
      const h = readFileSync(abs, 'utf8');
      alt.set('https://comparalo.mx' + u, [...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => m[2]));
    }
    for (const [u, hrefs] of alt) {
      if (!hrefs.includes(u)) err(u, 'su hreflang no se incluye a sí misma');
      for (const h of hrefs) if (alt.has(h) && !alt.get(h).includes(u)) err(u, `hreflang no recíproco con ${h}`);
    }
  }
}

/* APP INSTALABLE (30-dic-2026). Si el manifest no se puede leer o uno de sus iconos no está, el
   navegador deja de ofrecer «Instalar» en TODO el sitio y nadie se entera: no hay error a la vista.
   Las líneas de cada página (manifest, icono de iPhone, cmx-app.js) no se exigen aquí a propósito:
   las repone sync-site.js en la siguiente corrida, y un fallo por eso tumbaría una corrida de precios. */
{
  const mf = 'manifest.webmanifest';
  try {
    const m = JSON.parse(readFileSync(join(ROOT, mf), 'utf8'));
    if (m.display !== 'standalone') err(mf, 'display debe ser "standalone" para que se abra como app');
    if (!m.start_url || !m.name || !m.short_name) err(mf, 'faltan name, short_name o start_url');
    const ic = m.icons || [];
    for (const t of ['192x192', '512x512']) if (!ic.some((i) => i.sizes === t)) err(mf, `falta el icono de ${t} (Chrome no ofrece instalar sin él)`);
    for (const i of ic) if (!existsSync(join(ROOT, i.src))) err(mf, `el icono ${i.src} no existe`);
  } catch (e) { err(mf, 'no se puede leer como JSON: ' + e.message); }
  for (const f of ['assets/js/cmx-app.js', 'assets/img/app/apple-touch-icon.png', 'app/index.html', 'sw.js']) if (!existsSync(join(ROOT, f))) err(f, 'falta: es parte de la app instalable');
}

if (errors.length) {
  console.error(`✗ ${errors.length} problema(s) en ${pages} páginas:\n  ` + errors.join('\n  '));
  process.exit(1);
}
console.log(`✓ ${pages} páginas y ${redirects} redirecciones sin problemas`);
