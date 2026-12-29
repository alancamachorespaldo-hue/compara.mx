/* cmx-precio.js — lo poco que la página de producto necesita en el navegador.
 *
 * La página se lee entera sin JavaScript: las cifras, la curva y la tabla van
 * en el HTML, que es el punto de estas páginas. Aquí solo van las dos cosas que
 * no se pueden servir: pedir el aviso y contar el clic a tienda.
 *
 * El aviso reutiliza `cmx-alertas.js`, el mismo de los listados y de /ofertas/,
 * con la pareja (favKey, id) que la página lleva en el <body>: es la misma con
 * la que el listado guarda los avisos, así que un aviso pedido aquí y otro
 * pedido allá son el mismo, y el correo diario los agrupa sin duplicar.
 *
 * El botón se enciende al instante —nadie espera a la red para ver que su clic
 * sirvió— y se APAGA si el alta no se hizo: un botón que dice «te avisamos»
 * cuando no se avisó de nada es peor que no tenerlo. Es la misma regla que en
 * cmx-list.js, y por eso `pedir()` devuelve true solo si quedó pedido.
 */
(function () {
  'use strict';
  var b = document.body;
  var CAT = b.getAttribute('data-pp-cat') || '';
  var ID = b.getAttribute('data-pp-id') || '';
  var ml = document.querySelector('[data-pp-ml]');

  function ga(ev, par) {
    try { if (typeof gtag === 'function') gtag('event', ev, par || {}); } catch (e) {}
  }

  function datos() {
    var img = document.querySelector('.pp-img');
    var h1 = document.querySelector('.pp-hd h1');
    return {
      categoria: CAT,
      id: ID,
      nombre: h1 ? h1.textContent.trim() : '',
      precio: ml ? (parseFloat(ml.getAttribute('data-v')) || 0) : 0,
      img: img ? img.getAttribute('src') : '',
      url: location.pathname
    };
  }

  /* EL CAMPO DE CORREO VA A LA VISTA (21-dic-2026). Antes era un boton que
     abria una ventana: el paso que de verdad hay que dar —escribir el correo—
     quedaba escondido detras de un clic, en la pagina donde la gente ya esta
     mirando el precio y es cuando mas sentido tiene pedirlo.
     El formulario es el MISMO de `cmx-alertas.js` que usan los listados y
     /ofertas/, asi que el aviso de confirmar (y de mirar en spam) es uno solo y
     no hay dos textos que se desincronicen. */
  var hueco = document.querySelector('[data-pp-alerta]');
  if (hueco && CAT && ID && window.cmxAlertas && window.cmxAlertas.formulario) {
    var ya = false;
    try { ya = !!(window.cmxAlertas.yaPedido && window.cmxAlertas.yaPedido(CAT, ID)); } catch (e) {}

    function pintaYaPedido() {
      var cel = window.cmxAlertas.porPush && window.cmxAlertas.porPush(CAT, ID);
      hueco.innerHTML = '<div class="pp-al-ok"><b>✓ Aviso activado</b>'
        + (cel ? '<p>Te mandamos una notificación a este dispositivo cuando baje de precio.</p>'
          : '<p>Te mandamos un correo en cuanto baje de precio. Si no te llegan nuestros correos, '
        + 'revisa la carpeta de spam y márcalos como «no es spam».</p>')
        + '<button type="button" class="pp-al-quitar">Dejar de seguirlo</button></div>';
      hueco.querySelector('.pp-al-quitar').addEventListener('click', function () {
        window.cmxAlertas.olvida({ categoria: CAT, id: ID }, 'usuario');
        ga('avisame_quitar', { page_section: 'pagina_producto', product_name: datos().nombre });
        pintaForm();
      });
    }

    function pintaForm() {
      hueco.innerHTML = '';
      hueco.appendChild(window.cmxAlertas.formulario({
        id: 'pp-al-' + String(ID).replace(/[^a-zA-Z0-9_-]/g, ''),
        titulo: '¿Te avisamos si baja?',
        /* Una línea, no tres: en un móvil el formulario iba antes del precio
           y con el texto largo empujaba el precio fuera de la primera
           pantalla, que es lo único que la persona vino a ver. */
        texto: 'Te escribimos solo cuando baje, nunca a diario.',
        textoPush: 'Elige cómo quieres enterarte. Solo cuando baje, nunca a diario.',
        cta: 'Activar aviso',
        push: true,
        pushListo: function () {
          ga('avisame_si_baja', { page_section: 'pagina_producto', product_name: datos().nombre });
          pintaYaPedido();
        },
        origen: 'pagina_producto',
        productos: function () { return [datos()]; },
        hecho: function () {
          ga('avisame_si_baja', { page_section: 'pagina_producto', product_name: datos().nombre });
        }
      }));
    }

    if (ya) pintaYaPedido(); else pintaForm();
  }

  /* El clic del botón de compra ya no se engancha aquí: lo hace el bloque
     delegado del final, que alcanza también a los comparables. */
})();

