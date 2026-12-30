#!/usr/bin/env node
/**
 * generar-tiendas.mjs [--dry-run] — las páginas de TIENDAS y la portada del HISTORIAL (28-dic-2026).
 *
 * Escribe enteras, y no se editan a mano:
 *   /tiendas/                 qué tiendas compara el sitio y qué se puede hacer con cada una
 *   /tiendas/mercado-libre/   /tiendas/temu/   /tiendas/honor/   /tiendas/xiaomi/   /tiendas/amazon/
 *   /precios/                 portada de las páginas de historial de cada producto
 * y, entre marcadores, dos bloques del inicio: `cmx-tiendas` (la franja de tiendas del hero)
 * y `cmx-ejemplo` (la curva real de la sección de herramientas).
 *
 * Por qué existe: el sitio ya comparaba Mercado Libre, Temu, HONOR y cuatro tiendas de eSIM, y
 * ninguna página lo decía. Quien buscaba «Temu o Mercado Libre» no tenía dónde caer.
 *
 * DE DÓNDE SALE CADA CIFRA: del array y del bloque de Temu de cada página, tras las pausas (lo que
 * ve el visitante), de assets/data/precios/ y del histórico. Nada va escrito a mano: por eso corre
 * en precios-por-link.yml, antes de sync-site.js, que le pone encabezado y pie.
 *
 * REGLAS QUE NO SE ROMPEN AQUÍ:
 *   · Ni un enlace de afiliado: todo enlaza a páginas nuestras.
 *   · Amazon: sin precios, sin historial y sin avisos (su política). Solo se enlazan sus guías.
 *   · Temu: logo sin alterar, sin insinuar respaldo, y se dice que no hay avisos por correo.
 *   · eSIM: sin precios junto a las marcas (términos de Simbye).
 *   · HONOR y Xiaomi: solo cuenta lo comprobado como disponible (`estado: 'disponible'`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIAS } from './categorias.js';
import { TIENDAS } from './tiendas.js';
import { nombresDe } from './_nombres.js';
import { leerArray } from './_html-precios.js';
import { pausasDe, trasPausa } from './_pausas-pagina.js';
import { GUIAS_AMAZON } from './_amazon-permitido.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');
const BASE = 'https://comparalo.mx';
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const json = (f) => JSON.parse(leer(f));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pesos = (n) => '$' + Math.round(n).toLocaleString('es-MX');
const num = (n) => Number(n).toLocaleString('es-MX');
const mediana = (a) => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const suma = (a, f) => a.reduce((s, x) => s + f(x), 0);
const cortar = (s, n) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…');
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const enLetra = (iso) => { const [a, m, d] = iso.split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${a}`; };
const diaMes = (iso) => enLetra(iso).replace(/ de \d{4}$/, '');
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ── Los datos ─────────────────────────────────────────── */
// La página dedicada de las bicis es la que enseña el listado (la del registro es un hub).
const DESTINO = { bicis: 'bicicletas/bici-electricas/index.html', bicisMontana: 'bicicletas/bici-montana/index.html', bicisGravelRuta: 'bicicletas/bici-ruta/index.html' };

function temuDe(html) {
  const b = /\/\*TEMU:start[\s\S]*?\*\/([\s\S]*?)\/\*TEMU:end/.exec(html);
  if (!b) return [];
  return b[1].split('\n').map((l) => l.trim().replace(/,$/, '')).filter((l) => l.startsWith('{"id":"temu-')).map((l) => JSON.parse(l))
    .map((p) => ({ ...p, of: (p.ofertas || []).find((o) => o.tienda === 'temu') }))
    .filter((p) => p.of && p.of.link && typeof p.of.precio === 'number');
}

const cats = [];
for (const [clave, c] of Object.entries(CATEGORIAS)) {
  if (c.principal === false || !fs.existsSync(path.join(RAIZ, c.file))) continue;
  const r = leerArray(c.file, c.varName || 'productos');
  if (!r || !r.ok) { console.warn(`  · ${clave}: no se pudo leer su lista (${r && r.motivo})`); continue; }
  const file = DESTINO[clave] || c.file;
  const html = leer(c.file), pausas = pausasDe(html, c.file);
  const ml = [], honor = [], xiaomi = [];
  for (const p of r.datos) {
    for (const v of (p.variantes && p.variantes.length ? p.variantes.map((x) => ({ ...p, ...x, nombre: x.nombre || p.nombre, idPagina: p.id || p.modeloBase })) : [p])) {
      const q = trasPausa(v, pausas[v.id]);
      if (!q) continue;
      const precio = typeof q.precioML === 'number' ? q.precioML : typeof q.precio === 'number' ? q.precio : null;
      if (q.linkML && precio) ml.push(precio);
      for (const [t, lista] of [['honor', honor], ['xiaomi', xiaomi]]) {
        const o = (q.ofertas || []).find((x) => x.tienda === t && x.estado === 'disponible' && x.link && typeof x.precio === 'number');
        if (o) lista.push({ fecha: o.fecha, id: q.idPagina ?? q.id, nombre: q.nombre, img: q.imagen || q.img || (p.variantes && p.imagen), precio: o.precio, ml: q.linkML ? precio : null });
      }
    }
  }
  const temu = temuDe(leer(file));
  const [, plural] = nombresDe(clave, c.titulo);
  cats.push({ clave, titulo: c.titulo, plural, url: '/' + file.replace('index.html', ''), ml, honor, xiaomi, temu });
}
const conTemu = cats.filter((c) => c.temu.length).sort((a, b) => b.temu.length - a.temu.length);
const conHonor = cats.filter((c) => c.honor.length);
const conXiaomi = cats.filter((c) => c.xiaomi.length).sort((a, b) => b.xiaomi.length - a.xiaomi.length);
const nML = suma(cats, (c) => c.ml.length), nTemu = suma(cats, (c) => c.temu.length), nHonor = suma(cats, (c) => c.honor.length), nXiaomi = suma(cats, (c) => c.xiaomi.length);
if (nML < 500 || cats.length < 20) { console.error(`Solo salen ${nML} productos en ${cats.length} categorías: algo se leyó mal, no se escribe nada.`); process.exit(1); }

