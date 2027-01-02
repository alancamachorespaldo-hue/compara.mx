#!/usr/bin/env node
/**
 * sync-site.js — escribe el encabezado, el breadcrumb, "Sigue explorando" y el pie
 * compartidos en todas las páginas públicas, entre marcadores:
 *   <!-- cmx-header:start/end -->  <!-- cmx-bc:start/end -->
 *   <!-- cmx-related:start/end --> <!-- cmx-footer:start/end -->
 * Estilos en /assets/css/cmx-site.css; categorías en /js/categorias.js.
 *
 * Uso: node scripts/sync-site.js [--only=header,footer,related,head] [--dry-run] [--check]
 * Idempotente. Al agregar una página nueva, correrlo y revisar `git diff --stat`.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'fs';
import { join, relative, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';
import { esimLang, esimHeaderHtml, esimFooterHtml } from './esim/_layout.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '_interno', 'scripts', '.git', '.github', '.claude', 'assets', 'js', 'fotos']);
const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').split('=')[1];
const ONLY = (arg('only') || 'head,header,footer,related').split(',');
const DRY = process.argv.includes('--dry-run');
const CHECK = process.argv.includes('--check');

/* ── Datos ─────────────────────────────────────────────── */
const ctx = { window: {} };
vm.runInNewContext(readFileSync(join(ROOT, 'js/categorias.js'), 'utf8'), ctx);
const BY_URL = {};
[...ctx.window.CMX_CATS, ...ctx.window.CMX_SUBS].forEach((c) => { BY_URL[c.url] = c; });

/* eSIM de viaje (23-dic-2026): hasta hoy solo 2 de ~700 páginas enlazaban /esim/ y Google tenía sus destinos
   como «descubierta, sin indexar». Va en el desplegable, el pie y «Sigue explorando», no en NAV_LINKS: ese
   también pinta el menú plano del encabezado viejo y un octavo enlace no cabe. */
const ESIM_LINK = ['eSIM de viaje', '/esim/'];
const NAV_LINKS = [
  ['Celulares', '/celulares/'], ['Laptops', '/laptops/'], ['Electrodomésticos', '/electrodomesticos/'],
  ['Suplementos', '/suplementos/'], ['Bicicletas', '/bicis/'], ['Videojuegos', '/videojuegos/'],
  ['Tecnología', '/tecnologia/'], ['Guías', '/guias/'],
];

const ARTICLES = new Set([
  '/suplementos/amazon-vs-mercado-libre-suplementos-mexico/', '/suplementos/como-comprar-suplementos-originales/',
  '/suplementos/complejo-b/complejo-b-cual-comprar/', '/suplementos/creatina/creatina-mexico-cual-comprar/',
  '/suplementos/creatina/creatina-monohidratada-guia-completa/', '/suplementos/creatina/creatina-vs-proteina/',
  '/suplementos/magnesio/magnesio-para-dormir-mexico/', '/suplementos/magnesio/tipos-de-magnesio-cual-comprar/',
  '/suplementos/omega3/omega3-cual-comprar/', '/suplementos/proteina/mejor-proteina-vegana/',
  '/suplementos/proteina/proteina-concentrada-vs-aislada-vs-vegana/', '/suplementos/proteina/proteina-para-mujeres-mexico/',
  '/suplementos/proteina/proteina-por-precio-mexico-2026/', '/suplementos/proteina/proteina-whey-cual-comprar/',
  '/suplementos/suplementos-mas-comprados/', '/suplementos/suplementos-por-edad/',
  '/bicis/bicicleta-electrica-vale-la-pena/', '/bicis/como-elegir-bicicleta-electrica/',
  '/laptops/como-elegir-laptop/', '/laptops/laptop-gamer-menos-20000-pesos/', '/laptops/laptop-para-universidad/',
  '/celulares/iphone/iphone-18-pro-precio/', '/celulares/iphone/iphone-18-pro-vs-iphone-17-pro/',
  '/celulares/iphone/iphone-18-pro-vs-samsung-s26-ultra/', '/celulares/iphone/iphone-duo-plegable-precio/',
]);

