#!/usr/bin/env node
/**
 * precios-honor.mjs — precio y disponibilidad de las ofertas de HONOR, el gemelo de
 * precios-por-link.mjs para la segunda tienda. Desde el 26-dic-2026 corre en su propio workflow,
 * precios-honor.yml, una vez al día (antes iba como paso de precios-por-link.yml).
 *
 * QUÉ HACE: por cada producto con una oferta de HONOR en `ofertas[]` (con enlace), abre el
 * `aw_deep_link` con resolverHonor() —que lee el JSON-LD de honor.com por SKU— y:
 *   · agotado (OutOfStock)  → marca la oferta `agotado`; la tarjeta la esconde, como una pausa.
 *   · con stock + precio    → actualiza precio (y `precioAntes` si bajó); estado `ok`/`sin_cambio`.
 *   · honor.com ya no publica oferta de ese SKU → se esconde como agotado (ver CANDADOS).
 *   · error de red / no llega a honor.com → NO cambia nada (igual que en ML).
 * Escribe la oferta en la BASE y en la tarjeta de la página (anotarOfertas), como aplicar-honor.
 *
 * CANDADOS, los mismos de la casa, por tienda:
 *   · tope de salto 60% (1-ene-2027, decisión de Alan; antes 25) (`--max-salto`): un precio que se aleja más va al reporte y no se escribe.
 *   · agotado se confirma en DOS corridas (`--umbral`, `_fallos` en la oferta), para no esconder
 *     un producto por un tropiezo de lectura; con stock, se reactiva solo.
 *   · sin oferta (31-dic-2026) se confirma en dos DÍAS distintos (`_sinOferta` guarda el primero) y
 *     entonces se esconde. Antes contaba como error de red: 14 productos que HONOR ya no ofrecía
 *     siguieron dos semanas a la vista con el precio del feed.
 *   · una SUBIDA mayor al tope se acepta si otro día se lee el mismo precio (`_salto` guarda la
 *     primera lectura): casi siempre es una rebaja que terminó, y sin esto el precio viejo se quedaba
 *     para siempre. Una BAJADA mayor al tope sigue sin escribirse: se revisa a mano.
 *   · `--confirmar` acepta ambas cosas en esta corrida, sin esperar al segundo día.
 *   · freno de emergencia: si casi ninguna lectura sale bien, no escribe nada y falla (si honor.com
 *     cambia su página, se vería todo roto a la vez).
 *
 * DE DÓNDE LEE (26-dic-2026): de la ficha de honor.com del SKU (`fichaUrl` que el feed trae para
 * cada EAN y que guarda scripts/bandeja-honor.json), NO del `aw_deep_link`. Abrir el enlace de Awin
 * desde un robot cuenta como un clic de afiliado que no hizo nadie: ensucia las estadísticas de
 * Awin y es justo el tipo de tráfico que las redes de afiliados marcan como inválido (la misma
 * razón por la que la corrida de Temu nunca abre un temu.to). La ficha trae el mismo JSON-LD por
 * SKU, así que el resultado es idéntico. Si un EAN no tiene ficha en la bandeja, se usa el enlace
 * de Awin como antes; `--via-awin` fuerza el comportamiento viejo para todas.
 *
 * REPORTE: scripts/precios-honor-report.json (local, está en .gitignore) con
 * `resumen` (revisadas, bajaron, subieron, igual, agotadas, reactivadas, salto, error, sin SKU) y
 * `descuentos`: lo que bajó lo bastante para valer una publicación (ver ES_DESCUENTO). Después
 * resumen-precios-tiendas.mjs copia resumen y descuentos, con los de Temu, a
 * scripts/reportes/precios-tiendas.json, que es el que sí se sube.
 *
 * Uso:
 *   node scripts/precios-honor.mjs            # simulacro
 *   node scripts/precios-honor.mjs --aplicar  # escribe base + páginas
 *   [--categoria=a,b] [--concurrencia=4] [--max-salto=60] [--umbral=2] [--forzar] [--confirmar] [--via-awin]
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
const CONFIRMAR = has('--confirmar');
const CATS = (val('categoria', '') || '').split(',').filter(Boolean);
const CONC = Math.max(1, Math.min(8, Number(val('concurrencia', 4))));
const MAX_SALTO = Number(val('max-salto', 60)) / 100;
const UMBRAL = Math.max(1, Number(val('umbral', 2)));
const VIA_AWIN = has('--via-awin');
const HOY = new Date().toISOString().slice(0, 10);
/* Una bajada «para promocionar»: al menos 8 % o al menos 1,000 pesos contra la lectura anterior.
   HONOR mueve poco sus precios y casi siempre en escalones de cientos o miles de pesos, así que
   los centavos de redondeo nunca disparan esto. */
