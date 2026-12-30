#!/usr/bin/env node
/**
 * generar-esim.mjs — escribe las páginas estáticas de Compáralo eSIM en español, inglés y alemán.
 *
 * Uso: node scripts/generar-esim.mjs [--dry-run]
 * Después (lo hace solo al terminar): sync-ga-local.js y sync-site.js, que ponen el interruptor
 * de GA4 y el encabezado/pie compartidos. Y luego generar-sitemap.js.
 *
 * Rutas (el sitio no tenía prefijos de idioma; el español se queda sin prefijo, como todo el sitio):
 *   /esim/                 /en/esim/                 /de/esim/                  comparador
 *   /esim/<pais-es>/       /en/esim/<country-en>/    /de/esim/<land-de>/        página de destino
 * Cada página declara canonical a sí misma y hreflang a sus dos hermanas + x-default (inglés:
 * es la versión para quien no habla ninguno de los tres).
 *
 * QUÉ DESTINOS TIENEN PÁGINA (no hay una página por país ni por combinación):
 *   · solo los de DESTINOS (los que importan a quien viaja desde México, más México),
 *   · solo si tienen datos suficientes (MIN_PLANES planes y MIN_PROPIOS solo-del-país),
 *   · y se INDEXAN solo si hay planes de al menos dos proveedores —una «comparación» con uno solo
 *     es contenido delgado—, salvo México, que lleva contenido editorial propio. Las demás se
 *     generan con noindex,follow (sirven a quien llega desde el comparador) y entran solas al
 *     índice el día que un segundo proveedor publique planes ahí.
 *
 * El contenido indexable sale en el HTML: tarjetas de planes (las mismas que pinta el navegador,
 * con CMXE.card de assets/js/cmx-esim.js), resumen con cifras reales, FAQ y JSON-LD que solo
 * declara lo visible (precio y moneda; sin disponibilidad, sin reseñas).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from 'fs';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import vm from 'vm';
import { TIENDAS, awinBanner, cuponDe, promoDe } from './tiendas.js';
import { UI, LANGS, HTML_LANG, OG_LOCALE, LOCALE, fmt } from './esim/i18n.mjs';
import { HUB, hubSecciones, hubFaq, destinoMeta, destinoDesc, destinoLead, destinoIntro, destinoExtra, destinoFaq, destinoRespuesta, hubRespuesta, nombre, SLUG_FIJO, NOMBRE_RETIRADO } from './esim/editorial.mjs';
import { HUB_URL } from './esim/_layout.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');
const BASE = 'https://comparalo.mx';
// Los 12 primeros son los de siempre (y los que enseña la tabla del hub); el resto entró el 24-dic-2026
// en una segunda tanda de los destinos de más demanda: no son todos los que cumplen el mínimo (206), a
// propósito. Cientos de páginas casi iguales de golpe, con Google sin haber indexado ni las primeras,
// diluyen más de lo que suman; se amplía por tandas, mirando qué indexa Search Console.
const DESTINOS = ['MX', 'US', 'CA', 'ES', 'FR', 'IT', 'GB', 'DE', 'JP', 'CO', 'PE', 'AR',
  'TH', 'TR', 'GR', 'PT', 'AE', 'KR', 'SG', 'ID', 'VN', 'CH', 'NL', 'AT', 'AU', 'IN', 'CR', 'DO', 'BR', 'CL', 'EC', 'PA', 'CN', 'HK', 'PH', 'MY', 'MA', 'EG', 'HR', 'IE', 'IS', 'CZ'];
const HUB_TABLA = 12;
const POPULARES = { es: ['US', 'ES', 'CA', 'JP', 'FR', 'IT', 'GB', 'CO'], en: ['MX', 'US', 'CA', 'JP', 'ES', 'FR', 'IT', 'GB'], de: ['MX', 'US', 'ES', 'IT', 'FR', 'JP', 'CA', 'GB'] };
const CC_DEFECTO = { es: 'US', en: 'MX', de: 'MX' };
const MONEDA_DEFECTO = { es: 'MXN', en: 'USD', de: 'EUR' };
const MIN_PLANES = 8, MIN_PROPIOS = 4, SSR_MAX = 24;
// Enlace de salto del hero a la tabla de precios (que va debajo del comparador, 24-dic-2026).
const IR_RESP = {
  destino: { es: '¿Cuánto cuesta? Ver resumen de precios ↓', en: 'How much does it cost? See the price summary ↓', de: 'Was kostet es? Preisübersicht ansehen ↓' },
  hub: { es: 'Ver precios de partida por destino ↓', en: 'See starting prices by destination ↓', de: 'Einstiegspreise nach Reiseziel ansehen ↓' },
};
const MANIFIESTO = join(ROOT, 'scripts/esim/paginas.json');

// ── datos ──────────────────────────────────────────────────────────────────────
const leer = (f) => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
const planes = leer('scripts/esim/planes.json');
const indice = leer('assets/data/esim/destinos.json');
const FX = leer('assets/data/esim/tipos-cambio.json');
/** Convierte entre dos monedas con la tasa del BCE guardada; null si falta alguna (nunca se inventa una). */
function convFX(n, de, a) {
  if (de === a) return null;
  const r = FX.tasas || {}, b = FX.base;
  if ((!r[de] && de !== b) || (!r[a] && a !== b)) return null;
  return (de === b ? n : n / r[de]) * (a === b ? 1 : r[a]);
}
const porPais = {};
for (const p of planes.planes) for (const c of p.paises) (porPais[c] || (porPais[c] = [])).push(p);
const tiendasPub = Object.fromEntries(Object.entries(indice.tiendas).map(([k, v]) => [k, { nombre: v.nombre, logo: TIENDAS[k]?.logo || null, logotipo: TIENDAS[k]?.logotipo || null, fechaCatalogo: v.fechaCatalogo }]));
const provsPublicados = Object.keys(indice.tiendas).filter((k) => indice.tiendas[k].planes > 0);
// Códigos de descuento PUBLICABLES (los que el anunciante tiene autorizados y activos en
// tiendas.js). Hoy está vacío: el de EVASIM espera su confirmación, así que no sale en ninguna
// página. Cuando se encienda, entra solo en las tarjetas y en el HTML estático.
const cuponesPub = Object.fromEntries(provsPublicados.map((k) => [k, cuponDe(k)]).filter(([, c]) => c));
// Tarjeta de promoción dentro del listado: solo las tiendas con `cupon.tarjeta` en tiendas.js
// (hoy Sim Local). Lleva el enlace rastreado de su creatividad de Awin; la pinta el navegador,
// como los banners, porque es publicidad y no contenido indexable.
const promosPub = Object.fromEntries(provsPublicados.map((k) => [k, promoDe(k)]).filter(([, v]) => v));
// Imagen de destino de las tarjetas: los montajes que entrega Alan (editorial, en
// assets/data/esim/imagenes.json) más la lista de banderas que de verdad existen en el repo,
// leída de la carpeta: así ninguna tarjeta pide un archivo que no está y no hay 404.
const imgsEditorial = existsSync(join(ROOT, 'assets/data/esim/imagenes.json')) ? leer('assets/data/esim/imagenes.json') : { destinos: {}, regiones: {} };
const DIR_BANDERAS = join(ROOT, 'assets/img/esim/banderas');
const hayBandera = Object.fromEntries((existsSync(DIR_BANDERAS) ? readdirSync(DIR_BANDERAS) : [])
  .filter((f) => /\.(png|svg)$/.test(f)).map((f) => [f.slice(0, -4).toUpperCase(), f.slice(-3)]));