const hist = json('scripts/historico-precios.json');
const HOY = hist.fechas[hist.fechas.length - 1];
const fechaXiaomi = conXiaomi.flatMap((c) => c.xiaomi.map((p) => p.fecha)).filter(Boolean).sort().pop() || HOY;
const fechaTemu = conTemu.flatMap((c) => c.temu.map((p) => p.of.fecha)).sort().pop() || HOY;

const esim = json('assets/data/esim/destinos.json');
const ESIM = Object.keys(esim.tiendas).map((id) => ({ id, nombre: TIENDAS[id].nombre, planes: esim.tiendas[id].planes, logo: TIENDAS[id].logo }));
const nDestinos = Array.isArray(esim.destinos) ? esim.destinos.length : Object.keys(esim.destinos).length;
const nPlanes = suma(ESIM, (t) => t.planes);
const nomEsim = ESIM.map((t) => t.nombre).join(', ').replace(/, ([^,]*)$/, ' y $1');

/* Las guías de Amazon, leídas de sus carpetas: una nueva entra sola. */
const guiasAmz = [];
(function andar(rel) {
  const abs = path.join(RAIZ, rel);
  if (!fs.existsSync(abs)) return;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.isDirectory()) andar(rel + e.name + '/');
    else if (e.name === 'index.html') {
      const h = leer(rel + e.name);
      if (/noindex|http-equiv="refresh"/i.test(h)) continue;
      const t = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(h), d = /name="description" content="([^"]*)"/.exec(h);
      guiasAmz.push({ url: '/' + rel, titulo: t ? t[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : rel, desc: d ? d[1] : '' });
    }
  }
}).call(null, GUIAS_AMAZON[0]);
for (const g of GUIAS_AMAZON.slice(1)) {
  const f = g + 'index.html';
  if (!fs.existsSync(path.join(RAIZ, f))) continue;
  const h = leer(f), t = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(h), d = /name="description" content="([^"]*)"/.exec(h);
  guiasAmz.push({ url: '/' + g, titulo: t ? t[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : g, desc: d ? d[1] : '' });
}

/* Las páginas de historial que existen hoy, por sección, y la serie de cada producto. */
const secciones = fs.readdirSync(path.join(RAIZ, 'assets/data/precios')).filter((f) => f.endsWith('.json')).map((f) => {
  const j = json('assets/data/precios/' + f);
  j.items = j.items.filter((i) => fs.existsSync(path.join(RAIZ, 'precios', j.sec, i.s, 'index.html')));
  return j;
}).filter((j) => j.items.length).sort((a, b) => b.items.length - a.items.length);
const nHist = suma(secciones, (s) => s.items.length);

/** Lo que dice la página de un producto: se lee de ella para que nunca digan cosas distintas. */
function fichaHist(sec, it) {
  const h = leer(`precios/${sec.sec}/${it.s}/index.html`);
  const cifra = (rot) => { const m = new RegExp(`<span>${rot}[^<]*</span><strong>\\$([\\d,]+)</strong>`).exec(h); return m ? Number(m[1].replace(/,/g, '')) : null; };
  const dias = /<span>Mínimo de (\d+) días<\/span>/.exec(h);
  const svg = /<svg class="pp-svg"[\s\S]*?<\/svg>/.exec(h);
  const hoy = cifra('Hoy'), min = cifra('Mínimo'), max = cifra('Máximo');
  if (!hoy || !min || !max || !dias) return null;
  const pts = svg ? [...svg[0].matchAll(/<polyline points="([^"]+)"/g)].map((m) => m[1]) : [];
  return { url: `/precios/${sec.sec}/${it.s}/`, nombre: it.n, img: it.i, hoy, min, max, dias: Number(dias[1]), low: /pp-veredicto is-low/.test(h), pts, seccion: sec.titulo };
}
for (const s of secciones) {
  s.fichas = s.items.map((i) => fichaHist(s, i)).filter(Boolean)
    .sort((a, b) => (b.low - a.low) || (b.max - b.hoy) / b.max - (a.max - a.hoy) / a.max);
}
const enMinimo = suma(secciones, (s) => s.fichas.filter((f) => f.low).length);
/* El ejemplo del inicio: el que más cayó en % entre los que tienen buena curva (sin saltos de
   más del 60 %, que casi siempre son un cambio de publicación y no una rebaja). */
const ejemplo = secciones.flatMap((s) => s.fichas)
  .filter((f) => f.low && f.dias >= 20 && f.pts.length === 1 && f.img && (f.max - f.hoy) / f.max < 0.6)
  .sort((a, b) => (b.max - b.hoy) / b.max - (a.max - a.hoy) / a.max)[0]
  || secciones.flatMap((s) => s.fichas).filter((f) => f.pts.length).sort((a, b) => b.dias - a.dias)[0];

