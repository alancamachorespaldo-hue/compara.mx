#!/usr/bin/env node
/**
 * comparalo.mx · El índice del buscador del sitio
 * ---------------------------------------------------------------------------
 * Escribe `assets/data/buscador.json`: TODOS los productos que se ven hoy en el
 * sitio, con su categoría y su marca, para que el buscador del menú pueda
 * contestar «samsung» con las teles, las tablets, los smartwatches y las
 * lavadoras que tenemos de esa marca, y «macbook air m4» con el producto.
 *
 * Por qué hace falta: hasta dic-2026 el buscador solo conocía las 37 categorías
 * de `js/categorias.js`, así que escribir una marca, un modelo o cualquier cosa
 * que no fuera el nombre de una categoría no devolvía nada. Quien busca
 * «samsung» no está buscando una categoría: está buscando lo que tenemos de
 * Samsung, que está repartido en seis listados distintos.
 *
 * Los datos salen del ARRAY DE CADA PÁGINA, no de `merged-admin.json`, por lo
 * mismo que `generar-avisos-catalogo.js`: es lo que de verdad ve el visitante
 * (lo pausado ya no está) y el id de la base no siempre es el de la página —y
 * el id de la página es el que entiende `#ver=`.
 *
 * NO lleva imágenes a propósito: son ~3,000 productos y una URL de foto pesa
 * más que el nombre, así que el índice pasaría de ~200 KB a ~450 KB para
 * enseñar seis miniaturas. El buscador saca la foto de cada producto de
 * `assets/data/avisos/` y la de la categoría de `assets/img/categorias/`.
 *
 * Correrlo después de `sync-pausas.js`, en el workflow de precios.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { CATEGORIAS } from './categorias.js';
import { leerArray } from './_html-precios.js';
import { pausasDe, trasPausa, precioVisible } from './_pausas-pagina.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const SALIDA = path.join(RAIZ, 'assets', 'data', 'buscador.json');
const aplicar = !process.argv.includes('--dry-run');

/* El icono con el que el buscador pinta cada categoría. Es el mismo criterio de
   `js/categorias.js`; se repite aquí porque aquel archivo es del navegador y la
   lista de categorías de verdad es `scripts/categorias.js`. */
const ICONOS = {
  laptops: '💻', freidoras: '🍟', microondas: '📡', cafeteras: '☕', estufas: '🔥',
  refrigeradores: '🧊', lavadoras: '🧺', ollas: '🍲',
  proteina: '💪', omega3: '🐟', magnesio: '🌙', creatina: '⚡', complejo_b: '🧬', vitamina_d: '☀️',
  videojuegos_consolas: '🕹️', videojuegos_controles: '🎮', videojuegos_teclados_mouse: '⌨️', videojuegos_juegos: '👾',
  tecnologia_bocinas: '🔊', tecnologia_audifonos: '🎧', tecnologia_smartwatches: '⌚',
  tecnologia_tablets: '📱', tecnologia_lentes: '🕶️', tecnologia_camaras: '📹',
  streaming: '📺', televisiones: '📺',
  bicis: '🚲', bicisMontana: '🚵', bicisGravelRuta: '🚴',
  mascotas_perros_croquetas: '🐶', mascotas_perros_suplementos: '🦴', mascotas_perros_transportadoras: '🧳',
  mascotas_perros_juguetes: '🧸', mascotas_perros_ropa: '🧥',
  pokemon_tarjetas: '🃏',
  pokemon_peluches: '🧸',
  pokemon_tazos: '🪙',
  motos: '🏍️', lentes_sol: '🕶️', lego: '🧱',
  hogar_salas: '🛋️', hogar_sillas: '🪑', hogar_comedores: '🍽️',
  celulares_android: '🤖', celulares_iphone: '🍎',
};

/* Páginas a las que mandar al visitante cuando NO es la que lleva el array.
   Las tres listas de bicis viven en `/bicis/`, que es un hub sin la plantilla
   de listado: la página dedicada sí la tiene, así que ahí el `#ver=` funciona. */
const DESTINO = {
  bicis: 'bicicletas/bici-electricas/index.html',
  bicisMontana: 'bicicletas/bici-montana/index.html',
  bicisGravelRuta: 'bicicletas/bici-ruta/index.html',
};

/* Categorías cuya página no guarda `marca` porque no hace falta ahí: en
   `/celulares/iphone/` todo es Apple, y sin esto buscar «apple» no devolvía los
   iPhone, que es lo primero que uno espera. Solo se pone donde la categoría
   ENTERA es de una marca. */
const MARCA_FIJA = { celulares_iphone: 'Apple' };

/** Un campo del objeto de configuración de CmxList, tal como está escrito en el HTML. */
function campo(html, nombre) {
  const m = new RegExp('\\n\\s*' + nombre + ":\\s*'([^']+)'").exec(html);
  return m ? m[1] : '';
}

/* Las cuentas que enseña el buscador junto a cada categoría: las TARJETAS que se ven en su
   listado (una familia es una, y lo de Temu también cuenta) y cuántas bajaron de precio, con la
   misma regla que su filtro «Bajó de precio» (assets/js/price-drops.js). */