/* ── El tooltip de la gráfica ─────────────────────────────────────────────
   Cada día tiene su punto invisible en el HTML con la fecha y el precio ya
   escritos por el generador: aquí no se calcula ni se formatea ningún dato,
   solo se enseña el del punto que se señala. Un día sin registro lo dice; no
   se inventa un valor ni se toma el del vecino.
   Funciona con el cursor y con el dedo: en una pantalla táctil no hay «pasar
   por encima», así que el toque también lo abre, y tocar fuera lo cierra. */
(function () {
  var plot = document.querySelector('[data-pp-plot]');
  if (!plot) return;
  var tip = plot.querySelector('.pp-tip');
  var cur = plot.querySelector('.pp-cur');
  var hits = [].slice.call(plot.querySelectorAll('.pp-hit'));
  if (!tip || !hits.length) return;

  function cerrar() { tip.hidden = true; if (cur) cur.hidden = true; }

  function abrir(h) {
    var t = h.getAttribute('data-t');
    tip.textContent = h.getAttribute('data-f') + ' · ' + h.getAttribute('data-p');
    tip.style.left = h.getAttribute('data-l') + '%';
    /* Sin dato no hay altura a la que anclar: la burbuja va a media gráfica. */
    tip.style.top = (t === null ? 50 : Number(t)) + '%';
    tip.hidden = false;
    if (cur) {
      if (t === null) { cur.hidden = true; }
      else { cur.style.left = h.getAttribute('data-l') + '%'; cur.style.top = t + '%'; cur.hidden = false; }
    }
  }

  /* Un solo par de escuchas en el contenedor en vez de dos por punto: son
     hasta 60 puntos y no hay motivo para registrar 120 escuchas. */
  function desde(e) {
    var t = e.target;
    return t && t.classList && t.classList.contains('pp-hit') ? t : null;
  }
  plot.addEventListener('mouseover', function (e) { var h = desde(e); if (h) abrir(h); });
  plot.addEventListener('mouseleave', cerrar);
  /* Sin `preventDefault`: la gráfica ocupa todo el ancho, así que cancelar el
     toque bloquearía el scroll de quien solo estaba pasando el dedo por encima
     (y la consola lo avisaba: «Ignored attempt to cancel a touchstart… because
     scrolling is in progress»). El `touch-action: pan-y` del CSS ya deja
     desplazar en vertical y la burbuja sale igual. */
  plot.addEventListener('touchstart', function (e) {
    var h = desde(e);
    if (h) abrir(h);
  }, { passive: true });
  document.addEventListener('touchstart', function (e) { if (!plot.contains(e.target)) cerrar(); });
})();