/* ── Piezas ────────────────────────────────────────────── */
const GA = (() => { // el mismo bloque de medición de las demás páginas, letra por letra
  const m = /<script>\(function\(\)\{try\{var s=null;[\s\S]*?<\/script>\s*<script async src="https:\/\/www\.googletagmanager[\s\S]*?<\/script>\s*<script>window\.dataLayer[\s\S]*?<\/script>/.exec(leer('contacto/index.html'));
  if (!m) { console.error('No encuentro el bloque de GA4 en contacto/index.html'); process.exit(1); }
  return m[0];
})();
const svg = (d, w = 26) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  hist: '<path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  comp: '<rect x="3" y="4" width="7" height="16" rx="1.5"/><rect x="14" y="4" width="7" height="16" rx="1.5"/>',
  filt: '<path d="M4 6h16M7 12h10M10 18h4"/>',
};
const LOGO = {
  ml: '<img src="/logomercado-ic.png" alt="" width="44" height="30" loading="lazy">',
  temu: '<img src="/assets/img/tiendas/temu.png" alt="" width="40" height="40" loading="lazy">',
  honor: '<img src="/assets/img/tiendas/honor.svg" alt="" width="84" height="16" loading="lazy">',
  xiaomi: '<img src="/assets/img/tiendas/xiaomi.jpg" alt="" width="71" height="40" loading="lazy">',
  amazon: '<img src="/logoamazon.png" alt="" width="76" height="24" loading="lazy">',
  esim: svg('<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19"/><path d="M12 2.5c3 3 3 16 0 19M12 2.5c-3 3-3 16 0 19"/>', 34),
};
const T = [
  { id: 'ml', nombre: 'Mercado Libre', url: '/tiendas/mercado-libre/', corto: `${num(nML)} productos`, desc: `${num(nML)} productos en ${cats.filter((c) => c.ml.length).length} categorías, con historial de precios y avisos cuando bajan.` },
  { id: 'temu', nombre: 'Temu', url: '/tiendas/temu/', corto: `${num(nTemu)} productos`, desc: `${num(nTemu)} productos en ${conTemu.length} categorías, en la misma lista que los de Mercado Libre.` },
  { id: 'honor', nombre: 'HONOR', url: '/tiendas/honor/', corto: 'Tienda oficial', desc: `La tienda oficial de HONOR en México: ${num(nHonor)} ${nHonor === 1 ? 'equipo disponible' : 'equipos disponibles'} hoy.` },
  { id: 'xiaomi', nombre: 'Xiaomi', url: '/tiendas/xiaomi/', corto: 'Tienda oficial', desc: `La tienda oficial de Xiaomi en México: celulares, tablets, relojes, audífonos y más, en ${num(conXiaomi.length)} categorías.` },
  { id: 'esim', nombre: 'eSIM de viaje', url: '/esim/', corto: `${num(nDestinos)} destinos`, desc: `Planes de datos de ${nomEsim} para ${num(nDestinos)} destinos.` },
  { id: 'amazon', nombre: 'Amazon', url: '/tiendas/amazon/', corto: 'Guías de compra', desc: 'Guías de compra para elegir modelo, con enlace a la ficha de cada producto.' },
];
const tarjetaTienda = (t) => `<a class="ti-card" href="${t.url}" data-ti="${t.id}"><span class="ti-logo">${LOGO[t.id]}</span><h3>${t.nombre}</h3><p>${t.desc}</p><span class="ti-go">${t.id === 'esim' ? 'Comparar eSIM' : t.id === 'amazon' ? 'Ver las guías' : 'Ver ' + t.nombre} <span aria-hidden="true">→</span></span></a>`;
const faqHtml = (faq) => `<section class="ti-sec" aria-labelledby="ti-faq"><h2 id="ti-faq">Preguntas frecuentes</h2><div class="ti-faq">${faq.map(([q, a]) => `<details><summary><h3>${q}</h3></summary><p>${a}</p></details>`).join('')}</div></section>`;
const sinTags = (s) => s.replace(/<[^>]+>/g, '');
const HERR = `<section class="ti-sec" aria-labelledby="ti-herr"><h2 id="ti-herr">Qué puedes hacer antes de comprar</h2><div class="ti-tools">
<a href="/precios/">${svg(IC.hist)}<h3>Ver el historial de precios</h3><p>Compara el precio de hoy con el más bajo y el más alto que hemos registrado.</p></a>
<a href="/alertas/">${svg(IC.mail)}<h3>Recibir un aviso si baja</h3><p>Sigue un producto de Mercado Libre y te escribimos solo cuando cuesta menos.</p></a>
<a href="/#categorias">${svg(IC.comp)}<h3>Comparar lado a lado</h3><p>Elige 2 o 3 productos de una categoría y revisa sus características en una tabla.</p></a>
<a href="/ofertas/">${svg(IC.filt)}<h3>Ver solo lo que bajó</h3><p>Las bajadas de precio de los últimos 30 días, separadas por categoría.</p></a>
</div></section>`;
const otras = (id) => `<section class="ti-sec" aria-labelledby="ti-otras"><h2 id="ti-otras">Otras tiendas que comparamos</h2><div class="ti-grid">${T.filter((t) => t.id !== id).map(tarjetaTienda).join('')}</div></section>`;

function pagina({ url, titulo, desc, h1, lead, logo, migas, cuerpo, faq, fecha, lista, noTiendas }) {
  if (titulo.length > 70 || desc.length > 160) { console.error(`${url}: título de ${titulo.length} o descripción de ${desc.length} caracteres.`); process.exit(1); }
  const ruta = [['Inicio', '/'], ...migas];
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', '@id': BASE + url + '#webpage', url: BASE + url, name: titulo, description: desc, inLanguage: 'es-MX', isPartOf: { '@id': BASE + '/#website' }, publisher: { '@id': BASE + '/#organization' }, dateModified: fecha || HOY },
    { '@type': 'BreadcrumbList', itemListElement: ruta.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: BASE + u })) },
    ...(lista ? [{ '@type': 'ItemList', name: h1, numberOfItems: lista.length, itemListElement: lista.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, url: BASE + u })) }] : []),
    { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: sinTags(a) } })) },
  ] };
  return `<!DOCTYPE html>
<html lang="es-MX">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<!-- Página generada por scripts/generar-tiendas.mjs: no se edita a mano. -->
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${BASE + url}">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${BASE + url}">
<meta property="og:image" content="${BASE}/fotos/og/celulares-og.jpg">
<meta property="og:locale" content="es_MX">
<meta property="og:site_name" content="comparalo.mx">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="/logopng.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Asap:wght@300..900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/cmx-site.css">
<link rel="stylesheet" href="/assets/css/cmx-tiendas.css?v=20261228b">
${GA}
<script type="application/ld+json">
${JSON.stringify(ld).replace(/</g, '\\u003c')}
</script>
<link rel="manifest" href="/manifest.webmanifest" data-app>
<link rel="apple-touch-icon" href="/assets/img/app/apple-touch-icon.png">
<meta name="theme-color" content="#006847">
</head>
<body class="ti-body">
<!-- cmx-header:start -->
<!-- cmx-header:end -->
<main class="ti">
<header class="ti-hero"><div class="ti-in">
<nav class="ti-bc" aria-label="Ruta de navegación"><ol>${ruta.map(([n, u], i) => (i === ruta.length - 1 ? `<li aria-current="page">${n}</li>` : `<li><a href="${u}">${n}</a></li>`)).join('')}</ol></nav>
${logo ? `<span class="ti-hero-logo">${logo}</span>` : ''}
<h1>${h1}</h1>
<p>${lead}</p>
</div></header>
<div class="ti-in">
${cuerpo}
${HERR}
${faqHtml(faq)}
${noTiendas ? '' : otras(noTiendas === undefined ? null : noTiendas)}
<p class="ti-nota">comparalo.mx es un sitio independiente: no es una tienda ni representa a las que aparecen aquí. Los enlaces a tiendas dentro de los listados son de afiliado. <a href="/aviso-afiliados/">Cómo ganamos dinero</a>.</p>
</div>
</main>
<!-- cmx-footer:start -->
<!-- cmx-footer:end -->
<script>
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('main.ti a[href]');if(!a||typeof gtag!=='function')return;
gtag('event','tiendas_clic',{page_section:location.pathname,destino:a.getAttribute('href')});});
</script>
<script src="/assets/js/share.js" defer></script>
<script src="/assets/js/cmx-app.js" defer></script>
<script src="/js/onboarding.js" defer></script>
<script src="/js/site-nav.js" defer></script>
</body>
</html>
`;
}

