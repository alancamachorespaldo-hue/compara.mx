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
 *   · 'nuevo' → crea una ficha solo-HONOR, en la base Y en la página, ACOPLADAS (si no entra en la
 *               página, tampoco en la base, para no dejar una ficha huérfana sin tarjeta):
 *               - en categorías PLANAS (smartwatches, audífonos, laptops): una tarjeta en el array
 *                 `productos` con agregarProductos (que fuerza la clave `ofertas`).
 *               - en celulares ANDROID (familias con prefix): VARIANTE (capacidad, RAM) del modelo,
 *                 SI ese modelo ya es una familia de la página (resolverFamilia); con agregarVariantes.
 *                 NUNCA crea la familia de oficio (el feed no trae chip/pantalla/cámara) → si el
 *                 modelo no está, se reporta.
 *               - en familias SIN prefix (tablets): una FAMILIA NUEVA de una sola variante con
 *                 agregarFamilias. Ahí sí se crea de oficio, porque esa página es una tarjeta por
 *                 modelo (no un modelo rico): el feed trae nombre, marca, imagen y precio, que basta.
 *               - en iPhone (familias con variante por almacenamientoGB): se REPORTA para alta a mano.
 *
 * LA PÁGINA. Para 'link' escribe la oferta TAMBIÉN en el array JS de la página (anotarOfertas de
 * _html-precios.js), emparejando por linkML: en planas sobre el producto, en familias sobre la
 * variante. La tarjeta (cmx-list.js) pinta la caja de HONOR cuando el objeto trae `ofertas`, y una
 * tarjeta sin enlace de ML sale como solo-HONOR (.cl-stores--solo).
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
import { anotarOfertas, agregarVariantes, agregarProductos, agregarFamilias, leerArray } from './_html-precios.js';
import { resolverFamilia, crearFamiliaAndroid, identidadFamiliaAndroid } from './_familias-alta.js';
import { especsDeNombre } from './_honor-especs.js';
import { camposFamiliaDeFicha } from './_honor-ficha.js';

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
/* Las fichas oficiales de honor.com (honor-ficha.mjs). Son lo que permite CREAR una familia de
   Android: el feed de Awin no da chip ni pantalla, la ficha sí. Si no están, el alta sigue
   funcionando exactamente como antes y los modelos sin familia se reportan. */
let FICHAS = {};
try { FICHAS = JSON.parse(readFileSync('scripts/honor-fichas.json', 'utf8')).fichas || {}; }
catch { console.log('ℹ sin scripts/honor-fichas.json: no se podrá crear ninguna familia de Android (corre honor-ficha.mjs)'); }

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
/* Celulares Android cuyo modelo todavía NO es una familia de la página: la familia se crea con
   la ficha oficial de honor.com y nace con sus variantes dentro, en UNA sola escritura. Se hace
   así, y no «crear familia y luego añadir variante», para que el simulacro diga la verdad: con
   dos escrituras la segunda fallaría siempre en seco, porque la primera no llegó a escribirse. */
const famNuevasAndroid = []; // { cat, p, o, storage, ram, campos }
// Fichas solo-HONOR de categorías PLANAS (smartwatches, audífonos, laptops): base + tarjeta en la
// página, acopladas (si la tarjeta no entra, la base tampoco). { cat, baseFicha, pageItem }
const planoNuevos = [];
// Familias nuevas de categorías de familias SIN prefix (tablets): cada producto es su propia familia
// de una sola variante, porque esa página es una tarjeta por modelo, no variantes de un modelo rico.
const famNuevos = []; // { cat, p, o }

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
const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'honor';
const gbTxt = (n) => (n >= 1024 ? (n / 1024) + ' TB' : n + ' GB');
/* Las características de una ficha de HONOR: lo que se lee del NOMBRE (pantalla, procesador,
   sistema, batería, accesorios — `_honor-especs.js`), encima lo que venga ya resuelto del panel,
   y encima RAM/capacidad/color, que son los campos propios de la ficha. El orden importa: lo
   más específico gana, y lo leído del nombre solo rellena huecos. */
