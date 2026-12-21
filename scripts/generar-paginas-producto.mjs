#!/usr/bin/env node
/**
 * generar-paginas-producto.mjs — una página por producto con su historial de precio.
 *
 * Fase 3 del plan de SEO. Lo que el sitio ya sabe de un producto —cuánto cuesta
 * hoy, cuánto es lo menos que ha costado, cuánto lo más, y la curva— solo se ve
 * hoy dentro de una ventana que abre un clic y que pinta JavaScript. Ningún
 * buscador ni ninguna IA entra ahí. Estas páginas lo escriben en HTML, con la
 * curva como SVG servido, así que se lee sin ejecutar nada.
 *
 * URL: /precios/<seccion>/<slug>/  (seccion: proteina, creatina, consolas…)
 * Se eligió una sección propia y no colgarlas del listado porque son cientos y
 * porque «precios» es lo que el sitio dice ser; además deja una sola regla de
 * prefijo en `sync-site.js` en vez de cientos de rutas en una lista.
 *
 * DE DÓNDE SALE CADA DATO, que es lo que hace que no mienta:
 *   · nombre, imagen, PRECIO DE HOY y enlace → `assets/data/avisos/<favKey>.json`,
 *     que `generar-avisos-catalogo.js` escribe LEYENDO EL ARRAY DE LA PÁGINA. Es
 *     la única fuente donde la pareja (favKey, id) ya está resuelta, que es la
 *     misma con la que la página guarda los avisos y con la que viaja a la base
 *     de alertas. El precio de `merged-admin.json` no sirve aquí: el id de la
 *     base no siempre es el de la página y lo que importa es lo que ve el
 *     visitante.
 *   · mínimo, máximo, curva y días → `scripts/historico-precios.json`, el
 *     canónico, NO el publicado de 30 días.
 *
 * LA VENTANA ES SOLO LA COMPARABLE. Hasta el 22-nov el precio del día era la
 * oferta más barata del CATÁLOGO (API) y desde el 25-nov es el de la
 * PUBLICACIÓN de nuestro enlace. No miden lo mismo y el de catálogo es más
 * bajo, así que mezclarlos publicaría mínimos que nunca existieron —es el mismo
 * fallo que se corrigió en las guías de Reyes—. Misma regla que
 * `sync-min30.mjs`, `sync-guias-minimos.mjs` y `sync-historico-texto.mjs`.
 *
 * QUIÉN ENTRA: hacen falta MIN_DIAS días observados en esa ventana y que el
 * precio se haya MOVIDO. Un producto plano daría una página que no tiene nada
 * que contar —y una página así es justo lo que un buscador llama contenido
 * pobre—, así que espera a tener historia. Los huecos NO se interpolan: un día
 * sin registro es un día pausado o sin stock, y la curva se corta ahí.
 *
 * BORRA LO QUE YA NO TOCA. Un producto que se pausa, pierde el enlace o sale
 * del array deja de cumplir, y su página se elimina en la misma corrida: una
 * página de precios de algo que ya no se vende es peor que no tenerla.
 *
 * Uso: node scripts/generar-paginas-producto.mjs [--seccion=a,b] [--check] [--dry-run]
 * Después: node scripts/sync-site.js && node scripts/check-site.js
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { articuloPlural } from './_articulos.js';
import { nombresDe } from './_nombres.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const AVISOS = join(ROOT, 'assets/data/avisos');
const HIST = join(ROOT, 'scripts/historico-precios.json');
const BASE = 'https://comparalo.mx';
const RAIZ = join(ROOT, 'precios');
const MIN_DIAS = 20;            // días observados en la ventana comparable
const SVG_W = 620, SVG_H = 170, PAD = 26;

const arg = (n, d) => {
  const m = process.argv.find((a) => a.startsWith('--' + n + '='));
  return m ? m.slice(n.length + 3) : d;
};
const CHECK = process.argv.includes('--check');
const DRY = process.argv.includes('--dry-run') || CHECK;

/* Las secciones que hoy tienen página de producto. Cada una nombra el archivo
   de `assets/data/avisos/`, el segmento de URL y cómo se llama en el texto.
   Se amplía agregando una línea: el resto del script no sabe de categorías. */
