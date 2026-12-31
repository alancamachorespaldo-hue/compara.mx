/* Ayudantes para el Chrome de Alan (skill comparalo-obtener-productos-up-ml). Solo LEEN páginas.
   1) En listado.mercadolibre.com.mx: `lista` (se pega sola, una vez por página de resultados).
   2) En www.mercadolibre.com.mx: el resto. Lo leído queda en localStorage de esa pestaña.
   Las salidas son arreglos de textos cortos: un texto suelto se corta a 1,000 caracteres. */

/* ── 1) LISTADO: pegar desde aquí ── */
await (async (minVentas) => {
  for (let i = 0; i < 25 && !document.querySelector('li.ui-search-layout__item'); i++) await new Promise(r => setTimeout(r, 1000));
  const lis = [...document.querySelectorAll('li.ui-search-layout__item')];
  if (!lis.length) return { alto: 'sin resultados o Mercado Libre pide verificación: mirar la pantalla', titulo: document.title };
  const g = JSON.parse(localStorage.up_lista || '{}'); let up = 0, nuevos = 0;
  for (const li of lis) {
    const h = [...li.querySelectorAll('a')].map(a => a.href).join(' ');
    const m = /\/up\/(MLMU\d+)/.exec(h);
    if (!m) continue;
    up++;
    const v = /\+?\s*([\d.,]+)\s*(mil)?\s*vendidos/i.exec(li.innerText);
    const n = v ? Number(v[1].replace(/[.,]/g, '')) * (v[2] ? 1000 : 1) : 0;
    const id = m[1];
    if (n >= minVentas && !(id in g)) { g[id] = n; nuevos++; }
  }
  localStorage.up_lista = JSON.stringify(g);
  return { enPagina: lis.length, up, nuevos, total: Object.keys(g).length, ruta: [...document.querySelectorAll('.andes-breadcrumb__item')].map(x => x.innerText).join(' > ') };
})(50);
/* ── fin LISTADO ──
   Al terminar: Object.keys(JSON.parse(localStorage.up_lista)).join(',').match(/.{1,900}/g)
   Antes de una categoría nueva: localStorage.removeItem('up_lista') */

/* ── 2) FICHAS: pegar desde aquí (una vez por pestaña) ── */
window.upLeer = (ids, pausa = 5000) => {
  const dormir = ms => new Promise(r => setTimeout(r, ms));
  const g = JSON.parse(localStorage.up_fichas || '{}');
  const faltan = ids.filter(id => !g[id]);
  window.upEstado = { faltan: faltan.length, leidos: 0, alto: null };
  (async () => {
    for (const id of faltan) {
      try {
        const r = await fetch('/producto/up/' + id);
        const t = await r.text(); const d = new DOMParser().parseFromString(t, 'text/html');
        const q = s => d.querySelector(s)?.textContent.trim() || ''; const x = re => (re.exec(t) || [])[1] || '';
        if (!q('h1')) {
          if (r.status === 404) { g[id] = { x: 'no existe' }; }
          else { upEstado.alto = 'Mercado Libre pide verificación o cambió la página (' + r.status + ')'; break; }
        } else {
          const sub = /([\d.,]+)\s*(mil)?\s*vendid/i.exec(q('.ui-pdp-subtitle'));
          g[id] = {
            item: x(/"item_id":"(MLM\d+)"/), dom: x(/"domain_id":"([^"]+)"/), cond: x(/"item_condition":"([^"]+)"/),
            ventas: sub ? Number(sub[1].replace(/[.,]/g, '')) * (sub[2] ? 1000 : 1) : 0,
            stock: Number(x(/"available_quantity":(\d+)/)) || 0,
            precio: Number(d.querySelector('meta[itemprop=price]')?.content) || 0,
            est: q('.ui-pdp-review__rating'), res: q('.ui-pdp-review__amount').replace(/\D/g, ''),
            rep: x(/"reputation_level":"([^"]+)"/), vend: x(/"seller_name":"([^"]+)"/), n: q('h1'),
            fotos: [...new Set([...d.querySelectorAll('.ui-pdp-gallery img')].map(i => (/\d+-ML[A-Z]\d+_\d+/.exec(i.dataset.zoom || i.src) || [''])[0]).filter(Boolean))].slice(0, 6),
            a: Object.fromEntries([...d.querySelectorAll('.andes-table__row')].map(f => [f.children[0]?.textContent.trim(), f.children[1]?.textContent.trim()]).filter(p => p[0] && p[1])),
          };
        }
        localStorage.up_fichas = JSON.stringify(g); upEstado.leidos++; upEstado.faltan--;
      } catch (e) { upEstado.alto = String(e); break; }
      await dormir(pausa + Math.random() * 1500);
    }
    upEstado.fin = true;
  })();
  return 'leyendo ' + faltan.length;
};
/* Suma de control: el script de Node calcula la misma y avisa si se copió mal un dato. */
window.upSuma = ls => { let h = 5381; for (const c of ls.join('\n')) h = (h * 33 + c.codePointAt(0)) % 4294967291; return h; };
window.upLimpio = s => String(s ?? '').replace(/[|\s]+/g, ' ').trim();
/* Una línea por producto, sin características: es lo que hace falta para armar los bloques. */
/* `clase`: nombres de atributo que da `preparar`; dicen si es de la categoría (proteína o creatina). */
window.upResumen = (ids, clase = []) => {
  const g = JSON.parse(localStorage.up_fichas || '{}');
  const l = ids.filter(i => g[i]).map(i => { const f = g[i]; return f.x ? i + '|x|' + f.x
    : [i, f.item, f.dom, f.cond, f.ventas, f.stock, f.precio, f.est, f.res, f.rep, f.vend, clase.map(n => f.a[n] || '').join(' '), f.n].map(upLimpio).join('|'); });
  return { lineas: l, suma: upSuma(l) };
};
/* Características y fotos, SOLO de los que ya tienen enlace. `nombres` la da `productos-up.mjs enlaces`. */
window.upEspecs = (ids, nombres) => {
  const g = JSON.parse(localStorage.up_fichas || '{}');
  const l = ids.filter(i => g[i]?.a).map(i => i + '|' + g[i].fotos.join(',') + '|' +
    nombres.map((n, k) => (g[i].a[n] ? k + ':' + upLimpio(g[i].a[n]) : '')).filter(Boolean).join('|'));
  return { lineas: l, suma: upSuma(l), sinLeer: ids.filter(i => !g[i]?.a) };
};
'listo';
/* ── fin FICHAS ── */
