/**
 * cmx-alertas.js — "Recibe un aviso si baja de precio" (alertas por correo, fase 1).
 *
 * Dos puntos de captura, los dos donde la intención ya está puesta:
 *   1. el panel de Guardados: "avísame de mis N guardados" (lo masivo);
 *   2. la ventana del histórico de precio: "avísame de ESTE" (lo puntual, y es
 *      donde la persona está mirando justo la gráfica que quiere seguir).
 *
 * El navegador NO toca la base: habla con la Edge Function `alertas` de
 * Supabase (supabase/functions/alertas/index.ts), que es la única que tiene
 * permiso de escribir. La llave de abajo es `publishable`, pública por diseño:
 * solo sirve para invocar la función.
 *
 * Doble confirmación a propósito: el alta deja la suscripción en 'pendiente' y
 * no llega ni un aviso hasta que la persona da clic en el correo. Es lo que
 * evita que alguien dé de alta correos ajenos y lo que mantiene a comparalo.mx
 * fuera de la carpeta de spam de todos los demás.
 *
 * Lo que se guarda en este dispositivo (localStorage 'comparalo:alertas') es
 * solo el correo ya usado y qué productos ya se pidieron, para no volver a
 * preguntar lo mismo. No es la fuente de verdad: esa es la base.
 */
