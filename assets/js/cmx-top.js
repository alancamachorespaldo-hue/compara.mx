/**
 * cmx-top.js — «Los mejores celulares» y «Las mejores laptops»: filtros, ficha técnica, historial, avisos y comparador.
 * El historial (cmx-historico.js) y los avisos (cmx-alertas.js) son los mismos del sitio. El
 * comparador es propio porque el de los listados solo abre UNA categoría y aquí un iPhone se
 * compara contra un Android. Los datos (`#tc-datos`) los escribe generar-top-celulares.mjs o
 * generar-top-laptops.mjs; lo que cambia de una página a otra va en `#tc-cfg` (sin él, celulares).
 */
(function () {
  'use strict';
  var $ = function (i) { return document.getElementById(i); };
  var ga = function (n, p) { if (window.gtag) window.gtag('event', n, p || {}); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var money = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
  var f1 = function (n) { return n == null ? '—' : n.toFixed(1); };
  var C = $('tc-cfg') ? JSON.parse($('tc-cfg').textContent) : {};
  var SEC = C.sec || 'top_celulares', MAX = 3, UNO = C.uno || 'celular', VARIOS = C.varios || 'celulares', NINGUNO = C.ninguno || 'Ningún celular';
  var D = JSON.parse($('tc-datos').textContent), porId = {};
  D.forEach(function (p) { porId[p.i] = p; });

  /* ── Filtros ── */
  var lista = $('tc-l'), filas = [].slice.call(document.querySelectorAll('.tc-lc .tc-l > li')), grupos = [].slice.call(document.querySelectorAll('.tc-gr'));
  var form = $('tc-fil'), barra = document.querySelector('.tc-bar');
  var dentro = function (v, r) { r = r.split('-').map(Number); return v >= r[0] && v <= r[1]; };
  function filtra(e) {
    var F = form.elements, m = F.m.value, t = F.t ? F.t.value : '', gr = F.k ? F.k.value : '', p = F.p.value, q = F.n.value, o = $('tc-o').value, n = 0;
    var g = [].filter.call(form.querySelectorAll('[name=g]'), function (x) { return x.checked; }).map(function (x) { return x.value; });
    /* «Que tenga»: aquí se cumple TODO lo marcado, al revés que las capacidades. */
    var f = [].filter.call(form.querySelectorAll('[name=f]'), function (x) { return x.checked; }).map(function (x) { return x.value; });
    /* Precio y nota se miden en LA MISMA versión que cumple la capacidad: un 512 GB de $14,000 no
       vale para «512 GB hasta $10,000» solo porque el de 256 GB cueste $9,000. */
    var va = function (x) { return (!g.length || g.indexOf(x.dataset.g) >= 0) && dentro(+x.dataset.p, p) && dentro(+(+x.dataset.n).toFixed(1), q); };
    filas.sort(function (a, b) { return o === 'p' ? a.dataset.p - b.dataset.p : b.dataset[o] - a.dataset[o] || b.dataset.n - a.dataset.n; });
    filas.forEach(function (x) {
      var yo = va(x), s = yo;
      [].forEach.call(x.querySelectorAll('.tc-o'), function (v) { var si = g.length > 0 && va(v); v.classList.toggle('es-esta', si); s = s || si; });
      s = s && (!gr || x.dataset.k.split(' ').indexOf(gr) >= 0) && f.every(function (v) { return x.dataset.f.split(' ').indexOf(v) >= 0; }) && (!m || x.dataset.m === m) && (!t || x.dataset.t.split(' ').indexOf(t) >= 0);
      x.hidden = !s; if (s) n++; x.parentNode.appendChild(x);
    });
    grupos.forEach(function (x) { x.hidden = !x.querySelector('.tc-l > li:not([hidden])'); });
    var k = !!m + !!t + !!gr + (p !== '0-1e9') + (q !== '0-10') + (g.length > 0) + (f.length > 0), txt = n + ' ' + (n === 1 ? UNO : VARIOS);
    $('tc-cta').textContent = n ? txt : NINGUNO + ' con esos filtros';
    $('tc-fv').textContent = n ? 'Ver ' + txt : NINGUNO;
    $('tc-fb').textContent = k ? 'Filtrar (' + k + ')' : 'Filtrar';
    $('tc-fl').hidden = !k;
    if (e && e.target.name) ga('top_filtro', { filtro: { m: 'marca', t: 'tienda', p: 'precio', n: 'nota', k: C.k || 'tipo', f: 'que_tenga', g: C.g || 'capacidad' }[e.target.name], valor: e.target.value, activo: e.target.type !== 'checkbox' || e.target.checked });
    if (e && e.target.id === 'tc-o') ga('top_filtro', { filtro: 'orden', valor: o });
    if (e && !form.classList.contains('es-abierto')) alInicio();
  }
  /* Si ya bajaste, el resultado empieza arriba de lo que ves: se vuelve al principio de la lista. */
  function alInicio() {
    var y = (grupos.filter(function (x) { return !x.hidden; })[0] || lista).getBoundingClientRect().top - barra.offsetHeight - 72;
    if (y < 0) window.scrollTo(0, window.pageYOffset + y);
  }
  function panel(si) {
    form.classList.toggle('es-abierto', si); document.body.classList.toggle('tc-quieto', si);
    $('tc-fb').setAttribute('aria-expanded', si);
    if (si) $('tc-fx').focus(); else { $('tc-fb').focus({ preventScroll: true }); alInicio(); }
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('change', filtra); $('tc-o').addEventListener('change', filtra);
  $('tc-fl').addEventListener('click', function (e) { form.reset(); filtra(e); });
  $('tc-fb').addEventListener('click', function (e) { e.stopPropagation(); panel(true); });
  $('tc-fx').addEventListener('click', function () { panel(false); });
  $('tc-fv').addEventListener('click', function () { panel(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && form.classList.contains('es-abierto')) panel(false); });
  document.addEventListener('click', function (e) { if (form.classList.contains('es-abierto') && document.contains(e.target) && !form.contains(e.target)) panel(false); });
  filtra(); /* el navegador puede devolver los filtros marcados al regresar a la página */

  /* ── Historial y avisos ── */
  if (window.cmxHist) window.cmxHist.init(C.hist || ['celulares_android', 'celulares_iphone']);
  var lado = function (p) { return p.c === 'celulares_iphone' ? 'iphone' : 'android'; };
  /* Misma pareja (categoría, id) y misma página que usan los listados: con otra, el aviso se
     guardaría pero nunca encontraría su bajada. */
  var ficha = function (p) { return C.url ? { categoria: C.fav, id: p.v, nombre: p.n, url: C.url, precio: p.pm } : { categoria: 'celulares-' + lado(p), id: p.v, nombre: p.n, url: '/celulares/' + lado(p) + '/', precio: p.pm }; };
  function historial(p) {
    if (!window.cmxHist) return;
    var a = ficha(p);
    window.cmxHist.abrir(p.v, { cat: p.c, nombre: p.n, nombreFull: p.n, img: p.g, chip: p.gb, precio: p.pm, link: p.l, section: SEC, origen: 'top', favKey: a.categoria, favId: p.v, favPid: p.v, favUrl: a.url });
  }
  function conAlertas(fn) {
    var n = 0;
    (function mira() { if (window.cmxAlertas || n++ > 100) fn(window.cmxAlertas || null); else setTimeout(mira, 100); })();
  }
  function pintaAvisos() {
    var A = window.cmxAlertas; if (!A) return;
    [].forEach.call(document.querySelectorAll('[data-aviso]'), function (b) {
      var p = porId[b.dataset.aviso], ya = A.yaPedido(ficha(p).categoria, p.v);
      b.setAttribute('aria-pressed', ya); b.querySelector('span').textContent = ya ? 'Aviso activado ✓' : 'Recibir aviso si baja';
    });
  }
  function aviso(p) {
    conAlertas(function (A) {
      if (!A) return;
      var x = ficha(p), ya = A.yaPedido(x.categoria, x.id);
      ga(ya ? 'avisame_quitar' : 'avisame_si_baja', { product_name: p.n, page_section: SEC });
      if (ya) { A.olvida(x, 'usuario'); pintaAvisos(); } else A.pedir(x, 'tarjeta', { push: true }).then(pintaAvisos);
    });
  }
  window.addEventListener('cmx:aviso-pedido', pintaAvisos);
  conAlertas(pintaAvisos);

  /* ── Tiendas ── La más barata primero; la segunda lleva su precio. */
  var IR = '<span aria-hidden="true">↗</span>';
  function botones(p, sec) {
    return p.ti.map(function (t, k) {
      var h = t.t === 'honor', d = ' data-n="' + esc(p.n) + '" data-v="' + t.p + '" data-sec="' + sec + '" href="' + esc(t.l) + '" target="_blank" rel="nofollow sponsored noopener">';
      return (k ? '<small>' + (h ? 'En HONOR' : 'En Mercado Libre') + ': ' + money(t.p) + '</small>' : '')
        + (h ? '<a class="tc-ml tc-honor"' + d + 'Ver en <img src="/assets/img/tiendas/honor.svg" alt="HONOR" width="74" height="14">' + IR + '</a>' : '<a class="tc-ml"' + d + '<img class="tc-mi" src="/logomercado-ic.png" alt="" width="30" height="21">Ver en Mercado Libre' + IR + '</a>');
    }).join('');
  }

  /* ── Ficha técnica ── Un solo celular: sus fotos, su nota explicada y sus datos. La parte de la
     nota se toma de la tarjeta, que ya la trae escrita, para no tener el mismo texto dos veces. */
  var fic = $('tc-fic'), focoF = null;
  var url = function (f, t) { return /^http/.test(f) ? f : 'https://http2.mlstatic.com/D_NQ_NP_' + f + '-' + t + '.webp'; };
  var limpia = function (re) { if (re.test(location.hash)) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} };
  /* Una foto que falla se vuelve a pedir, cada vez con más espera; si tampoco llega, se quita la
     miniatura en vez de dejar el hueco. */
  function terca(img, f, tams, alFinal) {
    var n = 0;
    img.onerror = function () {
      if (++n >= tams.length || /^http/.test(f)) { img.onerror = null; if (alFinal) alFinal(); return; }
      setTimeout(function () { img.src = url(f, tams[n]) + (n > 1 ? '?r=' + n : ''); }, 500 * n);
    };
    img.src = url(f, tams[0]);
  }
  function verFicha(i, origen) {
    var p = porId[i], c = document.getElementById(i) || document.getElementById('b-' + i); if (!p || !p.f || !c) return;
    var det = c.querySelector('.tc-d'), k = c.querySelector('.tc-i').cloneNode(true); k.removeChild(k.querySelector('h3'));
    var nota = det.cloneNode(true); nota.removeChild(nota.querySelector('summary'));
    $('tc-fic-t').textContent = p.n;
    $('tc-fic-b').innerHTML = '<div class="tc-fg"><div class="tc-gal"><div class="tc-gv">' + (p.f[0] ? '<img id="tc-gi" alt="' + esc(p.n) + '" referrerpolicy="no-referrer">' : '') + '</div>'
      + (p.f.length > 1 ? '<div class="tc-gt">' + p.f.map(function (f, n) { return '<button type="button" data-foto="' + n + '" aria-pressed="' + !n + '" aria-label="Foto ' + (n + 1) + ' de ' + p.f.length + '"><img alt="" width="52" height="52" referrerpolicy="no-referrer"></button>'; }).join('') + '</div>' : '') + '</div>'
      + '<div class="tc-fd">' + k.innerHTML + c.querySelector('.tc-s').outerHTML
      + '<div class="tc-k"><strong>' + money(p.p) + '</strong><small>' + esc(p.e) + '</small>' + botones(p, SEC + '_ficha') + '</div>'
      + '<div class="tc-a">' + c.querySelector('.tc-a').innerHTML + '</div></div></div>'
      + '<h3>Por qué tiene esta nota</h3><div class="tc-fn">' + nota.innerHTML + '</div>'
      + (p.x.length ? '<h3>Más características</h3><dl class="tc-fx">' + p.x.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl><p class="tc-f">' + esc(p.xf) + '</p>' : '');
    [].forEach.call(fic.querySelectorAll('.tc-gt img'), function (g, n) { terca(g, p.f[n], ['I', 'R', 'I', 'O'], function () { g.parentNode.remove(); }); });
    if ($('tc-gi')) terca($('tc-gi'), p.f[0], ['O', 'O', 'V']);
    fic.dataset.i = i; pintaSel(); pintaAvisos();
    if (!fic.open) { focoF = document.activeElement; fic.showModal(); }
    fic.scrollTop = 0;
    try { history.replaceState(null, '', '#ficha=' + i); } catch (e) {}
    ga('top_ficha', { product_name: p.n, page_section: SEC, origen: origen || 'tarjeta' });
  }
  fic.addEventListener('close', function () { limpia(/^#ficha=/); if (focoF && focoF.focus) focoF.focus({ preventScroll: true }); });
  function cambiaFoto(b) {
    terca($('tc-gi'), porId[fic.dataset.i].f[+b.dataset.foto], ['O', 'O', 'V']);
    [].forEach.call(fic.querySelectorAll('[data-foto]'), function (x) { x.setAttribute('aria-pressed', x === b); });
    ga('top_ficha_foto', { product_name: porId[fic.dataset.i].n, page_section: SEC });
  }

  /* ── Comparador ── */
  var sel = [], dock = $('tc-dock'), dlg = $('tc-cmp'), foco = null;
  function opciones(elegido, texto) {
    var g = function (t, l) {
      return l.length ? '<optgroup label="' + t + '">' + l.map(function (p) {
        return '<option value="' + p.i + '"' + (p.i === elegido ? ' selected' : '') + (p.i !== elegido && sel.indexOf(p.i) >= 0 ? ' disabled' : '') + '>' + esc(p.n) + '</option>';
      }).join('') + '</optgroup>' : '';
    };
    var o = D.slice().sort(function (a, b) { return a.n.localeCompare(b.n); });
    return (texto ? '<option value="">' + texto + '</option>' : '')
      + g('En la lista', o.filter(function (p) { return p.t; })) + g('Otros con nota', o.filter(function (p) { return !p.t; }));
  }
  function pintaSel() {
    [].forEach.call(document.querySelectorAll('[data-cmp]'), function (b) {
      var on = sel.indexOf(b.dataset.cmp) >= 0;
      b.setAttribute('aria-pressed', on); b.querySelector('span').textContent = on ? 'Elegido ✓' : 'Compáralo';
    });
    dock.hidden = !sel.length;
    document.body.classList.toggle('tc-con-dock', !!sel.length);
    if (!sel.length) return;
    $('tc-dock-l').innerHTML = sel.map(function (i) {
      return '<li>' + esc(porId[i].n) + '<button type="button" data-quita="' + i + '" aria-label="Quitar ' + esc(porId[i].n) + '">×</button></li>';
    }).join('');
    $('tc-dock-s').innerHTML = opciones('', sel.length === 1 ? 'Compáralo con…' : 'Agregar otro…');
    $('tc-dock-s').hidden = sel.length >= MAX;
    $('tc-dock-go').disabled = sel.length < 2;
  }
  function alterna(i) {
    var k = sel.indexOf(i);
    if (k >= 0) sel.splice(k, 1);
    else if (sel.length >= MAX) { $('tc-dock-m').textContent = 'Puedes comparar hasta ' + MAX + '. Quita uno para agregar otro.'; return; }
    else { sel.push(i); ga('select_product', { product_name: porId[i].n, page_section: SEC }); }
    $('tc-dock-m').textContent = ''; pintaSel();
  }

  var OTRO = C.otro ? 'otra' : 'otro';
  var PARTES = C.partes || [['camara', 'Cámara'], ['chip', 'Procesador'], ['pantalla', 'Pantalla'], ['bateria', 'Batería y carga'], ['alm', 'Almacenamiento'], ['ram', 'RAM'], ['respaldo', 'Respaldo']];
  function junta(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1]; }
  /* Quién gana, con la cifra como se enseña: 8.84 y 8.76 se ven 8.8 y 8.8, así que es empate. */
  /* Dos grupos con reglas distintas (laptops normales y gamer): sus notas no se comparan. */
  function mezcla(L) { return L.some(function (p) { return p.k !== L[0].k; }); }
  function gana(L, get) {
    var v = L.map(function (p) { var x = get(p); return x == null ? null : +x.toFixed(1); }), hay = v.filter(function (x) { return x != null; });
    if (hay.length < 2) return [];
    var m = Math.max.apply(null, hay), w = L.filter(function (p, i) { return v[i] === m; });
    return w.length === hay.length ? [] : w;
  }
  function resumen(L) {
    var w = gana(L, function (p) { return p.n2; }), b = L.slice().sort(function (x, y) { return x.p - y.p; });
    var barato = b[1].p > b[0].p ? b[0] : null, mz = mezcla(L), t = mz ? ['Mezclas laptops normales y gamer: se califican con reglas distintas, así que no compares su nota.'] : w.length === 1 ? [] : ['Empatan en la nota más alta.'];
    w.concat(L.filter(function (p) { return w.indexOf(p) < 0; })).forEach(function (p) {
      var en = PARTES.filter(function (k) { var g = gana(L, function (x) { return x.s[k[0]]; }); return g.length === 1 && g[0] === p; }).map(function (k) { return k[1] === 'RAM' ? 'RAM' : k[1].toLowerCase(); });
      var d = [];
      if (!mz && w.length === 1 && w[0] === p) d.push('tiene la mejor nota hoy');
      if (barato === p) d.push('cuesta ' + money(b[1].p - b[0].p) + ' menos que ' + esc(b[1].n));
      if (en.length) d.push('gana en ' + (en.length > 1 && en.indexOf('batería y carga') === en.length - 1 ? en.join(', ') : junta(en)));
      if (d.length) t.push('<strong>' + esc(p.n) + '</strong> ' + junta(d) + '.');
    });
    return t.join(' ');
  }
  function fila(L, tit, get, txt, nota) {
    var w = nota && mezcla(L) ? [] : gana(L, get);
    return '<tr><th scope="row">' + tit + '</th>' + L.map(function (p) {
      var g = w.indexOf(p) >= 0;
      return '<td' + (g ? ' class="es-mejor"' : '') + '><b>' + f1(get(p)) + '</b>' + (g ? '<em>Mejor</em>' : '') + (txt ? '<span>' + esc(txt(p) || 'Sin dato') + '</span>' : '') + '</td>';
    }).join('') + '</tr>';
  }
  function abre(origen) {
    var L = sel.map(function (i) { return porId[i]; });
    if (L.length < 2) return;
    var h = '<p class="tc-res">' + resumen(L) + '</p><div class="tc-cw"><table class="tc-ct" style="--n:' + L.length + '"><thead><tr><td></td>'
      + L.map(function (p, k) {
        return '<th scope="col">' + (p.g ? '<img src="' + esc(p.g) + '" alt="" referrerpolicy="no-referrer">' : '')
          + '<b>' + esc(p.n) + '</b><small>' + esc(p.gb) + '</small><strong>' + money(p.p) + '</strong>'
          + botones(p, SEC + '_comparativa')
          + '<select data-cambia="' + k + '" aria-label="Cambiar ' + esc(p.n) + ' por ' + OTRO + '">' + opciones('', 'Cambiar por ' + OTRO) + '</select></th>';
      }).join('') + '</tr></thead><tbody>'
      + fila(L, 'Nota', function (p) { return p.n2; }, null, 1)
      + fila(L, 'Características', function (p) { return p.q; }, null, 1)
      + fila(L, 'Precio de hoy', function (p) { return p.h; }, function (p) { return p.e; }, 1)
      + PARTES.map(function (k) { return fila(L, k[1], function (p) { return p.s[k[0]]; }, function (p) { return p.d[k[0]]; }); }).join('')
      + '</tbody></table></div>'
      + (L.length < MAX ? '<p><label class="tc-mas">Agregar ' + (C.otro || C.otroM || 'otro celular') + '<select data-mas>' + opciones('', C.otro ? 'Elige una' : 'Elige uno') + '</select></label></p>' : '')
      + '<div id="tc-cmp-h"></div>';
    $('tc-cmp-b').innerHTML = h;
    if (!dlg.open) { foco = document.activeElement; dlg.showModal(); dlg.scrollTop = 0; }
    try { history.replaceState(null, '', '#comparar=' + sel.join(',')); } catch (e) {}
    ga('compare_start', { page_section: SEC, productos: L.map(function (p) { return p.n; }).join(' | '), value: L.length, origen: origen || 'barra' });
    var firma = sel.join();
    if (window.cmxHist) window.cmxHist.cargar().then(function () {
      if (firma === sel.join() && $('tc-cmp-h')) $('tc-cmp-h').innerHTML = window.cmxHist.comparativa(L.filter(function (p) { return p.l; }).map(function (p) { return { id: p.v, cat: p.c, nombre: p.n, link: p.l, precio: p.pm }; }));
    });
  }
  dlg.addEventListener('close', function () {
    limpia(/^#comparar=/);
    if (foco && foco.focus) foco.focus();
  });
  dlg.addEventListener('change', function (e) {
    var t = e.target; if (!t.value) return;
    if (t.dataset.cambia != null) sel[+t.dataset.cambia] = t.value; else if (t.dataset.mas != null) sel.push(t.value); else return;
    pintaSel(); abre('cambio');
  });
  $('tc-dock-s').addEventListener('change', function (e) { if (e.target.value) { alterna(e.target.value); if (sel.length === 2) abre('selector'); } });
  $('tc-dock-go').addEventListener('click', function () { abre('barra'); });
  $('tc-dock-x').addEventListener('click', function () { sel = []; pintaSel(); });

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target : null, el; if (!t) return;
    /* La ficha es un diálogo: el historial y el aviso se abrirían detrás de ella. */
    if (fic.open && t.closest('[data-hist],[data-aviso],[data-cmp]')) fic.close();
    if ((el = t.closest('.tc-honor'))) ga('affiliate_click_honor', { page_section: el.dataset.sec, product_name: el.dataset.n, price: +el.dataset.v, platform: 'honor' });
    else if ((el = t.closest('.tc-ml,.cl-btn-ml'))) ga('affiliate_click_ml', { page_section: el.dataset.sec || SEC + '_historial', product_name: el.dataset.n, price: +el.dataset.v, platform: 'mercado_libre' });
    else if ((el = t.closest('[data-hist]'))) historial(porId[el.dataset.hist]);
    else if ((el = t.closest('[data-aviso]'))) aviso(porId[el.dataset.aviso]);
    else if ((el = t.closest('[data-cmp]'))) alterna(el.dataset.cmp);
    else if ((el = t.closest('[data-quita]'))) alterna(el.dataset.quita);
    else if ((el = t.closest('[data-foto]'))) cambiaFoto(el);
    else if ((el = t.closest('a[href^="#ficha="]'))) { e.preventDefault(); verFicha(el.getAttribute('href').slice(7)); }
    else if ((el = t.closest('.tc-d summary'))) { e.preventDefault(); verFicha(el.closest('.tc-c').id.replace(/^b-/, ''), 'boton'); }
    else if (t.closest('[data-cierra]') || t === dlg || t === fic) (fic.open ? fic : dlg).close();
  });

  /* Un enlace compartido abre la misma ficha o la misma comparación. */
  function delHash() {
    var f = location.hash.match(/^#ficha=([\w-]+)$/); if (f) return verFicha(f[1], 'enlace');
    var m = location.hash.match(/^#comparar=(.+)/); if (!m) return;
    sel = m[1].split(',').filter(function (i, k, a) { return porId[i] && a.indexOf(i) === k; }).slice(0, MAX);
    pintaSel(); abre('enlace');
  }
  window.addEventListener('hashchange', delHash);
  delHash();
})();
