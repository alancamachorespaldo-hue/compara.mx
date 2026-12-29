#!/usr/bin/env node
/**
 * generar-miniaturas.mjs — miniaturas empotradas para el Centro de Control.
 *
 * Por qué existe: el artifact corre con una CSP que bloquea TODA imagen externa
 * (solo deja scripts de unos pocos CDNs). Las URLs de http2.mlstatic.com y de
 * m.media-amazon.com que guarda merged-admin.json son correctas —se abren en el
 * navegador— pero dentro del Centro nunca cargan y las tarjetas salen vacías.
 * La única forma de que se vean es mandar los bytes con el artifact, así que
 * aquí se bajan en tamaño miniatura y se guardan como data: URI.
 *
 * Mercado Libre sirve la misma foto en varios tamaños cambiando la letra final
 * (…-F.jpg es la grande, 150 KB; …-I.webp son 90 px y ~1.3 KB) y Amazon con el
 * modificador _AC_SX90_. Bajar la grande y encogerla aquí haría falta sharp, que
 * no está instalado y no se va a instalar: el repo es HTML/CSS/JS puro.
 *
 * Salida: scripts/centro-imagenes.json  { "<categoria>:<id>": "data:image/webp;base64,…" }
 * Se publica al lado del Centro como imagenes.json.
 *
 *   node scripts/generar-miniaturas.mjs [--categoria=a,b] [--forzar] [--concurrencia=8]
 *
 * Es incremental: lo que ya está en el JSON no se vuelve a bajar salvo --forzar
 * o que la URL de origen del producto haya cambiado.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.join(DIR, 'merged-admin.json');
const SALIDA = path.join(DIR, 'centro-imagenes.json');
const MAX_BYTES = 80 * 1024; // una miniatura que pesa más que esto no es miniatura

const args = process.argv.slice(2);
const flag = (n) => args.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=');
const FORZAR = args.includes('--forzar');
const CONC = Number(flag('concurrencia') || 8);
const CATS = flag('categoria')?.split(',').map((s) => s.trim()).filter(Boolean) || null;
/* Cuántas fichas de la BANDEJA de cada categoría llevan miniatura (0 = todas). Existe desde que
   el descubrimiento cubre 26 categorías (27-nov-2026): la bandeja pasó de ~800 fichas a ~4,000, y
   con una miniatura de ~3 KB cada una este archivo se iba a 16 MB —el límite de lo que se puede
   publicar al lado del Centro, y 16 MB que el navegador se baja al abrir el Gestor—. La bandeja
   viene ordenada por lo que más vale la pena mirar (primero el ranking de más vendidos, después
   la posición en los resultados), así que las primeras de cada categoría son justo las que uno
   abre. Las de más atrás salen sin foto hasta que se suba el tope. */
const TOPE_BANDEJA = flag('tope-bandeja') != null ? Number(flag('tope-bandeja')) : 60;

/** URL de la versión miniatura de la misma foto. */
export function urlMiniatura(url) {
  if (!url || !/^https?:\/\//.test(url)) return null;
  if (/mlstatic\.com/.test(url)) {
    // …-F.jpg | …-O.webp | …-V.jpg  →  …-I.webp (90 px)
    const m = url.match(/^(.*)-[A-Z]\.(jpg|jpeg|png|webp)(\?.*)?$/i);
    return m ? `${m[1]}-I.webp` : url;
  }
  if (/media-amazon\.com/.test(url)) {
    // …/I/71ffz3rS1UL._AC_SX679_.jpg  →  …/I/71ffz3rS1UL._AC_SX90_.jpg
    const m = url.match(/^(.*\/I\/[^.]+)\.(?:.*\.)?(jpg|jpeg|png|webp)(\?.*)?$/i);
    return m ? `${m[1]}._AC_SX90_.${m[2]}` : url;
  }
  if (/honorfile\.com/.test(url)) {
    // El feed de HONOR sirve la foto en /800_800_<hash>mp.jpg. El ÚNICO tamaño chico que honorfile
    // devuelve de verdad es 100_100 (~12 KB, imagen); cualquier otro (160, 180, 200…) responde 200
    // con una página HTML, que bajar() rechaza, y la original de 800 px (~0.6 MB) no cabe en
    // MAX_BYTES. Así que se pide 100_100 explícito.
    return url.replace(/\/\d+_\d+_/, '/100_100_');
  }
  return url;
}

async function bajar(url) {
  const r = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; comparalo-mx/1.0)', accept: 'image/webp,image/*' },
    redirect: 'follow',
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const tipo = (r.headers.get('content-type') || 'image/webp').split(';')[0].trim();
  if (!tipo.startsWith('image/')) throw new Error(`no es imagen (${tipo})`);
  return { buf, tipo };
}

async function miniatura(url) {
  const mini = urlMiniatura(url);
  for (const u of mini && mini !== url ? [mini, url] : [url]) {
    try {
      const { buf, tipo } = await bajar(u);
      if (buf.length > MAX_BYTES) continue; // la grande no entra: seguimos al siguiente intento
      return `data:${tipo};base64,${buf.toString('base64')}`;
    } catch { /* probamos la siguiente */ }
  }
  return null;
}

