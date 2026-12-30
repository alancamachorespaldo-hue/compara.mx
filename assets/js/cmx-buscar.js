/**
 * comparalo.mx — la página de resultados, `/buscar/?q=…`
 * ---------------------------------------------------------------------------
 * El desplegable del buscador enseña una muestra y no cabe más: quien escribe
 * «samsung» quiere VER lo que tenemos de Samsung, y son 131 productos en seis
 * categorías. Esta página los enseña todos, agrupados por categoría y con la
 * misma tarjeta de los listados, como hace `/ofertas/` con las bajadas.
 *
 * De dónde sale cada cosa:
 *   · qué productos casan → `js/buscador.js` + `/assets/data/buscador.json`
 *     (nombre, marca, categoría y precio; sin fotos, que pesan más que todo lo
 *     demás junto).
 *   · la FOTO y el enlace de tienda → `/assets/data/avisos/<favKey>.json`, el
 *     catálogo que ya escribe `generar-avisos-catalogo.js` en la misma corrida,
 *     con los mismos ids de página. Se pide SOLO el de las categorías que
 *     salieron en la búsqueda, no los 29.
 * Una categoría sin ese catálogo (las bicis gravel/ruta) sale sin foto: la
 * tarjeta se lee igual, y es mejor que no enseñar el producto.
 *
 * La página es `noindex`: son resultados de búsqueda, no contenido nuestro.
 */
