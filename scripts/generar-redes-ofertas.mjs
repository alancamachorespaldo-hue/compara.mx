#!/usr/bin/env node
/**
 * generar-redes-ofertas.mjs — las publicaciones de las ofertas del día, solas.
 *
 *   node scripts/generar-redes-ofertas.mjs [--aplicar] [--tope=6] [--min-pct=5]
 *        [--dias-repetir=14] [--revisar]
 *
 * Corre dentro de `precios-por-link.yml`, después de `generar-bajadas.js`: toma lo que
 * BAJÓ HOY, se queda con las mayores rebajas (una por categoría, para que seis posts no
 * sean seis videojuegos) y escribe la publicación en `scripts/redes-cola.json`, de donde
 * la saca `redes-cola.yml` a lo largo del día.
 *
 * ── LA REGLA QUE DECIDIÓ ALAN (23-dic-2026) ────────────────────────────────────────────
 * Hasta hoy nada salía sin que él lo dijera. Las ofertas del día son la excepción, y es
 * una excepción con condición: **sale sola la que lleva una imagen suya**. Una oferta sin
 * su imagen se queda en `espera_imagen` y no la publica nadie. Así que subir la imagen a
 * `assets/img/redes/` ES el visto bueno, y no hace falta ningún otro paso.
 *
 * Cómo se reconoce su imagen: el NOMBRE del archivo tiene que llevar **categoría e id**
 * (`cafeteras-56.jpg`, o `oferta-cafeteras-56-navidad.jpg`). Con el id a secas no bastaba y
 * el primer ensayo lo enseñó: los ids se repiten entre categorías —ese día había una oferta
 * de `streaming` con id 56 y otra de `cafeteras` con id 56—, así que `56.jpg` habría servido
 * para las dos y una estaría anunciando el producto equivocado, que es justo el error que no
 * se puede cometer con un enlace de afiliado. Tampoco se adivina por categoría sola ni por
 * fecha, por lo mismo: dos ofertas de cafeteras el mismo día se llevarían la misma foto.
 *
 * `--revisar` no crea nada: vuelve a mirar la carpeta por si subió la imagen de algo que
 * estaba esperando, y lo pasa a `lista`. Es lo que cierra el círculo —él no puede tener la
 * imagen lista a las 6 de la mañana, porque hasta esa hora no se sabe qué bajó— y por eso
 * corre en CADA pasada de `redes-cola.yml`, no solo en la de precios.
 *
 * Lo que NO hace, a propósito:
 * · no publica (eso es `publicar-redes.mjs`, con sus candados y su tope de Meta);
 * · no toca `merged-admin.json` ni ninguna página;
 * · no inventa un precio ni un porcentaje: todo sale de `bajadas.json`, que es lo mismo
 *   que ya anuncia la propia categoría.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIAS } from './categorias.js';
import { nombresDe } from './_nombres.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const args = process.argv.slice(2);
const op = (n, d) => {
  const a = args.find((x) => x.startsWith('--' + n + '='));
  return a ? Number(a.split('=')[1]) : d;
};
const APLICAR = args.includes('--aplicar');
const REVISAR = args.includes('--revisar');
const TOPE = op('tope', 6);
const MIN_PCT = op('min-pct', 5);
const DIAS_REPETIR = op('dias-repetir', 14);
const DIAS_VIGENCIA = op('dias-vigencia', 3);   // una oferta sin imagen no espera más que esto

const SITIO = 'https://comparalo.mx';
const USUARIO = '@comparalo.mx';          // el mismo en Facebook y en Instagram
const DIR_IMG = 'assets/img/redes';
const COLA = path.join(RAIZ, 'scripts', 'redes-cola.json');

const leer = (p, d = null) => { try { return JSON.parse(fs.readFileSync(path.join(RAIZ, p), 'utf8')); } catch { return d; } };
/* el día en hora de México: Actions corre en UTC y a las 18:00 de México allá ya es mañana */
const hoyMx = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const HOY = hoyMx();
const pesos = (n) => '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 0 });

/* ── la cola ───────────────────────────────────────────────────────────────── */
function leerCola() {
  const c = leer('scripts/redes-cola.json', null);
  if (!c) return { envoltorio: { generado: new Date().toISOString() }, lista: [] };
  if (Array.isArray(c)) return { envoltorio: null, lista: c };
  return { envoltorio: c, lista: Array.isArray(c.publicaciones) ? c.publicaciones : [] };
}
function guardarCola(envoltorio, lista) {
  if (!APLICAR) return;
  const salida = envoltorio
    ? Object.assign({}, envoltorio, { actualizado: new Date().toISOString(), publicaciones: lista })
    : lista;
  fs.writeFileSync(COLA, JSON.stringify(salida, null, 2) + '\n');
}