const ES_DESCUENTO = (antes, ahora) => antes > 0 && ahora < antes && ((antes - ahora) / antes >= 0.08 || antes - ahora >= 1000);
const BASE = 'scripts/merged-admin.json';
const ROOT = process.cwd();

const base = JSON.parse(readFileSync(BASE, 'utf8'));

/* EAN → ficha de honor.com del SKU (del feed). Sin bandeja o sin ficha, se lee por Awin. */
const fichaPorEan = new Map();
try {
  const band = JSON.parse(readFileSync('scripts/bandeja-honor.json', 'utf8'));
  for (const q of band.productos || []) {
    if (q && q.ean && typeof q.fichaUrl === 'string' && /^https:\/\/www\.honor\.com\/mx\//.test(q.fichaUrl)) fichaPorEan.set(String(q.ean), q.fichaUrl);
  }
} catch { /* sin bandeja: todo por Awin */ }
const urlDeLectura = (of) => (!VIA_AWIN && of.idExterno && fichaPorEan.get(String(of.idExterno))) || of.link;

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
  const url = urlDeLectura(t.of);
  const r = await resolverHonor(url);
  return { t, r, via: url === t.of.link ? 'awin' : 'ficha' };
});

// El precio de antes de ESTA corrida: el paso de aplicar cambia la oferta en memoria y el reporte
// se escribe después.
for (const f of filas) f.precioPrevio = f.t.of.precio ?? null;

// Clasificar sin escribir todavía (para que el freno vea los totales).
const cuenta = { ok: 0, sin_cambio: 0, agotado: 0, salto: 0, sin_oferta: 0, error: 0, sin_sku: 0, reactivada: 0, bajo: 0, subio: 0 };
for (const fila of filas) {
  const { t, r } = fila;
  const of = t.of, prev = of.precio ?? null;
  if (!r.ok && r.sinOferta) { fila.estado = 'sin_oferta'; fila.detalle = r.motivo; cuenta.sin_oferta++; continue; }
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
    const repetido = of._salto && of._salto.precio === r.precio && of._salto.fecha < HOY;
    const subidaConfirmada = r.precio > prev && (CONFIRMAR || repetido);
    if (salto > MAX_SALTO && !FORZAR && !subidaConfirmada) { fila.estado = 'salto'; fila.detalle = `${prev}→${r.precio}`; cuenta.salto++; continue; }
  }
  fila.estado = (prev === r.precio) ? 'sin_cambio' : 'ok';
  fila.nuevoPrecio = r.precio;
  cuenta[fila.estado]++;
  if (fila.estado === 'ok' && prev != null) { fila.cambio = r.precio < prev ? 'bajo' : 'subio'; cuenta[fila.cambio]++; }
}

// Freno: si casi ninguna lectura útil salió bien, no se escribe nada.
const utiles = filas.filter((f) => f.estado !== 'error');
const buenas = filas.filter((f) => ['ok', 'sin_cambio', 'agotado'].includes(f.estado));
// Las que ya estaban escondidas por no tener oferta y siguen igual no cuentan: no dicen nada nuevo. Una
// «sin oferta» nueva NO es una lectura buena: si honor.com cambia su página, todas saldrían así a la vez.
const esperadas = objetivos.length - filas.filter((f) => f.estado === 'sin_oferta' && f.t.of._sinOferta && f.t.of.estado === 'agotado').length;
if (!FORZAR && esperadas >= 5 && buenas.length / esperadas < 0.5) {
  console.error(`\n🚨 FRENO: solo ${buenas.length}/${esperadas} lecturas salieron bien. No se escribe nada (¿cambió honor.com?). Usa --forzar para saltarlo.`);
  escribirReporte(false);
  process.exit(1);
}

