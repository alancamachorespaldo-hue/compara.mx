/**
 * comparalo.mx — el motor del buscador del sitio.
 * ---------------------------------------------------------------------------
 * Una sola implementación para las dos cajas que hay: la del menú de escritorio
 * (`nav-search.js`) y el panel que abre el botón «¿Qué quieres comparar?»
 * (`site-nav.js`). Antes cada una buscaba por su cuenta y las dos buscaban lo
 * mismo: el nombre de una categoría. Escribir «samsung», «macbook» o «freidora
 * barata» no devolvía nada, aunque el sitio tenga 3,000 productos.
 *
 * Qué contesta ahora, en este orden:
 *   · CATEGORÍAS  — lo de siempre, de `js/categorias.js`.
 *   · MARCAS      — «samsung» → las teles, tablets, smartwatches y lavadoras que
 *                   tenemos de Samsung, una fila por categoría con su cuenta.
 *   · PRODUCTOS   — el producto concreto, que abre su listado ya filtrado.
 *
 * El índice (`/assets/data/buscador.json`, lo escribe `scripts/generar-buscador.js`)
 * se baja **al primer tecleo**, no al abrir la caja: son ~85 KB comprimidos y
 * quien solo quiere ver la lista de categorías no tiene por qué pagarlos.
 *
 * La tolerancia a erratas es a propósito y está acotada: una distancia de edición
 * de 1 a partir de 4 letras y de 2 a partir de 8, y solo contra palabras de
 * largura parecida. Sin tope, «pro» casaría con media base.
 */
