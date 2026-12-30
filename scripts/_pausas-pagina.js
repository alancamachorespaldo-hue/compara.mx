/**
 * _pausas-pagina.js — cómo queda un producto DESPUÉS de que su página aplica las pausas.
 *
 * `sync-pausas.js` no saca del array lo pausado o sin enlace: deja la ficha y escribe un
 * `<script id="pausas">` que la página aplica al abrir. Quien lea solo el array se lleva
 * productos que su propia página no enseña: el 24-dic-2026 el buscador ofrecía 254.
 *
 * Es la misma regla del bloque PAUSAS de las páginas: se cae el producto que se queda sin
 * ninguna tienda, y una oferta vigente de HONOR cuenta como tienda. La usan
 * `generar-buscador.js` y `generar-avisos-catalogo.js`.
 */
const HONOR_CAIDA = ['pausada', 'agotado', 'omitida', 'no_existe'];

/** La oferta de la tienda de la marca (HONOR o Xiaomi) que la página enseña, o undefined. */
export const ofertaHonor = (p) => (Array.isArray(p.ofertas) ? p.ofertas : []).find((o) => o && (o.tienda === 'honor' || o.tienda === 'xiaomi' || o.tienda === 'lentesworld')
  && o.link && typeof o.precio === 'number' && !HONOR_CAIDA.includes(o.estado));

/** El bloque de pausas de una página, como objeto { id: { ml, amz } }. */
export function pausasDe(html, file) {
  const m = /<script[^>]*id="pausas"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) return {};
  try { return JSON.parse(m[1] || '{}'); } catch (e) { throw new Error(file + ': el bloque de pausas no se puede leer'); }
}

/** El producto como queda tras las pausas, o null si su página no lo enseña. */
export function trasPausa(p, z) {
  if (!z) return p;
  const q = { ...p };
  if (z.ml) { q.linkML = null; q.precioML = null; q.precio = null; }
  if (z.amz) q.linkAmz = null;
  return q.linkML || q.linkAmz || ofertaHonor(q) ? q : null;
}

/** El precio que se anuncia: el de Mercado Libre y, si solo lo vende HONOR, el de HONOR. */
export function precioVisible(p) {
  if (typeof p.precioML === 'number') return p.precioML;
  const h = !p.linkML && ofertaHonor(p);
  if (h) return h.precio;
  return typeof p.precio === 'number' ? p.precio : null;
}