/* ── El panel «Compáralo con…» del móvil ───────────────────────────────────
   En pantalla chica la columna de comparables queda al final de la página, o
   sea donde casi nadie llega. Esto baja el acceso a una barra fija, como en
   las guías, y abre un panel con TODOS los productos de la sección que tienen
   página —no solo los cinco de la barra lateral— y un buscador por marca o
   modelo, que es la pregunta que de verdad se hace: «¿y contra el otro Samsung?».

   El índice se baja UNA vez y solo al abrir el panel: son hasta 79 productos
   por sección y no hay motivo para que los pague quien nunca lo abre. Si la
   descarga falla, el panel lo dice y deja el enlace al listado; no se queda en
   blanco. La barra solo se enciende desde aquí: sin JavaScript no se pinta,
   porque sin JavaScript no abriría nada. */
(function () {
  var dock = document.querySelector('[data-pp-dock]');
  var sheet = document.querySelector('[data-pp-sheet]');
  var bd = document.querySelector('[data-pp-bd]');
  if (!dock || !sheet || !bd) return;

  var lista = sheet.querySelector('[data-pp-list]');
  var campo = sheet.querySelector('[data-pp-q]');
  var abrirB = dock.querySelector('[data-pp-open]');
  var SEC = dock.getAttribute('data-sec');
  var YO = dock.getAttribute('data-yo');
  var MI_CMP = dock.getAttribute('data-cmp') || '';
  var MI_PRECIO = Number(dock.getAttribute('data-precio')) || 0;
  var LISTADO = dock.getAttribute('data-listado') || '';
  var datos = null, bajando = false, abierto = false;

  dock.classList.add('is-on');
  /* La clase en el body abre el hueco para que la barra no tape el pie. Va
     aquí y no con `:has()` en el CSS: lo que enciende la barra es el JS, así
     que el hueco se abre en el mismo sitio y no depende del soporte de `:has`. */
  document.body.classList.add('pp-dock-on');

  var pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : t; return d.innerHTML; }
  /* Sin acentos y en minúsculas, para que «iphone» encuentre «iPhone» y
     «cafe» encuentre «café»: nadie teclea los acentos en un buscador. */
  function llano(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  function fila(o) {
    var cmp = (MI_CMP && o.c && o.c !== MI_CMP)
      ? '<a class="pp-f-cmp" href="' + esc(LISTADO) + '#comparar=' + encodeURIComponent(MI_CMP) + ',' + encodeURIComponent(o.c) + '">'
        + '<img src="/favicon.svg" alt="" width="16" height="11">Compáralo</a>'
      : '';
    var dif = o.p - MI_PRECIO;
    var txt = !MI_PRECIO ? '' : dif === 0 ? 'cuesta lo mismo'
      : (dif < 0 ? pesos.format(-dif) + ' más barato' : pesos.format(dif) + ' más caro');
    var esp = (o.e || []).map(function (par) {
      return '<span class="pp-f-e"><b>' + esc(par[0]) + ':</b> ' + esc(par[1]) + '</span>';
    }).join('');
    return '<div class="pp-f">'
      + '<a class="pp-f-tap" href="/precios/' + esc(SEC) + '/' + esc(o.s) + '/">'
      + (o.i ? '<img src="' + esc(o.i) + '" alt="" width="48" height="48" loading="lazy">' : '<span class="pp-f-sin"></span>')
      + '<span class="pp-f-tx"><span class="pp-f-n">' + esc(o.n) + '</span>'
      + '<span class="pp-f-p">' + pesos.format(o.p) + ' <em>' + txt + '</em></span>'
      + (esp ? '<span class="pp-f-esp">' + esp + '</span>' : '')
      + '</span></a>'
      + (cmp ? '<div class="pp-f-acc">' + cmp + '</div>' : '')
      + '</div>';
  }

  function pintar() {
    if (!datos) return;
    var q = llano(campo.value).trim();
    var hay = datos.items.filter(function (o) { return o.s !== YO; });
    if (q) {
      var partes = q.split(/\s+/);
      hay = hay.filter(function (o) {
        var n = llano(o.n);
        /* Todas las palabras, en cualquier orden: «samsung 256» encuentra el
           «Samsung Galaxy … 256 GB» sin tener que teclearlo entero. */
        return partes.every(function (w) { return n.indexOf(w) >= 0; });
      });
    } else {
      /* Sin búsqueda, lo más parecido en precio primero: es la comparación
         que de verdad se hace. */
      hay = hay.slice().sort(function (a, b) { return Math.abs(a.p - MI_PRECIO) - Math.abs(b.p - MI_PRECIO); });
    }
    if (!hay.length) {
      lista.innerHTML = '<p class="pp-sheet-vacio">No encontramos ninguno con «' + esc(campo.value) + '». '
        + '<a href="' + esc(LISTADO) + '">Ver todos en el listado →</a></p>';
      return;
    }
    lista.innerHTML = '<p class="pp-sheet-n">' + hay.length + (hay.length === 1 ? ' producto' : ' productos')
      + (q ? ' con «' + esc(campo.value) + '»' : (MI_PRECIO ? ' con historial, del más parecido en precio' : ' con historial, del más barato al más caro'))
      + '</p>' + hay.map(fila).join('');
  }

  function bajar() {
    if (datos || bajando) return;
    bajando = true;
    lista.innerHTML = '<p class="pp-sheet-n">Cargando…</p>';
    fetch('/assets/data/precios/' + SEC + '.json')
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { datos = j; bajando = false; pintar(); })
      .catch(function () {
        bajando = false;
        lista.innerHTML = '<p class="pp-sheet-vacio">No pudimos cargar la lista. '
          + '<a href="' + esc(LISTADO) + '">Ver todos en el listado →</a></p>';
      });
  }

  function abrir() {
    abierto = true;
    sheet.classList.add('is-open');
    bd.classList.add('is-open');
    abrirB.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    bajar();
    /* En un móvil, enfocar el campo abre el teclado y se come el panel: el
       foco va a la hoja, y quien quiera buscar toca el campo. */
    sheet.setAttribute('tabindex', '-1');
    sheet.focus({ preventScroll: true });
  }
  function cerrar() {
    abierto = false;
    sheet.classList.remove('is-open');
    bd.classList.remove('is-open');
    abrirB.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    abrirB.focus({ preventScroll: true });
  }

  abrirB.addEventListener('click', abrir);
  bd.addEventListener('click', cerrar);
  sheet.querySelector('[data-pp-close]').addEventListener('click', cerrar);
  document.addEventListener('keydown', function (e) { if (abierto && e.key === 'Escape') cerrar(); });
  campo.addEventListener('input', pintar);
})();