const SECCIONES = [
  { sec: 'proteina', archivo: 'proteina.json',             nombre: 'proteína',  cat: 'proteina',             padre: ['Suplementos', '/suplementos/'] },
  { sec: 'creatina', archivo: 'suplementos_creatina.json', nombre: 'creatina',  cat: 'creatina',             padre: ['Suplementos', '/suplementos/'] },
  { sec: 'consolas', archivo: 'videojuegos_consolas.json', nombre: 'consola',   cat: 'videojuegos_consolas', padre: ['Videojuegos', '/videojuegos/'] },
];
const pedidas = arg('seccion', '').split(',').map((s) => s.trim()).filter(Boolean);
const LISTA = pedidas.length ? SECCIONES.filter((s) => pedidas.includes(s.sec)) : SECCIONES;
if (!LISTA.length) { console.error('Ninguna sección conocida. Hay: ' + SECCIONES.map((s) => s.sec).join(', ')); process.exit(1); }

if (!existsSync(HIST)) { console.error('No está scripts/historico-precios.json'); process.exit(1); }
const CANON = JSON.parse(readFileSync(HIST, 'utf8'));
const VENTANA = (CANON.fechas || []).filter((f) => (CANON.fuentes || {})[f] === 'link').sort();
if (!VENTANA.length) { console.error('No hay ni un día medido por enlace: no hay ventana comparable.'); process.exit(1); }
const DESDE = VENTANA[0], HASTA = VENTANA[VENTANA.length - 1];

/* ── utilidades ─────────────────────────────────────────── */
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n) => '$' + Math.round(n).toLocaleString('es-MX');
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaLarga = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]} de ${MES[+m[2] - 1]}` : ''; };
const fechaCorta = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]} ${MES3[+m[2] - 1]}` : ''; };

function slugificar(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/g, '');
}

/* Una serie puede venir partida ("cat|id", "cat|id#2") cuando el producto cambió
   de publicación. Son publicaciones DISTINTAS y no se empalman: vale la última,
   que es la del enlace que la página publica hoy. */
function serieDe(claveHist, id) {
  const base = claveHist + '|' + id;
  const ks = Object.keys(CANON.series || {}).filter((k) => k === base || k.startsWith(base + '#')).sort();
  return ks.length ? CANON.series[ks[ks.length - 1]] : null;
}

/* Precio de cada día de la ventana. Un día fuera de todo tramo es un HUECO y
   entra como null: no se rellena con el precio de al lado. */
function serieDiaria(serie) {
  if (!serie) return null;
  const cambios = (serie.p || []).slice().sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const tramos = serie.r || [];
  if (!cambios.length || !tramos.length) return null;
  return VENTANA.map((f) => {
    if (!tramos.some(([a, b]) => f >= a && f <= b)) return { f, v: null };
    let v = null;
    for (const [cf, cp] of cambios) { if (cf <= f) v = cp; else break; }
    return { f, v };
  });
}

function resumen(dias) {
  if (!dias) return null;
  const con = dias.filter((d) => d.v != null);
  if (!con.length) return null;
  let min = con[0], max = con[0], cambios = 0;
  for (const d of con) { if (d.v < min.v) min = d; if (d.v > max.v) max = d; }
  for (let i = 1; i < con.length; i++) if (con[i].v !== con[i - 1].v) cambios++;
  return { n: con.length, huecos: dias.length - con.length, min, max, cambios, ultimo: con[con.length - 1], primero: con[0] };
}

/* Curva en SVG SERVIDO: la pinta el servidor, no el navegador, porque el punto
   de estas páginas es que la lean los robots que no ejecutan JavaScript. Cada
   racha sin huecos es su propia polilínea, así que un hueco se ve como un corte
   y no como una línea recta que nadie midió. */