(function () {
  'use strict';

  var URL_INDICE = '/assets/data/buscador.json';

  var idx = null;        // el índice ya preparado
  var promesa = null;    // la descarga en curso
  var fallo = false;

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9ñ+]+/g, ' ')
      .trim();
  }

  function palabras(s) {
    var n = norm(s);
    return n ? n.split(' ') : [];
  }

  /* Distancia de edición con tope: en cuanto se pasa de `max` devuelve max+1.
     Así una comparación cara se corta pronto en vez de recorrer la matriz entera. */
  function lev(a, b, max) {
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    var prev = new Array(lb + 1), cur = new Array(lb + 1), i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      var mejor = cur[0];
      for (j = 1; j <= lb; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
        if (cur[j] < mejor) mejor = cur[j];
      }
      if (mejor > max) return max + 1;
      for (j = 0; j <= lb; j++) prev[j] = cur[j];
    }
    return prev[lb];
  }

  /* Desde CINCO letras, y no cuatro: a cuatro, un cambio de letra une palabras
     que no tienen nada que ver y el buscador miente con cara de acierto —
     «nike» casaba con «bike» y buscar unos tenis devolvía tres bicicletas. Con
     cinco ya sobra para lo que de verdad se teclea mal: xiomi, cosory. */
  function margenErrata(t) {
    if (t.length >= 8) return 2;
    if (t.length >= 5) return 1;
    return 0;
  }

  /* Cuánto vale un token contra una lista de palabras ya normalizadas.
     0 = no casa, y entonces el producto no entra (los tokens van en Y). */
  function puntoToken(t, ws) {
    var mejor = 0, i, w;
    for (i = 0; i < ws.length; i++) {
      w = ws[i];
      if (w === t) return 4;
      if (w.indexOf(t) === 0) { if (mejor < 3) mejor = 3; continue; }
      if (t.length >= 3 && w.indexOf(t) > -1) { if (mejor < 1.5) mejor = 1.5; }
    }
    if (mejor) return mejor;
    var max = margenErrata(t);
    if (!max) return 0;
    var mejorD = max + 1;
    for (i = 0; i < ws.length; i++) {
      w = ws[i];
      if (Math.abs(w.length - t.length) > max) continue;
      var d = lev(t, w, max);
      if (d < mejorD) mejorD = d;
      if (mejorD === 1) break;
    }
    // Una errata vale menos cuanto más lejos queda: «nespreso» tiene que ganarle
    // a «espresso», que está a dos cambios de distancia de lo que se escribió.
    if (mejorD <= max) return mejorD === 1 ? 1.3 : 0.8;
    return 0;
  }

  /* ---------------------------------------------------------------- índice */

  function preparar(datos) {
    var cats = datos.cats || [];
    var catWs = cats.map(function (c) { return palabras(c.t + ' ' + c.k.replace(/_/g, ' ')); });
    var marcasN = (datos.marcas || []).map(norm);
    var prods = (datos.p || []).map(function (p) {
      var nom = p[3];
      var marca = p[1] >= 0 ? datos.marcas[p[1]] : '';
      return {
        c: p[0], m: p[1], id: p[2], n: nom, precio: p[4],
        marca: marca,
        ws: palabras(nom + ' ' + marca).concat(catWs[p[0]] || []),
      };
    });
    return { cats: cats, marcas: datos.marcas || [], marcasN: marcasN, prods: prods, generado: datos.generado };
  }

  function cargar() {
    if (idx) return Promise.resolve(idx);
    if (promesa) return promesa;
    promesa = fetch(URL_INDICE, { credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { idx = preparar(d); return idx; })
      .catch(function (e) { fallo = true; promesa = null; throw e; });
    return promesa;
  }

  /* -------------------------------------------------------------- búsqueda */

  function buscarProductos(q, tope) {
    if (!idx) return [];
    var tokens = palabras(q);
    if (!tokens.length) return [];
    var frase = norm(q);
    var out = [], i, j, p;

    function recorrer(exigirTodos) {
      var res = [];
      for (i = 0; i < idx.prods.length; i++) {
        p = idx.prods[i];
        var s = 0, casados = 0;
        for (j = 0; j < tokens.length; j++) {
          var v = puntoToken(tokens[j], p.ws);
          // Al aflojar a O, una errata no basta para entrar: la palabra tiene
          // que estar de verdad. Si no, de «zapatos nike» sobrevive el parecido
          // más flojo y la página se llena de lo que nadie buscó.
          if (v && (exigirTodos || v >= 1.5)) { s += v; casados++; }
          else if (exigirTodos) { s = 0; break; }
        }
        if (!casados || (exigirTodos && casados < tokens.length)) continue;
        // La frase entera dentro del nombre vale más que los tokens sueltos.
        if (frase.length > 2 && norm(p.n).indexOf(frase) > -1) s += 4;
        if (p.marca && norm(p.marca) === tokens[0]) s += 2;
        if (p.precio != null) s += 0.4;
        s += Math.max(0, 2 - p.n.length / 60);  // un nombre corto suele ser el producto, no un accesorio
        res.push({ p: p, s: s, casados: casados });
      }
      return res;
    }

    out = recorrer(true);
    // Que nunca salga vacío si algo se parece: con varias palabras, se aflojan.
    if (!out.length && tokens.length > 1) out = recorrer(false);
    out.sort(function (a, b) { return b.casados - a.casados || b.s - a.s; });
    var lista = out.slice(0, tope || 40);
    // El total es el de TODO lo que casó, no el del recorte: «Productos (60)»
    // cuando hay 112 es el tope hablando, no el catálogo.
    lista.total = out.length;
    return lista;
  }

  /* Agrupa por marca + categoría: «Samsung en Televisiones · 23 modelos».
     Solo cuando la consulta apunta de verdad a una marca (es su nombre, o el
     principio de él): si no, cualquier búsqueda acabaría proponiendo marcas. */
  function marcasDe(q) {
    if (!idx) return [];
    var nq = norm(q);
    if (nq.length < 2) return [];
    var buenas = {};
    for (var i = 0; i < idx.marcasN.length; i++) {
      var m = idx.marcasN[i];
      if (!m) continue;
      // Con dos o tres letras solo vale la marca exacta («lg», «hp»): un prefijo
      // tan corto casaría con media lista de marcas.
      var ok = nq.length >= 4
        ? (m === nq || m.indexOf(nq) === 0)
        : (m === nq || m.indexOf(nq + ' ') === 0);
      if (ok) buenas[i] = 1;
    }
    if (!Object.keys(buenas).length) return [];
    // Se cuenta sobre el índice ENTERO, no sobre los resultados que se van a
    // enseñar: si no, «Samsung en Televisiones · 13» diría 13 por el tope de la
    // lista y no porque haya 13 teles Samsung.
    var cuenta = {};
    for (i = 0; i < idx.prods.length; i++) {
      var p = idx.prods[i];
      if (!buenas[p.m]) continue;
      var k = p.m + '|' + p.c;
      if (!cuenta[k]) cuenta[k] = { m: p.m, c: p.c, n: 0 };
      cuenta[k].n++;
    }
    var filas = Object.keys(cuenta).map(function (k) { return cuenta[k]; });
    filas.sort(function (a, b) { return b.n - a.n; });
    return filas.map(function (f) {
      return {
        marca: idx.marcas[f.m],
        cat: idx.cats[f.c],
        n: f.n,
        url: idx.cats[f.c].u + (idx.cats[f.c].l ? '#q=' + encodeURIComponent(idx.marcas[f.m]) : ''),
      };
    });
  }

  /**
   * La respuesta completa para una consulta.
   * @returns {{marcas:Array, prods:Array, total:number}}
   */
  function buscar(q, opts) {
    opts = opts || {};
    if (!idx || !q) return { marcas: [], prods: [], total: 0 };
    var encontrados = buscarProductos(q, 60);
    var marcas = marcasDe(q);
    // Si la consulta es una marca, sus categorías ya lo cuentan todo: los
    // productos que se enseñan debajo son para quien busca un modelo concreto.
    var prods = encontrados.slice(0, opts.tope || 8).map(function (r) {
      var c = idx.cats[r.p.c];
      return {
        id: r.p.id,
        nombre: r.p.n,
        marca: r.p.marca,
        precio: r.p.precio,
        cat: c,
        // `#prod=` y no `#ver=`: es el mismo filtro de un producto, pero el chip
        // del listado tiene que decir «Buscaste», no «Tu aviso».
        url: c.u + (c.l ? '#prod=' + encodeURIComponent(r.p.id) : ''),
      };
    });
    return { marcas: marcas.slice(0, opts.topeMarcas || 5), prods: prods, total: encontrados.total };
  }

  /**
   * Lo MISMO pero sin recortar y agrupado por categoría: es lo que pinta
   * `/buscar/`, la página de resultados. El desplegable enseña una muestra; la
   * página tiene que enseñarlo todo, que es justo lo que se pedía al escribir
   * «samsung» y no caber en seis filas.
   */
  function agrupado(q) {
    if (!idx || !q) return { total: 0, cats: [], marcas: [] };
    var enc = buscarProductos(q, 3000);
    var por = {};
    for (var i = 0; i < enc.length; i++) {
      var p = enc[i].p;
      if (!por[p.c]) por[p.c] = [];
      por[p.c].push({ id: p.id, nombre: p.n, marca: p.marca, precio: p.precio });
    }
    var filas = Object.keys(por).map(function (k) {
      return { cat: idx.cats[k], items: por[k] };
    });
    // Primero la categoría donde hay más de lo buscado: quien escribe «samsung»
    // quiere ver antes las 37 teles que la única bocina.
    filas.sort(function (a, b) { return b.items.length - a.items.length; });
    return { total: enc.length, cats: filas, marcas: marcasDe(q) };
  }

  function precio(v) {
    if (v == null) return '';
    try { return '$' + Number(v).toLocaleString('es-MX', { maximumFractionDigits: 0 }); }
    catch (e) { return '$' + v; }
  }

  window.CMXBuscador = {
    cargar: cargar,
    buscar: buscar,
    agrupado: agrupado,
    precio: precio,
    norm: norm,
    get listo() { return !!idx; },
    get fallo() { return fallo; },
  };
})();
