/**
 * cmx-alertas.js — "Avísame si baja de precio" (alertas por correo, fase 1).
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
  function yaPedido(cat, id) { var m = mem(); return !!(m.hechos && m.hechos[cat + ':' + id]); }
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
    sin_productos: 'Primero elige algún producto con «Avísame si baja».',
    envio: 'No pudimos mandar el correo de confirmación. Inténtalo en un rato.',
    red: 'No hubo conexión. Inténtalo otra vez.',
    servidor: 'Algo falló de nuestro lado. Inténtalo más tarde.',
    token: 'Ese enlace ya no sirve.',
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

  /* ── Formulario (se usa en los dos sitios) ───────────────────────────── */
  function formulario(o) {
    // o: { titulo, texto, cta, origen, productos(), compacto }
    var box = document.createElement('div');
    box.className = 'cmx-al' + (o.compacto ? ' cmx-al--mini' : '');
    box.innerHTML =
      '<div class="cmx-al-hd"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M3 7l9 6 9-6"/><rect x="3" y="5" width="18" height="14" rx="2"/></svg>'
      + '<b>' + esc(o.titulo) + '</b></div>'
      + '<p class="cmx-al-tx">' + esc(o.texto) + '</p>'
      + '<form class="cmx-al-form" novalidate>'
      + '<label class="cmx-al-lb" for="' + o.id + '">Tu correo</label>'
      + '<div class="cmx-al-row">'
      + '<input id="' + o.id + '" class="cmx-al-in" type="email" name="email" inputmode="email" autocomplete="email" placeholder="tucorreo@ejemplo.com" required>'
      + '<button type="submit" class="cmx-al-go">' + esc(o.cta) + '</button></div>'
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

      // Clic en el botón "Avísame" con un correo válido: el paso de "dejó su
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
          diga('Listo: ya seguimos ' + (productos.length === 1 ? 'ese producto' : 'esos ' + productos.length + ' productos') + ' con este correo.', 'ok');
        } else {
          box.classList.add('is-ok');
          diga('Te mandamos un correo a ' + email + '. DALE CLIC AL BOTÓN PARA CONFIRMAR: hasta que lo hagas no te llega ningún aviso. Si no lo ves en unos minutos, míralo en spam o en promociones, y si estaba ahí márcalo como «no es spam» para que te lleguen los avisos de precio.', 'ok');
        }
        form.querySelector('.cmx-al-row').hidden = true;
        if (o.hecho) o.hecho(r, productos);
      });
    });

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
        ? 'Te avisamos si este producto baja de precio.'
        : 'Te avisamos si cualquiera de estos ' + items.length + ' baja de precio.';
      body.appendChild(ya);
      return;
    }
    var box = formulario({
      id: 'cmx-al-sv',
      titulo: 'Avísame si bajan de precio',
      texto: nuevos.length === items.length
        ? (items.length === 1
            ? 'Te escribimos solo cuando el producto que guardaste baje de precio en Mercado Libre, con su histórico de 30 días.'
            : 'Te escribimos solo cuando alguno de tus ' + items.length + ' guardados baje de precio en Mercado Libre, con su histórico de 30 días.')
        : 'Ya sigues ' + (items.length - nuevos.length) + ' de tus ' + items.length + '. Agrega ' + (nuevos.length === 1 ? 'el que falta' : 'los ' + nuevos.length + ' que faltan') + ' con el mismo correo.',
      cta: 'Avísame',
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

    if (yaPedido(cat, id)) {
      var ya = document.createElement('p');
      ya.className = 'cmx-al-ya';
      ya.textContent = 'Ya te avisamos si este producto baja de precio.';
      lado.appendChild(ya);
      return;
    }

    var producto = [{
      categoria: cat, id: id, nombre: ctx.nombreFull || ctx.nombre || '',
      url: location.pathname, precio: typeof ctx.precio === 'number' ? ctx.precio : null,
    }];
    lado.appendChild(formulario({
      id: 'cmx-al-h',
      titulo: 'Avísame si baja',
      texto: 'Te mandamos un correo cuando este producto baje de precio, con su gráfica de 30 días. Nada más.',
      cta: 'Avísame',
      origen: 'historico',
      compacto: true,
      productos: function () { return producto; },
    }));
    ga('alerta_ver', { origen: 'historico', page_section: cat });
  }

  /* ── 3. Desde la tarjeta: "Avísame si baja" ──────────────────────────────
     Es el punto de captura que importa. El corazón de guardar llevaba 28 días
     con CERO clics —1,173 vistas, 167 clics a tienda, ni un guardado— porque
     guardar, por sí solo, no le devuelve nada a quien lo pulsa. Aquí el botón
     promete algo (te escribo cuando baje) y lo cobra en el momento: si ya
     tenemos el correo en este dispositivo, un clic basta y no se abre nada. */

  var toastT = null;
  function aviso(texto, clase) {
    var t = document.querySelector('.cmx-al-toast');
    if (!t) { t = document.createElement('div'); t.className = 'cmx-al-toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.textContent = texto;
    t.className = 'cmx-al-toast is-on' + (clase ? ' is-' + clase : '');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.className = 'cmx-al-toast'; }, 4200);
  }

  /* La ventana solo aparece cuando falta el correo: una vez dado, el resto de
     la sesión —y de las visitas siguientes— es un clic y ya. */
  function ventana(producto, origen) {
    return new Promise(function (resolve) {
      var listo = false;
      var bd = document.createElement('div');
      bd.className = 'cmx-al-bd';
      bd.innerHTML = '<div class="cmx-al-win" role="dialog" aria-modal="true" aria-label="Avísame si baja de precio">'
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
        titulo: 'Avísame si baja de precio',
        texto: (producto.nombre ? '«' + producto.nombre + '». ' : '')
          + 'Déjanos tu correo y te escribimos el día que baje en Mercado Libre, con su histórico de 30 días. Nada de correos diarios.',
        cta: 'Avísame',
        origen: origen,
        productos: function () { return [producto]; },
        hecho: function (r) {
          listo = !!(r && r.ok);
          setTimeout(cierra, r && r.estado === 'activo' ? 1200 : 3200);
        },
      }));

      bd.addEventListener('click', function (e) { if (e.target === bd) cierra(); });
      bd.querySelector('.cmx-al-x').addEventListener('click', cierra);
      document.addEventListener('keydown', tecla);
      document.body.appendChild(bd);
      var inp = bd.querySelector('.cmx-al-in'); if (inp) inp.focus();
      ga('alerta_ver', { origen: origen, page_section: producto.categoria || '' });
    });
  }

  /* Devuelve true solo si el aviso quedó pedido de verdad. Quien llama apaga
     el botón cuando sale false: un botón que dice "Te avisamos" después de un
     error es peor que no tenerlo. */
  function pedir(producto, origen) {
    if (!producto || !producto.categoria || !producto.id) return Promise.resolve(false);
    if (yaPedido(producto.categoria, producto.id)) return Promise.resolve(true);
    var email = correoGuardado();
    if (!email) return ventana(producto, origen || 'tarjeta');
    return alta(email, [producto], origen || 'tarjeta').then(function (r) {
      if (!r || !r.ok) { aviso(errorDe(r), 'mal'); return false; }
      aviso(r.estado === 'activo'
        ? 'Listo: te escribimos si baja de precio.'
        : 'Te mandamos un correo a ' + email + ' para confirmarlo. Revisa tu bandeja y la carpeta de spam.');
      return true;
    });
  }

  /* Apagar el aviso. Sin correo en este dispositivo no hay nada que pedirle a
     la base: nunca se dio de alta desde aquí. */
  function olvida(producto, motivo) {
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

  window.cmxAlertas = { api: api, alta: alta, pedir: pedir, olvida: olvida, aviso: aviso, formulario: formulario, guardados: guardados, yaPedido: yaPedido, correoGuardado: correoGuardado, correoOk: correoOk, errorDe: errorDe };
})();
