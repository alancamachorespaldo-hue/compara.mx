/**
 * comparalo.mx — buscador de categorías del menú (escritorio).
 * Se carga desde onboarding.js. Los datos viven en /js/categorias.js.
 */
(function () {
  'use strict';

  function withCats(fn) {
    if (window.CMX_CATS) { fn(); return; }
    var q = (window.__cmxQ = window.__cmxQ || []);
    q.push(fn);
    if (!window.__cmxL) {
      window.__cmxL = 1;
      var s = document.createElement('script');
      s.src = '/js/categorias.js';
      document.head.appendChild(s);
    }
  }

  /* El motor de productos y marcas (js/buscador.js + el índice). Se carga al
     primer tecleo, no al abrir la caja: quien solo mira la lista de categorías
     no tiene por qué bajarse el índice de 3,000 productos. */
  function withMotor(fn) {
    if (window.CMXBuscador && window.CMXBuscador.listo) { fn(); return; }
    var q = (window.__cmxBQ = window.__cmxBQ || []);
    q.push(fn);
    if (window.__cmxBL) return;
    window.__cmxBL = 1;
    function arrancar() {
      window.CMXBuscador.cargar().then(function () {
        (window.__cmxBQ || []).forEach(function (f) { try { f(); } catch (e) {} });
        window.__cmxBQ = [];
      }).catch(function () { window.__cmxBQ = []; });
    }
    if (window.CMXBuscador) { arrancar(); return; }
    var s = document.createElement('script');
    s.src = '/js/buscador.js';
    s.onload = arrancar;
    document.head.appendChild(s);
  }

  var CATS = [];
  var SUBS = [];
  var activeIdx = -1;

  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  function score(cat, q) {
    var n = norm(cat.name);
    var s = norm(cat.sub);
    if (n === q) return 5;
    if (n.indexOf(q) === 0) return 4;
    if (n.indexOf(q) > -1) return 3;
    if (s.indexOf(q) > -1) return 2;
    var t = (cat.tags || []).map(norm);
    if (t.some(function (x) { return x.indexOf(q) === 0; })) return 1.5;
    if (t.some(function (x) { return x.indexOf(q) > -1; })) return 1;
    return 0;
  }

  function rank(list, q) {
    return list
      .map(function (c) { return { cat: c, s: score(c, q) }; })
      .filter(function (r) { return r.s > 0; })
      .sort(function (a, b) { return b.s - a.s; })
      .map(function (r) { return r.cat; });
  }

  function doSearch(q) {
    var cats = rank(CATS, q);
    var subs = rank(SUBS, q).filter(function (s) {
      return !cats.some(function (c) { return c.url === s.url; });
    });
    return cats.concat(subs).slice(0, 5);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function itemHtml(c, i) {
    var meta = window.CMX_META(c.url, c.sub);
    var subHtml = meta ? '<span class="cmx-ns-item-sub">' + meta + '</span>' : '';
    return '<a class="cmx-ns-item" role="option" href="' + esc(c.url) + '" data-i="' + i + '">'
      + window.CMX_VIS(c.url)
      + '<span class="cmx-ns-item-text"><span class="cmx-ns-item-nm">' + esc(c.name) + '</span>' + subHtml + '</span>'
      + '</a>';
  }

  function marcaHtml(m) {
    return '<a class="cmx-ns-item" role="option" href="' + esc(m.url) + '">'
      + window.CMX_VIS(m.cat.u)
      + '<span class="cmx-ns-item-text"><span class="cmx-ns-item-nm">' + esc(m.marca) + ' en ' + esc(m.cat.t) + '</span>'
      + '<span class="cmx-ns-item-sub">' + m.n + (m.n === 1 ? ' producto' : ' productos') + '</span></span>'
      + '</a>';
  }

  function prodHtml(p) {
    var pr = window.CMXBuscador ? window.CMXBuscador.precio(p.precio) : '';
    return '<a class="cmx-ns-item cmx-ns-prod" role="option" href="' + esc(p.url) + '">'
      + window.CMX_VIS_PROD(p)
      + '<span class="cmx-ns-item-text"><span class="cmx-ns-item-nm cmx-ns-wrap2">' + esc(p.nombre) + '</span>'
      + '<span class="cmx-ns-item-sub">' + esc(p.cat.t) + (pr ? ' · <b>' + pr + '</b>' : '') + '</span></span>'
      + '</a>';
  }

  /* La fila que abre `/buscar/`: el desplegable cabe seis filas y quien escribe
     «samsung» quiere ver los 131 productos, no seis. Va ARRIBA porque es lo que
     hace Enter, así que tiene que verse antes que nada. */
  function todoHtml(q, extra) {
    var n = extra && extra.total ? ' <b>' + extra.total + '</b>' : '';
    return '<a class="cmx-ns-item cmx-ns-all" role="option" href="/buscar/?q=' + encodeURIComponent(q) + '">'
      + window.CMX_VIS('buscar')
      + '<span class="cmx-ns-item-text"><span class="cmx-ns-item-nm">Ver todo lo de «' + esc(q) + '»' + n + '</span>'
      + '<span class="cmx-ns-item-sub">Todos los resultados, por categoría</span></span></a>';
  }

  function renderDd(dd, results, isAll, extra, q) {
    activeIdx = -1;
    var html = '';
    if (q) html += todoHtml(q, extra);
    if (results.length) {
      html += (isAll ? '<div class="cmx-ns-hdr">Nuestras comparativas</div>' : '<div class="cmx-ns-hdr">Categorías</div>')
        + results.map(itemHtml).join('');
    }
    if (extra && extra.marcas && extra.marcas.length) {
      html += '<div class="cmx-ns-hdr">Por marca</div>' + extra.marcas.map(marcaHtml).join('');
    }
    if (extra && extra.prods && extra.prods.length) {
      html += '<div class="cmx-ns-hdr">Productos' + (extra.total > extra.prods.length ? ' (' + extra.total + ')' : '') + '</div>'
        + extra.prods.map(prodHtml).join('');
    }
    if (extra && extra.cargando) html += '<div class="cmx-ns-load">Buscando productos…</div>';
    if (!html) {
      html = '<div class="cmx-ns-empty">Sin coincidencias. Prueba con «proteína», «samsung» o «freidora».</div>';
    }
    dd.innerHTML = html;
    window.CMX_FOTOS_PROD(dd);
    dd.hidden = false;
  }

  function setActive(items, idx) {
    items.forEach(function (el, i) { el.classList.toggle('cmx-ns-active', i === idx); });
    if (idx >= 0 && items[idx]) items[idx].scrollIntoView({ block: 'nearest' });
  }

  function injectCss() {
    if (document.getElementById('cmx-ns-css')) return;
    var css = [
      '.cmx-ns{position:relative;flex:0 1 300px;min-width:180px;margin:0 8px}',
      '.cmx-ns-box{display:flex;align-items:center;background:var(--s1,#f7f7f5);',
      'border:1.5px solid var(--bd,#e2e2dc);border-radius:8px;padding:0 10px;',
      'gap:6px;height:36px;transition:border-color .15s}',
      '.cmx-ns-box:focus-within{border-color:var(--ac,#006847);background:#fff}',
      '.cmx-ns-ico{flex-shrink:0;opacity:.45;pointer-events:none}',
      '.cmx-ns-in{border:none;background:transparent;font-family:inherit;font-size:13px;',
      'color:var(--tx,#0F172A);width:100%;min-width:0;outline:none}',
      '.cmx-ns-in::placeholder{color:var(--tx2,#64748b)}',
      '.cmx-ns-dd{position:absolute;top:calc(100% + 6px);left:0;',
      'background:#fff;border:1.5px solid var(--bd2,#d0d0c8);border-radius:14px;',
      'box-shadow:0 12px 36px rgba(15,23,42,.14);z-index:9998;overflow:hidden;',
      'min-width:320px;width:max-content;max-width:420px;max-height:70vh;overflow-y:auto}',
      '.cmx-ns-hdr{padding:9px 14px 5px;font-size:10px;font-weight:800;',
      'letter-spacing:.08em;text-transform:uppercase;color:var(--tx2,#64748b)}',
      '.cmx-ns-empty{padding:14px;font-size:13px;color:var(--tx2,#64748b);max-width:260px}',
      '.cmx-ns-item{display:flex;align-items:center;gap:10px;padding:7px 14px;',
      'text-decoration:none;color:var(--tx,#0F172A);transition:background .1s;',
      'border-bottom:1px solid var(--bd,#e2e2dc)}',
      '.cmx-ns-item:last-child{border-bottom:none}',
      '.cmx-ns-item:hover,.cmx-ns-item.cmx-ns-active{background:#f0f8f3;text-decoration:none}',
      '.cmx-ns .cmx-cv{width:42px;height:42px;padding:4px;border-radius:8px}',
      '.cmx-ns-item-text{display:flex;flex-direction:column;gap:1px;min-width:0}',
      '.cmx-ns-item-nm{font-size:13px;font-weight:700;color:var(--tx,#0F172A);white-space:nowrap}',
      '.cmx-ns-item:hover .cmx-ns-item-nm,.cmx-ns-item.cmx-ns-active .cmx-ns-item-nm{color:var(--ac,#006847)}',
      '.cmx-ns-item-sub{font-size:11px;color:var(--tx2,#64748b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cmx-ns-item-sub b{color:var(--ac,#006847);font-weight:800}',
      '.cmx-ns-wrap2{white-space:normal!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3}',
      '.cmx-ns-load{padding:10px 14px;font-size:12px;color:var(--tx2,#64748b)}',
      '.cmx-ns-all{background:#f0f8f3}',
      '.cmx-ns-all .cmx-ns-item-nm{color:var(--ac,#006847)}',
      '.cmx-ns-all .cmx-ns-item-nm b{background:var(--ac,#006847);color:#fff;border-radius:999px;padding:1px 7px;font-size:11px;margin-left:4px}',
      '@media(max-width:1100px){.cmx-ns{flex:0 1 220px;min-width:140px}}',
      '@media(max-width:900px){.cmx-ns{flex:1;max-width:200px}}',
      '@media(max-width:600px){.cmx-ns{flex:1;max-width:none;margin:0 0 0 8px}.cmx-ns-box{height:32px}}'
    ].join('');
    var el = document.createElement('style');
    el.id = 'cmx-ns-css';
    el.textContent = css;
    document.head.appendChild(el);
  }

  var SEARCH_ICON = '<svg class="cmx-ns-ico" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';

  function init() {
    var slot = document.getElementById('cmx-hd-search');
    if (!slot || document.getElementById('cmx-ns-wrap')) return;

    CATS = window.CMX_CATS || [];
    SUBS = window.CMX_SUBS || [];
    injectCss();

    var wrap = document.createElement('div');
    wrap.className = 'cmx-ns';
    wrap.id = 'cmx-ns-wrap';
    wrap.innerHTML = '<div class="cmx-ns-box">'
      + SEARCH_ICON
      + '<input class="cmx-ns-in" id="cmx-ns-in" type="text" role="combobox" aria-expanded="false" aria-controls="cmx-ns-dd" aria-autocomplete="list" placeholder="Busca un producto o marca…" autocomplete="off" aria-label="Buscar en el sitio" spellcheck="false">'
      + '</div>'
      + '<div class="cmx-ns-dd" id="cmx-ns-dd" hidden role="listbox" aria-label="Categorías"></div>';

    slot.appendChild(wrap);

    var input = document.getElementById('cmx-ns-in');
    var dd = document.getElementById('cmx-ns-dd');

    function sync() { input.setAttribute('aria-expanded', dd.hidden ? 'false' : 'true'); }
    function show() {
      var raw = input.value.trim();
      var q = norm(raw);
      if (!q) {
        var todas = CATS.concat(SUBS), orden = [];
        (window.CMX_GRUPOS || []).forEach(function (g) { g.de.forEach(function (u) { todas.forEach(function (c) { if (c.url === u) orden.push(c); }); }); });
        renderDd(dd, orden, true); sync(); return;
      }
      var extra = { cargando: true };
      if (window.CMXBuscador && window.CMXBuscador.listo) {
        extra = window.CMXBuscador.buscar(raw, { tope: 7, topeMarcas: 5 });
        extra.cargando = false;
      } else {
        withMotor(function () {
          // Solo si sigue escrito lo mismo: si no, la respuesta es de otra consulta.
          if (norm(input.value.trim()) === q && !dd.hidden) show();
        });
      }
      renderDd(dd, doSearch(q), false, extra, raw);
      sync();
    }
    function hide() { dd.hidden = true; sync(); }

    input.addEventListener('input', show);
    input.addEventListener('focus', function () {
      show();
      window.CMX_CARGA(function () { if (!dd.hidden) show(); });
    });

    input.addEventListener('keydown', function (e) {
      var items = [].slice.call(dd.querySelectorAll('.cmx-ns-item'));
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeIdx = Math.min(activeIdx + 1, items.length - 1);
        setActive(items, activeIdx);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeIdx = Math.max(activeIdx - 1, 0);
        setActive(items, activeIdx);
      } else if (e.key === 'Enter') {
        var raw = input.value.trim();
        if (activeIdx >= 0 && items[activeIdx]) { e.preventDefault(); items[activeIdx].click(); }
        else if (raw) { e.preventDefault(); location.href = '/buscar/?q=' + encodeURIComponent(raw); }
      } else if (e.key === 'Escape') {
        hide();
        this.blur();
      }
    });

    document.addEventListener('click', function (e) {
      if (!wrap.contains(e.target)) hide();
    });

    dd.addEventListener('click', function (e) {
      var item = e.target.closest('.cmx-ns-item');
      if (item) {
        try {
          if (typeof gtag === 'function') {
            var nm = item.querySelector('.cmx-ns-item-nm');
            gtag('event', 'nav_search_select', {
              event_category: 'nav_search',
              event_label: nm ? nm.textContent : item.href
            });
          }
        } catch (_) {}
      }
    });
  }

  function start() { withCats(init); }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
