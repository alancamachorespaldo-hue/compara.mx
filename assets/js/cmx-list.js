/* comparalo.mx — motor de la plantilla de listado (rediseño nov-2026).
   Filtros con contador, chips activos, tarjetas con selección, favoritos, dock de comparación y
   comparativa completa con veredicto. Cada página lo configura con CmxList.init({...}) y sus propios
   datos; aquí no hay nada específico de una categoría.
   Reglas: solo Mercado Libre (sin precios ni botones de Amazon) y ningún dato inventado: lo que no
   está en el producto no se muestra, y el veredicto solo declara ganador con evidencia. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (n) { return '$' + Math.round(n).toLocaleString('es-MX') + ' MXN'; };
  var ga = function (name, params) { if (typeof window.gtag === 'function') { try { window.gtag('event', name, params || {}); } catch (e) {} } };
  var svg = function (d, n, sw) { return '<svg width="' + (n || 16) + '" height="' + (n || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (sw || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var IC = {
    screen: '<rect x="2" y="4" width="20" height="13" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
    battery: '<rect x="2" y="7" width="17" height="10" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/><rect x="5" y="10" width="6" height="4" fill="currentColor" stroke="none"/>',
    gps: '<path d="M21 10c0 7-9 12-9 12s-9-5-9-12a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    nfc: '<path d="M5 12a7 7 0 0 1 7-7"/><path d="M8.5 12A3.5 3.5 0 0 1 12 8.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><path d="M19 12a7 7 0 0 1-7 7"/><path d="M15.5 12a3.5 3.5 0 0 1-3.5 3.5"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>',
    spark: '<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/>',
    tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.2" fill="currentColor"/>',
    star: '<polygon fill="#F5B301" stroke="#E09F00" points="12 2 15.1 8.6 22 9.3 16.8 14 18.2 21 12 17.5 5.8 21 7.2 14 2 9.3 8.9 8.6 12 2"/>',
    cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
    arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>',
    up: '<polyline points="6 15 12 9 18 15"/>',
    back: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="11 6 5 12 11 18"/>',
    filter: '<polygon points="22 3 2 3 10 12.5 10 19 14 21 14 12.5 22 3"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/>',
    chart: '<line x1="3" y1="21" x2="21" y2="21"/><rect x="5" y="12" width="3.5" height="7"/><rect x="10.2" y="7" width="3.5" height="12"/><rect x="15.4" y="14" width="3.5" height="5"/>',
    chev: '<polyline points="6 9 12 15 18 9"/>',
    baja: '<polyline points="3 7 9.5 13.5 13.5 9.5 21 17"/><polyline points="21 11 21 17 15 17"/>',
    mail: '<path d="M3 7l9 6 9-6"/><rect x="3" y="5" width="18" height="14" rx="2"/>',
    check: '<polyline points="4 12.5 9.5 18 20 6"/>',
    sliders: '<line x1="3" y1="7" x2="21" y2="7"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="17" x2="21" y2="17"/><circle cx="8" cy="7" r="2.6" fill="currentColor"/><circle cx="16" cy="12" r="2.6" fill="currentColor"/><circle cx="10" cy="17" r="2.6" fill="currentColor"/>'
  };
  /* Frase secundaria del botón de filtros, por categoría. La mayoría se arma sola con
     el nombre singular (cfg.noun.one → "Encuentra tu cafetera ideal"); aquí solo viven
     las excepciones de concordancia (plural tantum, etc.). Una categoría nueva no necesita
     tocar esto: cae en el valor derivado, o en "Encuentra tu producto ideal" si no hay noun. */
  var CTA_FRASE = {
    tecnologia_audifonos: 'Encuentra tus audífonos ideales'
  };
  var ML_IC = '<img class="cl-ml-ic" src="/logomercado-ic.png" alt="">';
    var TEMU_COD = 'alw469626';
    var TEMU_IC = '<img class="cl-temu-logo" src="/assets/img/tiendas/temu.png" alt="" width="25" height="22">';
  /* Tiendas de la propia marca. Comparten lugar en la tarjeta: un producto nunca está en las dos. */
  var MARCA_IC = {
    honor: '<img class="cl-honor-ic" src="/assets/img/tiendas/honor.svg" alt="HONOR">',
    xiaomi: '<img class="cl-honor-ic cl-xiaomi-ic" src="/assets/img/tiendas/xiaomi.jpg" alt="Xiaomi">',
    lentesworld: '<img class="cl-honor-ic cl-lw-ic" src="/assets/img/tiendas/lentesworld.svg" alt="LentesWorld">'
  };
  /* GUÍAS DE AMAZON DENTRO DEL LISTADO (24-dic-2026). Una ficha por guía, entre los productos, que
     lleva a la guía y no a Amazon: ahí están los botones de cada producto y su aviso. No es un
     producto, así que no cuenta en «N modelos», no se compara y no lleva precio. Sale solo con la
     lista completa: con un filtro puesto sería algo que la persona no pidió.
     La clave es `cfg.section`. Guía nueva = una línea aquí; `check-site.js` no la valida, así que
     la URL se prueba a mano. */
  var GUIAS_AMZ = {
    freidoras: [{ t: 'Freidoras Oster: cuál comprar', d: 'Tres tamaños y para quién es cada uno.', p: ['Digital de 7.5 L', 'Manual de 4 L', 'Flex de 11 L'], u: '/guias-compra/freidoras/oster-freidoras-vale-la-pena/', i: '/fotos/freidoras/oster-freidoras-vale-la-pena/oster-ckstaf401mdf.jpg' },
      { t: '¿De cuántos litros la necesito?', d: 'Según cuántos comen en casa.', p: ['1 o 2 personas: 4 L', '3 o 4 personas: 6 L', 'Más: 7.5 o 9.5 L'], u: '/guias-compra/freidoras/freidoras-de-aire-por-capacidad/', i: '/fotos/freidoras/freidoras-de-aire-por-capacidad/oster-ckstaf60wddf.jpg' }],
    celulares_android: [{ t: 'Samsung plegables: cuál comprar', d: 'Nuevos y reacondicionados.', p: ['Galaxy Z Flip8', 'Galaxy Z Fold8', 'Galaxy Z Fold8 Ultra'], u: '/guias/celulares/samsung-plegables/', i: '/fotos/celulares/samsung-plegables/flip6.jpg' }],
    laptops: [
      { t: 'MacBook reacondicionadas: cuál comprar', d: 'Qué revisar antes de pagar.', p: ['Air M2 de 13.6″', 'Air M2 de 15.3″', 'Pro M1 y Air M1'], u: '/guias/laptops/macbook-reacondicionadas/', i: 'https://cdsassets.apple.com/live/SZLF0YNV/images/sp/111883_macbookair.png' },
      { t: 'Lenovo LOQ para jugar: cuál comprar', d: 'Tarjeta gráfica y memoria.', p: ['RTX 4050', 'RTX 5050 con 16 GB', 'RTX 5050 con 32 GB'], u: '/guias/laptops/lenovo-loq-gaming-rtx-4050-vs-rtx-5050/', i: 'https://http2.mlstatic.com/D_NQ_NP_957076-MLA112808780173_062026-F.jpg' }],
    tecnologia_smartwatches: [{ t: 'Relojes Xiaomi: cuál comprar', d: 'Comparados uno por uno.', p: ['Redmi Watch 6', 'Redmi Watch 6 Lite', 'Redmi Watch 5 Active'], u: '/guias-compra/smartwatches/mejores-smartwatches-xiaomi-en-mexico/', i: 'https://http2.mlstatic.com/D_NQ_NP_985987-MLA110566609097_042026-F.jpg' }]
  };
  var AMZ_IC = '<img class="cl-amz-ic" src="/logoamazon.png" alt="Amazon" width="54" height="17">';
  var EMPTY_ART = '<svg width="180" height="120" viewBox="0 0 180 120" fill="none" aria-hidden="true"><ellipse cx="86" cy="62" rx="74" ry="46" fill="#EAF7EF"/><rect x="58" y="6" width="40" height="18" rx="5" fill="#00843D"/><rect x="58" y="94" width="40" height="20" rx="5" fill="#00843D"/><rect x="48" y="20" width="60" height="78" rx="14" fill="#fff" stroke="#111827" stroke-width="5"/><polyline points="68 60 76 68 90 52" stroke="#00843D" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="122" cy="80" r="19" fill="#fff" stroke="#111827" stroke-width="6"/><line x1="136" y1="94" x2="152" y2="110" stroke="#111827" stroke-width="8" stroke-linecap="round"/><line x1="128" y1="14" x2="134" y2="26" stroke="#F6D94A" stroke-width="5" stroke-linecap="round"/><line x1="146" y1="18" x2="140" y2="30" stroke="#F6D94A" stroke-width="5" stroke-linecap="round"/></svg>';

  function init(cfg) {
    var items = cfg.items || [];
    var PAGE = 24;
    var st = { sel: {}, max: null, drop: false, favOnly: false, q: '', ver: '', sort: 'default', shown: PAGE, picked: [], vsel: {} };
    var favKey = 'comparalo:fav:' + (cfg.favKey || cfg.section);
    var favs = (function () { try { return new Set(JSON.parse(localStorage.getItem(favKey) || '[]')); } catch (e) { return new Set(); } })();
    var byId = {};
    /* La oferta de HONOR o de Xiaomi vendible de un objeto (variante o producto): con enlace, precio y no
       pausada/agotada. Única fuente de verdad para "¿tiene tienda HONOR usable?" y para su precio. */
    var MALOS_OF = { pausada: 1, agotado: 1, omitida: 1, no_existe: 1 };
    var hvend = function (src) {
      if (!src || !Array.isArray(src.ofertas)) return null;
      for (var i = 0; i < src.ofertas.length; i++) {
        var o = src.ofertas[i];
        if (o && MARCA_IC[o.tienda] && o.link && typeof o.precio === 'number' && !MALOS_OF[o.estado]) return o;
      }
      return null;
    };
    /* TEMU (piloto, 25-dic-2026). La misma idea que HONOR —una oferta en `ofertas[]`— pero con
       una diferencia de fondo: lo de Temu casi nunca es EL MISMO producto que el de Mercado
       Libre, así que llega como producto propio (solo Temu) y no como segunda caja de una
       tarjeta de ML. Sin API: el precio es el de la última captura con la sesión del panel de
       afiliado (`sync-temu.mjs`), y la caja dice de qué día es. */
    var tvend = function (src) {
      if (!src || !Array.isArray(src.ofertas)) return null;
      for (var i = 0; i < src.ofertas.length; i++) {
        var o = src.ofertas[i];
        if (o && o.tienda === 'temu' && o.link && typeof o.precio === 'number' && !MALOS_OF[o.estado]) return o;
      }
      return null;
    };
    /* Solo-Temu: su tarjeta no ofrece «Recibir aviso si baja» (la política de Temu prohíbe su marca en
       correos). El histórico de 30 días SÍ, desde el 26-dic-2026: lo registra precios-temu.mjs
       con la lectura diaria del panel y viaja en el mismo archivo con `tienda:'temu'`. */
    var soloTemu = function (p) { var l = cfg.link ? cfg.link(p) : null; return !!tvend(p) && !l && !hvend(p); };
    /* El precio para orden, filtros y rango. Toma el de ML (cfg.price); si no hay —una variante o
       un producto solo-HONOR—, cae al precio de la oferta de HONOR vendible. Sin `v` y con variantes,
       la más barata entre ellas. No usa V() a propósito: esto corre antes de definir V (rango, L57). */
    var priceML = function (p, v) {
      var n = cfg.price(p, v);
      if (typeof n === 'number') return n;
      if (v !== undefined) { var o = hvend(v); return o ? o.precio : n; }
      var best = null, list = cfg.variants ? cfg.variants.list(p) : [p];
      for (var i = 0; i < list.length; i++) { var oo = hvend(list[i]); if (oo && (best == null || oo.precio < best)) best = oo.precio; }
      if (best == null) { var op = hvend(p); if (op) best = op.precio; }
      if (best == null) { var ot = tvend(p); if (ot) best = ot.precio; }
      return best == null ? n : best;
    };
    /* MANDA LA TIENDA MÁS BARATA (29-dic-2026, decisión de Alan). `price` es el precio más bajo entre
       Mercado Libre y la tienda de la marca: con él van el precio grande, el orden, el rango y la
       comparativa. `priceML` es solo el de Mercado Libre, y es el que se compara con su historial y
       el que siguen los avisos. A igual precio gana ML. Una oferta sin leer hace más de 3 días sigue
       a la vista, pero no se pone primero: su precio ya podría ser otro. */
    var fresca = function (o) { var t = Date.parse(String(o && o.fecha || '').slice(0, 10) + 'T00:00:00Z'); return t > 0 && Date.now() - t < 4 * 864e5; };
    var price = function (p, v) {
      var n = priceML(p, v), l = v !== undefined ? [v && Array.isArray(v.ofertas) ? v : p] : cfg.variants ? cfg.variants.list(p).concat(p) : [p];
      l.forEach(function (x) { var o = hvend(x); if (o && fresca(o) && !(typeof n === 'number' && n <= o.precio)) n = o.precio; });
      return n;
    };
    var MARCA_N = { honor: 'HONOR', xiaomi: 'Xiaomi', lentesworld: 'LentesWorld' };
    if (cfg.historico && window.cmxHist) window.cmxHist.init(cfg.historico);
    items.forEach(function (p) { byId[String(p.id)] = p; });
    var prices = items.map(function (p) { return price(p); }).filter(function (v) { return typeof v === 'number'; });
    var PMIN = prices.length ? Math.floor(Math.min.apply(null, prices) / 100) * 100 : 0;
    var PMAX = prices.length ? Math.ceil(Math.max.apply(null, prices) / 100) * 100 : 0;
    var getDrop = function (p) { return window.cmxGetDrop ? window.cmxGetDrop(p) : null; };

    /* ── Variantes (capacidad opcional): cfg.variants = { list(p), chip(v), usable?(v) }.
       Sin cfg.variants nada de esto aplica y el producto es una sola cosa (Smartwatches, etc.).
       Con variantes: una tarjeta por producto; los chips cambian precio, enlace, características y bajada;
       filtros y orden usan la variante más barata (price(p) sin variante); la comparativa entra con la elegida. ── */
    var vmap = cfg.variants || null;
    var vopts = function (p) {
      if (!vmap) return [];
      var seen = {}, out = [];
      vmap.list(p).forEach(function (v) {
        if (vmap.usable && !vmap.usable(v) && !hvend(v)) return;
        var l = vmap.chip(v); if (seen[l]) return; seen[l] = 1; out.push({ v: v, label: l });
      });
      /* `cumple(v, filtros)`: con un filtro puesto, solo las opciones que lo pasan (ropa por contorno
         de pecho). Si ninguna lo pasa se dejan todas. */
      if (vmap.cumple) { var ok = out.filter(function (x) { return vmap.cumple(x.v, st.sel); }); if (ok.length) out = ok; }
      return out;
    };
    var dropOf = function (p, v) { return v !== undefined && cfg.drop ? cfg.drop(p, v) : getDrop(p); };
    var anyDrop = function (p) {
      if (!vmap) return getDrop(p);
      var o = vopts(p).filter(function (x) { return dropOf(p, x.v); })[0];
      return o ? dropOf(p, o.v) : null;
    };
    var V = function (p) {
      if (!vmap) return undefined;
      var o = vopts(p); if (!o.length) return undefined;
      var k = st.vsel[String(p.id)], hit = k && o.filter(function (x) { return x.label === k; })[0];
      if (hit) return hit.v;
      if (st.drop) { var dd = o.filter(function (x) { return dropOf(p, x.v); })[0]; if (dd) return dd.v; }
      var pr = function (x) { var n = price(p, x.v); return typeof n === 'number' ? n : Infinity; };
      return o.slice().sort(function (a, b) { return pr(a) - pr(b); })[0].v;
    };
    var full = function (p) { var v = V(p), c = v !== undefined ? vmap.chip(v) : ''; return cfg.name(p) + (c ? ' ' + c : ''); };
    var noun = function (n) { return n === 1 ? cfg.noun.one : cfg.noun.many; };

    /* ── Facetas: opciones y contadores salen de los datos ── */
    var facets = (cfg.facets || []).map(function (f) {
      var opts;
      if (f.options) opts = f.options.map(function (o) { return { v: o[0], label: o[1], test: o[2] }; });
      else {
        var counts = {};
        items.forEach(function (p) { var v = f.get(p); if (v != null && v !== '') counts[v] = (counts[v] || 0) + 1; });
        opts = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); }).map(function (v) {
          return { v: v, label: (f.labels && f.labels[v]) || v, test: function (p) { return String(f.get(p)) === v; } };
        });
      }
      opts.forEach(function (o) { o.n = items.filter(o.test).length; });
      opts = opts.filter(function (o) { return o.n > 0; });
      st.sel[f.id] = new Set();
      return { id: f.id, title: f.title, mode: f.mode || 'or', limit: f.limit || 0, opts: opts };
    }).filter(function (f) { return f.opts.length; });

    function pass(p) {
      for (var i = 0; i < facets.length; i++) {
        var f = facets[i], s = st.sel[f.id];
        if (!s.size) continue;
        var on = f.opts.filter(function (o) { return s.has(o.v); });
        var ok = f.mode === 'and' ? on.every(function (o) { return o.test(p); }) : on.some(function (o) { return o.test(p); });
        if (!ok) return false;
      }
      if (st.max != null) { var v = price(p); if (typeof v !== 'number' || v > st.max) return false; }
      if (st.drop && !anyDrop(p)) return false;
      if (st.favOnly && !favs.has(String(p.id))) return false;
      if (st.q) { if ((cfg.text(p) || '').toLowerCase().indexOf(st.q) < 0) return false; }
      // #ver=<id>: el producto del correo de aviso, ya resuelto a un id de ESTA pagina.
      if (st.ver && String(p.id) !== st.ver) return false;
      return true;
    }
    function activeChips() {
      var out = [];
      facets.forEach(function (f) { f.opts.forEach(function (o) { if (st.sel[f.id].has(o.v)) out.push({ k: 'f:' + f.id + ':' + o.v, label: o.label }); }); });
      if (st.max != null) out.push({ k: 'max', label: 'Hasta ' + money(st.max).replace(' MXN', '') });
      if (st.drop) out.push({ k: 'drop', label: 'Bajó de precio' });
      if (st.q) out.push({ k: 'q', label: '“' + st.q + '”' });
      if (st.ver) out.push({ k: 'ver', label: (st.verEtq || 'Tu aviso: ') + ((byId[st.ver] && cfg.name(byId[st.ver])) || st.ver) });
      return out;
    }
    function removeChip(k) {
      if (k === 'max') st.max = null; else if (k === 'drop') st.drop = false; else if (k === 'fav') st.favOnly = false; else if (k === 'ver') st.ver = ''; else if (k === 'q') { st.q = ''; var i = $('cl-search-in'); if (i) i.value = ''; }
      else { var parts = k.split(':'); st.sel[parts[1]].delete(parts.slice(2).join(':')); }
      syncFilters(); render(); toResults();
    }
    /* Tras filtrar u ordenar, vuelve al inicio de los resultados si el usuario estaba más abajo */
    function toResults() {
      var l = $('cl-layout'); if (!l) return;
      var hd = $('cmx-hd') ? $('cmx-hd').offsetHeight : 0, sk = $('cl-sticky') ? $('cl-sticky').offsetHeight : 0;
      var d = l.getBoundingClientRect().top - hd - sk - 8;
      if (d < 0) window.scrollBy({ top: d, behavior: 'smooth' });
    }
    function clearAll(all) {
      ga('filtros_limpiar', { page_section: cfg.section });
      facets.forEach(function (f) { st.sel[f.id].clear(); });
      st.max = null; st.drop = false; st.q = ''; st.ver = ''; if (all) st.favOnly = false;
      var i = $('cl-search-in'); if (i) i.value = '';
      syncFilters(); render(); toResults();
    }

    /* ── Panel de filtros ── */
    function buildFilters() {
      var el = $('cl-filters'); if (!el) return;
      var groups = facets.map(function (f) {
        var rows = f.opts.map(function (o, i) {
          return '<label class="cl-f-opt' + (f.limit && i >= f.limit ? ' cl-f-extra' : '') + '"><input type="checkbox" data-f="' + esc(f.id) + '" data-v="' + esc(o.v) + '"><span>' + esc(o.label) + ' <em>(' + o.n + ')</em></span></label>';
        }).join('');
        var more = f.limit && f.opts.length > f.limit ? '<button type="button" class="cl-f-more" data-more>Ver las ' + f.opts.length + '</button>' : '';
        return '<details class="cl-f-group" open><summary>' + esc(f.title) + '</summary><div class="cl-f-body">' + rows + more + '</div></details>';
      }).join('');
      el.innerHTML = '<div class="cl-f-head"><h2 class="cl-f-title">Filtros</h2><button type="button" class="cl-f-clear" data-clear>Limpiar todo</button>'
        + '<button type="button" class="cl-f-close" data-close>' + svg(IC.x, 18, 2.6) + ' Cerrar</button></div>'
        + '<p class="cl-f-active" id="cl-f-active"></p>'
        + '<div class="cl-f-scroll">'
        + '<details class="cl-f-group" open><summary>Precio máximo</summary><div class="cl-f-body"><input class="cl-range" id="cl-range" type="range" min="' + PMIN + '" max="' + PMAX + '" step="100" value="' + PMAX + '" aria-label="Precio máximo"><p class="cl-range-val" id="cl-range-val"></p></div></details>'
        + '<label class="cl-f-opt cl-f-check"><input type="checkbox" id="cl-drop"><span><b>Solo bajó de precio</b><small>Mostrar únicamente productos que bajaron de precio.</small></span></label>'
        + '<label class="cl-f-opt cl-f-check"><input type="checkbox" id="cl-fav-only"><span><b>Mis avisos <em id="cl-fav-n"></em></b><small>Mostrar solo los productos cuyo precio sigues.</small></span></label>'
        + groups
        + '</div>'
        + '<div class="cl-f-foot"><button type="button" class="cl-btn-out" data-clear>Limpiar todo</button><button type="button" class="cl-btn-green" data-close id="cl-f-apply"></button></div>';
      el.addEventListener('change', function (e) {
        var t = e.target;
        if (t.dataset.f) { var s = st.sel[t.dataset.f]; if (t.checked) { s.add(t.dataset.v); ga('filtro_aplicar', { filtro: t.dataset.f, valor: t.dataset.v, page_section: cfg.section }); } else s.delete(t.dataset.v); }
        else if (t.id === 'cl-drop') { st.drop = t.checked; if (st.drop) ga('filtro_bajada_precio', { page_path: location.pathname }); }
        else if (t.id === 'cl-fav-only') { st.favOnly = t.checked; if (st.favOnly) ga('filtro_guardados', { origen: 'panel', value: favs.size, page_section: cfg.section }); }
        else if (t.id === 'cl-range') {
          if (st.max != null) ga('filtro_aplicar', { filtro: 'precio_max', valor: String(st.max), page_section: cfg.section });
          /* Evento propio: 'filtro_aplicar' es el mismo nombre para todos los filtros y en GA4 no se
             puede desglosar por parametro sin dimension personalizada, asi que el precio manda el suyo. */
          ga('filtro_precio', { precio_max: st.max == null ? PMAX : st.max, tope_maximo: PMAX, sin_tope: st.max == null ? 1 : 0, page_section: cfg.section, page_path: location.pathname });
          toResults(); return;
        }
        render(); toResults();
      });
      el.addEventListener('input', function (e) {
        if (e.target.id !== 'cl-range') return;
        var v = +e.target.value; st.max = v >= PMAX ? null : v; render();
      });
      el.addEventListener('click', function (e) {
        var t = e.target.closest('[data-clear],[data-close],[data-more]'); if (!t) return;
        if (t.hasAttribute('data-clear')) clearAll();
        else if (t.hasAttribute('data-close')) { drawer(false); setTimeout(toResults, 60); }
        else { t.closest('.cl-f-group').classList.add('is-all'); t.remove(); }
      });
    }
    function syncFilters() {
      var el = $('cl-filters'); if (!el) return;
      [].forEach.call(el.querySelectorAll('input[data-f]'), function (i) { i.checked = st.sel[i.dataset.f].has(i.dataset.v); });
      var d = $('cl-drop'); if (d) d.checked = st.drop;
      var fo = $('cl-fav-only'); if (fo) fo.checked = st.favOnly;
      var r = $('cl-range'); if (r) r.value = st.max == null ? PMAX : st.max;
    }
    function drawer(open) {
      var el = $('cl-filters'), bd = $('cl-backdrop'); if (!el) return;
      el.classList.toggle('is-open', open); if (bd) bd.classList.toggle('is-on', open);
      document.body.style.overflow = open ? 'hidden' : '';
    }

    /* Calificación y ventas: se pintan solo si el producto trae el dato (estrellas 0-5 y vendidos,
       que salen de la tarjeta del enlace de afiliado vía precios-por-link). El nº de ventas viene
       ya como umbral de ML (10000 = «+10 mil»), así que solo se le da formato. */
    function social(p) {
      var e = typeof p.estrellas === 'number' && p.estrellas > 0 ? p.estrellas : null;
      var r = typeof p.resenas === 'number' && p.resenas > 0 ? p.resenas : null;
      var n = typeof p.vendidos === 'number' && p.vendidos > 0 ? p.vendidos : null;
      if (e == null && n == null) return '';
      var out = '<div class="cl-social">';
      if (e != null) out += '<span class="cl-stars">' + svg(IC.star, 14) + '<b>' + (Math.round(e * 10) / 10) + '</b>'
        + (r != null ? ' <span class="cl-nres">(' + r.toLocaleString('es-MX') + ')</span>' : '') + '</span>';
      if (n != null) { var s = n >= 1000 ? ('+' + Math.round(n / 1000) + ' mil') : ('+' + n); out += '<span class="cl-sold">' + s + ' vendidos</span>'; }
      return out + '</div>';
    }
    /* ── Tarjeta ── */
    /* TARJETA DE VEREDICTO (dic-2026, piloto en consolas). La de siempre daba tres señales de
       precio a la vez —«Bajó $2,001» en rojo, el precio tachado y «hoy está $1,099 arriba» del
       mínimo— y se contradecían. Esta contesta una sola pregunta, si hoy es buen momento, con la
       regla de veredicto(). Solo la usa la página que declara `tarjeta: 'veredicto'`; las cifras
       las escribe sync-min30.mjs. Sin historial suficiente no hay veredicto: se ve el precio y ya. */
    var V_MARGEN = 0.03;
    /* En las páginas de familias (Android, iPhone) lo que tiene precio es la VARIANTE, así que el
       historial y el aviso van con su id (`cfg.histId`) y no con el del modelo. Con el del modelo
       el aviso nunca casaba con ninguna bajada: bajadas.json lleva ids de variante. */
    function idPrecio(p, vv) {
      var x = vmap && cfg.histId ? cfg.histId(p, vv) : null;
      return String(x == null || x === '' ? p.id : x);
    }
    function veredicto(p, v, vv) {
      var m = min30Datos()[idPrecio(p, vv)];
      if (!m || m.length < 5 || typeof v !== 'number' || v <= 0) return null;
      var hab = m[4], min = Math.min(m[0], v), max = Math.max(m[3], v), dif = Math.abs(v - hab);
      if (!(hab > 0)) return null;
      var r = { min: min, max: max, pos: max > min ? Math.round((v - min) / (max - min) * 100) : 0 };
      r.ahorra = v <= hab * (1 - V_MARGEN);
      var c = function (n) { return money(n).replace(' MXN', ''); };
      if ((max - min) / hab < V_MARGEN) { r.k = 'igual'; r.t = 'Precio estable'; r.s = 'Casi no ha cambiado'; r.pos = null; }
      else if (v <= m[0]) { r.k = 'bien'; r.t = 'En su mínimo'; r.s = v < hab ? c(dif) + ' menos que lo habitual' : 'Lo más bajo que hemos visto'; }
      else if (v <= hab * (1 - V_MARGEN)) { r.k = 'bien'; r.t = 'Buen precio'; r.s = c(dif) + ' menos que lo habitual'; }
      else if (v >= hab * (1 + V_MARGEN)) { r.k = 'alto'; r.t = 'Precio alto'; r.s = c(dif) + ' más que lo habitual'; }
      else { r.k = 'igual'; r.t = 'Precio normal'; r.s = 'Cerca de lo habitual'; }
      return r;
    }
    function specsDe(p, vv) {
      var specs = cfg.specs.map(function (s) {
        // La calificación/opiniones se pinta arriba (social), así que no se repite como spec.
        if (/calificaci|opinion|estrella|rese/i.test(s.label)) return '';
        var val = s.get(p, vv); return val == null || val === '' ? '' : '<li>' + svg(IC[s.icon] || IC.tag, 15) + '<span><b>' + esc(s.label) + ':</b> ' + esc(val) + '</span></li>';
      }).join('');
      return specs;
    }
    document.addEventListener('change', function (ev) {
      var el = ev.target; if (!el || !el.hasAttribute || !el.hasAttribute('data-varsel')) return;
      var id = el.closest('.cl-card').getAttribute('data-id');
      st.vsel[id] = el.value; render();
      var n = document.querySelector('.cl-card[data-id="' + id + '"] [data-varsel]'); if (n) n.focus({ preventScroll: true });
    });
    function chipsDe(p, vv) {
      var vopt = vmap ? vopts(p) : [];
      /* Cada opción con SU precio: el chip decía «256 GB» y «512 GB» sin decir qué costaba cada
         una, así que para comparar había que pulsarlos uno por uno y acordarse. El precio solo se
         escribe cuando las opciones NO cuestan lo mismo —si todas valen igual, repetir la cifra
         en cada chip es ruido— y cuando lo sabemos; una opción sin precio se queda sin cifra, no
         se hereda la de al lado. */
      var vprecio = function (o) { var n = cfg.price ? price(p, o.v) : null; return typeof n === 'number' && n > 0 ? n : null; };
      var vprecios = vopt.map(vprecio);
      var hayDistintos = vprecios.filter(function (n) { return n != null; }).filter(function (n, i, a) { return a.indexOf(n) === i; }).length > 1;
      /* Muchas opciones (ropa: hasta trece tallas): una lista desplegable en vez de una torre de botones. */
      if (vmap && vmap.lista && vopt.length > vmap.lista) return '<label class="cl-var-l"><span>' + esc(vmap.titulo(p)) + '</span><select data-varsel>' + vopt.map(function (o, i) {
        return '<option value="' + esc(o.label) + '"' + (vmap.chip(vv) === o.label ? ' selected' : '') + '>' + esc(o.label) + (hayDistintos && vprecios[i] != null ? ' · ' + esc(money(vprecios[i]).replace(' MXN', '')) : '') + '</option>';
      }).join('') + '</select></label>';
      var chips = vopt.length > 1 ? (vmap.titulo ? '<p class="cl-vars-t">' + esc(vmap.titulo(p)) + '</p>' : '') + '<div class="cl-vars" role="group" aria-label="Elige la opción">' + vopt.map(function (o, i) {
        var act = vmap.chip(vv) === o.label;
        /* Sin etiqueta no hay precio: un chip que solo dice «$23,499» no se sabe a qué opción
           pertenece. Pasa cuando la página descarta una capacidad que no se cree (el Pixel 10 Pro
           tiene una variante con `storage: 1`), y antes ese chip salía vacío y callado. */
        var pr = o.label && hayDistintos && vprecios[i] != null ? '<em>' + esc(money(vprecios[i]).replace(' MXN', '')) + '</em>' : '';
        return '<button type="button" class="cl-var' + (act ? ' is-on' : '') + '" data-var="' + esc(o.label) + '" aria-pressed="' + act + '">' + esc(o.label) + pr + '</button>';
      }).join('') + '</div>' : '';
      return chips;
    }
    /* TARJETA CON GRÁFICA (28-dic-2026, todas las categorías). «Compáralo» y el aviso van arriba de la foto, el historial es un botón
       con la curva real y el resto de la tarjeta abre la tienda. Solo «Compáralo» elige producto. */
    function accionesArriba(p, on, fav, name, conAviso) {
      return '<div class="cl-n-top"><button type="button" class="cl-n-cmp' + (on ? ' is-on' : '') + '" data-pick aria-pressed="' + on + '" aria-label="' + (on ? 'Quitar de la comparación: ' : 'Compáralo con otro producto: ') + name + '"><img src="/logopng.png" alt="" width="28" height="28"><span>' + (on ? 'Elegido ✓' : 'Compáralo') + '</span></button>'
        + (conAviso ? '<button type="button" class="cl-n-av' + (fav ? ' is-on' : '') + '" data-fav aria-pressed="' + fav + '" aria-label="' + (fav ? 'Dejar de recibir avisos de precio: ' : 'Recibir aviso si baja de precio: ') + name + '" title="' + (fav ? 'Aviso activado' : 'Recibir aviso si baja') + '">' + svg(fav ? IC.check : IC.baja, 18, 2.2) + '<span>' + (fav ? 'Aviso activado' : 'Recibir aviso si&nbsp;baja') + '</span></button>' : '')
        + '</div>';
    }
    /* Conserva la etiqueta y los data-* del enlace o botón de siempre (de ahí cuelgan los clics y los
       eventos) y solo cambia lo de dentro. Sin historial suficiente no hay curva: lo dice. */
    function histGrafica(p, vv, r) {
      /* Con dos tiendas se abre la ventana, que es donde se dibujan las dos líneas. */
      var ho = honorOf(p, vv), ml = cfg.link(p, vv), dos = !!(ho && ml), oculta = r === 'temu' || r === 'marca';
      var h = histBtn(p, vv), base = dos && h ? '' : ppagBtn(p, vv), src = base || h;
      if (!src) return '';
      var c = function (n) { return money(n).replace(' MXN', ''); }, tag = base ? 'a' : 'button';
      var abre = src.slice(0, src.indexOf('>') + 1).replace(base ? 'cl-ppag-b' : 'cl-hist-b', 'cl-n-hist');
      return abre + '<span class="cl-n-hh"><b>' + (dos ? 'Historial en Mercado Libre' : 'Historial de precios') + '</b>' + svg(IC.arrow, 15, 2.4) + '</span>'
        + (r ? '<span class="cl-n-g is-' + (r.k || 'igual') + '" data-curva="' + esc(idPrecio(p, vv)) + '" data-hoy="' + (r === 'temu' ? tvend(p).precio : priceML(p, vv)) + '"' + (dos && gana(p, vv) ? ' data-otra="' + ho.tienda + '" data-otra-hoy="' + ho.precio + '"' : '') + (oculta ? ' hidden' : '') + '></span>' : '')
        + '<span class="cl-n-mm"' + (r && !oculta ? ' hidden>Entre ' + c(r.min) + ' y ' + c(r.max) + ' en 30 días' : '>Aún juntamos sus precios') + '</span></' + tag + '>';
    }
    /* La curva sale del mismo archivo que abre la ventana del historial. Se baja una vez, ya pintado
       el listado. Un día sin registro corta la línea: no se rellena. */
    function pintaCurvas() {
      if (cfg.tarjeta !== 'veredicto' || !window.cmxHist || !document.querySelector('[data-curva]:empty')) return;
      window.cmxHist.cargar().then(function (j) {
        [].forEach.call(document.querySelectorAll('[data-curva]:empty'), function (el) {
          var d = j && window.cmxHist.de(el.getAttribute('data-curva'));
          /* Si va primero la otra tienda y ya tiene 7 días de precios, la curva es la suya. */
          var ot = el.getAttribute('data-otra'), od = ot && d && d.otras && d.otras[ot];
          if (window.cmxHist.graficable(od)) {
            d = od; el.className = 'cl-n-g is-igual'; el.setAttribute('data-hoy', el.getAttribute('data-otra-hoy'));
            el.parentNode.querySelector('.cl-n-hh b').textContent = 'Historial en ' + MARCA_N[ot];
          }
          var mm = el.parentNode.querySelector('.cl-n-mm'), ok = window.cmxHist.graficable(d);
          el.hidden = !ok; if (mm) mm.hidden = ok;
          if (!ok) return;
          var n = j.fechas.length, ini = d.p[0][0], hueco = {}, k = -1, v = null, dias = [];
          (d.huecos || []).forEach(function (i) { hueco[i] = 1; });
          for (var i = ini; i < n; i++) {
            while (d.p[k + 1] && d.p[k + 1][0] <= i) v = d.p[++k][1];
            dias.push(hueco[i] ? null : v);
          }
          var vals = dias.filter(function (x) { return x != null; }), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
          var W = 240, H = 94, BASE = 76, paso = (W - 12) / Math.max(1, dias.length - 1);
          var X = function (i) { return +(2 + i * paso).toFixed(1); }, Y = function (x) { return hi === lo ? 44 : +(22 + (hi - x) / (hi - lo) * 32).toFixed(1); };
          /* Cada cifra va donde ocurrió: el máximo sobre su pico y el mínimo bajo su punto más bajo.
             En las esquinas, «Máx.» caía junto al punto de hoy y se leía como el precio actual. */
          var hoy = +el.getAttribute('data-hoy'), c = function (x) { return money(x).replace(' MXN', ''); };
          var cifra = function (x, cls, txt) {
            var b = dias.lastIndexOf(x), a = b;
            while (dias[a - 1] === x) a--;
            var q = (X(hoy === x ? b : (a + b) / 2) / W * 100).toFixed(1);
            return '<em class="' + cls + '" style="left:' + q + '%;transform:translateX(-' + q + '%)">' + (hoy === x ? 'Hoy, ' + txt + ' ' : txt.slice(0, 1).toUpperCase() + txt.slice(1, 3) + '. ') + c(x) + '</em>';
          };
          var cifras = hi === lo ? '<em class="es-min" style="left:50%;transform:translateX(-50%)">Sin cambios: ' + c(lo) + '</em>'
            : cifra(hi, 'es-max', 'máximo') + cifra(lo, 'es-min', 'mínimo');
          /* Fechas de 10 en 10 días hacia atrás (de 5 en 5 no caben en celular). Se cuentan en el
             calendario y no por posición: hay días sin registro, y si esa fecha falta se coloca entre
             las dos vecinas. */
          var fechas = '', guias = '', dia = function (t) { return Date.parse(String(t).slice(0, 10) + 'T00:00:00Z') / 864e5; };
          for (var t = dia(j.fechas[n - 1]), a = n - 1; a >= ini; t -= 10) {
            while (a >= ini && dia(j.fechas[a]) > t) a--;
            if (a < ini) break;
            var t0 = dia(j.fechas[a]), pos = a - ini + (t > t0 ? (t - t0) / (dia(j.fechas[a + 1]) - t0) : 0);
            var f = new Date(t * 864e5), w = (X(pos) / W * 100).toFixed(1);
            guias += 'M' + X(pos) + ' ' + BASE + 'v4';
            fechas += '<time style="left:' + w + '%;transform:translateX(-' + w + '%)">' + f.getUTCDate() + '<span> ' + MES_T[f.getUTCMonth()] + '</span></time>';
          }
          var linea = '', area = '', desde = null, ult = 0;
          dias.forEach(function (x, i) {
            if (x == null) { if (desde != null) { area += 'V' + BASE + 'H' + X(desde) + 'Z'; desde = null; } return; }
            var t = desde == null ? 'M' + X(i) + ' ' + Y(x) : 'H' + X(i) + 'V' + Y(x);
            if (desde == null) desde = i;
            linea += t; area += t; ult = i;
          });
          if (desde != null) area += 'V' + BASE + 'H' + X(desde) + 'Z';
          el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><path d="' + guias + 'M0 ' + BASE + 'H' + W + '" fill="none" stroke="#94A3B8" stroke-width="1" vector-effect="non-scaling-stroke"/><path d="' + area + '" fill="currentColor" opacity=".13"/><path d="' + linea + '" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>'
            + '<i style="left:' + (X(ult) / W * 100).toFixed(1) + '%;top:' + (Y(dias[ult]) / H * 100).toFixed(1) + '%"></i>' + cifras + fechas;
        });
      });
    }
    /* Foto de la tarjeta. Con `cfg.foto2(p)` → { img, t, alt } son dos: el producto y, por ejemplo, su
       tabla nutrimental. Se cambia deslizando o con las pestañas; la segunda abre el recuadro de datos. */
    /* Con `cfg.fotos(p)` → ['url', …] (la primera es la de la tarjeta) la foto se amplía al tocarla en vez
       de abrir la tienda, y debajo van las otras en chico (29-dic-2026, motos). Ver `ampliar`. */
    function chica(u) { return u.replace(/-F\.(webp|jpg)$/, '-I.$1'); }
    function galeriaDe(p, name, fs) {
      var min = fs.slice(1, 4), mas = fs.length - 4;
      return '<div class="cl-gal"><button type="button" class="cl-card-img cl-gal-prin" data-ampliar="0" aria-label="Ampliar foto: ' + name + '"><img src="' + esc(fs[0]) + '" alt="' + name + '" loading="lazy" referrerpolicy="no-referrer">'
        + '<span class="cl-gal-lupa" aria-hidden="true">' + svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.9-4.9M11 8v6M8 11h6"/>', 17, 2.2) + '</span></button>'
        + (min.length ? '<div class="cl-gal-min">' + min.map(function (u, i) {
          return '<button type="button" data-ampliar="' + (i + 1) + '" aria-label="Ampliar foto ' + (i + 2) + ' de ' + fs.length + '"><img src="' + esc(chica(u)) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' + (i === 2 && mas > 0 ? '<b>+' + mas + '</b>' : '') + '</button>';
        }).join('') + '</div>' : '') + '</div>';
    }
    function fotosDe(p, name) {
      var gs = cfg.fotos ? cfg.fotos(p) : null;
      if (gs && gs.length) return galeriaDe(p, name, gs);
      var f = cfg.foto2 ? cfg.foto2(p) : null, im = '<img src="' + esc(cfg.img(p)) + '" alt="' + name + '" loading="lazy" referrerpolicy="no-referrer">';
      if (!f || !f.img) return '<div class="cl-card-img">' + im + '</div>';
      return '<div class="cl-fotos"><div class="cl-fotos-tira"><div class="cl-card-img" data-foto-ir>' + im + '</div>'
        + '<button type="button" class="cl-card-img cl-foto2" data-nutri-open aria-label="' + esc(f.alt) + '"><img src="' + esc(f.img) + '" alt="' + esc(f.alt) + '" loading="lazy" referrerpolicy="no-referrer"></button></div>'
        + '<div class="cl-fotos-tabs"><button type="button" data-foto="0" class="is-on" aria-pressed="true"><i>1</i>Producto</button><button type="button" data-foto="1" aria-pressed="false"><i>2</i>' + esc(f.t) + '</button></div></div>';
    }
    /* La pestaña encendida sigue a la foto que se ve, se cambie con el dedo o con el botón. */
    document.addEventListener('scroll', function (e) {
      var t = e.target; if (!t.classList || !t.classList.contains('cl-fotos-tira')) return;
      var n = t.scrollLeft > t.clientWidth / 2 ? 1 : 0;
      [].forEach.call(t.parentNode.querySelectorAll('[data-foto]'), function (b, i) { b.classList.toggle('is-on', i === n); b.setAttribute('aria-pressed', String(i === n)); });
    }, true);
    /* La oferta de la marca, solo cuando es la más barata de las dos tiendas. */
    function gana(p, vv) {
      var o = honorOf(p, vv), n = cfg.price(p, vv);
      return o && cfg.link(p, vv) && fresca(o) && !(typeof n === 'number' && n <= o.precio) ? o : null;
    }
    function btnMarca(p, o, txt, cls) {
      return '<a class="cl-btn-honor cl-v-honor' + (cls || '') + '" href="' + esc(o.link) + '" target="_blank" rel="sponsored nofollow noopener" data-n="' + esc(full(p)) + '" data-v="' + (o.precio || 0) + '" data-t="' + o.tienda + '"><b>' + txt + '</b>' + MARCA_IC[o.tienda] + '<span class="cl-v-ir" aria-hidden="true">&#8599;</span></a>';
    }
    function cardVeredicto(p, on, fav, vv, v) {
      var ml = cfg.link(p, vv), ho = honorOf(p, vv), g = gana(p, vv), solo = !ml && ho,
        soloAmz = !ml && !ho;   // solo en Amazon: sin precio (no se puede escribir) ni aviso de bajada
      var name = esc(cfg.name(p)), r = solo || soloAmz ? null : veredicto(p, v, vv), vml = cfg.price(p, vv), c = function (n) { return money(n).replace(' MXN', ''); };
      var res = (cfg.resumen ? cfg.resumen(p, vv) : []).filter(Boolean).map(esc).join(' · ');
      /* Sin veredicto (menos de 7 días de precios, o se vende solo en HONOR) quedaba un hueco en su
         lugar: ahí van las características, que sustituyen al renglón de resumen. */
      var sp = r || g ? '' : specsDe(p, vv);
      if (sp) res = '';
      var bdg = cfg.badge ? cfg.badge(p) : null;   // etiqueta nutrimental (suplementos)
      return '<article class="cl-card cl-card--v cl-card--n' + (ml ? '' : ' cl-card--solo') + (g ? ' cl-card--gana' : '') + (on ? ' is-sel' : '') + '" data-id="' + esc(p.id) + '">'
        + accionesArriba(p, on, fav, name, !soloAmz) + fotosDe(p, name)
        + '<h3 class="cl-card-name">' + name + '</h3>'
        /* `badgeAbre`: la etiqueta es también el botón que abre los datos (la página quita el de abajo). */
        + (bdg && cfg.badgeAbre ? '<button type="button" class="cl-nutri-badge cl-nutri-ver" data-nutri-open>' + svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', 18, 2.2) + '<span>' + esc(bdg) + '</span></button>'
          : bdg ? '<div class="cl-nutri-badge">' + svg(IC.check, 14, 2.4) + '<span>' + esc(bdg) + '</span></div>' : cfg.sinBadge ? '<div class="cl-nutri-badge is-vend"><span>' + esc(cfg.sinBadge) + '</span></div>' : '')
        + (res ? '<p class="cl-v-res">' + res + '</p>' : '') + social(vmap && vv ? vv : p) + chipsDe(p, vv) + (sp ? '<ul class="cl-specs cl-v-specs">' + sp + '</ul>' : '')
        + '<div class="cl-v-box"><p class="cl-v-precio">' + (g ? c(g.precio) : solo ? c(ho.precio) + (ho.precioAntes > ho.precio ? ' <s>' + c(ho.precioAntes) + '</s>' : '') : soloAmz ? 'Precio en Amazon' : typeof v === 'number' ? c(v) : 'Consulta el precio') + '</p>'
        + (g ? '<p class="cl-v-ver is-bien"><b>' + (typeof vml === 'number' ? 'Más barato en ' + MARCA_N[g.tienda] + '</b><span>' + c(vml - g.precio) + ' menos que en Mercado Libre' : 'Precio en ' + MARCA_N[g.tienda] + '</b><span>' + (g.tienda === 'lentesworld' ? 'Tienda de lentes' : 'Su tienda oficial')) + '</span></p>'
          : r ? '<p class="cl-v-ver is-' + r.k + '"><b>' + r.t + '</b><span>' + r.s + '</span></p>' : '')
        + (ml ? histGrafica(p, vv, r) : solo ? histGrafica(p, vv, 'marca') : '')
        + (g ? btnMarca(p, g, 'Ver en', ' cl-v-prin') : ml ? '<a class="cl-btn-ml" href="' + esc(ml) + '" target="_blank" rel="sponsored nofollow noopener" data-n="' + esc(full(p)) + '" data-v="' + (v || 0) + '">' + ML_IC + '<span>Ver en Mercado Libre</span><span class="cl-v-ir" aria-hidden="true">&#8599;</span></a>' : '') + '</div>'
        + (g ? '<a class="cl-btn-ml cl-v-sec" href="' + esc(ml) + '" target="_blank" rel="sponsored nofollow noopener" data-n="' + esc(full(p)) + '" data-v="' + (vml || 0) + '"><b>' + (typeof vml === 'number' ? c(vml) + ' en' : 'Ver en') + '</b>' + '<span class="cl-v-ml">' + ML_IC + 'Mercado Libre<span class="cl-v-ir" aria-hidden="true">&#8599;</span></span></a>'
          : ho ? btnMarca(p, ho, solo ? 'Ver en' : c(ho.precio) + ' en') : '')
        + amzTira(p, vv)
        + (cfg.extra ? (cfg.extra(p) || '') : '')
        + '</article>';
    }
    /* Producto solo de Temu con la misma forma que los demás. Sin veredicto (su precio se lee a
       mano y no siempre a diario) y sin «Recibir aviso si baja» (su política prohíbe la marca en correos). */
    function cardTemu(p, on) {
      var o = tvend(p), name = esc(cfg.name(p));
      var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(o.fecha || ''));
      var res = (cfg.resumen ? cfg.resumen(p) : []).filter(Boolean).map(esc).join(' · ');
      return '<article class="cl-card cl-card--v cl-card--temu cl-card--n' + (on ? ' is-sel' : '') + '" data-id="' + esc(p.id) + '">'
        + accionesArriba(p, on, false, name, false) + '<div class="cl-card-img"><img src="' + esc(cfg.img(p)) + '" alt="' + name + '" loading="lazy" referrerpolicy="no-referrer"></div>'
        + '<h3 class="cl-card-name">' + name + '</h3>' + (res ? '<p class="cl-v-res">' + res + '</p>' : '') + social(p)
        + '<div class="cl-v-box"><p class="cl-v-precio">' + money(o.precio).replace(' MXN', '') + '</p>'
        + '<p class="cl-v-ver is-temu"><b>En Temu</b><span>' + (m ? 'Precio del ' + (+m[3]) + ' ' + MES_T[(+m[2]) - 1] + ' · ' : '') + 'Enlace de afiliado</span></p>'
        + '<a class="cl-btn-temu" href="' + esc(o.link) + '" target="_blank" rel="sponsored nofollow noopener" data-n="' + esc(full(p)) + '" data-v="' + (o.precio || 0) + '">' + TEMU_IC + '<span>Ver en Temu</span><span class="cl-v-ir" aria-hidden="true">&#8599;</span></a>'
        + '<p class="cl-temu-cod">¿Primera compra en la app? Código <b>' + TEMU_COD + '</b>: 30% de descuento '
        + '<button type="button" class="cl-temu-copy" data-cod="' + TEMU_COD + '">Copiar</button></p></div>'
        + histGrafica(p, undefined, 'temu')
        + (cfg.extra ? (cfg.extra(p) || '') : '') + '</article>';
    }
    function card(p) {
      var on = st.picked.indexOf(String(p.id)) >= 0, fav = favs.has(String(p.id)), vv = V(p), d = vv !== undefined ? dropOf(p, vv) : getDrop(p), v = priceML(p, vv);
      if (cfg.tarjeta === 'veredicto' && (cfg.link(p, vv) || honorOf(p, vv) || (!soloTemu(p) && amzTira(p, vv)))) return cardVeredicto(p, on, fav, vv, v);
      if (cfg.tarjeta === 'veredicto' && soloTemu(p)) return cardTemu(p, on);
      var specs = specsDe(p, vv);
      if (!specs) specs = '<li class="is-none">Especificaciones no disponibles</li>';
      var name = esc(cfg.name(p));
      // Hooks opcionales (los usa hoy el ciclo nutrimental de suplementos). Aditivos: una página
      // que no define badge/extra no cambia en nada.
      var bdg = cfg.badge ? cfg.badge(p) : null;
      var bdgHtml = bdg ? '<div class="cl-nutri-badge">' + svg(IC.check, 14, 2.4) + '<span>' + esc(bdg) + '</span></div>' : '';
      var extraHtml = cfg.extra ? (cfg.extra(p) || '') : '';
      var chips = chipsDe(p, vv), st1 = soloTemu(p);
      return '<article class="cl-card' + (on ? ' is-sel' : '') + (st1 ? ' cl-card--temu' : '') + '" data-id="' + esc(p.id) + '">'
        + '<div class="cl-card-top"><button type="button" class="cl-cmp" data-pick aria-pressed="' + on + '" aria-label="' + (on ? 'Quitar de la comparación: ' : 'Comparar: ') + name + '"><i></i>' + (on ? 'Comparando' : 'Comparar') + '</button>'
        + (st1 ? '' : '<button type="button" class="cl-fav' + (fav ? ' is-on' : '') + '" data-fav aria-pressed="' + fav + '" aria-label="' + (fav ? 'Dejar de recibir avisos de precio: ' : 'Recibir aviso por correo si baja de precio: ') + name + '">'
        + svg(fav ? IC.check : IC.baja, 15, 2.4) + '<span>' + (fav ? 'Aviso activado' : 'Recibir aviso si baja') + '</span></button>') + '</div>'
        + (d ? '<span class="cl-drop">&#8722;' + d.pct + '% · Bajó ' + money(d.ahorro).replace(' MXN', '') + '</span>' : '')
        + '<div class="cl-card-img"><img src="' + esc(cfg.img(p)) + '" alt="' + name + '" loading="lazy" referrerpolicy="no-referrer"></div>'
        + '<h3 class="cl-card-name">' + name + '</h3>' + bdgHtml + social(p) + chips
        + '<ul class="cl-specs">' + specs + '</ul>'
        + stores(p, v, vv, d) + (st1 ? temuSec(p, vv) : secLinks(p, vv)) + extraHtml + '</article>';
    }
    /* Las tiendas de la tarjeta. Con solo Mercado Libre, su caja va a todo lo ancho (como siempre).
       Cuando hay oferta de HONOR, las dos cajas van LADO A LADO en dos columnas. */
    function stores(p, v, vv, d) {
      var hb = honorBox(p, vv), ab = amzTira(p, vv);
      var mlLink = cfg.link ? cfg.link(p, vv) : '';
      var mlHas = !!(mlLink && mlLink !== 'null' && mlLink !== 'undefined');
      var tb = !mlHas && !hb ? temuBox(p) : '';
      if (tb) return '<div class="cl-stores cl-stores--solo">' + tb + '</div>' + ab; // producto solo-Temu
      if (!hb) return (mlHas ? mlBox(p, v, vv, d) : '') + ab;
      if (!mlHas) return '<div class="cl-stores cl-stores--solo">' + hb + '</div>' + ab; // producto solo-HONOR
      return '<div class="cl-stores">' + mlBox(p, v, vv, d) + hb + '</div>' + ab;
    }
    /* Tercera tienda: AMAZON, y SIN PRECIO — por eso es una tira y no una caja.
       Las Participation Requirements de Associates solo dejan enseñar un precio de Amazon si lo
       sirve su propio enlace o si viene de la PA API, y lo obtenido por la API no se puede
       guardar más de 24 horas. Nuestro precio se mide una vez al día, así que de Amazon va el
       BOTÓN y nada más. Una caja como la de Mercado Libre o la de HONOR, con su hueco de precio
       vacío, se leería como un dato que falta; una tira a lo ancho, debajo, se lee como lo que
       es: la otra tienda donde está este producto. Por el mismo motivo no van aquí sus estrellas
       ni sus reseñas (§28) ni sus imágenes, que no se pueden almacenar.
       El enlace llega en el array de la página, no de la base: lo escribe
       `sync-links-amazon.mjs`, que descarta el que no tiene ASIN, el que no lleva nuestro tag y
       el que comparte ASIN con otro producto. Si `pausaAmz` está puesta, `sync-pausas.js` deja
       `linkAmz` en null y la tira no se pinta sola. */
    function amzTira(p, vv) {
      var o = (vv && typeof vv === 'object' && vv.linkAmz) ? vv : p;
      var l = o && o.linkAmz;
      if (!l || l === 'null' || l === 'undefined') return '';
      return '<a class="cl-amz" href="' + esc(l) + '" target="_blank" rel="sponsored nofollow noopener"'
        + ' data-n="' + esc(full(p)) + '" data-v="0"'
        + ' title="Su precio de Amazon no se publica aquí: Amazon solo permite enseñarlo si viene de su API y ese dato caduca en 24 horas. Ábrelo para ver el de hoy.">'
        + '<span>Ver en</span>' + AMZ_IC + '<span aria-hidden="true">&#8599;</span></a>';
    }
    /* EL MÍNIMO DE 30 DÍAS, EN LA TARJETA (fase 2, dic-2026).
       El histórico vivía solo detrás de un clic y casi nadie lo daba: `historico_abrir`
       llevaba 2 eventos en 28 días. Un precio suelto no dice nada («¿$24,899 es caro?»);
       al lado de lo más barato del mes, sí. La cifra la escribe `sync-min30.mjs` en un
       bloque JSON de la propia página, así que NO se baja nada: el histórico publicado
       pesa 1.3 MB entre todas las categorías y el sitio lo pide a propósito solo al abrir
       la primera ventana.
       Sale de la MISMA fuente que esa ventana (`assets/data/historico/<cat>.json`), para
       que las dos no puedan decir cifras distintas del mismo producto. Sin dato suficiente
       (menos de 7 registros) no se pinta nada: no se interpola ni se rellena. */
    /* SE LEE AL USARLO, NO AL CARGAR (21-dic-2026). Este archivo se carga con un
       <script src> normal, sin defer, y `sync-min30.mjs` escribe el blob DESPUES,
       junto al bloque de pausas: al arrancar el script el elemento todavia no
       existe en el DOM. Leerlo aqui arriba dejaba MIN30 vacio siempre y la linea
       del minimo no se pintaba en ninguna tarjeta, en silencio y sin error de
       consola. Se lee la primera vez que hace falta —ya con la pagina parseada—
       y se guarda. No vale moverlo arriba en el HTML: el orden lo decide cada
       pagina y volveria a romperse en la siguiente que se genere. */
    var MIN30 = null, MIN30_DIAS = 0, MIN30_DESDE = '';
    function min30Datos() {
      if (MIN30) return MIN30;
      MIN30 = {};
      try {
        var e = document.getElementById('cl-min30');
        if (!e) return MIN30;
        MIN30 = JSON.parse(e.textContent || '{}');
        MIN30_DIAS = parseInt(e.getAttribute('data-dias'), 10) || 0;
        MIN30_DESDE = e.getAttribute('data-desde') || '';
      } catch (e) { MIN30 = {}; }
      return MIN30;
    }
    /* «30 días» solo cuando de verdad son 30. Hasta el 25-dic-2026 la ventana
       comparable es más corta, porque el 25-nov cambió de dónde sale el precio
       (del catálogo al de nuestra publicación) y mezclar las dos reglas
       fabricaría rebajas que no ocurrieron. El rótulo lo dice y se corrige solo. */
    function rotulo30() {
      min30Datos();
      return MIN30_DIAS >= 30 ? 'Mínimo de 30 días' : 'Mínimo desde el ' + dia(MIN30_DESDE);
    }
    function min30(p, v) {
      var m = min30Datos()[p.id];
      if (!m || typeof v !== 'number') return '';
      var min = m[0], fecha = m[1];
      if (typeof min !== 'number' || min <= 0) return '';
      // Hoy ESTÁ en el mínimo: es la noticia, y se dice como noticia.
      if (v <= min) {
        return '<p class="cl-min30 is-low">' + (MIN30_DIAS >= 30
          ? 'Está en su precio más bajo de 30 días'
          : 'Es lo más barato que hemos visto desde el ' + dia(MIN30_DESDE)) + '</p>';
      }
      var dif = v - min;
      var repetida = MIN30_DIAS < 30 && fecha === MIN30_DESDE;
      return '<p class="cl-min30">' + rotulo30() + ': <b>' + money(min).replace(' MXN', '') + '</b>'
        + (fecha && !repetida ? ' <span>(' + dia(fecha) + ')</span>' : '')
        + ' · hoy está ' + money(dif).replace(' MXN', '') + ' arriba</p>';
    }
    /* 2026-11-17 → «17 nov». Se parte la cadena: `new Date('2026-11-17')` es UTC y en
       México adelanta la fecha un día. */
    var MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    function dia(iso) {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
      return m ? (+m[3]) + ' ' + MES3[(+m[2]) - 1] : '';
    }
    function mlBox(p, v, vv, d) {
      return '<div class="cl-price"><div class="cl-price-store">' + ML_IC + '<span>Mercado<br>Libre</span></div>'
        + '<div class="cl-price-row">' + (typeof v === 'number' ? '<strong>' + money(v) + '</strong>' : '<strong>Consulta el precio</strong>') + (d ? '<s>' + money(d.antes) + '</s>' : '') + '</div>'
        + min30(p, v) + buy(p, v, vv) + '</div>';
    }
    /* Segunda tienda: HONOR. Caja con el logo oficial y un botón BLANCO de letras negras (identidad
       de la marca). Solo se pinta si el producto trae una oferta de HONOR vendible en su `ofertas[]`
       (link + precio y no pausada/agotada). No inventa nada: sin oferta de HONOR, la tarjeta queda
       igual que siempre (solo Mercado Libre). */
    function honorOf(p, vv) {
      // La oferta vive en el producto (páginas planas) o en la VARIANTE seleccionada (familias).
      return hvend((vv && typeof vv === 'object' && Array.isArray(vv.ofertas)) ? vv : p);
    }
    function honorBox(p, vv) {
      var o = honorOf(p, vv); if (!o) return '';
      var antes = (typeof o.precioAntes === 'number' && o.precioAntes > o.precio) ? '<s>' + money(o.precioAntes) + '</s>' : '';
      return '<div class="cl-price cl-price--honor"><div class="cl-price-store">' + MARCA_IC[o.tienda] + '</div>'
        + '<div class="cl-price-row"><strong>' + money(o.precio) + '</strong>' + antes + '</div>'
        + '<a class="cl-btn-honor" href="' + esc(o.link) + '" target="_blank" rel="sponsored nofollow noopener" data-n="' + esc(full(p)) + '" data-v="' + (o.precio || 0) + '" data-t="' + o.tienda + '"><span>Ver en</span> ' + MARCA_IC[o.tienda] + ' <span aria-hidden="true">&#8599;</span></a></div>';
    }
    /* Tercera tienda con precio: TEMU. Lleva la clase de HONOR para heredar la caja neutra (las
       reglas de la caja amarilla de ML se aplican a `.cl-price:not(.cl-price--honor)`).
       No pinta el precio tachado de Temu: es su «precio de mercado», no uno anterior medido. */
    var MES_T = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    function temuBtn(p) {
      var o = tvend(p); if (!o) return '';
      return '<a class="cl-btn-temu" href="' + esc(o.link) + '" target="_blank" rel="sponsored nofollow noopener" data-n="' + esc(full(p)) + '" data-v="' + (o.precio || 0) + '">' + TEMU_IC + '<span>Ver ' + money(o.precio).replace(' MXN', '') + ' en Temu</span> <span aria-hidden="true">&#8599;</span></a>';
    }
    function temuBox(p) {
      var o = tvend(p); if (!o) return '';
      var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(o.fecha || ''));
      /* Temu exige que la divulgación vaya pegada al enlace, no solo en el pie (Anexo B de su política). */
      var cuando = (m ? 'Precio del ' + (+m[3]) + ' ' + MES_T[(+m[2]) - 1] + ' · ' : '') + 'Enlace de afiliado';
      return '<div class="cl-price cl-price--honor cl-price--temu"><div class="cl-price-store">' + TEMU_IC + '<span class="cl-temu-ic">Temu</span></div>'
        + '<div class="cl-price-row"><strong>' + money(o.precio) + '</strong></div>'
        + (cuando ? '<p class="cl-temu-f">' + cuando + '</p>' : '')
        + '<a class="cl-btn-temu" href="' + esc(o.link) + '" target="_blank" rel="sponsored nofollow noopener" data-n="' + esc(full(p)) + '" data-v="' + (o.precio || 0) + '">' + TEMU_IC + '<span>Ver en Temu</span><span class="cl-v-ir" aria-hidden="true">&#8599;</span></a>'
        /* Código de referido de la cuenta de afiliado (25-dic-2026). Temu exige verlo publicado para
           verificar el sitio como fuente de tráfico. El 30 % es para usuarios NUEVOS de la app y lo
           aplica Temu al pagar: el precio de la tarjeta no se rebaja, igual que los cupones de eSIM. */
        + '<p class="cl-temu-cod">¿Primera compra en la app de Temu? Código <b>' + TEMU_COD + '</b>: 30% de descuento '
        + '<button type="button" class="cl-temu-copy" data-cod="' + TEMU_COD + '">Copiar</button></p></div>';
    }
    /* Enlace a la PAGINA de precio del producto (/precios/<sec>/<slug>/).
       El mapa id -> slug lo deja `generar-paginas-producto.mjs` en un blob,
       porque el listado conoce el id y no el slug. Se lee DIFERIDO, igual que
       el del mínimo: en varias páginas el blob se escribe después de este
       script, así que leerlo al cargar lo encontraría vacío — fue justo el
       fallo que dejó el mínimo sin pintarse en ninguna tarjeta (dic-2026). */
    var PPAG = null, PPAG_SEC = '';
    function ppagDatos() {
      if (PPAG) return PPAG;
      PPAG = {};
      try {
        var e = document.getElementById('cl-ppag');
        if (!e) return PPAG;
        PPAG = JSON.parse(e.textContent || '{}');
        PPAG_SEC = e.getAttribute('data-sec') || '';
      } catch (err) { PPAG = {}; }
      return PPAG;
    }
    function ppagBtn(p, vv) {
      var m = ppagDatos();
      /* En las paginas de familias (iPhone, Android) la tarjeta es el MODELO y
         el blob lleva ids de VARIANTE, asi que `p.id` no casa con nada: 0 de 7
         enlaces en iPhone. El id de la variante elegida es el mismo que ya
         resuelve el historico (`cfg.histId`), asi que se reusa en vez de
         inventar otra forma de averiguarlo; al cambiar de capacidad la tarjeta
         se vuelve a pintar, y el enlace cambia con ella. */
      var vid = cfg.histId ? cfg.histId(p, vv) : null;
      var slug = (vid != null && m[vid]) || m[p.id] || m[String(p.id)];
      if (!slug || !PPAG_SEC) return '';
      return '<a class="cl-ppag-b" href="/precios/' + esc(PPAG_SEC) + '/' + esc(slug) + '/"'
        + ' data-ppag="' + esc(String(p.id)) + '">'
        + svg(IC.doc, 15, 1.8) + '<span class="lg">Ficha completa</span><span class="xs">Ficha</span>' + svg(IC.arrow, 14, 2.4) + '</a>';
    }
    /* Histórico de precio: una sola línea al pie de la tarjeta. NO expande la tarjeta: abre una
       ventana superpuesta (cmx-historico.js), donde sí caben las fechas, los precios y el registro. */
    /* Las herramientas de la tarjeta, en UNA fila de enlaces chicos debajo de las
       tiendas. Antes eran dos botones de ancho completo con borde (uno verde) y se leían
       tan importantes como «Ver en Mercado Libre». Conservan su clase y su data-*, que
       es de lo que cuelgan los clics y los eventos. */
    function secLinks(p, vv) {
      var h = histBtn(p, vv), g = ppagBtn(p, vv);
      if (!h && !g) return '';
      return '<div class="cl-sec">' + h + g + '</div>';
    }
    function temuSec(p, vv) { var h = histBtn(p, vv); return h ? '<div class="cl-sec">' + h + '</div>' : ''; }
    function histBtn(p, vv) {
      if (!cfg.historico || !window.cmxHist) return '';
      var hid = cfg.histId ? cfg.histId(p, vv) : p.id;
      if (hid == null || hid === '') return '';
      return '<button type="button" class="cl-hist-b" data-hist="' + esc(hid) + '">'
        + svg(IC.chart, 16, 1.8) + '<span class="lg">Histórico de precio · 30 días</span><span class="sm">Histórico · 30 días</span><span class="xs">Histórico</span>'
        + svg(IC.arrow, 15, 2.4) + '</button>';
    }
    function abrirHist(btn) {
      var art = btn.closest('.cl-card'), pid = String(art.getAttribute('data-id'));
      var p = byId[pid], vv = p ? V(p) : undefined;
      window.cmxHist.abrir(btn.getAttribute('data-hist'), {
        nombre: p ? cfg.name(p) : '', img: p ? cfg.img(p) : '',
        chip: vmap && vv !== undefined ? vmap.chip(vv) : '',
        precio: p ? priceML(p, vv) : null, section: cfg.section, origen: 'tarjeta',
        otra: p && cfg.link(p, vv) ? honorOf(p, vv) : null,
        /* Para las alertas por correo: la MISMA pareja (categoría, id) con la que
           esta página escribe los guardados, que no siempre es la del histórico
           (ahí el id puede ser el de una variante). */
        favKey: cfg.favKey || cfg.section, favId: p ? idPrecio(p, vv) : pid, favPid: pid,
        link: p ? (cfg.link(p, vv) || (honorOf(p, vv) || tvend(p) || {}).link || '') : '', nombreFull: p ? full(p) : '',
      });
    }
    /* UN SOLO BOTÓN PROTAGONISTA (22-dic-2026). Los clics a tienda por página vista
       bajaron de 14% a 10% mientras crecía todo lo demás que se puede pulsar en la
       tarjeta (histórico, aviso, página de precio, comparar). El botón de Mercado Libre
       lleva ahora la cifra dentro —«Ver $7,999 en Mercado Libre»—, así que dice qué se
       va a encontrar al otro lado, y las herramientas bajan a una fila de enlaces chicos
       (secLinks). Sin precio conocido, el texto de siempre. */
    function buy(p, v, vv) {
      var cifra = typeof v === 'number' && v > 0 ? money(v).replace(' MXN', '') : '';
      var lg = cifra ? 'Ver ' + cifra + ' en Mercado Libre' : 'Ver en Mercado Libre';
      // «Ver » va aparte: en la tarjeta más angosta (celular de 320-360 px) se quita y queda «$25,002 en ML».
      var sm = cifra ? '<i class="cl-bv">Ver </i>' + cifra + ' en ML' : 'Ver en ML';
      return '<a class="cl-btn-ml" href="' + esc(cfg.link(p, vv)) + '" target="_blank" rel="sponsored nofollow noopener" data-n="' + esc(full(p)) + '" data-v="' + (v || 0) + '">' + ML_IC + '<span class="lg">' + lg + '</span><span class="sm">' + sm + '</span> <span aria-hidden="true">&#8599;</span></a>';
    }

    /* ¿Este producto se vende también en HONOR? La oferta vive en el producto (páginas planas) o
       en alguna de sus variantes (páginas de familias), así que hay que mirar en los dos sitios. */
    function conHonor(p) {
      var es = function (x) { var o = hvend(x); return !!o && o.tienda === 'honor'; };
      if (es(p)) return true;
      var l = vmap ? (vmap.list(p) || []) : [];
      for (var i = 0; i < l.length; i++) if (es(l[i])) return true;
      return false;
    }

    /* Con qué id quedó pedido el aviso de cada modelo: la persona puede cambiar de capacidad
       después, y apagarlo tiene que quitar el que pidió, no el que tiene delante. */
    function avisoVar(pid, val) {
      var k = 'cmx-aviso-var:' + (cfg.favKey || cfg.section), m = {};
      try { m = JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { m = {}; }
      if (val === undefined) return m[pid] || '';
      if (val) m[pid] = val; else delete m[pid];
      try { localStorage.setItem(k, JSON.stringify(m)); } catch (e) {}
      return val;
    }

    /* Un aviso pedido desde la ventana del histórico enciende también su tarjeta. */
    window.addEventListener('cmx:aviso-pedido', function (e) {
      var d = e.detail || {}, pid = String(d.pid || '');
      if (!byId[pid] || favs.has(pid)) return;
      favs.add(pid); if (d.id !== pid) avisoVar(pid, d.id);
      try { localStorage.setItem(favKey, JSON.stringify(Array.from(favs))); } catch (err) {}
      syncMeta(); render();
    });

    /* ── Listado ── */
    /* BUEN PRECIO PRIMERO (decisión de Alan, dic-2026), en las páginas con tarjeta de veredicto.
       Escalones: con rebaja real frente a lo habitual, en su mínimo sin esa rebaja, normal, y al
       final lo que hoy está alto. Dentro de cada uno se conserva el orden de `cfg.rank`. */
    /* El módulo de avisos se carga aparte y en un celular lento puede llegar después del
     primer toque: se le espera (10 s) en vez de encender un «Aviso activado» sin aviso. */
  function conAlertas(fn) {
    var n = 0;
    (function mira() { if (window.cmxAlertas || n++ > 100) fn(window.cmxAlertas || null); else setTimeout(mira, 100); })();
  }

  function escalon(p) {
      var pm = priceML(p), r = veredicto(p, pm), pb = price(p), m = min30Datos()[idPrecio(p)];
      /* Más barato en la tienda de la marca: cuenta como rebaja si baja de lo que cuesta hoy en ML y de lo habitual. */
      if (typeof pb === 'number' && typeof pm === 'number' && pb < pm && pb <= Math.min(pm, m && m[4] || pm) * (1 - V_MARGEN)) return 0;
      if (!r) return 2;
      return r.k === 'alto' ? 3 : r.k === 'igual' ? 2 : r.ahorra ? 0 : 1;
    }
    function sorted(list) {
      var a = list.slice();
      if (st.sort === 'precio-asc') a.sort(function (x, y) { return (price(x) == null ? Infinity : price(x)) - (price(y) == null ? Infinity : price(y)); });
      else if (st.sort === 'precio-desc') a.sort(function (x, y) { return (price(y) || 0) - (price(x) || 0); });
      else if (cfg.rank) a.sort(function (x, y) { return cfg.rank(y) - cfg.rank(x); });
      /* LAS DE HONOR PRIMERO (decisión de Alan, dic-2026). Es la segunda tienda del sitio y sus
         fichas quedaban repartidas por el listado, así que quien venía buscando una HONOR tenía
         que bajar hasta encontrarla. Solo toca el orden POR DEFECTO: si la persona ordena por
         precio manda su orden, que ahí lo que importa es la cifra y no la tienda. `sort` es
         estable, así que dentro del grupo se conserva el orden que acaba de fijar `cfg.rank`. */
      /* `cfg.alFinal(p)`: lo que no es el producto que se vino a buscar (los accesorios entre los
         controles) va después de todo lo demás en el orden por defecto. */
      if (st.sort === 'default' && cfg.tarjeta === 'veredicto') a.sort(function (x, y) {
        return (cfg.alFinal ? (cfg.alFinal(x) ? 1 : 0) - (cfg.alFinal(y) ? 1 : 0) : 0) || escalon(x) - escalon(y);
      });
      /* Con la tarjeta de veredicto el orden se llama «Buen precio primero» y manda el precio:
         ahí HONOR queda en el lugar que le toque (decisión de Alan, 24-dic-2026). */
      else if (st.sort === 'default') a.sort(function (x, y) { return (conHonor(y) ? 1 : 0) - (conHonor(x) ? 1 : 0); });
      /* `cfg.intercalar: N` (piloto Temu, 25-dic-2026): en el orden por defecto, una ficha
         solo-Temu cada N de las demás. Sin esto se irían todas al final, porque no traen las
         características que puntúa `cfg.rank`. Ordenado por precio, manda la cifra. */
      if (st.sort === 'default' && cfg.intercalar > 0) {
        var sube = function (x) { return soloTemu(x) && !(cfg.alFinal && cfg.alFinal(x)); };
        var tm = a.filter(sube), resto = a.filter(function (x) { return !sube(x); });
        if (tm.length && resto.length) {
          var out = [], n = cfg.intercalar;
          resto.forEach(function (x, i) { out.push(x); if ((i + 1) % n === 0 && tm.length) out.push(tm.shift()); });
          a = out.concat(tm);
        }
      }
      return a;
    }
    function guiaAmz(g) {
      return '<a class="cl-guia" href="' + g.u + '" data-guia-amz="' + esc(g.t) + '"><span class="cl-guia-tag">Guía de compra</span>'
        + '<span class="cl-guia-img"><img src="' + g.i + '" alt="" loading="lazy" referrerpolicy="no-referrer"></span>'
        + '<b class="cl-guia-t">' + esc(g.t) + '</b><span class="cl-guia-d">' + esc(g.d) + '</span><span class="cl-guia-p">' + g.p.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</span>'
        + '<span class="cl-amz cl-guia-b"><span>Opciones en</span>' + AMZ_IC + '<span aria-hidden="true">&#8594;</span></span></a>';
    }
    function render() {
      var list = sorted(items.filter(pass)), chips = activeChips();
      var chipHtml = chips.map(function (c) { return '<button type="button" class="cl-chip" data-chip="' + esc(c.k) + '" aria-label="Quitar filtro ' + esc(c.label) + '">' + esc(c.label) + '</button>'; }).join('');
      $('cl-chips').innerHTML = chipHtml + (chips.length ? '<button type="button" class="cl-chips-clear" data-clear-chips>' + svg(IC.trash, 15) + ' Limpiar filtros</button>' : '');
      $('cl-count').textContent = list.length + ' ' + noun(list.length) + (st.max != null ? ' · hasta ' + money(st.max) : '');
      var act = $('cl-f-active'); if (act) { act.textContent = chips.length + (chips.length === 1 ? ' filtro activo' : ' filtros activos'); act.classList.toggle('is-on', chips.length > 0); }
      var ob = $('cl-open-n'); if (ob) { ob.textContent = chips.length; ob.classList.toggle('is-on', chips.length > 0); }
      var ap = $('cl-f-apply'); if (ap) ap.innerHTML = 'Ver ' + list.length + ' ' + noun(list.length) + ' ' + svg(IC.arrow, 18, 2.6);
      var nf = items.filter(function (p) { return favs.has(String(p.id)); }).length;
      var fn = $('cl-fav-n'); if (fn) fn.textContent = '(' + nf + ')';
      var sb = $('cl-saved'); if (sb) { $('cl-saved-n').textContent = nf; sb.setAttribute('aria-pressed', st.favOnly); sb.classList.toggle('has-favs', nf > 0); sb.setAttribute('aria-label', (st.favOnly ? 'Mostrar todos los productos' : 'Ver solo los productos cuyo precio sigo') + ' (' + nf + ')'); }
      var rv = $('cl-range-val'); if (rv) rv.textContent = st.max == null ? 'Sin límite' : 'Hasta: ' + money(st.max);
      var grid = $('cl-grid'), empty = $('cl-empty'), more = $('cl-more');
      if (!list.length) {
        grid.innerHTML = ''; more.hidden = true; empty.hidden = false; stick();
        empty.innerHTML = EMPTY_ART + '<h2>No encontramos ' + esc(cfg.noun.many) + ' con esos filtros</h2><p>Prueba quitando o ajustando alguno de los filtros:</p><div class="cl-chips">' + chipHtml + (st.favOnly ? '<button type="button" class="cl-chip" data-chip="fav" aria-label="Dejar de ver solo guardados">Solo guardados</button>' : '') + '</div><button type="button" class="cl-btn-green" data-clear>' + esc(cfg.noun.all) + ' ' + svg(IC.arrow, 18, 2.6) + '</button>';
        return;
      }
      empty.hidden = true;
      var cards = list.slice(0, st.shown).map(card);
      /* `cfg.alFinalTitulo`: rótulo donde empieza lo que `cfg.alFinal` manda abajo (suplementos sin
         tabla nutrimental). Solo en el orden por defecto, que es el único que los separa. */
      if (cfg.alFinalTitulo && st.sort === 'default') {
        var corte = list.findIndex(cfg.alFinal);
        if (corte >= 0 && corte < cards.length) cards[corte] = '<div class="cl-corte"><h2>' + esc(cfg.alFinalTitulo) + '</h2><p>' + esc(cfg.alFinalTexto || '') + '</p></div>' + cards[corte];
      }
      if (!chips.length && !st.favOnly && list.length > 4) (GUIAS_AMZ[cfg.section] || []).forEach(function (g, i) {
        var en = 4 + i * 9; if (cards.length >= en) cards.splice(en, 0, guiaAmz(g)); // la 5ª ficha, y si hay otra, la 14ª
      });
      grid.innerHTML = cards.join('');
      more.hidden = list.length <= st.shown;
      if (!more.hidden) more.firstElementChild.textContent = 'Mostrar más (' + (list.length - st.shown) + ' restantes)';
      stick();
      if (cfg.tarjeta === 'veredicto') { clearTimeout(render._c); render._c = setTimeout(pintaCurvas, st.curvas ? 0 : 300); st.curvas = 1; }
    }

    /* ── Selección y dock ── */
    function toast(msg) {
      var t = $('cl-toast'); if (!t) return;
      t.textContent = msg; t.classList.add('is-on');
      clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('is-on'); }, 2600);
    }
    function pick(id) {
      id = String(id);
      var i = st.picked.indexOf(id);
      if (i >= 0) st.picked.splice(i, 1);
      else { if (st.picked.length >= 3) { toast('Máximo 3 productos. Quita uno para agregar otro.'); return; } st.picked.push(id); ga('click_seleccionar_comparar', { page_section: cfg.section, value: st.picked.length }); }
      dock(); render();
    }
    function dock() {
      var el = $('cl-dock'), n = st.picked.length; if (!el) return;
      var sn = $('cl-step-n'); if (sn) { sn.textContent = n + '/' + Math.max(3, n); sn.classList.toggle('is-on', n > 0); }
      el.classList.toggle('is-on', n > 0);
      document.body.classList.toggle('has-dock', n > 0);
      if (!n) { el.classList.remove('is-open'); return; }
      var slots = st.picked.map(function (id) {
        var p = byId[id];
        return '<div class="cl-dock-item"><img src="' + esc(cfg.img(p)) + '" alt="" referrerpolicy="no-referrer"><span>' + esc(short(p)) + '</span><button type="button" data-unpick="' + esc(id) + '" aria-label="Quitar ' + esc(short(p)) + ' de la comparación">×</button></div>';
      }).join('');
      if (n < 2) slots += '<div class="cl-dock-empty">Elige otro producto para comparar</div>';
      el.querySelector('.cl-dock-items').innerHTML = slots;
      el.querySelector('.cl-dock-lead b').textContent = n === 1 ? '1 producto elegido' : 'Comparando ' + n + ' productos';
      el.querySelector('.cl-dock-lead span').textContent = n === 1 ? 'Elige al menos otro' : n >= 3 ? 'Máximo alcanzado' : 'Puedes agregar uno más';
      el.querySelector('.cl-dock-go').disabled = n < 2;
    }
    function short(p) {
      var s = full(p); if (s.length <= 40) return s;
      s = s.slice(0, 40); var i = s.lastIndexOf(' '); return (i > 18 ? s.slice(0, i) : s) + '…';
    }

    /* ── Comparativa completa ── */
    function compare() {
      var ps = st.picked.map(function (id) { return byId[id]; }).filter(Boolean);
      if (ps.length < 2) return;
      /* Con una ficha solo-Temu en la comparación, la fila de precio y los avisos dejan de decir
         «Mercado Libre» a secas: cada precio dice de qué tienda es. */
      var hayTemu = ps.some(soloTemu);
      /* De qué tienda es el precio que se compara: la más barata del producto. */
      var marcaDe = function (p) { return cfg.link(p, V(p)) ? gana(p, V(p)) : honorOf(p, V(p)); };
      var varias = hayTemu || ps.some(marcaDe);
      var tiendaDe = function (p) { return soloTemu(p) ? 'Temu' : 'Mercado Libre'; };
      var precioDe = function (p) { var o = marcaDe(p); return o ? MARCA_N[o.tienda] : tiendaDe(p); };
      var rows = [{ id: 'precio', label: varias ? 'Precio más bajo' : 'Precio en Mercado Libre', icon: 'tag', get: function (p) { var v = price(p, V(p)); return typeof v === 'number' ? money(v) + (varias ? ' en ' + precioDe(p) : '') : null; }, score: function (p) { var v = price(p, V(p)); return typeof v === 'number' ? -v : null; }, why: 'menor precio', pick: 'Buscas el precio más bajo' }].concat(cfg.compare.rows, cfg.compare.extra ? cfg.compare.extra(ps) : []);
      var wins = ps.map(function () { return []; });
      var body = rows.map(function (r) {
        /* `grupo`: renglón de título. `html(p)`: celda ya armada (la foto de la etiqueta). */
        if (r.grupo) return '<tr class="cl-row-g"><td colspan="' + (ps.length + 1) + '"><b>' + esc(r.grupo) + '</b>' + (r.nota ? '<small>' + esc(r.nota) + '</small>' : '') + '</td></tr>';
        if (r.html) return '<tr><td><span class="cl-row-lbl">' + svg(IC[r.icon] || IC.tag, 18) + esc(r.label) + '</span></td>' + ps.map(function (p) { return '<td>' + r.html(p) + '</td>'; }).join('') + '</tr>';
        var vals = ps.map(function (p) { return r.get(p, V(p)); }), sc = r.score ? ps.map(function (p) { return r.score(p, V(p)); }) : ps.map(function () { return null; });
        if (vals.every(function (v) { return v == null || v === ''; })) return '';
        var known = sc.filter(function (x) { return x != null; }), best = null;
        if (known.length >= 2 && Math.max.apply(null, known) > Math.min.apply(null, known)) best = Math.max.apply(null, known);
        /* Semáforo (cfg.compare.semaforo): verde el dato más alto, rojo el más bajo, amarillo lo de en medio.
           `nivel(p, ps)` ordena sin contar para el veredicto; si no está, manda `score`. Empate total: sin color. */
        var nv = cfg.compare.semaforo ? (r.nivel ? ps.map(function (p) { return r.nivel(p, ps); }) : sc) : [], nk = nv.filter(function (x) { return x != null; });
        var nMax = Math.max.apply(null, nk), nMin = Math.min.apply(null, nk), color = nk.length >= 2 && nMax > nMin;
        var lv = function (i) { return !color || nv[i] == null ? null : nv[i] === nMax ? ['a', '▲'] : nv[i] === nMin ? ['c', '▼'] : ['b', '●']; };
        var LUGAR = { a: 'Primer lugar', b: 'En medio', c: 'Último lugar' };
        var cells = vals.map(function (v, i) {
          /* `aplica(p)` (opcional): un mouse no tiene tamaño de teclado; eso no es un dato que falte. */
          if ((v == null || v === '') && r.aplica && !r.aplica(ps[i])) return '<td class="cl-nd">No aplica</td>';
          if ((v == null || v === '') && r.falta) return '<td class="cl-nd">Sin dato<small>' + esc(r.falta(ps[i])) + '</small></td>';
          if (v == null || v === '') return '<td class="cl-nd">Sin dato<small>Verifícalo en la publicación de ' + precioDe(ps[i]) + '</small></td>';
          var win = best != null && sc[i] === best;
          if (win) wins[i].push(r);
          var n = lv(i);
          var fu = r.fuente ? r.fuente(ps[i]) : null;   // de dónde sale el dato: la etiqueta o el vendedor
          return '<td' + (r.largo ? ' class="cl-largo"' : '') + '>' + (win ? '<span class="cl-best">' + esc(v) + '</span>' : n ? '<span class="cl-lv cl-lv-' + n[0] + '"><i aria-hidden="true">' + n[1] + '</i>' + esc(v) + '<span class="cl-sr"> (' + LUGAR[n[0]] + ')</span></span>' : esc(v)) + (fu ? '<small class="cl-fuente">' + esc(fu) + '</small>' : '') + '</td>';
        }).join('');
        return '<tr><td><span class="cl-row-lbl">' + svg(IC[r.icon] || IC.tag, 18) + esc(r.label) + '</span>' + (r.nota ? '<small class="cl-fuente">' + esc(r.nota) + '</small>' : '') + '</td>' + cells + '</tr>';
      }).join('');
      var head = ps.map(function (p) { return '<th><div class="cl-th"><img src="' + esc(cfg.img(p)) + '" alt="' + esc(cfg.name(p)) + '" referrerpolicy="no-referrer"><b>' + esc(full(p)) + '</b>' + (soloTemu(p) ? temuBtn(p) : marcaDe(p) ? btnMarca(p, marcaDe(p), 'Ver en') : buy(p, priceML(p, V(p)), V(p))) + '</div></th>'; }).join('');

      // Veredicto: solo hay ganador si un producto gana en más criterios que los demás (y al menos en 2)
      /* Un criterio vale 1 punto, salvo que la categoría diga otra cosa con `vale` (número o función del producto) */
      var counts = wins.map(function (w, i) { return w.reduce(function (t, r) { var v = typeof r.vale === 'function' ? r.vale(ps[i]) : r.vale; return t + (v == null ? 1 : v); }, 0); }), top = Math.max.apply(null, counts);
      var pickDe = function (r, p) { return (typeof r.pick === 'function' ? r.pick(p) : r.pick) + '.'; };
      var leaders = counts.filter(function (c) { return c === top; }).length, W = top >= 2 && leaders === 1 ? counts.indexOf(top) : -1;
      if (W >= 0 && wins[W].length < 2) W = -1;
      var list = function (w) { return w.map(function (r) { return r.why; }).join(', ').replace(/, ([^,]*)$/, ' y $1'); };
      var resumen = '', ticks = function (a) { return '<ul class="cl-ticks">' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; };
      if (W >= 0) {
        resumen = '<p><b>' + esc(short(ps[W])) + '</b> destaca por ' + esc(list(wins[W])) + '.</p>';
        ps.forEach(function (p, i) { if (i !== W && wins[i].length) resumen += '<p><b>' + esc(short(p)) + '</b> es mejor en ' + esc(list(wins[i])) + '.</p>'; });
      } else if (top > 0) {
        resumen = '<p>No hay un ganador claro: cada uno sobresale en algo distinto.</p>';
        ps.forEach(function (p, i) { if (wins[i].length) resumen += '<p><b>' + esc(short(p)) + '</b> destaca por ' + esc(list(wins[i])) + '.</p>'; });
      } else resumen = '<p>Con los datos disponibles no hay diferencias que permitan declarar un ganador. Revisa las características en la tabla.</p>';
      var nRows = (body.match(/<tr>/g) || []).length;
      var veredicto = W >= 0
        ? '<div class="cl-winner">Ganador en general:<b>' + esc(short(ps[W])) + '</b></div><h4>Destaca por:</h4>' + ticks(wins[W].map(function (r) { return r.why.charAt(0).toUpperCase() + r.why.slice(1) + '.'; }))
        : '<div class="cl-winner">Sin ganador en general<b>Depende de lo que priorices</b></div>';
      ps.forEach(function (p, i) {
        if (i === W || !wins[i].length) return;
        veredicto += '<div class="cl-note"><h4>Elige el ' + esc(short(p)) + ' si:</h4>' + ticks(wins[i].map(function (r) { return pickDe(r, p); })) + '</div>';
      });
      if (W >= 0) veredicto += '<div class="cl-note"><h4>Elige el ' + esc(short(ps[W])) + ' si:</h4>' + ticks(wins[W].map(function (r) { return pickDe(r, ps[W]); })) + '</div>';

      var logo = '<img src="/logopng.png" alt="">';
      /* Si la comparativa se abrió desde una guía (cmx-guia.js deja 'cmx:volver'), se puede volver a ella o quedarse en la categoría */
      var from = null; try { from = JSON.parse(sessionStorage.getItem('cmx:volver') || 'null'); } catch (e) {}
      if (from && !/^\/[a-z0-9\/-]*$/.test(from.u || '')) from = null;
      var backBar = from
        ? '<div class="cl-cmp-back cl-cmp-back--2"><a href="' + esc(from.u) + '" data-cmp-guia>' + svg(IC.back, 20, 2.6) + ' Volver a la guía</a><button type="button" class="cl-cmp-cat" data-cmp-close>Ver ' + esc(cfg.title) + '</button><span></span>'
        : '<div class="cl-cmp-back"><button type="button" data-cmp-close>' + svg(IC.back, 20, 2.6) + ' Volver al listado</button><span></span>';
      $('cl-cmp-view').innerHTML = backBar + logo + '<b>comparalo<i>.mx</i></b></div>'
        + '<div class="cl-cmp-hero"><div class="cl-cmp-hero-in"><div><p class="cl-cmp-crumb">Inicio › ' + esc(cfg.title) + ' › Comparativa</p><h2>Comparativa de ' + esc(cfg.title) + '</h2><p class="vs">' + ps.map(function (p) { return esc(short(p)); }).join(' <b>vs</b> ') + '</p></div>'
        + '<div class="cl-cmp-art">' + ps.map(function (p) { return '<img src="' + esc(cfg.img(p)) + '" alt="" referrerpolicy="no-referrer">'; }).join('<em>VS</em>') + '</div></div></div>'
        + '<div class="cl-cmp-body">'
        + '<div class="cl-panel"><h3>Resumen de la comparación</h3><div class="cl-note"><h4>' + logo + '¿Cuál conviene más?</h4>' + resumen + '</div>'
        + ticks(['Comparamos ' + nRows + ' características', hayTemu ? 'Precios de Mercado Libre y de Temu (el de Temu, del día que se indica)' : varias ? 'Precios de Mercado Libre y de las otras tiendas que ves en cada columna' : 'Precios de Mercado Libre México', cfg.compare.origen || 'Datos tomados de la ficha de cada producto', 'Conclusión basada solo en los datos disponibles']) + '</div>'
        + '<div class="cl-cmp-mid">' + (cfg.compare.semaforo ? '<p class="cl-sem"><span class="cl-lv cl-lv-a"><i aria-hidden="true">▲</i>Primer lugar</span>' + (ps.length > 2 ? '<span class="cl-lv cl-lv-b"><i aria-hidden="true">●</i>En medio</span>' : '') + '<span class="cl-lv cl-lv-c"><i aria-hidden="true">▼</i>Último lugar</span><span>' + esc(cfg.compare.semaforo) + '</span></p>' : '') + '<div class="cl-table-wrap"><table class="cl-table"><thead><tr><th>Característica</th>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>'
        + '<div id="cl-cmp-hist"></div>'
        + '<p class="cl-cmp-foot">Los precios pueden cambiar; confirma el precio final y la disponibilidad en la tienda. Donde dice «Sin dato», abre la publicación (botón «Ver en Mercado Libre») y revisa la ficha técnica y las preguntas de los compradores: ahí suele aparecer. Si compras desde estos enlaces podemos recibir una comisión, sin costo adicional para ti. La comisión no influye en el veredicto.</p></div>'
        + '<div class="cl-panel cl-verdict"><h3>' + logo + 'Veredicto de Compáralo</h3>' + veredicto + '</div>'
        + '</div>';
      $('cl-cmp-view').classList.add('is-on');
      $('cl-cmp-view').scrollTop = 0;
      document.body.style.overflow = 'hidden';
      if (location.hash !== '#comparativa') { try { history.pushState({ clCmp: 1 }, '', '#comparativa'); } catch (e) {} }
      ga('click_comparar_categoria', { page_section: cfg.section, value: ps.length });
      // Histórico bajo la tabla: una gráfica por producto, misma escala y mismo periodo.
      if (cfg.historico && window.cmxHist) {
        var cont = $('cl-cmp-hist');
        var lista = ps.map(function (p) {
          var vv = V(p);
          return {
            id: cfg.histId ? cfg.histId(p, vv) : p.id, nombre: short(p),
            link: cfg.link(p, vv) || (honorOf(p, vv) || tvend(p) || {}).link || '', nombreFull: full(p), precio: priceML(p, vv),
          };
        });
        window.cmxHist.cargar().then(function () {
          if (!cont || !cont.parentNode) return;
          cont.innerHTML = window.cmxHist.comparativa(lista);
          if (!cont.firstChild) return;
          ga('historico_comparativa_view', {
            comparison_id: typeof window.buildComparisonId === 'function'
              ? window.buildComparisonId(lista.map(function (x) { return String(x.id); }))
              : lista.map(function (x) { return String(x.id); }).sort().join('__'),
            productos: lista.length, page_section: cfg.section, origen: 'comparativa',
          });
        });
      }
    }
    function closeCompare(fromPop) {
      var v = $('cl-cmp-view'); if (!v || !v.classList.contains('is-on')) return;
      v.classList.remove('is-on'); document.body.style.overflow = '';
      try { sessionStorage.removeItem('cmx:volver'); } catch (e) {}
      if (!fromPop && location.hash === '#comparativa') { try { history.back(); } catch (e) {} }
    }

    /* ── Barra fija (pasos + controles): se compacta al pegarse y avisa su alto a los filtros ── */
    function stick() {
      var s = $('cl-sticky'), z = $('cl-sentinel'); if (!s || !z) return;
      var hd = $('cmx-hd') ? $('cmx-hd').offsetHeight : 0;
      s.classList.toggle('is-stuck', z.getBoundingClientRect().top <= hd + 36);
      document.body.style.setProperty('--cl-stick', s.offsetHeight + 'px');
    }

    /* ── Eventos ── */
    /* Fotos en grande: se pasan con el dedo, las flechas o las miniaturas, y abajo queda siempre el botón de
       la tienda con el precio de la tarjeta. Es un <dialog>: Esc, el foco y el fondo los resuelve el navegador. */
    var gv = null, gvN = 0, gvDe = null;
    function gvIr(n, suave) {
      var t = gv.querySelector('.cl-gv-tira'), total = t.children.length;
      gvN = Math.max(0, Math.min(total - 1, n));
      t.scrollTo({ left: gvN * t.clientWidth, behavior: suave && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
      gvMarca();
    }
    function gvMarca() {
      var t = gv.querySelector('.cl-gv-tira'), total = t.children.length;
      gv.querySelector('.cl-gv-n').textContent = total > 1 ? (gvN + 1) + ' de ' + total : '';
      [].forEach.call(gv.querySelectorAll('[data-gv]'), function (b, i) { b.classList.toggle('is-on', i === gvN); b.setAttribute('aria-pressed', String(i === gvN)); });
      gv.querySelector('.cl-gv-a').disabled = gvN === 0; gv.querySelector('.cl-gv-s').disabled = gvN === total - 1;
    }
    function ampliar(p, n) {
      var fs = cfg.fotos(p), vv = V(p), name = esc(cfg.name(p)), ml = cfg.link(p, vv), v = priceML(p, vv), g = gana(p, vv), ho = honorOf(p, vv);
      var c = function (x) { return money(x).replace(' MXN', ''); };
      if (!gv) {
        gv = document.createElement('dialog'); gv.className = 'cl-gv';
        document.body.appendChild(gv);
        gv.addEventListener('close', function () { document.documentElement.style.overflow = ''; if (gvDe && gvDe.isConnected) gvDe.focus({ preventScroll: true }); });
        gv.addEventListener('click', function (e) {
          var b = e.target.closest('button');
          if (e.target === gv || (b && b.classList.contains('cl-gv-x'))) { gv.close(); return; }
          if (!b) return;
          if (b.hasAttribute('data-gv')) gvIr(+b.getAttribute('data-gv'), true);
          else gvIr(gvN + (b.classList.contains('cl-gv-s') ? 1 : -1), true);
        });
        gv.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); gvIr(gvN + (e.key === 'ArrowRight' ? 1 : -1), true); }
        });
        window.addEventListener('resize', function () { if (gv.open) gvIr(gvN); });
      }
      var fl = function (d) { return svg('<path d="' + d + '"/>', 24, 2.4); };
      gv.setAttribute('aria-label', 'Fotos de ' + cfg.name(p));
      gv.innerHTML = '<div class="cl-gv-box"><div class="cl-gv-top"><p class="cl-gv-t">' + name + '</p><span class="cl-gv-n" aria-live="polite"></span><button type="button" class="cl-gv-x" aria-label="Cerrar">' + fl('M6 6l12 12M18 6L6 18') + '</button></div>'
        + '<div class="cl-gv-esc"><div class="cl-gv-tira">' + fs.map(function (u, i) { return '<div style="background-image:url(' + esc(chica(u)) + ')"><img src="' + esc(u) + '" alt="' + name + ', foto ' + (i + 1) + ' de ' + fs.length + '"' + (Math.abs(i - n) > 1 ? ' loading="lazy"' : '') + ' referrerpolicy="no-referrer"></div>'; }).join('') + '</div>'
        + '<button type="button" class="cl-gv-f cl-gv-a" aria-label="Foto anterior">' + fl('M15 5l-7 7 7 7') + '</button><button type="button" class="cl-gv-f cl-gv-s" aria-label="Foto siguiente">' + fl('M9 5l7 7-7 7') + '</button></div>'
        + (fs.length > 1 ? '<div class="cl-gv-min">' + fs.map(function (u, i) { return '<button type="button" data-gv="' + i + '" aria-label="Ver foto ' + (i + 1) + '"><img src="' + esc(chica(u)) + '" alt="" referrerpolicy="no-referrer"></button>'; }).join('') + '</div>' : '')
        + '<div class="cl-gv-pie">' + (g || !ml ? (ho ? btnMarca(p, g || ho, 'Ver ' + c((g || ho).precio) + ' en') : '')
          : '<a class="cl-btn-ml" href="' + esc(ml) + '" target="_blank" rel="sponsored nofollow noopener" data-n="' + esc(full(p)) + '" data-v="' + (v || 0) + '">' + ML_IC + '<span>Ver ' + (typeof v === 'number' ? c(v) + ' ' : '') + 'en Mercado Libre</span><span aria-hidden="true">&#8599;</span></a>') + '</div></div>';
      gv.classList.toggle('is-una', fs.length < 2);
      gv.querySelector('.cl-gv-tira').addEventListener('scroll', function () {
        var k = Math.round(this.scrollLeft / (this.clientWidth || 1)); if (k !== gvN) { gvN = k; gvMarca(); }
      }, { passive: true });
      document.documentElement.style.overflow = 'hidden';
      gv.showModal(); gvIr(n);
      ga('foto_ampliar', { product_name: cfg.name(p), foto: n + 1, page_section: cfg.section });
    }
    /* Con mala señal una foto se corta y no por eso falta: se esconde sin dejar el icono roto y se pide otra vez
       (a los 1.5, 4 y 9 s). La miniatura prueba al final con la foto completa y, si tampoco, se quita. */
    document.addEventListener('error', function (e) {
      var im = e.target; if (im.tagName !== 'IMG' || !im.closest('.cl-gal, .cl-gv')) return;
      var n = +(im.dataset.va || 0), b = im.closest('.cl-gal-min button');
      im.style.visibility = 'hidden';
      if (n > 2) { if (b) b.hidden = true; return; }
      im.dataset.va = n + 1;
      setTimeout(function () { if (im.isConnected) im.src = n === 2 ? im.src.replace(/-I\.(webp|jpg)$/, '-F.$1') : im.src; }, [1500, 4000, 9000][n]);
    }, true);
    document.addEventListener('load', function (e) { var im = e.target; if (im.tagName === 'IMG' && im.dataset.va) im.style.visibility = ''; }, true);
    /* Visor de la etiqueta nutrimental DENTRO del sitio (no abre pestaña): overlay con la foto
       grande y botón de cerrar. Reutiliza un solo nodo; se cierra con la ✕, el fondo o Esc. */
    function nutLightbox(url, name) {
      if (!url) return;
      var ov = document.getElementById('cl-nutov');
      if (!ov) {
        ov = document.createElement('div');
        ov.id = 'cl-nutov'; ov.className = 'cl-nutov';
        ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Etiqueta nutrimental');
        ov.innerHTML = '<div class="cl-nutov-box"><button type="button" class="cl-nutov-x" aria-label="Cerrar">&#215;</button><img alt=""><div class="cl-nutov-cap"></div></div>';
        document.body.appendChild(ov);
        ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('.cl-nutov-x')) nutLightClose(); });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') nutLightClose(); });
      }
      var im = ov.querySelector('img');
      im.src = url; im.alt = 'Etiqueta nutrimental' + (name ? ' de ' + name : '');
      ov.querySelector('.cl-nutov-cap').textContent = name || '';
      ov.classList.add('is-on');
      try { document.body.style.overflow = 'hidden'; } catch (e) {}
    }
    function nutLightClose() {
      var ov = document.getElementById('cl-nutov'); if (ov) ov.classList.remove('is-on');
      if (!document.getElementById('cl-nutmodal') || !document.getElementById('cl-nutmodal').classList.contains('is-on')) {
        try { document.body.style.overflow = ''; } catch (e) {}
      }
    }
    /* Recuadro emergente con los datos de la etiqueta (Fase 3, ajuste): el botón de la tarjeta lo
       abre en vez de expandir la tarjeta hacia abajo. Recibe el HTML ya armado por la página. */
    function nutModal(html) {
      if (!html) return;
      var ov = document.getElementById('cl-nutmodal');
      if (!ov) {
        ov = document.createElement('div');
        ov.id = 'cl-nutmodal'; ov.className = 'cl-nutmodal';
        ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Datos de la etiqueta nutrimental');
        ov.innerHTML = '<div class="cl-nutmodal-box"><button type="button" class="cl-nutmodal-x" aria-label="Cerrar">&#215;</button><div class="cl-nutmodal-bd"></div></div>';
        document.body.appendChild(ov);
        ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('.cl-nutmodal-x')) nutModalClose(); });
        document.addEventListener('keydown', function (e) {
          if (e.key !== 'Escape') return;
          var lb = document.getElementById('cl-nutov');
          if (lb && lb.classList.contains('is-on')) return; // Esc cierra primero la foto ampliada
          nutModalClose();
        });
      }
      ov.querySelector('.cl-nutmodal-bd').innerHTML = html;
      ov.classList.add('is-on');
      try { document.body.style.overflow = 'hidden'; } catch (e) {}
    }
    function nutModalClose() {
      var ov = document.getElementById('cl-nutmodal'); if (ov) ov.classList.remove('is-on');
      try { document.body.style.overflow = ''; } catch (e) {}
    }
    document.addEventListener('click', function (e) {
      var t = e.target, el;
      if ((el = t.closest('[data-guia-amz]'))) { ga('click_guia_amazon', { page_section: cfg.section, guia: el.getAttribute('data-guia-amz') }); return; }
      if (t.closest('[data-cmp-guia]')) { ga('comparativa_volver_guia', { page_section: cfg.section }); return; }
      if ((el = t.closest('.cl-btn-ml[data-n]'))) { ga('affiliate_click_ml', { platform: 'mercado_libre', product_name: el.getAttribute('data-n'), price: parseFloat(el.getAttribute('data-v')) || 0, page_section: cfg.section }); return; }
      /* La tabla «los más baratos» del pie: enlaces sueltos que hasta el 29-dic-2026 no contaban. */
      if ((el = t.closest('th[scope="row"] > a[href^="https://meli.la/"]'))) { ga('affiliate_click_ml', { platform: 'mercado_libre', product_name: el.textContent.trim().slice(0, 100), page_section: cfg.section, origen: 'tabla_baratos' }); return; }
      if ((el = t.closest('.cl-temu-copy'))) {
        var cod = el.getAttribute('data-cod'), ok = function () { el.textContent = '¡Copiado!'; setTimeout(function () { el.textContent = 'Copiar'; }, 1800); };
        try { navigator.clipboard.writeText(cod).then(ok, ok); } catch (x) { ok(); }
        ga('temu_codigo_copiar', { platform: 'temu', page_section: cfg.section }); return;
      }
      if ((el = t.closest('.cl-btn-temu[data-n]'))) { ga('affiliate_click_temu', { platform: 'temu', product_name: el.getAttribute('data-n'), price: parseFloat(el.getAttribute('data-v')) || 0, page_section: cfg.section }); return; }
      if ((el = t.closest('.cl-btn-honor[data-n]'))) { var tm = el.getAttribute('data-t') || 'honor'; ga('affiliate_click_' + tm, { platform: tm, product_name: el.getAttribute('data-n'), price: parseFloat(el.getAttribute('data-v')) || 0, page_section: cfg.section }); return; }
      /* `affiliate_click_amazon` es uno de los cuatro eventos que `analitica.mjs` suma como
         «clics a tienda», así que este botón cuenta igual que el de ML. Va con `price: 0`
         porque no hay precio que mandar: no lo publicamos. */
      if ((el = t.closest('.cl-amz[data-n]'))) { ga('affiliate_click_amazon', { platform: 'amazon', product_name: el.getAttribute('data-n'), price: 0, page_section: cfg.section }); return; }
      if ((el = t.closest('[data-hist]'))) { abrirHist(el); return; }
      if ((el = t.closest('[data-var]'))) { st.vsel[String(el.closest('.cl-card').getAttribute('data-id'))] = el.getAttribute('data-var'); render(); return; }
      if ((el = t.closest('[data-chip]'))) { removeChip(el.getAttribute('data-chip')); return; }
      if ((el = t.closest('[data-unpick]'))) { pick(el.getAttribute('data-unpick')); return; }
      if (t.closest('[data-cmp-close]')) { closeCompare(); return; }
      if (t.closest('#cl-empty [data-clear]')) { clearAll(true); return; }
      if (t.closest('[data-clear-chips]')) { clearAll(); return; }
      if ((el = t.closest('[data-fav]'))) {
        /* El botón pide el aviso y se enciende SOLO cuando quedó pedido. Antes se
           encendía al tocarlo y se apagaba si el alta fallaba, pero quien se iba con la
           ventana abierta se quedaba con un «Aviso activado» guardado y sin ningún aviso. */
        var id = String(el.closest('.cl-card').getAttribute('data-id'));
        var p = byId[id];
        var marca = function (on) {
          if (on) favs.add(id); else favs.delete(id);
          try { localStorage.setItem(favKey, JSON.stringify(Array.from(favs))); } catch (err) {}
          syncMeta(); render();
        };
        var vf = p ? V(p) : undefined, yaVar = avisoVar(id);
        var ficha = function () {
          var pr = p ? priceML(p, vf) : null;
          return {
            categoria: cfg.favKey || cfg.section, id: favs.has(id) ? yaVar || id : p ? idPrecio(p, vf) : id, nombre: p ? full(p) : '',
            url: location.pathname, precio: typeof pr === 'number' ? pr : null,
          };
        };
        if (favs.has(id)) {
          var quita = ficha();
          marca(false); avisoVar(id, null);
          ga('avisame_quitar', { product_name: p ? cfg.name(p) : '', value: favs.size, page_section: cfg.section });
          conAlertas(function (A) { if (A) A.olvida(quita, 'usuario'); });
          return;
        }
        ga('avisame_si_baja', { product_name: p ? cfg.name(p) : '', value: favs.size + 1, page_section: cfg.section });
        el.disabled = true;
        conAlertas(function (A) {
          if (!A) { el.disabled = false; return; }
          var pide = ficha();
          A.pedir(pide, 'tarjeta', { push: cfg.tarjeta === 'veredicto' }).then(function (ok) { el.disabled = false; if (ok) { if (pide.id !== id) avisoVar(id, pide.id); marca(true); } });
        });
        return;
      }
      if ((el = t.closest('[data-ampliar]'))) { gvDe = el; var pa = byId[String(el.closest('.cl-card').getAttribute('data-id'))]; if (pa) ampliar(pa, +el.getAttribute('data-ampliar')); return; }
      if ((el = t.closest('[data-foto]'))) {
        var tira = el.closest('.cl-fotos').querySelector('.cl-fotos-tira'), cual = +el.getAttribute('data-foto');
        tira.scrollLeft = cual ? tira.scrollWidth : 0;
        if (cual) ga('nutri_foto', { product_name: el.closest('.cl-card').querySelector('.cl-card-name').textContent, page_section: cfg.section });
        return;
      }
      if ((el = t.closest('[data-foto-ir]'))) { var bt = el.closest('.cl-card').querySelector('.cl-btn-ml, .cl-v-honor'); if (bt) bt.click(); return; }   // la foto del producto sigue abriendo la tienda
      if ((el = t.closest('[data-nutimg]'))) { nutLightbox(el.getAttribute('data-nutimg'), el.getAttribute('data-nutname') || ''); return; }
      if ((el = t.closest('[data-nutri-open]'))) { var cc = el.closest('.cl-card'), sc = cc && cc.querySelector('.cl-nutri-src'); if (sc) nutModal(sc.innerHTML); return; }
      // En la tarjeta de veredicto solo elige el botón «Comparar»: un toque al desplazarse no debe elegir nada.
      if ((el = t.closest('.cl-card')) && !t.closest('a') && (!el.classList.contains('cl-card--v') || t.closest('[data-pick]'))) pick(el.getAttribute('data-id'));
    });
    var on = function (id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); };
    on('cl-sort', 'change', function (e) { st.sort = e.target.value; ga('ordenar_listado', { criterio: st.sort, page_section: cfg.section }); st.shown = PAGE; render(); toResults(); });
    on('cl-search-form', 'submit', function (e) { e.preventDefault(); var g = $('cl-layout'); if (g) g.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    on('cl-search-in', 'input', function (e) { st.q = e.target.value.trim().toLowerCase(); st.shown = PAGE; render(); });
    on('cl-search-in', 'change', function (e) { var q = e.target.value.trim(); if (q) ga('buscar_listado', { search_term: q, page_section: cfg.section }); });
    on('cl-open', 'click', function () {
      if (window.matchMedia('(max-width: 900px)').matches) { drawer(true); return; }
      var off = document.body.classList.toggle('cl-nofilters');
      $('cl-open').setAttribute('aria-expanded', String(!off)); stick();
    });
    on('cl-saved', 'click', function () { st.favOnly = !st.favOnly; if (st.favOnly) ga('filtro_guardados', { origen: 'boton', value: favs.size, page_section: cfg.section }); st.shown = PAGE; syncFilters(); render(); toResults(); });
    /* Carga automática: al acercarse al final del listado se muestran más productos (el botón queda de respaldo) */
    var autoMore = function () {
      var m = $('cl-more'); if (!m || m.hidden) return;
      if (m.getBoundingClientRect().top < window.innerHeight + 700) { st.shown += PAGE; render(); }
    };
    window.addEventListener('scroll', function () { stick(); autoMore(); }, { passive: true });
    window.addEventListener('resize', stick);
    on('cl-backdrop', 'click', function () { drawer(false); });
    on('cl-more-btn', 'click', function () { st.shown += PAGE; render(); });
    on('cl-dock-go', 'click', compare);
    on('cl-dock-clear', 'click', function () { st.picked = []; dock(); render(); });
    on('cl-dock-toggle', 'click', function () { $('cl-dock').classList.toggle('is-open'); });
    window.addEventListener('popstate', function () { if (location.hash !== '#comparativa') closeCompare(true); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeCompare(); drawer(false); } });
    document.addEventListener('cmx:drops', render);

    /* Fotos del hero y de las guías (img[data-cmx-img]): si una ya no existe, se cambia en el momento por la
       de otro producto de esta categoría. scripts/sync-hero-imgs.js hace lo mismo en el HTML con cada actualización de precios. */
    (function () {
      var imgs = [].slice.call(document.querySelectorAll('img[data-cmx-img]')), used = {}, i = 0;
      var pool = items.slice().sort(function (a, b) { return cfg.rank ? cfg.rank(b) - cfg.rank(a) : 0; }).map(cfg.img).filter(Boolean);
      imgs.forEach(function (im) { used[im.getAttribute('src')] = 1; });
      imgs.forEach(function (im) {
        var swap = function () {
          while (i < pool.length && used[pool[i]]) i++;
          if (i >= pool.length) { im.style.visibility = 'hidden'; return; }
          used[pool[i]] = 1; im.src = pool[i++];
        };
        im.addEventListener('error', swap);
        if (im.complete && !im.naturalWidth) swap();
      });
    })();

    /* ── Guardados globales (panel del encabezado: /assets/js/cmx-saved.js) ──
       Cada categoría deja en 'comparalo:favmeta' lo mínimo para mostrar sus guardados desde cualquier página
       (nombre, foto, precio visto y enlace). Se vuelve a escribir al entrar y al guardar/quitar, así el precio
       se mantiene al día con la última visita a la categoría. */
    function syncMeta() {
      try {
        var all = JSON.parse(localStorage.getItem('comparalo:favmeta') || '{}') || {}, cat = { t: cfg.title, u: location.pathname, s: cfg.section, items: {} };
        items.forEach(function (p) {
          if (!favs.has(String(p.id))) return;
          var pr = priceML(p);
          cat.items[String(p.id)] = { n: cfg.name(p), i: cfg.img(p), p: typeof pr === 'number' ? pr : null, l: cfg.link(p) || '' };
        });
        var mk = cfg.favKey || cfg.section; if (Object.keys(cat.items).length) all[mk] = cat; else delete all[mk];
        localStorage.setItem('comparalo:favmeta', JSON.stringify(all));
      } catch (e) {}
      window.dispatchEvent(new CustomEvent('cmx:favs', { detail: { src: 'list' } }));
    }
    /* Quitar un guardado desde el panel global: se relee y se repinta */
    window.addEventListener('cmx:favs', function (e) {
      if (!e.detail || e.detail.src !== 'panel') return;
      try { favs = new Set(JSON.parse(localStorage.getItem(favKey) || '[]')); } catch (err) {}
      render();
    });
    /* Comparar desde el panel o desde una guía (#comparar=id1,id2…): abre la comparativa con los ids elegidos.
       En el listado se eligen de 2 a 3; una guía puede mandar hasta 5 (la tabla se desplaza a lo ancho). */
    function openIds(raw) {
      var ids = String(raw).split(',').map(function (s) { return decodeURIComponent(s); }).filter(function (id, i, a) { return byId[id] && a.indexOf(id) === i; }).slice(0, 5);
      if (ids.length < 2) return;
      st.picked = ids; dock(); render(); compare();
    }
    window.addEventListener('cmx:compare', function (e) { if (e.detail && e.detail.section === cfg.section) openIds((e.detail.ids || []).join(',')); });

    /* Botón de filtros con jerarquía (icono de sliders · "Filtros" · "Personaliza tu búsqueda" ·
       frase por categoría · flecha). Se arma aquí para que TODAS las categorías lo hereden sin
       tocar su HTML; la frase secundaria sale del nombre singular (cfg.noun.one), con las
       excepciones de concordancia en CTA_FRASE y "Encuentra tu producto ideal" como último recurso.
       Conserva #cl-open-n, que render() usa para el contador discreto de filtros activos. */
    (function () {
      var ob = $('cl-open'); if (!ob) return;
      var frase = CTA_FRASE[cfg.section] || (cfg.noun && cfg.noun.one ? 'Encuentra tu ' + cfg.noun.one + ' ideal' : 'Encuentra tu producto ideal');
      ob.innerHTML =
        '<span class="cl-open-ic" aria-hidden="true">' + svg(IC.sliders, 22, 2) + '</span>'
        + '<span class="cl-open-tx"><small>Filtros</small><b>Personaliza tu búsqueda</b><span class="cl-open-sub">' + esc(frase) + '</span></span>'
        + '<em class="cl-open-n" id="cl-open-n">0</em>'
        + svg(IC.chev, 18, 2.8).replace('<svg ', '<svg class="cl-open-chev" ');
      ob.setAttribute('aria-label', 'Filtros: personaliza tu búsqueda. ' + frase);
    })();

    buildFilters(); render(); dock();
    syncMeta();
    var hm = /^#comparar=(.+)$/.exec(location.hash);
    if (hm) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} openIds(hm[1]); }
    /* #ver=<id>: el enlace del correo de aviso de bajada. Deja el listado con ESE producto
       y un chip para quitarlo, en vez de soltar a la persona en una lista de 60 donde tiene
       que volver a buscar lo que ya le dijimos que bajo.
       Empareja por id y, si no, por el enlace de la tienda: el id que guardamos sale de la
       tarjeta, pero el de otras entradas (el panel, la ventana del historico) puede ser el de
       una variante. Si no lo encuentra NO filtra nada: la lista completa es mejor que una
       pagina vacia cuando el producto ya se vendio o se retiro. */
    function aplicarVer() {
      /* Tres orígenes, el mismo filtro de un solo producto, y el chip tiene que
         decir de dónde viene: `#ver=` del correo de aviso, `#prod=` del buscador
         del menu y `#post=` de una publicación nuestra en redes. A quien llega
         desde Facebook no se le puede decir «Tu aviso» ni «Buscaste». */
      var vm = /^#(ver|prod|post)=(.+)$/.exec(location.hash);
      if (!vm) return;
      var origen = vm[1];
      var desdeBuscador = origen === 'prod';
      vm = [vm[0], vm[2]];
      var want = ''; try { want = decodeURIComponent(vm[1]); } catch (e) { want = vm[1]; }
      var hit = byId[want] ? want : '';
      if (!hit && vmap) {
        items.some(function (p) {
          var x = vopts(p).filter(function (o) { return o.v && String(o.v.id) === want; })[0];
          if (x) { hit = String(p.id); st.vsel[hit] = x.label; }
          return !!x;
        });
      }
      if (!hit && cfg.link) {
        for (var vi = 0; vi < items.length; vi++) {
          var vl = ''; try { vl = cfg.link(items[vi]) || ''; } catch (e) { vl = ''; }
          if (vl && (vl === want || vl.indexOf(want) >= 0)) { hit = String(items[vi].id); break; }
        }
      }
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      var EV = { prod: 'buscador_abrir_producto', post: 'redes_abrir_producto', ver: 'aviso_abrir_producto' };
      var ETQ = { prod: 'Buscaste: ', post: 'De nuestra publicación: ', ver: 'Tu aviso: ' };
      ga(EV[origen], { page_section: cfg.section, search_term: want, encontrado: hit ? 1 : 0 });
      if (hit) { st.ver = hit; st.verEtq = ETQ[origen]; st.shown = PAGE; syncFilters(); render(); toResults(); }
    }
    aplicarVer();
    /* #q=<texto>: el buscador del menu. Cuando alguien busca «samsung» y elige
       «Samsung en Televisiones», llega a esta pagina con el texto ya escrito en
       la caja de buscar, con su chip para quitarlo, en vez de aterrizar en una
       lista de 219 teles donde tendria que volver a teclear lo mismo. */
    function aplicarQ() {
      var qm = /^#q=(.+)$/.exec(location.hash);
      if (!qm) return;
      var txt = ''; try { txt = decodeURIComponent(qm[1]); } catch (e) { txt = qm[1]; }
      txt = txt.trim();
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      if (!txt) return;
      ga('buscar_listado', { search_term: txt, page_section: cfg.section, origen: 'buscador_menu' });
      st.q = txt.toLowerCase(); st.shown = PAGE;
      var inp = $('cl-search-in'); if (inp) inp.value = txt;
      syncFilters(); render(); toResults();
    }
    aplicarQ();
    window.addEventListener('hashchange', aplicarQ);
    /* Tambien al cambiar el hash estando ya en la pagina: dos productos de la misma
       categoria en un mismo correo son dos enlaces que solo se diferencian en el
       hash, asi que el segundo no recarga nada y sin esto no haria absolutamente
       nada al hacer clic. */
    window.addEventListener('hashchange', aplicarVer);
    if (!window.__cmxSavedLoaded) { window.__cmxSavedLoaded = 1; var sv = document.createElement('script'); sv.src = '/assets/js/cmx-saved.js'; sv.defer = true; document.head.appendChild(sv); }
    /* Alertas de precio por correo: el botón de la tarjeta, el panel de guardados y la ventana del histórico */
    if (!window.__cmxAlertasLoaded) { window.__cmxAlertasLoaded = 1; var al = document.createElement('script'); al.src = '/assets/js/cmx-alertas.js'; al.defer = true; document.head.appendChild(al); }
  }

  window.CmxList = { init: init };
})();