const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
const previo = fs.existsSync(SALIDA) ? JSON.parse(fs.readFileSync(SALIDA, 'utf8')) : {};
// De qué URL salió cada miniatura. Va en un archivo APARTE (29-dic-2026): solo le sirve a este script,
// y dentro de imagenes.json eran ~650 KB que el Centro se bajaba para tirarlos.
const FUENTES = path.join(DIR, 'centro-imagenes-fuentes.json');
const fuentes = previo.__fuentes || (fs.existsSync(FUENTES) ? JSON.parse(fs.readFileSync(FUENTES, 'utf8')) : {});
const imagenes = { ...previo };
// Las repetidas se guardan una sola vez (ver el final): aquí se vuelven a abrir.
for (const k of Object.keys(imagenes)) if (typeof imagenes[k] === 'string' && imagenes[k][0] === '=') imagenes[k] = imagenes[imagenes[k].slice(1)];
delete imagenes.__fuentes;

const pendientes = [];
const vigentes = new Set();
for (const [cat, lista] of Object.entries(base)) {
  if (!Array.isArray(lista)) continue;
  if (CATS && !CATS.includes(cat)) {
    for (const p of lista) vigentes.add(`${cat}:${p.id}`); // no se tocan las de otras categorías
    continue;
  }
  for (const p of lista) {
    const k = `${cat}:${p.id}`;
    vigentes.add(k);
    if (!p.imagen) continue;
    const yaEsta = imagenes[k] && fuentes[k] === p.imagen && !FORZAR;
    if (yaEsta) continue;
    pendientes.push({ k, url: p.imagen });
  }
}
// La bandeja de productos nuevos: sus fotos viven en ML y la CSP del artifact las bloquea
// igual que las de la base, así que el Gestor enseñaría tarjetas vacías justo donde hay que
// decidir si un producto entra al sitio. Se guardan con la clave `bandeja:<ID de catálogo>`,
// que es como las pide el Centro, y se van solas cuando el producto sale de la bandeja.
const BANDEJA = path.join(DIR, 'bandeja-nuevos.json');
if (fs.existsSync(BANDEJA)) {
  const b = JSON.parse(fs.readFileSync(BANDEJA, 'utf8'));
  for (const [cat, info] of Object.entries(b.categorias || {})) {
    if (CATS && !CATS.includes(cat)) {
      for (const p of info.productos || []) vigentes.add(`bandeja:${p.id}`);
      continue;
    }
    let n = 0;
    for (const p of info.productos || []) {
      if (p.estado !== 'new_unpublished' && p.estado !== 'revisar') continue;
      const k = `bandeja:${p.id}`;
      // Pasado el tope se dan por vigentes (para no borrar la miniatura de una que ya la tenga)
      // pero no se piden nuevas.
      vigentes.add(k);
      if (TOPE_BANDEJA > 0 && ++n > TOPE_BANDEJA) continue;
      if (!p.imagen) continue;
      if (imagenes[k] && fuentes[k] === p.imagen && !FORZAR) continue;
      pendientes.push({ k, url: p.imagen });
    }
  }
}

// HONOR: las fotos del feed (honorfile.com) para el panel HONOR del Centro. Clave `honor:<id>`,
// que es como las pide el panel. La CSP del artifact bloquea la imagen externa igual que las de ML,
// así que sin esto el panel enseñaba las fichas sin foto justo donde hay que decidir qué publicar.
const HONOR_MINI = path.join(DIR, 'centro-honor.json');
if (!CATS && fs.existsSync(HONOR_MINI)) {
  const h = JSON.parse(fs.readFileSync(HONOR_MINI, 'utf8'));
  for (const p of h.productos || []) {
    if (p.tipo !== 'producto') continue;
    const k = `honor:${p.id}`;
    vigentes.add(k);
    if (!p.imagen) continue;
    if (imagenes[k] && fuentes[k] === p.imagen && !FORZAR) continue;
    pendientes.push({ k, url: p.imagen });
  }
} else {
  // En una corrida por categoría (o sin el archivo) no se tocan: se conservan las que ya estén.
  for (const k of Object.keys(imagenes)) if (k.startsWith('honor:')) vigentes.add(k);
}

