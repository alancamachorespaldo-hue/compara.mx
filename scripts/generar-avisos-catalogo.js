#!/usr/bin/env node
/**
 * comparalo.mx · El catálogo mínimo que lee /avisos/
 * ---------------------------------------------------------------------------
 * Escribe `assets/data/avisos/<favKey>.json`, uno por página de listado: nombre,
 * imagen, precio de hoy y enlace de Mercado Libre de cada producto.
 *
 * Por qué un archivo nuevo y no `catalog-mini.json`: aquel lo publican 12
 * categorías y carga las especificaciones enteras (62 KB solo laptops) porque
 * las guías las pintan. /avisos/ no necesita ni una: necesita las 32 categorías
 * y cuatro campos. Meterlo ahí habría puesto especs de más en las 32 para que
 * una página use cuatro campos.
 *
 * **La clave del archivo es el `favKey` de la página, no la de `categorias.js`.**
 * Es la que la página escribe en los guardados y por tanto la que viaja a la
 * base de alertas: magnesio es `suplementos_magnesio` y iPhone es
 * `celulares-iphone`. /avisos/ recibe de la Edge Function esa clave y nada más,
 * así que es la única con la que puede encontrar su archivo. Dentro va además
 * la clave del HISTÓRICO (una tercera forma: `magnesio`, `celulares_iphone`) y
 * la URL del listado, para que la página no lleve escrita ninguna tabla de
 * equivalencias que se desincronice en silencio.
 *
 * Los datos salen del ARRAY DE LA PÁGINA, no de `merged-admin.json`: es lo que
 * de verdad ve el visitante, y el id de la base no siempre es el de la página.
 *
 * Correrlo después de `sync-pausas.js`, en el workflow de precios.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { CATEGORIAS } from './categorias.js';
import { leerArray } from './_html-precios.js';
import { pausasDe, trasPausa, precioVisible, ofertaHonor } from './_pausas-pagina.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const SALIDA = path.join(RAIZ, 'assets', 'data', 'avisos');
const aplicar = !process.argv.includes('--dry-run');

/** Un campo del objeto de configuración de CmxList, tal como está escrito en el HTML. */
function campo(html, nombre) {
  const m = new RegExp('\\n\\s*' + nombre + ":\\s*'([^']+)'").exec(html);
  return m ? m[1] : '';
}

const hechos = [];
const saltadas = [];

for (const [clave, cat] of Object.entries(CATEGORIAS)) {
  const file = cat.file;
  if (!file || !fs.existsSync(path.join(RAIZ, file))) { saltadas.push(clave + ' (sin página)'); continue; }
  const html = fs.readFileSync(path.join(RAIZ, file), 'utf8');
  // Solo las páginas con la plantilla nueva: el favKey y el histórico salen de su config.
  if (!html.includes('CmxList')) { saltadas.push(clave + ' (sin cmx-list)'); continue; }

  const favKey = campo(html, 'favKey') || clave;
  const historico = campo(html, 'historico');
  const url = '/' + file.replace(/index\.html$/, '');

  const r = leerArray(file, cat.varName || 'productos');
  if (!r || !r.ok) { saltadas.push(clave + ' (' + ((r && r.motivo) || 'sin array') + ')'); continue; }

  const items = {};
  // Las páginas de familias (celulares) guardan variantes dentro del modelo; cada
  // variante es un producto con su propio id, precio y enlace.
  const planos = [];
  /* Los avisos pedidos antes del 24-dic-2026 en esas páginas (y los de las guías) llevan el id del
     MODELO, que no es ningún producto: aquí se dice cuál es su variante más barata, que es la que la
     tarjeta enseñaba. Va aparte de `items` porque de ahí salen las páginas de precio. */
  const modelos = {};
  for (const p of r.datos) {
    if (Array.isArray(p.variantes) && p.variantes.length) {
      for (const v of p.variantes) planos.push({ ...p, ...v, nombre: v.nombre || p.nombre });
      const base = p.id ?? p.modeloBase;
      const barata = p.variantes.filter((v) => v.id != null && v.linkML && typeof (v.precioML ?? v.precio) === 'number')
        .sort((a, b) => (a.precioML ?? a.precio) - (b.precioML ?? b.precio))[0];
      if (base != null && barata) modelos[String(base)] = String(barata.id);
    } else planos.push(p);
  }
  const pausas = pausasDe(html, file);
  for (const crudo of planos) {
    if (crudo.id == null) continue;
    // Lo oculto se queda (sirve a quien ya pidió aviso de ese producto), pero SIN enlace ni precio:
    // el enlace ya no abre ese producto y el precio no es de hoy. `x` lo dice (25-dic-2026).
    const visible = trasPausa(crudo, pausas[crudo.id]);
    if (!visible) {
      if (crudo.linkML) items[String(crudo.id)] = { n: String(crudo.nombre || ''), i: String(crudo.img || crudo.imagen || ''), p: null, l: '', x: 1 };
      continue;
    }
    const p = visible;
    const honor = !p.linkML && ofertaHonor(p);
    const precio = precioVisible(p);
    // Sin enlace no hay nada que ofrecer: el producto está oculto de su propia página.
    if (!p.linkML && precio == null) continue;
    items[String(p.id)] = {
      n: String(p.nombre || ''),
      i: String(p.img || p.imagen || ''),
      p: precio,
      l: String(p.linkML || ''),
      // Solo lo vende HONOR: su enlace va aparte, porque `l` es siempre el de Mercado Libre.
      ...(honor ? { h: honor.link, ...(honor.tienda !== 'honor' ? { ht: honor.tienda } : {}) } : {}),
    };
  }

  const salida = { cat: clave, titulo: cat.titulo || clave, url, hist: historico || null, ...(Object.keys(modelos).length ? { modelos } : {}), items };
  if (aplicar) {
    fs.mkdirSync(SALIDA, { recursive: true });
    fs.writeFileSync(path.join(SALIDA, favKey + '.json'), JSON.stringify(salida) + '\n');
  }
  hechos.push({ favKey, n: Object.keys(items).length, hist: historico || '—' });
}

for (const h of hechos) console.log(`  ${h.favKey.padEnd(26)} ${String(h.n).padStart(4)} productos · histórico: ${h.hist}`);
console.log(`${aplicar ? 'Escritos' : 'Se escribirían'} ${hechos.length} archivos en assets/data/avisos/`);
if (saltadas.length) console.log(`Fuera (${saltadas.length}): ${saltadas.join(', ')}`);
