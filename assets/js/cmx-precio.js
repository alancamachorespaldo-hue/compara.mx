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
      hueco.innerHTML = '<div class="pp-al-ok"><b>✓ Ya te avisamos de este producto</b>'
        + '<p>Te escribimos en cuanto baje de precio. Si no te llegan nuestros correos, '
        + 'revisa la carpeta de spam y márcalos como «no es spam».</p>'
        + '<button type="button" class="pp-al-quitar">Dejar de seguirlo</button></div>';
      hueco.querySelector('.pp-al-quitar').addEventListener('click', function () {
        window.cmxAlertas.olvida(CAT, ID);
        ga('avisame_quitar', { page_section: 'pagina_producto', product_name: datos().nombre });
        pintaForm();
      });
    }

    function pintaForm() {
      hueco.innerHTML = '';
      hueco.appendChild(window.cmxAlertas.formulario({
        id: 'pp-al-' + String(ID).replace(/[^a-zA-Z0-9_-]/g, ''),
        titulo: '¿Te avisamos si baja?',
        texto: 'Déjanos tu correo y te escribimos SOLO cuando este producto baje de precio, con su historial. Nunca a diario.',
        cta: 'Avísame',
        origen: 'pagina_producto',
        productos: function () { return [datos()]; },
        hecho: function () {
          ga('avisame_si_baja', { page_section: 'pagina_producto', product_name: datos().nombre });
        }
      }));
    }

    if (ya) pintaYaPedido(); else pintaForm();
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