(function () {
  'use strict';
  if (window.__cmxAlertas) return; window.__cmxAlertas = 1;

  /* ── Configuración ───────────────────────────────────────────────────────
     Mismo proyecto de Supabase que ya usa el admin de Amazon. La clave es
     `publishable` (pública); la service_role vive solo dentro de la función. */
  var SB = 'https://rrmojaeophhprkhrgevl.supabase.co';
  var KEY = 'sb_publishable_uvSNtzzKnUoD4IFXAQsE_A_7vbXh6-d';
  var FN = SB + '/functions/v1/alertas';
  var LS = 'comparalo:alertas';
  var META = 'comparalo:favmeta';
  /* Llave PÚBLICA para las notificaciones: la que devuelve la acción `push_clave`.
     Vacía = la función del servidor todavía no las atiende, y entonces la opción no
     se enseña en ningún sitio: nunca un botón que no pueda cumplir. */
  var PUSH_KEY = window.CMX_PUSH_KEY || 'BOReNVNEBbZCZJK2pd2VnNpAKFmKu_yiArCoNOlmgo816p7xbI_VCoIh21yo8THPWmTml1d5z8eSo69uWSduXZg';

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var ga = function (n, p) { if (typeof window.gtag === 'function') { try { window.gtag('event', n, p || {}); } catch (e) {} } };
  var correoOk = function (e) { return /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[a-z]{2,}$/i.test(String(e || '').trim()); };

  /* ── Memoria del dispositivo ─────────────────────────────────────────── */
  function mem() { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { return {}; } }
  function guardaMem(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} }
  function correoGuardado() { return mem().email || ''; }
  function yaPedido(cat, id) { var m = mem(), k = cat + ':' + id; return !!((m.hechos && m.hechos[k]) || (m.push && m.push[k])); }
  function marca(email, productos) {
    var m = mem(); m.email = email; m.hechos = m.hechos || {};
    productos.forEach(function (p) { m.hechos[p.categoria + ':' + p.id] = 1; });
    m.fecha = new Date().toISOString().slice(0, 10);
    guardaMem(m);
  }

  /* ── Llamada a la función ────────────────────────────────────────────── */
  function api(accion, datos) {
    var body = { accion: accion };
    for (var k in datos) if (Object.prototype.hasOwnProperty.call(datos, k)) body[k] = datos[k];
    return fetch(FN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + KEY },
      body: JSON.stringify(body),
    }).then(function (r) { return r.json().catch(function () { return { ok: false, error: 'red' }; }); })
      .catch(function () { return { ok: false, error: 'red' }; });
  }

  var MENSAJE = {
    correo: 'Revisa el correo: parece que le falta algo.',
    sin_productos: 'Primero elige algún producto con «Recibir aviso si baja».',
    envio: 'No pudimos mandar el correo de confirmación. Inténtalo en un rato.',
    red: 'No hubo conexión. Inténtalo otra vez.',
    servidor: 'Algo falló de nuestro lado. Inténtalo más tarde.',
    token: 'Ese enlace ya no sirve.',
    permiso: 'No diste permiso para las notificaciones. Puedes dejar tu correo aquí abajo.',
    push: 'Tu navegador no pudo activar las notificaciones. Puedes dejar tu correo aquí abajo.',
  };
  var errorDe = function (r) { return MENSAJE[r && r.error] || MENSAJE.servidor; };

  /* ── Alta ────────────────────────────────────────────────────────────── */
  function alta(email, productos, origen) {
    return api('alta', { email: String(email).trim().toLowerCase(), productos: productos, origen: origen, hp: '' })
      .then(function (r) {
        if (r && r.ok) {
          marca(String(email).trim().toLowerCase(), productos);
          // `page_section` es la categoría del producto que se pidió (la primera, si
          // fueron varios): sin ella un alta no se puede atribuir a una página, que es
          // lo único que dice si el botón funciona mejor en unas categorías que en otras.
          var p0 = productos && productos[0];
          ga('alerta_alta', {
            origen: origen, value: productos.length, estado: r.estado || '',
            page_section: (p0 && (p0.categoria || p0.favKey)) || '',
            ruta: location.pathname,
          });
        }
        return r;
      });
  }

  /* ── Notificación en el dispositivo (Web Push) ───────────────────────────
     Sin correo y sin confirmar nada: el permiso lo da el navegador. En iPhone solo
     existe si el sitio está agregado a la pantalla de inicio (lo impone Apple), así
     que en una pestaña de Safari se ofrece el correo y se explica cómo activarla. */
  var esIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var esMovil = esIOS || /Android/i.test(navigator.userAgent);
  var EQUIPO = esMovil ? 'este celular' : 'esta computadora';
  /* La confirmación dice SIEMPRE por dónde llega: «te escribimos» podía ser correo, notificación o mensaje. */
  var EN = 'en ' + EQUIPO;
  /* CORREO, CELULAR O LOS DOS (28-dic-2026). Lo que tiene pedido un producto y el canal que le falta. */
  var clave = function (p) { return p.categoria + ':' + p.id; };
  function tieneCorreo(p) { var m = mem(); return !!(m.hechos && m.hechos[clave(p)]); }
  function tienePush(p) { var m = mem(); return !!(m.push && m.push[clave(p)]); }
  function falta(p) {
    if (tieneCorreo(p) && !tienePush(p)) return pushAqui() && pushPuede() ? 'celular' : '';
    return tienePush(p) && !tieneCorreo(p) ? 'correo' : '';
  }
  function textoListo(p) {
    var c = tieneCorreo(p), u = tienePush(p);
    return c && u ? 'Listo: si baja de precio te avisamos por correo y con una notificación ' + EN + '.'
      : u ? 'Listo: te mandamos una notificación a ' + EQUIPO + ' si baja de precio.'
        : 'Listo: te mandamos un correo a ' + correoGuardado() + ' si baja de precio.';
  }
  function textoFalta(p) { var f = falta(p); return f === 'celular' ? 'También ' + EN : f ? 'También por correo' : ''; }
  /* Lo elegido vale para los siguientes productos: quien pidió los dos canales no vuelve a elegir. */
  function recuerdaCanal(p) { var m = mem(), c = tieneCorreo(p), u = tienePush(p); m.canal = c && u ? 'ambos' : u ? 'celular' : 'correo'; guardaMem(m); }
  /* Suma el canal que falta a un aviso ya pedido. */
  function agrega(p) {
    var f = falta(p);
    if (f === 'celular') return pushAlta([p], 'agregar').then(function (r) {
      if (!r || !r.ok) { aviso(r && r.error === 'permiso' ? 'No diste permiso para las notificaciones. Tu aviso por correo sigue activo.' : errorDe(r), 'mal'); return false; }
      recuerdaCanal(p); aviso(textoListo(p)); return true;
    });
    if (f !== 'correo') return Promise.resolve(false);
    var e = correoGuardado();
    if (!e) return ventana(p, 'agregar', {});
    return alta(e, [p], 'agregar').then(function (r) {
      if (!r || !r.ok) { aviso(errorDe(r), 'mal'); return false; }
      recuerdaCanal(p); aviso(r.estado === 'activo' ? textoListo(p) : textoConfirma(e)); return true;
    });
  }
  function textoConfirma(e) { return 'Te mandamos un correo a ' + e + ' para confirmarlo. Revisa tu bandeja y la carpeta de spam.'; }
  /* La línea «Aviso activado» con el botón para sumar el otro canal. */
  function lineaEstado(p) {
    var d = document.createElement('div');
    (function pinta() {
      var c = tieneCorreo(p), u = tienePush(p), t = textoFalta(p);
      d.innerHTML = '<p class="cmx-al-ya">Aviso activado: si baja de precio te avisamos ' + (c && u ? 'por correo y con una notificación ' + EN : u ? 'con una notificación ' + EN : 'por correo') + '.</p>'
        + (t ? '<button type="button" class="cmx-al-oc">' + t + '</button>' : '');
      if (t) d.lastChild.addEventListener('click', function () { var b = this; b.disabled = true; agrega(p).then(function () { b.disabled = false; pinta(); }); });
    }());
    return d;
  }
  function pushPuede() {
    return !!PUSH_KEY && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission !== 'denied';
  }
  function pushActivo() { return pushPuede() && Notification.permission === 'granted' && !!mem().push; }
  function bytes(s) {
    var c = atob(s.replace(/-/g, '+').replace(/_/g, '/')), o = new Uint8Array(c.length);
    for (var i = 0; i < c.length; i++) o[i] = c.charCodeAt(i);
    return o;
  }
  function pushAlta(productos, origen) {
    var primera = !mem().push, reg;
    // El permiso se pide lo primero: el navegador exige que salga del propio toque.
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') return { ok: false, error: 'permiso' };
      var alta = navigator.serviceWorker.register('/sw.js').then(function () { return navigator.serviceWorker.ready; })
        .then(function (r) { reg = r; return r.pushManager.getSubscription(); })
        .then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(PUSH_KEY) }); })
        .then(function (s) { return api('push_alta', { sub: s.toJSON(), productos: productos }); });
      // Hay navegadores que dicen poder y nunca contestan: sin tope, el botón se quedaría trabado.
      return Promise.race([alta, new Promise(function (res) { setTimeout(function () { res({ ok: false, error: 'push' }); }, 20000); })]);
    }).catch(function () { return { ok: false, error: 'push' }; }).then(function (r) {
      ga('push_activar', { origen: origen, resultado: r && r.ok ? 'ok' : (r && r.error) || 'servidor', page_section: productos[0].categoria });
      if (!r || !r.ok) return r;
      // Evento propio para lo que SÍ quedó: permiso aceptado y aviso guardado en la base.
      ga('push_activado', { product_name: productos[0].nombre || '', item_id: productos[0].id, value: productos.length, origen: origen, page_section: productos[0].categoria });
      var m = mem(); m.push = m.push || {};
      productos.forEach(function (p) { m.push[p.categoria + ':' + p.id] = 1; });
      guardaMem(m);
      if (primera) reg.showNotification('Listo, te avisamos por aquí', { body: 'Te llega una notificación cuando baje de precio.', icon: '/logopng.png' });
      return r;
    });
  }
  function pushQuita(producto) {
    var m = mem(), k = producto.categoria + ':' + producto.id;
    if (!m.push || !m.push[k]) return;
    delete m.push[k]; if (!Object.keys(m.push).length) delete m.push;
    guardaMem(m);
    navigator.serviceWorker.getRegistration('/').then(function (r) { return r && r.pushManager.getSubscription(); })
      .then(function (s) { if (s) return api('push_quitar', { endpoint: s.endpoint, producto: { categoria: producto.categoria, id: producto.id } }); })
      .catch(function () {});
  }

  /* Las páginas donde la notificación está activa declaran el manifest (sin él, el iPhone no
     puede agregar el sitio a la pantalla de inicio). Es la única marca: guías y ofertas no la llevan.
     Desde el 30-dic-2026 TODAS las páginas enlazan el manifest para poder instalarse como app; las que
     lo recibieron solo por eso lo llevan con data-app (lo pone sync-site.js) y aquí no cuentan. */
  function pushAqui() { return !!PUSH_KEY && !!document.querySelector('link[rel="manifest"]:not([data-app])'); }
  function iosSinInicio() { return !!PUSH_KEY && esIOS && !pushPuede() && !navigator.standalone; }

  /* Pone la opción de notificación arriba del correo, dentro de un formulario ya armado.
     Una sola pieza para la ventana de la tarjeta, la del histórico y la página de cada producto. */
  function pintaPush(box, productos, origen, listo) {
    if (pushPuede()) {
      var caja = document.createElement('div');
      caja.className = 'cmx-al-push';
      caja.innerHTML = '<button type="button" class="cmx-al-pb"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>'
        + '<span><b>' + (esMovil ? 'Notificarme en este celular' : 'Notificarme en esta computadora') + '</b><small>Sin dejar tu correo</small></span></button>'
        + '<p class="cmx-al-msg" role="status" aria-live="polite" hidden></p><p class="cmx-al-o"><span>por correo</span></p>';
      box.querySelector('.cmx-al-tx').insertAdjacentElement('afterend', caja);
      caja.querySelector('.cmx-al-pb').addEventListener('click', function () {
        var bt = this, av = caja.querySelector('.cmx-al-msg');
        bt.disabled = true;
        pushAlta(productos(), origen).then(function (r) {
          if (r && r.ok) { var p1 = productos()[0]; recuerdaCanal(p1); listo(r); aviso(textoListo(p1)); return; }
          bt.disabled = Notification.permission === 'denied';
          var fo = box.querySelector('form'); if (fo) fo.hidden = false;
          av.hidden = false; av.className = 'cmx-al-msg is-mal'; av.textContent = errorDe(r);
        });
      });
      /* En la ventana del histórico el correo se abre con un toque: los dos a la vez empujaban
         la gráfica, que es a lo que se vino. */
      if (box.classList.contains('cmx-al--mini')) {
        var o = caja.querySelector('.cmx-al-o'), f = box.querySelector('form');
        o.innerHTML = '<button type="button" class="cmx-al-oc" aria-expanded="false">Recibirlo por correo</button>';
        f.hidden = true;
        o.firstChild.addEventListener('click', function () {
          f.hidden = !f.hidden; this.setAttribute('aria-expanded', String(!f.hidden));
          if (!f.hidden) f.querySelector('.cmx-al-in').focus();
        });
      }
    } else if (iosSinInicio()) {
      var d = document.createElement('details');
      d.className = 'cmx-al-ios';
      d.innerHTML = '<summary>¿Prefieres una notificación en tu iPhone?</summary><ol><li>Toca <b>Compartir</b> en Safari.</li><li>Elige <b>Agregar a pantalla de inicio</b>.</li><li>Abre comparalo.mx desde ese icono y toca «Recibir aviso si baja».</li></ol>';
      box.appendChild(d);
    }
  }

  /* ── Formulario (se usa en los dos sitios) ───────────────────────────── */
  function formulario(o) {
    // o: { titulo, texto, cta, origen, productos(), compacto, push, textoPush, pushListo() }
    var conPush = !!o.push && pushAqui() && pushPuede();
    var box = document.createElement('div');
    box.className = 'cmx-al' + (o.compacto ? ' cmx-al--mini' : '');
    box.innerHTML =
      '<div class="cmx-al-hd"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M3 7l9 6 9-6"/><rect x="3" y="5" width="18" height="14" rx="2"/></svg>'
      + '<b>' + esc(o.titulo) + '</b></div>'
      + '<p class="cmx-al-tx">' + esc(conPush && o.textoPush || o.texto) + '</p>'
      + '<form class="cmx-al-form" novalidate>'
      + '<label class="cmx-al-lb" for="' + o.id + '">Tu correo</label>'
      + '<div class="cmx-al-row">'
      + '<input id="' + o.id + '" class="cmx-al-in" type="email" name="email" inputmode="email" autocomplete="email" placeholder="tucorreo@ejemplo.com" required>'
      + '<button type="submit" class="cmx-al-go">' + esc(conPush ? 'Recibir por correo' : o.cta) + '</button></div>'
      + '<input type="text" class="cmx-al-hp" name="apellido2" tabindex="-1" autocomplete="off" aria-hidden="true">'
      + '<p class="cmx-al-legal">Solo te escribimos cuando baje de precio, nunca a diario. Te das de baja con un clic desde cualquier correo. '
      + '<a href="/privacidad/">Aviso de privacidad</a>.</p>'
      + '<p class="cmx-al-msg" role="status" aria-live="polite" hidden></p>'
      + '</form>';

    var form = box.querySelector('form'), inp = box.querySelector('.cmx-al-in');
    var btn = box.querySelector('.cmx-al-go'), msg = box.querySelector('.cmx-al-msg');
    var guardado = correoGuardado(); if (guardado) inp.value = guardado;

    function diga(texto, clase) {
      msg.hidden = false; msg.textContent = texto;
      msg.className = 'cmx-al-msg' + (clase ? ' is-' + clase : '');
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (box.querySelector('.cmx-al-hp').value) return;          // robot
      var email = inp.value.trim();
      if (!correoOk(email)) { diga(MENSAJE.correo, 'mal'); inp.focus(); return; }
      var productos = o.productos();
      if (!productos.length) { diga(MENSAJE.sin_productos, 'mal'); return; }

      // Clic en el botón "Activar aviso" con un correo válido: el paso de "dejó su
      // correo" del embudo, distinto de "avisame_si_baja" (el clic de la tarjeta,
      // que a veces ni abre esta ventana porque el correo ya está en el equipo).
      ga('avisame_correo', { origen: o.origen, value: productos.length });

      btn.disabled = true; var antes = btn.textContent; btn.textContent = 'Enviando…';
      diga('', ''); msg.hidden = true;
      alta(email, productos, o.origen).then(function (r) {
        btn.disabled = false; btn.textContent = antes;
        if (!r || !r.ok) return diga(errorDe(r), 'mal');
        if (r.estado === 'activo') {
          box.classList.add('is-ok');
          diga(productos.length === 1 ? textoListo(productos[0]) : 'Listo: te mandamos un correo a ' + email + ' si alguno baja de precio.', 'ok');
          var fin = box.parentNode && box.parentNode.querySelector('.cmx-al-fin'); if (fin) fin.hidden = true;
        } else {
          box.classList.add('is-ok');
          diga('Te mandamos un correo a ' + email + '. DALE CLIC AL BOTÓN PARA CONFIRMAR: hasta que lo hagas no te llega ningún aviso. Si no lo ves en unos minutos, míralo en spam o en promociones, y si estaba ahí márcalo como «no es spam» para que te lleguen los avisos de precio.', 'ok');
        }
        form.querySelector('.cmx-al-row').hidden = true;
        recuerdaCanal(productos[0]);
        /* Con el correo ya dado se sigue ofreciendo la notificación, debajo de la confirmación. */
        var pu = box.querySelector('.cmx-al-push') || (box.parentNode && box.parentNode.querySelector('.cmx-al-push'));
        if (pu) {
          pu.hidden = productos.length !== 1 || falta(productos[0]) !== 'celular';
        }
        if (pu && !pu.hidden) {
          pu.querySelector('.cmx-al-o').hidden = true;
          pu.querySelector('.cmx-al-pb b').textContent = 'Recibirlo también ' + EN;
          pu.querySelector('.cmx-al-pb small').textContent = 'Además del correo';
          form.insertAdjacentElement('afterend', pu);
        }
        if (o.hecho) o.hecho(r, productos);
      });
    });

    if (o.push && pushAqui()) pintaPush(box, o.productos, o.origen, o.pushListo);
    return box;
  }

  /* ── 1. Bloque del panel de Guardados ────────────────────────────────── */
  function guardados() {
    var m; try { m = JSON.parse(localStorage.getItem(META) || '{}') || {}; } catch (e) { m = {}; }
    var out = [];
    Object.keys(m).forEach(function (k) {
      var c = m[k] || {}, its = c.items || {};
      Object.keys(its).forEach(function (id) {
        var o = its[id] || {};
        out.push({
          categoria: k, id: id, nombre: o.n || '',
          url: c.u || '/', precio: typeof o.p === 'number' ? o.p : null,
        });
      });
    });
    return out;
  }

  function pintaEnPanel(body) {
    if (!body || body.querySelector('.cmx-al')) return;
    var items = guardados();
    if (!items.length) return;                       // sin guardados no hay qué seguir
    var nuevos = items.filter(function (p) { return !yaPedido(p.categoria, p.id); });
    /* Si ya se siguen todos, el formulario no tiene nada que pedir: pedir el
       correo otra vez para no agregar nada es ruido. */
    if (!nuevos.length) {
      var ya = document.createElement('p');
      ya.className = 'cmx-al-ya';
      ya.textContent = items.length === 1
        ? 'Aviso activado para este producto.'
        : 'Avisos activados para estos ' + items.length + ' productos.';
      body.appendChild(ya);
      return;
    }
    var box = formulario({
      id: 'cmx-al-sv',
      titulo: 'Recibe un aviso si bajan de precio',
      texto: nuevos.length === items.length
        ? (items.length === 1
            ? 'Te escribimos solo cuando el producto que guardaste baje de precio en Mercado Libre, con su histórico de 30 días.'
            : 'Te escribimos solo cuando alguno de tus ' + items.length + ' guardados baje de precio en Mercado Libre, con su histórico de 30 días.')
        : 'Ya sigues ' + (items.length - nuevos.length) + ' de tus ' + items.length + '. Agrega ' + (nuevos.length === 1 ? 'el que falta' : 'los ' + nuevos.length + ' que faltan') + ' con el mismo correo.',
      cta: 'Activar aviso',
      origen: 'panel_guardados',
      productos: function () { return items; },
    });
    body.appendChild(box);
  }

  /* ── 2. Tira en la ventana del histórico ─────────────────────────────── */
  function pintaEnHistorico(d) {
    var caja = d && d.box, ctx = (d && d.ctx) || {};
    if (!caja) return;
    var lado = caja.querySelector('.cl-hm-side') || caja.querySelector('.cl-hm-main');
    if (!lado || lado.querySelector('.cmx-al')) return;

    var cat = ctx.favKey || ctx.section || ctx.categoria || '';
    var id = String(ctx.favId != null ? ctx.favId : (d.id != null ? d.id : ''));
    if (!cat || !id) return;

    // Justo debajo del botón de compra: al final de la columna quedaba fuera de la vista.
    var compra = lado.querySelector('.cl-hm-buy');
    var pon = function (el) { if (compra) compra.insertAdjacentElement('afterend', el); else lado.appendChild(el); };
    var dila = function () {
      return lineaEstado(producto[0]);
    };
    // El listado enciende el botón de su tarjeta: el aviso es el mismo, se pida donde se pida.
    var avisaLista = function () { window.dispatchEvent(new CustomEvent('cmx:aviso-pedido', { detail: { id: id, pid: ctx.favPid } })); };
    var producto = [{
      categoria: cat, id: id, nombre: ctx.nombreFull || ctx.nombre || '',
      url: ctx.favUrl || location.pathname, precio: typeof ctx.precio === 'number' ? ctx.precio : null,
    }];
    if (yaPedido(cat, id)) { pon(dila()); return; }

    var caja2 = formulario({
      id: 'cmx-al-h',
      titulo: 'Recibe un aviso si baja',
      texto: 'Te mandamos un correo cuando este producto baje de precio, con su gráfica de 30 días. Nada más.',
      cta: 'Activar aviso',
      origen: 'historico',
      compacto: true,
      push: true,
      textoPush: 'Elige cómo quieres enterarte el día que baje de precio.',
      pushListo: function () { caja2.parentNode.replaceChild(dila(), caja2); avisaLista(); },
      hecho: avisaLista,
      productos: function () { return producto; },
    });
    pon(caja2);
    ga('alerta_ver', { origen: 'historico', page_section: cat });
  }

  /* ── 3. Desde la tarjeta: "Recibir aviso si baja" ──────────────────────────────
     Es el punto de captura que importa. El corazón de guardar llevaba 28 días
     con CERO clics —1,173 vistas, 167 clics a tienda, ni un guardado— porque
     guardar, por sí solo, no le devuelve nada a quien lo pulsa. Aquí el botón
     promete algo (te escribo cuando baje) y lo cobra en el momento: si ya
     tenemos el correo en este dispositivo, un clic basta y no se abre nada. */

  var toastT = null;
  function aviso(texto, clase, accion) {
    var t = document.querySelector('.cmx-al-toast');
    if (!t) { t = document.createElement('div'); t.className = 'cmx-al-toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.textContent = texto;
    if (accion) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = accion.t;
      b.addEventListener('click', function () { b.disabled = true; accion.f(); });
      t.appendChild(b);
    }
    t.className = 'cmx-al-toast is-on' + (clase ? ' is-' + clase : '') + (accion ? ' con-accion' : '');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.className = 'cmx-al-toast'; }, accion ? 9000 : 4200);
  }

  /* La ventana solo aparece cuando falta el correo: una vez dado, el resto de
     la sesión —y de las visitas siguientes— es un clic y ya. */
  function ventana(producto, origen, op) {
    var conPush = !!(op && op.push) && pushPuede();
    return new Promise(function (resolve) {
      var listo = false;
      var bd = document.createElement('div');
      bd.className = 'cmx-al-bd';
      bd.innerHTML = '<div class="cmx-al-win" role="dialog" aria-modal="true" aria-label="Recibe un aviso si baja de precio">'
        + '<button type="button" class="cmx-al-x" aria-label="Cerrar">&times;</button></div>';
      var win = bd.querySelector('.cmx-al-win');
      var antes = document.activeElement;

      function cierra() {
        if (!bd.parentNode) return;
        document.removeEventListener('keydown', tecla);
        bd.parentNode.removeChild(bd);
        try { if (antes && antes.focus) antes.focus(); } catch (e) {}
        resolve(listo);
      }
      function tecla(e) { if (e.key === 'Escape') cierra(); }

      win.appendChild(formulario({
        id: 'cmx-al-card',
        titulo: 'Recibe un aviso si baja de precio',
        texto: (producto.nombre ? '«' + producto.nombre + '». ' : '')
          + (conPush ? '¿Cómo quieres enterarte el día que baje? Elige uno o los dos.' : 'Déjanos tu correo y te escribimos el día que baje, con su histórico de 30 días. Nada de correos diarios.'),
        cta: conPush ? 'Recibir por correo' : 'Activar aviso',
        origen: origen,
        productos: function () { return [producto]; },
        hecho: function (r) {
          listo = !!(r && r.ok);
          if (listo) resolve(true);   // el botón se enciende ya, sin esperar a que cierre
          if (op && op.push && falta(producto) === 'celular') { conListo('Solo por correo'); return; }
          setTimeout(cierra, r && r.estado === 'activo' ? 1200 : 3200);
        },
      }));

      /* La ventana no se cierra al elegir uno: deja sumar el otro o terminar así. */
      function conListo(texto) {
        var b = win.querySelector('.cmx-al-fin');
        if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'cmx-al-oc cmx-al-fin'; b.addEventListener('click', cierra); win.appendChild(b); }
        b.textContent = texto;
      }
      if (op && op.push) pintaPush(win, function () { return [producto]; }, origen, function () {
        listo = true; resolve(true);
        if (tieneCorreo(producto)) { cierra(); return; }
        var pu = win.querySelector('.cmx-al-push');
        pu.innerHTML = '<p class="cmx-al-msg is-ok">Listo: te mandamos una notificación a ' + EQUIPO + ' si baja de precio.</p><p class="cmx-al-o"><span>¿También por correo?</span></p>';
        conListo('Solo ' + EN);
      });

      bd.addEventListener('click', function (e) { if (e.target === bd) cierra(); });
      bd.querySelector('.cmx-al-x').addEventListener('click', cierra);
      document.addEventListener('keydown', tecla);
      document.body.appendChild(bd);
      // Con la notificación arriba no se abre el teclado: taparía justo ese botón.
      var inp = bd.querySelector(conPush ? '.cmx-al-pb' : '.cmx-al-in'); if (inp) inp.focus();
      ga('alerta_ver', { origen: origen, page_section: producto.categoria || '' });
    });
  }

  /* Dice por dónde llega y, si hay otro canal disponible, ofrece sumarlo ahí mismo. */
  function listoYFalta(p) {
    var t = textoFalta(p);
    aviso(textoListo(p), '', t ? { t: t, f: function () { agrega(p); } } : null);
  }

  /* Devuelve true solo si el aviso quedó pedido de verdad. Quien llama apaga
     el botón cuando sale false: un botón que dice "Aviso activado" después de un
     error es peor que no tenerlo. */
  function pedir(producto, origen, op) {
    if (!producto || !producto.categoria || !producto.id) return Promise.resolve(false);
    if (yaPedido(producto.categoria, producto.id)) return Promise.resolve(true);
    var email = correoGuardado(), canal = mem().canal;
    var porCel = !!(op && op.push) && pushActivo(), porCorreo = !!email && (!porCel || canal === 'correo' || canal === 'ambos');
    if (porCel) {
      return Promise.all([pushAlta([producto], origen || 'tarjeta'), porCorreo ? alta(email, [producto], origen || 'tarjeta') : null]).then(function (rs) {
        var r = rs[0], c = rs[1];
        if (!(r && r.ok) && !(c && c.ok)) { aviso(MENSAJE[r && r.error === 'red' ? 'red' : 'servidor'], 'mal'); return false; }
        listoYFalta(producto);
        return true;
      });
    }
    // Quien ya dejó su correo también tiene que poder elegir la notificación: se le pregunta
    // UNA vez (`mem().canal`) y, si sigue con el correo, vuelve a ser un solo toque.
    var ofrece = !!(op && op.push) && !mem().canal && (pushPuede() || (!!PUSH_KEY && esIOS && !navigator.standalone));
    if (!email || ofrece) return ventana(producto, origen || 'tarjeta', op);
    return alta(email, [producto], origen || 'tarjeta').then(function (r) {
      if (!r || !r.ok) { aviso(errorDe(r), 'mal'); return false; }
      if (r.estado === 'activo') listoYFalta(producto); else aviso(textoConfirma(email));
      return true;
    });
  }

  /* Apagar el aviso. Sin correo en este dispositivo no hay nada que pedirle a
     la base: nunca se dio de alta desde aquí. */
  function olvida(producto, motivo) {
    pushQuita(producto);
    var m = mem();
    if (m.hechos) { delete m.hechos[producto.categoria + ':' + producto.id]; guardaMem(m); }
    var email = correoGuardado();
    if (!email) return Promise.resolve(true);
    ga('alerta_quitar', { page_section: producto.categoria || '', motivo: motivo || 'usuario' });
    return api('quitar', { email: email, producto: { categoria: producto.categoria, id: producto.id }, motivo: motivo || null })
      .then(function () { return true; });
  }
  /* ── Enganches ───────────────────────────────────────────────────────── */
  window.addEventListener('cmx:saved-body', function (e) { pintaEnPanel(e.detail && e.detail.body); });
  window.addEventListener('cmx:hist-open', function (e) { pintaEnHistorico(e.detail); });

  /* Quien llega tocando la notificación. Una vez por pestaña: recargar no es otro toque. */
  if (/[?&]utm_source=notificacion(&|$)/.test(location.search)) {
    var tq = 'cmx-push-toque:' + location.pathname, h1 = document.querySelector('.pp-hd h1'), yaT = false;
    try { yaT = !!sessionStorage.getItem(tq); sessionStorage.setItem(tq, '1'); } catch (e) {}
    if (!yaT) ga('push_toque', { product_name: h1 ? h1.textContent.trim() : '', page_section: h1 ? 'pagina_producto' : 'listado' });
  }

  window.cmxAlertas = { api: api, lineaEstado: lineaEstado, porPush: function (cat, id) { var m = mem(); return !!(m.push && m.push[cat + ':' + id]); }, alta: alta, pedir: pedir, olvida: olvida, aviso: aviso, formulario: formulario, guardados: guardados, yaPedido: yaPedido, correoGuardado: correoGuardado, correoOk: correoOk, errorDe: errorDe };
})();