let cambios = 0;
function escribir(rel, html) {
  const f = path.join(RAIZ, rel);
  let final = html;
  if (fs.existsSync(f)) {
    // sync-site.js escribe el encabezado y el pie después: se conservan los que ya tenga.
    const viejo = fs.readFileSync(f, 'utf8');
    for (const b of ['cmx-header', 'cmx-footer']) {
      const re = new RegExp(`<!-- ${b}:start -->[\\s\\S]*?<!-- ${b}:end -->`), m = re.exec(viejo);
      if (m) final = final.replace(re, () => m[0]);
    }
    if (viejo.replace(/\r\n/g, '\n') === final.replace(/\r\n/g, '\n')) return;
  }
  cambios++;
  console.log('  ' + (DRY ? 'cambiaría ' : 'escrita ') + rel);
  if (!DRY) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, final); }
}
const tabla = (cab, filas, cap) => `<div class="ti-tb"><table><caption>${cap}</caption><thead><tr>${cab.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr><th scope="row">${f[0]}</th>${f.slice(1).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const enlaceCat = (c) => `<a href="${c.url}">${mayus(c.plural)}</a>`;
const si = '<b class="ti-si">Sí</b>', no = '<span class="ti-no">No</span>';
const MIGA = ['Tiendas', '/tiendas/'];

/* ── /tiendas/ ─────────────────────────────────────────── */
const comparables = conTemu.filter((c) => c.ml.length >= 5 && c.temu.length >= 5);
const temuVsMl = (nivel) => `<section class="ti-sec" aria-labelledby="ti-vs"><${nivel} id="ti-vs">Temu o Mercado Libre: qué cuesta cada categoría</${nivel}>
<p>El precio típico es la mediana: la mitad de los productos cuesta menos y la otra mitad, más. <strong>No son los mismos productos</strong>: en Temu casi todo es de marcas poco conocidas y en Mercado Libre hay más marcas reconocidas, así que revisa características y calificación antes de decidir solo por el precio.</p>
${tabla(['Categoría', 'Precio típico en Temu', 'Precio típico en Mercado Libre', 'Productos (Temu / ML)'], comparables.map((c) => [enlaceCat(c), pesos(mediana(c.temu.map((p) => p.of.precio))), pesos(mediana(c.ml)), `${num(c.temu.length)} / ${num(c.ml.length)}`]), `Productos que seguimos. Temu al ${diaMes(fechaTemu)}; Mercado Libre al ${diaMes(HOY)}.`)}</section>`;

escribir('tiendas/index.html', pagina({
  url: '/tiendas/', titulo: 'Compara tiendas en México: Mercado Libre, Temu, HONOR y Xiaomi',
  desc: `Compara precios de Mercado Libre, Temu, HONOR y Xiaomi en México, planes eSIM de viaje y guías de Amazon. Mira qué ofrece cada tienda.`,
  h1: 'Tiendas que comparamos en México', lead: `Reunimos productos de Mercado Libre, Temu y las tiendas oficiales de HONOR y Xiaomi, planes de cuatro tiendas de eSIM y guías de compra de Amazon. Elige una tienda o compáralas entre sí.`,
  migas: [MIGA], lista: T.map((t) => [t.nombre, t.url]), noTiendas: true,
  cuerpo: `<section class="ti-sec" aria-labelledby="ti-lista"><h2 id="ti-lista">Elige una tienda</h2><div class="ti-grid">${T.map(tarjetaTienda).join('')}</div></section>
<section class="ti-sec" aria-labelledby="ti-que"><h2 id="ti-que">Qué puedes consultar de cada tienda</h2>
${tabla(['Tienda', 'Comparar productos', 'Historial de precios', 'Aviso si baja'], [
    ['Mercado Libre', si, si, si], ['Temu', si, si, no], ['HONOR', si, si, no], ['Xiaomi', si, si, no], ['Tiendas de eSIM', 'Sí, por país, GB y días', no, no], ['Amazon', 'En guías de compra', no, no],
  ], 'Las funciones cambian porque cada tienda tiene reglas distintas para mostrar sus precios.')}</section>
${temuVsMl('h2')}
<section class="ti-sec" aria-labelledby="ti-esim"><h2 id="ti-esim">Tiendas de eSIM para viajar</h2><p>Comparamos ${num(nPlanes)} planes de datos para ${num(nDestinos)} destinos. Puedes filtrar por país, GB y días, y ver el precio original con su conversión a pesos.</p>
<ul class="ti-esim">${ESIM.map((t) => `<li><img src="${t.logo}" alt="" width="44" height="44" loading="lazy"><b>${t.nombre}</b><span>${num(t.planes)} planes</span></li>`).join('')}</ul><p><a class="ti-btn" href="/esim/">Comparar planes eSIM</a></p></section>`,
  faq: [
    ['¿Qué tiendas compara comparalo.mx?', `Mercado Libre, Temu y las tiendas oficiales de HONOR y Xiaomi en México, además de ${nomEsim} para eSIM de viaje. De Amazon publicamos guías de compra.`],
    ['¿Es más barato Temu o Mercado Libre?', comparables.length ? `Depende de la categoría. Por ejemplo, en ${comparables[0].plural} el precio típico es de ${pesos(mediana(comparables[0].temu.map((p) => p.of.precio)))} en Temu y de ${pesos(mediana(comparables[0].ml))} en Mercado Libre, pero no son los mismos productos ni las mismas marcas.` : 'Depende de la categoría: no son los mismos productos ni las mismas marcas.'],
    ['¿Pago más si compro desde comparalo.mx?', 'No. La compra se hace en la tienda y su precio es el mismo. La tienda puede pagarnos una comisión.'],
    ['¿Los precios son en tiempo real?', 'No. Los revisamos con frecuencia, pero pueden cambiar entre una revisión y otra. Confirma siempre el precio final en la tienda.'],
  ],
}));

/* ── /tiendas/mercado-libre/ ───────────────────────────── */
const catsML = cats.filter((c) => c.ml.length).sort((a, b) => b.ml.length - a.ml.length);
escribir('tiendas/mercado-libre/index.html', pagina({
  url: '/tiendas/mercado-libre/', titulo: 'Comparador de precios de Mercado Libre México | comparalo.mx',
  desc: `Compara ${num(nML)} productos de Mercado Libre México por precio y características, revisa su historial y recibe un aviso cuando bajen de precio.`,
  h1: 'Comparador de precios de Mercado Libre', lead: `Seguimos ${num(nML)} productos en ${catsML.length} categorías. Filtra por características, compara modelos y revisa si el precio de hoy es bueno antes de comprar.`,
  logo: LOGO.ml, migas: [MIGA, ['Mercado Libre', '/tiendas/mercado-libre/']], lista: catsML.map((c) => [mayus(c.plural), c.url]), noTiendas: 'ml',
  cuerpo: `<section class="ti-sec" aria-labelledby="ti-cats"><h2 id="ti-cats">Categorías y precios en Mercado Libre</h2>