function curva(dias, r) {
  const n = dias.length;
  if (n < 2) return '';
  const lo = Math.min(r.min.v, r.max.v), hi = Math.max(r.min.v, r.max.v);
  const rango = hi - lo || 1;
  const x = (i) => PAD + (i * (SVG_W - PAD * 2)) / (n - 1);
  const y = (v) => SVG_H - PAD - ((v - lo) * (SVG_H - PAD * 2)) / rango;
  const tramos = []; let act = [];
  dias.forEach((d, i) => {
    if (d.v == null) { if (act.length > 1) tramos.push(act); act = []; return; }
    act.push(x(i).toFixed(1) + ',' + y(d.v).toFixed(1));
  });
  if (act.length > 1) tramos.push(act);
  const lineas = tramos.map((t) => `<polyline points="${t.join(' ')}"/>`).join('');
  const iMin = dias.findIndex((d) => d.f === r.min.f), iMax = dias.findIndex((d) => d.f === r.max.f);
  return `<svg class="pp-svg" viewBox="0 0 ${SVG_W} ${SVG_H}" role="img" aria-label="Precio de los últimos ${r.n} días: mínimo ${money(r.min.v)} el ${fechaLarga(r.min.f)}, máximo ${money(r.max.v)} el ${fechaLarga(r.max.f)}.">`
    + `<g class="pp-g">${lineas}</g>`
    + (iMin >= 0 ? `<circle class="pp-pt pp-lo" cx="${x(iMin).toFixed(1)}" cy="${y(r.min.v).toFixed(1)}" r="4"/>` : '')
    + (iMax >= 0 ? `<circle class="pp-pt pp-hi" cx="${x(iMax).toFixed(1)}" cy="${y(r.max.v).toFixed(1)}" r="4"/>` : '')
    + `</svg>`;
}

