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
    sin_productos: 'Primero guarda algún producto con el corazón.',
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
          ga('alerta_alta', { origen: origen, value: productos.length, estado: r.estado || '' });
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
          diga('Te mandamos un correo a ' + email + '. Dale clic al botón para confirmar; hasta entonces no te llega nada más.', 'ok');
        }
        form.querySelector('.cmx-al-row').hidden = true;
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
    var box = formulario({
      id: 'cmx-al-sv',
      titulo: 'Avísame si bajan de precio',
      texto: nuevos.length === items.length
        ? (items.length === 1
            ? 'Te escribimos solo cuando el producto que guardaste baje de precio en Mercado Libre, con su histórico de 30 días.'
            : 'Te escribimos solo cuando alguno de tus ' + items.length + ' guardados baje de precio en Mercado Libre, con su histórico de 30 días.')
        : 'Ya sigues ' + (items.length - nuevos.length) + ' de tus ' + items.length + ' guardados. Agrega el resto con el mismo correo.',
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

  /* ── Enganches ───────────────────────────────────────────────────────── */
  window.addEventListener('cmx:saved-body', function (e) { pintaEnPanel(e.detail && e.detail.body); });
  window.addEventListener('cmx:hist-open', function (e) { pintaEnHistorico(e.detail); });

  window.cmxAlertas = { api: api, alta: alta, formulario: formulario, guardados: guardados, correoOk: correoOk, errorDe: errorDe };
})();
