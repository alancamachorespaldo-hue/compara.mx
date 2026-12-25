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
                           2 s entre uno y otro, en segundo plano; resultado en window.__lect y
                           window.__lectFin = true al terminar.
   · __lectCompacta()      la lectura como JSON compacto, para guardarla en un archivo.

   Reglas de la política de Temu que esto respeta: no abre NINGÚN temu.to ni ninguna ficha de
   producto (eso es tráfico inválido y dispara su captcha); solo usa el propio panel, espaciado.
   «Generar enlace» de un producto que ya tiene enlace devuelve el MISMO temu.to. */
(function () {
  if (window.__panelTemu) return 'ya estaban';
  window.__panelTemu = true;
  window.__resp = window.__resp || []; window.__links = window.__links || [];
  window.__cand = window.__cand || {}; window.__gal = window.__gal || {}; window.__res = window.__res || {};
  const sl = ms => new Promise(r => setTimeout(r, ms));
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
    const r = (window.__links[window.__links.length - 1].result || {});
    await sl(600);
    const cs = [...document.querySelectorAll('[aria-label=cerrar]')].filter(e => e.offsetParent); cs.length && cs[cs.length - 1].click();
    await sl(400);
    return { valid: r.valid, gid: String(((r.goods_info || {}).goods_id) || ''), link: r.short_link, info: r.goods_info || null };
  };

  window.__leerPrecios = (ids) => {
    window.__lect = []; window.__lectFin = false;
    (async () => {
      for (const id of ids) {
        await sl(2000);
        let r;
        try { r = await window.__conv('https://www.temu.com/goods.html?goods_id=' + id); } catch (e) { r = { err: String(e) }; }
        const g = r.info || {}, pi = g.price_info || {}, c = g.comment || {};
        window.__lect.push({
          goodsId: String(id), ok: !!(r.valid && r.gid === String(id) && pi.price > 0), valid: r.valid, gid: r.gid || null,
          precio: pi.price ? pi.price / 100 : null, calificacion: c.goods_score != null ? +c.goods_score : null,
          resenas: c.comment_num != null ? +c.comment_num : null, ventas: g.sold_quantity || null,
          link: r.link || null, status: g.status != null ? g.status : null, err: r.err || null,
        });
      }
      window.__lectFin = true;
    })();
    return ids.length + ' productos en cola (~' + Math.ceil(ids.length * 3.5 / 60) + ' min)';
  };
  /* La lectura en forma compacta, para sacarla del navegador (precios-temu.mjs acepta las dos). */
  window.__lectCompacta = () => JSON.stringify((window.__lect || []).map(x => [x.goodsId, x.ok ? 1 : 0, x.precio, x.calificacion, x.resenas, x.ventas, x.link, x.err]));
  return 'listos';
})();
