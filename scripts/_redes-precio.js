/* _redes-precio.js — ¿el precio que anuncia una oferta de la cola sigue siendo el de hoy?
 *
 * Una publicación automática lleva la cifra escrita en el texto y en la imagen. Si sale
 * tarde (la PC estuvo apagada, falló una pasada) esa cifra puede ser la de ayer. La usan
 * los dos que tocan la cola antes de publicar:
 *   · generar-redes-ofertas.mjs --revisar  → la rehace con el precio nuevo o la cancela
 *   · publicar-redes.mjs --cola            → último candado: con precio viejo, no sale
 * Solo habla de las automáticas: el texto de una escrita en el Centro es de Alan. */
import { vendible } from './_ofertas.js';

/** El precio que dice la publicación. Las de antes del 26-dic-2026 no lo llevan en
 *  `_precio`, así que se lee del texto (las cifras van en «negrita» Unicode). */
export function precioAnunciado(p) {
  if (typeof p._precio === 'number') return p._precio;
  const m = /Hoy \$([\d,]+)/.exec(String(p.texto || '').normalize('NFKD'));
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

/** El precio de hoy en la base, o null si ya no se puede comprar. */
export function precioDeHoy(base, cat, id) {
  const q = (Array.isArray(base[cat]) ? base[cat] : []).find((x) => String(x.id) === String(id));
  return q && vendible(q) && q.linkML && typeof q.precioML === 'number' ? q.precioML : null;
}

/** Lista de lo que ya no coincide: [{cat, id, dice, hoy}]. Vacía = se puede publicar. */
export function preciosViejos(p, base) {
  if (!p.auto) return [];
  const filas = Array.isArray(p._items) && p._items.length
    ? p._items.map((it) => ({ cat: it.cat, id: it.id, dice: it.precio }))
    : p._prodId != null ? [{ cat: p.cat, id: p._prodId, dice: precioAnunciado(p) }] : [];
  return filas
    .map((f) => ({ ...f, hoy: precioDeHoy(base, f.cat, f.id) }))
    /* el texto redondea a pesos, así que se compara a pesos */
    .filter((f) => f.hoy == null || f.dice == null || Math.round(f.hoy) !== Math.round(f.dice));
}