const imgs = { banderas: '/assets/img/esim/banderas/', hayBandera, destinos: imgsEditorial.destinos || {}, regiones: imgsEditorial.regiones || {} };

// El mismo renderizador de tarjetas que usa el navegador.
const sandbox = { window: {}, Intl };
vm.runInNewContext(readFileSync(join(ROOT, 'assets/js/cmx-esim.js'), 'utf8'), sandbox);
const CMXE = sandbox.window.CMXE;

const slugify = (s) => s.normalize('NFD').replace(/ä/g, 'ae').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const slugDe = (cc) => SLUG_FIJO.de?.[cc] || new Intl.DisplayNames(['de'], { type: 'region' }).of(cc).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const slug = (lang, cc) => SLUG_FIJO[lang]?.[cc] ? SLUG_FIJO[lang][cc] : lang === 'de' ? slugDe(cc) : slugify(new Intl.DisplayNames([lang === 'es' ? 'es' : 'en'], { type: 'region' }).of(cc));
const urlDestino = (lang, cc) => `${HUB_URL[lang]}${slug(lang, cc)}/`;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonScript = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

// ── qué destinos tienen página ────────────────────────────────────────────────
const conPagina = DESTINOS.filter((cc) => {
  const l = porPais[cc] || [];
  return l.length >= MIN_PLANES && l.filter((p) => p.cob === 'pais').length >= MIN_PROPIOS;
});
const provsDe = (cc) => [...new Set((porPais[cc] || []).map((p) => p.t))];
const indexable = (cc) => provsDe(cc).length >= 2 || cc === 'MX';
const paginasPorLang = Object.fromEntries(LANGS.map((l) => [l, Object.fromEntries(conPagina.map((cc) => [cc, urlDestino(l, cc)]))]));

