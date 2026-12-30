#!/usr/bin/env node
/**
 * historico-tiendas.mjs — guarda el precio de cada día de las tiendas de marca (HONOR, Xiaomi y LentesWorld).
 *
 * Lee lo que precios-honor.mjs, precios-xiaomi.mjs y precios-lentesworld.mjs acaban de escribir en `ofertas[]` de la base y
 * lo suma a scripts/historico-tiendas.json, con el MISMO formato comprimido que
 * historico-precios.json (tramos con registro `r` y cambios de precio `p`) y la clave
 * "<tienda>|<categoria>|<id>". Va en su propio archivo a propósito: el de Mercado Libre lo leen los
 * correos, los mínimos y las ofertas, y ninguno debe confundir el precio de una tienda con el de otra.
 * generar-historico.js lo publica como `otras` del producto (o como su serie, si no se vende en ML).
 *
 * Solo entra lo LEÍDO: oferta disponible, sin fallos pendientes, con la fecha de esa lectura. Un día
 * agotado o sin leer es un hueco y no se rellena.
 *
 *   node scripts/historico-tiendas.mjs [--aplicar]
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';

const DIR = import.meta.dirname;
const OUT = resolve(DIR, 'historico-tiendas.json');
const TIENDAS = ['honor', 'xiaomi', 'lentesworld'];
const DIAS_MAX = 400;
const APLICAR = process.argv.includes('--aplicar');

const base = JSON.parse(readFileSync(resolve(DIR, 'merged-admin.json'), 'utf8'));
const hist = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { generado: null, series: {} };
const mas = (f, n) => new Date(Date.parse(f + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/** Suma una lectura. Devuelve si cambió algo; releer el mismo día solo corrige el precio. */
export function anotar(s, fecha, precio) {
  if (s.ultimo && fecha < s.ultimo) return false;
  const ult = s.p[s.p.length - 1];
  if (fecha === s.ultimo) {
    if (ult[1] === precio) return false;
    if (ult[0] === fecha) s.p.pop();
    if (!s.p.length || s.p[s.p.length - 1][1] !== precio) s.p.push([fecha, precio]);
    return true;
  }
  if (s.ultimo && mas(s.ultimo, 1) === fecha) s.r[s.r.length - 1][1] = fecha; else s.r.push([fecha, fecha]);
  if (!ult || ult[1] !== precio) s.p.push([fecha, precio]);
  s.ultimo = fecha; s.n++;
  return true;
}

let anotados = 0, nuevas = 0;
for (const [cat, lista] of Object.entries(base)) {
  if (!Array.isArray(lista)) continue;
  for (const p of lista) for (const o of (p && p.ofertas) || []) {
    if (!o || !TIENDAS.includes(o.tienda) || o.estado !== 'disponible' || o._fallos) continue;
    if (!(o.precio > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(o.fecha || '')) continue;
    const k = `${o.tienda}|${cat}|${p.id}`;
    if (!hist.series[k]) { hist.series[k] = { desde: o.fecha, ultimo: null, n: 0, r: [], p: [] }; nuevas++; }
    if (anotar(hist.series[k], o.fecha, o.precio)) anotados++;
  }
}

// Poda: lo de hace más de DIAS_MAX días sale, conservando el precio vigente al inicio.
const tope = Object.values(hist.series).map((s) => s.ultimo).sort().pop();
if (tope) {
  const corte = mas(tope, -DIAS_MAX);
  for (const [k, s] of Object.entries(hist.series)) {
    if (s.desde >= corte) continue;
    s.r = s.r.filter((t) => t[1] >= corte).map((t) => [t[0] < corte ? corte : t[0], t[1]]);
    if (!s.r.length) { delete hist.series[k]; continue; }
    const antes = s.p.filter((x) => x[0] < corte).pop();
    s.p = s.p.filter((x) => x[0] >= corte);
    if (antes && !(s.p[0] && s.p[0][0] === corte)) s.p.unshift([corte, antes[1]]);
    s.desde = s.r[0][0];
    s.n = s.r.reduce((a, t) => a + (Date.parse(t[1]) - Date.parse(t[0])) / 864e5 + 1, 0);
  }
}

console.log(`Historial de HONOR, Xiaomi y LentesWorld${APLICAR ? '' : ' (SIMULACRO)'}: ${anotados} lecturas nuevas · ${nuevas} series nuevas · ${Object.keys(hist.series).length} en total`);
if (APLICAR && anotados) {
  hist.generado = new Date().toISOString();
  writeFileSync(OUT, JSON.stringify(hist) + '\n');
}
