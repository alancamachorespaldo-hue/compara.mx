#!/usr/bin/env node
/**
 * alta-xiaomi.mjs — da de alta en /celulares/android/ los celulares que la tienda de Xiaomi vende HOY
 * y que todavía no tienen su botón. Gemelo del alta de HONOR; el precio diario es de precios-xiaomi.mjs.
 *
 *   node scripts/alta-xiaomi.mjs [--aplicar]
 *
 * Solo entra lo que cumple todo: enlace nuestro (xiaomi-enlaces.json), existencias leídas en este
 * momento, y su modelo en xiaomi-fichas.json (la ficha oficial, leída a mano). Tres casos:
 *   · la versión ya está en la página   → se le agrega la oferta; si estaba retirada porque murió su
 *     enlace de Mercado Libre, vuelve solo con Xiaomi (el enlace viejo queda en `_linkMuerto`);
 *   · el modelo está, la versión no     → variante nueva;
 *   · el modelo no está                 → familia nueva con sus variantes.
 * Volver a correrlo no duplica nada. Después: sync-pausas, historico-tiendas y los contadores.
 */
import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { tmpdir } from 'os';
import { CATEGORIAS } from './categorias.js';
import { leerArray, agregarFamilias, agregarVariantes, anotarOfertas } from './_html-precios.js';
import { crearFamiliaAndroid, altaVarianteAndroid } from './_familias-alta.js';
import { nuevaOferta, ponerOferta, validarOferta } from './tiendas.js';
import { leerModelo, mejorColor, varianteDe, enlaceDe } from './resolver-xiaomi.mjs';

const APLICAR = process.argv.includes('--aplicar');
const CAT = 'celulares_android', { file, varName } = CATEGORIAS[CAT], PAG = resolve(file);
const BASE = 'scripts/merged-admin.json', HOY = new Date().toISOString().slice(0, 10);
const leer = (f) => JSON.parse(readFileSync(f, 'utf8'));
const base = leer(BASE), arr = base[CAT], FICHAS = leer('scripts/xiaomi-fichas.json').modelos;
const VAR = leer('scripts/xiaomi-enlaces.json').variantes;
const pag = leerArray(PAG, varName);
if (!pag.ok) { console.error(pag.motivo); process.exit(1); }
const F = pag.datos;
const idsUsados = new Set([...arr.map((p) => String(p.id)), ...F.flatMap((f) => f.variantes.map((v) => String(v.id)))]);

// Lo que ya tiene su botón: modelo + RAM + capacidad, en cualquier color.
const llave = (v) => `${v.slug}|${v.ram}|${v.gb}`, con = new Set();
for (const p of arr) for (const o of p.ofertas || []) { const v = o.tienda === 'xiaomi' && varianteDe(o.idExterno); if (v) con.add(llave(v)); }

const faltan = new Map();   // una por versión; el color lo decide mejorColor
for (const [gid, v] of Object.entries(VAR)) if (!v.tablet && !v.reloj && !con.has(llave(v)) && !faltan.has(llave(v))) faltan.set(llave(v), gid);

/* Las lecturas valen 30 minutos y se guardan fuera del repo: con la red lenta, repetir la corrida
   solo vuelve a pedir lo que falló. */
const CACHE = join(tmpdir(), 'xiaomi-lecturas.json');
let cache = {}; try { cache = leer(CACHE); } catch { /* primera vez */ }
const slugs = [...new Set([...faltan.values()].map((g) => VAR[g].slug))], leidos = new Map(), cola = [];
for (const s of slugs) (cache[s] && Date.now() - cache[s].t < 18e5 ? leidos.set(s, new Map(cache[s].m)) : cola.push(s));
await Promise.all([1, 2, 3, 4].map(async () => {
  for (let s; (s = cola.shift());) try {
    const m = await leerModelo(s, { timeoutMs: 12000, intentos: 2 });
    leidos.set(s, m); cache[s] = { t: Date.now(), m: [...m] };
    writeFileSync(CACHE, JSON.stringify(cache));
  } catch (e) { leidos.set(s, e); }
}));

/* La foto sale de la tienda, del mismo color que se anuncia, en 500 px. */
const color = (n) => String(n).replace(/\s*\d+\s*GB\s*\+.*$/i, '').replace(/^(xiaomi|poco|redmi)\s+/i, '')
  .replace(/^(note\s+)?[a-z]?\d+[a-z]*\s*/i, '').replace(/^((pro\+?|max|ultra|plus|5g)(\s+|$))+/i, '').trim();

