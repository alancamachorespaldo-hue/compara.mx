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
 *               - en celulares ANDROID (familias): se da de alta como VARIANTE (capacidad, RAM) del
 *                 modelo, SI ese modelo ya es una familia de la página (resolverFamilia). La variante
 *                 va a la página con agregarVariantes y la ficha a la base, ACOPLADAS: si no cabe, no
 *                 entra en ninguna. NUNCA crea la familia de oficio (el feed no trae chip/pantalla/
 *                 cámara: saldría media vacía) → si el modelo no está, se reporta.
 *               - en iPhone y tablets (familias): se REPORTA para alta a mano (otra forma de variante
 *                 —almacenamientoGB en iPhone, storage+etiqueta en tablets—, aún por cablear).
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
import { anotarOfertas, agregarVariantes, leerArray } from './_html-precios.js';
import { resolverFamilia } from './_familias-alta.js';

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
// Variantes solo-HONOR de familias (celulares Android) en espera de escribirse en base + página.
// Se dejan en reposo para escribir la base y la página JUNTAS por producto: si la variante no cabe
// en la página (familia que no está, capacidad repetida…), ese producto NO entra tampoco en la
// base, y así nunca queda una ficha huérfana que ninguna tarjeta enseña.
const famPendientes = []; // { cat, p, o, storage, ram, modeloBase }

// Caché de la página de cada categoría de familias, leída una sola vez.
const famCache = {};
function leerFamilias(cat) {
  if (famCache[cat]) return famCache[cat];
  const e = CATEGORIAS[cat];
  const r = (e && e.file && e.varName) ? leerArray(resolve(e.file), e.varName) : { ok: false, motivo: 'sin file/varName en categorias.js' };
  famCache[cat] = r.ok ? { ok: true, familias: r.datos || [] } : { ok: false, motivo: r.motivo };
  return famCache[cat];
}
const entero = (v) => { const n = parseInt(String(v == null ? '' : v).replace(/[^\d]/g, ''), 10); return Number.isFinite(n) && n > 0 ? n : null; };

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
      /* Familias: la ficha es una VARIANTE de un modelo (como iPhone). De momento solo se da de
         alta sola en celulares Android (prefix 'android'), cuya variante es (capacidad, RAM) y su
         forma está probada. iPhone usa otra llave (almacenamientoGB) y tablets otra forma de
         variante (storage + etiqueta, sin RAM): esas se reportan para alta a mano hasta cablearlas.
         Y NUNCA se crea la familia de oficio: el feed de HONOR no trae chip/pantalla/cámara, así que
         una familia nueva saldría medio vacía. Si el modelo no está, se reporta. */
      if (CATEGORIAS[p.categoria].prefix !== 'android') {
        rep.familiaManual++;
        salto(p, `"${p.categoria}" es de familias (no Android): la variante se da de alta a mano (ver _familias-alta.js)`);
        continue;
      }
      const storage = entero(p.almacenamiento), ram = entero(p.ram);
      if (!storage || !ram) { rep.familiaManual++; salto(p, 'sin capacidad o RAM: son la llave de la variante en Android'); continue; }
      const fc = leerFamilias(p.categoria);
      if (!fc.ok) { salto(p, `no se pudo leer la página de ${p.categoria} (${fc.motivo})`); continue; }
      const fam = resolverFamilia(fc.familias, { modelo: p.modelo, marca: p.marca, modeloBase: p.modeloBase });
      if (!fam.ok) { rep.familiaManual++; salto(p, `familia a mano: ${fam.motivo}`); continue; }
      famPendientes.push({ cat: p.categoria, p, o, storage, ram, modeloBase: fam.familia.modeloBase });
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