const HUB = {
  celulares: '/celulares/', iphone: '/celulares/iphone/', proteina: '/suplementos/proteina/', creatina: '/suplementos/creatina/',
  magnesio: '/suplementos/magnesio/', omega3: '/suplementos/omega3/', complejob: '/suplementos/complejo-b/', suplementos: '/suplementos/',
  bicis: '/bicis/', laptops: '/laptops/', cafeteras: '/electrodomesticos/cafeteras/', freidoras: '/electrodomesticos/freidoras/',
  microondas: '/electrodomesticos/microondas/', refrigeradores: '/electrodomesticos/refrigeradores/', lavadoras: '/electrodomesticos/lavadoras/', estufas: '/electrodomesticos/estufas/', electro: '/electrodomesticos/', ollas: '/electrodomesticos/ollas/', audifonos: '/tecnologia/audifonos/',
  bocinas: '/tecnologia/bocinas/', smartwatches: '/tecnologia/smartwatches/', lentes: '/tecnologia/lentes-inteligentes/', tecnologia: '/tecnologia/', videojuegos: '/videojuegos/',
  televisiones: '/entretenimiento/televisiones/', salas: '/hogar/salas/', hogar: '/hogar/',
};
const RELATED_CATS = {
  celulares: ['/celulares/android/', '/celulares/iphone/', '/tecnologia/tablets/', '/laptops/'],
  iphone: ['/celulares/android/', '/tecnologia/tablets/', '/tecnologia/smartwatches/'],
  proteina: ['/suplementos/creatina/', '/suplementos/magnesio/', '/suplementos/omega3/'],
  creatina: ['/suplementos/proteina/', '/suplementos/magnesio/', '/suplementos/omega3/'],
  magnesio: ['/suplementos/omega3/', '/suplementos/complejo-b/', '/suplementos/proteina/'],
  omega3: ['/suplementos/magnesio/', '/suplementos/complejo-b/', '/suplementos/creatina/'],
  complejob: ['/suplementos/magnesio/', '/suplementos/omega3/', '/suplementos/proteina/'],
  suplementos: ['/suplementos/proteina/', '/suplementos/creatina/', '/suplementos/magnesio/'],
  bicis: ['/tecnologia/smartwatches/', '/tecnologia/audifonos/', '/suplementos/'],
  lentesSol: ['/tecnologia/lentes-inteligentes/', '/tecnologia/smartwatches/', '/tecnologia/audifonos/'],
  motos: ['/bicicletas/bici-electricas/', '/tecnologia/audifonos/', '/tecnologia/smartwatches/'],
  lego: ['/pokemon/', '/videojuegos/juegos/', '/videojuegos/consolas/'],
  laptops: ['/tecnologia/tablets/', '/celulares/', '/videojuegos/'],
  cafeteras: ['/electrodomesticos/freidoras/', '/electrodomesticos/microondas/', '/electrodomesticos/refrigeradores/'],
  freidoras: ['/electrodomesticos/microondas/', '/electrodomesticos/cafeteras/', '/electrodomesticos/refrigeradores/'],
  microondas: ['/electrodomesticos/freidoras/', '/electrodomesticos/refrigeradores/', '/electrodomesticos/'],
  refrigeradores: ['/electrodomesticos/freidoras/', '/electrodomesticos/microondas/', '/electrodomesticos/cafeteras/'],
  lavadoras: ['/electrodomesticos/refrigeradores/', '/electrodomesticos/microondas/', '/electrodomesticos/freidoras/'],
  estufas: ['/electrodomesticos/refrigeradores/', '/electrodomesticos/lavadoras/', '/electrodomesticos/microondas/'],
  electro: ['/electrodomesticos/refrigeradores/', '/electrodomesticos/freidoras/', '/electrodomesticos/microondas/'],
  ollas: ['/electrodomesticos/freidoras/', '/electrodomesticos/cafeteras/', '/electrodomesticos/microondas/'],
  audifonos: ['/tecnologia/bocinas/', '/tecnologia/smartwatches/', '/tecnologia/tablets/'],
  bocinas: ['/tecnologia/audifonos/', '/tecnologia/smartwatches/', '/tecnologia/tablets/'],
  smartwatches: ['/tecnologia/audifonos/', '/tecnologia/tablets/', '/celulares/iphone/'],
  tablets: ['/celulares/', '/laptops/', '/tecnologia/smartwatches/'],
  lentes: ['/lentes-de-sol/', '/tecnologia/smartwatches/', '/tecnologia/tablets/', '/celulares/'],
  camaras: ['/tecnologia/bocinas/', '/tecnologia/tablets/', '/entretenimiento/streaming/'],
  tecnologia: ['/tecnologia/tablets/', '/celulares/', '/laptops/'],
  videojuegos: ['/tecnologia/audifonos/', '/laptops/', '/tecnologia/bocinas/'],
  televisiones: ['/entretenimiento/streaming/', '/tecnologia/bocinas/', '/videojuegos/consolas/'],
  salas: ['/entretenimiento/televisiones/', '/tecnologia/bocinas/', '/electrodomesticos/'],
  sillas: ['/hogar/salas/', '/hogar/comedores/', '/laptops/', '/videojuegos/consolas/'],
  comedores: ['/hogar/sillas/', '/hogar/salas/', '/electrodomesticos/'],
  hogar: ['/hogar/salas/', '/hogar/sillas/', '/hogar/comedores/', '/electrodomesticos/', '/entretenimiento/televisiones/'],
  // Las tres páginas de /mascotas/perros/ se enlazan entre sí: quien compara croquetas es
  // justo quien puede querer un suplemento o una transportadora.
  croquetas: ['/mascotas/perros/suplementos/', '/mascotas/perros/transportadoras/', '/suplementos/'],
  suplementosPerro: ['/mascotas/perros/croquetas/', '/mascotas/perros/transportadoras/', '/suplementos/'],
  transportadoras: ['/mascotas/perros/croquetas/', '/mascotas/perros/suplementos/', '/hogar/'],
  // Los dos hubs llevan a los tres listados: son la puerta de entrada al apartado.
  perros: ['/mascotas/perros/croquetas/', '/mascotas/perros/suplementos/', '/mascotas/perros/transportadoras/'],
  mascotas: ['/mascotas/perros/croquetas/', '/mascotas/perros/suplementos/', '/mascotas/perros/transportadoras/'],
  // Pokémon: quien colecciona cartas suele jugar videojuegos de la misma franquicia.
  pokemon: ['/videojuegos/juegos/', '/videojuegos/consolas/', '/videojuegos/controles/'],
  tarjetasPokemon: ['/videojuegos/juegos/', '/videojuegos/consolas/', '/videojuegos/controles/'],
};