/* ── la imagen de Alan ─────────────────────────────────────────────────────── */
/* Se indexa la carpeta una vez. El id tiene que aparecer en el nombre con límites
   (un guion, un punto o el principio/final), para que `56` no case con `560`. */
function imagenesPropias() {
  let fs2 = [];
  try { fs2 = fs.readdirSync(path.join(RAIZ, DIR_IMG)); } catch { return []; }
  return fs2.filter((f) => /\.jpe?g$/i.test(f));
}
function suImagen(archivos, clave) {
  const esc = String(clave).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('(^|[^a-z0-9])' + esc + '([^a-z0-9]|$)', 'i');
  const hit = archivos.find((f) => re.test(f.replace(/\.jpe?g$/i, '')));
  return hit ? SITIO + '/' + DIR_IMG + '/' + hit : null;
}

/* ── el texto ──────────────────────────────────────────────────────────────── */
/* Mismo tono que las plantillas del Centro. `#Publicidad` va siempre —es publicidad
   de afiliado y `publicar-redes.mjs` rechaza el post que no la traiga— y el «Síguenos»
   también, porque un post que no dice dónde seguirte no gana seguidores. */
const HASH = ['#Publicidad', '#comparalomx', '#ofertasMexico', '#mercadolibre', '#ofertas'];
function textos(o) {
  const cab = '📉 Bajó de precio\n\n' + o.nombre + '\n' +
    pesos(o.ahora) + ' en Mercado Libre · antes ' + pesos(o.antes) + ' (−' + o.pct + '%)';
  const cuerpo = '\n\nLo tenemos comparado contra ' + (o.plural ? 'las demás ' + o.plural : 'los demás modelos') +
    ': precio de hoy, características e historial de 30 días para saber si de verdad está barato.';
  return {
    /* En Facebook el enlace sí se puede tocar, así que va entero y con su UTM */
    texto: cab + cuerpo + '\n\n' + o.link + '\n\nSíguenos en ' + USUARIO + '\n\n#Publicidad',
    /* En Instagram el pie no hace clic en nada: mandar una URL ahí es pedirle a
       alguien que la teclee a mano, y nadie lo hace */
    textoIg: cab + cuerpo + '\n\n🔗 El comparador completo en comparalo.mx (link en la bio)' +
      '\n\nSíguenos en ' + USUARIO + '\n\n' + HASH.join(' '),
  };
}

/* ── de dónde sale cada cosa ───────────────────────────────────────────────── */
const bajadas = leer('assets/data/bajadas.json', null);
const datos = leer('scripts/centro-datos.json', null);
if (!bajadas || !datos) {
  console.log('Faltan bajadas.json o centro-datos.json: no se arma ninguna publicación.');
  process.exit(0);
}
const porClave = {};
for (const p of datos.productos || []) porClave[p.cat + '|' + p.id] = p;
const urlDe = (clave) => {
  const c = CATEGORIAS[clave] || Object.values(CATEGORIAS).find((x) => (x.datos || '') === clave);
  return c ? '/' + String(c.file || '').replace(/index\.html$/, '') : null;
};
const tituloDe = (clave) => {
  const c = CATEGORIAS[clave] || Object.values(CATEGORIAS).find((x) => (x.datos || '') === clave);
  return c ? c.titulo : clave;
};

const { envoltorio, lista } = leerCola();
const archivos = imagenesPropias();

/* ── --revisar: ¿ya subió la imagen de algo que estaba esperando? ───────────── */
if (REVISAR) {
  /* Una oferta caduca. Un precio de hace una semana ya no es el de hoy, así que una
     publicación que lleva días esperando imagen no se guarda «por si acaso»: se cancela.
     Publicarla tarde sería anunciar una rebaja que puede no existir, y eso es justo lo
     que el sitio entero promete no hacer. */
  const vence = new Date(Date.now() - DIAS_VIGENCIA * 86400000).toISOString().slice(0, 10);
  const caducadas = [];
  for (const p of lista) {
    if (!p.auto || p.estado !== 'espera_imagen') continue;
    if (String(p.programada || '').slice(0, 10) >= vence) continue;
    p.estado = 'cancelada';
    p.ultimoError = 'caducó: ' + DIAS_VIGENCIA + ' días esperando imagen y el precio ya no es el de ese día';
    caducadas.push(p.id);
  }
  const esperando = lista.filter((p) => p.estado === 'espera_imagen');
  const listas = [];
  for (const p of esperando) {
    const img = p._imgClave ? suImagen(archivos, p._imgClave) : null;
    if (!img) continue;
    p.imagen = img; p.estado = 'lista'; p.imagenPropia = true; p.listaEn = new Date().toISOString();
    listas.push(p.id);
  }
  guardarCola(envoltorio, lista);
  console.log('Esperando imagen: ' + esperando.length + ' · pasan a lista: ' + listas.length +
    (listas.length ? ' (' + listas.join(', ') + ')' : '') +
    (caducadas.length ? ' · caducadas: ' + caducadas.length : ''));
  if (!APLICAR) console.log('Nada se escribió: esto fue una revisión. Agrega --aplicar.');
  process.exit(0);
}