// ─── Variantes solo-HONOR de familias (celulares Android): página + base, por producto ───
// (capacidad, RAM). La variante se escribe en la página con agregarVariantes; SOLO si cabe de
// verdad (familia presente, capacidad libre) la ficha va también a la base. Acopladas: nunca una
// ficha huérfana en la base sin tarjeta en la página. En simulacro, la escritura va en seco.
const OPTS_ANDROID = {
  clave: (v) => (v && v.storage > 0 && v.ram > 0 ? `${v.storage}|${v.ram}` : null),
  pos: (v) => (v ? (v.storage || 0) * 1000 + (v.ram || 0) : 0),
};
const varFallos = [];
for (const d of famPendientes) {
  const e = CATEGORIAS[d.cat];
  const arr = base[d.cat] || (base[d.cat] = []);
  const fc = leerFamilias(d.cat);
  const idsPag = new Set((fc.ok ? fc.familias : []).flatMap((f) => (f.variantes || []).map((v) => v && String(v.id))).filter(Boolean));
  const tomado = (id) => idsPag.has(id) || arr.some((x) => String(x.id) === id);
  let vid = `honor-${d.modeloBase}-${d.storage}gb-${d.ram}gb`;
  for (let n = 2; tomado(vid); n++) vid = `honor-${d.modeloBase}-${d.storage}gb-${d.ram}gb-${n}`;
  const variante = {
    id: vid, storage: d.storage, ram: d.ram,
    precio: d.o.precio, precioML: null, precioAmz: null,
    linkML: null, linkAmz: null, img: d.p.imagen || null,
    estrellas: null, resenas: null, vendidos: null, mlId: null,
    ofertas: [d.o],
  };
  const r = agregarVariantes(resolve(e.file), e.varName, [{ modeloBase: d.modeloBase, variante }], { ...OPTS_ANDROID, dryRun: !APLICAR });
  if (!r.ok || r.agregadas !== 1) {
    const motivo = (r.fallos && r.fallos[0] && r.fallos[0].motivo) || r.motivo || 'no cupo en la página';
    rep.familiaManual++; varFallos.push(`${d.cat}: ${d.modeloBase} ${d.storage}/${d.ram} GB → ${motivo}`);
    continue;
  }
  const especs = { almacenamiento: `${d.storage} GB`, ram: `${d.ram} GB` };
  if (d.p.colorCrudo) especs.color = d.p.colorCrudo;
  if (APLICAR) {
    arr.push({
      id: vid, nombre: d.p.nombre, marca: d.p.marca || 'honor',
      mlId: null, linkML: null, precioML: null, linkAmz: null, precioAmz: null,
      imagen: d.p.imagen || null, especs, activo: true, estadoML: 'honor',
      ofertas: [d.o], _honorNuevo: true, _honorFecha: hoy, _altaFecha: hoy,
      _fichaHonor: d.p.fichaUrl || null, _modeloBase: d.modeloBase,
    });
  }
  rep.nuevo++;
}

console.log(`HONOR → merged-admin.json${APLICAR ? '' : '  (SIMULACRO, no se escribe)'}`);
console.log(`  ofertas añadidas a fichas de ML (link): ${rep.link}`);
console.log(`  fichas nuevas solo-HONOR (planas + variantes Android): ${rep.nuevo}`);
console.log(`  variantes de familias para alta MANUAL (iPhone/tablets/familia ausente): ${rep.familiaManual}`);
if (varFallos.length) { console.log('  variantes no colocadas:'); varFallos.slice(0, 40).forEach((m) => console.log('     · ' + m)); }
if (rep.saltados.length) {
  console.log(`  saltados: ${rep.saltados.length}`);
  for (const s of rep.saltados.slice(0, 40)) console.log(`     · ${s.id}: ${s.motivo}`);
}
if (APLICAR) {
  // La oferta de los 'link' a la tarjeta de cada página (lo que ve el visitante). Las variantes de
  // familias ya se escribieron arriba, acopladas a su ficha de base. Las fichas planas solo-HONOR
  // todavía no se escriben en la página (pendiente: esquema del array + filtro `items`).
  let pagOk = 0; const pagFallos = [];
  for (const [cat, items] of Object.entries(paginaLinks)) {
    const e = CATEGORIAS[cat];
    if (!e || !e.file || !e.varName) { pagFallos.push(`${cat}: sin file/varName en categorias.js`); continue; }
    const r = anotarOfertas(resolve(e.file), e.varName, items);
    if (!r.ok) { pagFallos.push(`${cat}: ${r.motivo}`); continue; }
    pagOk += r.escritos;
    (r.fallos || []).forEach((f) => pagFallos.push(`${cat}: ${f.match.linkML || f.match.id} → ${f.motivo}`));
  }
  // La base se escribe AL FINAL: ya trae las ofertas de los 'link' y las fichas de las variantes.
  writeFileSync(BASE, JSON.stringify(base, null, 2));
  console.log(`\n  Escrito ${BASE}.`);
  console.log(`  ofertas escritas en la página (tarjeta visible): ${pagOk}`);
  if (pagFallos.length) { console.log('  avisos de página:'); pagFallos.slice(0, 40).forEach((m) => console.log('     · ' + m)); }
  console.log('\n  Después: sync-pausas.js · sync-hub-counts.js · generar-centro.js · check-site.js');
} else {
  const n = Object.values(paginaLinks).reduce((a, x) => a + x.length, 0);
  console.log(`\n  Simulacro: nada escrito. Con --aplicar se escribirían ${n} ofertas (link) en tarjetas y ${rep.nuevo} fichas nuevas.`);
}
