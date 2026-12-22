/**
 * _layout.mjs — encabezado y pie de Compáralo eSIM en los tres idiomas.
 * Los usa scripts/sync-site.js (que es quien escribe cmx-header y cmx-footer en TODAS las páginas)
 * para las rutas /esim/, /en/esim/ y /de/esim/. Una sola fuente: generar-esim.mjs deja los
 * marcadores y sync-site.js los rellena con esto.
 *
 * El aviso de afiliados del pie habla de los proveedores de eSIM, no de Mercado Libre: estas
 * páginas no publican ningún precio de ML. Y sigue enlazando /aviso-afiliados/ (check-site.js lo exige).
 */
import { LAYOUT } from './i18n.mjs';

/** Idioma de una ruta de eSIM, o null si la ruta no es del apartado. */
export function esimLang(p) {
  if (p === '/esim/' || p.startsWith('/esim/')) return 'es';
  const m = p.match(/^\/(en|de)\/esim\//);
  return m ? m[1] : null;
}
export const HUB_URL = { es: '/esim/', en: '/en/esim/', de: '/de/esim/' };
export const MX_URL = { es: '/esim/mexico/', en: '/en/esim/mexico/', de: '/de/esim/mexiko/' };

export function esimHeaderHtml(lang, extra) {
  const L = LAYOUT[lang];
  const nav = lang === 'es'
    ? `<a href="/esim/">Compáralo eSIM</a>
      <a href="/esim/mexico/">eSIM para México</a>
      <a href="/#categorias">Comparativas</a>
      <a href="/guias/">Guías de compra</a>`
    : `<a href="${HUB_URL[lang]}">${L.esim}</a>
      <a href="${MX_URL[lang]}">${L.esimMx}</a>
      <a href="/" hreflang="es">${L.sitio}</a>`;
  return `<!-- cmx-header:start -->
<div class="cmx-hd cmx-hd2 es-hd" id="cmx-hd">
  <div class="cmx-hd-in">
    <a class="cmx-hd-logo" href="${lang === 'es' ? '/' : HUB_URL[lang]}" aria-label="comparalo.mx"><img src="/logopng.png" alt="" width="44" height="44"><span>comparalo<i>.mx</i></span></a>
    <nav class="cmx-hd2-nav" aria-label="${L.navLabel}">
      ${nav}
    </nav>
    <div class="cmx-hd-act">
      <!-- cmx-hd-extra:start -->${extra || ''}<!-- cmx-hd-extra:end -->${lang === 'es' ? `
      <button class="cmx-hd-searchbtn" id="cmx-hd-searchbtn" type="button" aria-label="Buscar categoría"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7.5"/><line x1="21" y1="21" x2="16.5" y2="16.5"/></svg><span class="cmx-hd2-searchtx">¿Qué quieres comparar?</span></button>` : ''}
    </div>
  </div>
</div>
<!-- cmx-header:end -->`;
}

export function esimFooterHtml(lang) {
  const li = (a) => a.map(([n, u]) => `<li><a href="${u}"${lang !== 'es' && !u.includes('/esim/') ? ' hreflang="es"' : ''}>${n}</a></li>`).join('');
  const col = (title, items) => `<div class="cmx-ft2-col"><h3><button type="button" aria-expanded="false" onclick="var c=this.closest('.cmx-ft2-col');this.setAttribute('aria-expanded',c.classList.toggle('open'))">${title}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg></button></h3><ul>${li(items)}</ul></div>`;
  if (lang === 'es') {
    return `<!-- cmx-footer:start -->
<div class="cmx-ft2" role="contentinfo" id="cmx-ft"><div class="cmx-ft2-in">
<div class="cmx-ft2-grid">
<div class="cmx-ft2-brand"><a class="cmx-ft2-logo" href="/" aria-label="comparalo.mx, inicio"><img src="/logopng.png" alt="" width="40" height="40" loading="lazy"><span>comparalo<i>.mx</i></span></a><p>Compáralo eSIM compara planes de eSIM de viaje con los catálogos de cada proveedor: precio en su moneda, datos, vigencia y cobertura.</p></div>
${col('eSIM', [['Compáralo eSIM', '/esim/'], ['eSIM para México', '/esim/mexico/']])}
${col('Recursos', [['Guías y artículos', '/guias/'], ['Cómo comparamos', '/#metodo'], ['Quiénes somos', '/sobre-nosotros/'], ['Contacto', '/contacto/']])}
${col('Legal', [['Aviso de afiliados', '/aviso-afiliados/'], ['Privacidad', '/privacidad/'], ['Términos', '/terminos/']])}
</div>
<p class="cmx-ft2-bottom">comparalo.mx participa en los programas de afiliados de los proveedores de eSIM que aparecen en estas páginas: si compras desde nuestros enlaces podemos recibir una comisión, sin costo adicional para ti. <a href="/aviso-afiliados/">Leer el aviso de afiliados completo</a>. Los precios y la disponibilidad pueden cambiar; confirma el precio final con el proveedor. © 2026 comparalo.mx</p>
</div></div>
<!-- cmx-footer:end -->`;
  }
  const L = LAYOUT[lang];
  return `<!-- cmx-footer:start -->
<div class="cmx-ft2" role="contentinfo" id="cmx-ft"><div class="cmx-ft2-in">
<div class="cmx-ft2-grid">
<div class="cmx-ft2-brand"><a class="cmx-ft2-logo" href="${HUB_URL[lang]}" aria-label="comparalo.mx"><img src="/logopng.png" alt="" width="40" height="40" loading="lazy"><span>comparalo<i>.mx</i></span></a><p>${L.pie}</p></div>
${col('eSIM', [[L.esim, HUB_URL[lang]], [L.esimMx, MX_URL[lang]]])}
${col(L.recursos, [[L.quienes, '/sobre-nosotros/'], [L.contacto, '/contacto/']])}
${col(L.legal, [[L.aviso, '/aviso-afiliados/'], [L.privacidad, '/privacidad/'], [L.terminos, '/terminos/']])}
</div>
<p class="cmx-ft2-bottom">${L.pieAfiliados} <a href="/aviso-afiliados/" hreflang="es">${L.aviso}</a>. © 2026 comparalo.mx</p>
</div></div>
<!-- cmx-footer:end -->`;
}
