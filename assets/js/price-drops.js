/* comparalo.mx — bajadas de precio por categoría.
   Lee /assets/data/bajadas.json (lo regenera scripts/generar-bajadas.js en cada actualización de precios) y:
   - expone cmxGetDrop(p) para saber si un producto bajó y cuánto;
   - pinta la bajada en la tarjeta ("↓ 6% · Bajó $30 · Antes $569");
   - ofrece el filtro "Bajó de precio" (chip sobre el listado; en las páginas con panel lo agrega filters-panel.js). */
(function () {
  var MAP = {
    '/suplementos/proteina/': 'proteina', '/suplementos/creatina/': 'creatina', '/suplementos/magnesio/': 'magnesio',
    '/suplementos/omega3/': 'omega3', '/suplementos/complejo-b/': 'complejo_b', '/suplementos/vitamina-d/': 'vitamina_d',
    '/laptops/': 'laptops', '/bicis/': 'bicis', '/electrodomesticos/freidoras/': 'freidoras', '/electrodomesticos/microondas/': 'microondas',
    '/electrodomesticos/lavadoras/': 'lavadoras', '/electrodomesticos/refrigeradores/': 'refrigeradores', '/electrodomesticos/cafeteras/': 'cafeteras', '/electrodomesticos/ollas/': 'ollas', '/tecnologia/audifonos/': 'tecnologia_audifonos', '/tecnologia/bocinas/': 'tecnologia_bocinas', '/tecnologia/smartwatches/': 'tecnologia_smartwatches',
    '/videojuegos/consolas/': 'videojuegos_consolas', '/videojuegos/controles/': 'videojuegos_controles', '/videojuegos/teclados-mouse/': 'videojuegos_teclados_mouse', '/videojuegos/juegos/': 'videojuegos_juegos',
    '/celulares/android/': 'celulares_android', '/celulares/iphone/': 'celulares_iphone',
    '/entretenimiento/streaming/': 'streaming'
  };
  // La clave definitiva puede venir del propio bajadas.json (su mapa `rutas`, generado desde
  // categorias.js), para que una categoría nueva no dependa de este MAP —que se desincronizaba—.
  // No se corta aquí: la clave se resuelve en load() tras el fetch, y si al final no hay, no se
  // hace nada. MAP queda como respaldo por si se sirviera un bajadas.json viejo sin `rutas`.
  var key = MAP[location.pathname];

  window.cmxPassers = window.cmxPassers || [];
  window.cmxPass = window.cmxPass || function (p) { return window.cmxPassers.every(function (f) { return f(p); }); };

  var drops = {};
  var dropOnly = false;
  var hooked = false;
  var chip = null;
  var NATIVE = typeof window.getDrop === 'function'; // proteína y creatina ya pintan y filtran la bajada por su cuenta

  function list() {
    try { return typeof productos !== 'undefined' ? productos : (typeof PRODUCTOS !== 'undefined' ? PRODUCTOS : []); } catch (e) { return []; }
  }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function money(n) { return '$' + Math.round(n).toLocaleString('es-MX'); }

  var DIAS_BAJADA = 30;
  /* Devuelve la bajada vigente del producto o null. Exige el mismo id y nombre, precio actual coincidente,
     y que la bajada tenga menos de 30 días. */
  window.cmxGetDrop = function (p) {
    var d = drops[String(p.id)];
    if (!d) return null;
    if (d.plataforma === 'amazon') return null; // política: no se publican precios ni ofertas de Amazon
    var a = norm(d.nombre), b = norm(p.nombre);
    var len = a && b ? Math.min(a.length, b.length) : 0;
    if (len && a.slice(0, len) !== b.slice(0, len)) return null;
    var cur = d.plataforma === 'amazon' ? p.precioAmz : p.precioML;
    if (typeof cur === 'number' && Math.abs(cur - d.ahora) > 1) return null;
    if (d.fecha) { var t = Date.parse(d.fecha); if (isFinite(t) && Date.now() - t > DIAS_BAJADA * 864e5) return null; }
    return d;
  };
  window.cmxDropBadge = function (d) {
    return '<div class="cmx-drop" title="Bajó ' + money(d.ahorro) + ' desde ' + money(d.antes) + '"><b>↓ ' + d.pct + '%</b><span>Bajó ' + money(d.ahorro) + '</span><s>Antes ' + money(d.antes) + '</s></div>';
  };

  // Participa en el filtro común de la página (cmxPass), solo cuando el usuario activa el chip
  window.cmxPassers.push(function (p) { hooked = true; return !dropOnly || !!window.cmxGetDrop(p); });

  function wrapCards() {
    if (NATIVE) return;
    ['cardHTML', 'cardHtml'].forEach(function (name) {
      var orig = window[name];
      if (typeof orig !== 'function' || orig.__cmx) return;
      var w = function (p) {
        var h = orig.apply(this, arguments);
        var d = p && window.cmxGetDrop(p);
        // Si la variante activa no tiene bajada, buscar en todas las variantes (iPhone, Android)
        if (!d && p && Array.isArray(p.variantes)) {
          p.variantes.some(function (v) {
            var vd = window.cmxGetDrop({ id: v.id, nombre: p.nombre, precioML: v.precioML !== undefined ? v.precioML : v.precio });
            if (vd) { d = vd; return true; }
          });
        }
        if (!d || typeof h !== 'string') return h;
        // Etiqueta de apertura de la tarjeta, respetando comillas (un onclick puede traer ">")
        var badge = window.cmxDropBadge(d);
        return h.replace(/^\s*<(?:div|article)\b(?:[^>"']|"[^"]*"|'[^']*')*>/, function (open) { return open + badge; });
      };
      w.__cmx = true;
      window[name] = w;
    });
  }

  function rerender() {
    if (typeof window.render === 'function') window.render();
    if (typeof window.cmxKeepInView === 'function') window.cmxKeepInView();
  }

  function addChip() {
    if (NATIVE || chip || document.getElementById('cmx-fp') || !hooked) return;
    var g = document.getElementById('grid');
    if (!g) return;
    chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'cmx-drop-chip';
    chip.innerHTML = '<span aria-hidden="true">↓</span> Bajó de precio';
    chip.setAttribute('aria-pressed', 'false');
    chip.addEventListener('click', function () {
      dropOnly = !dropOnly;
      chip.classList.toggle('on', dropOnly);
      chip.setAttribute('aria-pressed', String(dropOnly));
      if (dropOnly && typeof gtag === 'function') gtag('event', 'filtro_bajada_precio', { page_path: location.pathname });
      rerender();
    });
    var anchor = g.closest('.grid-wrap') || g;
    anchor.parentNode.insertBefore(chip, anchor);
  }

  function load() {
    fetch('/assets/data/bajadas.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!key && j && j.rutas) key = j.rutas[location.pathname];
      if (!key) return;
      var arr = (j && j.categorias && j.categorias[key]) || [];
      arr.forEach(function (d) { drops[String(d.id)] = d; });
      var any = list().some(function (p) { return window.cmxGetDrop(p); });
      document.dispatchEvent(new Event('cmx:drops'));
      if (!any) return;
      if (!NATIVE) { wrapCards(); rerender(); addChip(); }
    }).catch(function () {});
  }

  function start() { wrapCards(); load(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