${tabla(['Categoría', 'Productos', 'Desde', 'Precio típico'], catsML.map((c) => [enlaceCat(c), num(c.ml.length), pesos(Math.min(...c.ml)), pesos(mediana(c.ml))]), `Precios al ${enLetra(HOY)}. El precio típico es la mediana de la categoría.`)}</section>
<section class="ti-sec" aria-labelledby="ti-real"><h2 id="ti-real">Cómo saber si una oferta de Mercado Libre es real</h2><p>Compara el precio de hoy con lo que ese mismo producto costó en las últimas semanas, no con el precio tachado. Tenemos <a href="/precios/">${num(nHist)} páginas de historial de precios</a>, y ${num(enMinimo)} de esos productos están hoy en el precio más bajo que les hemos registrado.</p></section>`,
  faq: [
    ['¿Cómo veo el historial de precios de un producto de Mercado Libre?', 'Busca el producto en comparalo.mx y toca «Historial de precios» en su tarjeta. Verás la curva de los últimos 30 días con el mínimo y el máximo.'],
    ['¿Me pueden avisar cuando baje de precio?', 'Sí. Toca «Recibir aviso si baja» en la tarjeta del producto, deja tu correo y confírmalo. Es gratis y solo te escribimos cuando hay una bajada.'],
    ['¿Están todos los productos de Mercado Libre?', `No. Seguimos una selección de ${num(nML)} productos en ${catsML.length} categorías, y retiramos los que dejan de venderse.`],
  ],
}));

/* ── /tiendas/temu/ ────────────────────────────────────── */
const topTemu = conTemu.flatMap((c) => c.temu.filter((p) => p.estrellas >= 4.5 && p.resenas >= 100).sort((a, b) => b.resenas - a.resenas).slice(0, 1).map((p) => ({ ...p, cat: c }))).sort((a, b) => b.resenas - a.resenas).slice(0, 8);
const sinMarca = suma(conTemu, (c) => c.temu.filter((p) => !p.marca).length);
escribir('tiendas/temu/index.html', pagina({
  url: '/tiendas/temu/', titulo: 'Temu México: compara precios con Mercado Libre | comparalo.mx',
  desc: `Compara ${num(nTemu)} productos de Temu México con los de Mercado Libre: precio, calificación, reseñas e historial en ${conTemu.length} categorías.`,
  h1: 'Temu en México: compara precios con Mercado Libre', lead: `Reunimos ${num(nTemu)} productos de Temu con calificación y reseñas, en la misma lista que los de Mercado Libre, para que veas las dos opciones juntas.`,
  logo: LOGO.temu, migas: [MIGA, ['Temu', '/tiendas/temu/']], lista: conTemu.map((c) => [`${mayus(c.plural)} en Temu`, c.url]), noTiendas: 'temu', fecha: fechaTemu,
  cuerpo: `${temuVsMl('h2')}