function topicOf(p) {
  if (p.startsWith('/celulares/iphone/')) return 'iphone';
  if (p === '/celulares/comparar/') return null;
  if (p.startsWith('/celulares/') || p.startsWith('/guias/celulares/')) return 'celulares';
  if (p.startsWith('/suplementos/proteina') || p.includes('proteina')) return 'proteina';
  if (p.startsWith('/suplementos/creatina/')) return 'creatina';
  if (p.startsWith('/suplementos/magnesio/')) return 'magnesio';
  if (p.startsWith('/suplementos/omega3/')) return 'omega3';
  if (p.startsWith('/suplementos/complejo-b/')) return 'complejob';
  if (p.startsWith('/suplementos/')) return 'suplementos';
  if (p.startsWith('/bicis/') || p.startsWith('/bicicletas/') || p.startsWith('/guias/bicis/')) return 'bicis';
  if (p.startsWith('/motos/')) return 'motos';
  if (p.startsWith('/lego/')) return 'lego';
  if (p.startsWith('/lentes-de-sol/')) return 'lentesSol';
  if (p.startsWith('/laptops/')) return 'laptops';
  if (p.startsWith('/electrodomesticos/cafeteras/') || p.startsWith('/guias/cafeteras/') || p.startsWith('/guias/electrodomesticos/')) return 'cafeteras';
  if (p.startsWith('/electrodomesticos/freidoras/')) return 'freidoras';
  if (p.startsWith('/electrodomesticos/microondas/')) return 'microondas';
  if (p.startsWith('/electrodomesticos/refrigeradores/')) return 'refrigeradores';
  if (p.startsWith('/electrodomesticos/lavadoras/')) return 'lavadoras';
  if (p.startsWith('/electrodomesticos/estufas/')) return 'estufas';
  if (p.startsWith('/electrodomesticos/ollas/')) return 'ollas';
  if (p === '/electrodomesticos/') return 'electro';
  if (p.startsWith('/guias/tecnologia/')) {
    if (/audifonos/.test(p)) return 'audifonos';
    if (/bocina/.test(p)) return 'bocinas';
    if (/smartwatch/.test(p)) return 'smartwatches';
    return 'tecnologia';
  }
  if (p.startsWith('/tecnologia/audifonos/')) return 'audifonos';
  if (p.startsWith('/tecnologia/bocinas/')) return 'bocinas';
  if (p.startsWith('/tecnologia/smartwatches/')) return 'smartwatches';
  if (p.startsWith('/tecnologia/tablets/')) return 'tablets';
  if (p.startsWith('/tecnologia/lentes-inteligentes/')) return 'lentes';
  if (p.startsWith('/tecnologia/camaras-de-seguridad/')) return 'camaras';
  if (p.startsWith('/tecnologia/')) return 'tecnologia';
  if (p.startsWith('/entretenimiento/televisiones/') || p.startsWith('/guias/televisiones/')) return 'televisiones';
  if (p.startsWith('/videojuegos/') || p.startsWith('/guias/videojuegos/')) return 'videojuegos';
  if (p.startsWith('/hogar/salas/')) return 'salas';
  if (p.startsWith('/hogar/sillas/')) return 'sillas';
  if (p.startsWith('/hogar/comedores/')) return 'comedores';
  if (p.startsWith('/hogar/')) return 'hogar';
  if (p.startsWith('/mascotas/perros/croquetas/')) return 'croquetas';
  if (p.startsWith('/mascotas/perros/suplementos/')) return 'suplementosPerro';
  if (p.startsWith('/mascotas/perros/transportadoras/')) return 'transportadoras';
  // Despues de los tres listados: un `startsWith` de /mascotas/perros/ se los tragaria.
  if (p.startsWith('/mascotas/perros/')) return 'perros';
  if (p.startsWith('/mascotas/')) return 'mascotas';
  if (p.startsWith('/pokemon/tarjetas-tcg/') || p.startsWith('/pokemon/peluches/') || p.startsWith('/pokemon/tazos/')) return 'tarjetasPokemon';
  if (p.startsWith('/pokemon/')) return 'pokemon';
  return null;
}
const isGuide = (p) => (p.startsWith('/guias/') && p !== '/guias/' && topicOf(p)) || ARTICLES.has(p);

function activeSection(p) {
  if (p === '/guias/') return ['/guias/', 'page'];
  const t = topicOf(p);
  const map = {
    celulares: '/celulares/', iphone: '/celulares/', laptops: '/laptops/', cafeteras: '/electrodomesticos/', freidoras: '/electrodomesticos/',
    microondas: '/electrodomesticos/', refrigeradores: '/electrodomesticos/', electro: '/electrodomesticos/', ollas: '/electrodomesticos/', proteina: '/suplementos/', creatina: '/suplementos/',
    magnesio: '/suplementos/', omega3: '/suplementos/', complejob: '/suplementos/', suplementos: '/suplementos/', bicis: '/bicis/',
    audifonos: '/tecnologia/', bocinas: '/tecnologia/', smartwatches: '/tecnologia/', tablets: '/tecnologia/', lentes: '/tecnologia/', tecnologia: '/tecnologia/', videojuegos: '/videojuegos/',
    televisiones: '/entretenimiento/', salas: '/hogar/', sillas: '/hogar/', comedores: '/hogar/', hogar: '/hogar/',
  };
  const url = map[t];
  if (!url) return [null, null];
  return [url, p === url ? 'page' : 'true'];
}

/* ── Utilidades ────────────────────────────────────────── */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
const mask = (s) => s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (m) => m.replace(/[^\n]/g, ' '));
const stripEmoji = (s) => s.replace(/^[\s\p{Extended_Pictographic}️‍]+/u, '').trim();

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!SKIP_DIRS.has(name)) walk(p, out); }
    else if (name === 'index.html' || (dir === ROOT && name === '404.html')) out.push(p);
  }
  return out;
}
const pathOf = (abs) => {
  const rel = relative(ROOT, abs).replace(/\\/g, '/');
  return rel === '404.html' ? '/404.html' : '/' + rel.replace(/index\.html$/, '');
};
const isRedirect = (h) => h.length < 3000 && /http-equiv="refresh"|location\.replace\(/i.test(h);

const PAGES = walk(ROOT).map((abs) => ({ abs, path: pathOf(abs) }));
const h1Of = (html) => { const m = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i); return m ? stripEmoji(decode(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())) : ''; };
const GUIDES = [];
for (const pg of PAGES) {
  if (!isGuide(pg.path)) continue;
  const html = readFileSync(pg.abs, 'utf8');
  if (isRedirect(html)) continue;
  GUIDES.push({ path: pg.path, topic: topicOf(pg.path), title: h1Of(html) });
}
GUIDES.sort((a, b) => a.path.localeCompare(b.path));

/* ── Generadores ───────────────────────────────────────── */
const SHARE_BTN = '<button class="btn-share" onclick="shareCurrentPage()" title="Compartir esta p&#225;gina" aria-label="Compartir"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg><span class="share-txt">Compartir</span></button>';

/* Encabezado del rediseño (Categorías ▾ · Comparativas · Guías de compra · Ofertas · buscar · menú).
   Solo lo llevan las páginas listadas aquí; conforme se apruebe cada página se agrega su ruta.
   Sus estilos viven en /assets/css/cmx-home.css mientras solo lo use el inicio. */
