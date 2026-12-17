#!/usr/bin/env node
/**
 * aplicar-honor.mjs — aplica a merged-admin.json lo que Alan aprobó en el panel HONOR del Centro.
 * Es el gemelo de aplicar-nuevos.mjs, pero para ofertas de HONOR (feed de Awin).
 *
 * ENTRADA: el JSON del botón «Copiar para publicar» del panel HONOR:
 *   { tienda:'honor', publicar:[ { id, ean, categoria, decision:'link'|'nuevo', mlId, nombre,
 *       modelo, marca, ram, ramVirtual, almacenamiento, colorCrudo, oferta, imagen, fichaUrl } ] }
 *
 * QUÉ HACE, según la decisión:
 *   · 'link'  → añade (o actualiza) la oferta de HONOR en el `ofertas[]` de la ficha de ML `mlId`
 *               (ponerOferta de tiendas.js). Aditivo: no toca precioML/linkML ni nada de ML.
 *   · 'nuevo' → crea una ficha solo-HONOR:
 *               - en categorías PLANAS (smartwatches, audífonos, laptops): se crea aquí.
 *               - en categorías de FAMILIAS (celulares, tablets): NO se crea sola. La ficha es una
 *                 variante de un modelo (como iPhone), así que se REPORTA para darla de alta a mano
 *                 con la regla de familias. Darle de alta de oficio metería una tarjeta a medias.
 *
 * LA PÁGINA. Para 'link' escribe la oferta TAMBIÉN en el array JS de la página (anotarOfertas de
 * _html-precios.js), emparejando por linkML: en planas sobre el producto, en familias sobre la
 * variante. La tarjeta (cmx-list.js) ya pinta la caja de HONOR cuando el objeto trae `ofertas`.
 * Pendiente: escribir en la página las fichas NUEVAS solo-HONOR de categorías planas (necesita
 * extender el esquema del array y relajar el filtro `items` de cada página); por ahora esas quedan
 * en la base y se publican a la página en esa fase.
 *
 * Uso:
 *   node scripts/aplicar-honor.mjs cambios.json            # simulacro (no escribe)
 *   node scripts/aplicar-honor.mjs cambios.json --aplicar  # escribe merged-admin.json
 *
 * Después de --aplicar: sync-pausas.js, sync-hub-counts.js, generar-centro.js, check-site.js
 * (igual que aplicar-nuevos.mjs), y marcar en el Centro lo publicado.
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { CATEGORIAS } from './categorias.js';
import { tiendaRegistrada, ponerOferta, nuevaOferta, validarOferta } from './tiendas.js';
import { anotarOfertas } from './_html-precios.js';

const args = process.argv.slice(2);
const APLICAR = args.includes('--aplicar');
const archivo = args.find((a) => !a.startsWith('--'));
if (!archivo) { console.error('Uso: node scripts/aplicar-honor.mjs <cambios.json> [--aplicar]'); process.exit(2); }

let entrada;
try { entrada = JSON.parse(readFileSync(archivo, 'utf8')); }
catch (e) { console.error('No se pudo leer el JSON:', e.message); process.exit(2); }

// Distinguir el JSON de HONOR del de la bandeja de ML / ediciones, para no aplicar el que no es.
if (!entrada || entrada.tienda !== 'honor' || !Array.isArray(entrada.publicar)) {
  console.error('Esto no es un JSON del panel HONOR. Se esperaba { tienda:"honor", publicar:[…] }.');
  if (entrada && Array.isArray(entrada.publicar)) console.error('  (parece el de la bandeja de ML → usa aplicar-nuevos.mjs)');
  if (Array.isArray(entrada)) console.error('  (parece una edición de producto → usa aplicar-productos.mjs)');
  process.exit(2);
}

const BASE = 'scripts/merged-admin.json';
const base = JSON.parse(readFileSync(BASE, 'utf8'));
const hoy = new Date().toISOString().slice(0, 10);

const esFamilias = (cat) => (CATEGORIAS[cat] && CATEGORIAS[cat].tipo === 'familias');
const rep = { link: 0, nuevo: 0, familiaManual: 0, saltados: [] };
const salto = (p, motivo) => rep.saltados.push({ id: p && p.id, motivo });
// Lo que hay que llevar también al array JS de cada página (la oferta que verá el visitante).
const paginaLinks = {}; // categoria -> [{ match:{linkML,id}, ofertas }]

for (const p of entrada.publicar) {
  if (!p || !p.categoria) { salto(p, 'sin categoría'); continue; }
  if (!CATEGORIAS[p.categoria]) { salto(p, `categoría "${p.categoria}" no registrada en categorias.js`); continue; }
  if (!tiendaRegistrada('honor')) { salto(p, 'honor no registrada en tiendas.js'); continue; }

  // Normalizar la oferta y validarla (precio, enlace, estado…).
  const o = p.oferta && p.oferta.tienda ? p.oferta : nuevaOferta('honor', p.oferta || {});
  o.tienda = 'honor'; if (!o.fecha) o.fecha = hoy; if (!o.idExterno && p.ean) o.idExterno = p.ean;
  const probl = validarOferta(o);
  if (probl.length) { salto(p, 'oferta inválida: ' + probl.join('; ')); continue; }
  if (o.precio == null) { salto(p, 'sin precio (se consigue al publicar, pero el feed no lo dio)'); continue; }

  const arr = base[p.categoria] || (base[p.categoria] = []);

  if (p.decision === 'link') {
    if (!p.mlId) { salto(p, 'decisión link sin mlId'); continue; }
    const ml = arr.find((x) => x.mlId === p.mlId || x.id === p.mlId);
    if (!ml) { salto(p, `no hay ficha ${p.mlId} en ${p.categoria}`); continue; }
    ponerOferta(ml, o);           // aditivo: no toca ML
    ml._honorFecha = hoy;
    // La misma oferta, a la tarjeta de la página: empareja por linkML (y si no, por id). Vale para
    // planas (producto) y familias (variante): anotarOfertas escribe el objeto que ya existe.
    const soloHonor = (ml.ofertas || []).filter((x) => x && x.tienda === 'honor');
    (paginaLinks[p.categoria] = paginaLinks[p.categoria] || []).push({ match: { linkML: ml.linkML, id: ml.id }, ofertas: soloHonor });
    rep.link++;
    continue;
  }

  if (p.decision === 'nuevo') {
    // Duplicado: mismo EAN ya presente en una oferta de la categoría.
    const dup = arr.some((x) => Array.isArray(x.ofertas) && x.ofertas.some((of) => of.tienda === 'honor' && of.idExterno && of.idExterno === p.ean));
    if (dup) { salto(p, 'ya existe una oferta de HONOR con ese EAN'); continue; }
    if (esFamilias(p.categoria)) {
      // celulares y tablets: la ficha es una variante de un modelo (regla de familias). No se crea sola.
      rep.familiaManual++;
      salto(p, `"${p.categoria}" es de familias: la variante se da de alta a mano (ver _familias-alta.js), no automática`);
      continue;
    }
    // Categoría plana: crear ficha solo-HONOR.
    const especs = {};
    if (p.ram != null) especs.ram = p.ram + ' GB';
    if (p.almacenamiento != null) especs.almacenamiento = p.almacenamiento + ' GB';
    if (p.colorCrudo) especs.color = p.colorCrudo;
    arr.push({
      id: p.id || ('honor-' + (p.ean || Date.now())),
      nombre: p.nombre, marca: p.marca || 'honor',
      mlId: null, linkML: null, precioML: null, linkAmz: null, precioAmz: null,
      imagen: p.imagen || null,
      especs,
      activo: true,
      estadoML: 'honor',
      ofertas: [o],
      _honorNuevo: true, _honorFecha: hoy, _altaFecha: hoy,
      _fichaHonor: p.fichaUrl || null,
    });
    rep.nuevo++;
    continue;
  }

  salto(p, `decisión desconocida: ${p.decision}`);
}

console.log(`HONOR → merged-admin.json${APLICAR ? '' : '  (SIMULACRO, no se escribe)'}`);
console.log(`  ofertas añadidas a fichas de ML (link): ${rep.link}`);
console.log(`  fichas nuevas solo-HONOR (categorías planas): ${rep.nuevo}`);
console.log(`  variantes de familias para alta MANUAL (celulares/tablets): ${rep.familiaManual}`);
if (rep.saltados.length) {
  console.log(`  saltados: ${rep.saltados.length}`);
  for (const s of rep.saltados.slice(0, 40)) console.log(`     · ${s.id}: ${s.motivo}`);
}
if (APLICAR) {
  writeFileSync(BASE, JSON.stringify(base, null, 2));
  // La oferta a la tarjeta de cada página (lo que ve el visitante). Las fichas nuevas solo-HONOR de
  // categorías planas todavía no se escriben en la página (pendiente: esquema + filtro `items`).
  let pagOk = 0; const pagFallos = [];
  for (const [cat, items] of Object.entries(paginaLinks)) {
    const e = CATEGORIAS[cat];
    if (!e || !e.file || !e.varName) { pagFallos.push(`${cat}: sin file/varName en categorias.js`); continue; }
    const r = anotarOfertas(resolve(e.file), e.varName, items);
    if (!r.ok) { pagFallos.push(`${cat}: ${r.motivo}`); continue; }
    pagOk += r.escritos;
    (r.fallos || []).forEach((f) => pagFallos.push(`${cat}: ${f.match.linkML || f.match.id} → ${f.motivo}`));
  }
  console.log(`\n  Escrito ${BASE}.`);
  console.log(`  ofertas escritas en la página (tarjeta visible): ${pagOk}`);
  if (pagFallos.length) { console.log('  avisos de página:'); pagFallos.slice(0, 40).forEach((m) => console.log('     · ' + m)); }
  console.log('\n  Después: sync-pausas.js · sync-hub-counts.js · generar-centro.js · check-site.js');
} else {
  const n = Object.values(paginaLinks).reduce((a, x) => a + x.length, 0);
  console.log(`\n  Simulacro: nada escrito. Con --aplicar se escribirían ${n} ofertas en las tarjetas de las páginas.`);
}