/* ── Clic en el enlace de afiliado ───────────────────────────────────────────
   DOS COSAS QUE ESTABAN MAL, las dos medidas en el navegador el 21-dic-2026.

   · En un COMPARABLE no se disparaba NINGÚN evento de afiliado. El manejador
     que había aquí se ataba a un solo elemento —el botón de la cabecera— y la
     captura automática de analytics.js tampoco saltaba, así que esos clics no
     entraban en «clics a tienda»: el KPI venía corto y nadie lo sabía. Por eso
     esto es delegado y cubre todos los `[data-pp-ml]`.
   · Yo había inventado un vocabulario nuevo (`producto`, `precio`, `tienda`)
     cuando el sitio ya tiene el suyo en cmx-list, cmx-guia, cmx-ofertas y en
     este mismo archivo: `product_name`, `price`, `platform`, `page_section`.
     Dos nombres para el mismo dato obligan a registrar dos dimensiones en GA4
     y parten los informes en dos. Se usa el del sitio.

   Salen DOS eventos por clic, a propósito y sin solaparse:
   · el canónico (`affiliate_click_ml` / `affiliate_click_honor`), que es el
     que `analitica.mjs` suma como «clics a tienda» desde que hay medición;
   · `afiliado_ml_producto`, el que pidió Alan para mirar estas páginas por
     separado, con los MISMOS nombres de parámetro, así que una sola dimensión
     «Producto» (`product_name`) sirve para los dos y para el resto del sitio.

   `origen` es lo único que no existía en ningún sitio, y es la pregunta que
   decide si estas páginas valen la pena: `ficha` es «vine por este y me lo
   llevo» y `comparable` es «vine por otro y me llevé este». */