/* ── las ofertas de hoy ────────────────────────────────────────────────────── */
let cands = [];
for (const [cat, arr] of Object.entries(bajadas.categorias || {})) {
  for (const b of arr || []) {
    if (b.plataforma !== 'ml') continue;          // el post lleva a Mercado Libre
    if (b.fecha !== HOY) continue;                // la rebaja de HOY, no la de la semana pasada
    if (!(b.pct >= MIN_PCT)) continue;
    cands.push({ cat, ...b });
  }
}
cands.sort((a, b) => b.pct - a.pct);

/* lo ya publicado hace poco no se repite: un seguidor que ve la misma cafetera cada
   tres días deja de mirar, y el producto sigue en oferta muchos días seguidos */
const limite = new Date(Date.now() - DIAS_REPETIR * 86400000).toISOString().slice(0, 10);
const recientes = new Set();
const enCola = new Set();
for (const p of lista) {
  if (!p._prodClave) continue;
  if (p.estado === 'publicada' && String(p.publicadaEn || p.programada || '').slice(0, 10) >= limite) recientes.add(p._prodClave);
  if (p.estado !== 'publicada' && p.estado !== 'cancelada' && p.estado !== 'error') enCola.add(p._prodClave);
}

const nuevas = [];
const fuera = { sinProducto: 0, repetida: 0, yaEnCola: 0, categoriaRepetida: 0, sinEnlace: 0 };
const cats = new Set();
for (const c of cands) {
  if (nuevas.length >= TOPE) break;
  const clave = c.cat + '|' + c.id;
  if (cats.has(c.cat)) { fuera.categoriaRepetida++; continue; }
  if (recientes.has(clave)) { fuera.repetida++; continue; }
  if (enCola.has(clave)) { fuera.yaEnCola++; continue; }
  const p = porClave[clave];
  if (!p || !p.visible) { fuera.sinProducto++; continue; }
  const url = urlDe(c.cat);
  if (!url) { fuera.sinEnlace++; continue; }

  const link = SITIO + url + '?utm_source=facebook&utm_medium=social&utm_campaign=oferta-dia-' +
    HOY.slice(0, 7) + (p.idPagina ? '#post=' + encodeURIComponent(p.idPagina) : '');
  const nom = nombresDe(c.cat, tituloDe(c.cat));
  const imgClave = c.cat + '-' + c.id;   // categoría e id: los ids se repiten entre categorías
  const mia = suImagen(archivos, imgClave);
  const t = textos({ nombre: c.nombre, ahora: c.ahora, antes: c.antes, pct: c.pct, link, plural: nom && nom[1] });

  nuevas.push({
    id: 'of-' + HOY + '-' + c.cat + '-' + c.id,
    estado: mia ? 'lista' : 'espera_imagen',
    auto: true,
    agregada: new Date().toISOString(),
    redes: ['facebook', 'instagram'],
    cat: c.cat,
    programada: HOY,
    texto: t.texto,
    textoIg: t.textoIg,
    link,
    imagen: mia || p.imagen || null,
    imagenPropia: !!mia,
    _prodClave: clave,
    _prodId: String(c.id),
    _imgClave: imgClave,
    _pct: c.pct,
  });
  cats.add(c.cat);
}

for (const n of nuevas) if (!lista.some((x) => x.id === n.id)) lista.push(n);
guardarCola(envoltorio, lista);

const conImagen = nuevas.filter((n) => n.imagenPropia).length;
console.log('Ofertas de hoy (' + HOY + '): ' + cands.length + ' con bajada ≥ ' + MIN_PCT + '%');
console.log('Publicaciones armadas: ' + nuevas.length + ' · ' + conImagen + ' con imagen tuya (salen solas) · ' +
  (nuevas.length - conImagen) + ' esperando imagen');
for (const n of nuevas) {
  console.log('  ' + (n.imagenPropia ? '✓' : '·') + ' ' + n.cat + ' · −' + n._pct + '% · ' + n.id +
    (n.imagenPropia ? '' : '  → súbela como ' + n._imgClave + '.jpg'));
}
const dejadas = Object.entries(fuera).filter(([, v]) => v);
if (dejadas.length) console.log('Fuera: ' + dejadas.map(([k, v]) => v + ' ' + k).join(' · '));
if (!APLICAR) console.log('\nNada se escribió: esto fue una revisión. Agrega --aplicar.');
