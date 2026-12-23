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
import { articuloPlural } from './_articulos.js';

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

/* NI FACEBOOK NI INSTAGRAM TIENEN NEGRITAS NI TACHADO: no existe el formato en un
   post. Lo único que funciona es escribir con otros CARACTERES Unicode —estos no
   son letras en negrita, son letras distintas— y superponerle a cada carácter el
   trazo U+0336 para tacharlo.
   Se usa SOLO EN LAS CIFRAS, y es decisión de Alan del 23-dic-2026 por dos razones
   que importan: las vocales con acento NO tienen versión «negrita» (en «Bajó» la ó
   se quedaría normal, y en español eso pasa a cada frase), y un lector de pantalla
   lee «$𝟴𝟲𝟰» carácter por carácter. Las cifras no llevan acento y son justo lo que
   tiene que saltar a la vista, así que ahí el truco sale a cuenta y en el texto no. */
const NEGRITA = {};
for (let i = 0; i < 10; i++) NEGRITA[String(i)] = String.fromCodePoint(0x1D7EC + i);
for (let i = 0; i < 26; i++) {
  NEGRITA[String.fromCharCode(65 + i)] = String.fromCodePoint(0x1D5D4 + i);
  NEGRITA[String.fromCharCode(97 + i)] = String.fromCodePoint(0x1D5EE + i);
}
const neg = (t) => String(t).split('').map((c) => NEGRITA[c] || c).join('');
const tachado = (t) => String(t).split('').map((c) => c + '\u0336').join('');

/* Lo que el sitio sabe hacer y la publicación tiene que decir (23-dic-2026): que se
   puede comparar contra el resto de la categoría, que hay histórico de 30 días y que
   se puede pedir un aviso cuando vuelva a bajar. Sin esto el post solo anuncia un
   precio, que es lo que hace cualquiera. */
function loQuePuedes(o) {
  const otras = (o.cuantos || 0) - 1;
  const conQue = otras >= 2 && o.plural
    ? (o.art || 'las') + ' otr' + ((o.art || 'las') === 'las' ? 'as ' : 'os ') + neg(otras) + ' ' + o.plural
    : 'los demás modelos';
  return '\n\nEn comparalo.mx puedes:' +
    '\n✅ Compararlo con ' + conQue + ' que seguimos' +
    '\n📊 Ver su historial de precios de los últimos 30 días' +
    '\n✉️ Pedir un aviso por correo y enterarte en cuanto vuelva a bajar';
}

function textos(o) {
  const cab = '📉 Bajó de precio' + (o.plural ? ' en ' + o.plural : '') + '\n\n' + o.nombre +
    '\nHoy ' + neg(pesos(o.ahora)) + ' en Mercado Libre · antes ' + tachado(pesos(o.antes)) +
    ' · ' + neg(o.pct + '%') + ' menos';
  const cuerpo = loQuePuedes(o);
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
/* Cuántos productos se VEN hoy en cada categoría: es el «con las otras 152
   cafeteras» del texto, y tiene que ser cierto, así que se cuenta lo visible. */
const visiblesPorCat = {};
for (const p of datos.productos || []) if (p.visible) visiblesPorCat[p.cat] = (visiblesPorCat[p.cat] || 0) + 1;
const cuantosEn = (cat) => visiblesPorCat[cat] || 0;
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
  /* Si subes TU imagen para una oferta que ya tenía la automática, gana la tuya:
     dijiste «la mía si existe», y eso vale también cuando llega después. */
  const cambiadas = [];
  for (const p of lista) {
    if (p.estado !== 'lista' || !p.imagenAuto || p.imagenPropia || !p._imgClave) continue;
    const img = suImagen(archivos, p._imgClave);
    if (!img) continue;
    p.imagen = img; p.imagenPropia = true; p.imagenAuto = false;
    cambiadas.push(p.id);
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
    (caducadas.length ? ' · caducadas: ' + caducadas.length : '') +
    (cambiadas.length ? ' · cambian a tu imagen: ' + cambiadas.length : ''));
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
  const plural = nom && nom[1];
  const t = textos({
    nombre: c.nombre, ahora: c.ahora, antes: c.antes, pct: c.pct, link, plural,
    art: plural ? articuloPlural(c.cat, plural) : 'las',
    cuantos: cuantosEn(c.cat),
  });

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
    /* Sin imagen hasta que la dibuje `generar-redes-imagen.mjs` o la subas tú:
       la foto de ML servía de respaldo y ya no, porque la tarjeta la lleva dentro. */
    imagen: mia || null,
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