function especsDe(p, storage) {
  const e = { ...especsDeNombre(p.nombre, p.categoria), ...(p.especs || {}) };
  if (p.ram != null) e.ram = p.ram + ' GB';
  const cap = storage != null ? storage : entero(p.almacenamiento);
  if (cap) e.almacenamiento = gbTxt(cap);
  if (p.colorCrudo) e.color = p.colorCrudo;
  for (const k of Object.keys(e)) if (e[k] == null || String(e[k]).trim() === '') delete e[k];
  return e;
}
// Capacidad (ROM) de un producto: el campo si viene parseado y, si no, la MAYOR cifra «NNN GB/TB» del
// nombre —en tablets el feed no la lleva a campo, viene en el nombre («…16(8+8)GB+256GB…» → 256), y la
// mayor evita confundirla con la RAM—.
const storageDe = (p) => {
  const directo = entero(p.almacenamiento); if (directo) return directo;
  let max = 0, m; const re = /(\d+)\s*(tb|gb)\b/gi;
  while ((m = re.exec(String(p.nombre || '')))) { let n = parseInt(m[1], 10); if (/tb/i.test(m[2])) n *= 1024; if (n > max) max = n; }
  return max || null;
};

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
      const prefix = CATEGORIAS[p.categoria].prefix;
      if (!prefix) {
        /* Familias SIN prefix (tablets): cada producto es su propia familia (una tarjeta = un modelo),
           no una variante de un modelo rico. El feed trae nombre, marca, imagen y precio, que es cuanto
           necesita una familia así, por eso aquí SÍ se crea de oficio —a diferencia de celulares, cuya
           familia es ficha editorial con chip/pantalla/cámara que el feed no da—. Se arma abajo. */
        famNuevos.push({ cat: p.categoria, p, o });
        continue;
      }
      if (prefix !== 'android') {
        rep.familiaManual++;
        salto(p, `"${p.categoria}" es familias con variante por almacenamientoGB (iPhone): alta a mano (ver _familias-alta.js)`);
        continue;
      }
      const storage = entero(p.almacenamiento), ram = entero(p.ram);
      if (!storage || !ram) { rep.familiaManual++; salto(p, 'sin capacidad o RAM: son la llave de la variante en Android'); continue; }
      const fc = leerFamilias(p.categoria);
      if (!fc.ok) { salto(p, `no se pudo leer la página de ${p.categoria} (${fc.motivo})`); continue; }
      const fam = resolverFamilia(fc.familias, { modelo: p.modelo, marca: p.marca, modeloBase: p.modeloBase });
      if (fam.ok) { famPendientes.push({ cat: p.categoria, p, o, storage, ram, modeloBase: fam.familia.modeloBase }); continue; }
      /* El modelo no está en la página. Hasta dic-2026 eso era el final del camino —«el feed no
         trae chip/pantalla/cámara, una familia creada de oficio saldría medio vacía»— y dejó 54
         celulares sin publicar. Lo que no tenía esos datos era el FEED: la ficha oficial de
         honor.com los trae, así que la familia se crea con ELLA y solo con ella. Si la ficha
         tampoco los da, se reporta como antes: ahí sí saldría medio vacía.
         Solo `no_existe`: una familia ambigua la decide Alan con `modeloBase`, nunca el alta. */
      if (fam.codigo !== 'no_existe') { rep.familiaManual++; salto(p, `familia a mano: ${fam.motivo}`); continue; }
      const ficha = FICHAS[p.id];
      const campos = ficha ? camposFamiliaDeFicha(ficha.atributos) : null;
      if (!campos) {
        rep.familiaManual++;
        salto(p, `"${p.modelo}" no tiene familia en la página y ${ficha ? 'su ficha de honor.com no da chip ni pantalla' : 'no hay ficha de honor.com (corre honor-ficha.mjs)'}: la familia se escribe a mano`);
        continue;
      }
      famNuevasAndroid.push({ cat: p.categoria, p, o, storage, ram, campos });
      continue;
    }
    // Categoría plana: ficha solo-HONOR. Va a la base Y una tarjeta a la página, ACOPLADAS (como en
    // Android): si la tarjeta no se puede escribir, la base tampoco, para no dejar una ficha huérfana
    // que ninguna tarjeta enseña. La tarjeta la pinta cmx-list leyendo `ofertas`.
    const especs = especsDe(p);
    const idPlano = p.id || ('honor-' + (p.ean || Date.now()));
    const baseFicha = {
      id: idPlano, nombre: p.nombre, marca: p.marca || 'honor',
      mlId: null, linkML: null, precioML: null, linkAmz: null, precioAmz: null,
      imagen: p.imagen || null, especs, activo: true, estadoML: 'honor', ofertas: [o],
      _honorNuevo: true, _honorFecha: hoy, _altaFecha: hoy, _fichaHonor: p.fichaUrl || null,
    };
    // La tarjeta. Da los dos nombres de imagen (img/imagen) y deja en null lo de ML, para que salga
    // como tarjeta solo-HONOR. agregarProductos conserva las claves que esa página usa de verdad y
    // fuerza `ofertas`. Las que la página llama distinto (laptops: os←so, duracionBateria←bateria) van
    // por enPagina.
    const pageItem = {
      id: idPlano, nombre: p.nombre, marca: p.marca || 'honor',
      imagen: p.imagen || null, img: p.imagen || null,
      mlId: null, linkML: null, precioML: null, precio: null, linkAmz: null, precioAmz: null,
      estrellas: null, resenas: null, vendidos: null, especs, ofertas: [o],
    };
    for (const [enTarjeta, enBase] of Object.entries(CATEGORIAS[p.categoria].descubrir?.enPagina ?? {})) {
      if (pageItem[enTarjeta] == null && especs[enBase] != null) pageItem[enTarjeta] = especs[enBase];
    }
    planoNuevos.push({ cat: p.categoria, baseFicha, pageItem });
    continue;
  }

  salto(p, `decisión desconocida: ${p.decision}`);
}