const HUBS_V2 = ['/tiendas/', '/tiendas/mercado-libre/', '/tiendas/temu/', '/tiendas/honor/', '/tiendas/xiaomi/', '/tiendas/amazon/', '/precios/', '/hogar/', '/electrodomesticos/', '/suplementos/', '/tecnologia/', '/entretenimiento/', '/celulares/', '/bicis/', '/videojuegos/', '/mascotas/', '/mascotas/perros/', '/pokemon/', '/guias/', '/guias-compra/', '/guias-compra/celulares-android/', '/guias-compra/celulares-iphone/', '/guias-compra/freidoras/', '/guias-compra/laptops/', '/guias-compra/smartwatches/'];
/* Listados que ya usan la plantilla cmx-list */
const LISTS_V2 = ['/motos/', '/lego/', '/lentes-de-sol/', '/hogar/salas/', '/hogar/sillas/', '/hogar/comedores/', '/tecnologia/camaras-de-seguridad/', '/tecnologia/lentes-inteligentes/', '/tecnologia/smartwatches/', '/tecnologia/bocinas/', '/tecnologia/tablets/', '/celulares/android/', '/celulares/iphone/', '/suplementos/proteina/', '/laptops/', '/electrodomesticos/cafeteras/', '/suplementos/omega3/', '/suplementos/complejo-b/', '/suplementos/creatina/', '/videojuegos/consolas/', '/bicicletas/bici-ruta/', '/bicicletas/bici-electricas/', '/bicicletas/bici-montana/', '/electrodomesticos/freidoras/', '/electrodomesticos/microondas/', '/electrodomesticos/ollas/', '/electrodomesticos/refrigeradores/', '/electrodomesticos/lavadoras/', '/electrodomesticos/estufas/', '/entretenimiento/televisiones/', '/tecnologia/audifonos/', '/entretenimiento/streaming/', '/videojuegos/controles/', '/videojuegos/teclados-mouse/', '/videojuegos/juegos/', '/mascotas/perros/croquetas/', '/mascotas/perros/suplementos/', '/mascotas/perros/transportadoras/', '/mascotas/perros/juguetes/', '/mascotas/perros/ropa/', '/pokemon/tarjetas-tcg/', '/pokemon/peluches/', '/pokemon/tazos/'];
/* Guías con el sistema nuevo (skill guia-ml-noviembre-2026): mismo encabezado que los listados */
const GUIAS_V2 = ['/guias/celulares/mejores-celulares-mexico/', '/guias/laptops/mejores-laptops-mexico/', '/guias/tecnologia/mejores-smartwatches-mexico/', '/suplementos/proteina/mejor-proteina-vegana/', '/suplementos/proteina/proteina-concentrada-vs-aislada-vs-vegana/', '/laptops/como-elegir-laptop/', '/laptops/laptop-gamer-menos-20000-pesos/', '/laptops/laptop-para-universidad/', '/guias/celulares/precios-iphone-mexico/', '/guias/celulares/iphone-menos-20000-mexico/', '/guias/celulares/mejores-celulares-menos-5000/', '/guias/celulares/celulares-menos-3000-mexico/', '/guias/celulares/mejores-celulares-calidad-precio/', '/guias/cafeteras/espresso-menos-2000/', '/suplementos/creatina/creatina-mexico-cual-comprar/', '/guias/videojuegos/que-consola-comprar-gta-6/', '/guias/videojuegos/consolas-reyes-presupuesto/', '/guias/tecnologia/regalos-tecnologia-reyes-presupuesto/', '/guias/videojuegos/gta-6-guia-completa/', '/guias/laptops/macbook-reacondicionadas/', '/guias/laptops/mejores-laptops-menos-10000/', '/guias/suplementos/proteina-menos-700/', '/guias-compra/freidoras/oster-freidoras-vale-la-pena/', '/guias-compra/freidoras/freidoras-de-aire-por-capacidad/', '/guias-compra/smartwatches/mejores-smartwatches-xiaomi-en-mexico/', '/guias/televisiones/smart-tv-menos-5000/', '/guias/televisiones/smart-tv-menos-3000/', '/guias/bicis/bicicletas-montana-menos-10000/', '/guias/bicis/bicicletas-electricas-por-presupuesto/', '/guias/bicis/mejores-bicicletas-de-ruta/'];
/* Página de ofertas (/ofertas/): encabezado y pie del rediseño, y pie solo-Mercado Libre. */
const OFERTAS_V2 = ['/ofertas/'];
/* Páginas de producto (/precios/<seccion>/<slug>/), que escribe
   `generar-paginas-producto.mjs`: llevan el mismo encabezado y pie que los
   listados, y su pie es de solo Mercado Libre porque solo publican ese precio.
   Van por PREFIJO y no por ruta: son cientos y crecen con cada corrida de
   precios, así que una lista escrita a mano se desincronizaría en silencio. */
const esPaginaProducto = (p) => /^\/precios\/[^/]+\/[^/]+\/$/.test(p);
const HEADER_V2 = new Set(['/', ...HUBS_V2, ...LISTS_V2, ...GUIAS_V2, ...OFERTAS_V2]);
/* Pie del rediseño (azul marino, 4 columnas; en móvil las listas son acordeones). */
const FOOTER_V2 = new Set([...HUBS_V2, ...LISTS_V2, ...OFERTAS_V2]);
/* Páginas que solo publican precios de Mercado Libre: su pie no menciona Amazon. */
const ML_ONLY = new Set([...LISTS_V2, ...OFERTAS_V2]);
function headerV2Html(extra) {
  const cats = NAV_LINKS.filter(([n]) => n !== 'Guías').concat([ESIM_LINK]).map(([n, u]) => `<a href="${u}">${n}</a>`).join('\n          ');
  /* SALTAR AL CONTENIDO (22-dic-2026). Quien navega con teclado o con lector
     de pantalla se come el logo, el desplegable de categorias, Ofertas, el
     buscador y el menu ANTES de llegar al contenido, y eso en cada pagina que
     abre. El ancla va al FINAL de este mismo bloque y no en el <main> de cada
     pagina: asi el salto funciona en las 400 sin tener que tocar ninguna, y no
     se desincroniza el dia que una pagina nueva no ponga el id.
     Solo se ve al enfocarlo con el tabulador (el CSS lo saca de la pantalla
     mientras no tiene el foco), asi que no cambia el diseno de nada. */
  return `<!-- cmx-header:start -->
<a class="cmx-skip" href="#cmx-main">Saltar al contenido</a>
<div class="cmx-hd cmx-hd2" id="cmx-hd">
  <div class="cmx-hd-in">
    <a class="cmx-hd-logo" href="/" aria-label="comparalo.mx, inicio"><img src="/logopng.png" alt="" width="44" height="44"><span>comparalo<i>.mx</i></span></a>
    <nav class="cmx-hd2-nav" aria-label="Navegación principal">
      <div class="cmx-hd2-dd">
        <button type="button" class="cmx-hd2-ddbtn" aria-haspopup="true">Categorías <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg></button>
        <div class="cmx-hd2-menu">
          ${cats}
        </div>
      </div>
      <a href="/tiendas/">Tiendas</a>
      <a href="/precios/">Historial</a>
      <a href="/guias/">Guías de compra</a>
      <a class="cmx-hd2-ofertas" href="/ofertas/"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.2" fill="currentColor"/></svg> Ofertas</a>
    </nav>
    <div class="cmx-hd-act">
      <!-- cmx-hd-extra:start -->${extra || ''}<!-- cmx-hd-extra:end -->
      <button class="cmx-hd-searchbtn" id="cmx-hd-searchbtn" type="button" aria-label="Buscar categoría"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7.5"/><line x1="21" y1="21" x2="16.5" y2="16.5"/></svg><span class="cmx-hd2-searchtx">¿Qué quieres comparar?</span></button>
      <button class="cmx-hd2-burger" type="button" aria-label="Abrir menú de categorías" onclick="document.getElementById('cmx-hd-searchbtn').click()"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg></button>
    </div>
  </div>
</div>
<span id="cmx-main" tabindex="-1"></span>
<!-- cmx-header:end -->`;
}

