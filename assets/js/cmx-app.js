/* comparalo.mx como app instalable (30-dic-2026).
 *
 * El sitio ES la app: no hay nada que descargar de una tienda ni versiones que
 * subir. Quien la instala abre la misma web a pantalla completa, y como /sw.js
 * no guarda nada en caché, cada vez que entra ve la interfaz y los precios de hoy.
 *
 * Qué hace este archivo, y nada más:
 *  · guarda el aviso de instalación de Chrome/Edge (`beforeinstallprompt`) para
 *    que el botón «Instalar la app» instale de un toque;
 *  · donde no hay aviso (iPhone, Firefox, el navegador de Facebook o Instagram)
 *    el mismo botón es un enlace normal a /app/, que explica los pasos;
 *  · dentro de la app ya instalada esconde esos botones: ofrecer instalar lo que
 *    ya se instaló es ruido;
 *  · mide: `app_instalar` (cada toque, con `resultado`), `app_instalada` y
 *    `app_abrir` (una vez por sesión, cuando se abre desde el icono).
 *
 * Marca cualquier control con `data-cmx-app-install="<origen>"`. Si es un <a>,
 * su href debe ser /app/: es lo que pasa cuando no se puede instalar de un toque.
 */
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var ga = function (n, p) { if (typeof window.gtag === 'function') { try { window.gtag('event', n, p || {}); } catch (e) {} } };
  var raiz = document.documentElement;

  var esIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var esAndroid = /Android/.test(ua);
  /* Los navegadores de dentro de las apps de redes no dejan instalar nada. */
  var enRed = /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Line\/|Twitter|Snapchat|Pinterest/i.test(ua);
  var instalada = !!navigator.standalone;
  try { instalada = instalada || window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: minimal-ui)').matches; } catch (e) {}

  var aviso = null;   // el `beforeinstallprompt` guardado
  var oyentes = [];
  function estado() {
    return { instalada: instalada, puede: !!aviso, ios: esIOS, android: esAndroid, enRed: enRed };
  }
  function avisar() { for (var i = 0; i < oyentes.length; i++) { try { oyentes[i](estado()); } catch (e) {} } }

  function pintar() {
    raiz.classList.toggle('cmx-app-in', instalada);
    raiz.classList.toggle('cmx-app-ok', !!aviso && !instalada);
    if (!instalada) return;
    var els = document.querySelectorAll('[data-cmx-app-install]');
    for (var i = 0; i < els.length; i++) {
      var li = els[i].parentNode && els[i].parentNode.tagName === 'LI' ? els[i].parentNode : els[i];
      li.hidden = true;
    }
  }

  function instalar(origen) {
    if (!aviso) { ga('app_instalar', { origen: origen, resultado: 'sin_aviso', plataforma: plataforma() }); return false; }
    var a = aviso; aviso = null;
    try {
      a.prompt();
      a.userChoice.then(function (r) {
        ga('app_instalar', { origen: origen, resultado: r && r.outcome === 'accepted' ? 'aceptada' : 'rechazada', plataforma: plataforma() });
        pintar(); avisar();
      });
    } catch (e) { return false; }
    return true;
  }
  function plataforma() { return enRed ? 'red_social' : esIOS ? 'ios' : esAndroid ? 'android' : 'escritorio'; }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();          // sin la barrita automática: se instala cuando la persona lo pide
    aviso = e; pintar(); avisar();
  });
  window.addEventListener('appinstalled', function () {
    aviso = null; ga('app_instalada', { plataforma: plataforma() });
    try { localStorage.setItem('cmx-app-instalada', '1'); } catch (e) {}
    pintar(); avisar();
  });

  /* Un solo oyente para todo el documento: el botón del menú se crea después. */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-cmx-app-install]') : null;
    if (!el) return;
    var origen = el.getAttribute('data-cmx-app-install') || 'otro';
    if (instalar(origen)) { e.preventDefault(); return; }
    /* Sin aviso: un <a> sigue a /app/ por su cuenta; un <button> lo llevamos. */
    if (el.tagName !== 'A' && location.pathname !== '/app/') location.href = '/app/';
  });

  if (instalada) {
    var visto = false;
    try { visto = !!sessionStorage.getItem('cmx-app-abrir'); sessionStorage.setItem('cmx-app-abrir', '1'); } catch (e) {}
    if (!visto) {
      var lanzar = function () { ga('app_abrir', { plataforma: plataforma() }); };
      if (document.readyState === 'complete') lanzar(); else window.addEventListener('load', lanzar);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pintar); else pintar();

  window.CMXApp = {
    estado: estado,
    instalar: instalar,
    alCambiar: function (fn) { oyentes.push(fn); try { fn(estado()); } catch (e) {} }
  };
})();
