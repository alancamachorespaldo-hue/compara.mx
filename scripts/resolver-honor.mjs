/**
 * resolver-honor.mjs — abre un enlace de afiliado de HONOR (Awin `aw_deep_link`) y lee de la página
 * de honor.com el PRECIO y la DISPONIBILIDAD de la variante que apunta ese enlace.
 *
 * Es el gemelo de resolver-afiliado.js (Mercado Libre), pero para HONOR, y es mucho más limpio:
 * honor.com responde 200 a un fetch normal (no hace falta navegador) y trae **JSON-LD** con una
 * oferta por SKU (`price`, `priceCurrency`, `availability`). El `aw_deep_link` redirige a una URL
 * con `skucode=…`, que es la variante EXACTA que linkeamos (color/capacidad), así que se empareja la
 * oferta por ese SKU y no se adivina: el mismo modelo tiene un SKU agotado y otro con stock.
 *
 * No lleva ninguna credencial: el `aw_deep_link` es un enlace de seguimiento público.
 *
 * `sinOferta: true` (31-dic-2026): la ficha abrió bien y trae su producto, pero honor.com ya no publica
 * ninguna oferta para NUESTRO SKU. No es una falla de red: es que dejó de ofrecerlo. Solo se afirma si
 * la página sigue siendo la de ese skucode y trae su bloque Product; sin ese bloque es un error normal.
 *
 * @returns {Promise<{ok:boolean, sinOferta?:boolean, motivo?:string, urlFinal:string, sku:string|null,
 *   precio:number|null, moneda:string|null, disponible:boolean|null}>}
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function skuDeUrl(u) {
  try { return new URL(u).searchParams.get('skucode') || null; } catch { return null; }
}

/** ¿La página trae su bloque JSON-LD de producto, aunque sea sin ofertas? */
function traeProducto(html) {
  const rx = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = rx.exec(html))) {
    let j; try { j = JSON.parse(m[1]); } catch { continue; }
    if ((Array.isArray(j) ? j : [j]).some((o) => o && o['@type'] === 'Product')) return true;
  }
  return false;
}

/** Todas las ofertas {sku, precio, moneda, disponible} de los bloques JSON-LD de la página. */
function ofertasLd(html) {
  const out = [];
  const rx = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = rx.exec(html))) {
    let j; try { j = JSON.parse(m[1]); } catch { continue; }
    for (const o of (Array.isArray(j) ? j : [j])) {
      if (!o || (o['@type'] !== 'Product' && !o.offers)) continue;
      const offs = Array.isArray(o.offers) ? o.offers : (o.offers ? [o.offers] : []);
      for (const of of offs) {
        const precio = of.price != null ? Number(String(of.price).replace(/[^0-9.]/g, '')) : null;
        out.push({
          sku: of.sku || of.mpn || null,
          precio: Number.isFinite(precio) && precio > 0 ? precio : null,
          moneda: of.priceCurrency || null,
          disponible: of.availability ? /InStock/i.test(of.availability) : null,
        });
      }
    }
  }
  return out;
}

export async function resolverHonor(url, { timeoutMs = 20000 } = {}) {
  const base = { ok: false, urlFinal: url, sku: null, precio: null, moneda: null, disponible: null };
  let res, html;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'es-MX,es;q=0.9' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    html = await res.text();
  } catch (e) {
    return { ...base, motivo: `red: ${e.message}` };
  }
  base.urlFinal = res.url;
  if (!res.ok) return { ...base, motivo: `http ${res.status}` };
  if (!/honor\.com/i.test(res.url)) return { ...base, motivo: `no llegó a honor.com (${res.url.slice(0, 80)})` };

  const ofertas = ofertasLd(html);
  const sku = skuDeUrl(res.url);
  if (!ofertas.length) {
    if (sku && traeProducto(html)) return { ...base, sku, sinOferta: true, motivo: 'honor.com ya no publica oferta de este producto' };
    return { ...base, motivo: 'sin JSON-LD de oferta (¿página distinta o cambió?)' };
  }

  base.sku = sku;
  // La oferta de NUESTRO SKU (la variante que linkeamos). Si el enlace no trae skucode y solo hay una
  // oferta, se usa esa; si hay varias y no sabemos cuál, no se adivina.
  let of = sku ? ofertas.find((x) => x.sku === sku) : null;
  if (!of && !sku && ofertas.length === 1) of = ofertas[0];
  if (!of) return { ...base, sinOferta: !!sku, motivo: sku ? `el SKU ${sku} no está en la página` : 'varias ofertas y el enlace no dice el SKU' };
  if (of.precio == null) return { ...base, motivo: 'la oferta no trae precio' };

  return { ok: true, urlFinal: res.url, sku: of.sku, precio: of.precio, moneda: of.moneda, disponible: of.disponible };
}