(function () {
  var cuerpo = document.body;
  if (!cuerpo || cuerpo.className.indexOf('pp') === -1) return;

  function manda(nombre, datos) {
    if (typeof window.trackEvent === 'function') { window.trackEvent(nombre, datos); return; }
    if (typeof window.gtag === 'function') window.gtag('event', nombre, datos);
  }

  /* Los nombres que usa el resto del sitio para cada tienda. Un botón de HONOR
     manda `affiliate_click_honor`, como en los listados: si mandara el de ML,
     el KPI de Mercado Libre contaría ventas que no son suyas. */
  /* `amazon` manda `affiliate_click_amazon`, que es uno de los cuatro eventos
     que `analitica.mjs` suma como «clics a tienda»: sin esta línea el nombre
     saldría del `else` y sería el mismo, pero escrito aquí no depende de que
     nadie cambie ese `else`. El botón de Amazon va sin precio (`data-v="0"`)
     porque su precio no se publica: las reglas de Associates solo dejan
     enseñarlo si viene de su API, y entonces caduca en 24 horas. */
  var CANON = { ml: ['affiliate_click_ml', 'mercado_libre'], honor: ['affiliate_click_honor', 'honor'], amazon: ['affiliate_click_amazon', 'amazon'] };

  /* «Compáralo» con un producto recomendado: el de la columna de al lado o el del panel del celular.
     Aparte de click_comparar_categoria, que es la comparación armada en el listado. */
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('.pp-v-cmp, .pp-f-cmp') : null;
    if (!a) return;
    var li = a.closest('li'), h = document.querySelector('.pp-hd h1'), n = li && li.querySelector('.pp-v-n, .pp-f-n, b');
    manda('click_comparar_recomendacion', {
      product_name: (h ? h.textContent.trim() : '').slice(0, 100),
      recomendado: (n ? n.textContent.trim() : '').slice(0, 100),
      page_section: 'pagina_producto',
      category: cuerpo.getAttribute('data-pp-cat') || '',
      origen: a.classList.contains('pp-f-cmp') ? 'panel_celular' : 'recomendados',
    });
  }, true);

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('[data-pp-ml]') : null;
    if (!a) return;
    var clave = a.getAttribute('data-tienda') || 'ml';
    var par = CANON[clave] || ['affiliate_click_' + clave, clave];
    var precio = parseFloat(a.getAttribute('data-v'));
    var datos = {
      platform: par[1],
      product_name: (a.getAttribute('data-n') || '').slice(0, 100),
      price: precio > 0 ? precio : 0,
      page_section: 'pagina_producto',
      /* De dónde salió el clic. Se mira el ancestro y no una clase del propio
         botón, que es la misma en los dos sitios. */
      origen: a.closest('.pp-hd') ? 'ficha' : (a.closest('.pp-v') ? 'comparable' : (a.closest('.pp-amz') ? 'bloque_amazon' : 'otro')),
      category: cuerpo.getAttribute('data-pp-cat') || '',
      /* El producto de la PÁGINA, siempre, también cuando el clic fue en un
         comparable: sin esto no se sabe desde qué ficha salió la venta. */
      pagina_producto: cuerpo.getAttribute('data-pp-id') || '',
    };
    manda(par[0], datos);
    if (clave === 'ml') manda('afiliado_ml_producto', datos);
  }, true);
}());
