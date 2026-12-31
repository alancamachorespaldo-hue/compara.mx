/* panel-helpers.js — ayudantes para el panel de afiliado de Temu (26-dic-2026).

   NO es parte del sitio y no corre en Node: se pega tal cual (javascript_tool del navegador de
   la app) en la pestaña https://www.temu.com/afc_share_goods.html con la sesión de Alan. Lo usa
   la skill comparalo-precios-temu. Hay que volver a pegarlo si la pestaña navega o recarga.

   Qué deja en window:
   · __resp / __links      respuestas crudas de query_goods_v3 (búsqueda) y get_goods_info_by_link
   · __buscar(q)           busca en el panel (como teclear en su buscador)
   · __recoger(cat, qs)    varias búsquedas, 5 s entre una y otra, a window.__cand[cat]
   · __conv(url)           «Generar enlace» de un producto → {valid, gid, link}
   · __leerPrecios(ids)    lee precio/calificación/reseñas/ventas de cada goodsId con __conv,
                           2 s entre uno y otro, en segundo plano; al final relee hasta dos veces
                           lo que falló (window.__vuelta: 1, 2, 3). Resultado en window.__lect y
                           window.__lectFin = true al terminar.
   · __lectCompacta()      la lectura como JSON compacto, para guardarla en un archivo.
   · __temuInstalar(base)  guarda en el IndexedDB del panel (base «cmxTemu») este código y la lista
                           [[goodsId, precio], …] de scripts/temu/_lectura.json. Una sola vez.
   · __temuHoy(h, +, -)    lanza la lectura del día; h es el hash de la base del repo.
   · __temuDif()           al terminar: SOLO lo que cambió («3:1712.62 30:!3»), más el hash de la
                           lista completa. Es lo único que pasa por el chat (31-dic-2026): ayer
                           fueron 643 caracteres en vez de 26,500. Lo recibe corrida.mjs.

   Reglas de la política de Temu que esto respeta: no abre NINGÚN temu.to ni ninguna ficha de
   producto (eso es tráfico inválido y dispara su captcha); solo usa el propio panel, espaciado.
   «Generar enlace» de un producto que ya tiene enlace devuelve el MISMO temu.to.

   Las esperas van en un Worker (28-dic-2026): con el panel oculto el navegador frena los
   setTimeout de la página y la lectura pasaba de ~4 s a ~20 s por producto; los de un Worker no.

   Cuando Temu responde `success:false` hay dos casos (`code` en la lectura):
   · 9000104 «no es elegible» → es del producto: va sin `err`, y precios-temu.mjs lo cuenta como
     no reconocido (dos lecturas seguidas y sale de la página).
   · cualquier otro (9000103 «System error») → es de Temu: va con `err` y no se toca nada. */
