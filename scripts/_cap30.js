// _cap30.js — honestidad de las bajadas: acota el "antes" al máximo REAL de los últimos 30 días.
//
// El ancla de una bajada de ML (_precioMLAntes, o el `precio` de lista en suplementos) es el precio
// más alto de la RACHA, que puede ser más viejo —y más alto— que cualquier precio dentro de la
// ventana de 30 días que enseña la gráfica. Anunciar "−75% · Bajó $669 · Antes $887" cuando en 30
// días el máximo fue $323 promete una rebaja que no ocurrió en ese periodo. La fuente honesta del
// máximo de 30 días es el histórico ya publicado (assets/data/historico/<cat>.json, que escribe
// generar-historico.js ANTES que los generadores de ofertas y bajadas en el pipeline).
//
// Lo usan generar-bajadas.js (tarjetas), los generar-*-descuentos.js (ofertas del inicio) y
// generar-ofertas.js (/ofertas/), para que las tres superficies cuenten lo mismo.
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const cache = {};

/** Máximo de los últimos 30 días del producto, del histórico publicado, o null si no hay serie. */
export function max30(cat, id) {
  if (!(cat in cache)) {
    try { cache[cat] = JSON.parse(readFileSync(join(ROOT, 'assets/data/historico', `${cat}.json`), 'utf8')); }
    catch { cache[cat] = null; }
  }
  const j = cache[cat];
  const d = j && j.productos && j.productos[String(id)];
  return d && typeof d.max === 'number' ? d.max : null;
}

/**
 * Acota una oferta/bajada de ML con la forma común {plataforma, precioOferta, precioAntes, ahorro, pct}.
 * Devuelve la entrada con precioAntes/ahorro/pct recalculados al máximo de 30 días, o `null` si una
 * vez acotada el producto nunca estuvo por encima del precio de hoy (no hubo bajada en la ventana).
 * Una entrada de Amazon, sin precioAntes, o sin dato de 30 días, se devuelve sin tocar.
 */
export function acotarDescuento(cat, e) {
  if (!e || e.plataforma !== 'ml' || typeof e.precioAntes !== 'number' || typeof e.precioOferta !== 'number') return e;
  const m = max30(cat, e.id);
  if (m == null || m >= e.precioAntes) return e;   // sin dato, o el ancla ya cabe en la ventana
  if (m <= e.precioOferta + 1) return null;         // en 30 días nunca estuvo por encima del precio de hoy
  const ahorro = Math.round(m - e.precioOferta), pct = Math.round((m - e.precioOferta) / m * 100);
  if (pct < 1) return null;
  return { ...e, precioAntes: m, ahorro, pct };
}