<section class="ti-sec" aria-labelledby="ti-top"><h2 id="ti-top">Productos de Temu con más reseñas</h2><p>El de más reseñas en cada categoría, entre los que tienen 4.5 estrellas o más.</p><div class="ti-prods">${topTemu.map((p) => `<a href="${p.cat.url}#prod=${encodeURIComponent(p.id)}"><img src="${esc(p.imagen)}" alt="${esc(cortar(p.nombre, 80))}" width="180" height="180" loading="lazy" referrerpolicy="no-referrer"><span class="ti-k">${mayus(p.cat.plural)}</span><h3>${esc(cortar(p.nombre, 62))}</h3><b>${pesos(p.of.precio)}</b><span>★ ${p.estrellas} · ${num(p.resenas)} reseñas</span></a>`).join('')}</div><p class="ti-pie">Precio, calificación y reseñas de Temu al ${enLetra(fechaTemu)}.</p></section>
<section class="ti-sec" aria-labelledby="ti-antes"><h2 id="ti-antes">Qué revisar antes de comprar en Temu</h2><ul class="ti-ul"><li><strong>La marca.</strong> ${num(sinMarca)} de los ${num(nTemu)} productos que seguimos no mencionan una marca conocida en su título.</li><li><strong>Medidas y potencia.</strong> Si el anuncio no da un dato, en nuestra comparativa verás «Sin dato»: no lo suponemos.</li><li><strong>Calificación y número de reseñas.</strong> Un 4.8 con miles de reseñas dice más que un 5 con diez.</li><li><strong>Envío, garantía y devolución.</strong> Confírmalos en Temu antes de pagar.</li></ul></section>`,
  faq: [
    ['¿Temu es más barato que Mercado Libre?', `${comparables.filter((c) => mediana(c.temu.map((p) => p.of.precio)) < mediana(c.ml)).length} de las ${comparables.length} categorías que comparamos tienen un precio típico menor en Temu. No son los mismos productos, así que compara también marca, características y calificación.`],
    ['¿Qué productos de Temu puedo comparar?', `Hoy hay productos de Temu en ${conTemu.map((c) => c.plural).join(', ').replace(/, ([^,]*)$/, ' y $1')}.`],
    ['¿Hay historial de precios de Temu?', `Sí, desde el 25 de diciembre de 2026. Toca «Historial de precios» en la tarjeta del producto. Los avisos de bajada solo funcionan con productos de Mercado Libre.`],
    ['¿comparalo.mx es parte de Temu?', 'No. Somos un sitio independiente que participa en su programa de afiliados. La compra, el envío y la devolución son con Temu.'],
  ],
}));

/* ── /tiendas/honor/ ───────────────────────────────────── */
const prodsHonor = conHonor.flatMap((c) => c.honor.map((p) => ({ ...p, cat: c }))).sort((a, b) => b.precio - a.precio);
escribir('tiendas/honor/index.html', pagina({
  url: '/tiendas/honor/', titulo: 'HONOR México: precios de la tienda oficial | comparalo.mx',
  desc: 'Compara celulares, tablets, relojes y audífonos HONOR en México: precio de la tienda oficial y opciones de otras marcas en Mercado Libre.',
  h1: 'HONOR en México: precios de la tienda oficial', lead: 'Revisamos el precio y la disponibilidad en la tienda oficial de HONOR y los ponemos junto a los de Mercado Libre, para que compares el equipo con otras marcas.',
  logo: LOGO.honor, migas: [MIGA, ['HONOR', '/tiendas/honor/']], noTiendas: 'honor',
  lista: prodsHonor.length ? prodsHonor.map((p) => [p.nombre, p.cat.url]) : null,
  cuerpo: `<section class="ti-sec" aria-labelledby="ti-disp"><h2 id="ti-disp">Equipos HONOR disponibles</h2>${prodsHonor.length ? `<p>Solo aparecen los que comprobamos con existencias en la tienda oficial.</p><div class="ti-prods">${prodsHonor.map((p) => `<a href="${p.cat.url}#prod=${encodeURIComponent(p.id)}">${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.nombre)}" width="180" height="180" loading="lazy" referrerpolicy="no-referrer">` : ''}<span class="ti-k">${mayus(p.cat.plural)}</span><h3>${esc(cortar(p.nombre, 62))}</h3><b>${pesos(p.precio)}</b><span>En la tienda HONOR${p.ml ? ` · ${pesos(p.ml)} en Mercado Libre` : ''}</span></a>`).join('')}</div>` : '<p>Hoy no encontramos equipos con existencias en la tienda oficial.</p>'}</section>
