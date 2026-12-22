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
  function paisNombre(lang, cc) { try { return new Intl.DisplayNames([LOC[lang] || lang], { type: 'region' }).of(cc); } catch (e) { return cc; } }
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
  function badge(c, tienda) {
    var tt = (c.tiendas && c.tiendas[tienda]) || {};
    return tt.logo ? '<img class="es-logo" src="' + esc(tt.logo) + '" alt="' + esc(tt.nombre || tienda) + '" height="20">'
      : '<span class="es-prov es-prov--' + esc(tienda) + '">' + esc(tt.nombre || tienda) + '</span>';
  }
  function li(k, v, cls) { return '<li' + (cls ? ' class="' + cls + '"' : '') + '><span>' + esc(k) + '</span><b>' + v + '</b></li>'; }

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
    if (p.tel) specs += li(t.c_tel, esc(p.tel));
    if (p.kyc === false) specs += li(t.c_kyc, esc(t.c_kycNo));
    var tienda = (c.tiendas && c.tiendas[p.t] && c.tiendas[p.t].nombre) || p.t;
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
      + '<ul class="es-specs">' + specs + '</ul>' + promo
      + '<div class="cl-price es-price"><div class="es-price-row"><strong>' + esc(money(lang, p.precio, p.mon)) + '</strong>' + unit + '</div>'
      + '<span class="es-conv">' + (conv ? esc(conv) : '') + '</span>'
      + '<a class="es-btn" href="' + esc(p.link) + '" target="_blank" rel="sponsored nofollow noopener" data-go="' + esc(p.id) + '">' + esc(fmt(t.ver, { tienda: tienda })) + ' <span aria-hidden="true">&#8599;</span></a>'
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
  var S = { cc: C.cc || null, seg: 'total', f: {}, orden: 'precio', planes: [], sel: {}, selP: {}, mon: null, fx: null };
  var defMon = (function () {
    var l = (navigator.language || '').toUpperCase();
    var porRegion = { GB: 'GBP', CA: 'CAD', CH: 'CHF', AU: 'AUD', BR: 'BRL', MX: 'MXN', US: 'USD', JP: 'JPY', AT: 'EUR', DE: 'EUR' };
    var reg = (l.split('-')[1] || '');
    return porRegion[reg] || C.monedaDefecto;
  })();
  S.mon = get('cmx-esim-moneda') || defMon;
  if (!S.cc) { var m = location.search.match(/[?&]d=([A-Za-z]{2})\b/); S.cc = m ? m[1].toUpperCase() : (get('cmx-esim-destino') || C.ccDefecto || null); }

  function diasDesde(iso) { return Math.floor((Date.now() - Date.parse(iso + 'T12:00:00Z')) / 864e5); }
  function convertir(n, de) {
    if (!S.fx || S.mon === 'orig' || de === S.mon) return null;
    var r = S.fx.tasas, b = S.fx.base;
    if (!r[de] && de !== b) return null; if (!r[S.mon] && S.mon !== b) return null;
    var enBase = de === b ? n : n / r[de];
    return enBase * (S.mon === b ? 1 : r[S.mon]);
  }
  function convTxt(n, de) { if (!(n > 0)) return null; var v = convertir(n, de); return v == null ? null : '≈ ' + money(lang, v, S.mon); }
  /** Valor comparable para ordenar: en la moneda base del tipo de cambio; sin tasas, el número crudo. */
  function comparable(n, de) { if (!S.fx) return n; var r = S.fx.tasas; return de === S.fx.base ? n : (r[de] ? n / r[de] : n); }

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
    for (var i = 0; i < GRUPOS.length; i++) {
      var g = GRUPOS[i], vs = S.f[g.k];
      if (g.k === salvo || !vs || !vs.length) continue;
      if (g.solo && g.solo.indexOf(S.seg) < 0) continue;
      var ok = g.todos ? vs.every(function (v) { return g.test(p, v); }) : vs.some(function (v) { return g.test(p, v); });
      if (!ok) return false;
    }
    return true;
  }
  function delSeg() { return S.planes.filter(function (p) { return p.seg === S.seg; }); }

  function pintarFiltros() {
    var base = delSeg(), h = '';
    GRUPOS.forEach(function (g) {
      if (g.solo && g.solo.indexOf(S.seg) < 0) return;
      var ops = g.ops(base), body = '', vis = 0;
      ops.forEach(function (o) {
        var n = base.filter(function (p) { return pasa(p, g.todos ? null : g.k) && g.test(p, o[0]); }).length;
        var on = (S.f[g.k] || []).indexOf(o[0]) >= 0;
        if (!n && !on) return; vis++;
        body += '<label class="cl-f-opt' + (n ? '' : ' is-zero') + '"><input type="checkbox" data-f="' + g.k + '" value="' + esc(o[0]) + '"' + (on ? ' checked' : '') + '> ' + esc(o[1]) + ' <em>(' + n + ')</em></label>';
      });
      if (vis) h += '<details class="cl-f-group" open><summary>' + esc(t[g.titulo]) + '</summary><div class="cl-f-body">' + body + '</div></details>';
    });
    $('es-fbody').innerHTML = h || '<p class="es-muted">—</p>';
    var nAct = Object.keys(S.f).reduce(function (a, k) { return a + (S.f[k] || []).length; }, 0);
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
  function ctx() { return { t: t, lang: lang, cc: S.cc, tiendas: C.tiendas, conv: convTxt, sel: S.sel }; }

  function pintar() {
    var grid = $('es-grid');
    if (!S.cc) { grid.innerHTML = ''; $('es-count').textContent = ''; $('es-segs').innerHTML = ''; return; }
    var pais = paisNombre(lang, S.cc);
    // segmentos con planes (si el elegido no tiene, el primero que sí)
    var cuenta = {}; S.planes.forEach(function (p) { cuenta[p.seg] = (cuenta[p.seg] || 0) + 1; });
    if (!cuenta[S.seg]) S.seg = SEGS.filter(function (s) { return cuenta[s]; })[0] || 'total';
    $('es-segs').innerHTML = SEGS.filter(function (s) { return cuenta[s]; }).map(function (s) {
      return '<button type="button" role="tab" class="es-seg' + (s === S.seg ? ' is-on' : '') + '" aria-selected="' + (s === S.seg) + '" data-seg="' + s + '">' + esc(t['seg_' + s]) + ' <em>' + cuenta[s] + '</em></button>';
    }).join('');
    $('es-segayuda').textContent = cuenta[S.seg] ? t['segAyuda_' + S.seg] : '';
    pintarFiltros();
    var lista = ordenar(delSeg().filter(function (p) { return pasa(p); }));
    var total = S.planes.length;
    $('es-count').textContent = total ? (lista.length === 1 ? t.planes1 : fmt(t.planesN, { n: lista.length })) + ' ' + fmt(t.paraDestino, { pais: pais }) : '';
    var provs = uniq(S.planes.map(function (p) { return p.t; }));
    $('es-uno').textContent = provs.length === 1 ? fmt(t.soloUnProveedor, { tienda: (C.tiendas[provs[0]] || {}).nombre || provs[0] }) : '';
    if (!total) grid.innerHTML = '<p class="cl-empty es-empty">' + esc(fmt(t.sinPlanes, { pais: pais })) + '</p>';
    else if (!lista.length) grid.innerHTML = '<div class="cl-empty es-empty"><p>' + esc(t.sinFiltro) + '</p><button type="button" class="cl-f-clear" data-clear>' + esc(t.quitarFiltros) + '</button></div>';
    else { var c = ctx(); grid.innerHTML = lista.map(function (p) { return card(p, c); }).join(''); }
    var fxNote = '';
    if (S.fx && S.mon !== 'orig' && S.planes.some(function (p) { return p.mon !== S.mon; })) {
      var vieja = diasDesde(S.fx.fecha) > FX_VIEJA_DIAS;
      fxNote = fmt(t.fxNota, { fecha: fecha(S.fx.fecha), fuente: S.fx.fuente.nombre }) + (vieja ? ' ' + fmt(t.fxVieja, { fecha: fecha(S.fx.fecha) }) : '');
      if (S.orden === 'precio' || S.orden === 'gb') { if (uniq(lista.map(function (p) { return p.mon; })).length > 1) fxNote += ' ' + t.ordenConv; }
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
    d.innerHTML = '<div class="es-dock-in"><span class="es-dock-items">' + ids.map(function (id) { var p = S.selP[id]; return '<span class="es-dock-item">' + esc((C.tiendas[p.t] || {}).nombre || p.t) + ' · ' + esc(titulo(p, t, lang)) + ' <button type="button" data-cmp="' + esc(id) + '" aria-label="' + esc(t.quitar) + '">×</button></span>'; }).join('') + '</span>'
      + '<button type="button" class="es-dock-clear" data-cmpclear>' + esc(t.limpiarSel) + '</button><button type="button" class="es-dock-go" data-cmpgo' + (ids.length < 2 ? ' disabled' : '') + '>' + esc(fmt(t.compararN, { n: ids.length })) + '</button></div>';
  }
  function abrirComparacion() {
    var ps = Object.keys(S.sel).map(function (id) { return S.selP[id]; });
    if (ps.length < 2) return;
    ga('compare_start', { page_section: 'esim', destino: S.cc, n: ps.length, idioma: lang });
    var tipos = uniq(ps.map(function (p) { return p.seg; }));
    var nd = '<i class="es-nd">' + esc(t.nd) + '</i>';
    function fila(lbl, f) { return '<tr><th scope="row">' + esc(lbl) + '</th>' + ps.map(function (p) { return '<td>' + f(p) + '</td>'; }).join('') + '</tr>'; }
    var h = '<div class="es-cmp-box" role="dialog" aria-modal="true" aria-labelledby="es-cmp-h"><div class="es-cmp-hd"><h2 id="es-cmp-h">' + esc(t.cmpTitulo) + '</h2><button type="button" data-cmpclose aria-label="' + esc(t.cerrar) + '">×</button></div>'
      + (tipos.length > 1 ? '<p class="es-cmp-aviso">' + esc(t.cmpAviso) + '</p>' : '')
      + '<div class="es-cmp-scroll"><table class="es-cmp-tbl"><thead><tr><th></th>' + ps.map(function (p) { return '<th scope="col">' + badge(ctx(), p.t) + '<span>' + esc(titulo(p, t, lang)) + '</span></th>'; }).join('') + '</tr></thead><tbody>'
      + fila(t.cmpTipo, function (p) { return esc(t['seg_' + p.seg]); })
      + fila(t.cmpPlan, function (p) { return esc(p.n); })
      + fila(t.cmpPrecio, function (p) { return '<b>' + esc(money(lang, p.precio, p.mon)) + '</b>'; })
      + fila(t.cmpConv, function (p) { var c = convTxt(p.precio, p.mon); return c ? esc(c) : '—'; })
      + fila(t.cmpUnit, function (p) { var u = unitario(p); return u ? esc(fmt(u.k === 'gb' ? t.porGB : t.porDiaX, { x: money(lang, u.v, p.mon) })) : '—'; })
      + fila(t.datos, function (p) { return p.tipoDatos === 'ilimitado' ? (p.fup ? esc(fmt(t.c_fup, { gb: num(lang, p.fup.gb), periodo: p.fup.periodo === 'dia' ? t.c_fupDia : t.c_fupTotal, vel: p.fup.vel })) : nd) : esc(gbTxt(t, lang, p.gb)) + (p.tipoDatos === 'diario' ? ' ' + esc(t.alDia) : ''); })
      + fila(t.vigencia, function (p) { return esc(diasTxt(t, lang, p.dias)); })
      + fila(t.c_cob, function (p) { return p.cob === 'pais' ? esc(fmt(t.c_soloPais, { pais: paisNombre(lang, p.paises[0]) })) : esc(fmt(t.c_region, { region: p.region || '', n: p.paises.length })); })
      + fila(t.c_red, function (p) { return p.red ? esc(p.red) : nd; })
      + fila(t.c_ops, function (p) { return p.ops ? esc(p.ops) : nd; })
      + fila(t.c_hotspot, function (p) { return p.hotspot ? esc(t.si) : nd; })
      + fila(t.c_recarga, function (p) { return p.recarga === true ? esc(t.si) : p.recarga === false ? esc(t.no) : nd; })
      + fila(t.c_tel, function (p) { return p.tel ? esc(p.tel) : p.tel === false ? esc(t.no) : nd; })
      + '<tr><th></th>' + ps.map(function (p) { return '<td><a class="es-btn" href="' + esc(p.link) + '" target="_blank" rel="sponsored nofollow noopener" data-go="' + esc(p.id) + '">' + esc(fmt(t.ver, { tienda: (C.tiendas[p.t] || {}).nombre || p.t })) + ' ↗</a></td>'; }).join('') + '</tr>'
      + '</tbody></table></div></div>';
    var m = $('es-cmp'); m.innerHTML = h; m.hidden = false; document.body.classList.add('es-noscroll');
    var x = m.querySelector('[data-cmpclose]'); if (x) x.focus();
  }
  function cerrarComparacion() { var m = $('es-cmp'); m.hidden = true; m.innerHTML = ''; document.body.classList.remove('es-noscroll'); }

  /* ── Datos ── */
  function cargar(cc) {
    S.cc = cc; S.planes = []; S.f = {};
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
      if (C.cc && cc !== C.cc) { location.href = (C.paginas[cc] || (C.hub + '?d=' + cc)); return; }
      if (!C.cc && history.replaceState) history.replaceState(null, '', C.hub + (cc ? '?d=' + cc : ''));
      cargar(cc || null); return;
    }
    if (el.matches && el.matches('input[data-f]')) {
      var k = el.getAttribute('data-f'), a = S.f[k] || (S.f[k] = []), i = a.indexOf(el.value);
      if (el.checked && i < 0) a.push(el.value); if (!el.checked && i >= 0) a.splice(i, 1);
      pintar(); return;
    }
    if (el.id === 'es-orden') { S.orden = el.value; pintar(); return; }
    if (el.id === 'es-moneda') { S.mon = el.value; put('cmx-esim-moneda', S.mon); ga('esim_moneda', { moneda: S.mon, page_section: 'esim' }); pintar(); }
  });
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-seg],[data-cmp],[data-cmpgo],[data-cmpclose],[data-cmpclear],[data-clear],[data-go],[data-dest],#es-fopen,#es-fclose,#es-fback') : null;
    if (!el) return;
    if (el.hasAttribute('data-seg')) { S.seg = el.getAttribute('data-seg'); pintar(); return; }
    if (el.hasAttribute('data-dest')) { e.preventDefault(); var s = $('es-dest'); s.value = el.getAttribute('data-dest'); s.dispatchEvent(new Event('change', { bubbles: true })); $('es-app').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (el.hasAttribute('data-cmp')) {
      var id = el.getAttribute('data-cmp');
      if (S.sel[id]) { delete S.sel[id]; delete S.selP[id]; }
      else {
        if (Object.keys(S.sel).length >= MAX_CMP) { alerta(t.maxComparar); return; }
        var p = S.planes.filter(function (x) { return x.id === id; })[0]; if (!p) return;
        S.sel[id] = true; S.selP[id] = p;
      }
      pintar(); return;
    }
    if (el.hasAttribute('data-cmpgo')) { abrirComparacion(); return; }
    if (el.hasAttribute('data-cmpclose')) { cerrarComparacion(); return; }
    if (el.hasAttribute('data-cmpclear')) { S.sel = {}; S.selP = {}; pintar(); return; }
    if (el.hasAttribute('data-clear')) { S.f = {}; pintar(); return; }
    if (el.hasAttribute('data-go')) {
      var pid = el.getAttribute('data-go'), pl = S.selP[pid] || S.planes.filter(function (x) { return x.id === pid; })[0];
      if (pl) ga('affiliate_click_esim', { platform: pl.t, product_name: pl.n, price: pl.precio, currency: pl.mon, destino: S.cc, idioma: lang, page_section: 'esim' });
      return;
    }
    if (el.id === 'es-fopen') { $('es-filters').classList.add('is-open'); $('es-fback').classList.add('is-on'); return; }
    if (el.id === 'es-fclose' || el.id === 'es-fback') { $('es-filters').classList.remove('is-open'); $('es-fback').classList.remove('is-on'); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('es-cmp').hidden) cerrarComparacion(); });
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