(function () {
  'use strict';

  var TOPE_INICIAL = 12;   // tarjetas por categoría antes de «Ver más»
  var PASO = 12;

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var ga = function (n, p) { if (typeof window.gtag === 'function') { try { window.gtag('event', n, p || {}); } catch (e) {} } };
  var money = function (n) { return typeof n === 'number' ? '$' + Math.round(n).toLocaleString('es-MX') : null; };

  var catalogos = {};
  function catalogo(favKey) {
    if (catalogos[favKey]) return catalogos[favKey];
    catalogos[favKey] = fetch('/assets/data/avisos/' + encodeURIComponent(favKey) + '.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
    return catalogos[favKey];
  }

  function consulta() {
    var q = '';
    try { q = new URLSearchParams(location.search).get('q') || ''; } catch (e) {}
    return q.trim().slice(0, 80);
  }

  /* ── tarjetas ───────────────────────────────────────────────────────────── */

  function tarjeta(p, cat, ficha) {
    var nom = esc(ficha && ficha.n ? ficha.n : p.nombre);
    var precio = (ficha && typeof ficha.p === 'number') ? ficha.p : p.precio;
    var img = ficha && ficha.i ? ficha.i : '';
    var link = ficha && ficha.l ? ficha.l : '';
    var honor = !link && ficha && ficha.h ? ficha.h : '';   // solo lo vende HONOR
    var datos = '" target="_blank" rel="sponsored nofollow noopener" data-n="' + nom + '" data-v="' + (precio != null ? precio : '') + '"';
    var ht = ficha && /^(xiaomi|lentesworld)$/.test(ficha.ht) ? ficha.ht : 'honor';
    var hIc = ht === 'xiaomi' ? '<img class="cl-honor-ic cl-xiaomi-ic" src="/assets/img/tiendas/xiaomi.jpg" alt="Xiaomi">' : ht === 'lentesworld' ? '<img class="cl-honor-ic cl-lw-ic" src="/assets/img/tiendas/lentesworld.svg" alt="LentesWorld">' : '<img class="cl-honor-ic" src="/assets/img/tiendas/honor.svg" alt="HONOR">';
    var verFicha = cat.u + (cat.l ? '#prod=' + encodeURIComponent(p.id) : '');
    return '<article class="cl-card bu-card">'
      + (img
        ? '<div class="cl-card-img"><img src="' + esc(img) + '" alt="' + nom + '" loading="lazy" decoding="async" referrerpolicy="no-referrer"></div>'
        : '<div class="cl-card-img bu-noimg" aria-hidden="true">' + vis(cat.u) + '</div>')
      + '<h3 class="cl-card-name">' + nom + '</h3>'
      + '<p class="bu-cat">' + esc(cat.t) + (p.marca ? ' · ' + esc(p.marca) : '') + '</p>'
      + '<div class="cl-price' + (honor ? ' cl-price--honor' : '') + '">'
      + '<div class="cl-price-store">' + (honor ? hIc : '<img class="cl-ml-ic" src="/logomercado-ic.png" alt=""><span>Mercado<br>Libre</span>') + '</div>'
      + '<div class="cl-price-row"><strong>' + (precio != null ? esc(money(precio)) + ' MXN' : 'Consulta el precio') + '</strong></div>'
      + (link
        ? '<a class="cl-btn-ml" href="' + esc(link) + '" target="_blank" rel="sponsored nofollow noopener" data-ml="1" data-n="' + nom + '" data-v="' + (precio != null ? precio : '') + '"><img class="cl-ml-ic" src="/logomercado-ic.png" alt=""><span class="lg">Ver en Mercado Libre</span><span class="sm">Ver en ML</span> <span aria-hidden="true">&#8599;</span></a>'
        : honor ? '<a class="cl-btn-honor" href="' + esc(honor) + datos + ' data-honor="' + ht + '"><span>Ver en</span> ' + hIc + ' <span aria-hidden="true">&#8599;</span></a>'
        : '')
      + '</div>'
      + '<a class="bu-ficha" href="' + esc(verFicha) + '" data-ficha="' + esc(cat.k) + '">Ver la ficha y su histórico &rsaquo;</a>'
      + '</article>';
  }

  /* La foto de la categoría (js/categorias.js), que comparten las cajas de búsqueda. */
  function vis(u) { return window.CMX_VIS ? window.CMX_VIS(u) : ''; }

  /* La palabra que se le pasa al filtro de texto del listado. */
  function filtroListado(q) {
    var t = q.trim().split(/\s+/);
    if (t.length < 2) return q.trim();
    return t.slice().sort(function (a, b) { return b.length - a.length; })[0];
  }

  /* ── render ─────────────────────────────────────────────────────────────── */

  function pintar(q, res) {
    var resumen = $('bu-resumen');
    var indice = $('bu-indice');
    var cuerpo = $('bu-cuerpo');

    if (!res.total) {
      resumen.innerHTML = '<h1 class="bu-h1">Sin resultados para «' + esc(q) + '»</h1>'
        + '<p class="bu-lead">No encontramos ningún producto con eso. Prueba con una marca («samsung», «apple», «lg»), '
        + 'con el tipo de producto («freidora», «sofá cama», «proteína vegana») o con un modelo.</p>';
      indice.innerHTML = '';
      cuerpo.innerHTML = '<div class="bu-vacio"><p>Esto es lo que comparamos hoy:</p><div class="bu-cats" id="bu-todas"></div></div>';
      todasLasCategorias();
      montarDock(null);
      ga('buscar_sitio', { search_term: q, resultados: 0 });
      return;
    }

    var nCats = res.cats.length;
    resumen.innerHTML = '<h1 class="bu-h1">' + esc(q) + '</h1>'
      + '<p class="bu-lead"><b>' + res.total + '</b> ' + (res.total === 1 ? 'producto' : 'productos')
      + ' en ' + nCats + (nCats === 1 ? ' categoría' : ' categorías')
      + ', con su precio y el enlace a la tienda.</p>';

    indice.innerHTML = res.cats.map(function (f) {
      return '<a class="bu-chip" href="#bu-' + esc(f.cat.k) + '">' + vis(f.cat.u) + esc(f.cat.t)
        + ' <b>' + f.items.length + '</b></a>';
    }).join('');

    cuerpo.innerHTML = res.cats.map(function (f) {
      var c = f.cat;
      var n = f.items.length;
      /* El filtro del listado busca el TEXTO TAL CUAL dentro de la ficha, y
         aquí se busca por palabras sueltas: mandarle «sofa cama» enseñaría 5
         donde esta página dice 23, y la cuenta de arriba quedaría desmentida
         por el propio enlace. Así que con varias palabras se manda la más
         larga (la que de verdad manda en la búsqueda) y el enlace lo dice. */
      var filtro = filtroListado(q);
      var verTodos = c.l
        ? '<a class="bu-sec-link" href="' + esc(c.u) + '#q=' + encodeURIComponent(filtro) + '">Ver ' + esc(c.t)
          + (filtro === q ? ' con este filtro' : ' con «' + esc(filtro) + '»') + ' &rsaquo;</a>'
        : '<a class="bu-sec-link" href="' + esc(c.u) + '">Ir a ' + esc(c.t) + ' &rsaquo;</a>';
      return '<section class="bu-sec" id="bu-' + esc(c.k) + '" data-cat="' + esc(c.k) + '">'
        + '<header class="bu-sec-hd"><h2>' + vis(c.u) + esc(c.t) + ' <em>' + n + (n === 1 ? ' producto' : ' productos') + '</em></h2>'
        + verTodos + '</header>'
        + '<div class="cl-grid bu-grid" data-grid="' + esc(c.k) + '"></div>'
        + (n > TOPE_INICIAL ? '<button type="button" class="bu-mas" data-mas="' + esc(c.k) + '">Ver más de ' + esc(c.t) + ' (' + (n - TOPE_INICIAL) + ')</button>' : '')
        + '</section>';
    }).join('');

    res.cats.forEach(function (f) { seccion(f, q); });
    montarDock(res);
    ga('buscar_sitio', { search_term: q, resultados: res.total, categorias: nCats });
  }

  /* Cada sección pinta en cuanto llega SU catálogo de fotos, no cuando llegan
     todos: la primera categoría es la que más resultados tiene y es la que la
     persona va a mirar. */
  function seccion(fila, q) {
    var c = fila.cat;
    var grid = document.querySelector('[data-grid="' + c.k + '"]');
    if (!grid) return;
    var mostrados = TOPE_INICIAL;

    function dibuja(fichas) {
      grid.innerHTML = fila.items.slice(0, mostrados).map(function (p) {
        return tarjeta(p, c, fichas ? fichas[p.id] : null);
      }).join('');
    }
    dibuja(null);

    /* Las fotos (y el fetch de su catálogo) se piden cuando la sección se
       acerca a la pantalla. Con «pantallas» son once categorías: pedir los
       once catálogos y doscientas fotos de golpe hace que Mercado Libre
       empiece a no contestar y salgan tarjetas sin imagen. El texto ya está
       pintado desde el primer momento. */
    function fotos() {
    catalogo(c.f).then(function (cat) {
      var fichas = (cat && cat.items) || null;
      dibuja(fichas);
      var btn = document.querySelector('[data-mas="' + c.k + '"]');
      if (btn) {
        btn.addEventListener('click', function () {
          mostrados += PASO;
          dibuja(fichas);
          if (mostrados >= fila.items.length) btn.remove();
          else btn.textContent = 'Ver más de ' + c.t + ' (' + (fila.items.length - mostrados) + ')';
          ga('buscar_ver_mas', { search_term: q, page_section: c.s });
        });
      }
    });
    }

    var sec = document.getElementById('bu-' + c.k);
    if (!sec || !window.IntersectionObserver) { fotos(); return; }
    var io = new IntersectionObserver(function (ent) {
      if (!ent.some(function (e) { return e.isIntersecting; })) return;
      io.disconnect();
      fotos();
    }, { rootMargin: '500px 0px' });
    io.observe(sec);
  }

  function todasLasCategorias() {
    var caja = $('bu-todas');
    if (!caja || !window.CMX_CATS) return;
    caja.innerHTML = window.CMX_CATS.map(function (c) {
      return '<a class="bu-chip" href="' + esc(c.url) + '">' + vis(c.url) + esc(c.name) + '</a>';
    }).join('');
  }

  /* ── arranque ───────────────────────────────────────────────────────────── */

  /* «temu» u «honor» son tiendas, no productos: el enlace a su página va delante de los resultados. */
  function tienda(q) {
    var t = String(q).toLowerCase(), c = (window.CMX_CATS || []).filter(function (x) {
      return x.url.indexOf('/tiendas/') === 0 && (x.tags || []).some(function (g) { return (' ' + t + ' ').indexOf(' ' + g + ' ') > -1; });
    })[0];
    if (c) $('bu-indice').insertAdjacentHTML('afterbegin', '<a class="bu-chip" href="' + esc(c.url) + '">' + vis(c.url) + 'Ver la tienda: ' + esc(c.name) + '</a>');
  }

  function buscar(q) {
    document.title = q ? q + ' — Buscar en comparalo.mx' : 'Buscar en comparalo.mx';
    var caja = $('bu-in');
    if (caja && caja.value !== q) caja.value = q;
    if (!q) {
      $('bu-resumen').innerHTML = '<h1 class="bu-h1">Busca en todo comparalo.mx</h1>'
        + '<p class="bu-lead">Escribe una marca, un modelo o lo que quieras comparar y te enseñamos todo lo que tenemos, por categoría.</p>';
      $('bu-indice').innerHTML = '';
      $('bu-cuerpo').innerHTML = '<div class="bu-vacio"><p>Esto es lo que comparamos hoy:</p><div class="bu-cats" id="bu-todas"></div></div>';
      todasLasCategorias();
      montarDock(null);
      return;
    }
    $('bu-cuerpo').innerHTML = '<p class="bu-load">Buscando «' + esc(q) + '»…</p>';
    window.CMXBuscador.cargar().then(function () {
      pintar(q, window.CMXBuscador.agrupado(q));
      tienda(q);
    }).catch(function () {
      $('bu-cuerpo').innerHTML = '<p class="bu-load">No pudimos cargar el buscador. Recarga la página en un momento.</p>';
    });
  }

  /* ── barra flotante ──────────────────────────────────────────────────────
     Al bajar por los resultados se pierde de vista en qué categoría vas y el
     índice de arriba queda lejos. La barra dice la categoría de la sección que
     estás leyendo, lleva a su listado completo, y con «Categorías» salta a
     cualquiera de las otras sin volver al principio. */
  var dock = { filas: [], actual: -1, pide: false };

  function montarDock(res) {
    var d = $('bu-dock'), bt = $('bu-dock-cats'), sh = $('bu-sheet');
    if (!d) return;
    dock.filas = res && res.cats ? res.cats : [];
    dock.actual = -1;
    cerrarHoja();
    if (dock.filas.length < 1) { d.hidden = true; d.classList.remove('on'); return; }
    d.hidden = false;
    $('bu-dock-n').textContent = dock.filas.length;
    bt.hidden = dock.filas.length < 2;

    sh.innerHTML = '<h3>Ir a una categoría de tus resultados</h3>' + dock.filas.map(function (f) {
      return '<a href="#bu-' + esc(f.cat.k) + '" data-salta="' + esc(f.cat.k) + '">'
        + vis(f.cat.u) + '<span>' + esc(f.cat.t) + '</span>'
        + '<b>' + f.items.length + '</b></a>';
    }).join('');
    marcarActual(true);
  }

  function cerrarHoja() {
    var sh = $('bu-sheet'), bt = $('bu-dock-cats');
    if (sh) sh.hidden = true;
    if (bt) bt.setAttribute('aria-expanded', 'false');
  }

  /* Cuál se está leyendo: la última sección cuyo encabezado ya pasó por
     debajo del encabezado del sitio. */
  function marcarActual(forzar) {
    if (!dock.filas.length) return;
    var y = window.pageYOffset + 150, i = 0, j;
    for (j = 0; j < dock.filas.length; j++) {
      var el = document.getElementById('bu-' + dock.filas[j].cat.k);
      if (el && el.getBoundingClientRect().top + window.pageYOffset <= y) i = j;
    }
    var d = $('bu-dock');
    d.classList.toggle('on', window.pageYOffset > 420);
    if (i === dock.actual && !forzar) return;
    dock.actual = i;
    var c = dock.filas[i].cat, go = $('bu-dock-go');
    go.href = c.u;
    go.innerHTML = vis(c.u) + '<span>Ir a ' + esc(c.t) + '</span><span>&rsaquo;</span>';
    go.setAttribute('data-k', c.k);
  }

  function initDock() {
    var bt = $('bu-dock-cats'), sh = $('bu-sheet'), go = $('bu-dock-go');
    if (!bt || !sh || !go) return;

    window.addEventListener('scroll', function () {
      if (dock.pide) return;
      dock.pide = true;
      window.requestAnimationFrame(function () { dock.pide = false; marcarActual(false); });
    }, { passive: true });

    bt.addEventListener('click', function (e) {
      e.stopPropagation();
      var abrir = sh.hidden;
      sh.hidden = !abrir;
      bt.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    });

    sh.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('[data-salta]') : null;
      if (!a) return;
      e.preventDefault();
      var k = a.getAttribute('data-salta'), el = document.getElementById('bu-' + k);
      cerrarHoja();
      if (!el) return;
      // Sin `behavior:'smooth'`: hay navegadores donde esa forma no mueve nada
      // (comprobado aquí mismo), y un botón de saltar que no salta no existe.
      window.scrollTo(0, el.getBoundingClientRect().top + window.pageYOffset - 90);
      ga('buscar_dock_saltar', { page_section: 'buscar', search_term: consulta(), categoria: k });
    });

    go.addEventListener('click', function () {
      ga('buscar_dock_categoria', { page_section: 'buscar', search_term: consulta(), categoria: go.getAttribute('data-k') || '' });
    });

    document.addEventListener('click', function (e) {
      if (sh.hidden) return;
      if (e.target.closest && (e.target.closest('#bu-sheet') || e.target.closest('#bu-dock'))) return;
      cerrarHoja();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') cerrarHoja(); });
  }

  function init() {
    var form = $('bu-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var v = ($('bu-in').value || '').trim();
        var url = '/buscar/' + (v ? '?q=' + encodeURIComponent(v) : '');
        try { history.pushState(null, '', url); buscar(v); }
        catch (err) { location.href = url; }
      });
    }
    window.addEventListener('popstate', function () { buscar(consulta()); });
    // Los clics a tienda se miden igual que en los listados.
    document.addEventListener('click', function (e) {
      var hb = e.target.closest ? e.target.closest('[data-honor]') : null;
      if (hb) ga('affiliate_click_' + hb.getAttribute('data-honor'), { page_section: 'buscar', product_name: hb.getAttribute('data-n') || '', price: Number(hb.getAttribute('data-v')) || undefined, platform: hb.getAttribute('data-honor') });
      var a = e.target.closest ? e.target.closest('[data-ml]') : null;
      if (a) ga('affiliate_click_ml', { page_section: 'buscar', product_name: a.getAttribute('data-n') || '', price: Number(a.getAttribute('data-v')) || undefined, platform: 'mercadolibre' });
      var f = e.target.closest ? e.target.closest('[data-ficha]') : null;
      if (f) ga('buscar_abrir_ficha', { page_section: 'buscar', search_term: consulta(), categoria: f.getAttribute('data-ficha') || '' });
    });
    initDock();
    buscar(consulta());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