<section class="ti-sec" aria-labelledby="ti-hcats"><h2 id="ti-hcats">Compara HONOR con otras marcas</h2><ul class="ti-ul"><li><a href="/celulares/android/#q=HONOR">Celulares HONOR</a> frente a Samsung, Motorola y Xiaomi</li><li><a href="/tecnologia/tablets/#q=HONOR">Tablets HONOR</a> frente a iPad, Galaxy Tab y Lenovo</li><li><a href="/tecnologia/smartwatches/#q=HONOR">Relojes HONOR</a> frente a Apple, Huawei y Xiaomi</li><li><a href="/tecnologia/audifonos/#q=HONOR">Audífonos HONOR</a> frente a Sony, JBL y Anker</li></ul></section>`,
  faq: [
    ['¿Los precios son de la tienda oficial de HONOR?', 'Sí. Los que dicen «HONOR» llevan a la tienda oficial de HONOR en México. Los demás son publicaciones de Mercado Libre.'],
    ['¿Conviene comprar HONOR en su tienda o en Mercado Libre?', 'Cuando el mismo equipo está en las dos, su tarjeta enseña ambos precios. Compara también la garantía, el envío y las promociones de cada una.'],
    ['¿Por qué no aparece un modelo?', 'Puede estar agotado en la tienda oficial. Vuelve a aparecer cuando comprobamos que tiene existencias.'],
  ],
}));

/* ── /tiendas/xiaomi/ ──────────────────────────────────── */
/* Una tarjeta por modelo: en celulares y tablets las capacidades son variantes y se queda la más barata. */
const TOPE_XI = 8;
const porModelo = (a) => [...a.reduce((m, p) => { const v = m.get(p.id); if (!v || p.precio < v.precio) m.set(p.id, { ...p, n: (v ? v.n : 0) + 1 }); else v.n++; return m; }, new Map()).values()].sort((x, y) => x.precio - y.precio);
const xi = conXiaomi.map((c) => ({ ...c, modelos: porModelo(c.xiaomi) }));
const enDos = conXiaomi.flatMap((c) => c.xiaomi.filter((p) => p.ml));
const xiGana = enDos.filter((p) => p.precio < p.ml).length;
const cartaXi = (c, p) => `<a href="${c.url}#prod=${encodeURIComponent(p.id)}">${p.img ? `<img src="${esc(p.img)}" alt="${esc(p.nombre)}" width="180" height="180" loading="lazy" referrerpolicy="no-referrer">` : ''}<h3>${esc(cortar(p.nombre, 62))}</h3><b>${p.n > 1 ? 'Desde ' : ''}${pesos(p.precio)}</b><span>En la tienda Xiaomi${p.ml ? ` · ${pesos(p.ml)} en Mercado Libre` : ''}</span></a>`;
escribir('tiendas/xiaomi/index.html', pagina({
  url: '/tiendas/xiaomi/', titulo: 'Xiaomi México: precios de la tienda oficial | comparalo.mx',
  desc: 'Compara celulares, tablets, relojes, audífonos y más de Xiaomi en México: precio de la tienda oficial junto al de Mercado Libre.',
  h1: 'Xiaomi en México: precios de la tienda oficial', lead: 'Revisamos el precio y las existencias en la tienda oficial de Xiaomi y los ponemos junto a los de Mercado Libre, para que veas dónde te conviene comprar.',
  logo: LOGO.xiaomi, migas: [MIGA, ['Xiaomi', '/tiendas/xiaomi/']], noTiendas: 'xiaomi',
  lista: xi.length ? xi.map((c) => [`${mayus(c.plural)} de Xiaomi`, c.url]) : null,
  cuerpo: `<section class="ti-sec" aria-labelledby="ti-xcats"><h2 id="ti-xcats">Qué hay disponible en la tienda de Xiaomi</h2>${xi.length ? `<p>Solo contamos lo que comprobamos con existencias en la tienda oficial.</p>
${tabla(['Categoría', 'Modelos', 'Desde'], xi.map((c) => [`<a href="#xi-${c.clave}">${mayus(c.plural)}</a>`, num(c.modelos.length), pesos(c.modelos[0].precio)]), `Precios al ${enLetra(fechaXiaomi)}.`)}` : '<p>Hoy no encontramos productos con existencias en la tienda oficial.</p>'}</section>
${enDos.length ? `<section class="ti-sec" aria-labelledby="ti-xvs"><h2 id="ti-xvs">¿Conviene la tienda de Xiaomi o Mercado Libre?</h2><p>Hoy ${enDos.length === 1 ? 'hay 1 versión' : `hay ${num(enDos.length)} versiones`} que podemos comparar en las dos tiendas: ${xiGana === 0 ? 'ninguna cuesta' : xiGana === 1 ? '<strong>1</strong> cuesta' : `<strong>${num(xiGana)}</strong> cuestan`} menos en Xiaomi. En cada tarjeta ponemos primero la tienda más barata. Antes de pagar, compara también garantía, envío y promociones.</p></section>` : ''}
${xi.map((c) => `<section class="ti-sec" id="xi-${c.clave}" aria-labelledby="h-xi-${c.clave}"><h2 id="h-xi-${c.clave}">${mayus(c.plural)} de Xiaomi</h2><div class="ti-prods">${c.modelos.slice(0, TOPE_XI).map((p) => cartaXi(c, p)).join('')}</div><p><a href="${c.url}#q=Xiaomi">Comparar ${c.plural} de Xiaomi${c.modelos.length > TOPE_XI ? ` (${num(c.modelos.length - TOPE_XI)} modelos más en su tienda)` : ''}</a></p></section>`).join('\n')}`,
  faq: [
    ['¿Los precios son de la tienda oficial de Xiaomi?', 'Sí. Los que dicen «Xiaomi» llevan a la tienda oficial de Xiaomi en México. Los demás son publicaciones de Mercado Libre.'],
    ['¿Cada cuánto revisan los precios de Xiaomi?', 'Una vez al día, junto con las existencias. Confirma el precio final en la tienda antes de pagar.'],
    ['¿Hay historial de precios de Xiaomi?', 'Sí, desde el 29 de diciembre de 2026. Se guarda aparte del de Mercado Libre. Los avisos de bajada solo funcionan con productos de Mercado Libre.'],
    ['¿Por qué no aparece un modelo?', 'Puede estar agotado en la tienda oficial. Vuelve a aparecer cuando comprobamos que tiene existencias.'],
    ['¿comparalo.mx es parte de Xiaomi?', 'No. Somos un sitio independiente que participa en su programa de afiliados. La compra, el envío y la garantía son con la tienda.'],
  ],
}));

/* ── /tiendas/amazon/ ──────────────────────────────────── */
/* Foto de cada guía: la misma que ya lleva en /guias-compra/; si no tiene, una genérica de su categoría.
   Nunca una foto de Amazon: su programa solo permite las que entrega su API, y no tenemos acceso. */
const fotoHub = Object.fromEntries([...leer('guias-compra/index.html').matchAll(/class="gc-card" href="([^"]+)"><img src="([^"]+)"/g)].map((m) => [m[1], m[2]]));
const FOTO_CAT = [[/macbook/, 'https://http2.mlstatic.com/D_NQ_NP_2X_966662-MLA108047405525_032026-F.webp'], [/celular|samsung|iphone/, 'https://http2.mlstatic.com/D_NQ_NP_724003-MLA99989849311_112025-F.jpg'], [/freidora/, 'https://http2.mlstatic.com/D_NQ_NP_2X_705276-MLA99484793716_112025-F.webp'], [/laptop/, 'https://http2.mlstatic.com/D_NQ_NP_2X_982361-MLA105898975225_012026-F.webp'],
  [/smartwatch/, 'https://http2.mlstatic.com/D_NQ_NP_623224-MLA99565300348_122025-F.jpg']];
const fotoGuia = (u) => {
  const propia = fotoHub[u];
  const src = propia && !/amazon/i.test(propia) ? propia : (FOTO_CAT.find(([re]) => re.test(u)) || [])[1];
  return src ? `<img class="ti-foto" src="${src}" alt="" width="260" height="160" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '';
};
const gAmz = guiasAmz.filter((g) => g.url !== '/guias-compra/').sort((a, b) => b.url.split('/').length - a.url.split('/').length || a.url.localeCompare(b.url));
escribir('tiendas/amazon/index.html', pagina({
  url: '/tiendas/amazon/', titulo: 'Guías de compra de Amazon México | comparalo.mx',
  desc: 'Guías para elegir qué comprar en Amazon México: celulares, laptops, freidoras y smartwatches, con diferencias entre modelos y para quién es cada uno.',
  h1: 'Guías de compra de Amazon México', lead: 'Te ayudamos a elegir modelo: qué cambia entre uno y otro, para quién conviene y en qué fijarte. El precio y la disponibilidad se consultan en Amazon.',
  logo: LOGO.amazon, migas: [MIGA, ['Amazon', '/tiendas/amazon/']], lista: gAmz.map((g) => [g.titulo, g.url]), noTiendas: 'amazon',
  cuerpo: `<section class="ti-sec" aria-labelledby="ti-guias"><h2 id="ti-guias">Elige una guía</h2><div class="ti-grid ti-grid--g">${gAmz.map((g) => `<a class="ti-card" href="${g.url}">${fotoGuia(g.url)}<h3>${g.titulo}</h3><p>${g.desc}</p><span class="ti-go">Leer la guía <span aria-hidden="true">→</span></span></a>`).join('')}</div></section>`,
  faq: [
    ['¿Comparan los precios de Amazon?', 'No. En las guías explicamos las diferencias entre modelos; el precio vigente se consulta en Amazon.'],
    ['¿Puedo recibir avisos de precio de Amazon?', 'No. Los avisos y el historial de comparalo.mx no incluyen productos de Amazon.'],
    ['¿Ganan dinero con estas guías?', 'Como afiliados de Amazon, podemos ganar comisiones por compras elegibles realizadas desde nuestros enlaces. Tú pagas lo mismo.'],
  ],
}));