/** Resumen de un destino para el texto: todo sale de los planes. */
function resumen(lang, cc) {
  const l = porPais[cc] || [];
  const tot = l.filter((p) => p.seg === 'total' && p.precio > 0);
  const nombreT = (k) => tiendasPub[k]?.nombre || k;
  const barato = {}, porGB = {};
  for (const p of tot) {
    const k = nombreT(p.t);
    if (!barato[k] || p.precio < barato[k].precio) barato[k] = { precio: p.precio, mon: p.mon, gb: p.gb, dias: p.dias };
    const v = p.precio / p.gb;
    if (!porGB[k] || v < porGB[k].v) porGB[k] = { v, mon: p.mon, gb: p.gb, dias: p.dias, precio: p.precio };
  }
  const t = UI[lang];
  // Respuesta directa: el plan de datos totales más barato entre TODOS los proveedores (se compara en
  // euros, que es la base de las tasas) y el más barato de cada tamaño exacto. Si falta la tasa de
  // una moneda, ese plan no entra al ranking: comparar dólares con euros a ojo daría una cifra falsa.
  const monConv = MONEDA_DEFECTO[lang];
  const enEUR = (p) => (p.mon === FX.base ? p.precio : convFX(p.precio, p.mon, FX.base));
  const clasif = tot.map((p) => ({ p, e: enEUR(p) })).filter((x) => x.e != null);
  const masBarato = (xs) => xs.reduce((m, x) => (!m || x.e < m.e || (x.e === m.e && x.p.dias > m.p.dias) ? x : m), null);
  const fila = (x) => x && ({ precio: x.p.precio, mon: x.p.mon, gb: x.p.gb, dias: x.p.dias, prov: nombreT(x.p.t), conv: convFX(x.p.precio, x.p.mon, monConv) });
  const tiers = [1, 3, 5, 10, 20].map((g) => fila(masBarato(clasif.filter((x) => x.p.gb === g)))).filter(Boolean);
  const fechas = [...new Set(l.map((p) => p.t))].map((k) => indice.tiendas[k]?.fechaCatalogo).filter(Boolean).sort();
  return {
    // «Desde» = el más barato de al menos 1 GB: un plan de 100 MB por un día existe, pero no es la respuesta a «cuánto cuesta una eSIM».
    minimo: fila(masBarato(clasif.filter((x) => x.p.gb >= 1)) || masBarato(clasif)), tiers, monedaConv: monConv, fechaCatalogo: fechas[fechas.length - 1] || FX.obtenido,
    cc, n: l.length, propios: l.filter((p) => p.cob === 'pais').length,
    regionales: [...new Set(l.filter((p) => p.cob === 'region').map((p) => p.region).filter(Boolean))],
    provs: [...new Set(l.map((p) => nombreT(p.t)))],
    gbMin: tot.length ? Math.min(...tot.map((p) => p.gb)) : null, gbMax: tot.length ? Math.max(...tot.map((p) => p.gb)) : null,
    dMin: tot.length ? Math.min(...tot.map((p) => p.dias)) : null, dMax: tot.length ? Math.max(...tot.map((p) => p.dias)) : null,
    barato, porGB,
    ops: [...new Set(l.filter((p) => p.cob === 'pais' && p.ops).flatMap((p) => p.ops.split(',').map((s) => s.trim())))].sort(),
    money: (n, mon) => CMXE.money(lang, n, mon), gbTxt: (g) => CMXE.gbTxt(t, lang, g), diasTxt: (d) => CMXE.diasTxt(t, lang, d),
  };
}

