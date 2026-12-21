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
  var btn = document.querySelector('[data-pp-aviso]');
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

  if (btn && CAT && ID) {
    /* Si ya estaba pedido en este dispositivo, el botón nace encendido: volver a
       preguntar lo que ya se sabe es la forma más rápida de que dejen de pulsarlo. */
    try {
      if (window.cmxAlertas && window.cmxAlertas.yaPedido && window.cmxAlertas.yaPedido(CAT, ID)) {
        btn.classList.add('is-on'); btn.textContent = '✓ Te avisamos';
      }
    } catch (e) {}

    btn.addEventListener('click', function () {
      if (!window.cmxAlertas) return;
      var on = btn.classList.contains('is-on');
      if (on) {
        btn.classList.remove('is-on'); btn.textContent = '✉ Avísame si baja';
        window.cmxAlertas.olvida(CAT, ID);
        ga('avisame_quitar', { page_section: 'pagina_producto', product_name: datos().nombre });
        return;
      }
      btn.classList.add('is-on'); btn.textContent = '✓ Te avisamos';
      ga('avisame_si_baja', { page_section: 'pagina_producto', product_name: datos().nombre });
      Promise.resolve(window.cmxAlertas.pedir(datos(), 'pagina_producto')).then(function (ok) {
        if (!ok) { btn.classList.remove('is-on'); btn.textContent = '✉ Avísame si baja'; }
      });
    });
  }

  if (ml) {
    ml.addEventListener('click', function () {
      ga('affiliate_click_ml', {
        platform: 'mercado_libre',
        product_name: ml.getAttribute('data-n') || '',
        price: parseFloat(ml.getAttribute('data-v')) || 0,
        page_section: 'pagina_producto'
      });
    });
  }
})();