// Aplicar en memoria (base) y juntar lo de las páginas.
const paginas = {}; // cat -> items para anotarOfertas
for (const fila of filas) {
  const { t } = fila, of = t.of, p = t.p;
  if (fila.estado === 'error') continue; // nunca toca nada
  if (fila.estado === 'sin_sku') continue; // aviso, sin cambio
  if (fila.estado === 'salto') {           // al reporte; solo se apunta para compararlo otro día
    delete of._sinOferta;
    if (!of._salto || of._salto.precio !== fila.r.precio) of._salto = { precio: fila.r.precio, fecha: HOY };
    continue;
  }
  delete of._salto;
  if (fila.estado !== 'sin_oferta') delete of._sinOferta;

  if (fila.estado === 'sin_oferta') {
    if (!of._sinOferta) of._sinOferta = HOY;
    if (!CONFIRMAR && of._sinOferta >= HOY) { fila.marcado = 'observación (falta otro día)'; continue; }
    if (of.estado === 'agotado') continue;
    fila.marcado = 'agotado'; of.estado = 'agotado';
  } else if (fila.estado === 'agotado') {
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
  const nombre = (p) => String(p.nombre || p.modelo || p.id || '').slice(0, 120);
  const descuentos = filas
    .filter((f) => f.estado === 'ok' && ES_DESCUENTO(f.precioPrevio, f.nuevoPrecio))
    .map((f) => ({
      categoria: f.t.cat, id: f.t.p.id ?? null, nombre: nombre(f.t.p), antes: f.precioPrevio, ahora: f.nuevoPrecio,
      pct: Math.round((f.precioPrevio - f.nuevoPrecio) / f.precioPrevio * 100), link: f.t.of.link,
    }))
    .sort((a, b) => b.pct - a.pct);
  const rep = {
    tienda: 'honor',
    generado: new Date().toISOString(), aplicado, totales: cuenta, revisadas: objetivos.length,
    resumen: {
      revisadas: objetivos.length,
      bajaron: cuenta.bajo, subieron: cuenta.subio, igual: cuenta.sin_cambio,
      agotadas: cuenta.agotado, reactivadas: cuenta.reactivada,
      fuera_por_salto: cuenta.salto, sin_oferta: cuenta.sin_oferta, sin_sku: cuenta.sin_sku, error: cuenta.error,
      leidas_por_ficha: filas.filter((f) => f.via === 'ficha').length,
    },
    descuentos,
    detalle: filas.map((f) => ({
      categoria: f.t.cat, id: f.t.p.id, nombre: nombre(f.t.p), mlId: f.t.p.mlId ?? null, link: f.t.of.link, via: f.via,
      estado: f.estado, cambio: f.cambio ?? null, detalle: f.detalle ?? null, marcado: f.marcado ?? null,
      precioAntes: f.precioPrevio, precioLeido: f.r.precio ?? null, sku: f.r.sku ?? null,
    })),
  };
  writeFileSync('scripts/precios-honor-report.json', JSON.stringify(rep, null, 2));
}

console.log(`  con stock: ${cuenta.ok + cuenta.sin_cambio} (bajaron ${cuenta.bajo} · subieron ${cuenta.subio} · igual ${cuenta.sin_cambio}) · agotadas ${cuenta.agotado} · reactivadas ${cuenta.reactivada}`);
console.log(`  fuera por salto: ${cuenta.salto} · sin oferta en HONOR: ${cuenta.sin_oferta} · sin SKU: ${cuenta.sin_sku} · error (sin tocar): ${cuenta.error}`);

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