// ─── Familias NUEVAS de celulares Android, desde la ficha oficial de honor.com ───
// Una familia de Android es la ficha editorial del teléfono (chip, pulgadas, Hz, cámara, batería,
// NFC) y por eso el alta nunca la creaba con el feed de Awin, que no trae nada de eso. La ficha de
// honor.com sí, así que aquí se crea con ella: la familia nace CON sus variantes dentro y se
// escribe de una sola vez (`agregarFamilias`), que es lo que hace que el simulacro sea fiel.
// `usb`, `zoom` y `hz` quedan en null cuando la ficha no los da, igual que en las familias Android
// escritas a mano: son editoriales y se pulen después.
const famNuevasFallos = [];
if (famNuevasAndroid.length) {
  const porModelo = new Map();
  for (const d of famNuevasAndroid) {
    const id = identidadFamiliaAndroid(d.p.marca || 'honor', d.p.modelo);
    if (!id) { rep.familiaManual++; salto(d.p, 'sin modelo: no se puede nombrar la familia'); continue; }
    if (!porModelo.has(id.modeloBase)) porModelo.set(id.modeloBase, []);
    porModelo.get(id.modeloBase).push(d);
  }
  for (const [cat, grupos] of [...new Set([...porModelo.values()].map((g) => g[0].cat))].map((c) => [c, [...porModelo.values()].filter((g) => g[0].cat === c)])) {
    const e = CATEGORIAS[cat];
    const arr = base[cat] || (base[cat] = []);
    const fc = leerFamilias(cat);
    if (!fc.ok) { for (const g of grupos) salto(g[0].p, `no se pudo leer la página de ${cat} (${fc.motivo})`); continue; }
    const tomados = new Set((fc.familias || []).map((f) => f.modeloBase));
    const idsPag = new Set((fc.familias || []).flatMap((f) => (f.variantes || []).map((v) => v && String(v.id))).filter(Boolean));
    const familias = [], fichasBase = [];
    for (const g of grupos) {
      const d0 = g[0];
      const id = identidadFamiliaAndroid(d0.p.marca || 'honor', d0.p.modelo);
      let mb = id.modeloBase; for (let n = 2; tomados.has(mb); n++) mb = `${id.modeloBase}-${n}`;
      tomados.add(mb);
      /* El `nombre` de la familia es el título de la tarjeta, y el feed trae la marca en minúsculas
         («honor»), así que sin esto el listado diría «honor 600 Pro» junto a «Honor X7d». La
         comparación de familias no se entera: `normalizarModelo` pasa todo a minúsculas. */
      const hecha = crearFamiliaAndroid({
        marca: /^honor$/i.test(d0.p.marca || 'honor') ? 'HONOR' : d0.p.marca, modelo: d0.p.modelo, ...d0.campos,
        imagen: d0.p.imagen || null, colores: g.map((x) => x.colorCrudo || x.p.colorCrudo).filter(Boolean),
      });
      if (!hecha.ok) { rep.familiaManual++; famNuevasFallos.push(`${cat}: ${d0.p.nombre} → ${hecha.motivo}`); continue; }
      hecha.familia.modeloBase = mb;
      // Una variante por capacidad+RAM. Dos fichas del mismo (capacidad, RAM) son dos COLORES del
      // mismo teléfono y la variante es una sola: se queda la primera y la otra se reporta.
      const vistas = new Set();
      for (const d of g.sort((a, b) => a.storage - b.storage || a.ram - b.ram)) {
        const clave = `${d.storage}|${d.ram}`;
        if (vistas.has(clave)) { famNuevasFallos.push(`${cat}: ${d.p.nombre} → ${d.storage}/${d.ram} GB ya entró con otro color`); continue; }
        vistas.add(clave);
        let vid = `honor-${mb}-${d.storage}gb-${d.ram}gb`;
        for (let n = 2; idsPag.has(vid) || arr.some((x) => String(x.id) === vid); n++) vid = `honor-${mb}-${d.storage}gb-${d.ram}gb-${n}`;
        idsPag.add(vid);
        hecha.familia.variantes.push({
          id: vid, storage: d.storage, ram: d.ram,
          precio: d.o.precio, precioML: null, precioAmz: null,
          linkML: null, linkAmz: null, img: d.p.imagen || null,
          estrellas: null, resenas: null, vendidos: null, mlId: null,
          ofertas: [d.o],
        });
        fichasBase.push({
          id: vid, nombre: d.p.nombre, marca: d.p.marca || 'honor',
          mlId: null, linkML: null, precioML: null, linkAmz: null, precioAmz: null,
          imagen: d.p.imagen || null, especs: especsDe(d.p, d.storage), activo: true, estadoML: 'honor',
          ofertas: [d.o], _honorNuevo: true, _honorFecha: hoy, _altaFecha: hoy,
          _fichaHonor: d.p.fichaUrl || null, _modeloBase: mb,
        });
      }
      if (hecha.familia.variantes.length) familias.push(hecha.familia);
    }
    if (!familias.length) continue;
    const r = agregarFamilias(resolve(e.file), e.varName, familias, { dryRun: !APLICAR });
    if (!r.ok || r.agregadas !== familias.length) {
      const motivo = (r.fallos && r.fallos[0] && r.fallos[0].motivo) || r.motivo || 'no se pudieron crear las familias';
      rep.familiaManual += familias.length;
      famNuevasFallos.push(`${cat}: ${familias.map((f) => f.nombre).join(', ')} → ${motivo}`);
      continue;
    }
    famCache[cat] = null; // la página cambió: que la relea quien venga detrás
    if (APLICAR) for (const f of fichasBase) arr.push(f);
    rep.familiaNueva = (rep.familiaNueva || 0) + familias.length;
    rep.nuevo += fichasBase.length;
  }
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
  const especs = especsDe(d.p, d.storage);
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

// ─── Familias nuevas solo-HONOR (tablets): una familia de UNA sola variante, página + base ───
// La familia se crea con agregarFamilias (nombre, marca, imagen, una variante con la oferta); SOLO si
// de verdad se escribe en la página la ficha va también a la base. Acopladas, como Android.
const famNuevosFallos = [];
for (const d of famNuevos) {
  const e = CATEGORIAS[d.cat];
  const arr = base[d.cat] || (base[d.cat] = []);
  const fc = leerFamilias(d.cat);
  if (!fc.ok) { salto(d.p, `no se pudo leer la página de ${d.cat} (${fc.motivo})`); continue; }
  const tomados = new Set((fc.familias || []).map((f) => f.modeloBase).concat(arr.map((x) => x._modeloBase).filter(Boolean)));
  const raiz = slug(d.p.modelo || d.p.nombre) + '-honor';
  let mb = raiz; for (let n = 2; tomados.has(mb); n++) mb = `${raiz}-${n}`;
  const storage = storageDe(d.p);
  const etiqueta = storage ? gbTxt(storage) : (d.p.colorCrudo || 'Única');
  const especs = especsDe(d.p, storage);
  const variante = {
    id: `${mb}-1`, etiqueta, storage: storage || null, color: d.p.colorCrudo || null,
    precio: d.o.precio, precioML: null, linkML: null, mlId: null,
    estrellas: null, vendidos: null, ofertas: [d.o],
  };
  const familia = {
    modeloBase: mb, nombre: d.p.nombre, marca: d.p.marca || 'honor', img: d.p.imagen || null,
    especs, _opcCapacidad: [etiqueta], _opcColor: d.p.colorCrudo ? [d.p.colorCrudo] : [], variantes: [variante],
  };
  const r = agregarFamilias(resolve(e.file), e.varName, [familia], { dryRun: !APLICAR });
  if (!r.ok || r.agregadas !== 1) {
    const motivo = (r.fallos && r.fallos[0] && r.fallos[0].motivo) || r.motivo || 'no se pudo crear la familia';
    rep.familiaManual++; famNuevosFallos.push(`${d.cat}: ${d.p.nombre} → ${motivo}`);
    continue;
  }
  if (APLICAR) {
    arr.push({
      id: variante.id, nombre: d.p.nombre, marca: d.p.marca || 'honor',
      mlId: null, linkML: null, precioML: null, linkAmz: null, precioAmz: null,
      imagen: d.p.imagen || null, especs, activo: true, estadoML: 'honor',
      ofertas: [d.o], _honorNuevo: true, _honorFecha: hoy, _altaFecha: hoy,
      _fichaHonor: d.p.fichaUrl || null, _modeloBase: mb,
    });
  }
  rep.nuevo++;
}

// ─── Fichas planas solo-HONOR (smartwatches, audífonos, laptops): tarjeta + base, acopladas ───
// La tarjeta entra con agregarProductos (que fuerza `ofertas`); SOLO si entra en la página la ficha
// va también a la base.
const planoFallos = [];
const planoPorCat = {};
for (const d of planoNuevos) (planoPorCat[d.cat] = planoPorCat[d.cat] || []).push(d);
for (const [cat, lista] of Object.entries(planoPorCat)) {
  const e = CATEGORIAS[cat];
  const r = agregarProductos(resolve(e.file), e.varName, e.tipo ?? 'plano', lista.map((d) => d.pageItem), { incluir: ['ofertas'], dryRun: !APLICAR });
  if (!r.ok) { planoFallos.push(`${cat}: ${r.motivo}`); continue; }
  if (APLICAR) for (const d of lista) {
    if (!arr2(base, cat).some((x) => String(x.id) === String(d.baseFicha.id))) arr2(base, cat).push(d.baseFicha);
  }
  rep.nuevo += r.agregados;
}
function arr2(b, cat) { return b[cat] || (b[cat] = []); }

console.log(`HONOR → merged-admin.json${APLICAR ? '' : '  (SIMULACRO, no se escribe)'}`);
console.log(`  ofertas añadidas a fichas de ML (link): ${rep.link}`);
console.log(`  fichas nuevas solo-HONOR (planas + familias nuevas + variantes Android): ${rep.nuevo}`);
console.log(`  variantes de familias para alta MANUAL (iPhone/familia ausente): ${rep.familiaManual}`);
if (varFallos.length) { console.log('  variantes no colocadas:'); varFallos.slice(0, 40).forEach((m) => console.log('     · ' + m)); }
if (rep.familiaNueva) console.log(`  familias de Android creadas desde la ficha de honor.com: ${rep.familiaNueva}`);
if (famNuevasFallos.length) { console.log('  familias de Android no creadas:'); famNuevasFallos.slice(0, 40).forEach((m) => console.log('     · ' + m)); }
if (famNuevosFallos.length) { console.log('  familias nuevas no creadas:'); famNuevosFallos.slice(0, 40).forEach((m) => console.log('     · ' + m)); }
if (planoFallos.length) { console.log('  páginas planas con aviso:'); planoFallos.slice(0, 40).forEach((m) => console.log('     · ' + m)); }
if (rep.saltados.length) {
  console.log(`  saltados: ${rep.saltados.length}`);
  for (const s of rep.saltados.slice(0, 40)) console.log(`     · ${s.id}: ${s.motivo}`);
}
if (APLICAR) {
  // La oferta de los 'link' a la tarjeta de cada página (lo que ve el visitante). Las fichas nuevas
  // —planas (smartwatches, audífonos, laptops), familias nuevas (tablets) y variantes Android— ya se
  // escribieron arriba en su página, acopladas a su ficha de base.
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