/* ── la página ──────────────────────────────────────────── */
function pagina(p, s, r, dias, hoy) {
  const url = `${BASE}/precios/${s.sec}/${p.slug}/`;
  const nom = p.n;
  /* El título lleva el nombre y la palabra que describe la página. Se recorta
     por el nombre, nunca por «precio e historial», que es por lo que posiciona.
     check-site.js falla por encima de 70. */
  const cola = ': precio e historial';
  let titulo = nom + cola;
  if (titulo.length > 70) titulo = nom.slice(0, 70 - cola.length - 1).replace(/[\s,.-]+$/, '') + '…' + cola;
  const enMin = hoy <= r.min.v;
  const dif = hoy - r.min.v;
  const desc = `Precio de hoy de ${nom}: ${money(hoy)}. En los últimos ${r.n} días su mínimo fue ${money(r.min.v)} y su máximo ${money(r.max.v)}. Te avisamos por correo si baja.`.slice(0, 160);
  const img = p.i || `${BASE}/fotos/og/suplementos-og.jpg`;

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [{
      '@type': 'Product', '@id': url + '#producto', name: nom, image: p.i || undefined,
      description: `Historial de precio de ${nom} en Mercado Libre México, registrado por comparalo.mx desde el ${fechaLarga(DESDE)}.`,
      offers: {
        '@type': 'Offer', url: url, priceCurrency: 'MXN', price: String(hoy),
        availability: 'https://schema.org/InStock', seller: { '@type': 'Organization', name: 'Mercado Libre México' },
      },
    }, {
      '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: BASE + '/' },
        { '@type': 'ListItem', position: 2, name: s.padre[0], item: BASE + s.padre[1] },
        { '@type': 'ListItem', position: 3, name: p.catTitulo, item: BASE + p.listado },
        { '@type': 'ListItem', position: 4, name: nom, item: url },
      ],
    }],
  };

  const filas = dias.filter((d) => d.v != null).slice(-10).reverse()
    .map((d) => `<tr><td>${fechaCorta(d.f)}</td><td>${money(d.v)}</td></tr>`).join('\n        ');

  return `<!DOCTYPE html>
<html lang="es-MX">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow">
<meta name="geo.region" content="MX">
<meta property="og:type" content="article">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:locale" content="es_MX">
<meta property="og:site_name" content="comparalo.mx">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="/logopng.png">
<link rel="preconnect" href="https://api.fontshare.com" crossorigin>
<link href="https://api.fontshare.com/v2/css?f[]=satoshi@800,700,600,500,400&display=swap" rel="stylesheet">
<script>(function(){try{var s=null;try{s=localStorage}catch(e){}if(/[?&]bot=off/.test(location.search)){if(s)s.removeItem('cmx-bot');return}var b=/[?&]bot=claude/.test(location.search)||(s&&s.getItem('cmx-bot')==='1');if(b&&s)s.setItem('cmx-bot','1');if(b||location.protocol==="file:"||/^(localhost|127\\.0\\.0\\.1|\\[::1\\]|::1)$|\\.local$|\\.test$|\\.netlify\\.app$/.test(location.hostname)){window['ga-disable-G-9TKZ4ER13X']=true;if(window.console&&console.info)console.info('[comparalo] GA4 apagado: revision o fuera de produccion')}}catch(e){}})();</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-9TKZ4ER13X"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-9TKZ4ER13X');</script>
<script src="/assets/js/analytics.js" defer></script>
<script type="application/ld+json">
${JSON.stringify(ld)}
</script>
<link rel="stylesheet" href="/assets/css/cmx-site.css">
<link rel="stylesheet" href="/assets/css/cmx-precio.css">
</head>
<body class="pp" data-pp-cat="${esc(p.favKey)}" data-pp-id="${esc(p.id)}">

<!-- cmx-header:start -->
<!-- cmx-header:end -->

<main class="pp-wrap">
  <nav class="pp-bc" aria-label="Ruta"><a href="/">Inicio</a> › <a href="${s.padre[1]}">${esc(s.padre[0])}</a> › <a href="${p.listado}">${esc(p.catTitulo)}</a></nav>

  <article class="pp-main">
    <header class="pp-hd">
      ${p.i ? `<img class="pp-img" src="${esc(p.i)}" alt="${esc(nom)}" width="120" height="120" loading="eager">` : ''}
      <div>
        <h1>${esc(nom)}</h1>
        <p class="pp-sub">Precio en Mercado Libre y su historial, registrado por nosotros desde el ${fechaLarga(DESDE)}.</p>
      </div>
    </header>

    <section class="pp-cifras" aria-label="Precio de hoy y del periodo">
      <div class="pp-c pp-c-hoy"><span>Hoy</span><strong>${money(hoy)}</strong></div>
      <div class="pp-c"><span>Mínimo de ${r.n} días</span><strong>${money(r.min.v)}</strong><em>${fechaLarga(r.min.f)}</em></div>
      <div class="pp-c"><span>Máximo de ${r.n} días</span><strong>${money(r.max.v)}</strong><em>${fechaLarga(r.max.f)}</em></div>
    </section>

    <p class="pp-veredicto ${enMin ? 'is-low' : ''}">${enMin
      ? `<strong>Hoy está en su precio más bajo</strong> desde que lo seguimos (${r.n} días).`
      : `Hoy está <strong>${money(dif)} arriba</strong> de su mínimo de ${r.n} días, que fue el ${fechaLarga(r.min.f)}.`}</p>

    <figure class="pp-fig">
      ${curva(dias, r)}
      <figcaption>Precio diario del ${fechaLarga(DESDE)} al ${fechaLarga(HASTA)}. ${r.cambios === 0
        ? 'No cambió de precio en todo el periodo.'
        : `Cambió de precio ${r.cambios} ${r.cambios === 1 ? 'vez' : 'veces'}.`}${r.huecos ? ` ${r.huecos} ${r.huecos === 1 ? 'día sin registro' : 'días sin registro'} (pausado o sin stock): la línea se corta ahí y no se rellena.` : ''}</figcaption>
    </figure>

    <div class="pp-cta">
      <a class="pp-ml" href="${esc(p.l)}" target="_blank" rel="sponsored nofollow noopener" data-pp-ml data-n="${esc(nom)}" data-v="${hoy}">Ver en Mercado Libre ↗</a>
      <button type="button" class="pp-aviso" data-pp-aviso>✉ Avísame si baja</button>
    </div>
    <p class="pp-nota">El enlace es de afiliado: si compras ahí, nos pagan una comisión sin que a ti te cueste más. El precio es el de la publicación a la que lleva nuestro enlace, que es la que verás al dar clic.</p>

    <section class="pp-tabla">
      <h2>Últimos ${Math.min(10, r.n)} días con registro</h2>
      <table>
        <thead><tr><th>Día</th><th>Precio</th></tr></thead>
        <tbody>
        ${filas}
        </tbody>
      </table>
    </section>

    <p class="pp-volver"><a href="${p.listado}">← Ver ${p.todas} ${esc(p.plural)} con su precio de hoy</a></p>
  </article>
</main>

<!-- cmx-footer:start -->
<!-- cmx-footer:end -->

<script src="/assets/js/cmx-alertas.js" defer></script>
<script src="/assets/js/cmx-precio.js" defer></script>
<script src="/js/onboarding.js" defer></script>
</body>
</html>
`;
}