const bajadas = JSON.parse(fs.readFileSync(path.join(RAIZ, 'assets', 'data', 'bajadas.json'), 'utf8')).categorias || {};
const HACE_30 = Date.now() - 30 * 864e5;
const rutas = {};
function contar(clave, url, html, tarjetas, precios) {
  const con = new Set();
  for (const d of bajadas[clave] || []) {
    const v = precios.get(String(d.id));
    if (!v || d.plataforma === 'amazon' || (d.fecha && Date.parse(d.fecha) < HACE_30)) continue;
    if (typeof v.precio === 'number' && Math.abs(v.precio - d.ahora) > 1) continue;
    con.add(v.tarjeta);
  }
  const temu = /\/\*TEMU:start[\s\S]*?\*\/([\s\S]*?)\/\*TEMU:end/.exec(html);
  const n = tarjetas.size + (temu ? (temu[1].match(/\{"id":"temu-/g) || []).length : 0);
  // El mismo número sube a sus portadas: /electrodomesticos/cafeteras/ suma en /electrodomesticos/.
  const partes = url.split('/').filter(Boolean);
  const suben = partes.map((_, i) => '/' + partes.slice(0, i + 1).join('/') + '/');
  if (partes[0] === 'bicicletas') suben[0] = '/bicis/';
  for (const u of suben) { rutas[u] = rutas[u] || [0, 0]; rutas[u][0] += n; rutas[u][1] += con.size; }
}

const cats = [];
const prods = [];
let ocultos = 0;
const marcas = [];           // marca tal como se escribe
const marcaIdx = new Map();  // marca normalizada → índice
const saltadas = [];

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function idxMarca(marca) {
  const m = String(marca || '').trim();
  if (!m) return -1;
  const k = norm(m);
  if (!k) return -1;
  if (!marcaIdx.has(k)) { marcaIdx.set(k, marcas.length); marcas.push(m); }
  return marcaIdx.get(k);
}

for (const [clave, cat] of Object.entries(CATEGORIAS)) {
  // Las páginas espejo repetirían cada producto: la lista buena es la principal.
  if (cat.principal === false) { saltadas.push(clave + ' (espejo)'); continue; }
  const file = cat.file;
  if (!file || !fs.existsSync(path.join(RAIZ, file))) { saltadas.push(clave + ' (sin página)'); continue; }

  const r = leerArray(file, cat.varName || 'productos');
  if (!r || !r.ok) { saltadas.push(clave + ' (' + ((r && r.motivo) || 'sin array') + ')'); continue; }

  // Las páginas de familias (celulares, tablets) guardan variantes dentro del
  // modelo; cada variante es un producto con su propio id y su propio precio.
  const planos = [];
  for (const p of r.datos) {
    if (Array.isArray(p.variantes) && p.variantes.length) {
      for (const v of p.variantes) planos.push({ ...p, ...v, nombre: v.nombre || p.nombre, _tarjeta: p.id || p.modeloBase || p.nombre });
    } else planos.push(p);
  }

  const destino = DESTINO[clave] || file;
  const htmlDestino = fs.readFileSync(path.join(RAIZ, destino), 'utf8');
  // Solo las páginas con la plantilla de listado entienden `#ver=` y `#q=`.
  const lista = htmlDestino.includes('CmxList') ? 1 : 0;
  const url = '/' + destino.replace(/index\.html$/, '');

  const pausas = pausasDe(destino === file ? htmlDestino : fs.readFileSync(path.join(RAIZ, file), 'utf8'), file);

  const ci = cats.length;
  let n = 0;
  const tarjetas = new Set(), precios = new Map();
  for (const crudo of planos) {
    if (crudo.id == null) continue;
    const p = trasPausa(crudo, pausas[crudo.id]);
    if (!p) { ocultos++; continue; }
    const precio = precioVisible(p);
    // Sin enlace y sin precio el producto está oculto de su propia página.
    if (!p.linkML && precio == null) continue;
    const nombre = String(p.nombre || '').replace(/\s+/g, ' ').trim();
    if (!nombre) continue;
    prods.push([ci, idxMarca(p.marca || MARCA_FIJA[clave]), String(p.id), nombre.slice(0, 140), precio]);
    n++;
    const tarjeta = String(crudo._tarjeta || p.id);
    tarjetas.add(tarjeta);
    precios.set(String(p.id), { tarjeta, precio: p.precioML ?? p.precio });
  }
  if (!n) { saltadas.push(clave + ' (sin productos visibles)'); continue; }

  contar(clave, url, htmlDestino, tarjetas, precios);
  cats.push({
    k: clave,
    t: cat.titulo || clave,
    u: url,
    ic: ICONOS[clave] || '🔎',
    l: lista,
    s: campo(htmlDestino, 'section') || clave,
    // El `favKey` de la página: con él, /buscar/ encuentra el catálogo de
    // `assets/data/avisos/<favKey>.json`, que es de donde saca la FOTO y el
    // enlace de tienda de cada tarjeta. El índice no los lleva (pesarían más
    // que todo lo demás) y ese archivo ya existe y se escribe en la misma
    // corrida, con los mismos ids de página.
    f: campo(htmlDestino, 'favKey') || clave,
  });
}

const salida = {
  v: 1,
  generado: new Date().toISOString().slice(0, 10),
  cats,
  marcas,
  p: prods,
};

if (aplicar) {
  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, JSON.stringify(salida) + '\n');
  fs.writeFileSync(path.join(RAIZ, 'assets', 'data', 'categorias.json'), JSON.stringify({ generado: salida.generado, rutas }) + '\n');
}

const kb = (JSON.stringify(salida).length / 1024).toFixed(0);
for (const c of cats) {
  const n = prods.filter((p) => p[0] === cats.indexOf(c)).length;
  console.log(`  ${c.k.padEnd(26)} ${String(n).padStart(4)} productos · ${c.u}${c.l ? '' : ' (sin listado: no abre el producto)'}`);
}
console.log(`${aplicar ? 'Escrito' : 'Se escribiría'} assets/data/buscador.json · ${prods.length} productos · ${marcas.length} marcas · ${kb} KB`);
if (ocultos) console.log(`Ocultos en su página, fuera del buscador: ${ocultos}`);
if (saltadas.length) console.log(`Fuera (${saltadas.length}): ${saltadas.join(', ')}`);
