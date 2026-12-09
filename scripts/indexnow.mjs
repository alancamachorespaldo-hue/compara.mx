#!/usr/bin/env node
/**
 * indexnow.mjs — le avisa a Bing (y a los demás buscadores de IndexNow) qué URLs cambiaron.
 *
 * Por qué existe: el sitio reescribe precios TODOS los días a las 6:00 y hasta hoy no se lo
 * decía a nadie. Esperar a que el buscador vuelva a pasar por su cuenta puede tardar semanas,
 * así que el sitio se anunciaba con precios que en el índice estaban viejos. IndexNow es un
 * empujón: un POST con la lista de URLs que cambiaron. Importa el doble porque el índice de
 * Bing es del que bebe la búsqueda de ChatGPT, que hoy es el 93% del tráfico del sitio
 * (851 sesiones de 915 en los 28 días hasta el 2-dic-2026, contra 1 de Google).
 *
 * Qué URLs manda: las páginas que de verdad cambiaron en los commits del rango, cruzadas
 * contra sitemap.xml. El sitemap es la lista de lo indexable, así que una redirección vieja
 * de la raíz, un .html que nadie enlaza o /celulares/comparar/ (bloqueado en robots.txt) no se
 * mandan nunca. Mandar una URL que no queremos indexada es gastar cuota y pedirle al buscador
 * justo lo contrario de lo que dice robots.txt.
 *
 *   node scripts/indexnow.mjs [--desde=<ref>] [--hasta=<ref>] [--todas] [--urls=a,b]
 *                             [--aplicar] [--tope=10000]
 *
 *   --desde   ref de git con la que comparar (por defecto HEAD~1). Las páginas cambiadas
 *             entre esa ref y --hasta (por defecto HEAD) son las que se mandan.
 *   --todas   manda el sitemap entero. Para la primera vez o tras un rediseño; no a diario.
 *   --urls    lista a mano, separada por comas (rutas o URLs completas).
 *   --aplicar sin esto no manda nada: imprime lo que mandaría.
 *
 * Nunca tumba la corrida: si IndexNow responde mal o no responde, lo dice y sale con 0. Un
 * aviso perdido se arregla solo mañana; una corrida de precios caída, no.
 *
 * La llave va en texto plano a propósito: IndexNow la valida pidiendo https://comparalo.mx/
 * <llave>.txt, o sea que es pública por diseño. Lo que demuestra que el sitio es nuestro es
 * poder publicar ese archivo, no que la llave sea secreta.
 *
 * Reporte: scripts/indexnow-report.json.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const SITEMAP = path.join(RAIZ, 'sitemap.xml');
const REPORTE = path.join(DIR, 'indexnow-report.json');

const HOST = 'comparalo.mx';
const BASE = `https://${HOST}`;
// Rotada el 9-dic-2026: Bing cacheó en negativo el fallo de validación de la llave anterior
// (207b98a8…, creada el 2-dic) y devolvía 403 UserForbiddedToAccessSite aunque el archivo .txt
// se sirviera 200; la única salida es una llave nueva. Para cambiarla: nueva cadena hexadecimal
// de 8 a 128 caracteres, este valor y el nombre Y el contenido del archivo <llave>.txt de la
// raíz, los tres a la vez.
const LLAVE = 'cc92a711c286339ecea1878cac14773a';
const ARCHIVO_LLAVE = path.join(RAIZ, `${LLAVE}.txt`);
// api.indexnow.org reparte el aviso entre Bing, Yandex, Seznam y Naver. Un solo POST.
const ENDPOINT = 'https://api.indexnow.org/IndexNow';
const TOPE_PROTOCOLO = 10000; // máximo de URLs por POST que admite IndexNow

const args = process.argv.slice(2);
const val = (n, def) => args.find(a => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=') ?? def;
const APLICAR = args.includes('--aplicar');
const TODAS = args.includes('--todas');
const DESDE = val('desde', 'HEAD~1');
const HASTA = val('hasta', 'HEAD');
const URLS_MANUAL = val('urls', '');
const TOPE = Math.min(Number(val('tope', TOPE_PROTOCOLO)) || TOPE_PROTOCOLO, TOPE_PROTOCOLO);

const salir = (msg, codigo = 0) => { console.log(msg); process.exit(codigo); };

/* ── la lista de lo indexable ────────────────────────────────────────────── */
// sitemap.xml manda. Lo que no está ahí no se anuncia, pase lo que pase en el diff.
const indexables = new Set(
  [...readFileSync(SITEMAP, 'utf8').matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m => m[1])
);
if (!indexables.size) salir('⛔ sitemap.xml no trae ni una <loc>; no mando nada.', 1);