// Lo capturado a mano en «Captura Amazon» (del botón «Exportar JSON» del Centro). Vive en el
// navegador de Alan, no en el repo, así que no hay de dónde sacarlo salvo el archivo que él
// exporte: `--captura=<archivo.json>`. Clave `captura:<ASIN>`. Sin la bandera no se toca
// ninguna de estas —no sabemos cuáles siguen capturadas— y sin ellas el Centro enseñaría la
// ficha sin foto justo cuando hay que decidir si el producto entra a una guía.
const CAPTURA = flag('captura');
if (CAPTURA) {
  const ruta = path.isAbsolute(CAPTURA) ? CAPTURA : path.join(process.cwd(), CAPTURA);
  const c = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  const lista = Array.isArray(c) ? c : (c.products || c.productos || []);
  for (const p of lista) {
    const asin = p.asin || p.ASIN;
    const url = p.image_url || p.imagen;
    if (!asin) continue;
    const k = `captura:${asin}`;
    vigentes.add(k);
    if (!url) continue;
    if (imagenes[k] && fuentes[k] === url && !FORZAR) continue;
    pendientes.push({ k, url });
  }
} else {
  for (const k of Object.keys(imagenes)) if (k.startsWith('captura:')) vigentes.add(k);
}

// un producto borrado de la base se lleva su miniatura
for (const k of Object.keys(imagenes)) if (!vigentes.has(k)) { delete imagenes[k]; delete fuentes[k]; }

console.log(`Miniaturas: ${pendientes.length} por bajar · ${Object.keys(imagenes).length} ya guardadas`);

let ok = 0, fallo = 0, hechos = 0;
async function worker(cola) {
  for (;;) {
    const t = cola.pop();
    if (!t) return;
    const d = await miniatura(t.url);
    if (d) { imagenes[t.k] = d; fuentes[t.k] = t.url; ok++; } else { delete imagenes[t.k]; delete fuentes[t.k]; fallo++; }
    if (++hechos % 100 === 0) console.log(`  ${hechos}/${pendientes.length}…`);
  }
}
const cola = pendientes.slice().reverse();
await Promise.all(Array.from({ length: Math.max(1, CONC) }, () => worker(cola)));

fs.writeFileSync(FUENTES, JSON.stringify(fuentes));
// La misma foto sirve a varios productos (tallas, colores, base y bandeja): va una vez y las demás
// llevan `=<clave de la primera>`, que el Centro resuelve en `pedirImgs`.
const primera = new Map();
const salida = {};
for (const [k, v] of Object.entries(imagenes)) {
  if (primera.has(v)) salida[k] = '=' + primera.get(v);
  else { primera.set(v, k); salida[k] = v; }
}
fs.writeFileSync(SALIDA, JSON.stringify(salida));
const mb = (fs.statSync(SALIDA).size / 1048576).toFixed(2);
console.log(`\n${ok} bajadas · ${fallo} sin imagen · ${Object.keys(imagenes).length} en total`);
console.log(`scripts/centro-imagenes.json — ${mb} MB`);
/* AL CENTRO VAN EN PARTES (29-dic-2026). Un solo archivo de 12 MB no se podía subir con la red lenta y
   ya rozaba el tope del artifact. `centro-imagenes.json` sigue siendo la copia entera de trabajo;
   lo que se publica es la carpeta: `indice.json` como `imagenes.json` y `N.json` como `imagenes-N.json`. */
const PARTES = path.join(DIR, 'centro-imagenes');
fs.mkdirSync(PARTES, { recursive: true });
for (const f of fs.readdirSync(PARTES)) if (/^(\d+|indice)\.json$/.test(f)) fs.unlinkSync(path.join(PARTES, f));
const partes = [{}];
let pesa = 0;
for (const [k, v] of Object.entries(salida)) {
  if (pesa > 3 * 1048576) { partes.push({}); pesa = 0; }
  partes[partes.length - 1][k] = v;
  pesa += k.length + v.length + 6;
}
partes.forEach((p, i) => fs.writeFileSync(path.join(PARTES, `${i + 1}.json`), JSON.stringify(p)));
fs.writeFileSync(path.join(PARTES, 'indice.json'), JSON.stringify({ _partes: partes.length }));
console.log(`${partes.length} partes en scripts/centro-imagenes/ (indice.json → imagenes.json, N.json → imagenes-N.json)`);
