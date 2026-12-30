/**
 * _amazon-cta.js — qué guías de Amazon se ofrecen desde cada página, y con qué HTML.
 *
 * 30-dic-2026: las guías de Amazon recibían 16 vistas en 28 días (4 entradas directas) mientras
 * los listados y las guías de Mercado Libre se llevaban casi todo el tráfico. Desde el 27-dic los
 * enlaces de Amazon viven SOLO en sus guías, así que la única forma de que alguien llegue a
 * Amazon es llegar antes a una guía. Esto pone el acceso donde ya hay gente.
 *
 * Es un enlace INTERNO (a comparalo.mx), que puede ir en cualquier página: aquí no se escribe
 * ningún enlace de Amazon, ningún precio de Amazon ni ninguna promesa de disponibilidad.
 *
 * Las guías se descubren solas (leerGuiasAmz): una guía nueva aparece en las páginas de su grupo
 * en cuanto se vuelve a correr sync-amazon-cta.js. Lo único escrito a mano es GRUPOS: qué páginas
 * del sitio hablan de lo mismo que cada carpeta de guías.
 */
import { leerGuiasAmz } from './_guias-amz-datos.js';

/** grupo → páginas donde se ofrece, y cómo se le llama ahí a lo que se compra. */
export const GRUPOS = {
  'celulares-android': {
    muchos: 'celulares',
    paginas: [
      'celulares/android/index.html',
      'guias/celulares/mejores-celulares-menos-5000/index.html',
      'guias/celulares/celulares-5000-10000-mexico/index.html',
      'guias/celulares/celulares-menos-3000-mexico/index.html',
    ],
  },
  'celulares-iphone': { muchos: 'iPhone', paginas: ['celulares/iphone/index.html'] },
  laptops: { muchos: 'laptops', paginas: ['laptops/index.html'] },
  freidoras: { muchos: 'freidoras de aire', paginas: ['electrodomesticos/freidoras/index.html'] },
  smartwatches: { muchos: 'smartwatches', paginas: ['tecnologia/smartwatches/index.html'] },
};

/** A qué grupo pertenece una guía, por su carpeta. null = no se ofrece en ningún sitio todavía. */
export function grupoDe(archivo) {
  const r = String(archivo).replace(/\\/g, '/');
  let m = r.match(/^guias-compra\/([^/]+)\/[^/]+\/index\.html$/);
  if (m) return GRUPOS[m[1]] ? m[1] : null;
  m = r.match(/^guias\/([^/]+)\//);
  if (!m) return null;
  if (m[1] === 'celulares') return 'celulares-android';
  return GRUPOS[m[1]] ? m[1] : null;
}

/** página (ruta del archivo) → { muchos, guias:[{ url, titulo }] }. Solo guías con algo que comprar. */
export function guiasPorPagina() {
  const porGrupo = {};
  for (const g of leerGuiasAmz()) {
    const grupo = grupoDe(g.archivo);
    if (!grupo) continue;
    // Una guía sin ningún producto vivo no tiene a dónde mandar a nadie: no se ofrece.
    if (!g.productos.some((p) => p.id != null && p.disponible !== false)) continue;
    (porGrupo[grupo] = porGrupo[grupo] || []).push({ url: g.url, titulo: g.titulo });
  }
  const mapa = new Map();
  for (const [grupo, guias] of Object.entries(porGrupo)) {
    // Primero las de /guias-compra/ (la guía general de la categoría), luego las de un modelo.
    guias.sort((a, b) => (b.url.startsWith('/guias-compra/') - a.url.startsWith('/guias-compra/')) || a.url.localeCompare(b.url));
    for (const pagina of GRUPOS[grupo].paginas) mapa.set(pagina, { muchos: GRUPOS[grupo].muchos, guias });
  }
  return mapa;
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const IC_LIBRO = '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>';
const IC_FLECHA = '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/>';
const svg = (d, n, sw) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ga = (seccion, origen, url) => `if(typeof gtag==='function')gtag('event','click_guia_amazon_cta',{page_section:'${seccion}',origen:'${origen}',destino:'${url}'})`;

/** Chip de la primera pantalla (va dentro de cl-mainhd, que escribe sync-ofertas-cta.js). */
export function chipAmazon(seccion, info) {
  if (!info || !info.guias.length) return '';
  const g = info.guias[0];
  return `<a class="cl-oflink cl-oflink--amz" href="${esc(g.url)}" onclick="${ga(seccion, 'listado_top', g.url)}">${svg(IC_LIBRO, 15, 2.2)} Guía para comprar en Amazon <span aria-hidden="true">&#8594;</span></a>`;
}

/** Banda con todas las guías del grupo. `suelta` = va fuera de la rejilla del listado (en una guía). */
export function bandaAmazon(seccion, info, sangria = '      ', suelta = false) {
  const enlaces = info.guias.map((g) =>
    `${sangria}    <li><a href="${esc(g.url)}" onclick="${ga(seccion, suelta ? 'guia_banda' : 'listado_banda', g.url)}">${esc(g.titulo)} ${svg(IC_FLECHA, 16, 2.6)}</a></li>`).join('\n');
  const una = info.guias.length === 1;
  return `${sangria}<!-- cmx-amzcta:start (lo escribe scripts/sync-amazon-cta.js; no editar a mano) -->
${sangria}<aside class="cl-amzcta${suelta ? ' cl-amzcta--solo' : ''}" aria-labelledby="cl-amzcta-h">
${sangria}  <div class="cl-amzcta-tx">
${sangria}    <h2 id="cl-amzcta-h">¿Prefieres comprar en Amazon?</h2>
${sangria}    <p>${una ? 'Tenemos una guía' : 'Tenemos guías'} de ${esc(info.muchos)} que se venden en Amazon México: para quién es cada modelo, en qué se diferencian y qué revisar antes de pagar.</p>
${sangria}  </div>
${sangria}  <ul class="cl-amzcta-ls">
${enlaces}
${sangria}  </ul>
${sangria}</aside>
${sangria}<!-- cmx-amzcta:end -->`;
}