(function cmxTemu() {
  if (window.__panelTemu) return 'ya estaban';
  window.__panelTemu = true;
  window.__resp = window.__resp || []; window.__links = window.__links || [];
  window.__cand = window.__cand || {}; window.__gal = window.__gal || {}; window.__res = window.__res || {};
  /* Si la página no deja crear el Worker, se cae al setTimeout normal: más lento, pero lee. */
  let sl = ms => new Promise(r => setTimeout(r, ms));
  try {
    const wk = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'])));
    const pend = new Map(); let k = 0;
    const lento = sl;
    wk.onmessage = e => { const r = pend.get(e.data); pend.delete(e.data); r && r(); };
    wk.onerror = () => { sl = window.__sl = lento; pend.forEach(r => r()); pend.clear(); };
    sl = ms => new Promise(r => { pend.set(++k, r); wk.postMessage([k, ms]); });
  } catch (e) {}
  window.__sl = sl;
  const guarda = (url, txt) => {
    try {
      if (/query_goods/.test(url)) window.__resp.push(JSON.parse(txt));
      else if (/get_goods_info_by_link/.test(url)) window.__links.push(JSON.parse(txt));
    } catch (e) {}
  };
  const xo = XMLHttpRequest.prototype.open, xs = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__u = u; return xo.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () { this.addEventListener('load', () => guarda(String(this.__u || ''), this.responseText)); return xs.apply(this, arguments); };
  const f0 = window.fetch;
  window.fetch = async function (i, o) {
    const r = await f0.apply(this, arguments);
    const u = String((i && i.url) || i || '');
    if (/query_goods|get_goods_info_by_link/.test(u)) r.clone().text().then(t => guarda(u, t)).catch(() => {});
    return r;
  };

  window.__buscar = async (q) => {
    const inp = document.querySelector('input[type=search]'); if (!inp) return false;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const n0 = window.__resp.length;
    set.call(inp, q); inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
    for (let i = 0; i < 40 && window.__resp.length === n0; i++) await sl(300);
    return window.__resp.length > n0;
  };

  window.__recoger = async (cat, qs) => {
    const m = window.__cand[cat] = window.__cand[cat] || {};
    for (const q of qs) {
      await sl(5000);
      const n0 = window.__resp.length; await window.__buscar(q);
      if (window.__resp.length === n0) continue;
      const j = window.__resp[window.__resp.length - 1];
      for (const x of (((j.result || {}).result || {}).kp_ds_item_list || [])) {
        const g = x.common_rec_goods; if (!g) continue;
        if (g.gallery_images) window.__gal[g.goods_id] = g.gallery_images.map(i => i.url);
        m[g.goods_id] = { goodsId: String(g.goods_id), nombre: g.title, img: g.thumb_url, url: 'https://www.temu.com' + (g.seo_link_url || g.link_url),
          precio: (g.price_info || {}).price / 100, precioLista: (g.price_info || {}).market_price / 100 || null,
          calificacion: +(g.comment || {}).goods_score || null, resenas: +(g.comment || {}).comment_num || 0, ventas: g.sold_quantity || null, q };
      }
    }
    return Object.keys(m).length;
  };

  window.__conv = async (url) => {
    let ta = document.querySelector('textarea');
    if (!ta || !ta.offsetParent) {
      const b = [...document.querySelectorAll('div,span,button')].reverse().find(e => e.textContent.trim() === 'Generar enlace' && e.offsetParent);
      b && b.click();
      for (let i = 0; i < 20 && !(ta = document.querySelector('textarea'))?.offsetParent; i++) await sl(250);
    }
    if (!ta) return { err: 'sin textarea' };
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    set.call(ta, url); ta.dispatchEvent(new Event('input', { bubbles: true }));
    const n0 = window.__links.length;
    const btn = document.querySelector('[class*=convertBtn]') || [...document.querySelectorAll('div,button')].find(e => /Obtener enlace del art/.test(e.textContent.trim()) && e.offsetParent && e.children.length < 3);
    if (!btn) return { err: 'sin boton' };
    btn.click();
    for (let i = 0; i < 40 && window.__links.length === n0; i++) await sl(250);
    if (window.__links.length === n0) return { err: 'sin respuesta' };
    const j = window.__links[window.__links.length - 1], r = j.result || {};
    const code = j.success === false ? j.error_code : null;
    await sl(600);
    const cs = [...document.querySelectorAll('[aria-label=cerrar]')].filter(e => e.offsetParent); cs.length && cs[cs.length - 1].click();
    await sl(400);
    return { valid: r.valid, gid: String(((r.goods_info || {}).goods_id) || ''), link: r.short_link, info: r.goods_info || null, code,
      err: code && code !== 9000104 ? 'temu ' + code : null };
  };

  const leerUno = async (id) => {
    await sl(2000);
    let r;
    try { r = await window.__conv('https://www.temu.com/goods.html?goods_id=' + id); } catch (e) { r = { err: String(e) }; }
    const g = r.info || {}, pi = g.price_info || {}, c = g.comment || {};
    /* Con la red lenta, la respuesta de un producto puede llegar cuando ya se pidió el siguiente:
       el id no cuadra. Es de la red, no del producto, así que va como error. */
    const ajeno = r.gid && r.gid !== String(id) ? 'respuesta de ' + r.gid : null;
    return {
      goodsId: String(id), ok: !!(r.valid && r.gid === String(id) && pi.price > 0), valid: r.valid, gid: r.gid || null,
      precio: pi.price ? pi.price / 100 : null, calificacion: c.goods_score != null ? +c.goods_score : null,
      resenas: c.comment_num != null ? +c.comment_num : null, ventas: g.sold_quantity || null,
      link: r.link || null, status: g.status != null ? g.status : null, code: r.code || null, err: r.err || ajeno,
    };
  };
  window.__leerPrecios = (ids) => {
    const L = window.__lect = []; window.__lectFin = false; window.__vuelta = 1;
    (async () => {
      for (const id of ids) L.push(await leerUno(id));
      for (window.__vuelta = 2; window.__vuelta <= 3; window.__vuelta++)
        for (let i = 0; i < L.length; i++) if (!L[i].ok) L[i] = await leerUno(L[i].goodsId);
      window.__lectFin = true;
    })();
    return ids.length + ' productos en cola (~' + Math.ceil(ids.length * 4.5 / 60) + ' min)';
  };
  /* La lectura en forma compacta, para sacarla del navegador (precios-temu.mjs acepta las dos). */
  window.__lectCompacta = () => JSON.stringify((window.__lect || []).map(x => [x.goodsId, x.ok ? 1 : 0, x.precio, x.calificacion, x.resenas, x.ventas, x.link, x.err]));

  /* ── La memoria del panel (31-dic-2026) ──
     La CSP de Temu no deja que esta página hable con un programa de la computadora, y no se le
     da la vuelta. Lo que sí puede es recordar: el código, los productos y los precios de la última
     lectura viven en su IndexedDB (su localStorage descarta lo ajeno). Las dos copias (esta y scripts/temu/_lectura.json) se
     comprueban con el mismo hash, así que un precio mal copiado o una base vieja no pasan. */
  const db = (modo, f) => new Promise((r, x) => {
    const q = indexedDB.open('cmxTemu', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onerror = () => x(q.error);
    q.onsuccess = () => { const t = q.result.transaction('k', modo), g = f(t.objectStore('k')); t.oncomplete = () => { q.result.close(); r(g.result); }; t.onerror = () => x(t.error); };
  });
  const hash = s => { let a = 5381; for (let i = 0; i < s.length; i++) a = ((a * 33) ^ s.charCodeAt(i)) >>> 0; return a; };
  const firma = L => hash(L.map(x => x[0] + '=' + x[1]).join());
  const lee = async () => (await db('readonly', s => s.get('bases'))) || [];
  const guardaBase = async b => { const v = [b, ...(await lee()).filter(x => firma(x) !== firma(b))].slice(0, 3); await db('readwrite', s => s.put(v, 'bases')); };
  window.__temuInstalar = async (base) => { const c = '(' + cmxTemu.toString() + ')()'; await db('readwrite', s => s.put(c, 'codigo')); if (base) await guardaBase(base); return firma((await lee())[0] || []); };
  window.__temuHoy = async (h, mas = [], menos = []) => {
    const B = await lee(), b = B.find(x => firma(x) === h);
    if (!b) return 'BASE DISTINTA: usa __temuInstalar con scripts/temu/_lectura.json (hay ' + B.map(firma).join(' ') + ')';
    const q = new Set(menos.map(String));
    window.__base = b.filter(x => !q.has(x[0])).concat(mas.map(id => [String(id), 0]));
    return window.__leerPrecios(window.__base.map(x => x[0]));
  };
  window.__temuDif = async () => {
    if (!window.__lectFin) return 'aún no: ' + (window.__lect || []).length + ' de ' + (window.__base || []).length + ', vuelta ' + window.__vuelta;
    const B = window.__base, N = [], d = [];
    window.__lect.forEach((x, i) => {
      const [id, antes] = B[i], ahora = x.ok ? x.precio : antes; N.push([id, ahora]);
      if (!x.ok) d.push(i + ':!' + (x.code === 9000104 || (!x.err && x.valid === false) ? 'n' : 'e'));
      else if (ahora !== antes) d.push(i + ':' + ahora);
    });
    await guardaBase(N);
    return { dif: d.join(' '), hash: firma(N), leidos: window.__lect.filter(x => x.ok).length, de: B.length,
      /* un temu.to nuevo del mismo producto: se compara contra el de la lectura anterior */
      enlaces: hash(window.__lect.filter(x => x.ok).map(x => x.goodsId + x.link).join()) };
  };
  /* Una vez por semana: calificación, reseñas y ventas (cambian casi todas y pesan más). */
  window.__temuResenas = () => window.__lect.map((x, i) => x.ok ? i + ':' + x.calificacion + ',' + x.resenas + ',' + x.ventas : '').filter(Boolean).join(' ');
  window.__temuEnlaces = () => window.__lect.map((x, i) => x.ok ? i + ':' + (x.link || '').split('/').pop() : '').filter(Boolean).join(' ');
  return 'listos';
})();
