/**
 * resolver-xiaomi.mjs — precio y existencias de Xiaomi México, gemelo de resolver-honor.mjs.
 *
 * El `in_stock` del feed de Awin viene en 1 en todas las filas, también en lo agotado, y las
 * páginas de mi.com no traen precio en su JSON-LD. El dato sale de donde lo toma la propia página:
 * go.buy.mi.com, público y sin llave, una llamada por modelo con todas sus variantes.
 * Nunca se abre el enlace de Awin: sería un clic de afiliado que no hizo nadie.
 */
import { readFileSync } from 'fs';
import { TIENDAS } from './tiendas.js';

const API = 'https://go.buy.mi.com/mx/v2/item/productdetail?from=pc&tag=';
const { variantes: VARIANTES } = JSON.parse(readFileSync(new URL('./xiaomi-enlaces.json', import.meta.url), 'utf8'));

export const varianteDe = (gid) => VARIANTES[gid] || null;
export const enlaceDe = (gid) => {
  const t = TIENDAS.xiaomi, v = VARIANTES[gid];
  return v ? `https://www.awin1.com/pclick.php?p=${v.p}&a=${t.publisherId}&m=${t.advertiserId}` : null;
};

/** Las variantes de un modelo: Map(gid → { precio, disponible, img }). Lanza si no se pudo leer. */
export async function leerModelo(slug, { timeoutMs = 15000, intentos = 3 } = {}) {
  for (let i = 1; ; i++) {
    try { return await leerUnaVez(slug, timeoutMs); } catch (e) {
      if (i >= intentos) throw e;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

async function leerUnaVez(slug, timeoutMs) {
  const r = await fetch(API + encodeURIComponent(slug), {
    headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://www.mi.com/mx/' }, signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) throw new Error(`http ${r.status}`);
  const j = await r.json();
  const items = (((j.data || j).item_detail || {}).spu_list || []).flatMap((s) => s.item_list || []);
  if (!items.length) throw new Error('la respuesta no trae variantes (¿cambió mi.com?)');
  return new Map(items.map((x) => {
    const moneda = x.currency == null || x.currency === 'MXN' || x.currency === '$';
    const precio = moneda && Number(x.price) > 0 ? Number(x.price) : null;
    const foto = ((x.resource_list || []).find((i) => i.type === 'image') || {}).src;
    return [String(x.item_id), { precio, disponible: !!x.is_sale && !x.is_out_of_stock && !x.is_not_for_sale, img: foto ? `${foto}?thumb=1&w=500&h=500&f=webp&q=85` : null }];
  }));
}

/**
 * La mejor opción de una capacidad: mismo modelo, misma RAM y mismos GB que `gid`, en cualquier
 * color con enlace nuestro. Gana la más barata con existencias; si empatan, se queda la actual.
 * Devuelve { gid, precio, disponible:true } o { disponible:false }.
 */
export function mejorColor(gid, leido) {
  const v = VARIANTES[gid];
  const op = Object.keys(VARIANTES)
    .filter((g) => VARIANTES[g].slug === v.slug && VARIANTES[g].ram === v.ram && VARIANTES[g].gb === v.gb && VARIANTES[g].grupo === v.grupo)
    .map((g) => ({ gid: g, ...leido.get(g) }))
    .filter((o) => o.disponible && o.precio)
    .sort((a, b) => a.precio - b.precio || (b.gid === gid) - (a.gid === gid));
  return op[0] || { disponible: false };
}
