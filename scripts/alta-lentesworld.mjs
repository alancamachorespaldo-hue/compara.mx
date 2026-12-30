#!/usr/bin/env node
/**
 * alta-lentesworld.mjs — publica lo que dice scripts/lentesworld-fichas.json: el botón de LentesWorld en
 * los productos que ya tenemos (`ligar`) y una tarjeta por modelo nuevo (`nuevos`).
 *
 *   node scripts/alta-lentesworld.mjs --categoria=tecnologia_lentes [--aplicar]
 *
 * Se liga SOLO por el mismo código de barras (o mismo modelo, color y talla): el mismo armazón cambia de
 * precio según la mica. Las características salen de la ficha de la tienda, leída a mano; en un producto ya
 * publicado solo llenan lo vacío. Un `nuevo` con `ml` (mismo código de barras, enlace ya comprobado) entra con las dos tiendas. El precio del archivo es el del día del alta: el diario lo pone
 * precios-lentesworld.mjs. Se puede repetir sin duplicar.
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { CATEGORIAS } from './categorias.js';
import { agregarProductos, anotarOfertas } from './_html-precios.js';
import { TIENDAS, nuevaOferta, ponerOferta, validarOferta } from './tiendas.js';

const APLICAR = process.argv.includes('--aplicar'), T = TIENDAS.lentesworld;
const CAT = (process.argv.find((a) => a.startsWith('--categoria=')) || '').slice(12);
const BASE = 'scripts/merged-admin.json', HOY = new Date().toISOString().slice(0, 10);
const parar = (t) => { console.error('✗ ' + t + ' No se escribe nada.'); process.exit(1); };
const fichas = JSON.parse(readFileSync('scripts/lentesworld-fichas.json', 'utf8'))[CAT];
if (!fichas) parar('Falta --categoria=<clave que esté en lentesworld-fichas.json>.');
const base = JSON.parse(readFileSync(BASE, 'utf8')), arr = (base[CAT] ||= []), { file, varName } = CATEGORIAS[CAT], PAG = resolve(file);

const oferta = (x) => {
  const of = nuevaOferta('lentesworld', { precio: x.precio, link: `https://www.awin1.com/pclick.php?p=${x.awin}&a=${T.publisherId}&m=${T.advertiserId}`, idExterno: x.sku, estado: 'disponible', fecha: HOY });
  const mal = validarOferta(of);
  if (mal.length) parar(`${x.sku}: ${mal.join('; ')}.`);
  return of;
};
const conSku = new Set(arr.flatMap((p) => (p.ofertas || []).filter((o) => o.tienda === 'lentesworld').map((o) => String(o.idExterno))));
const pag = [], nuevos = [];
for (const [id, x] of Object.entries(fichas.ligar || {})) {
  const p = arr.find((q) => String(q.id) === id);
  if (!p || p._eliminado || !p.linkML) { console.log(`· ${id}: ya no está a la venta, no se liga`); continue; }
  if (conSku.has(x.sku)) continue;
  ponerOferta(p, oferta(x));
  p.especs ||= {};
  for (const [k, v] of Object.entries(x.especs || {})) if (p.especs[k] == null || p.especs[k] === '') p.especs[k] = v;
  pag.push({ match: { linkML: p.linkML, id: p.id }, ofertas: p.ofertas });
  console.log(`· botón: ${p.nombre} · ML $${p.precioML} · LentesWorld $${x.precio}`);
}
for (const x of fichas.nuevos || []) {
  if (conSku.has(x.sku)) continue;
  if (arr.some((p) => String(p.id) === x.id)) parar(`${x.id} ya existe en la base.`);
  if (x.ml && arr.some((p) => p.linkML === x.ml.linkML || p.mlId === x.ml.mlId)) parar(`${x.id}: ese enlace o ese catálogo ya son de otro producto.`);
  nuevos.push({ id: x.id, nombre: x.nombre, marca: x.marca, mlId: x.ml?.mlId || null, linkML: x.ml?.linkML || null, precioML: x.ml?.precioML ?? null, linkAmz: null, precioAmz: null, imagen: x.imagen,
    especs: x.especs, gtin: [x.gtin], activo: true, estadoML: x.ml ? 'ok' : 'lentesworld', ofertas: [oferta(x)], _altaFecha: HOY, _fichaLentesworld: x.ficha });
  console.log(`· nuevo: ${x.nombre} · $${x.precio}`);
}
const antes = readFileSync(PAG, 'utf8');
const r1 = nuevos.length ? agregarProductos(PAG, varName, 'plano', nuevos, { incluir: ['ofertas'], esquemaVacio: ['id', 'nombre', 'marca', 'mlId', 'linkML', 'precioML', 'imagen', 'especs'], dryRun: !APLICAR }) : { ok: true, agregados: 0 };
const bien = r1.ok && r1.agregados === nuevos.length;
const r2 = bien && pag.length ? anotarOfertas(PAG, varName, pag, { dryRun: !APLICAR }) : { ok: true, fallos: [] };
if (!bien || !r2.ok || (r2.fallos || []).length) {
  if (APLICAR) writeFileSync(PAG, antes);
  parar('La página no quedó como se pidió: ' + JSON.stringify([r1, r2]).slice(0, 400) + '.');
}
if (!APLICAR) { console.log('Simulacro: nada escrito.'); process.exit(); }
arr.push(...nuevos);
writeFileSync(BASE, JSON.stringify(base, null, 2));
console.log(`Escrito: ${nuevos.length} tarjetas nuevas y ${pag.length} botones.`);