function headerHtml(p, extra) {
  // Compáralo eSIM (/esim/, /en/esim/, /de/esim/): encabezado propio en su idioma (scripts/esim/_layout.mjs).
  const eL = esimLang(p);
  if (eL) return esimHeaderHtml(eL, extra);
  if (HEADER_V2.has(p) || esPaginaProducto(p)) return headerV2Html(extra);
  const [act, kind] = activeSection(p);
  const links = NAV_LINKS.map(([n, u]) => `<a href="${u}"${u === act ? ` aria-current="${kind}"` : ''}>${n}</a>`).join('\n      ');
  // Mismo enlace de salto que en el encabezado v2; ver el comentario de alla.
  return `<!-- cmx-header:start -->
<a class="cmx-skip" href="#cmx-main">Saltar al contenido</a>
<div class="cmx-hd" id="cmx-hd">
  <div class="cmx-hd-in">
    <a class="cmx-hd-logo" href="/" aria-label="comparalo.mx, inicio"><img src="/logopng.png" alt="" width="28" height="28"><span>comparalo<i>.mx</i></span></a>
    <div class="cmx-hd-search" id="cmx-hd-search"></div>
    <div class="cmx-hd-links" role="navigation" aria-label="Navegación principal">
      ${links}
    </div>
    <div class="cmx-hd-act">
      <button class="cmx-hd-searchbtn" id="cmx-hd-searchbtn" type="button" aria-label="Buscar categoría"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></button>
      <a class="cmx-hd-guias" href="/guias/">Guías</a>
      <!-- cmx-hd-extra:start -->${extra || ''}<!-- cmx-hd-extra:end -->
      ${SHARE_BTN}
    </div>
  </div>
</div>
<span id="cmx-main" tabindex="-1"></span>
<!-- cmx-header:end -->`;
}

function breadcrumbItems(html, p, catText) {
  if (catText) return [['Inicio', '/'], [catText, null, 'breadcrumb-cat']];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1]); } catch { continue; }
    const nodes = Array.isArray(j) ? j : j['@graph'] ? j['@graph'] : [j];
    for (const n of nodes) {
      if (n && n['@type'] === 'BreadcrumbList' && Array.isArray(n.itemListElement)) {
        const els = [...n.itemListElement].sort((a, b) => (a.position || 0) - (b.position || 0));
        return els.map((e, i) => {
          const it = e.item; const url = typeof it === 'string' ? it : it && (it['@id'] || it.url);
          const name = e.name || (it && it.name) || '';
          const rel = url ? url.replace(/^https?:\/\/(www\.)?comparalo\.mx/, '') || '/' : null;
          return [name, i === els.length - 1 ? null : rel];
        });
      }
    }
  }
  return [['Inicio', '/'], [h1Of(html) || 'Esta página', null]];
}
function bcHtml(items) {
  const lis = items.map(([n, u, id]) => {
    if (u) return `<li><a href="${u}">${esc(n)}</a></li>`;
    return id ? `<li aria-current="page"><span id="${id}">${esc(n)}</span></li>` : `<li aria-current="page">${esc(n)}</li>`;
  });
  return `<!-- cmx-bc:start -->
<div class="cmx-bc"><ol aria-label="Ruta de navegación">${lis.join('')}</ol></div>
<!-- cmx-bc:end -->`;
}

function relatedHtml(p) {
  const t = topicOf(p);
  if (!t) return '';
  const guide = isGuide(p);
  const card = (href, k, title, desc, ic, cls = '') => `<a class="cmx-rel-card${cls}" href="${href}">${ic ? `<span class="cmx-rel-ic" aria-hidden="true">${ic}</span>` : ''}<span class="cmx-rel-tx"><span class="cmx-rel-k">${k}</span><span class="cmx-rel-t">${esc(title)}</span>${desc ? `<span class="cmx-rel-d">${esc(desc)}</span>` : ''}</span></a>`;
  let out = '';
  const hub = HUB[t];
  if (guide && hub && hub !== p) {
    const c = BY_URL[hub];
    out += `<h3>Compara los productos</h3><div class="cmx-rel-grid">${card(hub, 'Comparativa', c ? c.name : 'Ver productos', c ? c.sub : 'Precios de Mercado Libre con histórico', c ? c.icon : '', ' cmx-rel-hub')}</div>`;
  }
  const guides = GUIDES.filter((g) => g.topic === t && g.path !== p).slice(0, 4);
  out += `<h3>${guides.length ? 'Guías relacionadas' : 'Guías de compra'}</h3><div class="cmx-rel-grid">${guides.map((g) => card(g.path, 'Guía', g.title)).join('')}${card('/guias/', 'Guías', 'Ver todas las guías de compra', 'Cómo elegir, comparativas y ofertas')}</div>`;
  const cats = (RELATED_CATS[t] || []).filter((u) => u !== p).map((u) => BY_URL[u]).filter(Boolean);
  // /ofertas/ cierra la lista en todas las páginas: es la puerta a lo que bajó de precio en todo el sitio.
  const ofertas = p === '/ofertas/' ? '' : card('/ofertas/', 'Ofertas', 'Lo que bajó de precio hoy',
    'Bajadas de 30 días de todas las categorías, con histórico', '🏷️');
  const esim = card('/esim/', 'Nuevo', 'eSIM de viaje', 'Compara planes de datos por país y precio', '🌐');
  if (cats.length || ofertas) {
    out += `<h3>Sigue con otras categorías</h3><div class="cmx-rel-grid">${cats.map((c) => card(c.url, 'Categoría', c.name, c.sub, c.icon)).join('')}${esim}${ofertas}</div>`;
  }
  const lead = guide ? 'Pasa de la guía a la comparativa o sigue con otros temas.' : 'Guías de compra y categorías que combinan con esta.';
  return `<!-- cmx-related:start -->
<section class="cmx-rel" aria-labelledby="cmx-rel-h"><div class="cmx-rel-in"><h2 id="cmx-rel-h">Sigue explorando</h2><p class="cmx-rel-lead">${lead}</p>${out}</div></section>
<!-- cmx-related:end -->`;
}

