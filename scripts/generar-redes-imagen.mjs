/**
 * generar-redes-imagen.mjs — dibuja la imagen de cada oferta del día.
 *
 *   node scripts/generar-redes-imagen.mjs [--aplicar] [--id=of-…] [--rehacer]
 *                                         [--chrome=<ruta>] [--calidad=0.92]
 *
 * Toma las publicaciones de `scripts/redes-cola.json` que esperan imagen, pinta la
 * plantilla de `_redes-tarjeta.js` con los datos de la base y guarda un JPEG de
 * 1080×1350 en `assets/img/redes/auto/`. Con --aplicar las pasa a «lista».
 *
 * POR QUÉ ASÍ, que es la pregunta que vuelve: la tarjeta NO se le pide a un modelo
 * de imagen. Un modelo no escribe bien los números —«$864» sale «$8G4» cada tantas
 * veces— y un precio equivocado en un anuncio de afiliado es el peor error posible:
 * nadie lo descubre hasta que alguien hace clic y ve otra cosa. Aquí la cifra es la
 * de la base, carácter por carácter, y la foto es la del producto.
 *
 * SIN DEPENDENCIAS, también a propósito (el repo no tiene build step): el dibujo lo
 * hace el Chrome que ya trae el runner, con --screenshot, y el PNG se pasa a JPEG
 * en un canvas dentro del propio Chrome. Nada de sharp ni de ImageMagick, que en
 * Windows no está y en el runner podría irse en cualquier actualización de imagen.
 *
 * LA FOTO SE COMPRUEBA. Chrome dice en el DOM si la cargó (`--dump-dom` a la vez
 * que `--screenshot`); si no la cargó, la publicación se queda esperando en vez de
 * salir con el hueco vacío. Una oferta sin foto no se publica sola.
 *
 * LO QUE SUBA ALAN MANDA. Si en `assets/img/redes/` hay un archivo con el nombre de
 * esa oferta, este script no dibuja nada: esa imagen es suya y la respeta
 * `generar-redes-ofertas.mjs --revisar`. Por eso lo automático vive en la subcarpeta
 * `auto/`: así nunca se pisan.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tarjetaHTML, resumenHTML } from './_redes-tarjeta.js';
import { imagenInfo } from './_imagen-info.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COLA = path.join(RAIZ, 'scripts/redes-cola.json');
const DIR_MANUAL = path.join(RAIZ, 'assets/img/redes');
const DIR_AUTO = path.join(DIR_MANUAL, 'auto');
const SITIO = 'https://comparalo.mx';

const args = process.argv.slice(2);
const flag = (n, d = null) => {
  const a = args.find((x) => x.startsWith('--' + n + '='));
  return a ? a.slice(n.length + 3) : d;
};
const APLICAR = args.includes('--aplicar');
const REHACER = args.includes('--rehacer');
const SOLO = flag('id');
const CALIDAD = Number(flag('calidad', '0.92'));

const leer = (rel, def) => {
  try { return JSON.parse(fs.readFileSync(path.join(RAIZ, rel), 'utf8')); } catch { return def; }
};

/* ── Chrome ──────────────────────────────────────────────────────────────── */
function buscarChrome() {
  const puesto = flag('chrome') || process.env.CHROME || process.env.CHROME_PATH;
  if (puesto) return puesto;
  const candidatos = process.platform === 'win32'
    ? [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ]
    : [
      '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium-browser', '/usr/bin/chromium',
      '/opt/google/chrome/chrome',
    ];
  for (const c of candidatos) if (fs.existsSync(c)) return c;
  /* En el runner `google-chrome` está en el PATH aunque no en esas rutas. */
  for (const c of ['google-chrome', 'chromium-browser', 'chromium']) {
    try { execFileSync(c, ['--version'], { stdio: 'ignore' }); return c; } catch { /* siguiente */ }
  }
  return null;
}