/** La URL pública de un archivo del repo, o null si ese archivo no es una página indexable. */
function urlDe(archivo) {
  const rel = archivo.replace(/\\/g, '/');
  if (!rel.endsWith('.html')) return null;
  // index.html → la carpeta con barra final; es la única forma que enlaza el sitio.
  // Un .html suelto (las redirecciones de la raíz) no es una página: se cae solo en el cruce
  // con el sitemap, pero lo descartamos aquí para no mirarlo siquiera.
  if (!rel.endsWith('index.html')) return null;
  const ruta = rel.slice(0, -'index.html'.length);
  const url = `${BASE}/${ruta}`.replace(/\/{2,}$/, '/');
  return indexables.has(url) ? url : null;
}

/* ── qué URLs mandar ─────────────────────────────────────────────────────── */
let urls = [];
let origen = '';

if (URLS_MANUAL) {
  origen = 'lista a mano';
  urls = URLS_MANUAL.split(',').map(u => u.trim()).filter(Boolean)
    .map(u => (u.startsWith('http') ? u : `${BASE}${u.startsWith('/') ? '' : '/'}${u}`))
    .filter(u => {
      if (indexables.has(u)) return true;
      console.log(`  · fuera (no está en sitemap.xml): ${u}`);
      return false;
    });
} else if (TODAS) {
  origen = 'sitemap completo';
  urls = [...indexables];
} else {
  origen = `cambios entre ${DESDE} y ${HASTA}`;
  let cambiados = [];
  try {
    cambiados = execFileSync('git', ['diff', '--name-only', `${DESDE}`, `${HASTA}`], {
      cwd: RAIZ, encoding: 'utf8',
    }).split('\n').map(s => s.trim()).filter(Boolean);
  } catch (e) {
    salir(`⚠️  No pude leer el diff de git (${DESDE}..${HASTA}): ${e.message}\nNo mando nada.`);
  }
  urls = [...new Set(cambiados.map(urlDe).filter(Boolean))];
}

if (!urls.length) salir(`IndexNow — ${origen}: ninguna página indexable cambió. No mando nada.`);

let recortadas = 0;
if (urls.length > TOPE) { recortadas = urls.length - TOPE; urls = urls.slice(0, TOPE); }

console.log(`IndexNow — ${origen}: ${urls.length} URL(s)${recortadas ? ` (recortadas ${recortadas} por el tope)` : ''}`);
for (const u of urls.slice(0, 20)) console.log(`  · ${u}`);
if (urls.length > 20) console.log(`  … y ${urls.length - 20} más`);

/* ── el archivo de la llave tiene que estar publicado ────────────────────── */
// IndexNow rechaza el envío entero (403) si no puede leer https://comparalo.mx/<llave>.txt y
// ver dentro la misma llave. Es el fallo clásico y es silencioso desde fuera, así que se
// comprueba aquí antes de gastar el POST.
if (!existsSync(ARCHIVO_LLAVE)) {
  salir(`⛔ Falta ${LLAVE}.txt en la raíz del repo. Sin ese archivo publicado IndexNow rechaza todo. No mando nada.`, 1);
}
if (readFileSync(ARCHIVO_LLAVE, 'utf8').trim() !== LLAVE) {
  salir(`⛔ ${LLAVE}.txt no contiene la llave. No mando nada.`, 1);
}

const reporte = {
  fecha: new Date().toISOString(),
  origen, desde: DESDE, hasta: HASTA,
  urls, total: urls.length, recortadas,
  aplicado: APLICAR,
};

if (!APLICAR) {
  console.log('\n(en seco: no se mandó nada; agrega --aplicar)');
  writeFileSync(REPORTE, JSON.stringify(reporte, null, 2));
  process.exit(0);
}

/* ── el aviso ────────────────────────────────────────────────────────────── */
const cuerpo = {
  host: HOST,
  key: LLAVE,
  keyLocation: `${BASE}/${LLAVE}.txt`,
  urlList: urls,
};

try {
  const r = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(30000),
  });
  reporte.status = r.status;
  // 200 aceptado · 202 aceptado, llave por verificar · 400 cuerpo mal · 403 llave no válida
  // · 422 las URLs no son de este host · 429 demasiados avisos
  const explica = {
    200: 'aceptado',
    202: 'aceptado; la llave queda por verificar',
    400: 'el cuerpo del POST está mal formado',
    403: `no pudo validar la llave (¿está publicado ${BASE}/${LLAVE}.txt?)`,
    422: 'alguna URL no es de este host',
    429: 'demasiados avisos seguidos',
  }[r.status] || 'respuesta inesperada';
  reporte.respuesta = explica;
  if (r.ok) {
    console.log(`\n✅ IndexNow ${r.status}: ${explica} — ${urls.length} URL(s).`);
  } else {
    // A propósito no se falla: un aviso perdido se arregla en la corrida de mañana.
    console.log(`\n⚠️  IndexNow ${r.status}: ${explica}. No se reintenta; mañana se vuelve a avisar.`);
  }
} catch (e) {
  reporte.error = String(e.message || e);
  console.log(`\n⚠️  No se pudo avisar a IndexNow: ${reporte.error}. Mañana se vuelve a intentar.`);
}

writeFileSync(REPORTE, JSON.stringify(reporte, null, 2));