// Tiendas y herramientas del pie (28-dic-2026): son enlaces de todo el sitio hacia /tiendas/ y /precios/.
const FOOT_TIENDAS = [['Mercado Libre', '/tiendas/mercado-libre/'], ['Temu', '/tiendas/temu/'], ['HONOR', '/tiendas/honor/'], ['Xiaomi', '/tiendas/xiaomi/'], ['Guías de Amazon', '/tiendas/amazon/'], ESIM_LINK, ['Todas las tiendas', '/tiendas/']];
const FOOT_HERR = [['Historial de precios', '/precios/'], ['Avisos de precio', '/alertas/'], ['Ofertas de hoy', '/ofertas/']];
// «Instalar la app» (30-dic-2026): con data-cmx-app-install, assets/js/cmx-app.js instala de un toque donde el
// navegador lo permite; donde no, el enlace lleva a /app/, que explica los pasos. Dentro de la app se esconde solo.
const FOOT_APP = ['Instalar la app', '/app/', ' data-cmx-app-install="pie"'];
const FOOT_CATS = [['Celulares', '/celulares/'], ['Android', '/celulares/android/'], ['iPhone', '/celulares/iphone/'], ['Laptops', '/laptops/'], ['Electrodomésticos', '/electrodomesticos/'], ['Suplementos', '/suplementos/'], ['Bicicletas', '/bicis/'], ['Videojuegos', '/videojuegos/'], ['Tecnología', '/tecnologia/']];
function footerV2Html(mlOnly) {
  const li = (a) => a.map(([n, u, x]) => `<li><a href="${u}"${x || ''}>${n}</a></li>`).join('');
  const col = (title, items, cls) => `<div class="cmx-ft2-col${cls || ''}"><h3><button type="button" aria-expanded="false" onclick="var c=this.closest('.cmx-ft2-col');this.setAttribute('aria-expanded',c.classList.toggle('open'))">${title}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg></button></h3><ul>${li(items)}</ul></div>`;
  return `<!-- cmx-footer:start -->
<div class="cmx-ft2" role="contentinfo" id="cmx-ft"><div class="cmx-ft2-in">
<div class="cmx-ft2-grid">
<div class="cmx-ft2-brand"><a class="cmx-ft2-logo" href="/" aria-label="comparalo.mx, inicio"><img src="/logopng.png" alt="" width="40" height="40" loading="lazy"><span>comparalo<i>.mx</i></span></a><p>Compara productos de Mercado Libre, Temu, HONOR y Xiaomi, revisa el historial de precios y decide qué comprar y cuándo.</p></div>
${col('Categorías', [['Celulares', '/celulares/'], ['Laptops', '/laptops/'], ['Electrodomésticos', '/electrodomesticos/'], ['Suplementos', '/suplementos/'], ['Bicicletas', '/bicis/'], ['Videojuegos', '/videojuegos/'], ['Tecnología', '/tecnologia/'], ['Todas las categorías', '/#categorias']], ' cmx-ft2-cats')}
${col('Tiendas', FOOT_TIENDAS)}
${col('Recursos', [...FOOT_HERR, FOOT_APP, ['Guías y artículos', '/guias/'], ['Cómo comparamos', '/#metodo'], ['Quiénes somos', '/sobre-nosotros/'], ['Contacto', '/contacto/']])}
${col('Legal', [['Aviso de afiliados', '/aviso-afiliados/'], ['Privacidad', '/privacidad/'], ['Términos', '/terminos/']])}
</div>
<p class="cmx-ft2-bottom">comparalo.mx participa en los programas de afiliados de las tiendas que enlazamos (Mercado Libre, Amazon México, HONOR, Xiaomi, LentesWorld y Temu): si compras desde nuestros enlaces podemos recibir una comisión, sin costo adicional para ti. <a href="/aviso-afiliados/">Leer el aviso de afiliados completo</a>. Los precios y la disponibilidad pueden cambiar; confirma el precio final en la tienda. © 2026 comparalo.mx</p>
</div></div>
<!-- cmx-footer:end -->`;
}

function footerHtml(p) {
  const eL = esimLang(p);
  if (eL) return esimFooterHtml(eL);
  if (FOOTER_V2.has(p) || esPaginaProducto(p)) return footerV2Html(ML_ONLY.has(p) || esPaginaProducto(p));
  const li = (a) => a.map(([n, u, x]) => `<li><a href="${u}"${x || ''}>${n}</a></li>`).join('');
  return `<!-- cmx-footer:start -->
<div class="cmx-ft" role="contentinfo" id="cmx-ft"><div class="cmx-ft-in">
<div class="cmx-ft-disc"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6EE7B7" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg><div><h2>Aviso de afiliados</h2><p>comparalo.mx participa en los programas de afiliados de las tiendas que enlaza (Mercado Libre, Amazon México, HONOR, Xiaomi, LentesWorld y Temu) y es un sitio independiente. Si compras a través de nuestros enlaces recibimos una comisión, sin costo adicional para ti. Esa comisión no influye en el orden ni en las recomendaciones. <a href="/aviso-afiliados/">Leer el aviso de afiliados completo</a></p></div></div>
<div class="cmx-ft-grid">
<div><span class="cmx-ft-brand"><img src="/logopng.png" alt="" width="28" height="28" loading="lazy">comparalo<i>.mx</i></span><p>Compara productos de Mercado Libre, Temu, HONOR y Xiaomi, revisa el historial de precios y decide qué comprar y cuándo.</p></div>
<div><h3>Categorías</h3><ul>${li(FOOT_CATS)}</ul></div>
<div><h3>Tiendas</h3><ul>${li(FOOT_TIENDAS)}</ul></div>
<div><h3>Recursos</h3><ul>${li([...FOOT_HERR, FOOT_APP, ['Guías y artículos', '/guias/'], ['Cómo comparamos', '/#metodo'], ['Quiénes somos', '/sobre-nosotros/'], ['Contacto', '/contacto/'], ['Mapa del sitio', '/sitemap.xml']])}</ul></div>
<div><h3>Legal</h3><ul>${li([['Aviso de afiliados', '/aviso-afiliados/'], ['Privacidad', '/privacidad/'], ['Términos', '/terminos/']])}</ul></div>
</div>
<p class="cmx-ft-bottom">Los precios y la disponibilidad pueden cambiar en cualquier momento. Confirma el precio final en la tienda antes de pagar. © 2026 comparalo.mx</p>
</div></div>
<!-- cmx-footer:end -->`;
}