const cuenta = { ligadas: [], variantes: [], familias: [], agotadas: 0, sinLeer: [], sinFicha: [] };
const items = [], nuevas = new Map(), ofertasPag = [], fichasBase = [];
for (const gid of [...faltan.values()].sort((a, b) => VAR[a].gb - VAR[b].gb || VAR[a].ram - VAR[b].ram)) {
  const v = VAR[gid], r = leidos.get(v.slug), ficha = FICHAS[v.slug];
  if (r instanceof Error) { cuenta.sinLeer.push(v.n); continue; }
  const m = mejorColor(gid, r);
  if (!m.disponible) { cuenta.agotadas++; continue; }
  if (!ficha) { cuenta.sinFicha.push(v.n); continue; }
  const of = nuevaOferta('xiaomi', { precio: m.precio, link: enlaceDe(m.gid), idExterno: m.gid, estado: 'disponible', fecha: HOY });
  const mal = validarOferta(of);
  if (mal.length) { console.error(`✗ ${v.n}: ${mal.join('; ')}`); process.exitCode = 1; continue; }
  const img = r.get(m.gid).img || null;
  // colores de ESTA versión con existencias
  const cols = Object.keys(VAR).filter((g) => llave(VAR[g]) === llave(v) && (r.get(g) || {}).disponible).map((g) => color(VAR[g].n)).filter(Boolean);

  let fam = ficha.familia ? F.find((f) => f.modeloBase === ficha.familia) : nuevas.get(v.slug);
  if (ficha.familia && !fam) { console.error(`✗ ${v.n}: no está la familia ${ficha.familia}`); process.exitCode = 1; continue; }
  if (!fam) {
    const h = crearFamiliaAndroid({ marca: 'Xiaomi', modelo: ficha.modelo, imagen: img,
      especs: { chip: ficha.chip, camPrincipal: ficha.cam, pantalla: ficha.pantalla, hz: ficha.hz },
      mlAtributos: { 'Capacidad de la batería': `${ficha.mah} mAh`, 'Con NFC': ficha.nfc == null ? null : ficha.nfc ? 'Sí' : 'No', 'Resolución de la cámara frontal principal': ficha.camFrontal } });
    if (!h.ok) { console.error(`✗ ${v.n}: ${h.motivo}`); process.exitCode = 1; continue; }
    fam = h.familia;
    if (F.some((f) => f.modeloBase === fam.modeloBase)) { console.error(`✗ ${v.n}: ${fam.modeloBase} ya existe en la página; ponlo en \`familia\``); process.exitCode = 1; continue; }
    nuevas.set(v.slug, fam);
  }

  const ya = fam.variantes.find((x) => x.storage === v.gb && x.ram === v.ram);
  if (ya) {
    const p = arr.find((x) => String(x.id) === String(ya.id));
    if (!p) { console.error(`✗ ${v.n}: la variante ${ya.id} no está en la base`); process.exitCode = 1; continue; }
    ponerOferta(p, of);
    if (p._eliminado) {
      if (p.linkML) { p._linkMuerto = p.linkML; p._linkMuertoFecha = HOY; p.linkML = null; }
      Object.assign(p, { _eliminado: false, activo: true, precioML: null, precio: null, _altaFecha: HOY, _xiaomiVuelve: HOY });
    }
    ofertasPag.push({ match: { linkML: ya.linkML, id: ya.id }, ofertas: p.ofertas });
    cuenta.ligadas.push(`${p.nombre} $${m.precio}`);
    continue;
  }
  const a = altaVarianteAndroid({ familia: fam, mlId: null, especs: { almacenamiento: `${v.gb} GB`, ram: `${v.ram} GB` }, precio: m.precio, linkML: null, imagen: img, idsUsados });
  if (!a.ok) { console.error(`✗ ${v.n}: ${a.motivo}`); process.exitCode = 1; continue; }
  idsUsados.add(a.variante.id);
  Object.assign(a.variante, { precioML: null, ofertas: [of] });
  Object.assign(a.producto, { precioML: null, precio: null, estadoML: 'xiaomi', mlIdFuente: null, ofertas: [of], _altaFecha: HOY, _fichaXiaomi: `https://www.mi.com/mx/product/${v.slug}/` });
  a.producto.nombre = a.producto.nombre.replace('1024GB', '1TB');
  if (cols[0]) a.producto.especs.color = color(varianteDe(m.gid).n);
  fichasBase.push(a.producto);
  if (nuevas.get(v.slug) === fam) { fam.variantes.push(a.variante); fam.colores = [...new Set([...fam.colores, ...cols])]; cuenta.familias.push(`${a.producto.nombre} $${m.precio}`); }
  else { items.push({ modeloBase: fam.modeloBase, variante: a.variante }); cuenta.variantes.push(`${a.producto.nombre} $${m.precio}`); }
}

const pinta = (t, l) => { if (l.length) console.log(`${t}: ${l.length}\n   ${l.join('\n   ')}`); };
pinta('Con botón de Xiaomi en una tarjeta que ya existía', cuenta.ligadas);
pinta('Versiones nuevas de un modelo que ya estaba', cuenta.variantes);
pinta(`Modelos nuevos (${nuevas.size})`, cuenta.familias);
pinta('Sin leer (no se tocan)', cuenta.sinLeer); pinta('Sin ficha', cuenta.sinFicha);
console.log(`Agotadas: ${cuenta.agotadas}`);
if (process.exitCode) { console.error('Hay errores: no se escribe nada.'); process.exit(1); }

const clave = (v) => (v && v.storage > 0 && v.ram > 0 ? `${v.storage}|${v.ram}` : null), pos = (v) => (v ? (v.storage || 0) * 1000 + (v.ram || 0) : 0);
const antes = readFileSync(PAG, 'utf8');
const pasos = [
  () => !items.length || ((r) => r.ok && r.agregadas === items.length ? true : JSON.stringify(r))(agregarVariantes(PAG, varName, items, { clave, pos, dryRun: !APLICAR })),
  () => !nuevas.size || ((r) => r.ok && r.agregadas === nuevas.size ? true : JSON.stringify(r))(agregarFamilias(PAG, varName, [...nuevas.values()], { dryRun: !APLICAR })),
  () => !APLICAR || !ofertasPag.length || ((r) => r.ok && !r.fallos.length ? true : JSON.stringify(r))(anotarOfertas(PAG, varName, ofertasPag)),
];
for (const paso of pasos) { const r = paso(); if (r !== true) { if (APLICAR) writeFileSync(PAG, antes); console.error('✗ La página no quedó como se pidió; no se escribe nada. ' + r); process.exit(1); } }
if (!APLICAR) { console.log('Simulacro: nada escrito.'); process.exit(); }
arr.push(...fichasBase);
writeFileSync(BASE, JSON.stringify(base, null, 2));
console.log(`Escrito: ${fichasBase.length} fichas nuevas y ${cuenta.ligadas.length} ofertas.`);