// ── piezas de página ───────────────────────────────────────────────────────────
// Banderas simplificadas en SVG (los emoji de bandera no se pintan en Windows: salen como «MX»).
// Español = México (el sitio es mexicano), inglés = Estados Unidos, alemán = Alemania. El código
// de idioma se queda al lado: la bandera adorna, el texto es lo que se lee.
const BANDERA = {
  es: '<rect width="6" height="12" fill="#006847"/><rect x="6" width="6" height="12" fill="#fff"/><rect x="12" width="6" height="12" fill="#CE1126"/><circle cx="9" cy="6" r="1.6" fill="#8C5A2B"/>',
  en: '<rect width="18" height="12" fill="#fff"/><rect y="0" width="18" height="1.72" fill="#B22234"/><rect y="3.43" width="18" height="1.72" fill="#B22234"/><rect y="6.86" width="18" height="1.72" fill="#B22234"/><rect y="10.28" width="18" height="1.72" fill="#B22234"/><rect width="8" height="6.86" fill="#3C3B6E"/>',
  de: '<rect width="18" height="4" fill="#000"/><rect y="4" width="18" height="4" fill="#DD0000"/><rect y="8" width="18" height="4" fill="#FFCE00"/>',
};
const NOMBRE_IDIOMA = { es: 'Español', en: 'English', de: 'Deutsch' };
function langSwitch(lang, alt) {
  return `<nav class="es-lang" aria-label="${esc(UI[lang].idioma)}">${LANGS.map((l) => `<a href="${alt[l]}" hreflang="${HTML_LANG[l]}" lang="${HTML_LANG[l]}" data-setlang="${l}" title="${NOMBRE_IDIOMA[l]}"${l === lang ? ' aria-current="true"' : ''}><svg class="es-flag" viewBox="0 0 18 12" width="18" height="12" aria-hidden="true" focusable="false">${BANDERA[l]}</svg>${l.toUpperCase()}</a>`).join('')}</nav>`;
}
function bc(lang, items) {
  const lbl = { es: 'Ruta de navegación', en: 'Breadcrumb', de: 'Brotkrumennavigation' }[lang];
  return `<!-- cmx-bc:start -->
<div class="cmx-bc"><ol aria-label="${lbl}">${items.map(([n, u], i) => i < items.length - 1 ? `<li><a href="${u}">${esc(n)}</a></li>` : `<li aria-current="page">${esc(n)}</li>`).join('')}</ol></div>
<!-- cmx-bc:end -->`;
}
function selectDestinos(lang, actual) {
  const ccs = Object.keys(indice.destinos).sort((a, b) => nombre(lang, a, 't').localeCompare(nombre(lang, b, 't'), LOCALE[lang]));
  const dn = new Intl.DisplayNames([LOCALE[lang]], { type: 'region' });
  return `<option value="">${esc(UI[lang].elegirDestino)}</option>` + ccs.map((cc) => `<option value="${cc}"${cc === actual ? ' selected' : ''}>${esc(NOMBRE_RETIRADO[cc]?.[lang] || dn.of(cc))}</option>`).join('');
}
function fechaLarga(lang, iso) { return new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso)); }

