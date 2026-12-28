/* comparalo.mx — Compáralo eSIM (dic-2026).
 *
 * Dos usos del MISMO archivo:
 *  · En el navegador: destino, segmentos, filtros, orden, conversión de moneda, comparación,
 *    selector de idioma con preferencia recordada y eventos GA4.
 *  · En Node (scripts/generar-esim.mjs lo carga con vm): `CMXE.card()` pinta las tarjetas del
 *    HTML estático, para que lo que leen los buscadores sea idéntico a lo que pinta el navegador.
 *
 * Datos: /assets/data/esim/destinos.json, /assets/data/esim/planes/<CC>.json y
 * /assets/data/esim/tipos-cambio.json. Textos: <script type="application/json" id="esim-cfg">.
 * Reglas que no se rompen aquí: el precio y la moneda originales siempre a la vista; la
 * conversión es orientativa y lleva su fecha; lo que el catálogo no trae dice «dato no
 * proporcionado»; ningún plan se marca como disponible.
 */
(function (root) {
  'use strict';
  var SEGS = ['total', 'diario', 'ilimitado', 'numero', 'gratis'];
  var MAX_CMP = 4;
  var FX_VIEJA_DIAS = 5, FX_CADUCA_DIAS = 21;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(s, o) { return String(s).replace(/\{(\w+)\}/g, function (_, k) { return o && o[k] != null ? o[k] : ''; }); }
  var LOC = { es: 'es-MX', en: 'en', de: 'de-DE' };
  function money(lang, n, cur) {
    try { return new Intl.NumberFormat(LOC[lang] || lang, { style: 'currency', currency: cur, currencyDisplay: 'code', minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n); }
    catch (e) { return n.toFixed(2) + ' ' + cur; }
  }
  function num(lang, n, d) { return new Intl.NumberFormat(LOC[lang] || lang, { maximumFractionDigits: d == null ? 2 : d }).format(n); }
  // AN: código ISO retirado que usa Wanderly; Intl lo llama «Curazao» y no lo es.
  var RETIRADO = { AN: { es: 'Antillas Neerlandesas', en: 'Netherlands Antilles', de: 'Niederländische Antillen' } };
  function paisNombre(lang, cc) { if (RETIRADO[cc]) return RETIRADO[cc][lang] || RETIRADO[cc].en; try { return new Intl.DisplayNames([LOC[lang] || lang], { type: 'region' }).of(cc); } catch (e) { return cc; } }
  function gbTxt(t, lang, gb) { return gb < 1 ? num(lang, Math.round(gb * 1024), 0) + ' ' + t.mb : num(lang, gb, 2) + ' ' + t.gb; }
  function diasTxt(t, lang, d) { return num(lang, d, 0) + ' ' + (d === 1 ? t.dia : t.dias); }

  /** Precio unitario en la moneda ORIGINAL: por GB (datos totales) o por día (diario / ilimitado). */
  function unitario(p) {
    if (!(p.precio > 0)) return null;
    if (p.seg === 'total' || (p.seg === 'numero' && p.tipoDatos === 'total')) return p.gb > 0 ? { v: p.precio / p.gb, k: 'gb' } : null;
    if (p.tipoDatos === 'diario') return { v: p.precio / p.dias, k: 'dia' };
    if (p.tipoDatos === 'ilimitado') return { v: p.precio / p.dias, k: 'dia' };
    return null;
  }
  function titulo(p, t, lang) {
    if (p.tipoDatos === 'ilimitado') return t.ilimitado + ' · ' + diasTxt(t, lang, p.dias);
    if (p.tipoDatos === 'diario') return gbTxt(t, lang, p.gb) + ' ' + t.alDia;
    return gbTxt(t, lang, p.gb) + ' · ' + diasTxt(t, lang, p.dias);
  }
  // La marca de la tienda: el logotipo con su nombre si lo hay (Simbye); si no, el ícono oficial con el
  // nombre al lado (Wanderly: Awin solo da el ícono). Nunca recortados ni redondeados.
  function marca(c, tienda, cls) {
    var tt = (c.tiendas && c.tiendas[tienda]) || {}, nom = tt.nombre || tienda;
    if (tt.logotipo) return '<span class="' + cls + ' ' + cls + '--logotipo"><img src="' + esc(tt.logotipo) + '" alt="' + esc(nom) + '"></span>';
    if (tt.logo) return '<span class="' + cls + ' ' + cls + '--logo"><img src="' + esc(tt.logo) + '" alt="' + esc(nom) + '" aria-hidden="true">' + esc(nom) + '</span>';
    return '<span class="' + cls + '">' + esc(nom) + '</span>';
  }
  function badge(c, tienda) { return marca(c, tienda, 'es-marca'); }
  /** «Ver en {tienda}» con la marca DENTRO del botón, en el sitio de {tienda} (el alemán la pone en medio). */
  function botonVer(c, p, extraCls) {
    var tt = (c.tiendas && c.tiendas[p.t]) || {}, nom = tt.nombre || p.t, partes = String(c.t.ver).split('{tienda}');
    var txt = function (x) { x = x.trim(); return x ? '<span>' + esc(x) + '</span>' : ''; };
    return '<a class="es-btn es-btn--marca' + (extraCls ? ' ' + extraCls : '') + '" href="' + esc(p.link) + '" target="_blank" rel="sponsored nofollow noopener" data-go="' + esc(p.id) + '" aria-label="' + esc(fmt(c.t.ver, { tienda: nom })) + '">'
      + txt(partes[0]) + marca(c, p.t, 'es-bmarca') + txt(partes[1] || '') + '<span aria-hidden="true">&#8599;</span></a>';
  }
  function li(k, v, cls) { return '<li' + (cls ? ' class="' + cls + '"' : '') + '><span>' + esc(k) + '</span><b>' + v + '</b></li>'; }

  /* ── Imagen del destino ──────────────────────────────────────────────────
     Tres casos, de más a menos informativo, y NUNCA se inventa ninguno:
       1. montaje del destino (bandera + lugar) que entregó Alan, si existe en
          assets/data/esim/imagenes.json;
       2. si no, la bandera oficial del país, que están las 211 en el repo;
       3. si el plan es regional, las banderas de los países que cubre (hasta 5),
          porque un plan de 30 países no tiene UNA bandera y poner la de uno solo
          diría una cobertura que no es.
     Un destino sin montaje y sin bandera (AN, IC) va sin imagen: la tarjeta no
     depende de ella. Carga diferida y tamaño declarado, para no mover el diseño. */
  var IMG_W = 880, IMG_H = 248, FLAGS_MAX = 5;
  function banderaSrc(c, cc) {
    var I = c.imgs; if (!I || !I.banderas || !I.hayBandera) return null;
    var ext = I.hayBandera[cc]; if (!ext) return null;   // png casi siempre; svg donde flagcdn no la tiene (AN, IC)
    return I.banderas + String(cc).toLowerCase() + '.' + ext;
  }
  function imagen(p, c) {
    var I = c.imgs, t = c.t, lang = c.lang; if (!I) return '';
    var m = p.cob === 'pais' ? (I.destinos || {})[p.paises[0]] : (I.regiones || {})[p.region || ''];
    if (m && m.src) {
      var lugar = m.lugar ? (m.lugar[lang] || m.lugar.es || '') : '';
      var pais = p.cob === 'pais' ? paisNombre(lang, p.paises[0]) : (p.region || '');
      var alt = lugar ? fmt(t.imgAltLugar, { pais: pais, lugar: lugar }) : fmt(t.imgAltBandera, { pais: pais });
      return '<figure class="es-img es-img--montaje"><img src="' + esc(m.src) + '" alt="' + esc(alt) + '" width="' + IMG_W + '" height="' + IMG_H + '" loading="lazy" decoding="async">'
        + (m.credito ? '<small>' + esc(m.credito) + '</small>' : '') + '</figure>';
    }
    if (p.cob === 'pais') {
      var src = banderaSrc(c, p.paises[0]); if (!src) return '';
      return '<figure class="es-img es-img--bandera"><figcaption>' + esc(t.imgTag) + '</figcaption>'
        + '<img src="' + esc(src) + '" alt="' + esc(fmt(t.imgAltBandera, { pais: paisNombre(lang, p.paises[0]) })) + '" loading="lazy" decoding="async"></figure>';
    }
    var ccs = [], i;
    for (i = 0; i < p.paises.length && ccs.length < FLAGS_MAX; i++) if (banderaSrc(c, p.paises[i])) ccs.push(p.paises[i]);
    if (!ccs.length) return '';
    var resto = p.paises.length - ccs.length;
    return '<figure class="es-img es-img--banderas" aria-label="' + esc(fmt(t.imgAltRegion, { n: p.paises.length })) + '">'
      + '<figcaption>' + esc(p.region || t.imgTag) + '</figcaption><span class="es-img-fl">'
      + ccs.map(function (cc) { return '<img src="' + esc(banderaSrc(c, cc)) + '" alt="' + esc(paisNombre(lang, cc)) + '" loading="lazy" decoding="async">'; }).join('')
      + (resto > 0 ? '<b>+' + resto + '</b>' : '') + '</span></figure>';
  }

  /**
   * card(p, c) — HTML de una tarjeta. c = { t, lang, cc, tiendas, conv(precio, mon) → texto|null, sel: {id:true} }
   * conv es null en la generación estática: la conversión la agrega el navegador.
   */
  function card(p, c) {
    var t = c.t, lang = c.lang, nd = '<i class="es-nd">' + esc(t.nd) + '</i>';
    var cob = p.cob === 'pais'
      ? esc(fmt(t.c_soloPais, { pais: paisNombre(lang, p.paises[0]) }))
      : esc(fmt(t.c_region, { region: p.region || '', n: p.paises.length })) + ' <details class="es-paises"><summary>' + esc(t.c_verPaises) + '</summary><span>' + p.paises.map(function (x) { return esc(paisNombre(lang, x)); }).join(', ') + '</span></details>';
    var specs = li(t.c_cob, cob);
    if (p.tipoDatos === 'ilimitado') {
      specs += li(t.datos, p.fup ? esc(fmt(t.c_fup, { gb: num(lang, p.fup.gb), periodo: p.fup.periodo === 'dia' ? t.c_fupDia : t.c_fupTotal, vel: p.fup.vel })) : nd);
    } else if (p.tipoDatos === 'diario') {
      specs += li(t.datos, esc(gbTxt(t, lang, p.gb)) + ' ' + esc(t.alDia));
      specs += li(t.vigencia, esc(diasTxt(t, lang, p.dias)));
      specs += li(t.c_trasTope.split(':')[0], p.fup ? esc(p.fup.vel) + ' <small>(' + esc(t.c_fupNombre) + ')</small>' : nd);
    }
    specs += li(t.c_red, p.red ? esc(p.red) : nd);
    if (p.ops) specs += li(t.c_ops, esc(p.ops));
    specs += li(t.c_hotspot, p.hotspot ? esc(t.si) : nd);
    specs += li(t.c_recarga, p.recarga === true ? esc(p.recargaTipo === 'dias' ? t.c_recargaDias : p.recargaTipo === 'datos' ? t.c_recargaDatos : t.si) : p.recarga === false ? esc(t.no) : nd);
    // p.tel es el PREFIJO cuando el proveedor lo dice (+33, +44) y `true` cuando solo afirma
    // que incluye número sin decir cuál (los planes EE de Sim Local). Sin esta rama la tarjeta
    // escribía «Incluye número con prefijo: true».
    if (p.tel === true) specs += li(t.c_tel, esc(t.si));
    else if (p.tel) specs += li(t.c_telPref || t.c_tel, esc(p.tel));
    if (p.kyc === false) specs += li(t.c_kyc, esc(t.c_kycNo));
    var tienda = (c.tiendas && c.tiendas[p.t] && c.tiendas[p.t].nombre) || p.t;
    /* Código de descuento del proveedor. Solo sale si el anunciante lo tiene AUTORIZADO y activo
       (tiendas.js → cupon.activo → c.cupones); mientras esté apagado, aquí no hay nada que pintar.
       Nunca se escribe un precio ya rebajado: el descuento lo aplica la tienda al pagar. */
    var cup = c.cupones && c.cupones[p.t], cupon = '';
    if (cup && cup.codigo) cupon = '<p class="es-cupon"><b>' + esc(fmt(t.cupon, { codigo: cup.codigo, pct: num(lang, cup.descuento, 0), tienda: tienda })) + '</b><small>' + esc(t.cuponNota) + '</small></p>';
    var promo = '';
    if (p.gratis) {
      var g = p.gratis, req = [];
      if (g.soloNuevos) req.push(esc(t.g_nuevos));
      if (g.soloApp) req.push(esc(fmt(t.g_app, { tienda: tienda })));
      if (g.metodo && !g.soloApp) req.push(esc(fmt(t.g_metodo, { m: g.metodo })));
      promo = '<div class="es-promo"><b>' + esc(t.g_badge) + '</b>' + (req.length ? '<ul><li>' + req.join('</li><li>') + '</li></ul>' : '')
        + '<details><summary>' + esc(t.g_terminos) + '</summary><p lang="en">' + esc(g.terminos) + '</p></details></div>';
    }
    var u = unitario(p);
    var unit = u ? '<span class="es-unit">' + esc(fmt(u.k === 'gb' ? t.porGB : t.porDiaX, { x: money(lang, u.v, p.mon) })) + '</span>' : '';
    var conv = c.conv && p.precio > 0 ? c.conv(p.precio, p.mon) : null;
    var on = c.sel && c.sel[p.id];
    return '<article class="cl-card es-card' + (on ? ' is-sel' : '') + (p.gratis ? ' es-card--gratis' : '') + '" data-id="' + esc(p.id) + '">'
      + '<div class="cl-card-top">' + badge(c, p.t)
      + '<button type="button" class="cl-cmp" data-cmp="' + esc(p.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '"><i></i>' + esc(on ? t.quitar : t.comparar) + '</button></div>'
      + '<h3 class="es-title">' + esc(titulo(p, t, lang)) + '</h3>'
      + '<p class="es-name" title="' + esc(p.n) + '">' + esc(p.n) + '</p>'
      + imagen(p, c)
      + '<ul class="es-specs">' + specs + '</ul>' + cupon + promo
      + '<div class="cl-price es-price"><div class="es-price-row"><strong>' + esc(money(lang, p.precio, p.mon)) + '</strong>' + unit + '</div>'
      + '<span class="es-conv">' + (conv ? esc(conv) : '') + '</span>'
      + botonVer(c, p)
      + '<small class="es-disp">' + esc(fmt(t.disponibilidad, { tienda: tienda })) + '</small></div></article>';
  }

  var API = { card: card, money: money, unitario: unitario, titulo: titulo, paisNombre: paisNombre, gbTxt: gbTxt, diasTxt: diasTxt, SEGS: SEGS };
  root.CMXE = API;
  if (typeof document === 'undefined') return;

  /* ═════════════════════════════ navegador ═════════════════════════════ */
  var cfgEl = document.getElementById('esim-cfg');
  if (!cfgEl) return;
  var C = JSON.parse(cfgEl.textContent);
  var t = C.t, lang = C.lang;
  var LS = (function () { try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return localStorage; } catch (e) { return null; } })();
  var get = function (k) { return LS ? LS.getItem(k) : null; }, put = function (k, v) { if (LS) LS.setItem(k, v); };
  function ga(ev, p) { try { if (typeof root.gtag === 'function') root.gtag('event', ev, p); } catch (e) {} }
  var $ = function (id) { return document.getElementById(id); };

  /* ── Idioma: la elección manual manda; el navegador solo sugiere ── */
  (function idioma() {
    var pref = get('cmx-lang');
    var q = location.search;
    if (/[?&]lang=(es|en|de)\b/.test(q)) { pref = q.match(/[?&]lang=(es|en|de)\b/)[1]; put('cmx-lang', pref); }
    // Preferencia guardada distinta a la de esta página → a su versión (si existe).
    if (pref && pref !== lang && C.alt && C.alt[pref] && !/[?&]lang=/.test(q)) { location.replace(C.alt[pref] + (location.hash || '')); return; }
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-setlang]');
      if (!a) return;
      put('cmx-lang', a.getAttribute('data-setlang'));
      ga('idioma_cambio', { idioma: a.getAttribute('data-setlang'), page_section: 'esim' });
    });
    if (pref) return;
    var navs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']).map(function (l) { return String(l).slice(0, 2).toLowerCase(); });
    var mejor = null;
    for (var i = 0; i < navs.length; i++) { if (navs[i] === lang) return; if (C.alt && C.alt[navs[i]]) { mejor = navs[i]; break; } }
    if (!mejor) return;
    var b = document.createElement('div');
    b.className = 'es-langbar'; b.setAttribute('role', 'region'); b.setAttribute('lang', mejor);
    var tt = C.otros[mejor];
    b.innerHTML = '<span>' + esc(fmt(tt.sugerirIdioma, { idioma: tt.langName })) + '</span><a href="' + esc(C.alt[mejor]) + '" data-setlang="' + mejor + '">' + esc(tt.cambiar) + '</a><button type="button" lang="' + lang + '">' + esc(t.quedarme) + '</button>';
    b.querySelector('button').addEventListener('click', function () { put('cmx-lang', lang); b.remove(); });
    // Antes del breadcrumb: en esta plantilla va montado sobre el hero con position:absolute.
    var ancla = document.querySelector('.cmx-bc') || document.querySelector('main'); ancla.parentNode.insertBefore(b, ancla);
  })();

  /* ── Estado ── */
  var MAX_EXTRA = 4;
  var S = { cc: C.cc || null, extra: [], orig: null, conOrigen: false, seg: 'total', f: {}, orden: 'precio', planes: [], vis: [], sel: {}, selP: {}, mon: null, fx: null };
  var MON_REGION = { GB: 'GBP', CA: 'CAD', CH: 'CHF', AU: 'AUD', BR: 'BRL', MX: 'MXN', US: 'USD', JP: 'JPY', AT: 'EUR', DE: 'EUR', ES: 'EUR', FR: 'EUR', IT: 'EUR', NL: 'EUR', PT: 'EUR', BE: 'EUR', IE: 'EUR' };
  var regNav = ((navigator.language || '').split('-')[1] || '').toUpperCase();
  (function () {
    var q = location.search, m;
    if (!S.cc) { m = q.match(/[?&]d=([A-Za-z]{2})\b/); S.cc = m ? m[1].toUpperCase() : (get('cmx-esim-destino') || C.ccDefecto || null); }
    m = q.match(/[?&]v=([A-Za-z,]+)/);
    if (m) S.extra = uniq(m[1].toUpperCase().split(',').filter(function (x) { return /^[A-Z]{2}$/.test(x) && x !== S.cc; })).slice(0, MAX_EXTRA);
    m = q.match(/[?&]o=([A-Za-z]{2})\b/);
    // Origen: el elegido, si no el guardado, si no la región del navegador (es-MX → MX). Nunca la IP.
    S.orig = m ? m[1].toUpperCase() : (get('cmx-esim-origen') != null ? (get('cmx-esim-origen') || null) : (/^[A-Z]{2}$/.test(regNav) ? regNav : null));
  })();
  S.mon = get('cmx-esim-moneda') || MON_REGION[S.orig] || MON_REGION[regNav] || C.monedaDefecto;

  function diasDesde(iso) { return Math.floor((Date.now() - Date.parse(iso + 'T12:00:00Z')) / 864e5); }
  function convertir(n, de) {
    if (!S.fx || S.mon === 'orig' || de === S.mon) return null;
    var r = S.fx.tasas, b = S.fx.base;
    if (!r[de] && de !== b) return null; if (!r[S.mon] && S.mon !== b) return null;
    var enBase = de === b ? n : n / r[de];
    return enBase * (S.mon === b ? 1 : r[S.mon]);
  }
  /** Convierte entre dos monedas cualesquiera con la tasa del BCE; null si falta alguna. */
  function convA(n, de, a) {
    if (de === a) return n; if (!S.fx) return null;
    var r = S.fx.tasas, b = S.fx.base;
    if ((!r[de] && de !== b) || (!r[a] && a !== b)) return null;
    return (de === b ? n : n / r[de]) * (a === b ? 1 : r[a]);
  }
  /** Moneda del filtro de precio: la elegida en «Ver también en»; con «solo original», la del origen o USD. */
  function monPrecio() { return S.mon && S.mon !== 'orig' ? S.mon : (MON_REGION[S.orig] || 'USD'); }
  function enMonPrecio(p) { return convA(p.precio, p.mon, monPrecio()); }
  function pasaPrecio(p) {
    if (S.pmin == null && S.pmax == null) return true;
    var v = enMonPrecio(p); if (v == null) return false;   // sin tasa no se puede decir que entra
    return (S.pmin == null || v >= S.pmin - 1e-9) && (S.pmax == null || v <= S.pmax + 1e-9);
  }
  function convTxt(n, de) { if (!(n > 0)) return null; var v = convertir(n, de); return v == null ? null : '≈ ' + money(lang, v, S.mon); }
  /** Valor comparable para ordenar: en la moneda base del tipo de cambio; sin tasas, el número crudo. */
  function comparable(n, de) { if (!S.fx) return n; var r = S.fx.tasas; return de === S.fx.base ? n : (r[de] ? n / r[de] : n); }
  function lista(ccs) {
    var ns = ccs.map(function (c) { return paisNombre(lang, c); });
    try { return new Intl.ListFormat(LOC[lang] || lang, { type: 'conjunction' }).format(ns); } catch (e) { return ns.join(', '); }
  }
  function viaje() { return [S.cc].concat(S.extra); }
  function origenUtil() { return S.orig && viaje().indexOf(S.orig) < 0 ? S.orig : null; }

  /* ── Filtros (solo campos que existen en los datos) ── */
  var RANGOS_GB = [['hasta1', 0, 1], ['r1a5', 1.0001, 5], ['r5a10', 5.0001, 10], ['r10a20', 10.0001, 20], ['mas20', 20.0001, 1e9]];
  var RANGOS_D = [['v1a3', 1, 3], ['v4a7', 4, 7], ['v8a15', 8, 15], ['v16a30', 16, 30], ['mas30', 31, 1e9]];
  var GRUPOS = [
    { k: 'prov', titulo: 'proveedor', ops: function (ps) { return uniq(ps.map(function (p) { return p.t; })).map(function (x) { return [x, (C.tiendas[x] || {}).nombre || x]; }); }, test: function (p, v) { return p.t === v; } },
    { k: 'cob', titulo: 'cobertura', ops: function () { return [['pais', t.soloPais], ['region', t.regional]]; }, test: function (p, v) { return p.cob === v; } },
    { k: 'gb', titulo: 'datos', solo: ['total', 'numero'], ops: function () { return RANGOS_GB.map(function (r) { return [r[0], t[r[0]]]; }); }, test: function (p, v) { var r = RANGOS_GB.filter(function (x) { return x[0] === v; })[0]; return p.gb != null && p.gb >= r[1] && p.gb <= r[2]; } },
    { k: 'dias', titulo: 'vigencia', ops: function () { return RANGOS_D.map(function (r) { return [r[0], t[r[0]]]; }); }, test: function (p, v) { var r = RANGOS_D.filter(function (x) { return x[0] === v; })[0]; return p.dias >= r[1] && p.dias <= r[2]; } },
    { k: 'x', titulo: 'extras', ops: function () { return [['5g', t.red5g], ['rec', t.recargable], ['hot', t.hotspotF]]; }, test: function (p, v) { return v === '5g' ? /5G/.test(p.red || '') : v === 'rec' ? p.recarga === true : p.hotspot === true; }, todos: true }
  ];
  function uniq(a) { var o = {}, r = []; a.forEach(function (x) { if (!o[x]) { o[x] = 1; r.push(x); } }); return r; }
  function pasa(p, salvo) {
    if (salvo !== 'precio' && !pasaPrecio(p)) return false;
    for (var i = 0; i < GRUPOS.length; i++) {
      var g = GRUPOS[i], vs = S.f[g.k];
      if (g.k === salvo || !vs || !vs.length) continue;
      if (g.solo && g.solo.indexOf(S.seg) < 0) continue;
      var ok = g.todos ? vs.every(function (v) { return g.test(p, v); }) : vs.some(function (v) { return g.test(p, v); });
      if (!ok) return false;
    }
    return true;
  }
  /** El plan cubre todo el viaje: los países extra y, si se pidió, también el de origen. */
  function cubre(p, conOrigen) {
    for (var i = 0; i < S.extra.length; i++) if (p.paises.indexOf(S.extra[i]) < 0) return false;
    var o = origenUtil();
    return !(conOrigen && o && p.paises.indexOf(o) < 0);
  }
  function delSeg() { return S.vis.filter(function (p) { return p.seg === S.seg; }); }

  function pintarFiltros() {
    var base = delSeg(), h = '';
    var o = origenUtil();
    if (o) {
      var enSeg = S.planes.filter(function (p) { return p.seg === S.seg && cubre(p, false); });
      var nO = enSeg.filter(function (p) { return p.paises.indexOf(o) >= 0 && pasa(p); }).length;
      if (nO || S.conOrigen) h += '<details class="cl-f-group" open><summary>' + esc(t.f_viaje) + '</summary><div class="cl-f-body"><label class="cl-f-opt' + (nO ? '' : ' is-zero') + '"><input type="checkbox" id="es-conorig"' + (S.conOrigen ? ' checked' : '') + '> ' + esc(fmt(t.f_origen, { pais: paisNombre(lang, o) })) + ' <em>(' + nO + ')</em></label></div></details>';
    }
    GRUPOS.forEach(function (g) {
      if (g.solo && g.solo.indexOf(S.seg) < 0) return;
      var ops = g.ops(base), body = '', vis = 0;
      ops.forEach(function (op) {
        var n = base.filter(function (p) { return pasa(p, g.todos ? null : g.k) && g.test(p, op[0]); }).length;
        var on = (S.f[g.k] || []).indexOf(op[0]) >= 0;
        if (!n && !on) return; vis++;
        body += '<label class="cl-f-opt' + (n ? '' : ' is-zero') + '"><input type="checkbox" data-f="' + g.k + '" value="' + esc(op[0]) + '"' + (on ? ' checked' : '') + '> ' + esc(op[1]) + ' <em>(' + n + ')</em></label>';
      });
      if (vis) h += '<details class="cl-f-group" open><summary>' + esc(t[g.titulo]) + '</summary><div class="cl-f-body">' + body + '</div></details>';
    });
    // Precio mínimo y máximo, en la moneda que se eligió (o la del origen)
    var mp = monPrecio(), vals = base.filter(function (p) { return pasa(p, 'precio'); }).map(enMonPrecio).filter(function (v) { return v != null; });
    if (vals.length || S.pmin != null || S.pmax != null) {
      var lo = vals.length ? Math.min.apply(null, vals) : null, hi = vals.length ? Math.max.apply(null, vals) : null;
      var ph = function (v, f) { return v == null ? '' : String(f(v)); };
      var sinConv = base.some(function (p) { return enMonPrecio(p) == null; });
      h = '<details class="cl-f-group" open><summary>' + esc(fmt(t.f_precio, { mon: mp })) + '</summary><div class="cl-f-body"><div class="es-precio">'
        + '<label><span>' + esc(t.pMin) + '</span><input type="number" inputmode="decimal" min="0" step="any" id="es-pmin" value="' + (S.pmin != null ? S.pmin : '') + '" placeholder="' + ph(lo, Math.floor) + '"></label>'
        + '<span aria-hidden="true">–</span>'
        + '<label><span>' + esc(t.pMax) + '</span><input type="number" inputmode="decimal" min="0" step="any" id="es-pmax" value="' + (S.pmax != null ? S.pmax : '') + '" placeholder="' + ph(hi, Math.ceil) + '"></label></div>'
        + (lo != null ? '<small class="es-precio-ay">' + esc(fmt(t.pRango, { min: money(lang, lo, mp), max: money(lang, hi, mp) })) + '</small>' : '')
        + (sinConv && !S.fx ? '<small class="es-precio-ay">' + esc(fmt(t.pNoConv, { mon: mp })) + '</small>' : '')
        + '</div></details>' + h;
    }
    $('es-fbody').innerHTML = h || '<p class="es-muted">—</p>';
    var nAct = Object.keys(S.f).reduce(function (a, k) { return a + (S.f[k] || []).length; }, 0) + (S.conOrigen && o ? 1 : 0) + (S.pmin != null ? 1 : 0) + (S.pmax != null ? 1 : 0);
    var n = $('es-fn'); if (n) { n.textContent = nAct; n.classList.toggle('is-on', nAct > 0); }
  }

  function ordenar(a) {
    var key = {
      precio: function (p) { return comparable(p.precio, p.mon); },
      gb: function (p) { var u = unitario(p); return u ? comparable(u.v, p.mon) : 1e12; },
      datos: function (p) { return -(p.tipoDatos === 'ilimitado' ? 1e6 : (p.gb || 0) * (p.tipoDatos === 'diario' ? p.dias : 1)); },
      dias: function (p) { return -p.dias; }
    }[S.orden];
    return a.slice().sort(function (x, y) { return key(x) - key(y) || comparable(x.precio, x.mon) - comparable(y.precio, y.mon); });
  }
  function ctx() { return { t: t, lang: lang, cc: S.cc, tiendas: C.tiendas, cupones: C.cupones, imgs: C.imgs, conv: convTxt, sel: S.sel }; }

  /* ── Banners de Awin, como una tarjeta más del listado ──
     Cada banner es UN nodo que se crea una vez y se mueve entre repintados: la imagen
     (cshow.php) cuenta una impresión cada vez que se pide, así que volver a crearla con cada
     filtro inflaría las impresiones. Solo se pide donde GA4 mide (no en local ni con
     ?bot=claude); ?banners=on la fuerza para revisar el diseño. Sin precios ni «gratis» al
     lado (términos de Simbye, punto 6). */
  var BAN = {}, banVer = !root['ga-disable-G-9TKZ4ER13X'] || /[?&]banners=on\b/.test(location.search);
  function banNodo(k) {
    if (BAN[k]) return BAN[k];
    var b = C.banners && C.banners[k]; if (!b) return null;
    var nom = (C.tiendas[k] || {}).nombre || k, el = document.createElement('aside');
    el.className = 'cl-card es-card es-bancard';
    el.setAttribute('aria-label', nom + ' (' + t.banEtiqueta + ')');
    el.innerHTML = '<p class="es-ban-tag">' + esc(t.banEtiqueta) + '</p><a href="' + esc(b.href) + '" target="_blank" rel="sponsored nofollow noopener" data-banner="' + esc(k) + '">'
      + (banVer ? '<img src="' + esc(b.img) + '" alt="' + esc(nom) + '" loading="lazy" decoding="async">' : '<span class="es-ban-ph">' + esc(fmt((/(^|\.)comparalo\.mx$/.test(location.hostname) && t.banBot) || t.banLocal, { tienda: nom })) + '</span>') + '</a>';
    return (BAN[k] = el);
  }
  function ponerBanners(grid, lst) {
    Object.keys(BAN).forEach(function (k) { if (BAN[k].parentNode) BAN[k].parentNode.removeChild(BAN[k]); });
    if (!lst.length || !C.banners) return;
    var provs = uniq(lst.map(function (p) { return p.t; })).filter(function (k) { return C.banners[k]; });
    // Un hueco por proveedor publicado (hoy tres: Simbye, Wanderly y EVASIM). Con dos huecos, el
    // tercer proveedor no se anunciaba nunca; el orden es el de aparición en la lista.
    var huecos = [3, 11, 19];
    provs.slice(0, huecos.length).forEach(function (k, i) {
      var n = banNodo(k); if (!n) return;
      var cards = grid.querySelectorAll('.es-card:not(.es-bancard)');
      var ref = cards[huecos[i]] || null;
      if (ref) grid.insertBefore(n, ref); else grid.appendChild(n);
    });
  }

  /* ── Tarjeta de promoción, dentro del listado ──
     Una tienda con código CONFIRMADO y `cupon.tarjeta` en tiendas.js (hoy solo Sim Local) tiene
     además de su chip en cada tarjeta una tarjeta propia en el flujo, con la misma caja que las
     demás (.cl-card .es-card). Solo sale si esa tienda tiene planes en la lista que se está
     viendo: anunciar un descuento de un proveedor que no cubre este destino sería ruido.
     El botón va al enlace RASTREADO de la creatividad oficial de Awin (cread.php con nuestro
     r=3148038), no a un enlace directo de la tienda: un clic sin tracking no paga comisión. Y no
     se le pega el ?discount=<codigo> que documenta la guía del proveedor, porque el destino de
     ese enlace lo decide Awin y no podemos comprobar que la redirección conserve la atribución:
     el código se escribe al pagar, que es lo que dice la nota. */
  var PRO = {};
  function promoNodo(k) {
    if (PRO[k]) return PRO[k];
    var pr = C.promos && C.promos[k]; if (!pr || !pr.codigo || !pr.href) return null;
    var nom = (C.tiendas[k] || {}).nombre || k, lg = (C.tiendas[k] || {}).logotipo || (C.tiendas[k] || {}).logo;
    var el = document.createElement('aside');
    el.className = 'cl-card es-card es-promocard';
    el.setAttribute('aria-label', fmt(t.promoTitulo, { pct: num(lang, pr.descuento, 0), tienda: nom }));
    el.innerHTML = '<p class="es-ban-tag">' + esc(t.promoEtiqueta) + '</p>'
      + (lg ? '<img class="es-promocard-logo" src="' + esc(lg) + '" alt="' + esc(nom) + '" loading="lazy" decoding="async">' : '<b class="es-promocard-marca">' + esc(nom) + '</b>')
      + '<h3>' + esc(fmt(t.promoTitulo, { pct: num(lang, pr.descuento, 0), tienda: nom })) + '</h3>'
      + '<p class="es-promocard-cod"><span>' + esc(t.promoCodigo) + '</span><code>' + esc(pr.codigo) + '</code>'
      + '<button type="button" data-copiar="' + esc(pr.codigo) + '">' + esc(t.promoCopiar) + '</button></p>'
      + '<p class="es-promocard-nota">' + esc(fmt(t.promoNota, { tienda: nom })) + '</p>'
      + '<a class="es-btn es-btn--marca" href="' + esc(pr.href) + '" target="_blank" rel="sponsored nofollow noopener" data-promo="' + esc(k) + '">'
      + esc(fmt(t.promoBoton, { tienda: nom })) + ' <span aria-hidden="true">&#8599;</span></a>';
    return (PRO[k] = el);
  }
  function ponerPromos(grid, lst) {
    Object.keys(PRO).forEach(function (k) { if (PRO[k].parentNode) PRO[k].parentNode.removeChild(PRO[k]); });
    if (!lst.length || !C.promos) return;
    uniq(lst.map(function (p) { return p.t; })).filter(function (k) { return C.promos[k]; }).forEach(function (k, i) {
      var n = promoNodo(k); if (!n) return;
      var cards = grid.querySelectorAll('.es-card:not(.es-bancard):not(.es-promocard)');
      var ref = cards[6 + i * 8] || null;      // arriba, pero después de ver unos planes
      if (ref) grid.insertBefore(n, ref); else grid.appendChild(n);
    });
  }

  /* Barra de viaje sobre el listado (el hueco de la fila de «Ordenar» en escritorio): los
     mismos origen, destino y «otro país» del hero, para cambiarlos sin volver arriba. Las
     opciones se copian del hero en vez de ir otra vez en el HTML (son ~200 países por lista). */
  function crearBarraViaje() {
    var bar = document.querySelector('.es-bar'), o = $('es-orig'), d = $('es-dest'), a = $('es-addsel');
    if (!bar || !o || !d || $('es-trip')) return;
    var w = document.createElement('div'); w.className = 'es-trip'; w.id = 'es-trip';
    var sel = function (src, id, lbl, cls) {
      var l = document.createElement('label'); l.className = 'es-trip-f' + (cls ? ' ' + cls : '');
      l.innerHTML = '<span>' + esc(lbl) + '</span>'; var s2 = src.cloneNode(true); s2.id = id; s2.hidden = false; s2.removeAttribute('aria-label');
      if (id === 'es-addsel-b') { s2.options[0].textContent = t.barMas; s2.setAttribute('aria-label', t.agregarPais); }
      l.appendChild(s2); return l;
    };
    w.appendChild(sel(o, 'es-orig-b', t.barDesde));
    var fl = document.createElement('span'); fl.className = 'es-trip-arr'; fl.setAttribute('aria-hidden', 'true'); fl.textContent = '→'; w.appendChild(fl);
    w.appendChild(sel(d, 'es-dest-b', t.barA));
    var ch = document.createElement('span'); ch.className = 'es-trip-chips'; ch.id = 'es-extra-b'; w.appendChild(ch);
    if (a) w.appendChild(sel(a, 'es-addsel-b', '', 'es-trip-add'));
    bar.insertBefore(w, bar.firstChild);
  }
  function pintarViaje() {
    crearBarraViaje();
    var ob = $('es-orig-b'); if (ob) ob.value = S.orig || '';
    var db = $('es-dest-b'); if (db) db.value = S.cc || '';
    var eb = $('es-extra-b'); if (eb) eb.innerHTML = S.extra.map(function (c) { return '<span class="es-chip">' + esc(paisNombre(lang, c)) + '<button type="button" data-quitar="' + c + '" aria-label="' + esc(fmt(t.quitarPais, { pais: paisNombre(lang, c) })) + '">×</button></span>'; }).join('');
    var ab = $('es-addsel-b'); if (ab) ab.parentNode.hidden = !S.cc || S.extra.length >= MAX_EXTRA;
    var ex = $('es-extra'); if (!ex) return;
    ex.innerHTML = S.extra.map(function (c) { return '<span class="es-chip">' + esc(paisNombre(lang, c)) + '<button type="button" data-quitar="' + c + '" aria-label="' + esc(fmt(t.quitarPais, { pais: paisNombre(lang, c) })) + '">×</button></span>'; }).join('')
      + (S.extra.length ? '<small>' + esc(t.viajeAyuda) + '</small>' : '');
    var add = $('es-add'); if (add) add.hidden = !S.cc || S.extra.length >= MAX_EXTRA;
    var o = $('es-orig'); if (o) o.value = S.orig || '';
  }
  function urlViaje() {
    if (!history.replaceState) return;
    var q = [];
    if (!C.cc && S.cc) q.push('d=' + S.cc);
    if (S.extra.length) q.push('v=' + S.extra.join(','));
    history.replaceState(null, '', location.pathname + (q.length ? '?' + q.join('&') : '') + location.hash);
  }

  function pintar() {
    var grid = $('es-grid');
    pintarViaje();
    if (!S.cc) { grid.innerHTML = ''; $('es-count').textContent = ''; $('es-segs').innerHTML = ''; return; }
    var nombreViaje = lista(viaje().concat(S.conOrigen && origenUtil() ? [origenUtil()] : []));
    S.vis = S.planes.filter(function (p) { return cubre(p, S.conOrigen); });
    // segmentos con planes (si el elegido no tiene, el primero que sí)
    var cuenta = {}; S.vis.forEach(function (p) { cuenta[p.seg] = (cuenta[p.seg] || 0) + 1; });
    if (!cuenta[S.seg]) S.seg = SEGS.filter(function (s) { return cuenta[s]; })[0] || 'total';
    $('es-segs').innerHTML = SEGS.filter(function (s) { return cuenta[s]; }).map(function (s) {
      return '<button type="button" role="tab" class="es-seg' + (s === S.seg ? ' is-on' : '') + '" aria-selected="' + (s === S.seg) + '" data-seg="' + s + '">' + esc(t['seg_' + s]) + ' <em>' + cuenta[s] + '</em></button>';
    }).join('');
    $('es-segayuda').textContent = cuenta[S.seg] ? t['segAyuda_' + S.seg] : '';
    pintarFiltros();
    var lst = ordenar(delSeg().filter(function (p) { return pasa(p); }));
    var total = S.vis.length;
    $('es-count').textContent = total ? (lst.length === 1 ? t.planes1 : fmt(t.planesN, { n: lst.length })) + ' ' + fmt(t.paraDestino, { pais: nombreViaje }) : '';
    var provs = uniq(S.vis.map(function (p) { return p.t; }));
    $('es-uno').textContent = provs.length === 1 ? fmt(t.soloUnProveedor, { tienda: (C.tiendas[provs[0]] || {}).nombre || provs[0] }) : '';
    if (!total) grid.innerHTML = '<p class="cl-empty es-empty">' + esc(fmt(t.sinPlanes, { pais: nombreViaje })) + '</p>';
    else if (!lst.length) grid.innerHTML = '<div class="cl-empty es-empty"><p>' + esc(t.sinFiltro) + '</p><button type="button" class="cl-f-clear" data-clear>' + esc(t.quitarFiltros) + '</button></div>';
    else { var c = ctx(); grid.innerHTML = lst.map(function (p) { return card(p, c); }).join(''); }
    ponerBanners(grid, lst);
    ponerPromos(grid, lst);
    var fxNote = '';
    if (S.fx && S.mon !== 'orig' && S.vis.some(function (p) { return p.mon !== S.mon; })) {
      var vieja = diasDesde(S.fx.fecha) > FX_VIEJA_DIAS;
      fxNote = fmt(t.fxNota, { fecha: fecha(S.fx.fecha), fuente: S.fx.fuente.nombre }) + (vieja ? ' ' + fmt(t.fxVieja, { fecha: fecha(S.fx.fecha) }) : '');
      if (S.orden === 'precio' || S.orden === 'gb') { if (uniq(lst.map(function (p) { return p.mon; })).length > 1) fxNote += ' ' + t.ordenConv; }
    } else if (!S.fx && S.mon !== 'orig') fxNote = t.fxNo;
    $('es-fx').textContent = fxNote;
    pintarDock();
  }
  function fecha(iso) { try { return new Intl.DateTimeFormat(LOC[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso)); } catch (e) { return iso; } }

  /* ── Comparación ── */
  function pintarDock() {
    var ids = Object.keys(S.sel), d = $('es-dock');
    if (!ids.length) { d.hidden = true; return; }
    d.hidden = false;
    d.innerHTML = '<div class="es-dock-in"><span class="es-dock-items">' + ids.map(function (id) { var p = S.selP[id]; return '<span class="es-dock-item">' + ((C.tiendas[p.t] || {}).logo ? '<img src="' + esc(C.tiendas[p.t].logo) + '" alt="' + esc(C.tiendas[p.t].nombre || '') + '" aria-hidden="true" width="18" height="18">' : '') + esc((C.tiendas[p.t] || {}).nombre || p.t) + ' · ' + esc(titulo(p, t, lang)) + ' <button type="button" data-cmp="' + esc(id) + '" aria-label="' + esc(t.quitar) + '">×</button></span>'; }).join('') + '</span>'
      + '<button type="button" class="es-dock-clear" data-cmpclear>' + esc(t.limpiarSel) + '</button><button type="button" class="es-dock-go" data-cmpgo' + (ids.length < 2 ? ' disabled' : '') + '>' + esc(fmt(t.compararN, { n: ids.length })) + '</button></div>';
  }
  var IC = {
    tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2"/>',
    datos: '<path d="M4 20V14M9 20V10M14 20V6M19 20V3"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    globo: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    red: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>',
    ops: '<path d="M12 2v20M5 7l7-5 7 5M7 22h10"/>',
    hot: '<circle cx="12" cy="12" r="2"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>',
    rec: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    tel: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    id: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="2.5"/><path d="M14 10h4M14 14h4"/>',
    tipo: '<path d="M4 6h16M4 12h16M4 18h10"/>'
  };
  function svg(k) { return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0B3B2A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[k] || IC.tag) + '</svg>'; }
  function corto(p) { return ((C.tiendas[p.t] || {}).nombre || p.t) + ' · ' + titulo(p, t, lang); }
  function abrirComparacion() {
    var ps = Object.keys(S.sel).map(function (id) { return S.selP[id]; });
    if (ps.length < 2) return;
    ga('compare_start', { page_section: 'esim', destino: S.cc, n: ps.length, idioma: lang });
    var tipos = uniq(ps.map(function (p) { return p.seg; })), mismoTipo = tipos.length === 1;
    var unidades = uniq(ps.map(function (p) { var u = unitario(p); return u ? u.k : 'x'; }));
    var nd = function () { return '<td class="cl-nd">' + esc(t.nd) + '</td>'; };
    // Cada fila: get → HTML de la celda (null = sin dato); score → número, más alto gana (null = no cuenta).
    var rows = [
      { ic: 'tipo', l: t.cmpTipo, get: function (p) { return esc(t['seg_' + p.seg]); } },
      { ic: 'tag', l: t.cmpPrecio, w: 'precio', get: function (p) { var c = convTxt(p.precio, p.mon); return '<b>' + esc(money(lang, p.precio, p.mon)) + '</b>' + (c ? '<small class="es-cmp-conv">' + esc(c) + '</small>' : ''); }, score: function (p) { return -comparable(p.precio, p.mon); } },
      { ic: 'calc', l: t.cmpUnit, w: 'unit', get: function (p) { var u = unitario(p); return u ? esc(fmt(u.k === 'gb' ? t.porGB : t.porDiaX, { x: money(lang, u.v, p.mon) })) : null; }, score: unidades.length === 1 && unidades[0] !== 'x' ? function (p) { var u = unitario(p); return u ? -comparable(u.v, p.mon) : null; } : null },
      { ic: 'datos', l: t.datos, w: 'datos', get: function (p) { return p.tipoDatos === 'ilimitado' ? (p.fup ? esc(fmt(t.c_fup, { gb: num(lang, p.fup.gb), periodo: p.fup.periodo === 'dia' ? t.c_fupDia : t.c_fupTotal, vel: p.fup.vel })) : null) : esc(gbTxt(t, lang, p.gb)) + (p.tipoDatos === 'diario' ? ' ' + esc(t.alDia) : ''); }, score: mismoTipo && tipos[0] !== 'ilimitado' ? function (p) { return p.gb; } : null },
      { ic: 'cal', l: t.vigencia, w: 'dias', get: function (p) { return esc(diasTxt(t, lang, p.dias)); }, score: function (p) { return p.dias; } },
      { ic: 'globo', l: t.c_cob, get: function (p) { return p.cob === 'pais' ? esc(fmt(t.c_soloPais, { pais: paisNombre(lang, p.paises[0]) })) : esc(fmt(t.c_region, { region: p.region || '', n: p.paises.length })); } },
      { ic: 'red', l: t.c_red, w: 'red', get: function (p) { return p.red ? esc(p.red) : null; }, score: function (p) { return p.red ? (/5G/.test(p.red) ? 2 : 1) : null; } },
      { ic: 'ops', l: t.c_ops, get: function (p) { return p.ops ? esc(p.ops) : null; } },
      { ic: 'hot', l: t.c_hotspot, w: 'hot', get: function (p) { return p.hotspot ? esc(t.si) : null; }, score: function (p) { return p.hotspot ? 1 : null; } },
      { ic: 'rec', l: t.c_recarga, w: 'rec', get: function (p) { return p.recarga === true ? esc(t.si) : p.recarga === false ? esc(t.no) : null; }, score: function (p) { return p.recarga === true ? 1 : p.recarga === false ? 0 : null; } },
      { ic: 'tel', l: t.c_tel, get: function (p) { return p.tel === true ? esc(t.si) : p.tel ? esc(p.tel) : p.tel === false ? esc(t.no) : null; } },
      { ic: 'id', l: t.c_kyc, w: 'kyc', get: function (p) { return p.kyc === false ? esc(t.c_kycNo) : null; }, score: function (p) { return p.kyc === false ? 1 : null; } }
    ];
    var wins = ps.map(function () { return []; }), nFilas = 0;
    var body = rows.map(function (r) {
      var vals = ps.map(function (p) { return r.get(p); });
      if (vals.every(function (v) { return v == null; })) return '';
      nFilas++;
      var sc = r.score ? ps.map(function (p) { return vals[ps.indexOf(p)] == null ? null : r.score(p); }) : ps.map(function () { return null; });
      var known = sc.filter(function (x) { return x != null; }), best = null;
      if (known.length >= 2 && Math.max.apply(null, known) > Math.min.apply(null, known)) best = Math.max.apply(null, known);
      return '<tr><td><span class="cl-row-lbl">' + svg(r.ic) + esc(r.l) + '</span></td>' + vals.map(function (v, i) {
        if (v == null) return nd();
        var win = best != null && sc[i] === best;
        if (win) wins[i].push(r);
        return '<td>' + (win ? '<span class="cl-best">' + v + '</span>' : v) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    var head = ps.map(function (p) {
      return '<th><div class="cl-th">' + badge(ctx(), p.t) + '<b>' + esc(titulo(p, t, lang)) + '</b><small class="es-cmp-n">' + esc(p.n) + '</small>'
        + botonVer(ctx(), p) + '</div></th>';
    }).join('');
    // Veredicto: hay ganador solo si un plan gana en más criterios que los demás (y al menos en 2)
    var counts = wins.map(function (w) { return w.length; }), top = Math.max.apply(null, counts);
    var W = top >= 2 && counts.filter(function (c) { return c === top; }).length === 1 ? counts.indexOf(top) : -1;
    var unir = function (a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + t.cmpY + a[a.length - 1]; };
    var porque = function (w) { return unir(w.map(function (r) { return t['w_' + r.w]; })); };
    var ticks = function (a) { return '<ul class="cl-ticks">' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; };
    var resumen = '';
    if (W >= 0) {
      resumen = '<p>' + fmt(esc(t.cmpDestaca), { x: '<b>' + esc(corto(ps[W])) + '</b>', lista: esc(porque(wins[W])) }) + '</p>';
      ps.forEach(function (p, i) { if (i !== W && wins[i].length) resumen += '<p>' + fmt(esc(t.cmpMejorEn), { x: '<b>' + esc(corto(p)) + '</b>', lista: esc(porque(wins[i])) }) + '</p>'; });
    } else if (top > 0) {
      resumen = '<p>' + esc(t.cmpNoClaro) + '</p>';
      ps.forEach(function (p, i) { if (wins[i].length) resumen += '<p>' + fmt(esc(t.cmpDestaca), { x: '<b>' + esc(corto(p)) + '</b>', lista: esc(porque(wins[i])) }) + '</p>'; });
    } else resumen = '<p>' + esc(t.cmpSinDif) + '</p>';
    var cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
    var veredicto = W >= 0
      ? '<div class="cl-winner">' + esc(t.cmpGanador) + '<b>' + esc(corto(ps[W])) + '</b></div><h4>' + esc(t.cmpDestacaPor) + '</h4>' + ticks(wins[W].map(function (r) { return cap(t['w_' + r.w]) + '.'; }))
      : '<div class="cl-winner">' + esc(t.cmpSinGanador) + '<b>' + esc(t.cmpDepende) + '</b></div>';
    ps.forEach(function (p, i) { if (i !== W && wins[i].length) veredicto += '<div class="cl-note"><h4>' + esc(fmt(t.cmpEligeSi, { x: corto(p) })) + '</h4>' + ticks(wins[i].map(function (r) { return cap(t['k_' + r.w]) + '.'; })) + '</div>'; });
    if (W >= 0) veredicto += '<div class="cl-note"><h4>' + esc(fmt(t.cmpEligeSi, { x: corto(ps[W]) })) + '</h4>' + ticks(wins[W].map(function (r) { return cap(t['k_' + r.w]) + '.'; })) + '</div>';
    var logo = '<img src="/logopng.png" alt="">', pais = lista(viaje());
    var v = $('cl-cmp-view');
    v.innerHTML = '<div class="cl-cmp-back"><button type="button" data-cmpclose>' + '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg> ' + esc(t.cmpVolver) + '</button><span></span>' + logo + '<b>comparalo<i>.mx</i></b></div>'
      + '<div class="cl-cmp-hero"><div class="cl-cmp-hero-in"><div><p class="cl-cmp-crumb">Compáralo eSIM › ' + esc(pais) + '</p><h2>' + esc(fmt(t.cmpH, { pais: pais })) + '</h2><p class="vs">' + ps.map(function (p) { return esc(corto(p)); }).join(' <b>vs</b> ') + '</p></div>'
      + '<div class="cl-cmp-art es-cmp-art">' + ps.map(function (p) { return '<span class="es-cmp-pill">' + marca(ctx(), p.t, 'es-pmarca') + '<small>' + esc(titulo(p, t, lang)) + '</small></span>'; }).join('<em>VS</em>') + '</div></div></div>'
      + '<div class="cl-cmp-body">'
      + '<div class="cl-panel"><h3>' + esc(t.cmpResumen) + '</h3><div class="cl-note"><h4>' + logo + esc(t.cmpConviene) + '</h4>' + resumen + '</div>'
      + ticks([fmt(t.cmpT1, { n: nFilas }), t.cmpT2, t.cmpT3, t.cmpT4]) + '</div>'
      + '<div class="cl-cmp-mid">' + (mismoTipo ? '' : '<p class="es-cmp-aviso">' + esc(t.cmpAviso) + '</p>')
      + '<div class="cl-table-wrap"><table class="cl-table es-cmp-table"><thead><tr><th>' + esc(t.cmpCaract) + '</th>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>'
      + '<p class="cl-cmp-foot">' + esc(t.cmpFoot) + '</p></div>'
      + '<div class="cl-panel cl-verdict"><h3>' + logo + esc(t.cmpVeredicto) + '</h3>' + veredicto + '</div>'
      + '</div>';
    v.classList.add('is-on'); v.scrollTop = 0; document.body.classList.add('es-noscroll');
    if (location.hash !== '#comparativa') { try { history.pushState({ esCmp: 1 }, '', '#comparativa'); } catch (e) {} }
    var x = v.querySelector('[data-cmpclose]'); if (x) x.focus();
  }
  function cerrarComparacion(desdePop) {
    var v = $('cl-cmp-view'); if (!v || !v.classList.contains('is-on')) return;
    v.classList.remove('is-on'); v.innerHTML = ''; document.body.classList.remove('es-noscroll');
    if (!desdePop && location.hash === '#comparativa') { try { history.back(); } catch (e) {} }
  }
  window.addEventListener('popstate', function () { if (location.hash !== '#comparativa') cerrarComparacion(true); });

  /* ── Datos ── */
  function cargar(cc) {
    S.cc = cc; S.planes = []; S.f = {}; S.pmin = S.pmax = null;
    S.extra = S.extra.filter(function (x) { return x !== cc; });
    if (!cc) { pintar(); return; }
    put('cmx-esim-destino', cc);
    $('es-grid').setAttribute('aria-busy', 'true');
    var ssr = $('es-grid').getAttribute('data-ssr') === cc;
    if (!ssr) $('es-grid').innerHTML = '<p class="es-muted">' + esc(t.cargando) + '</p>';
    fetch(C.datos + 'planes/' + cc + '.json').then(function (r) { if (r.status === 404) return { planes: [] }; if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { S.planes = j.planes || []; $('es-grid').removeAttribute('data-ssr'); pintar(); })
      .catch(function () { $('es-grid').innerHTML = '<p class="cl-empty es-empty">' + esc(t.errorCarga) + '</p>'; })
      .then(function () { $('es-grid').removeAttribute('aria-busy'); });
    var pg = C.paginas && C.paginas[cc], link = $('es-dlink');
    if (link) { if (pg && pg !== location.pathname) { link.href = pg; link.textContent = fmt(t.verPagina, { pais: paisNombre(lang, cc) }); link.hidden = false; } else link.hidden = true; }
  }

  /* ── Eventos ── */
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.id === 'es-dest') {
      var cc = el.value.toUpperCase();
      ga('esim_destino', { destino: cc, idioma: lang, page_section: 'esim' });
      // En una página de destino, otro país lleva a SU página (o al comparador con ?d=).
      if (C.cc && cc !== C.cc) { location.href = (C.paginas[cc] || (C.hub + '?d=' + cc)) + (S.extra.length ? (C.paginas[cc] ? '?' : '&') + 'v=' + S.extra.filter(function (x) { return x !== cc; }).join(',') : ''); return; }
      cargar(cc || null); urlViaje(); return;
    }
    if (el.id === 'es-orig') {
      var mA = monPrecio(); S.orig = el.value || null; put('cmx-esim-origen', S.orig || '');
      if (!get('cmx-esim-moneda') && MON_REGION[S.orig]) { S.mon = MON_REGION[S.orig]; var ms = $('es-moneda'); if (ms && [].some.call(ms.options, function (o) { return o.value === S.mon; })) ms.value = S.mon; }
      var mD = monPrecio(); if (mA !== mD) ['pmin', 'pmax'].forEach(function (k) { if (S[k] != null) { var c = convA(S[k], mA, mD); S[k] = c == null ? null : Math.round(c * 100) / 100; } });
      ga('esim_origen', { origen: S.orig || 'ninguno', destino: S.cc, idioma: lang, page_section: 'esim' });
      pintar(); return;
    }
    if (el.id === 'es-addsel') {
      var nc = el.value; el.value = ''; el.hidden = true;
      if (nc && nc !== S.cc && S.extra.indexOf(nc) < 0 && S.extra.length < MAX_EXTRA) { S.extra.push(nc); ga('esim_viaje', { destino: S.cc, otro: nc, paises: S.extra.length + 1, page_section: 'esim' }); urlViaje(); pintar(); }
      return;
    }
    if (el.id === 'es-conorig') { S.conOrigen = el.checked; ga('esim_filtro', { filtro: 'con_origen', valor: 'si', activo: el.checked, destino: S.cc, idioma: lang, page_section: 'esim' }); pintar(); return; }
    if (el.id === 'es-pmin' || el.id === 'es-pmax') {
      var v = parseFloat(String(el.value).replace(',', '.')), k2 = el.id === 'es-pmin' ? 'pmin' : 'pmax';
      S[k2] = isFinite(v) && v >= 0 ? v : null;
      if (S.pmin != null && S.pmax != null && S.pmin > S.pmax) { var tmp = S.pmin; S.pmin = S.pmax; S.pmax = tmp; }
      ga('esim_precio', { minimo: S.pmin, maximo: S.pmax, moneda: monPrecio(), destino: S.cc, page_section: 'esim' });
      pintar(); var f = $(el.id); if (f) f.focus(); return;
    }
    // La barra de viaje sobre el listado es un espejo del hero: reenvía al control de arriba.
    if (el.id === 'es-orig-b' || el.id === 'es-dest-b' || el.id === 'es-addsel-b') {
      var dst = $(el.id.slice(0, -2)); var val = el.value; if (el.id === 'es-addsel-b') el.value = '';
      dst.value = val; dst.dispatchEvent(new Event('change', { bubbles: true })); return;
    }
    if (el.matches && el.matches('input[data-f]')) {
      var k = el.getAttribute('data-f'), a = S.f[k] || (S.f[k] = []), i = a.indexOf(el.value);
      if (el.checked && i < 0) a.push(el.value); if (!el.checked && i >= 0) a.splice(i, 1);
      ga('esim_filtro', { filtro: k, valor: el.value, activo: el.checked, destino: S.cc, idioma: lang, page_section: 'esim' });
      pintar(); return;
    }
    if (el.id === 'es-orden') { S.orden = el.value; ga('esim_orden', { orden: S.orden, destino: S.cc, idioma: lang, page_section: 'esim' }); pintar(); return; }
    if (el.id === 'es-moneda') { var mAntes = monPrecio(); S.mon = el.value; var mDesp = monPrecio(); ['pmin', 'pmax'].forEach(function (k) { if (S[k] != null) { var c = convA(S[k], mAntes, mDesp); S[k] = c == null ? null : Math.round(c * 100) / 100; } }); put('cmx-esim-moneda', S.mon); ga('esim_moneda', { moneda: S.mon, page_section: 'esim' }); pintar(); }
  });
  function alternarSel(id) {
    var p, accion;
    if (S.sel[id]) { p = S.selP[id]; delete S.sel[id]; delete S.selP[id]; accion = 'quitar'; }
    else {
      if (Object.keys(S.sel).length >= MAX_CMP) { alerta(t.maxComparar); ga('esim_seleccionar', { accion: 'tope', n: MAX_CMP, destino: S.cc, idioma: lang, page_section: 'esim' }); return; }
      p = S.planes.filter(function (x) { return x.id === id; })[0]; if (!p) return;
      S.sel[id] = true; S.selP[id] = p; accion = 'agregar';
    }
    ga('esim_seleccionar', { accion: accion, platform: p ? p.t : '', product_name: p ? p.n : '', price: p ? p.precio : undefined, currency: p ? p.mon : undefined, n: Object.keys(S.sel).length, destino: S.cc, idioma: lang, page_section: 'esim' });
    pintar();
  }
  document.addEventListener('click', function (e) {
    if (e.target.id === 'es-fx') { e.target.classList.toggle('is-open'); return; }
    // Un clic en cualquier parte de la tarjeta la elige para comparar, menos en lo que ya hace
    // otra cosa: el botón «Ver en», el de comparar y los desplegables (países, términos).
    var tarjeta = e.target.closest && e.target.closest('#es-grid .es-card[data-id]');
    if (tarjeta && !e.target.closest('a,button,summary,details,input,select,label')) { alternarSel(tarjeta.getAttribute('data-id')); return; }
    var el = e.target.closest ? e.target.closest('[data-seg],[data-cmp],[data-cmpgo],[data-cmpclose],[data-cmpclear],[data-clear],[data-go],[data-banner],[data-promo],[data-copiar],[data-dest],[data-quitar],#es-add,#es-fopen,#es-fclose,#es-fback') : null;
    if (!el) return;
    if (el.hasAttribute('data-seg')) { S.seg = el.getAttribute('data-seg'); ga('esim_tipo', { tipo: S.seg, destino: S.cc, idioma: lang, page_section: 'esim' }); pintar(); return; }
    if (el.hasAttribute('data-dest')) { e.preventDefault(); var s = $('es-dest'); s.value = el.getAttribute('data-dest'); s.dispatchEvent(new Event('change', { bubbles: true })); $('es-app').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (el.id === 'es-add') { var as = $('es-addsel'); as.hidden = false; el.hidden = true; as.focus(); return; }
    if (el.hasAttribute('data-quitar')) { var q = el.getAttribute('data-quitar'); ga('esim_quitar_pais', { destino: S.cc, otro: q, paises: S.extra.length, page_section: 'esim' }); S.extra = S.extra.filter(function (x) { return x !== q; }); urlViaje(); pintar(); return; }
    if (el.hasAttribute('data-cmp')) { alternarSel(el.getAttribute('data-cmp')); return; }
    if (el.hasAttribute('data-cmpgo')) { abrirComparacion(); return; }
    if (el.hasAttribute('data-cmpclose')) { cerrarComparacion(); return; }
    if (el.hasAttribute('data-cmpclear')) { ga('esim_comparar_limpiar', { n: Object.keys(S.sel).length, destino: S.cc, idioma: lang, page_section: 'esim' }); S.sel = {}; S.selP = {}; pintar(); return; }
    if (el.hasAttribute('data-clear')) { ga('esim_filtros_limpiar', { destino: S.cc, idioma: lang, page_section: 'esim' }); S.f = {}; S.conOrigen = false; S.pmin = S.pmax = null; pintar(); return; }
    if (el.hasAttribute('data-go')) {
      var pid = el.getAttribute('data-go'), pl = S.selP[pid] || S.planes.filter(function (x) { return x.id === pid; })[0];
      /* Antes de que carguen los planes (o si su carga falla) el botón es el del HTML
         estático y no está en S.planes: el clic se iba sin evento. Lo que sí trae el botón
         es la tienda (`data-go="evasim:…"`), así que se manda con eso y sin precio. */
      if (!pl) { ga('affiliate_click_esim', { platform: pid.split(':')[0], destino: S.cc, idioma: lang, page_section: 'esim', sin_datos: true }); return; }
      ga('affiliate_click_esim', { platform: pl.t, product_name: pl.n, price: pl.precio, currency: pl.mon, destino: S.cc, idioma: lang, page_section: $('cl-cmp-view').classList.contains('is-on') ? 'esim_comparativa' : 'esim' });
      return;
    }
    // Banner de Awin: mismo evento que el botón de un plan, con page_section propia para
    // distinguir en GA4 si el clic vino del banner o de una tarjeta.
    if (el.hasAttribute('data-banner')) { ga('affiliate_click_esim', { platform: el.getAttribute('data-banner'), destino: S.cc, idioma: lang, page_section: 'esim_banner' }); return; }
    // Tarjeta de promoción: el mismo evento, con su propia page_section.
    if (el.hasAttribute('data-promo')) { ga('affiliate_click_esim', { platform: el.getAttribute('data-promo'), destino: S.cc, idioma: lang, page_section: 'esim_promo' }); return; }
    if (el.hasAttribute('data-copiar')) {
      var cod = el.getAttribute('data-copiar');
      try { navigator.clipboard.writeText(cod); } catch (err) {}
      el.textContent = t.promoCopiado; setTimeout(function () { el.textContent = t.promoCopiar; }, 1800);
      ga('esim_cupon_copiar', { codigo: cod, destino: S.cc, idioma: lang });
      return;
    }
    if (el.id === 'es-fopen') { ga('esim_filtros_abrir', { destino: S.cc, idioma: lang, page_section: 'esim' }); $('es-filters').classList.add('is-open'); $('es-fback').classList.add('is-on'); return; }
    if (el.id === 'es-fclose' || el.id === 'es-fback') { $('es-filters').classList.remove('is-open'); $('es-fback').classList.remove('is-on'); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('cl-cmp-view').classList.contains('is-on')) cerrarComparacion(); });
  var tAl;
  function alerta(msg) { var a = $('es-toast'); a.textContent = msg; a.hidden = false; clearTimeout(tAl); tAl = setTimeout(function () { a.hidden = true; }, 2600); }

  /* ── Arranque ── */
  var monSel = $('es-moneda'), ordSel = $('es-orden');
  if (ordSel) ordSel.value = S.orden;
  fetch(C.datos + 'tipos-cambio.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (fx) {
    if (fx && fx.fecha && diasDesde(fx.fecha) <= FX_CADUCA_DIAS) S.fx = fx;
    if (monSel) {
      var ofr = S.fx ? S.fx.ofrecidas : [];
      monSel.innerHTML = '<option value="orig">' + esc(t.soloOriginal) + '</option>' + ofr.map(function (m) { return '<option value="' + m + '">' + m + '</option>'; }).join('');
      if (S.mon !== 'orig' && ofr.indexOf(S.mon) < 0) S.mon = ofr.indexOf(C.monedaDefecto) >= 0 ? C.monedaDefecto : 'orig';
      monSel.value = S.mon; monSel.disabled = !S.fx;
    }
    var sel = $('es-dest'); if (sel && S.cc) sel.value = S.cc;
    cargar(S.cc);
  });
})(typeof window !== 'undefined' ? window : this);
