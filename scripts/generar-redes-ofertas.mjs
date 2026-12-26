#!/usr/bin/env node
/**
 * generar-redes-ofertas.mjs — las publicaciones de las ofertas del día, solas.
 *
 *   node scripts/generar-redes-ofertas.mjs [--aplicar] [--tope-tanda=5] [--min-pct=5]
 *        [--dias-repetir=14] [--gta-min-pct=15] [--revisar] [--hoy=AAAA-MM-DD]
 *
 * Corre dentro de `precios-por-link.yml`, después de `generar-bajadas.js`: toma lo que
 * BAJÓ HOY y arma la TANDA de esa corrida —5 sueltas (una por categoría, sin videojuegos
 * salvo GTA, laptops/celulares/iPhone/bicis primero) + 1 resumen con otros 5 por % de
 * bajada—; dos corridas al día, dos tandas distintas. Escribe la publicación en `scripts/redes-cola.json`, de donde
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
import { preciosViejos } from './_redes-precio.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const args = process.argv.slice(2);
const op = (n, d) => {
  const a = args.find((x) => x.startsWith('--' + n + '='));
  return a ? Number(a.split('=')[1]) : d;
};
const APLICAR = args.includes('--aplicar');
const REVISAR = args.includes('--revisar');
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
/* --hoy=AAAA-MM-DD solo para probar contra un día pasado; en la corrida, el de México */
const HOY = (args.find((x) => x.startsWith('--hoy=')) || '').slice(6) || hoyMx();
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

/* El RESUMEN de cada tanda: cinco que bajaron mucho en %, en una sola publicación
   que manda a /ofertas/, y que NO repite a los sueltos de su tanda. El enlace de
   ofertas va PRIMERO —es el destino que queremos— y después el de cada producto. */
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const enLetra = (iso) => Number(iso.slice(8, 10)) + ' de ' + MESES[Number(iso.slice(5, 7)) - 1];