function appHtml(lang, cc) {
  const t = UI[lang];
  const lista = (porPais[cc] || []).filter((p) => p.seg === 'total').sort((a, b) => a.precio - b.precio);
  const primero = lista.length ? lista : (porPais[cc] || []);
  const seg = primero[0]?.seg || 'total';
  const ctx = { t, lang, cc, tiendas: tiendasPub, cupones: cuponesPub, imgs, conv: null, sel: {} };
  const cards = cc ? primero.filter((p) => p.seg === seg).slice(0, SSR_MAX).map((p) => CMXE.card(p, ctx)).join('') : '';
  const upd = Object.entries(tiendasPub).map(([, v]) => fmt(t.actualizado, { tienda: v.nombre, fecha: fechaLarga(lang, v.fechaCatalogo) })).join(' · ');
  return `<div class="cl-layout es-layout" id="es-app">
  <aside class="cl-filters" id="es-filters" aria-label="${esc(t.filtros)}">
    <div class="cl-f-head"><h2 class="cl-f-title">${esc(t.filtros)}</h2><button type="button" class="cl-f-clear" data-clear>${esc(t.limpiar)}</button></div>
    <div id="es-fbody"></div>
    <button type="button" class="es-btn" id="es-fclose" style="margin:10px 0 14px">${esc(t.aplicar)}</button>
  </aside>
  <div class="cl-backdrop" id="es-fback"></div>
  <div class="cl-main">
    <div class="es-segs" id="es-segs" role="tablist"></div>
    <p class="es-segayuda" id="es-segayuda"></p>
    <div class="es-bar">
      <button type="button" class="es-fopen" id="es-fopen">${esc(t.filtros)} <em id="es-fn">0</em></button>
      <label class="cl-sort">${esc(t.ordenar)} <select id="es-orden"><option value="precio">${esc(t.o_precio)}</option><option value="gb">${esc(t.o_gb)}</option><option value="datos">${esc(t.o_datos)}</option><option value="dias">${esc(t.o_dias)}</option></select></label>
      <label class="cl-sort">${esc(t.moneda)} <select id="es-moneda" disabled><option value="orig">${esc(t.soloOriginal)}</option></select></label>
    </div>
    <p class="cl-count" id="es-count" aria-live="polite"></p>
    <p class="es-uno" id="es-uno"></p>
    <p class="es-fx" id="es-fx"></p>
    <div class="cl-grid es-grid" id="es-grid"${cc ? ` data-ssr="${cc}"` : ''}>${cards}</div>
    <p class="es-upd">${esc(upd)}</p>
  </div>
</div>`;
}

function faqHtml(lang, faq) {
  const h = { es: 'Preguntas frecuentes', en: 'Frequently asked questions', de: 'Häufige Fragen' }[lang];
  return `<section class="es-faq"><h2>${h}</h2>${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>`;
}
function destinosHtml(lang, actual) {
  const h = { es: 'Páginas por destino', en: 'Destination pages', de: 'Seiten nach Reiseziel' }[lang];
  const items = conPagina.filter((cc) => cc !== actual).map((cc) => {
    const n = (porPais[cc] || []).length;
    return `<li><a href="${paginasPorLang[lang][cc]}">${esc(nombre(lang, cc, 't'))}<small>${esc(n === 1 ? UI[lang].planes1 : fmt(UI[lang].planesN, { n }))}</small></a></li>`;
  });
  const hub = actual ? `<li><a href="${HUB_URL[lang]}">${esc(HUB[lang].bc)}<small>${esc(fmt(UI[lang].planesN, { n: Object.keys(indice.destinos).length }).replace(/\S+$/, { es: 'destinos', en: 'destinations', de: 'Reiseziele' }[lang]))}</small></a></li>` : '';
  return `<section class="es-dests"><h2>${h}</h2><ul>${hub}${items.join('')}</ul></section>`;
}