/* ── Aplicación por página ─────────────────────────────── */
const block = (s, name) => {
  const a = s.indexOf(`<!-- ${name}:start -->`), z = s.indexOf(`<!-- ${name}:end -->`);
  return a > -1 && z > a ? [a, z + `<!-- ${name}:end -->`.length] : null;
};
// Categorías con bajadas de precio (assets/js/price-drops.js; datos en assets/data/bajadas.json)
const DROP_PATHS = new Set(['/suplementos/proteina/', '/suplementos/creatina/', '/suplementos/magnesio/', '/suplementos/omega3/', '/suplementos/complejo-b/', '/suplementos/vitamina-d/',
  '/laptops/', '/bicis/', '/electrodomesticos/freidoras/', '/electrodomesticos/microondas/', '/electrodomesticos/cafeteras/', '/electrodomesticos/refrigeradores/', '/tecnologia/audifonos/', '/tecnologia/bocinas/',
  '/videojuegos/consolas/', '/videojuegos/controles/', '/videojuegos/teclados-mouse/', '/videojuegos/juegos/', '/celulares/android/', '/celulares/iphone/']);
const FONT ='<link href="https://fonts.googleapis.com/css2?family=Asap:wght@300..900&display=swap" rel="stylesheet">';
// Páginas con el panel genérico (filters-panel.js) que no traen ya su propio sistema de favoritos
// (proteína y creatina tienen el suyo, nativo, y no cargan este módulo).
const FAV_PATHS = new Set(['/suplementos/magnesio/', '/suplementos/omega3/', '/suplementos/complejo-b/', '/suplementos/vitamina-d/', '/electrodomesticos/refrigeradores/']);

function locateNav(s) {
  const m = mask(s); const b = Math.max(0, m.indexOf('<body'));
  const i = m.indexOf('<nav', b); if (i < 0) return null;
  let j = m.indexOf('</nav>', i); if (j < 0) return null; j += 6;
  const pre = m.slice(0, i).match(/<header\b[^>]*>\s*$/), post = m.slice(j).match(/^\s*<\/header>/);
  if (pre && post) return [i - pre[0].length, j + post[0].length, s.slice(i, j)];
  return [i, j, s.slice(i, j)];
}
function locateFooter(s) {
  const m = mask(s); let last = -1, k = -1;
  while ((k = m.indexOf('<footer', k + 1)) > -1) last = k;
  if (last < 0) return null;
  const z = m.indexOf('</footer>', last); if (z < 0) return null;
  return [last, z + 9];
}