function textosResumen(items, linkOfertas, bloque) {
  /* Cada tanda trae SU resumen (5 por % de bajada, distintos de sus sueltos), así
     que la de la tarde no es «del 6º al 10º»: es otra lista, la de la tarde. */
  const cab = bloque === 2
    ? '📉 Lo que bajó esta tarde en comparalo.mx\n\nOtras ' + items.length +
      ' bajadas grandes del ' + enLetra(HOY) + ':'
    : '📉 Lo que bajó hoy en comparalo.mx\n\nLas ' + items.length +
      ' bajadas más grandes del ' + enLetra(HOY) + ':';
  const desde = 1;
  const linea = (it, i) => (desde + i) + '. ' + it.nombre + '\n   ' + neg(pesos(it.precio)) +
    ' · antes ' + tachado(pesos(it.antes)) + ' · ' + neg(it.pct + '%') + ' menos';
  return {
    texto: cab + '\n\n👉 Todas las ofertas del día: ' + linkOfertas + '\n\n' +
      items.map((it, i) => linea(it, i) + (it.link ? '\n   ' + it.link : '')).join('\n\n') +
      '\n\nEn cada ficha tienes su historial de 30 días y puedes pedir un aviso por correo' +
      ' cuando vuelva a bajar.\n\nSíguenos en ' + USUARIO + '\n\n#Publicidad',
    /* En Instagram ningún enlace del pie hace clic, así que van los cinco con su
       precio y el «link en la bio», no cinco URLs que nadie va a teclear. */
    textoIg: cab + '\n\n' + items.map(linea).join('\n\n') +
      '\n\n🔗 Todas en comparalo.mx/ofertas (link en la bio), con su historial de 30 días' +
      ' y avisos por correo cuando vuelvan a bajar.\n\nSíguenos en ' + USUARIO +
      '\n\n' + HASH.join(' '),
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

  /* ¿Sigue siendo cierto lo que dicen? Una que se atrasó puede llevar el precio de ayer
     en el texto y en la imagen. Si el producto sigue rebajado se rehace con la cifra de
     hoy; si no, se cancela. La imagen nueva lleva OTRO nombre a propósito: con el mismo,
     Meta podría bajarse la vieja, que sigue en el sitio hasta que se publique esta. */
  const base = leer('scripts/merged-admin.json', {});
  const rehechas = [], sinOferta = [];
  const cancelar = (p, motivo) => { p.estado = 'cancelada'; p.ultimoError = motivo; sinOferta.push(p.id + ' (' + motivo + ')'); };
  const bajadaDe = (cat, id, hoy) => ((bajadas.categorias || {})[cat] || []).find((b) => String(b.id) === String(id) &&
    b.plataforma === 'ml' && b.pct >= MIN_PCT && Math.round(b.ahora) === Math.round(hoy));
  const redibujar = (p, clave) => {
    p._imgClave = clave; p.imagen = null; p.imagenAuto = false; p.estado = 'espera_imagen';
    delete p.ultimoError; rehechas.push(p.id);
  };
  for (const p of lista) {
    if (!p.auto || (p.estado !== 'lista' && p.estado !== 'espera_imagen')) continue;
    const dia = String(p.programada || '').slice(0, 10);
    const resumen = Array.isArray(p._items) && p._items.length > 0;
    if (dia && dia < vence) { cancelar(p, 'se atrasó más de ' + DIAS_VIGENCIA + ' días'); continue; }
    /* el resumen dice «lo que bajó hoy»: al día siguiente ya no es verdad */
    if (resumen && dia && dia < HOY) { cancelar(p, 'era el resumen de otro día'); continue; }
    const viejos = preciosViejos(p, base);
    if (!viejos.length) continue;
    /* ya salió en una red: el texto no se cambia a la mitad, y la otra ya no sale */
    if (p.resultado && Object.keys(p.resultado).length) { cancelar(p, 'salió solo en ' + Object.keys(p.resultado).join(' y ') + ' y luego cambió el precio'); continue; }
    if (p.imagenPropia) { cancelar(p, 'cambió el precio y la imagen es tuya'); continue; }
    if (resumen) {
      const items = [];
      for (const it of p._items) {
        const v = viejos.find((x) => x.cat === it.cat && String(x.id) === String(it.id));
        if (!v) { items.push(it); continue; }
        const b = v.hoy != null && bajadaDe(it.cat, it.id, v.hoy);
        if (b) items.push({ ...it, precio: b.ahora, antes: b.antes, pct: b.pct });
      }
      if (items.length < 3) { cancelar(p, 'quedaron menos de tres ofertas vigentes'); continue; }
      items.sort((a, b) => b.pct - a.pct);
      p._items = items; p._pct = items[0].pct;
      p.titulo = String(p.titulo || '').replace(/· \d+ que/, '· ' + items.length + ' que');
      Object.assign(p, textosResumen(items, p.link, p._tanda));
      redibujar(p, 'resumen-' + dia + '-t' + (p._tanda || 1) + '-' + items.reduce((s, i) => s + Math.round(i.precio), 0));
      continue;
    }
    const hoy = viejos[0].hoy;
    const b = hoy != null && bajadaDe(p.cat, p._prodId, hoy);
    if (!b) { cancelar(p, hoy == null ? 'el producto ya no está a la venta' : 'cambió a ' + pesos(hoy) + ' y ya no está rebajado'); continue; }
    const nom = nombresDe(p.cat, tituloDe(p.cat));
    const plural = nom && nom[1];
    Object.assign(p, textos({
      nombre: b.nombre, ahora: b.ahora, antes: b.antes, pct: b.pct, link: p.link, plural,
      art: plural ? articuloPlural(p.cat, plural) : 'las', cuantos: cuantosEn(p.cat),
    }));
    p._pct = b.pct; p._precio = b.ahora;
    redibujar(p, p.cat + '-' + p._prodId + '-p' + Math.round(b.ahora));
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
  if (rehechas.length) console.log('Con precio nuevo, se vuelven a dibujar: ' + rehechas.join(', '));
  if (sinOferta.length) console.log('Canceladas: ' + sinOferta.join(', '));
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

/* ── LAS TANDAS DEL DÍA (25-dic-2026, decisión de Alan) ──────────────────────
   La corrida de precios pasa DOS veces al día (mañana y tarde) y cada pasada
   arma SU tanda: 5 publicaciones individuales + 1 resumen con otros 5 en una
   sola imagen, los que más bajaron en PORCENTAJE. Diez productos por tanda y
   ninguno repetido dentro del día: la tarde excluye lo que ya usó la mañana
   (sueltos y resumen), así que salen productos distintos.
   La tanda se cuenta por lo que ya hay en la cola, NO por la hora del reloj:
   GitHub entrega los crons de este repo con horas de retraso (la de las 6:00
   ha llegado a las 14:50), y decidir «mañana/tarde» por la hora haría que una
   corrida retrasada se tomara por la otra. Primera corrida del día = tanda 1,
   segunda = tanda 2, y una tercera (un relanzamiento, una prueba) no arma nada:
   es la misma regla de «el tope es por día» que evitó los doce posts del
   23-dic-2026. */
const TANDAS = [
  { n: 1, sufijo: '', etiqueta: 'mañana', desde: 9 * 60 },
  { n: 2, sufijo: '-tarde', etiqueta: 'tarde', desde: 9 * 60 },
];
const TOPE_TANDA = op('tope-tanda', 5);
const TOPE_RESUMEN = 5;

/* VIDEOJUEGOS NO (25-dic-2026). Un FIFA 21 que baja de precio no le interesa a
   nadie y gastaba un hueco de la tanda. El único juego que sí entra es GTA, que
   está en plena tendencia, y solo con una bajada grande. Consolas y controles
   no son «juegos» y siguen entrando como cualquier categoría. */
const CAT_JUEGOS = 'videojuegos_juegos';
const GTA_MIN_PCT = op('gta-min-pct', 15);
const esGTA = (nombre) => /grand\s*theft\s*auto|\bgta\b/i.test(String(nombre || ''));
const fueraPorJuego = (c) => c.cat === CAT_JUEGOS && !(esGTA(c.nombre) && c.pct >= GTA_MIN_PCT);

/* Las categorías que van primero en las individuales: las que más mueve el sitio.
   Primero se llenan los huecos con ellas (por % de bajada) y luego con el resto.
   El resumen NO tiene preferencia: ahí manda el porcentaje, que es lo que dice. */
const PREFERIDAS = new Set(['laptops', 'celulares_android', 'celulares_iphone',
  'bicis', 'bicisMontana', 'bicisGravelRuta', 'bicisElectricasDed', 'bicisMontanaDed', 'bicisRutaDed']);

const hm = (min) => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
const ULTIMA = 21 * 60 + 30;   // la última pasada de redes-cola.yml
/* La primera hora libre de la tanda: la suya, o la siguiente media hora si la
   corrida llegó tarde (no tiene sentido programar a las 9:00 algo armado a las 14:50). */
function arranque(desde) {
  const ahora = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  const [h, m] = ahora.split(':').map(Number);
  const prox = Math.ceil((h * 60 + m + 1) / 30) * 30;
  return Math.max(desde, prox);
}

const nuevas = [];
const resumenes = [];
const fuera = { videojuego: 0, sinProducto: 0, repetida: 0, yaEnCola: 0, categoriaRepetida: 0, sinEnlace: 0 };

/* lo que ya usó HOY otra tanda: sueltos y filas de resúmenes */
const usadosHoy = new Set();
const tandasHoy = new Set();
let ultimaHoy = 0;   // minuto de la última publicación automática ya programada hoy
for (const p of lista) {
  if (!p.auto || String(p.programada || '').slice(0, 10) !== HOY) continue;
  if (p.estado === 'cancelada') continue;
  tandasHoy.add(p._tanda || 1);   // lo armado antes de las tandas cuenta como la 1
  if (p._prodClave) usadosHoy.add(p._prodClave);
  if (/^\d\d:\d\d$/.test(p.hora || '')) ultimaHoy = Math.max(ultimaHoy, Number(p.hora.slice(0, 2)) * 60 + Number(p.hora.slice(3)));
  for (const it of p._items || []) usadosHoy.add(it.cat + '|' + it.id);
}
const tanda = TANDAS.find((t) => !tandasHoy.has(t.n));

if (!tanda) {
  console.log('Hoy ya se armaron las ' + TANDAS.length + ' tandas: esta corrida no agrega nada.');
} else {
  const juegosFuera = cands.filter(fueraPorJuego).length;
  fuera.videojuego = juegosFuera;
  const validos = cands.filter((c) => !fueraPorJuego(c) && !usadosHoy.has(c.cat + '|' + c.id));
  const ordenIndiv = [...validos.filter((c) => PREFERIDAS.has(c.cat)), ...validos.filter((c) => !PREFERIDAS.has(c.cat))];
  /* Alan lanza las corridas a mano y a la hora que quiere, así que la tanda de la
     tarde no espera a una hora fija: arranca media hora después de lo último que
     ya está programado hoy (para no encimarse con la mañana) o en la siguiente
     media hora, lo que sea más tarde. La de la mañana no sale antes de las 9:00. */
  let min = arranque(Math.max(tanda.desde, ultimaHoy ? ultimaHoy + 30 : 0));
  const cats = new Set();
  const usadosTanda = new Set();

  for (const c of ordenIndiv) {
    if (nuevas.length >= TOPE_TANDA) break;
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
    /* Cada una lleva SU hora, media hora entre una y otra; la pasada de
       redes-cola.yml corre cada media hora y saca lo que ya le toca. */
    const hora = hm(Math.min(min, ULTIMA));
    min += 30;

    nuevas.push({
      id: 'of-' + HOY + '-' + c.cat + '-' + c.id,
      hora,
      estado: mia ? 'lista' : 'espera_imagen',
      auto: true,
      agregada: new Date().toISOString(),
      redes: ['facebook', 'instagram'],
      cat: c.cat,
      programada: HOY,
      texto: t.texto,
      textoIg: t.textoIg,
      link,
      /* Sin imagen hasta que la dibuje `generar-redes-imagen.mjs` o la subas tú. */
      imagen: mia || null,
      imagenPropia: !!mia,
      _prodClave: clave,
      _prodId: String(c.id),
      _imgClave: imgClave,
      _pct: c.pct,
      _precio: c.ahora,
      _tanda: tanda.n,
    });
    cats.add(c.cat);
    usadosTanda.add(clave);
  }

  /* El resumen de la tanda: otros 5, los que más bajaron en %, sin repetir a los
     sueltos de esta tanda ni nada de la otra. Sin límite de una por categoría:
     aquí lo que manda es la rebaja. Sale media hora después del último suelto. */
  const items = [];
  for (const c of validos) {
    if (items.length >= TOPE_RESUMEN) break;
    const clave = c.cat + '|' + c.id;
    if (usadosTanda.has(clave) || recientes.has(clave) || enCola.has(clave)) continue;
    const p = porClave[clave];
    if (!p || !p.visible || !p.imagen) continue;      // sin foto no hay fila que pintar
    const url = urlDe(c.cat);
    if (!url) continue;
    usadosTanda.add(clave);
    items.push({
      cat: c.cat, id: String(c.id), nombre: c.nombre, precio: c.ahora, antes: c.antes, pct: c.pct,
      categoria: p.catTitulo || c.cat,
      link: SITIO + url + '?utm_source=facebook&utm_medium=social&utm_campaign=resumen-dia-' +
        HOY.slice(0, 7) + (p.idPagina ? '#post=' + encodeURIComponent(p.idPagina) : ''),
    });
  }
  const id = 'of-' + HOY + '-resumen' + tanda.sufijo;
  /* Con menos de tres no es un resumen, es una oferta suelta: ese día no sale. */
  if (items.length >= 3 && !lista.some((x) => x.id === id)) {
    const linkOfertas = SITIO + '/ofertas/?utm_source=facebook&utm_medium=social&utm_campaign=resumen-dia-' + HOY.slice(0, 7);
    const t = textosResumen(items, linkOfertas, tanda.n);
    const imgClave = 'resumen' + tanda.sufijo + '-' + HOY;
    const mia = suImagen(archivos, imgClave);
    const pub = {
      id,
      estado: mia ? 'lista' : 'espera_imagen',
      auto: true,
      agregada: new Date().toISOString(),
      redes: ['facebook', 'instagram'],
      cat: 'resumen',
      programada: HOY,
      hora: hm(Math.min(min, ULTIMA)),
      titulo: 'Resumen de la ' + tanda.etiqueta + ' · ' + items.length + ' que más bajaron',
      texto: t.texto,
      textoIg: t.textoIg,
      link: linkOfertas,
      imagen: mia || null,
      imagenPropia: !!mia,
      _imgClave: imgClave,
      _items: items,
      _resumenDesde: 1,
      _pct: items[0].pct,
      _tanda: tanda.n,
    };
    lista.push(pub);
    resumenes.push(pub);
  }
  /* Si la tanda no encontró nada, no se marca: la siguiente corrida lo reintenta
     como la misma tanda en vez de saltarla. */
  for (const n of nuevas) if (!lista.some((x) => x.id === n.id)) lista.push(n);
}

guardarCola(envoltorio, lista);

const conImagen = nuevas.filter((n) => n.imagenPropia).length;
console.log('Ofertas de hoy (' + HOY + '): ' + cands.length + ' con bajada ≥ ' + MIN_PCT + '%' +
  (tanda ? ' · tanda ' + tanda.n + ' (' + tanda.etiqueta + ')' : ''));
console.log('Publicaciones armadas: ' + nuevas.length + ' · ' + conImagen + ' con imagen tuya (salen solas) · ' +
  (nuevas.length - conImagen) + ' esperando imagen');
for (const n of nuevas) {
  console.log('  ' + (n.imagenPropia ? '✓' : '·') + ' ' + n.cat + ' · −' + n._pct + '% · ' + n.id +
    (n.imagenPropia ? '' : '  → súbela como ' + n._imgClave + '.jpg'));
}
for (const r of resumenes) {
  console.log('  ' + (r.imagenPropia ? '✓' : '·') + ' ' + r.titulo + ' · ' + r._items.length +
    ' productos · sale a las ' + r.hora +
    (r.imagenPropia ? '' : '  → súbela como ' + r._imgClave + '.jpg'));
}
const dejadas = Object.entries(fuera).filter(([, v]) => v);
if (dejadas.length) console.log('Fuera: ' + dejadas.map(([k, v]) => v + ' ' + k).join(' · '));
if (!APLICAR) console.log('\nNada se escribió: esto fue una revisión. Agrega --aplicar.');