function jsonLd({ lang, url, name, desc, bcItems, faq, cc }) {
  const g = [
    { '@type': 'WebPage', '@id': url, url, name, description: desc, inLanguage: HTML_LANG[lang], dateModified: planes.generado.slice(0, 10), isPartOf: { '@id': BASE } },
    { '@type': 'BreadcrumbList', itemListElement: bcItems.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: BASE + u })) },
  ];
  if (faq?.length) g.push({ '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  if (cc) {
    // Solo lo visible: nombre del plan tal como lo da el proveedor, precio y moneda.
    // availability = OnlineOnly (Google la pide desde dic-2026): dice el CANAL, que una eSIM solo se vende en
    // línea, y no afirma existencias en tiempo real, que el feed no confirma. Nunca InStock.
    const top = (porPais[cc] || []).filter((p) => p.seg === 'total').sort((a, b) => a.precio - b.precio).slice(0, 10);
    // image: la bandera del destino, la misma que pinta la tarjeta (Google la exige en Fichas de comerciantes).
    // description: solo datos del feed que la tarjeta ya enseña (GB y días). Sin envío ni devoluciones:
    // eso es política de cada proveedor y no la sabemos, así que no se escribe.
    const ext = imgs.hayBandera[cc];
    const image = ext ? `${BASE}${imgs.banderas}${cc.toLowerCase()}.${ext}` : undefined;
    const descDe = (p) => {
      if (p.gb == null || p.dias == null) return undefined;
      const gb = p.gb.toLocaleString(HTML_LANG[lang]);
      return lang === 'en' ? `eSIM with ${gb} GB of data for ${p.dias} day${p.dias === 1 ? '' : 's'}.`
        : lang === 'de' ? `eSIM mit ${gb} GB Daten für ${p.dias} Tag${p.dias === 1 ? '' : 'e'}.`
        : `eSIM con ${gb} GB de datos por ${p.dias} día${p.dias === 1 ? '' : 's'}.`;
    };
    if (top.length) g.push({ '@type': 'ItemList', name, numberOfItems: top.length, itemListElement: top.map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Product', name: p.n, image, description: descDe(p), brand: { '@type': 'Brand', name: tiendasPub[p.t]?.nombre || p.t }, offers: { '@type': 'Offer', price: String(p.precio), priceCurrency: p.mon, availability: 'https://schema.org/OnlineOnly', seller: { '@type': 'Organization', name: tiendasPub[p.t]?.nombre || p.t } } } })) });
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': g }, null, 1);
}

function pagina({ lang, path, alt, title, desc, robots, heroH1, heroEm, kicker, lead, side, bcItems, cc, edHtml, faq, extraDests, respHtml }) {
  const url = BASE + path;
  const t = UI[lang];
  const cfg = {
    lang, cc: cc || null, ccDefecto: cc ? null : CC_DEFECTO[lang], monedaDefecto: MONEDA_DEFECTO[lang], hub: HUB_URL[lang], datos: '/assets/data/esim/',
    alt, paginas: paginasPorLang[lang], tiendas: tiendasPub, cupones: cuponesPub, imgs, t,
    // Banners de Awin tal como los da su generador; cmx-esim.js los mete como tarjeta del listado.
    banners: Object.fromEntries(provsPublicados.map((k) => [k, awinBanner(k)]).filter(([, b]) => b)),
    promos: promosPub,
    otros: Object.fromEntries(LANGS.filter((l) => l !== lang).map((l) => [l, { sugerirIdioma: UI[l].sugerirIdioma, langName: UI[l].langName, cambiar: UI[l].cambiar }])),
  };
  const pop = POPULARES[lang].filter((x) => x !== cc && indice.destinos[x]).slice(0, 7);
  const heroSide = side ? `<div class="es-hero-side"><h2>${esc(side.h)}</h2><ul>${side.items.map((i) => `<li>${i}</li>`).join('')}</ul></div>` : '';
  const hreflang = LANGS.map((l) => `<link rel="alternate" hreflang="${HTML_LANG[l]}" href="${BASE + alt[l]}">`).join('\n') + `\n<link rel="alternate" hreflang="x-default" href="${BASE + alt.en}">`;
  return `<!DOCTYPE html>
<html lang="${HTML_LANG[lang]}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
${hreflang}
<meta name="robots" content="${robots}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${BASE}/fotos/og/tecnologia-og.jpg">
<meta property="og:locale" content="${OG_LOCALE[lang]}">
${LANGS.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${OG_LOCALE[l]}">`).join('\n')}
<meta property="og:site_name" content="comparalo.mx">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">
${jsonLd({ lang, url, name: title, desc, bcItems, faq, cc })}
</script>
<meta name="theme-color" content="#006847">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Asap:wght@300..900&display=swap" rel="stylesheet">
<link rel="icon" type="image/png" href="/logopng.png">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-9TKZ4ER13X"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-9TKZ4ER13X');</script>
<script src="/assets/js/analytics.js" defer></script>
<link rel="stylesheet" href="/assets/css/cmx-site.css">
<link rel="stylesheet" href="/assets/css/cmx-list.css">
<link rel="stylesheet" href="/assets/css/cmx-esim.css">
<link rel="manifest" href="/manifest.webmanifest" data-app>
<link rel="apple-touch-icon" href="/assets/img/app/apple-touch-icon.png">
</head>
<body class="list-page es-page" data-category="esim">

<!-- cmx-header:start --><!-- cmx-hd-extra:start -->${langSwitch(lang, alt)}<!-- cmx-hd-extra:end --><!-- cmx-header:end -->
${bc(lang, bcItems)}

<main class="cl">
<section class="cl-hero es-hero" aria-labelledby="es-h1">
  <div class="cl-hero-in">
    <div class="cl-hero-tx">
      <p class="es-kicker">${esc(kicker)}</p>
      <h1 id="es-h1">${esc(heroH1)} <em>${esc(heroEm)}</em></h1>
      <p class="cl-hero-lead">${esc(lead)}</p>
${respHtml ? `      <a class="es-resp-jump" href="#es-resp">${esc(cc ? IR_RESP.destino[lang] : IR_RESP.hub[lang])}</a>
` : ''}      <div class="es-pick">
        <div class="es-pick-row">
          <div class="es-pick-f"><label for="es-orig">${esc(t.origen)}</label>
          <select id="es-orig"><option value="">${esc(t.origenNo)}</option>${selectDestinos(lang, null).replace(/^<option value="">[^<]*<\/option>/, '')}</select></div>
          <div class="es-pick-f"><label for="es-dest">${esc(t.destino)}</label>
          <select id="es-dest">${selectDestinos(lang, cc)}</select></div>
        </div>
        <div class="es-extra" id="es-extra"></div>
        <div class="es-addw"><button type="button" class="es-add" id="es-add">${esc(t.masDestinos)}</button>
          <select id="es-addsel" hidden aria-label="${esc(t.agregarPais)}">${selectDestinos(lang, null).replace(/^<option value="">[^<]*<\/option>/, `<option value="">${esc(t.agregarPais)}</option>`)}</select></div>
        <div class="es-pop"><span>${esc(t.populares)}:</span>${pop.map((x) => `<a href="${paginasPorLang[lang][x] || HUB_URL[lang] + '?d=' + x}" data-dest="${x}">${esc(nombre(lang, x, 't'))}</a>`).join('')}</div>
        <a id="es-dlink" href="#" hidden></a>
      </div>
    </div>
    ${heroSide}
  </div>
</section>
<div class="es-disc"><p>${esc(t.disclosure)} <a href="/aviso-afiliados/"${lang !== 'es' ? ' hreflang="es"' : ''}>${esc(t.avisoCompleto)}</a></p></div>
${appHtml(lang, cc)}
${respHtml || ''}
<article class="es-ed">
${edHtml}
${faqHtml(lang, faq)}
</article>
${destinosHtml(lang, cc)}${extraDests || ''}
</main>
<div class="es-dock" id="es-dock" hidden></div>
<div class="cl-cmp-view" id="cl-cmp-view" role="dialog" aria-modal="true" aria-label="${esc(t.cmpTitulo)}"></div>
<div class="es-toast" id="es-toast" role="status" hidden></div>
<script type="application/json" id="esim-cfg">${jsonScript(cfg)}</script>
<script src="/assets/js/cmx-esim.js" defer></script>

<!-- cmx-footer:start --><!-- cmx-footer:end -->
<script src="/assets/js/share.js" defer></script>
<script src="/assets/js/cmx-app.js" defer></script>
<script src="/js/onboarding.js" defer></script>
<script src="/js/site-nav.js" defer></script>
</body>
</html>
`;
}

// ── generar ───────────────────────────────────────────────────────────────────
const salida = [];
const BC_HOME = { es: ['Inicio', '/'], en: ['comparalo.mx', '/'], de: ['comparalo.mx', '/'] };
const conQR = provsPublicados.includes('simbye');
const nombresProv = provsPublicados.map((k) => tiendasPub[k].nombre);

for (const lang of LANGS) {
  const H = HUB[lang];
  const alt = { ...HUB_URL };
  const bcItems = [BC_HOME[lang], [H.bc, HUB_URL[lang]]];
  const filasHub = conPagina.filter(indexable).slice(0, HUB_TABLA).map((cc) => {
    const r = resumen(lang, cc);
    return r.minimo && { nombre: esc(nombre(lang, cc, 't')), url: paginasPorLang[lang][cc], precio: r.money(r.minimo.precio, r.minimo.mon), conv: r.minimo.conv, plan: `${esc(r.gbTxt(r.minimo.gb))}, ${esc(r.diasTxt(r.minimo.dias))}`, prov: esc(r.minimo.prov) };
  }).filter(Boolean);
  const fechasHub = Object.values(indice.tiendas).map((v) => v.fechaCatalogo).filter(Boolean).sort();
  const respHub = hubRespuesta(lang, filasHub, fechasHub[fechasHub.length - 1] || FX.obtenido, MONEDA_DEFECTO[lang], (n, mon) => CMXE.money(lang, n, mon));
  const faqHub = hubFaq(lang);
  if (respHub) faqHub.unshift([respHub.q, respHub.a.replace(/<[^>]+>/g, '')]);
  salida.push({
    path: HUB_URL[lang], indexable: true, html: pagina({
      lang, path: HUB_URL[lang], alt, title: H.title, desc: H.desc, robots: 'index, follow', heroH1: H.h1, heroEm: H.h1em, kicker: H.kicker, lead: H.lead,
      side: { h: H.sideH, items: H.side }, bcItems, cc: null, edHtml: hubSecciones(lang, { prov: nombresProv, conQR }), faq: faqHub, respHtml: respHub && respHub.html,
    }),
  });
}
for (const cc of conPagina) {
  const alt = Object.fromEntries(LANGS.map((l) => [l, urlDestino(l, cc)]));
  for (const lang of LANGS) {
    const r = resumen(lang, cc);
    const meta = destinoMeta(lang, cc);
    const desc = destinoDesc(lang, cc, r);
    const bcItems = [BC_HOME[lang], [HUB[lang].bc, HUB_URL[lang]], [nombre(lang, cc, 't'), alt[lang]]];
    const ed = destinoIntro(lang, cc, r) + '\n' + destinoExtra(lang, cc, r);
    const idx = indexable(cc);
    salida.push({
      path: alt[lang], indexable: idx, html: pagina({
        lang, path: alt[lang], alt, title: meta.title, desc, robots: idx ? 'index, follow' : 'noindex, follow', heroH1: meta.h1[0], heroEm: meta.h1[1], kicker: HUB[lang].kicker,
        lead: destinoLead(lang, cc), side: null, bcItems, cc, edHtml: ed, faq: destinoFaq(lang, cc, r), respHtml: destinoRespuesta(lang, cc, r)?.html,
      }),
    });
  }
}

// Límites de buscador (mismos que check-site.js), antes de escribir nada.
const malos = [];
for (const s of salida) {
  const ti = s.html.match(/<title>([^<]*)<\/title>/)[1].replace(/&amp;/g, '&');
  const de = s.html.match(/<meta name="description" content="([^"]*)"/)[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"');
  if (ti.length > 70) malos.push(`${s.path}: <title> de ${ti.length}`);
  if (de.length > 160 || de.length < 25) malos.push(`${s.path}: description de ${de.length}`);
}
if (malos.length) { console.error('✗ fuera de los límites de buscador:\n  ' + malos.join('\n  ')); process.exit(1); }

console.log(`${salida.length} páginas: ${salida.filter((s) => s.indexable).length} indexables, ${salida.filter((s) => !s.indexable).length} con noindex (destinos con un solo proveedor)`);
console.log('Destinos con página: ' + conPagina.map((cc) => `${cc}${indexable(cc) ? '' : '*'}`).join(' ') + '   (* = noindex por ahora)');
if (DRY) process.exit(0);

// Páginas que generó una corrida anterior y ya no tocan: se borran (solo las nuestras, por manifiesto).
const previas = existsSync(MANIFIESTO) ? JSON.parse(readFileSync(MANIFIESTO, 'utf8')).paginas || [] : [];
const ahora = new Set(salida.map((s) => s.path));
for (const p of previas) if (!ahora.has(p) && /^\/(en\/|de\/)?esim\/[a-z0-9-]+\/$/.test(p)) { rmSync(join(ROOT, p), { recursive: true, force: true }); console.log('  borrada', p); }
for (const s of salida) {
  const dir = join(ROOT, s.path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), s.html);
}
writeFileSync(MANIFIESTO, JSON.stringify({ generado: planes.generado, paginas: [...ahora], indexables: salida.filter((s) => s.indexable).map((s) => s.path) }, null, 1) + '\n');
execFileSync(process.execPath, [join(ROOT, 'scripts/sync-ga-local.js')], { stdio: 'inherit' });
execFileSync(process.execPath, [join(ROOT, 'scripts/sync-site.js')], { stdio: 'inherit' });
console.log('✓ listo. Falta: node scripts/generar-sitemap.js && node scripts/check-site.js');
