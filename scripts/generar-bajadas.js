#!/usr/bin/env node
/**
 * generar-bajadas.js — escribe assets/data/bajadas.json con TODOS los productos que hoy tienen
 * bajada de precio, por categoría de merged-admin.json. Lo lee assets/js/price-drops.js para
 * pintar la bajada en la tarjeta y para el filtro "Bajó de precio" de cada categoría.
 *
 * Misma definición que las ofertas del inicio (_ofertas.js): ML bajó desde la última
 * actualización (_precioMLAntes > precioML) o Amazon bajó en los últimos DIAS_OFERTA_AMZ días.
 * Corre en update-prices.yml después de generar-admin.js.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { mejorBajada, publicado, vendible } from './_ofertas.js';
// El mapa de descuentos.json sale del registro único: una categoría nueva entra sola.
import { mapaDescuentos, CATEGORIAS } from './categorias.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const merged = JSON.parse(readFileSync(join(root, 'scripts/merged-admin.json'), 'utf8'));

// ── Honestidad de la bajada: acotar "antes" al máximo REAL de los últimos 30 días ──────────
// El ancla de ML (_precioMLAntes) es el precio más alto de la RACHA de bajada, que puede ser
// más viejo (y más alto) que cualquier precio dentro de la ventana de 30 días que enseña la
// gráfica. Anunciar "Bajó $669 · −75% · Antes $887" cuando en 30 días el máximo fue $323 es
// prometer una rebaja que no ocurrió en ese periodo. La fuente honesta del máximo de 30 días es
// el histórico ya publicado (assets/data/historico/<cat>.json, que escribe generar-historico.js
// ANTES que este script). Se acota "antes" a ese máximo y se recalculan ahorro y %; si una vez
// acotado el producto no estuvo por encima del precio de hoy, no hubo bajada en 30 días y se omite.
const HIST_DIR = join(root, 'assets/data/historico');
const histCache = {};
function max30(cat, id) {
  if (!(cat in histCache)) {
    try { histCache[cat] = JSON.parse(readFileSync(join(HIST_DIR, `${cat}.json`), 'utf8')); } catch { histCache[cat] = null; }
  }
  const j = histCache[cat];
  const d = j && j.productos && j.productos[String(id)];
  return d && typeof d.max === 'number' ? d.max : null;
}
function acotar30(cat, e) {
  if (e.plataforma !== 'ml') return e;            // el histórico es de ML; Amazon no se publica
  const m = max30(cat, e.id);
  if (m == null || m >= e.antes) return e;         // sin dato de 30 días, o el ancla ya cabe en la ventana
  if (m <= e.ahora + 1) return null;               // en 30 días nunca estuvo por encima del precio de hoy
  const ahorro = Math.round(m - e.ahora), pct = Math.round((m - e.ahora) / m * 100);
  if (pct < 1) return null;
  return { ...e, antes: m, ahorro, pct };
}

const categorias = {};
let total = 0;
for (const [cat, lista] of Object.entries(merged)) {
  if (!Array.isArray(lista)) continue;
  const bajadas = lista
    .filter((p) => vendible(p) && publicado(p))
    .map((p) => ({ p, b: mejorBajada(p) }))
    .filter((x) => x.b)
    .map(({ p, b }) => ({
      id: String(p.id), nombre: p.nombre, plataforma: b.plataforma, antes: b.antes, ahora: b.precio, ahorro: b.ahorro, pct: b.pct,
      fecha: b.plataforma === 'ml' ? (p._precioMLFecha || null) : (p._precioAmzFecha || null),
    }))
    .map((e) => acotar30(cat, e))
    .filter(Boolean)
    .sort((a, b) => b.pct - a.pct);
  if (bajadas.length) { categorias[cat] = bajadas; total += bajadas.length; }
}

// Lo que ya se anuncia como oferta en el inicio (descuentos.json de cada categoría) también es bajada,
// aunque esas listas tienen tope de 5-8 y usan reglas propias por categoría.
const DESCUENTOS = mapaDescuentos();
for (const [file, cats] of Object.entries(DESCUENTOS)) {
  let data;
  try { data = JSON.parse(readFileSync(join(root, file), 'utf8')); } catch { continue; }
  for (const x of data.descuentos || []) {
    if (!(typeof x.precioAntes === 'number' && typeof x.precioOferta === 'number' && x.precioAntes > x.precioOferta)) continue;
    const e = { id: String(x.id), nombre: x.nombre, plataforma: x.plataforma === 'amazon' ? 'amazon' : 'ml', antes: x.precioAntes, ahora: x.precioOferta,
      ahorro: Math.round(x.precioAntes - x.precioOferta), pct: Math.round((x.precioAntes - x.precioOferta) / x.precioAntes * 100) };
    for (const cat of cats) {
      if (cat === 'celulares_android' && !e.id.startsWith('android-')) continue;
      if (cat === 'celulares_iphone' && !e.id.startsWith('apple-')) continue;
      const ec = acotar30(cat, e);
      if (!ec) continue;
      const l = (categorias[cat] = categorias[cat] || []);
      const i = l.findIndex((y) => y.id === ec.id);
      if (i < 0) { l.push(ec); total++; } else if (ec.pct > l[i].pct) l[i] = ec;
    }
  }
}
for (const l of Object.values(categorias)) l.sort((a, b) => b.pct - a.pct);

// Mapa ruta de la página → clave de datos, sacado del registro único. Lo lee price-drops.js para
// saber qué bajadas le tocan a cada página SIN llevar su propia lista (que se desincronizaba: por
// eso estufas, lentes, salas y televisiones mostraban "0 que bajaron" aunque sí había bajadas).
// Una categoría nueva en categorias.js entra sola. Las páginas dedicadas (espejo) tienen URL propia
// y apuntan a la clave de datos del hub (bici-electricas → bicis); si dos páginas comparten la
// misma URL (el hub /bicis/ pinta electricas, montaña y gravel), gana la primera.
const rutas = {};
for (const [k, v] of Object.entries(CATEGORIAS)) {
  if (!v.file) continue;
  const url = '/' + String(v.file).replace(/index\.html$/, '').replace(/^\/+/, '');
  if (!(url in rutas)) rutas[url] = v.datos || k;
}

mkdirSync(join(root, 'assets/data'), { recursive: true });
writeFileSync(join(root, 'assets/data/bajadas.json'), JSON.stringify({ generadoEn: new Date().toISOString(), rutas, categorias }, null, 1) + '\n');
console.log(`bajadas.json: ${total} bajadas en ${Object.keys(categorias).length} categorías`);
for (const [c, l] of Object.entries(categorias)) console.log('  ' + c.padEnd(24) + l.length);