/* ── /precios/ ─────────────────────────────────────────── */
const TOPE = 6;
const enFrase = (t) => (/^(Android|iPhone|Omega|Pok)/.test(t) ? t : t[0].toLowerCase() + t.slice(1));
const curva = (f) => (f.pts.length ? `<svg class="ti-curva" viewBox="0 0 620 170" preserveAspectRatio="none" aria-hidden="true" focusable="false">${f.pts.map((p) => `<polyline points="${p}"/>`).join('')}</svg>` : '');
escribir('precios/index.html', pagina({
  url: '/precios/', titulo: 'Historial de precios de Mercado Libre México | comparalo.mx',
  desc: `Consulta el historial de precios de ${num(nHist)} productos de Mercado Libre México: precio de hoy, mínimo, máximo y si conviene comprar ahora o esperar.`,
  h1: 'Historial de precios de Mercado Libre', lead: `Consulta cuánto ha costado cada producto y si hoy está caro o barato. Tenemos ${num(nHist)} historiales y ${num(enMinimo)} productos están hoy en su precio más bajo registrado.`,
  migas: [['Historial de precios', '/precios/']], lista: secciones.map((s) => [`Historial de precios de ${enFrase(s.titulo)}`, `/precios/#${s.sec}`]), noTiendas: 'ml',
  cuerpo: `<nav class="ti-idx" aria-label="Categorías con historial">${secciones.map((s) => `<a href="#${s.sec}">${esc(s.titulo)} <b>${num(s.items.length)}</b></a>`).join('')}</nav>
<section class="ti-sec" aria-labelledby="ti-leer"><h2 id="ti-leer">Cómo leer el historial</h2><ul class="ti-ul"><li><strong>Cerca del mínimo:</strong> es buen momento para comprar.</li><li><strong>Cerca del máximo:</strong> si no te urge, activa el aviso y espera.</li><li><strong>Días sin línea:</strong> el producto estaba pausado o sin existencias; no rellenamos esos huecos.</li></ul></section>
${secciones.map((s) => `<section class="ti-sec" id="${s.sec}" aria-labelledby="h-${s.sec}"><h2 id="h-${s.sec}">Historial de precios de ${esc(enFrase(s.titulo))}</h2><div class="ti-hist">${s.fichas.slice(0, TOPE).map((f) => `<a href="${f.url}"><h3>${esc(cortar(f.nombre, 70))}</h3>${curva(f)}<p><b>${pesos(f.hoy)}</b> hoy${f.low ? ' <em>En su mínimo</em>' : ''}</p><p class="ti-mm">Mínimo ${pesos(f.min)} · Máximo ${pesos(f.max)} · ${f.dias} días</p></a>`).join('')}</div>${s.fichas.length > TOPE ? `<details class="ti-mas"><summary>Ver los otros ${num(s.fichas.length - TOPE)} historiales de ${esc(s.titulo)}</summary><ul>${s.fichas.slice(TOPE).map((f) => `<li><a href="${f.url}">${esc(cortar(f.nombre, 90))}</a> <span>${pesos(f.hoy)}</span></li>`).join('')}</ul></details>` : ''}<p><a class="ti-link" href="${s.listado}">Comparar y filtrar ${esc(s.titulo)} →</a></p></section>`).join('\n')}`,
  faq: [
    ['¿Cómo veo el historial de precios de un producto de Mercado Libre?', 'Elige su categoría en esta página o usa el buscador. Cada producto tiene su curva, el precio más bajo, el más alto y una tabla día por día.'],
    ['¿Desde cuándo guardan los precios?', 'Las curvas de esta página empiezan el 25 de noviembre de 2026. Cada día que pasa el historial es más largo.'],
    ['¿Por qué no está el producto que busco?', 'Publicamos el historial cuando el producto tiene al menos 7 días registrados y su precio ha cambiado. En los listados puedes ver la curva de muchos más productos.'],
  ],
}));

/* ── Bloques del inicio ────────────────────────────────── */
const bloques = {
  'cmx-tiendas': T.map((t) => `<a href="${t.url}" data-tienda="${t.id}"><span class="hm-st-l">${LOGO[t.id].replace(' loading="lazy"', '')}</span><span class="hm-st-t"><b>${t.nombre}</b><small>${t.corto}</small></span></a>`).join('\n  '),
  'cmx-ejemplo': ejemplo ? `<a class="hm-ej" href="${ejemplo.url}" data-herr="ejemplo"><span class="hm-ej-hd"><img src="${esc(ejemplo.img)}" alt="" width="56" height="56" loading="lazy" referrerpolicy="no-referrer"><span><small>Ejemplo real · ${ejemplo.dias} días registrados</small><b>${esc(cortar(ejemplo.nombre, 64))}</b></span></span>${curva(ejemplo).replace('ti-curva', 'hm-ej-c')}<span class="hm-ej-n"><span><small>Hoy</small><b>${pesos(ejemplo.hoy)}</b></span><span><small>Mínimo</small><b>${pesos(ejemplo.min)}</b></span><span><small>Máximo</small><b>${pesos(ejemplo.max)}</b></span></span></a>` : '',
};
const f0 = path.join(RAIZ, 'index.html');
let home = fs.readFileSync(f0, 'utf8'); const antes = home;
const eol = home.includes('\r\n') ? '\r\n' : '\n';
for (const [b, cont] of Object.entries(bloques)) {
  const re = new RegExp(`(<!-- ${b}:start[^>]*-->)[\\s\\S]*?(<!-- ${b}:end -->)`);
  if (!re.test(home)) { console.warn(`  · el inicio no tiene el bloque ${b}`); continue; }
  home = home.replace(re, (_, a, z) => `${a}\n  ${cont}\n  ${z}`.replace(/\r?\n/g, eol));
}
if (home !== antes) { cambios++; console.log('  ' + (DRY ? 'cambiaría' : 'actualizado') + ' index.html'); if (!DRY) fs.writeFileSync(f0, home); }

console.log(`Tiendas: ML ${nML} · Temu ${nTemu} · HONOR ${nHonor} · Xiaomi ${nXiaomi} · eSIM ${nPlanes} planes · historiales ${nHist} (${enMinimo} en su mínimo) · ${cambios} archivo(s) con cambios.`);
