/*
 * site-nav.js — Navegación móvil unificada para comparalo.mx
 * En móvil: oculta los botones horizontales de categorías del nav (que además
 * causaban scroll horizontal) y muestra un buscador prominente que, al tocarlo,
 * abre un panel con TODAS las categorías del sitio (enlaces reales). Escribir
 * filtra la lista de categorías. En escritorio no cambia nada.
 * Reutilizable: se carga en todas las páginas (como onboarding.js).
 */
(function () {
  'use strict';
  var MOBILE = 1100;

  // Categorías: lista única en /js/categorias.js (compartida con el buscador de escritorio).
  function withCats(fn) {
    if (window.CMX_CATS) { fn(); return; }
    var q = (window.__cmxQ = window.__cmxQ || []);
    q.push(fn);
    if (!window.__cmxL) {
      window.__cmxL = 1;
      var sc = document.createElement('script');
      sc.src = '/js/categorias.js';
      document.head.appendChild(sc);
    }
  }

  /* El motor de productos y marcas (js/buscador.js + su índice). Se baja al
     primer tecleo, no al abrir el panel: quien solo quiere la lista de
     categorías no tiene por qué pagar el índice de 3,000 productos. */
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
    var sc = document.createElement('script');
    sc.src = '/js/buscador.js';
    sc.onload = arrancar;
    document.head.appendChild(sc);
  }

  var norm = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var ga = function (name, params) { if (typeof window.gtag === 'function') { try { window.gtag('event', name, params || {}); } catch (e) {} } };

  function injectCSS() {
    if (document.getElementById('sitenav-css')) return;
    var css = [
      '#sitenav-bar{display:none}',
      '@media(max-width:' + MOBILE + 'px){',
      '  [data-sitenav-hide]{display:none!important}',
      '  #sitenav-bar{display:flex;align-items:center;gap:10px;position:sticky;top:64px;z-index:95;background:#fff;border-bottom:1px solid #e2e2dc;padding:10px 16px}',
      '  #sitenav-bar button{flex:1;display:flex;align-items:center;gap:10px;height:44px;padding:0 14px;border:1.5px solid #e2e2dc;border-radius:24px;background:#f7f7f5;color:#64748b;font:inherit;font-size:14px;cursor:pointer;text-align:left;font-family:inherit}',
      '  #sitenav-bar button:focus-visible{outline:2px solid #006847;outline-offset:2px}',
      '}',
      '@media(max-width:' + MOBILE + 'px){#cmx-ns-wrap{display:none!important}}',
      '#sitenav-ov{position:fixed;inset:0;z-index:300;background:rgba(15,23,42,.5);display:none;align-items:flex-start;justify-content:center;padding:0}',
      '#sitenav-ov.open{display:flex}',
      '#sitenav-panel{background:#fff;width:100%;max-width:760px;max-height:100dvh;display:flex;flex-direction:column;border-radius:0 0 16px 16px;box-shadow:0 12px 40px rgba(0,0,0,.2)}',
      '#sitenav-top{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #eef0ee}',
      '#sitenav-top .ic{color:#64748b;flex-shrink:0}',
      '#sitenav-input{flex:1;min-width:0;border:none;outline:none;font:inherit;font-size:16px;color:#0F172A;background:transparent;font-family:inherit}',
      '#sitenav-close{all:unset;cursor:pointer;color:#64748b;font-size:20px;line-height:1;padding:4px 8px;border-radius:8px}',
      '#sitenav-close:hover{background:#f1f5f9}',
      '#sitenav-list{overflow-y:auto;padding:10px 10px 16px}',
      '#sitenav-app{display:flex;align-items:center;gap:10px;margin:0 10px 12px;padding:10px 12px;border:1px solid #d9e6df;border-radius:12px;background:#f3f8f5;color:#0f172a;text-decoration:none;flex:none}',
      '#sitenav-app img{border-radius:7px;flex:none}#sitenav-app span{display:flex;flex-direction:column;line-height:1.25;min-width:0;flex:1}',
      '#sitenav-app b{font-size:14.5px;font-weight:700}#sitenav-app i{font-style:normal;font-size:12.5px;color:#5a6a7e}',
      '#sitenav-app em{font-style:normal;font-weight:700;font-size:13.5px;background:#006847;color:#fff;padding:7px 13px;border-radius:999px;flex:none}',
      '#sitenav-app[hidden]{display:none}',
      '#sitenav-list .ttl{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#64748b;padding:8px 8px 6px}',
      '.sitenav-cat{display:flex;align-items:center;gap:12px;padding:12px 10px;border-radius:12px;text-decoration:none;color:#0F172A}',
      '.sitenav-cat:hover,.sitenav-cat:focus-visible{background:#f3f6f4;outline:none}',
      '.sitenav-cat .tx{flex:1;min-width:0;display:flex;flex-direction:column}',
      '.sitenav-cat .nm{font-size:15px;font-weight:700;letter-spacing:-.01em}',
      '.sitenav-cat .ds{font-size:12px;color:#64748b;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.sitenav-cat .ar{color:#cbd5e1;flex-shrink:0}',
      '#sitenav-empty{padding:24px 12px;text-align:center;color:#64748b;font-size:13px}',
      '#sitenav-load{padding:14px 12px;color:#64748b;font-size:13px}',
      '.sitenav-all{background:#f0f8f3;margin-bottom:4px}',
      '.sitenav-all .nm{color:#006847}',
      '.sitenav-all .nm b{background:#006847;color:#fff;border-radius:999px;padding:1px 8px;font-size:12px;margin-left:4px}',
      '.sitenav-cat .nm.w2{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;line-height:1.3}',
      '.sitenav-cat .ds b{color:#006847;font-weight:800}',
      '.sitenav-gr{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,220px),1fr));gap:2px 6px}',
      '.sitenav-gr .sitenav-cat{padding:8px}',
      '.sitenav-gh{display:flex;align-items:baseline;gap:10px;padding:16px 8px 6px}',
      '.sitenav-gh:first-child{padding-top:6px}',
      '.sitenav-gh h3{margin:0;font-size:15px;font-weight:800;color:#0F172A;letter-spacing:-.01em}',
      '.sitenav-gh a{margin-left:auto;font-size:13px;font-weight:700;color:#006847;text-decoration:none;padding:4px 0}',
      '.sitenav-gh a:hover{text-decoration:underline}',
      '.sitenav-gr .ds,.sitenav-gr .nm{white-space:normal}',
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'sitenav-css';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function buildOverlay() {
    if (document.getElementById('sitenav-ov')) return;
    var ov = document.createElement('div');
    ov.id = 'sitenav-ov';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'Buscar categoría');
    ov.innerHTML =
      '<div id="sitenav-panel">' +
      '  <div id="sitenav-top">' +
      '    <svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
      '    <input id="sitenav-input" type="search" placeholder="Busca un producto, marca o categoría…" autocomplete="off" aria-label="Buscar">' +
      '    <button id="sitenav-close" aria-label="Cerrar">✕</button>' +
      '  </div>' +
      '  <div id="sitenav-list"></div>' +
      '  <a id="sitenav-app" href="/app/" data-cmx-app-install="menu"><img src="/assets/img/app/icon-192.png" alt="" width="28" height="28"><span><b>Instalar la app</b><i>Gratis · siempre con los precios de hoy</i></span><em>Instalar</em></a>' +
      '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) closePanel(); });
    document.getElementById('sitenav-close').addEventListener('click', closePanel);
    document.getElementById('sitenav-input').addEventListener('input', function () { renderList(this.value); });
    document.getElementById('sitenav-input').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var v = this.value.trim();
      if (!v) return;
      e.preventDefault();
      location.href = '/buscar/?q=' + encodeURIComponent(v);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePanel(); });
    renderList('');
  }

  function renderList(q) {
    var list = document.getElementById('sitenav-list');
    if (!list || !window.CMX_VIS) return;
    var CATS = window.CMX_CATS || [];
    var SUBS = window.CMX_SUBS || [];
    var raw = String(q || '').trim();
    var n = norm(raw);
    function hit(c) {
      return norm(c.name).includes(n) || norm(c.sub).includes(n) || (c.tags || []).some(function (t) { return norm(t).includes(n) || n.includes(norm(t)); });
    }
    var cats = CATS.filter(function (c) { return !n || hit(c); });
    var subs = n ? SUBS.filter(function (c) { return hit(c) && !cats.some(function (x) { return x.url === c.url; }); }) : [];
    function row(c) {
      return '<a class="sitenav-cat" href="' + esc(c.url) + '" data-cat="' + esc(c.name) + '">' + window.CMX_VIS(c.url) + '<span class="tx"><span class="nm">' + esc(c.name) + '</span><span class="ds">' + window.CMX_META(c.url, c.sub) + '</span></span></a>';
    }
    function rowMarca(m) {
      return '<a class="sitenav-cat" href="' + esc(m.url) + '" data-cat="' + esc(m.marca + ' · ' + m.cat.t) + '">' + window.CMX_VIS(m.cat.u) + '<span class="tx"><span class="nm">' + esc(m.marca) + ' en ' + esc(m.cat.t) + '</span><span class="ds">' + m.n + (m.n === 1 ? ' producto' : ' productos') + '</span></span><span class="ar">›</span></a>';
    }
    function rowProd(p) {
      var pr = window.CMXBuscador ? window.CMXBuscador.precio(p.precio) : '';
      return '<a class="sitenav-cat pr" href="' + esc(p.url) + '" data-cat="' + esc(p.cat.t) + '">' + window.CMX_VIS_PROD(p) + '<span class="tx"><span class="nm w2">' + esc(p.nombre) + '</span><span class="ds">' + esc(p.cat.t) + (pr ? ' · <b>' + pr + '</b>' : '') + '</span></span><span class="ar">›</span></a>';
    }

    /* Marcas y productos: solo con algo escrito, y solo si el índice ya está.
       Mientras llega se avisa, para que la lista no parezca el resultado final. */
    var extra = { marcas: [], prods: [], total: 0, cargando: false };
    if (n) {
      if (window.CMXBuscador && window.CMXBuscador.listo) {
        extra = window.CMXBuscador.buscar(raw, { tope: 10, topeMarcas: 6 });
      } else {
        extra.cargando = true;
        withMotor(function () {
          var inp = document.getElementById('sitenav-input');
          if (inp && norm(inp.value.trim()) === n) renderList(inp.value);
        });
      }
    }

    /* La fila que abre `/buscar/`. Va ARRIBA y es lo que hace Enter: el panel
       enseña una muestra, y quien escribe «samsung» quiere los 131 productos. */
    var html = '';
    if (n) {
      html += '<a class="sitenav-cat sitenav-all" href="/buscar/?q=' + encodeURIComponent(raw) + '">'
        + window.CMX_VIS('buscar') + '<span class="tx"><span class="nm">Ver todo lo de «' + esc(raw) + '»'
        + (extra.total ? ' <b>' + extra.total + '</b>' : '') + '</span>'
        + '<span class="ds">Todos los resultados, por categoría</span></span><span class="ar">›</span></a>';
    }
    if (!n) html += grupos(CATS.concat(SUBS), row);
    else if (cats.length || subs.length) html += '<div class="ttl">Categorías</div><div class="sitenav-gr">' + cats.concat(subs).map(row).join('') + '</div>';
    if (extra.marcas.length) html += '<div class="ttl">Por marca</div>' + extra.marcas.map(rowMarca).join('');
    if (extra.prods.length) html += '<div class="ttl">Productos' + (extra.total > extra.prods.length ? ' (' + extra.total + ')' : '') + '</div>' + extra.prods.map(rowProd).join('');
    if (extra.cargando) html += '<div id="sitenav-load">Buscando productos…</div>';
    if (!html) html = '<div id="sitenav-empty">Sin coincidencias. Prueba con «proteína», «samsung» o «freidora».</div>';
    list.innerHTML = html;
    window.CMX_FOTOS_PROD(list);
    [].forEach.call(list.querySelectorAll('.sitenav-cat,.sitenav-lk'), function (a) {
      a.addEventListener('click', function () { ga('category_click', { category: a.getAttribute('data-cat') || '', source: 'mobile_search' }); });
    });
  }

  /* Sin nada escrito: las categorías por sección, cada una con su foto y sus cuentas. */
  function grupos(todas, row) {
    return (window.CMX_GRUPOS || []).map(function (g) {
      var filas = g.de.map(function (u) { return todas.filter(function (c) { return c.url === u; })[0]; }).filter(Boolean);
      if (!filas.length) return '';
      return '<div class="sitenav-gh"><h3>' + esc(g.t) + '</h3>' + (g.u && filas.length > 1 ? '<a class="sitenav-lk" href="' + esc(g.u) + '" data-cat="' + esc(g.t) + '" aria-label="Ver todo ' + esc(g.t) + '">Ver todo</a>' : '') + '</div>'
        + '<div class="sitenav-gr">' + filas.map(row).join('') + '</div>';
    }).join('');
  }

  function openPanel() {
    buildOverlay();
    withCats(function () {
      renderList('');
      window.CMX_CARGA(function () { var i = document.getElementById('sitenav-input'); renderList(i ? i.value : ''); });
    });
    document.getElementById('sitenav-ov').classList.add('open');
    document.body.style.overflow = 'hidden';
    var inp = document.getElementById('sitenav-input');
    renderList('');
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 40);
    ga('search_open', { source: 'mobile' });
  }
  function closePanel() {
    var ov = document.getElementById('sitenav-ov');
    if (ov) ov.classList.remove('open');
    document.body.style.overflow = '';
  }

  function injectBar() {
    var sbtn = document.getElementById('cmx-hd-searchbtn');
    if (sbtn) { sbtn.addEventListener('click', openPanel); return; }
    if (document.getElementById('sitenav-bar')) return;
    var nav = document.getElementById('cmx-hd') || document.querySelector('nav');
    var bar = document.createElement('div');
    bar.id = 'sitenav-bar';
    bar.innerHTML = '<button type="button" aria-label="Buscar categoría"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#64748b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><span>Busca un producto, marca o categoría…</span></button>';
    if (nav && nav.parentNode) nav.parentNode.insertBefore(bar, nav.nextSibling);
    else document.body.insertBefore(bar, document.body.firstChild);
    bar.querySelector('button').addEventListener('click', openPanel);
    // La barra se pega justo debajo del menú, sea cual sea su altura en cada página.
    function syncTop() {
      var pos = nav ? getComputedStyle(nav).position : '';
      bar.style.top = (pos === 'sticky' || pos === 'fixed') ? nav.offsetHeight + 'px' : '0px';
    }
    syncTop();
    window.addEventListener('resize', syncTop);
    window.addEventListener('load', syncTop);
  }

  function init() {
    injectCSS();
    injectBar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