/* ── corrida ────────────────────────────────────────────── */
let escritas = 0, borradas = 0, fuera = 0, total = 0;
const urls = [];
const resumenSec = [];

for (const s of LISTA) {
  const ruta = join(AVISOS, s.archivo);
  if (!existsSync(ruta)) { console.error(`  ✗ ${s.sec}: no está assets/data/avisos/${s.archivo} (corre antes generar-avisos-catalogo.js)`); continue; }
  const cat = JSON.parse(readFileSync(ruta, 'utf8'));
  const dir = join(RAIZ, s.sec);
  const vistos = new Set();
  let esc_ = 0, fue = 0;

  const usados = new Map();
  for (const id of Object.keys(cat.items || {})) {
    total++;
    const it = cat.items[id];
    const hoy = Number(it.p);
    if (!it.n || !it.l || !(hoy > 0)) { fue++; continue; }
    const dias = serieDiaria(serieDe(cat.hist, id));
    const r = resumen(dias);
    /* El doble filtro: datos suficientes y algo que contar. */
    if (!r || r.n < MIN_DIAS || r.min.v === r.max.v) { fue++; continue; }

    let slug = slugificar(it.n);
    if (!slug) slug = 'producto-' + id;
    if (usados.has(slug)) slug = slug + '-' + slugificar(id);   // dos nombres iguales: desempata el id
    usados.set(slug, id);

    /* «todos los creatina» estaba mal dos veces: adivinar el genero por la
       terminacion falla en cuatro de 29 categorias, y un nombre singular no
       concuerda con un articulo plural. Sale del registro compartido. */
    const [, plural] = nombresDe(s.cat, cat.titulo);
    const art = articuloPlural(s.cat, plural);
    const p = { ...it, id, slug, favKey: cat.cat, catTitulo: cat.titulo, listado: cat.url,
      plural, todas: art === 'las' ? 'todas las' : 'todos los' };
    const html = pagina(p, s, r, dias, hoy);
    const destino = join(dir, slug, 'index.html');
    vistos.add(slug);
    urls.push(`${BASE}/precios/${s.sec}/${slug}/`);
    const antes = existsSync(destino) ? readFileSync(destino, 'utf8') : null;
    if (antes !== html) {
      esc_++;
      if (!DRY) { mkdirSync(join(dir, slug), { recursive: true }); writeFileSync(destino, html); }
    }
  }

  /* Lo que ya no cumple se va: una página de precios de algo que no se vende
     es peor que no tenerla. */
  if (existsSync(dir)) {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (!statSync(p).isDirectory() || vistos.has(n)) continue;
      borradas++;
      if (!DRY) rmSync(p, { recursive: true, force: true });
    }
  }
  escritas += esc_; fuera += fue;
  resumenSec.push({ sec: s.sec, items: Object.keys(cat.items || {}).length, paginas: vistos.size, escritas: esc_, fuera: fue });
}

/* EL SITEMAP NO SE TOCA AQUI (21-dic-2026). `generar-sitemap.js` lo reescribe
   entero recorriendo el arbol, asi que recoge estas paginas solo —comprobado:
   las 110 entraron sin ayuda— y cualquier bloque que escribieramos aqui lo
   borraria la siguiente corrida. Un archivo, un dueño. */

console.log(`Páginas de producto (ventana comparable ${DESDE} → ${HASTA}, ${VENTANA.length} días):`);
for (const r of resumenSec) console.log(`  ${r.sec.padEnd(10)} ${String(r.paginas).padStart(4)} páginas de ${String(r.items).padStart(4)} productos · ${r.fuera} sin datos suficientes`);
console.log(`  ${urls.length} páginas en total${CHECK ? '' : (escritas ? `, ${escritas} escritas` : ', ninguna por escribir')}${borradas ? `, ${borradas} retiradas` : ''}`);
console.log('  el sitemap lo regenera generar-sitemap.js, que recoge estas páginas solo.');
if (CHECK && (escritas || borradas)) process.exit(1);