function processPage(pg) {
  const orig = readFileSync(pg.abs, 'utf8');
  if (isRedirect(orig)) return null;
  const eol = /\r\n/.test(orig) ? '\r\n' : '\n';
  let s = orig; const notes = [];
  const put = (str) => str.replace(/\n/g, eol);

  if (ONLY.includes('head')) {
    if (!s.includes('cmx-site.css')) s = s.replace(/<\/head>/i, put('<link rel="stylesheet" href="/assets/css/cmx-site.css">\n</head>'));
    if (!/family=Asap/.test(s)) s = s.replace(/<\/head>/i, put(FONT + '\n</head>'));
    if (s.includes('cmxPaginate(') && !/paginate\.js/.test(s)) s = s.replace(/<\/head>/i, put('<script src="/assets/js/paginate.js"></script>\n</head>'));
    if (s.includes('data-cmx-filters="panel"') && !/filters-panel\.js/.test(s)) {
      const t = '<script src="/js/onboarding.js" defer></script>';
      s = s.includes(t) ? s.replace(t, put('<script src="/assets/js/filters-panel.js" defer></script>\n') + t) : s.replace(/<\/body>/i, put('<script src="/assets/js/filters-panel.js" defer></script>\n</body>'));
    }
    if (FAV_PATHS.has(pg.path) && !s.includes('src="/assets/js/favorites.js"')) {
      // Debe cargar antes que filters-panel.js: build() llama a window.cmxBuildFavSection de forma
      // síncrona, así que favorites.js tiene que haberse ejecutado (y registrado la función) primero.
      const favTag = '<script src="/assets/js/favorites.js" defer></script>';
      const panelTag = '<script src="/assets/js/filters-panel.js" defer></script>';
      const onboardingTag = '<script src="/js/onboarding.js" defer></script>';
      const anchor = s.includes(panelTag) ? panelTag : s.includes(onboardingTag) ? onboardingTag : null;
      s = anchor ? s.replace(anchor, put(favTag + '\n') + anchor) : s.replace(/<\/body>/i, put(favTag + '\n</body>'));
    }
    if (s.includes('id="grid"') && /cmx-fp|prt-filters|crt-filters|aud-filters/.test(s) && !/filters-scroll\.js/.test(s)) {
      const t = '<script src="/js/onboarding.js" defer></script>';
      s = s.includes(t) ? s.replace(t, put('<script src="/assets/js/filters-scroll.js" defer></script>\n') + t) : s.replace(/<\/body>/i, put('<script src="/assets/js/filters-scroll.js" defer></script>\n</body>'));
    }
    if (DROP_PATHS.has(pg.path) && !s.includes('src="/assets/js/price-drops.js"')) {
      const t = '<script src="/js/onboarding.js" defer></script>';
      s = s.includes(t) ? s.replace(t, put('<script src="/assets/js/price-drops.js" defer></script>\n') + t) : s.replace(/<\/body>/i, put('<script src="/assets/js/price-drops.js" defer></script>\n</body>'));
    }
    /* APP INSTALABLE (30-dic-2026). Todas las páginas declaran el manifest, el icono para la pantalla de
       inicio del iPhone (sin él, iOS pone una captura de la página) y cargan cmx-app.js.
       El manifest que se agrega AQUÍ lleva data-app a propósito: cmx-alertas.js usa «la página enlaza el
       manifest» como marca de que ahí se ofrecen las notificaciones al celular, y las guías y /ofertas/ no
       las ofrecen. Con data-app la página se puede instalar sin encender nada de eso. */
    if (!/<link[^>]+rel="manifest"/i.test(s)) s = s.replace(/<\/head>/i, put('<link rel="manifest" href="/manifest.webmanifest" data-app>\n</head>'));
    if (!/rel="apple-touch-icon"/i.test(s)) s = s.replace(/<\/head>/i, put('<link rel="apple-touch-icon" href="/assets/img/app/apple-touch-icon.png">\n</head>'));
    if (!/<meta[^>]+name="theme-color"/i.test(s)) s = s.replace(/<\/head>/i, put('<meta name="theme-color" content="#006847">\n</head>'));
    if (!/assets\/js\/cmx-app\.js/.test(s)) {
      const t = '<script src="/js/onboarding.js" defer></script>';
      s = s.includes(t) ? s.replace(t, put('<script src="/assets/js/cmx-app.js" defer></script>\n') + t) : s.replace(/<\/body>/i, put('<script src="/assets/js/cmx-app.js" defer></script>\n</body>'));
    }
    if (!/js\/site-nav\.js/.test(s)) s = s.replace(/<\/body>/i, put('<script src="/js/site-nav.js" defer></script>\n</body>'));
    if ((s.includes('card-btn-col-price') || s.includes('data-cmx-layout="v2"')) && !/cards-enhance\.js/.test(s)) {
      const t = '<script src="/js/onboarding.js" defer></script>';
      s = s.includes(t) ? s.replace(t, put('<script src="/assets/js/cards-enhance.js" defer></script>\n') + t) : s.replace(/<\/body>/i, put('<script src="/assets/js/cards-enhance.js" defer></script>\n</body>'));
    }
    if (!/assets\/js\/share\.js/.test(s)) {
      const t = '<script src="/js/onboarding.js" defer></script>';
      s = s.includes(t) ? s.replace(t, put('<script src="/assets/js/share.js" defer></script>\n') + t) : s.replace(/<\/body>/i, put('<script src="/assets/js/share.js" defer></script>\n</body>'));
    }
  }

  if (ONLY.includes('header')) {
    const hb = block(s, 'cmx-header'), bb = block(s, 'cmx-bc');
    let extra = '', hasBc = false, catText = null, a, z;
    if (hb) {
      const seg = s.slice(hb[0], hb[1]);
      const e = seg.match(/<!-- cmx-hd-extra:start -->([\s\S]*?)<!-- cmx-hd-extra:end -->/); extra = e ? e[1] : '';
      hasBc = !!bb;
      if (bb) { const c = s.slice(bb[0], bb[1]).match(/<span id="breadcrumb-cat">([^<]*)<\/span>/); if (c) catText = decode(c[1]); }
      a = hb[0]; z = bb ? Math.max(hb[1], bb[1]) : hb[1];
    } else {
      const loc = locateNav(s);
      if (!loc) { notes.push('sin <nav>'); }
      else {
        const [i, j, navHtml] = loc;
        if (!/href="(\/|\/index\.html|https?:\/\/(www\.)?comparalo\.mx\/?)"/.test(navHtml)) { notes.push('nav sin enlace al inicio, omitido'); }
        else {
          const fav = navHtml.match(/<button[^>]*id="nav-fav-btn"[\s\S]*?<\/button>/); extra = fav ? fav[0] : '';
          hasBc = /nav-breadcrumb|nav-bc\b|breadcrumb-cat|class="[^"]*breadcrumb/.test(navHtml);
          const c = navHtml.match(/<span id="breadcrumb-cat">([^<]*)<\/span>/); if (c) catText = decode(c[1]);
          a = i; z = j;
        }
      }
    }
    if (a !== undefined) {
      // En eSIM el breadcrumb lo escribe generar-esim.mjs en el idioma de la página: se conserva tal cual.
      // Y «tal cual» incluye sus saltos de línea: `put()` los pasaba a CRLF y `generar-esim.mjs` los
      // devolvía a LF en su corrida diaria, así que las 39 páginas de eSIM aparecían cambiadas una y
      // otra vez por dos líneas idénticas. El bloque se pega sin tocar; lo generado aquí sí se convierte.
      const keepBc = esimLang(pg.path) && bb ? s.slice(bb[0], bb[1]) : null;
      const items = !keepBc && hasBc ? breadcrumbItems(s, pg.path, catText) : null;
      const html = put(headerHtml(pg.path, extra) + (!keepBc && items ? '\n' + bcHtml(items) : ''))
        + (keepBc ? eol + keepBc : '');
      s = s.slice(0, a) + html + s.slice(z);
    }
  }

  if (ONLY.includes('footer') || ONLY.includes('related')) {
    let fb = block(s, 'cmx-footer');
    if (ONLY.includes('footer')) {
      if (fb) s = s.slice(0, fb[0]) + put(footerHtml(pg.path)) + s.slice(fb[1]);
      else {
        const loc = locateFooter(s);
        if (loc) s = s.slice(0, loc[0]) + put(footerHtml(pg.path)) + s.slice(loc[1]);
        else {
          const tag = '<script src="/js/onboarding.js" defer></script>';
          if (s.includes(tag)) s = s.replace(tag, put(footerHtml(pg.path) + '\n') + tag);
          else s = s.replace(/<\/body>/i, put(footerHtml(pg.path) + '\n</body>'));
          notes.push('pie agregado (no tenía)');
        }
      }
      fb = block(s, 'cmx-footer');
    }
    if (ONLY.includes('related') && fb) {
      const rb = block(s, 'cmx-related'); const rel = relatedHtml(pg.path);
      if (rb) s = s.slice(0, rb[0]) + (rel ? put(rel) : '') + s.slice(rb[1]);
      else if (rel) { const f = block(s, 'cmx-footer'); s = s.slice(0, f[0]) + put(rel + '\n') + s.slice(f[0]); }
    }
  }

  return { changed: s !== orig, s, notes };
}

let changed = 0; const issues = [];
for (const pg of PAGES) {
  const r = processPage(pg);
  if (!r) continue;
  if (r.notes.length) issues.push(`${pg.path}: ${r.notes.join('; ')}`);
  if (r.changed) { changed++; if (!DRY && !CHECK) writeFileSync(pg.abs, r.s, 'utf8'); }
}
issues.forEach((i) => console.log('  ·', i));
console.log(`${CHECK || DRY ? 'Cambiarían' : 'Actualizadas'}: ${changed} de ${PAGES.length} páginas (${ONLY.join(', ')})`);
if (CHECK && changed) process.exit(1);