function chrome(bin, extra, url) {
  return execFileSync(bin, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--force-device-scale-factor=1', '--disable-dev-shm-usage',
    ...extra, url,
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
}

/** Dibuja el HTML y devuelve el PNG, o null si la foto del producto no cargó. */
function pintar(bin, html, tmp) {
  const fHtml = path.join(tmp, 'tarjeta.html');
  const fPng = path.join(tmp, 'tarjeta.png');
  fs.writeFileSync(fHtml, html, 'utf8');
  const dom = chrome(bin, [
    '--window-size=1080,1350', '--virtual-time-budget=20000',
    '--screenshot=' + fPng, '--dump-dom',
  ], 'file:///' + fHtml.replace(/\\/g, '/'));
  /* El marcador se lee del nodo, no del texto suelto: la palabra 'FOTO-FALLA'
     también aparece dentro del <script> y buscarla a secas daría siempre falla. */
  const m = /<pre id="foto"[^>]*>([^<]*)<\/pre>/.exec(dom);
  const estado = m ? m[1].trim() : 'FOTO-PENDIENTE';
  if (!fs.existsSync(fPng)) return { error: 'Chrome no escribió la captura' };
  if (estado !== 'FOTO-OK') return { error: 'la foto del producto no cargó (' + estado + ')' };
  return { png: fPng };
}

/** Pasa el PNG a JPEG dentro del propio Chrome (canvas → toDataURL). */
function aJpeg(bin, png, tmp) {
  const fConv = path.join(tmp, 'conv.html');
  fs.writeFileSync(fConv, `<!DOCTYPE html><meta charset="utf-8"><body><pre id="o">-</pre><script>
var im=new Image();
im.onload=function(){
  var c=document.createElement('canvas');c.width=im.width;c.height=im.height;
  var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0);
  document.getElementById('o').textContent=c.toDataURL('image/jpeg',${CALIDAD});
};
im.src=${JSON.stringify(path.basename(png))};
</script></body>`, 'utf8');
  const dom = chrome(bin, ['--allow-file-access-from-files', '--virtual-time-budget=15000', '--dump-dom'],
    'file:///' + fConv.replace(/\\/g, '/'));
  const m = /data:image\/jpeg;base64,([A-Za-z0-9+/=]+)/.exec(dom);
  if (!m) return null;
  return Buffer.from(m[1], 'base64');
}

/* ── datos del producto ──────────────────────────────────────────────────── */
const datos = leer('scripts/centro-datos.json', { productos: [] });
const base = leer('scripts/merged-admin.json', {});

function producto(cat, id) {
  const p = (datos.productos || []).find((x) => x.cat === cat && String(x.id) === String(id));
  if (!p) return null;
  const b = (base[cat] || []).find((x) => String(x.id) === String(id));
  return { ...p, especs: (b && b.especs) || p.especs || null };
}

/* ── las publicaciones escritas en el Centro ─────────────────────────────── */
/* Una oferta del día nace en `espera_imagen` y por eso pasa por la plantilla. Una
   publicación escrita en el Centro nace en `lista` con la FOTO DEL PRODUCTO (la del
   catálogo de Mercado Libre), así que hasta el 23-dic-2026 no pasaba por aquí nunca
   y salía sin marca: sin logo, sin la mancha verde, sin «Bajó de precio» y sin
   «Síguenos» dentro de la imagen. Lo que decide si le toca tarjeta no es su estado
   sino DE QUIÉN ES LA IMAGEN: una foto que no está en comparalo.mx no la hemos
   maquetado nosotros. La que Alan elige en el Centro sí vive en el sitio
   (/assets/img/redes/…), así que esa no se toca, igual que la que sube a mano. */
const esNuestra = (u) => /^(https:\/\/comparalo\.mx)?\/assets\//.test(String(u || ''));

/* Último recurso para emparejar por foto: ML sirve la misma imagen en dos tamaños
   y el Centro guarda la grande (`D_NQ_NP_2X_…`) donde la base tiene la normal. */
const normFoto = (u) => String(u || '').replace('/D_NQ_NP_2X_', '/D_NQ_NP_');

/** De qué producto habla una publicación del Centro. Por el `#post=` de su enlace,
 *  que es el id de la PÁGINA y no siempre el de la base (por eso se prueban los dos),
 *  y si no, por la foto. Devuelve el id de la base, que es con el que busca
 *  `producto()`. */
function prodIdDelCentro(pub) {
  const lista = (datos.productos || []).filter((x) => x.cat === pub.cat);
  if (!lista.length) return null;
  const m = /[#&?]post=([^&#]+)/.exec(pub.link || '');
  if (m) {
    const ref = decodeURIComponent(m[1]);
    const q = lista.find((x) => String(x.idPagina) === ref) || lista.find((x) => String(x.id) === ref);
    if (q) return q.id;
  }
  /* Solo si no hay duda: dos productos con la misma foto no dicen cuál es. */
  const foto = normFoto(pub.imagen);
  const porFoto = foto ? lista.filter((x) => normFoto(x.imagen) === foto) : [];
  return porFoto.length === 1 ? porFoto[0].id : null;
}

/** Le pone a una publicación del Centro lo que la plantilla necesita. En memoria:
 *  si al final se dibuja, `guardar()` es quien escribe la cola. */
function prepararDelCentro(pub) {
  if (pub.estado === 'publicada' || pub.estado === 'cancelada') return false;
  if (pub._imgClave || pub.imagenAuto) return false;                 // ya es de las nuestras
  if (Array.isArray(pub._items) && pub._items.length) return false;  // es un resumen
  if (esNuestra(pub.imagen)) return false;                           // la imagen es suya
  if (pub.video) return false;                                       // un reel no es una tarjeta
  if (!pub.cat) return false;
  const pid = prodIdDelCentro(pub);
  if (pid == null) return false;
  const p = producto(pub.cat, pid);
  if (!p || typeof p.precioML !== 'number') return false;
  pub._prodId = pid;
  /* La clave es el id de la publicación y no `<cat>-<id>`: ese nombre ya es el de la
     tarjeta de la oferta del día del mismo producto, y se pisarían. */
  pub._imgClave = pub.id;
  pub._pct = (typeof p.precioMLAntes === 'number' && p.precioMLAntes > p.precioML)
    ? Math.round((1 - p.precioML / p.precioMLAntes) * 100)
    : null;
  /* Una publicación del Centro no siempre anuncia una bajada (una guía de compra no
     lo es), y la tarjeta no puede gritar «Bajó de precio» si no bajó nada. */
  pub._gancho = pub._pct ? 'Bajó de precio' : 'Precio de hoy';
  pub._delCentro = true;
  return true;
}

/** ¿Alan ya subió una imagen con ese nombre? Entonces aquí no se dibuja nada. */
function imagenManual(clave) {
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
    const f = path.join(DIR_MANUAL, clave + '.' + ext);
    if (fs.existsSync(f)) return clave + '.' + ext;
  }
  return null;
}

/* ── corrida ─────────────────────────────────────────────────────────────── */
const cola = leer('scripts/redes-cola.json', null);
if (!cola || !Array.isArray(cola.publicaciones)) {
  console.log('No hay cola (scripts/redes-cola.json). Nada que dibujar.');
  process.exit(0);
}

/* Antes de elegir: a las del Centro se les resuelve el producto, porque es eso lo
   que las hace dibujables (y lo que les pone `_imgClave`, que el filtro exige). */
for (const p of cola.publicaciones) prepararDelCentro(p);

const pend = cola.publicaciones.filter((p) => {
  if (SOLO) return p.id === SOLO;
  if (p.estado === 'publicada' || p.estado === 'cancelada') return false;
  if (!p._imgClave) return false;
  if (p.imagenAuto && !REHACER) return false;
  /* --rehacer vuelve a dibujar también las que ya están listas con imagen
     automática: es lo que hace falta al cambiar la plantilla. Lo que subiste tú no
     se toca nunca (lo filtra `imagenManual` más abajo). */
  /* Una del Centro está en 'lista' desde que se guardó —nadie la puso a esperar—,
     así que entra por ser suya y no por su estado. Dibujarla no la publica antes ni
     después: la pasada de `redes-cola.yml` dibuja y luego publica, en ese orden. */
  if (p._delCentro) return true;
  return p.estado === 'espera_imagen' || (REHACER && p.estado === 'lista' && p.imagenAuto);
});

if (!pend.length) { console.log('Nada que dibujar: ninguna publicación espera imagen.'); process.exit(0); }

const bin = buscarChrome();
if (!bin) {
  console.error('No encontré Chrome. Pásalo con --chrome=<ruta> o la variable CHROME.');
  process.exit(1);
}

const logo = 'data:image/png;base64,' + fs.readFileSync(path.join(RAIZ, 'logopng.png')).toString('base64');
const mlIcono = 'data:image/png;base64,' + fs.readFileSync(path.join(RAIZ, 'logomercado-ic.png')).toString('base64');
fs.mkdirSync(DIR_AUTO, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-redes-'));

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaEnLetra = (iso) => {
  const t = String(iso || '');
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? Number(t.slice(8, 10)) + ' de ' + MESES[Number(t.slice(5, 7)) - 1] : '';
};

let hechas = 0; const fallos = [];

/** Guarda el JPEG y, con --aplicar, deja la publicación lista. */
function guardar(pub, jpg, etq) {
  const destino = path.join(DIR_AUTO, pub._imgClave + '.jpg');
  fs.writeFileSync(destino, jpg);
  const info = imagenInfo(destino, path.basename(destino));
  if (!info.ok) {
    fs.unlinkSync(destino);
    fallos.push([etq, 'la imagen no cumple lo de Instagram: ' + info.motivos.join('; ')]);
    return false;
  }
  console.log('  ✓ ' + etq + ' → auto/' + pub._imgClave + '.jpg (' + info.ancho + '×' + info.alto +
    ', ' + Math.round(info.bytes / 1024) + ' KB)');
  if (APLICAR) {
    pub.imagen = SITIO + '/assets/img/redes/auto/' + pub._imgClave + '.jpg';
    pub.imagenPropia = false;
    pub.imagenAuto = true;
    pub.estado = 'lista';
  }
  return true;
}
for (const pub of pend) {
  const etq = pub.id;
  const suya = imagenManual(pub._imgClave);
  if (suya) { console.log('  · ' + etq + ': ya subiste ' + suya + ', no dibujo nada'); continue; }

  /* El resumen del día es otra tarjeta: cinco filas en vez de un producto. Lleva
     sus datos dentro (`_items`), y aquí solo se le pone la foto de cada uno. */
  let html;
  if (Array.isArray(pub._items) && pub._items.length) {
    const items = [];
    for (const it of pub._items) {
      const q = producto(it.cat, it.id);
      if (!q || !q.imagen) { items.length = 0; break; }
      items.push({ ...it, foto: q.imagen });
    }
    if (!items.length) { fallos.push([etq, 'a algún producto del resumen le falta la foto']); continue; }
    const desde = pub._resumenDesde || 1;
    html = resumenHTML({
      items, fecha: fechaEnLetra(pub.programada), logo, mlIcono, desde,
      gancho: desde > 1 ? 'Y ' + items.length + ' más hoy' : 'Lo que bajó hoy',
    });
    const r0 = pintar(bin, html, tmp);
    if (r0.error) { fallos.push([etq, r0.error]); continue; }
    const jpg0 = aJpeg(bin, r0.png, tmp);
    if (!jpg0) { fallos.push([etq, 'no se pudo pasar a JPEG']); continue; }
    if (!guardar(pub, jpg0, etq)) continue;
    hechas++;
    continue;
  }

  const p = producto(pub.cat, pub._prodId);
  if (!p) { fallos.push([etq, 'el producto ya no está en la base']); continue; }
  if (!p.imagen) { fallos.push([etq, 'el producto no tiene foto']); continue; }

  html = tarjetaHTML({
    nombre: pub.titulo || p.nombre,
    precio: p.precioML,
    antes: p.precioMLAntes,
    pct: pub._pct,
    foto: p.imagen,
    categoria: p.catTitulo || pub.cat,
    especs: p.especs,
    gancho: pub._gancho || undefined,
    logo, mlIcono,
  });

  const r = pintar(bin, html, tmp);
  if (r.error) { fallos.push([etq, r.error]); continue; }
  const jpg = aJpeg(bin, r.png, tmp);
  if (!jpg) { fallos.push([etq, 'no se pudo pasar a JPEG']); continue; }
  if (!guardar(pub, jpg, etq)) continue;
  hechas++;
}

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* da igual */ }

if (APLICAR && hechas) {
  cola.actualizado = new Date().toISOString();
  /* Con dos espacios, como la escriben `redes-cola-guardar.mjs` y la corrida de
     ofertas: con uno, aplicar una sola imagen reindentaba el archivo entero y el
     commit salía con 400 líneas cambiadas para un cambio de dos. */
  fs.writeFileSync(COLA, JSON.stringify(cola, null, 2) + '\n', 'utf8');
}

console.log('\nDibujadas ' + hechas + ' de ' + pend.length +
  (fallos.length ? ' · ' + fallos.length + ' sin imagen' : '') +
  (APLICAR ? '' : ' · revisión: agrega --aplicar para pasarlas a «lista»'));
for (const [id, por] of fallos) console.log('  ⚠ ' + id + ': ' + por);
/* Un fallo NO tumba la corrida: la publicación se queda esperando y se vuelve a
   intentar en la siguiente pasada. Lo que no puede pasar es que salga a medias. */
