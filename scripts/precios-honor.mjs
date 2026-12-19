#!/usr/bin/env node
/**
 * precios-honor.mjs — precio y disponibilidad de las ofertas de HONOR, el gemelo de
 * precios-por-link.mjs para la segunda tienda. Corre en el MISMO paso del workflow de precios,
 * justo después, para que una sola corrida mantenga las dos tiendas.
 *
 * QUÉ HACE: por cada producto con una oferta de HONOR en `ofertas[]` (con enlace), abre el
 * `aw_deep_link` con resolverHonor() —que lee el JSON-LD de honor.com por SKU— y:
 *   · agotado (OutOfStock)  → marca la oferta `agotado`; la tarjeta la esconde, como una pausa.
 *   · con stock + precio    → actualiza precio (y `precioAntes` si bajó); estado `ok`/`sin_cambio`.
 *   · error de red / no llega a honor.com → NO cambia nada (igual que en ML).
 * Escribe la oferta en la BASE y en la tarjeta de la página (anotarOfertas), como aplicar-honor.
 *
 * CANDADOS, los mismos de la casa, por tienda:
 *   · tope de salto 25% (`--max-salto`): un precio que se aleja más va al reporte y no se escribe.
 *   · agotado se confirma en DOS corridas (`--umbral`, `_fallos` en la oferta), para no esconder
 *     un producto por un tropiezo de lectura; con stock, se reactiva solo.
 *   · freno de emergencia: si casi ninguna lectura sale bien, no escribe nada y falla (si honor.com
 *     cambia su página, se vería todo roto a la vez).
 *
 * Uso:
 *   node scripts/precios-honor.mjs            # simulacro
 *   node scripts/precios-honor.mjs --aplicar  # escribe base + páginas
 *   [--categoria=a,b] [--concurrencia=4] [--max-salto=25] [--umbral=2] [--forzar]
 *
 * Después de --aplicar: sync-pausas.js (y lo demás del pipeline de precios).
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { CATEGORIAS } from './categorias.js';
import { anotarOfertas } from './_html-precios.js';
import { resolverHonor } from './resolver-honor.mjs';

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const val = (n, d) => { const a = args.find((x) => x.startsWith('--' + n + '=')); return a ? a.split('=')[1] : d; };
const APLICAR = has('--aplicar');
const FORZAR = has('--forzar');
const CATS = (val('categoria', '') || '').split(',').filter(Boolean);
const CONC = Math.max(1, Math.min(8, Number(val('concurrencia', 4))));
const MAX_SALTO = Number(val('max-salto', 25)) / 100;
const UMBRAL = Math.max(1, Number(val('umbral', 2)));
const HOY = new Date().toISOString().slice(0, 10);
const BASE = 'scripts/merged-admin.json';
const ROOT = process.cwd();

const base = JSON.parse(readFileSync(BASE, 'utf8'));

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

// Reunir las ofertas de HONOR de toda la base (o de las categorías pedidas).
const objetivos = [];
for (const cat of Object.keys(base)) {
  if (CATS.length && !CATS.includes(cat)) continue;
  if (!Array.isArray(base[cat])) continue;
  for (const p of base[cat]) {
    const of = Array.isArray(p.ofertas) ? p.ofertas.find((o) => o && o.tienda === 'honor' && o.link) : null;
    if (of) objetivos.push({ cat, p, of });
  }
}

console.log(`HONOR precios/disponibilidad${APLICAR ? '' : '  (SIMULACRO)'}: ${objetivos.length} ofertas` + (CATS.length ? ` (${CATS.join(',')})` : ''));
if (!objetivos.length) { console.log('  Nada que revisar.'); process.exit(0); }

const filas = await pool(objetivos, CONC, async (t) => {
  const r = await resolverHonor(t.of.link);
  return { t, r };
});

// Clasificar sin escribir todavía (para que el freno vea los totales).
const cuenta = { ok: 0, sin_cambio: 0, agotado: 0, salto: 0, error: 0, sin_sku: 0, reactivada: 0 };
for (const fila of filas) {
  const { t, r } = fila;
  const of = t.of, prev = of.precio ?? null;
  if (!r.ok) {
    // Sin SKU es un aviso del enlace, no un error de red; lo demás es error (no toca nada).
    fila.estado = /SKU|skucode|varias ofertas/i.test(r.motivo || '') ? 'sin_sku' : 'error';
    fila.detalle = r.motivo; cuenta[fila.estado]++; continue;
  }
  if (r.disponible === false) { fila.estado = 'agotado'; cuenta.agotado++; continue; }
  // Con stock (o disponibilidad desconocida pero con precio): precio.
  if (typeof r.precio !== 'number') { fila.estado = 'error'; fila.detalle = 'sin precio'; cuenta.error++; continue; }
  if (prev != null && prev > 0) {
    const salto = Math.abs(r.precio - prev) / prev;
    if (salto > MAX_SALTO && !FORZAR) { fila.estado = 'salto'; fila.detalle = `${prev}→${r.precio}`; cuenta.salto++; continue; }
  }
  fila.estado = (prev === r.precio) ? 'sin_cambio' : 'ok';
  fila.nuevoPrecio = r.precio;
  cuenta[fila.estado]++;
}

// Freno: si casi ninguna lectura útil salió bien, no se escribe nada.
const utiles = filas.filter((f) => f.estado !== 'error');
const buenas = filas.filter((f) => ['ok', 'sin_cambio', 'agotado'].includes(f.estado));
if (!FORZAR && objetivos.length >= 5 && buenas.length / objetivos.length < 0.5) {
  console.error(`\n🚨 FRENO: solo ${buenas.length}/${objetivos.length} lecturas salieron bien. No se escribe nada (¿cambió honor.com?). Usa --forzar para saltarlo.`);
  escribirReporte(false);
  process.exit(1);
}

// Aplicar en memoria (base) y juntar lo de las páginas.
const paginas = {}; // cat -> items para anotarOfertas
for (const fila of filas) {
  const { t } = fila, of = t.of, p = t.p;
  if (fila.estado === 'error') continue; // nunca toca nada
  if (fila.estado === 'sin_sku') continue; // aviso, sin cambio
  if (fila.estado === 'salto') continue;   // al reporte, sin escribir

  if (fila.estado === 'agotado') {
    of._fallos = (of._fallos || 0) + 1;
    if (of._fallos >= UMBRAL) { if (of.estado !== 'agotado') fila.marcado = 'agotado'; of.estado = 'agotado'; }
    else fila.marcado = `observación (${of._fallos}/${UMBRAL})`;
  } else {
    // ok / sin_cambio: con stock. Reactiva si estaba agotada.
    if (of.estado === 'agotado') { fila.marcado = 'reactivada'; cuenta.reactivada++; }
    of._fallos = 0;
    if (fila.estado === 'ok') {
      if (of.precio != null && fila.nuevoPrecio < of.precio) of.precioAntes = of.precio; // bajó → ancla
      else if (of.precioAntes != null && fila.nuevoPrecio >= of.precioAntes) of.precioAntes = null; // subió hasta el ancla
      of.precio = fila.nuevoPrecio;
    }
    of.estado = 'disponible';
  }
  of.fecha = HOY;
  // Para la página: todas las ofertas de HONOR de este producto, con los campos ya actualizados.
  const soloHonor = (p.ofertas || []).filter((o) => o && o.tienda === 'honor');
  (paginas[t.cat] = paginas[t.cat] || []).push({ match: { linkML: p.linkML, id: p.id }, ofertas: soloHonor });
}

function escribirReporte(aplicado) {
  const rep = {
    generado: new Date().toISOString(), aplicado, totales: cuenta, revisadas: objetivos.length,
    detalle: filas.map((f) => ({
      categoria: f.t.cat, id: f.t.p.id, mlId: f.t.p.mlId ?? null, link: f.t.of.link,
      estado: f.estado, detalle: f.detalle ?? null, marcado: f.marcado ?? null,
      precioAntes: f.t.of.precio ?? null, precioLeido: f.r.precio ?? null, sku: f.r.sku ?? null,
    })),
  };
  writeFileSync('scripts/precios-honor-report.json', JSON.stringify(rep, null, 2));
}

console.log(`  con stock: ${cuenta.ok + cuenta.sin_cambio} (bajaron/cambiaron ${cuenta.ok}) · agotadas ${cuenta.agotado} · reactivadas ${cuenta.reactivada}`);
console.log(`  fuera por salto: ${cuenta.salto} · sin SKU: ${cuenta.sin_sku} · error (sin tocar): ${cuenta.error}`);

if (!APLICAR) {
  escribirReporte(false);
  console.log('\n  Simulacro: nada escrito. Repite con --aplicar.');
  process.exit(0);
}

writeFileSync(BASE, JSON.stringify(base, null, 2));
let pagOk = 0; const pagAvisos = [];
for (const [cat, items] of Object.entries(paginas)) {
  const e = CATEGORIAS[cat];
  if (!e || !e.file || !e.varName) { pagAvisos.push(`${cat}: sin file/varName`); continue; }
  const rr = anotarOfertas(resolve(ROOT, e.file), e.varName, items);
  if (!rr.ok) { pagAvisos.push(`${cat}: ${rr.motivo}`); continue; }
  pagOk += rr.escritos;
  (rr.fallos || []).forEach((f) => pagAvisos.push(`${cat}: ${f.match.linkML || f.match.id} → ${f.motivo}`));
}
escribirReporte(true);
console.log(`\n  Escrito ${BASE}. Ofertas en páginas: ${pagOk}.`);
if (pagAvisos.length) { console.log('  avisos de página:'); pagAvisos.slice(0, 40).forEach((m) => console.log('     · ' + m)); }
console.log('  Después: sync-pausas.js · generar-centro.js · check-site.js');
