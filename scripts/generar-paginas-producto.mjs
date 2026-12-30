#!/usr/bin/env node
/**
 * generar-paginas-producto.mjs — una página por producto con su historial de precio.
 *
 * Fase 3 del plan de SEO. Lo que el sitio ya sabe de un producto —cuánto cuesta
 * hoy, cuánto es lo menos que ha costado, cuánto lo más, y la curva— solo se ve
 * hoy dentro de una ventana que abre un clic y que pinta JavaScript. Ningún
 * buscador ni ninguna IA entra ahí. Estas páginas lo escriben en HTML, con la
 * curva como SVG servido, así que se lee sin ejecutar nada.
 *
 * URL: /precios/<seccion>/<slug>/  (seccion: proteina, creatina, consolas…)
 * Se eligió una sección propia y no colgarlas del listado porque son cientos y
 * porque «precios» es lo que el sitio dice ser; además deja una sola regla de
 * prefijo en `sync-site.js` en vez de cientos de rutas en una lista.
 *
 * DE DÓNDE SALE CADA DATO, que es lo que hace que no mienta:
 *   · nombre, imagen, PRECIO DE HOY y enlace → `assets/data/avisos/<favKey>.json`,
 *     que `generar-avisos-catalogo.js` escribe LEYENDO EL ARRAY DE LA PÁGINA. Es
 *     la única fuente donde la pareja (favKey, id) ya está resuelta, que es la
 *     misma con la que la página guarda los avisos y con la que viaja a la base
 *     de alertas. El precio de `merged-admin.json` no sirve aquí: el id de la
 *     base no siempre es el de la página y lo que importa es lo que ve el
 *     visitante.
 *   · mínimo, máximo, curva y días → `scripts/historico-precios.json`, el
 *     canónico, NO el publicado de 30 días.
 *
 * LA VENTANA ES SOLO LA COMPARABLE. Hasta el 22-nov el precio del día era la
 * oferta más barata del CATÁLOGO (API) y desde el 25-nov es el de la
 * PUBLICACIÓN de nuestro enlace. No miden lo mismo y el de catálogo es más
 * bajo, así que mezclarlos publicaría mínimos que nunca existieron —es el mismo
 * fallo que se corrigió en las guías de Reyes—. Misma regla que
 * `sync-min30.mjs`, `sync-guias-minimos.mjs` y `sync-historico-texto.mjs`.
 *
 * QUIÉN ENTRA: hacen falta MIN_DIAS días observados en esa ventana y que el
 * precio se haya MOVIDO. Un producto plano daría una página que no tiene nada
 * que contar —y una página así es justo lo que un buscador llama contenido
 * pobre—, así que espera a tener historia. Los huecos NO se interpolan: un día
 * sin registro es un día pausado o sin stock, y la curva se corta ahí.
 *
 * BORRA LO QUE YA NO TOCA. Un producto que se pausa, pierde el enlace o sale
 * del array deja de cumplir, y su página se elimina en la misma corrida: una
 * página de precios de algo que ya no se vende es peor que no tenerla.
 *
 * Uso: node scripts/generar-paginas-producto.mjs [--seccion=a,b] [--check] [--dry-run]
 * Después: node scripts/sync-site.js && node scripts/check-site.js
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { articuloPlural } from './_articulos.js';
import { nombresDe } from './_nombres.js';
import { CATEGORIAS } from './categorias.js';
import { leerArray } from './_html-precios.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/* El índice que lee el panel de comparar del móvil. Va en assets/data y no
   dentro de /precios/ para que ningún script que recorre páginas se lo
   encuentre, y FUERA del HTML porque el precio cambia a diario: incrustar la
   lista entera en cada una de las 79 páginas de cafeteras haría que cada
   corrida reescribiera 79 copias de lo mismo. Un archivo por sección. */
const INDICES = join(ROOT, 'assets', 'data', 'precios');
const AVISOS = join(ROOT, 'assets/data/avisos');
const HIST = join(ROOT, 'scripts/historico-precios.json');
const BASE = 'https://comparalo.mx';
const RAIZ = join(ROOT, 'precios');
/* SIETE DIAS, NO VEINTE NI TRES (23-dic-2026). Eran 20 y eso hacia esperar tres
   semanas a cada producto nuevo antes de tener pagina. Se midio bajarlo: a 3
   dias el sitio pasa de 399 paginas a 595, pero 77 de las que entran tienen
   entre 3 y 6 dias y 55 tienen UN solo cambio de precio — una grafica de tres
   puntos y un «en estos 3 dias cambio de precio 1 vez» en la FAQ, que es
   contenido generado a escala sin nada que contar, justo lo que Google demota,
   y 77 asi pesan sobre las 399 buenas. Con 7 son 518 paginas: casi todo lo que
   se gana bajando, con una semana de curva en la peor de ellas. Entre 3 y 5 no
   hay diferencia (595 las dos): lo que de verdad filtra es que el precio se
   haya movido. */
const MIN_DIAS = 7;             // días observados en la ventana comparable
const SVG_W = 620, SVG_H = 170, PAD = 26;

const arg = (n, d) => {
  const m = process.argv.find((a) => a.startsWith('--' + n + '='));
  return m ? m.slice(n.length + 3) : d;
};
const CHECK = process.argv.includes('--check');
const DRY = process.argv.includes('--dry-run') || CHECK;

/* Las secciones que hoy tienen página de producto. Cada una nombra el archivo
   de `assets/data/avisos/`, el segmento de URL y cómo se llama en el texto.
   Se amplía agregando una línea: el resto del script no sabe de categorías. */
const SECCIONES = [
  { sec: 'proteina',        archivo: 'proteina.json',               cat: 'proteina',             padre: ['Suplementos', '/suplementos/'] },
  { sec: 'creatina',        archivo: 'suplementos_creatina.json',   cat: 'creatina',             padre: ['Suplementos', '/suplementos/'] },
  { sec: 'consolas',        archivo: 'videojuegos_consolas.json',   cat: 'videojuegos_consolas', padre: ['Videojuegos', '/videojuegos/'] },
  /* Ampliacion del 21-dic-2026, por CLICS A TIENDA de 90 dias, que es la unica
     señal de intencion de compra que tenemos hasta que GA4 registre
     `product_name`. Se paro en ~400 paginas a proposito y no en las 914 que
     dan los datos: a esa escala, con la misma plantilla, el riesgo de que
     Google lo lea como contenido generado en masa deja de ser bajo. */
  { sec: 'iphone',          archivo: 'celulares-iphone.json',       cat: 'celulares_iphone',     padre: ['Celulares', '/celulares/'], desambigua: ['almacenamiento'] },
  { sec: 'laptops',         archivo: 'laptops.json',                cat: 'laptops',              padre: ['Laptops', '/laptops/'] },
  { sec: 'bicis-montana',   archivo: 'bici-montana.json',           cat: 'bicisMontanaDed',      padre: ['Bicis', '/bicis/'] },
  { sec: 'android',         archivo: 'celulares-android.json',      cat: 'celulares_android',    padre: ['Celulares', '/celulares/'], desambigua: ['almacenamiento', 'ram'] },
  { sec: 'freidoras',       archivo: 'freidoras.json',              cat: 'freidoras',            padre: ['Electrodomésticos', '/electrodomesticos/'] },
  { sec: 'omega-3',         archivo: 'suplementos_omega3.json',     cat: 'omega3',               padre: ['Suplementos', '/suplementos/'] },
  { sec: 'cafeteras',       archivo: 'cafeteras.json',              cat: 'cafeteras',            padre: ['Electrodomésticos', '/electrodomesticos/'] },
  { sec: 'bicis-electricas', archivo: 'bici-electricas.json',       cat: 'bicisElectricasDed',   padre: ['Bicis', '/bicis/'] },
];
const pedidas = arg('seccion', '').split(',').map((s) => s.trim()).filter(Boolean);
const LISTA = pedidas.length ? SECCIONES.filter((s) => pedidas.includes(s.sec)) : SECCIONES;
if (!LISTA.length) { console.error('Ninguna sección conocida. Hay: ' + SECCIONES.map((s) => s.sec).join(', ')); process.exit(1); }

/* LA BASE, SOLO PARA LAS CARACTERISTICAS (21-dic-2026). El precio NO sale de
   aqui y no debe: el id de la base no siempre es el de la pagina y lo que
   importa es lo que ve el visitante. Se une por `cat|id` y, si no casa, por
   `linkML`, que es el mismo puente que usa `_html-precios.js`. Medido el
   21-dic: casan 262 de 262 en las tres primeras secciones. */
const BASE_DB = JSON.parse(readFileSync(join(ROOT, 'scripts/merged-admin.json'), 'utf8'));
const PORLINK = new Map(), PORCATID = new Map();
for (const c of Object.keys(BASE_DB)) {
  const arr = Array.isArray(BASE_DB[c]) ? BASE_DB[c] : Object.values(BASE_DB[c] || {});
  for (const x of arr) {
    if (!x || typeof x !== 'object') continue;
    if (x.linkML && !PORLINK.has(x.linkML)) PORLINK.set(x.linkML, x);
    PORCATID.set(c + '|' + x.id, x);
  }
}
const fichaDe = (cat, id, link) => PORCATID.get(cat + '|' + id) || (link ? PORLINK.get(link) : null) || null;

/* Como se llama cada caracteristica. Las etiquetas de los listados viven como
   FUNCIONES dentro del HTML de cada pagina, asi que no se pueden leer desde
   aqui; esto es el diccionario equivalente para las claves que publicamos.
   Lo que no este cae a una version legible de la propia clave, nunca a la
   clave cruda. */
const ETIQUETA = {
  tipoProteina: 'Tipo de proteína', fuenteProteina: 'Fuente', contenidoGramos: 'Contenido',
  gramosPorPorcion: 'Por porción', proteinaPorPorcion: 'Proteína por porción',
  concentracion: 'Concentración', costoPorPorcion: 'Costo por porción', costoPor25g: 'Costo por 25 g',
  costoPor5g: 'Costo por 5 g', calorias: 'Calorías', carbos: 'Carbohidratos', grasas: 'Grasas',
  vegana: 'Vegana', glutenFree: 'Sin gluten', sugarFree: 'Sin azúcar', porciones: 'Porciones',
  sabores: 'Sabores', sabor: 'Sabor', presentacion: 'Presentación', sinLactosa: 'Sin lactosa',
  tipoCreatina: 'Tipo', grPorPorcion: 'Por porción', pura: 'Pura', creatinaPura: 'Creatina pura',
  generacion: 'Generación', tipoConsola: 'Tipo', almacenamiento: 'Almacenamiento',
  lectorDiscos: 'Lector de discos', formatoJuegos: 'Formato de juegos', accesorios: 'Incluye',
  condicion: 'Condición', chip: 'Chip', pantalla: 'Pantalla', hz: 'Frecuencia', zoom: 'Zoom',
  serie: 'Serie', ram: 'RAM', cam: 'Cámara', procesador: 'Procesador', resolucion: 'Resolución',
  gpu: 'Gráficos', so: 'Sistema operativo', peso: 'Peso', ssd: 'SSD', touch: 'Pantalla táctil',
  color: 'Color', marcaProcesador: 'Marca del procesador', bateria: 'Batería', marca: 'Marca',
  tipo: 'Tipo', capacidad: 'Capacidad', presion: 'Presión', vaporizador: 'Vaporizador',
  potencia: 'Potencia', molinillo: 'Molinillo', epaPorPorcion: 'EPA por porción',
  dhaPorPorcion: 'DHA por porción', capsulas: 'Cápsulas', cuadro: 'Cuadro', velocidades: 'Velocidades',
  frenos: 'Frenos', rodada: 'Rodada', suspension: 'Suspensión', motor: 'Motor', autonomia: 'Autonomía',
};
const humano = (k) => String(k).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
/* Claves que NO se publican: internas, de control o que ya salen en otro sitio
   de la pagina (el precio tiene su propio bloque y la foto su cabecera). */
const OCULTAS = new Set(['precio', 'precioML', 'precioAmz', 'imagen', 'img', 'link', 'linkML', 'linkAmz', 'id', 'mlId', 'activo']);
/* QUE CARACTERISTICAS LLEVA LA TARJETA DE «COMPARALO CON…». Dos, las que de
   verdad deciden en esa categoria. Es editorial, no automatico: en celulares
   son RAM y almacenamiento, pero en una proteina eso no significa nada. Lo que
   no se declare cae a las dos primeras de `catalogMini.especs` que tengan
   valor, y lo que no tenga valor NO se enseña (no se inventa el hueco). */
const TARJETA = {
  celulares_iphone:   ['almacenamiento', 'pantalla'],
  celulares_android:  ['ram', 'almacenamiento'],
  laptops:            ['ram', 'almacenamiento'],
  proteina:           ['proteinaPorPorcion', 'contenidoGramos'],
  creatina:           ['contenidoGramos', 'porciones'],
  omega3:             ['porciones', 'contenidoGramos'],
  videojuegos_consolas: ['almacenamiento', 'tipoConsola'],
  freidoras:          ['capacidad', 'potencia'],
  cafeteras:          ['tipo', 'capacidad'],
};
/* La base guarda los gramos a veces como «450 g» y a veces como el número 450. La página enseña
   siempre la unidad: «Contenido: 450» a secas no dice nada. */
const EN_GRAMOS = new Set(['contenidoGramos', 'gramosPorPorcion', 'proteinaPorPorcion']);
function conUnidad(k, v) {
  const s = String(v);
  return EN_GRAMOS.has(k) && /^\d+(\.\d+)?$/.test(s) ? s + ' g' : s;
}

function specsTarjeta(ficha, catKey) {
  if (!ficha) return [];
  const fuente = (ficha.especs && Object.keys(ficha.especs).length) ? ficha.especs : ficha;
  const quiero = TARJETA[catKey]
    || ((CATEGORIAS[catKey] && CATEGORIAS[catKey].catalogMini && CATEGORIAS[catKey].catalogMini.especs) || []);
  const out = [];
  for (const k of quiero) {
    let v = fuente[k];
    if (v == null || v === '') continue;
    if (Array.isArray(v)) { v = v.filter(Boolean).join(', '); if (!v) continue; }
    if (typeof v === 'boolean') v = v ? 'Sí' : 'No';
    if (typeof v === 'object') continue;
    out.push([ETIQUETA[k] || humano(k), conUnidad(k, v)]);
    if (out.length === 2) break;
  }
  return out;
}

/* EL ID CON EL QUE EL LISTADO CONOCE A ESTE PRODUCTO, y sus otras tiendas.
   Son dos cosas distintas del id que usamos aquí:
   · Para COMPARAR hay que mandar al listado `#comparar=id1,id2` y ahí los ids
     son los del ARRAY DE LA PAGINA. En una categoría plana coinciden con los
     nuestros (salvo que allá son números y aquí cadenas); en una página de
     familias NO: la tarjeta del listado es el MODELO, así que una variante
     compara como su familia (`modeloBase`).
   · La TIENDA del botón de compra sale de `ofertas[]` del propio array, que es
     donde vive la oferta de HONOR. No se asigna una tienda por parecerse a un
     diseño: si no hay oferta vendible de otra tienda, el botón es el de
     Mercado Libre, que es de donde salió el precio. */
/* LAS TIENDAS, Y COMO SE SABE CUAL ES. No se decide por categoría ni por
   parecerse a un diseño: se mira el ENLACE que de verdad vamos a abrir. Hoy
   todos los enlaces del catálogo son de Mercado Libre y el precio y el
   historial de esta página salen de ese enlace, así que el botón grande es el
   de ML; el día que un producto llegue por otra tienda, el botón cambia solo
   porque cambia su enlace. `logo` es un recurso que ya está en el repo. */
const TIENDAS = {
  ml:    { clave: 'ml',    nombre: 'Mercado Libre', corto: 'ML',    logo: '/logomercado-ic.png',          w: 32, h: 22 },
  honor: { clave: 'honor', nombre: 'HONOR',         corto: 'HONOR', logo: '/assets/img/tiendas/honor.svg', w: 54, h: 16 },
  xiaomi: { clave: 'xiaomi', nombre: 'Xiaomi',      corto: 'Xiaomi', logo: '', w: 0, h: 0 },
};
const TIENDA_OTRA = { clave: 'otra', nombre: 'la tienda', corto: 'la tienda', logo: '', w: 0, h: 0 };
function tiendaDe(link, oferta) {
  if (oferta && oferta.link && link === oferta.link && TIENDAS[oferta.tienda]) return TIENDAS[oferta.tienda];
  const u = String(link || '');
  if (/(^|\/\/)([a-z0-9-]+\.)?(meli\.la|mercadolibre\.com)/i.test(u)) return TIENDAS.ml;
  if (/hihonor\.com/i.test(u)) return TIENDAS.honor;
  return TIENDA_OTRA;
}
function botonTienda(link, t, nom, valor) {
  const ic = t.logo ? `<img class="pp-ml-ic" src="${t.logo}" alt="" width="${t.w}" height="${t.h}">` : '';
  return `<a class="pp-ml pp-ml--${t.clave}" href="${esc(link)}" target="_blank" rel="sponsored nofollow noopener" data-pp-ml data-tienda="${esc(t.clave)}" data-n="${esc(nom)}" data-v="${valor}">${ic}<span class="lg">Ver en ${esc(t.nombre)}</span><span class="sm">Ver en ${esc(t.corto)}</span> <span aria-hidden="true">&#8599;</span></a>`;
}

/* AMAZON: EL ENLACE SÍ, EL PRECIO NO, Y NO ES UNA OMISIÓN NUESTRA.
   Las Participation Requirements de Amazon Associates solo dejan enseñar un
   precio si lo sirve Amazon (su propio enlace) o si se obtuvo de la PA API, y
   lo obtenido por la API no se puede guardar más de 24 horas. Esta página vive
   de lo contrario: un histórico de meses, medido por nosotros. Así que de
   Amazon va el BOTÓN y nada más; las cifras de la página son de Mercado Libre
   y lo dicen. Por el mismo motivo tampoco van sus estrellas ni sus reseñas
   (§28) ni sus imágenes, que no se pueden almacenar.
   El enlace se REESCRIBE a su forma canónica `/dp/<ASIN>?tag=…`: el de la base
   puede venir del SiteStripe con cien parámetros de rastreo, y lo único que
   importa es el ASIN y el tag. Sin tag no paga comisión, así que no se publica
   y se reporta — es la misma regla que `check-site.js` hace cumplir. */
const TAG_AMZ = 'guiasdecomp01-20';
function asinDe(u) {
  const m = /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Za-z0-9]{10})(?![A-Za-z0-9])/.exec(u)
         || /[?&]asin=([A-Za-z0-9]{10})(?![A-Za-z0-9])/i.exec(u);
  return m ? m[1].toUpperCase() : null;
}
/* UN ASIN REPARTIDO ENTRE VARIOS PRODUCTOS NO SE PUBLICA (22-dic-2026).
   En la base hay 34 ASIN que están en dos o tres productos a la vez, y casi
   todos son imposibles: el mismo código en un omega 3, una creatina y un
   magnesio. Vienen de altas viejas, no de los enlaces que se pegan hoy. Da
   igual de dónde vengan: solo UNO puede ser el correcto, no sabemos cuál, y
   publicar el botón mandaría a comprar otra cosa. Es la misma regla que el
   Centro ya aplica en la bandeja («un enlace solo puede ser de un producto»),
   aquí al final del camino. Se cuenta sobre la base ENTERA, no por sección,
   porque los repetidos cruzan categorías. */
const ASIN_DE_VARIOS = (() => {
  const donde = new Map();
  for (const [cat, lista] of Object.entries(BASE_DB)) {
    if (!Array.isArray(lista)) continue;
    for (const pr of lista) {
      const a = pr && pr.linkAmz ? asinDe(String(pr.linkAmz)) : null;
      if (!a) continue;
      if (!donde.has(a)) donde.set(a, new Set());
      donde.get(a).add(cat + '|' + pr.id);
    }
  }
  const malos = new Set();
  for (const [a, quienes] of donde) if (quienes.size > 1) malos.add(a);
  return malos;
})();

/* APAGADO (27-dic-2026): estas páginas son historial y avisos de precio, que Amazon no permite
   junto a sus enlaces sin permiso por escrito. Ver `_amazon-permitido.js`. */
const AMAZON_EN_HISTORIAL = false;
function amazonDe(ficha) {
  if (!AMAZON_EN_HISTORIAL) return null;
  const u = String((ficha && ficha.linkAmz) || '').trim();
  if (!u) return null;
  const m = /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Za-z0-9]{10})(?![A-Za-z0-9])/.exec(u)
         || /[?&]asin=([A-Za-z0-9]{10})(?![A-Za-z0-9])/i.exec(u);
  if (!m) return { malo: 'no trae un ASIN' };
  if (!u.includes('tag=' + TAG_AMZ)) return { malo: `no lleva tag=${TAG_AMZ}` };
  const asin = m[1].toUpperCase();
  if (ASIN_DE_VARIOS.has(asin)) return { malo: `apunta al ASIN ${asin}, que en la base está en más de un producto` };
  return { asin, url: `https://www.amazon.com.mx/dp/${asin}?tag=${TAG_AMZ}` };
}

const MALAS_OFERTAS = new Set(['pausada', 'agotado', 'omitida', 'no_existe']);
function otraTienda(src) {
  if (!src || !Array.isArray(src.ofertas)) return null;
  for (const o of src.ofertas) {
    if (o && o.tienda && o.link && typeof o.precio === 'number' && !MALAS_OFERTAS.has(o.estado) && o.tienda !== 'ml') return o;
  }
  return null;
}
function datosListado(s) {
  const cfg = CATEGORIAS[s.cat];
  const out = new Map();
  if (!cfg || !cfg.file) return out;
  try {
    const r = leerArray(join(ROOT, cfg.file), cfg.varName);
    const arr = (r && r.datos) || [];
    for (const x of arr) {
      if (Array.isArray(x.variantes)) {
        const fam = x.modeloBase || x.id;
        for (const v of x.variantes) out.set(String(v.id), { listadoId: String(fam), oferta: otraTienda(v) || otraTienda(x) });
      } else if (x.id != null) {
        out.set(String(x.id), { listadoId: String(x.id), oferta: otraTienda(x) });
      }
    }
  } catch (e) {
    avisos.push(`${s.sec}: no se pudo leer el array de ${cfg.file} (${e.message}); las tarjetas van sin botón de comparar`);
  }
  return out;
}

/* EL NOMBRE DE UNA VARIANTE LLEVA SU CAPACIDAD (21-dic-2026). En las paginas
   de familias (iPhone, Android) el catalogo de avisos guarda el nombre del
   MODELO, no el de la variante: tres iPhone 17 (256 GB, 512 GB y 1 TB) venian
   los tres como «iPhone 17». Eso daba tres paginas con el MISMO titulo que solo
   se diferenciaban en las cifras —contenido casi duplicado, justo lo que un
   buscador lee como generacion en masa— y, por el desempate de slugs, URLs como
   `iphone-16-pro-apple-iphone-16-pro-256gb`.
   Son 88 de 393 paginas, el 22%: no es un caso raro. La clave que identifica la
   variante la declara la seccion (`desambigua`), que es decision de categoria:
   en iPhone es el almacenamiento y en Android la pareja almacenamiento + RAM,
   la misma regla que `_familias-alta.js`. */
function nombreDe(it, ficha, s) {
  const base = String(it.n || '').trim();
  if (!s.desambigua || !ficha) return base;
  const e = ficha.especs || ficha;
  const partes = [];
  for (const k of s.desambigua) {
    const v = e[k];
    if (v == null || v === '') continue;
    const txt = String(v).trim();
    // Si el nombre ya lo dice, no se repite: «iPhone 17 256 GB 256 GB» no.
    const suelto = txt.replace(/\s+/g, '');
    if (base.replace(/\s+/g, '').toLowerCase().includes(suelto.toLowerCase())) continue;
    partes.push(k === 'ram' ? txt + ' RAM' : txt);
  }
  return partes.length ? `${base} ${partes.join(' · ')}` : base;
}

/* LA MARCA TAL COMO ESTA EN LA BASE, o nada. Se mira `marca` en la ficha y en
   sus `especs`, que son los dos sitios donde las categorias la guardan. No se
   saca del nombre: en los titulos de ML la primera palabra es el tipo de
   producto tan a menudo como la marca. */
function marcaDe(ficha) {
  if (!ficha) return null;
  const v = ficha.marca || (ficha.especs && ficha.especs.marca);
  if (v == null || v === '' || typeof v === 'object') return null;
  const t = String(v).trim();
  return t && t !== '-' ? t : null;
}

/* EL CODIGO DE BARRAS, Y SOLO SI ES UNO Y ES VALIDO (23-dic-2026). Google pide
   un identificador universal en Product y `gtin` es el unico que de verdad
   tenemos: lo trae la API de catalogo de ML y lo guarda el alta. Tres candados,
   los tres por lo mismo —un identificador equivocado senala OTRO producto, que
   es peor que no poner ninguno—:
   · solo 12, 13 o 14 digitos (UPC, EAN, GTIN-14). En la base hay 355 valores de
     9, 10 u 11 digitos: esos no son GTIN de nada, son codigos internos del
     vendedor, y se descartan;
   · se comprueba el DIGITO VERIFICADOR, que es lo que distingue un codigo de
     barras de trece cifras cualesquiera (de los 1,919 con largura buena, los
     1,919 pasan: la fuente es limpia, y el candado es para la que no lo sea);
   · si la ficha trae VARIOS, no se pone ninguno. Varios codigos en un catalogo
     de ML son el mismo modelo en presentaciones distintas (colores, tamanos) y
     elegir uno seria decir que nuestra pagina es el de ese color. */
function gtinDe(ficha) {
  if (!ficha) return null;
  /* Dos sitios, el mismo hecho: el campo `gtin` que escribe el alta desde la
     API, y los atributos crudos, donde ML llama al codigo de barras «Universal
     product code», «Codigo universal de producto» o «EAN» segun el vendedor y
     el pais del catalogo. Mirar solo el primero dejaba fuera 42 fichas que lo
     tenian escrito al lado. */
  const crudo = [];
  const campo = ficha.gtin;
  if (campo) crudo.push(...(Array.isArray(campo) ? campo : [campo]));
  const a = ficha._mlAtributos;
  if (a && typeof a === 'object' && !Array.isArray(a)) {
    for (const [k, v] of Object.entries(a)) {
      const n = k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (/universal product code|codigo universal de produ|^ean$/.test(n)) crudo.push(v);
    }
  }
  const lista = crudo
    .map((v) => String(v == null ? '' : v).trim())
    .filter((v) => /^(\d{12}|\d{13}|\d{14})$/.test(v) && digitoOk(v));
  const unicos = [...new Set(lista)];
  return unicos.length === 1 ? unicos[0] : null;
}

/* El digito verificador de GS1: se suman las cifras de derecha a izquierda sin
   contar la ultima, pesando 3 y 1 alternando, y la ultima tiene que ser lo que
   falta para la decena. Vale igual para 12, 13 y 14 cifras. */
function digitoOk(g) {
  const d = [...g].map(Number);
  const cuerpo = d.slice(0, -1).reverse();
  const suma = cuerpo.reduce((a, v, i) => a + v * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (suma % 10)) % 10 === d[d.length - 1];
}

/* LA CONDICION, SOLO DONDE ML LA DICE. No se pone «nuevo» a todos por defecto,
   que es la tentacion: el catalogo de ML tambien tiene fichas reacondicionadas
   —hay una en la base— y afirmar que un reacondicionado es nuevo en los datos
   estructurados es justo la clase de dato falso por el que Google sanciona.
   Sale del atributo crudo de la API (`_mlAtributos`), que en las fichas viene
   con el nombre que ML enseña y en tres idiomas segun el pais del catalogo. */
const CONDICION = {
  new: 'NewCondition', nuevo: 'NewCondition', novo: 'NewCondition',
  used: 'UsedCondition', usado: 'UsedCondition', usada: 'UsedCondition',
  refurbished: 'RefurbishedCondition', reacondicionado: 'RefurbishedCondition',
};
function condicionDe(ficha) {
  const a = ficha && ficha._mlAtributos;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  for (const [k, v] of Object.entries(a)) {
    if (!/cond/i.test(k.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) continue;
    const clave = String(v == null ? '' : v).trim().toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (CONDICION[clave]) return 'https://schema.org/' + CONDICION[clave];
  }
  return null;
}

/* HASTA CUANDO VALE EL PRECIO QUE ACABAMOS DE MEDIR. Google trata una oferta
   con `priceValidUntil` pasado como oferta caducada, asi que la fecha tiene
   que moverse sola: esto lo regenera `precios-por-link.yml` todos los dias a
   las 6:00, asi que el precio de hoy se renueva manana. Se dan TRES dias de
   margen, no uno, por dos razones: una corrida fallida no puede invalidar las
   419 paginas a la vez, y si fallan tres seguidas el precio SI esta viejo y
   que Google deje de creerselo es lo correcto, no un fallo. */
function masDias(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function caracteristicas(ficha, catKey) {
  if (!ficha) return [];
  const fuente = (ficha.especs && Object.keys(ficha.especs).length) ? ficha.especs : ficha;
  const curadas = (CATEGORIAS[catKey] && CATEGORIAS[catKey].catalogMini && CATEGORIAS[catKey].catalogMini.especs) || null;
  const claves = curadas ? curadas.filter((k) => k in fuente) : Object.keys(fuente);
  const out = [];
  for (const k of claves) {
    if (OCULTAS.has(k) || k.startsWith('_')) continue;
    let v = fuente[k];
    if (v == null || v === '' ) continue;
    if (Array.isArray(v)) { v = v.filter(Boolean).join(', '); if (!v) continue; }
    if (typeof v === 'boolean') v = v ? 'Sí' : 'No';
    if (typeof v === 'object') continue;
    out.push([ETIQUETA[k] || humano(k), conUnidad(k, v)]);
    if (out.length >= 12) break;   // una tabla mas larga que esto ya no se lee
  }
  return out;
}

if (!existsSync(HIST)) { console.error('No está scripts/historico-precios.json'); process.exit(1); }
const CANON = JSON.parse(readFileSync(HIST, 'utf8'));
const VENTANA = (CANON.fechas || []).filter((f) => (CANON.fuentes || {})[f] === 'link').sort();
if (!VENTANA.length) { console.error('No hay ni un día medido por enlace: no hay ventana comparable.'); process.exit(1); }
const DESDE = VENTANA[0], HASTA = VENTANA[VENTANA.length - 1];

/* ── utilidades ─────────────────────────────────────────── */
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n) => '$' + Math.round(n).toLocaleString('es-MX');
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaLarga = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]} de ${MES[+m[2] - 1]}` : ''; };
const fechaCorta = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]} ${MES3[+m[2] - 1]}` : ''; };

/* Productos a los que se les corrigió el nombre después de publicar su página: conservan la
 * dirección con la que ya están indexados. Sin esto la página vieja se borra y queda en 404. */
const SLUG_FIJO = {
  // 27-dic-2026: su RAM anunciada incluía memoria virtual; se corrigió el dato, no la dirección.
  'celulares_android|android-doogee-bladegtpro-512gb-32gb': 'doogee-bladegtpro-512-gb-32-gb-ram',
  'celulares_android|android-doogee-note58-pro-256gb-32gb': 'doogee-note58-pro-256-gb-32-gb-ram',
  'celulares_android|android-doogee-s200e-256gb-48gb': 'doogee-s200e-256-gb-48-gb-ram',
  'celulares_android|android-doogee-v-max-2-512gb-48gb': 'doogee-v-max-2-512-gb-48-gb-ram',
  'celulares_android|android-oscal-flat-3c-mini-32gb-12gb': 'oscal-flat-3c-mini-32-gb-12-gb-ram',
  'celulares_android|android-doogee-s-cyber-256gb-20gb': 'doogee-s-cyber-256-gb-20-gb-ram',
  'celulares_android|android-doogee-s119-512gb-32gb': 'doogee-s119-512-gb-32-gb-ram',
  'celulares_android|android-blackview-bv4800-pro-128gb-12gb': 'blackview-bv4800-pro-128-gb-12-gb-ram',
  'proteina|164': 'birdman-birdman-creatina-monohidratada-proteina-performance-1-14kg-sab',
  'laptops|14': 'apple-macbook-air-13-m5-16gb-512gb-azul-cielo',
  'laptops|22': 'apple-macbook-air-13-m5-16gb-512gb-blanco-estelar',
  'laptops|30': 'acer-nitro-v-16s-ryzen-7-260-32gb-1tb-rtx-5060-gaming',
  'laptops|69': 'lenovo-ideapad-slim-3-ryzen-5-7520u-8gb-256gb-azul',
  'videojuegos_consolas|4': 'asus-ally-rog-ally-xbox-rc73ya-xb-ally-z2a-16-16-gb-blanco',
  // 26-dic-2026: su enlace abría otra capacidad u otro modelo; cambió el nombre, no la dirección.
  'celulares_android|android-honor-600-5g-256gb-8gb': 'honor-600-5g-256-gb-8-gb-ram',
  'celulares_android|android-doogee-b10-pro-256gb-64gb': 'doogee-b10-pro-256-gb-64-gb-ram',
  'celulares_android|android-huawei-nova-512gb-12gb': 'huawei-nova-512-gb-12-gb-ram',
  'celulares_android|android-motorola-signature-1024gb-16gb': 'motorola-edge-60-signature-1024-gb-16-gb-ram',
  'celulares_android|android-nubia-z70-ultra-256gb-12gb': 'nubia-z70-ultra-256-gb-12-gb-ram',
  'celulares_android|android-realme-edicion-harry-potter-256gb-12gb': 'realme-edicion-harry-potter-256-gb-12-gb-ram',
  'celulares_android|android-vivo-x300-512gb-16gb': 'vivo-x300-512-gb-16-gb-ram',
  'celulares_android|android-xiaomi-17t-512gb-12gb': 'xiaomi-17t-512-gb-12-gb-ram',
  'celulares_android|android-xiaomi-17t-pro-256gb-12gb': 'xiaomi-17t-pro-256-gb-12-gb-ram',
  'celulares_android|android-xiaomi-redmi-note-15-pro-256gb-8gb-2': 'xiaomi-redmi-note-15-pro-256-gb-8-gb-ram',
  'celulares_android|android-samsung-sm-f966blgmltm-512gb-12gb': 'samsung-sm-f966blgmltm-512-gb-12-gb-ram',
};

/* Páginas de un producto que resultó ser OTRO que ya tenemos (la misma publicación dada de alta dos
 * veces). En vez de borrarse y dar 404, la dirección vieja lleva a la del producto que se queda. */
const REDIRIGIDAS = {
  consolas: { 'consola-nintendo-switch-super-mario-bros-wonder-suscripcion-nso': 'consola-nintendo-switch-super-mario-bros-wonder-3m-nso' },
  android: {
    'samsung-nano-sim-256-gb-12-gb-ram': 'samsung-galaxy-s25-ultra-256-gb-12-gb-ram',
    // El que se queda (128 GB) no tiene página de historial: con «/» lleva a esa dirección tal cual.
    'google-pixel-10-256-gb-12-gb-ram': '/celulares/android/',
  },
  laptops: { 'apple-macbook-air-15-m5-16gb-512gb-azul-cielo': 'apple-macbook-air-13-m5-16gb-512gb-azul-cielo' },
};
const htmlRedireccion = (url) => `<!DOCTYPE html>
<html lang="es-MX">
<head>
<meta charset="UTF-8">
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="${url}">
<meta http-equiv="refresh" content="0;url=${url}">
<title>Redirigiendo…</title>
<script>window.location.replace("${url}")</script>
<script>(function(){try{var s=null;try{s=localStorage}catch(e){}if(/[?&]bot=off/.test(location.search)){if(s)s.removeItem('cmx-bot');return}var b=/[?&]bot=claude/.test(location.search)||/ Claude\\/\\d/.test(navigator.userAgent)||!!(s&&s.getItem('cmx-bot'));if(b&&s)s.setItem('cmx-bot','1');if(b||location.protocol==="file:"||/^(localhost|127\\.0\\.0\\.1|\\[::1\\]|::1)$|\\.local$|\\.test$|\\.netlify\\.app$/.test(location.hostname)){window['ga-disable-G-9TKZ4ER13X']=true;if(window.console&&console.info)console.info('[comparalo] GA4 apagado: revision o fuera de produccion')}}catch(e){}})();</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-9TKZ4ER13X"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-9TKZ4ER13X');</script>
</head>
<body>
<p>Redirigiendo… <a href="${url}">Haz clic si no redirige automáticamente</a></p>
<script src="/js/onboarding.js" defer></script>
</body>
</html>
`;

/* PÁGINAS QUE SE CONSERVAN AUNQUE HOY NO TENGAN HISTORIAL (25-dic-2026, decisión de Alan). Ya estaban
 * indexadas: a cinco se les corrigió el enlace y su serie empezó de cero, y una se quedó sin enlace.
 * Borrarlas dejaría un 404 a quien llega de Google. Van sin curva ni cifras viejas, y con el precio
 * de hoy solo si su enlace es el que se revisa a diario. En cuanto el producto vuelve a cumplir, su
 * página completa se escribe en la misma dirección: no hay que quitarlo de aquí. */
const CONSERVADAS = {
  'celulares_iphone|apple-iphone-18-pro-256gb-esim': 'iphone-18-pro-256-gb',
  'celulares_iphone|apple-iphone-18-pro-max-256gb-esim-ml-1': 'iphone-18-pro-max-256-gb',
  'celulares_android|android-motorola-edge-70-fusion-256gb-8gb': 'motorola-edge-70-fusion-256-gb-8-gb-ram',
  'omega3|8': 'vitanna-omega-3-epax-salmon-noruego-epa-600mg-dha-400mg-120-capsulas',
  'creatina|6': 'dragon-pharma-creatina-monohidratada-micronizada-sin-sabor-300-g',
  'proteina|21': 'birdman-falcon-performance-chocolate',
};
/* ¿El enlace de la página es el que la corrida de precios abre a diario? */
const enlaceVigente = (ficha, it) => !!(ficha && it.l && ficha.linkML === it.l && !ficha.pausaML
  && ficha.activo !== false && !ficha._eliminado);

function slugificar(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/g, '');
}

/* Una serie puede venir partida ("cat|id", "cat|id#2") cuando el producto cambió
   de publicación. Son publicaciones DISTINTAS y no se empalman: vale la última,
   que es la del enlace que la página publica hoy. */
function serieDe(claveHist, id) {
  const base = claveHist + '|' + id;
  const ks = Object.keys(CANON.series || {}).filter((k) => k === base || k.startsWith(base + '#')).sort();
  return ks.length ? CANON.series[ks[ks.length - 1]] : null;
}

/* Precio de cada día de la ventana. Un día fuera de todo tramo es un HUECO y
   entra como null: no se rellena con el precio de al lado. */
function serieDiaria(serie) {
  if (!serie) return null;
  const cambios = (serie.p || []).slice().sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const tramos = serie.r || [];
  if (!cambios.length || !tramos.length) return null;
  return VENTANA.map((f) => {
    if (!tramos.some(([a, b]) => f >= a && f <= b)) return { f, v: null };
    let v = null;
    for (const [cf, cp] of cambios) { if (cf <= f) v = cp; else break; }
    return { f, v };
  });
}

function resumen(dias) {
  if (!dias) return null;
  const con = dias.filter((d) => d.v != null);
  if (!con.length) return null;
  let min = con[0], max = con[0], cambios = 0;
  for (const d of con) { if (d.v < min.v) min = d; if (d.v > max.v) max = d; }
  for (let i = 1; i < con.length; i++) if (con[i].v !== con[i - 1].v) cambios++;
  return { n: con.length, huecos: dias.length - con.length, min, max, cambios, ultimo: con[con.length - 1], primero: con[0] };
}

/* Curva en SVG SERVIDO: la pinta el servidor, no el navegador, porque el punto
   de estas páginas es que la lean los robots que no ejecutan JavaScript. Cada
   racha sin huecos es su propia polilínea, así que un hueco se ve como un corte
   y no como una línea recta que nadie midió. */
/* LA GRAFICA. Tres decisiones que no son de estilo:
   · Los textos de los ejes van en HTML, FUERA del SVG. Dentro, el viewBox los
     encoge con el dibujo: a 343 px de ancho un número de 11 px se queda en 6 y
     no se lee. En HTML miden lo mismo en el móvil que en el escritorio.
   · El SVG dibuja solo las líneas, estirado al hueco
     (`preserveAspectRatio="none"` + `non-scaling-stroke`, que mantiene el
     grosor). Los puntos y el tooltip son HTML colocados por porcentaje, así
     que no se deforman con el estirado.
   · La escala se redondea a cifras legibles ($25,000 / $27,000 / $29,000) que
     ENVUELVEN los datos. Redondear la escala no toca ningún dato: la línea
     sigue en su sitio y ningún día inventa precio. Los días sin registro no se
     unen con línea ni se interpolan, y su punto dice «sin registro». */
function escalaBonita(lo, hi) {
  const span = Math.max(hi - lo, 1);
  const bruto = span / 2;
  const mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= bruto) || mag * 10;
  const bajo = Math.floor(lo / paso) * paso;
  let alto = Math.ceil(hi / paso) * paso;
  if (alto === bajo) alto = bajo + paso;
  return { bajo, alto, paso };
}
function curva(dias, r) {
  const n = dias.length;
  if (n < 2) return '';
  const { bajo, alto } = escalaBonita(Math.min(r.min.v, r.max.v), Math.max(r.min.v, r.max.v));
  const rango = alto - bajo || 1;
  const PADV = 10;                                   // aire arriba y abajo para que el punto no se corte
  const fx = (i) => (i / (n - 1));                   // 0..1 a lo ancho
  const fy = (v) => 1 - (v - bajo) / rango;          // 0..1 de arriba abajo
  const X = (i) => (fx(i) * SVG_W).toFixed(1);
  const Y = (v) => (PADV + fy(v) * (SVG_H - PADV * 2)).toFixed(1);

  const tramos = []; let act = [];
  dias.forEach((d, i) => {
    if (d.v == null) { if (act.length > 1) tramos.push(act); act = []; return; }
    act.push(X(i) + ',' + Y(d.v));
  });
  if (act.length > 1) tramos.push(act);
  const lineas = tramos.map((t) => `<polyline points="${t.join(' ')}"/>`).join('');

  /* Rejilla: una línea por cada etiqueta del eje, para poder leer la altura. */
  const marcas = [alto, (alto + bajo) / 2, bajo];
  const rejilla = marcas.map((v) => `<line x1="0" x2="${SVG_W}" y1="${Y(v)}" y2="${Y(v)}"/>`).join('');

  const pct = (v) => (v * 100).toFixed(2);
  const marca = (f, v, clase) => {
    const i = dias.findIndex((d) => d.f === f);
    return i < 0 ? '' : `<span class="pp-mk ${clase}" style="left:${pct(fx(i))}%;top:${pct((PADV + fy(v) * (SVG_H - PADV * 2)) / SVG_H)}%"></span>`;
  };

  /* Un punto por día para el cursor y el toque. Los días sin registro también
     llevan el suyo y dicen que no hay dato, en vez de callar. */
  const hits = dias.map((d, i) => {
    const l = pct(fx(i));
    const t = d.v == null ? '' : ` data-t="${pct((PADV + fy(d.v) * (SVG_H - PADV * 2)) / SVG_H)}"`;
    return `<span class="pp-hit" style="left:${l}%" data-l="${l}"${t} data-f="${esc(fechaCorta(d.f))}" data-p="${d.v == null ? 'Sin registro' : esc(money(d.v))}"></span>`;
  }).join('');

  /* Hasta 4 fechas en el eje: más se enciman en un móvil. Siempre la primera y
     la última, que son las que acotan el periodo. */
  const cuantas = Math.min(4, n);
  const idx = [...new Set(Array.from({ length: cuantas }, (_, k) => Math.round(k * (n - 1) / (cuantas - 1))))];
  const ejeX = idx.map((i) => `<span style="left:${pct(fx(i))}%">${esc(fechaCorta(dias[i].f))}</span>`).join('');

  return `<div class="pp-chart">
      <div class="pp-ejeY" aria-hidden="true"><span>${money(alto)} MXN</span><span>${money(marcas[1])}</span><span>${money(bajo)}</span></div>
      <div class="pp-plot" data-pp-plot role="img" aria-label="Precio de los últimos ${r.n} días: mínimo ${money(r.min.v)} el ${fechaLarga(r.min.f)}, máximo ${money(r.max.v)} el ${fechaLarga(r.max.f)}. El detalle día por día está en la tabla de abajo.">
        <svg class="pp-svg" viewBox="0 0 ${SVG_W} ${SVG_H}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><g class="pp-rej">${rejilla}</g><g class="pp-g">${lineas}</g></svg>
        ${marca(r.min.f, r.min.v, 'pp-lo')}${marca(r.max.f, r.max.v, 'pp-hi')}
        <span class="pp-cur" hidden></span>
        ${hits}
        <span class="pp-tip" hidden></span>
      </div>
      <div class="pp-ejeX" aria-hidden="true">${ejeX}</div>
    </div>`;
}

/* ── la página ──────────────────────────────────────────── */
const COLA = ': precio e historial';
/* EL RECORTE ES POR PALABRAS, NUNCA POR LETRAS (22-dic-2026). Hasta hoy se
   comia el centro letra a letra y conservaba la ultima palabra, y eso dejaba
   titulos como «Cafetera Espresso Automática Maquina de Exp… Bares»: parte el
   termino por el que la pagina podria posicionar y conserva una palabra
   («Bares») que no identifica nada. Lo dijo una auditoria externa y tenia
   razon. Ahora se cortan PALABRAS ENTERAS desde el principio del nombre, que
   es donde los vendedores de ML ponen el producto de verdad («Cafetera
   Espresso Automática») antes de la retahila de adjetivos.
   Sin puntos suspensivos cuando solo se recorta la cola: el titulo no tiene
   que ser el nombre completo, y un «…» ahi solo gasta caracteres. Donde si
   van es en el desempate de `ponerTitulos`, porque ahi marcan una elision real
   entre la cabeza y lo que distingue.
   DOS TOPES. El blando son 60, que es donde Google corta en pantalla; el duro
   son 70, el de check-site.js, y solo lo usa el desempate cuando necesita el
   trozo que distingue. Se mide sobre el texto YA ESCAPADO: un `&` pasa a
   `&amp;` y son 4 caracteres mas, asi que medir antes de escapar dejaba
   titulos de 75 donde el tope es 70. check-site.js mide el HTML. */
const TOPE_TITULO = 70, TOPE_BLANDO = 60;
/* Las palabras que quepan en `max` caracteres ya escapados. Si ni la primera
   cabe, se corta esa palabra: mas vale un titulo feo que uno vacio. */
function cortarPalabras(nom, max) {
  if (esc(nom).length <= max) return nom;
  const pal = String(nom).split(/\s+/).filter(Boolean);
  let out = '';
  for (const w of pal) {
    const t = out ? out + ' ' + w : w;
    if (esc(t).length > max) break;
    out = t;
  }
  if (!out) { out = pal[0] || nom; while (out.length > 1 && esc(out).length > max) out = out.slice(0, -1); }
  out = out.replace(/[\s,.\-+·]+$/, '');
  /* NI UNA PREPOSICION COLGANDO. Cortar por palabras dejaba «Cafetera Espresso
     Automática Maquina de: precio e historial»: el «de» anuncia algo que ya no
     esta y se lee como un titulo roto, que es la mitad del problema que vinimos
     a arreglar. Se quitan de la cola mientras haya, y nunca la ultima palabra
     que quede —un titulo vacio es peor—. */
  const COLGANTES = /\s(de|del|la|el|los|las|un|una|y|o|con|para|en|a|al|por|sin|su|sus|que)$/i;
  while (COLGANTES.test(out) && out.trim().includes(' ')) {
    const corto = out.replace(COLGANTES, '').replace(/[\s,.\-+·]+$/, '');
    if (!corto || !corto.trim()) break;
    out = corto;
  }
  return out;
}
function recortar(nom, cola = COLA, tope = TOPE_BLANDO) {
  if (esc(nom + cola).length <= tope) return nom + cola;
  const corto = cortarPalabras(nom, Math.max(tope - esc(cola).length, 12));
  if (corto && esc(corto + cola).length <= tope) return corto + cola;
  // Ni una palabra cabe en el tope blando: se permite el duro antes de rendirse.
  const largo = cortarPalabras(nom, Math.max(TOPE_TITULO - esc(cola).length, 12));
  return (largo || nom.slice(0, 12)) + cola;
}
/* TITULOS UNICOS POR CONSTRUCCION (21-dic-2026). Los nombres SI son distintos;
   el que los igualaba era el recorte. Pasó tres veces conservando la cola y
   otras cuatro conservando la ultima palabra, porque a veces lo que difiere
   esta en el centro («… Sabor Chocolate AMZ» / «… Sabor Vainilla AMZ»). Dos
   paginas con el mismo titulo son, para un buscador, la misma pagina: una se
   queda fuera y encima parecen plantilla.
   Asi que el titulo no se decide producto a producto, sino viendo a los demas:
   a los que chocan se les quita el principio COMUN y se conserva el trozo en
   que se separan, que es el unico que los identifica. */
function ponerTitulos(aptos, usados) {
  for (const p of aptos) p.titulo = recortar(p.n);
  const grupos = new Map();
  for (const p of aptos) {
    const k = p.titulo;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(p);
  }
  for (const [, grupo] of grupos) {
    const choca = grupo.length > 1 || usados.has(grupo[0].titulo);
    if (!choca) { usados.add(grupo[0].titulo); continue; }
    // Lo que comparten todos al principio no distingue a ninguno.
    let comun = 0;
    if (grupo.length > 1) {
      const a = grupo[0].n;
      comun = a.length;
      for (const o of grupo.slice(1)) {
        let i = 0;
        while (i < comun && i < o.n.length && a[i] === o.n[i]) i++;
        comun = i;
      }
      comun = a.lastIndexOf(' ', comun) + 1;   // no cortar una palabra por la mitad
    }
    for (const p of grupo) {
      const dist = p.n.slice(comun).trim().replace(/^[\s,.\-+·]+/, '');
      /* SIEMPRE cabeza + lo que distingue. Quedarse solo con lo que distingue
         daba titulos unicos pero inservibles —«Chocolate AMZ: precio e
         historial», sin el nombre del producto—, que es peor que el duplicado:
         nadie busca eso y el titulo es lo primero que lee un buscador. */
      let t;
      if (!dist) { t = recortar(p.n); }
      else {
        /* Aqui si se usa el tope DURO: el trozo que distingue es lo unico que
           separa esta pagina de su hermana, asi que vale gastar los 10
           caracteres de mas antes que publicar dos titulos iguales. La cabeza
           se corta por palabras, igual que el resto. */
        let corte = 34;
        do {
          const cabeza = cortarPalabras(p.n, corte);
          t = recortar(`${cabeza}… ${dist}`, COLA, TOPE_TITULO);
          corte -= 4;
        } while (usados.has(t) && corte > 10);
      }
      p.titulo = t;
      usados.add(t);
    }
  }
}

/* EL PUENTE AL LISTADO (21-dic-2026). Las 109 primeras paginas nacieron
   HUERFANAS: ninguna pagina del sitio enlazaba a /precios/, asi que solo se
   llegaba por el sitemap. Eso no es solo trafico perdido; una pagina que solo
   existe en el sitemap es un patron que Google asocia con generacion en masa,
   justo lo que estas paginas NO son.
   El listado conoce el `id` de cada producto, no el slug, asi que aqui se le
   deja el mapa. Mismo patron que el blob del minimo de 30 dias, anclado al
   bloque de pausas, y se LEE DIFERIDO en cmx-list.js: ese fue el fallo que
   dejo la fase 2 rota en vivo (el blob se escribe DESPUES del <script> del
   listado en varias paginas, asi que leerlo al cargar lo encuentra vacio). */
function enlacesListado(s, cat, aptos) {
  const archivo = (CATEGORIAS[s.cat] && CATEGORIAS[s.cat].file) || null;
  if (!archivo) { avisos.push(`${s.sec}: la categoría no declara página en categorias.js`); return; }
  const ruta = join(ROOT, archivo);
  if (!existsSync(ruta)) { avisos.push(`${s.sec}: no existe ${archivo}`); return; }
  const blob = {};
  for (const p of aptos) blob[p.id] = p.slug;
  const tag = `<script type="application/json" id="cl-ppag" data-sec="${s.sec}">${JSON.stringify(blob)}</script>`;
  const antes = readFileSync(ruta, 'utf8');
  let nuevo = antes;
  if (/<script type="application\/json" id="cl-ppag"[\s\S]*?<\/script>/.test(nuevo)) {
    nuevo = nuevo.replace(/<script type="application\/json" id="cl-ppag"[\s\S]*?<\/script>/, tag);
  } else if (/<script type="application\/json" id="cl-min30"[\s\S]*?<\/script>/.test(nuevo)) {
    nuevo = nuevo.replace(/(<script type="application\/json" id="cl-min30"[\s\S]*?<\/script>)/, `$1\n${tag}`);
  } else if (/<script type="application\/json" id="pausas">[\s\S]*?<\/script>/.test(nuevo)) {
    nuevo = nuevo.replace(/(<script type="application\/json" id="pausas">[\s\S]*?<\/script>)/, `$1\n${tag}`);
  } else {
    avisos.push(`${s.sec}: ${archivo} no tiene dónde anclar el mapa de enlaces (ni min30 ni pausas)`);
    return;
  }
  if (nuevo !== antes && !DRY) writeFileSync(ruta, nuevo);
  if (nuevo !== antes) listados++;
}

/* La página de una CONSERVADA: la misma de siempre —cabecera, características, comparables y
   panel— sin nada que dependa de un historial que hoy no existe. */
function paginaConservada(p, s, vecinos, vivo) {
  const url = `${BASE}/precios/${s.sec}/${p.slug}/`;
  const nomD = cortarPalabras(p.n, 52);
  const cola = vivo ? ': precio de hoy' : ': otras opciones';
  p.titulo = cortarPalabras(p.n, 68 - cola.length) + cola;
  const f = { f: HASTA, v: p.hoy };
  let html = pagina(p, s, { n: 1, huecos: 0, min: f, max: f, cambios: 0, ultimo: f, primero: f }, [f], p.hoy, vecinos);
  const entre = (a, b, nuevo) => {
    const i = html.indexOf(a), j = html.indexOf(b, i);
    if (i < 0 || j < 0) throw new Error(`${p.slug}: no encuentro «${a}» … «${b}»`);
    html = html.slice(0, i) + nuevo + html.slice(j);
  };
  const desc = vivo
    ? `${nomD} cuesta hoy ${money(p.hoy)} en Mercado Libre. Compáralo con ${p.todas} ${p.plural} que seguimos a diario.`
    : `Hoy no tenemos un enlace para comprar ${nomD}. Compara otras opciones con precio de hoy.`;
  html = html.replace(/(<meta (?:name|property)="(?:og:|twitter:)?description" content=")[^"]*/g, (_, a) => a + esc(desc));

  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n<\/script>/)[1]);
  ld['@graph'] = ld['@graph'].filter((n) => n['@type'] !== 'FAQPage' && (vivo || n['@type'] !== 'Product'));
  for (const n of ld['@graph']) {
    if (n['@type'] === 'WebPage') { n.description = desc; if (!vivo) delete n.about; }
    if (n['@type'] === 'Product') n.description = desc;
  }
  entre('<script type="application/ld+json">', '</script>\n<link rel="stylesheet"', `<script type="application/ld+json">\n${JSON.stringify(ld)}\n`);

  const aCategoria = `<a class="pp-ml pp-ml--cat" href="${p.listado}">Ver ${p.todas} ${esc(p.plural)}</a>`;
  entre('<p class="pp-sub">', '\n      </div>', vivo
    ? `<p class="pp-sub">Precio de su publicación en Mercado Libre, comprobado el ${fechaLarga(HASTA)}.</p>`
    : '<p class="pp-sub">Hoy no tenemos un enlace para comprarlo, así que no mostramos precio.</p>');
  if (!vivo) entre('<div class="pp-hd-cta">', '\n    </header>', `<div class="pp-hd-cta">${aCategoria}</div>`);
  /* De las cifras a las características solo queda el precio de hoy, y el aviso si hay enlace:
     sin él no se le mide el precio y ese aviso no saldría nunca. */
  entre('<section class="pp-cifras"', p.especs.length ? '<section class="pp-especs">' : '<section class="pp-ofrece">', vivo
    ? `<section class="pp-cifras pp-cifras--una" aria-label="Precio de hoy">
      <div class="pp-c pp-c-hoy"><span>Hoy</span><strong>${money(p.hoy)}</strong></div>
    </section>

    <p class="pp-veredicto">Todavía no tenemos suficientes días registrados de esta publicación para mostrar su historial. La gráfica aparecerá aquí cuando los tengamos. ${aCategoria}</p>

    <div class="pp-alerta" data-pp-alerta></div>

    ` : `<p class="pp-veredicto">Mientras vuelve, compara <a href="${p.listado}">${p.todas} ${esc(p.plural)}</a>: tienen enlace y precio de hoy.</p>

    `);
  entre('<section class="pp-ofrece">', '<p class="pp-volver">', '');
  if (!vivo) {
    entre('<p class="pp-nota">', '</p>', '<p class="pp-nota">Los enlaces son de afiliado: si compras ahí, nos pagan una comisión sin que a ti te cueste más.');
    if (p.especs.length) entre('<p class="pp-fuente">Características', '</p>', '<p class="pp-fuente">Características de la ficha de catálogo de Mercado Libre.');
    // El precio de este producto ya no se sabe: nada se compara contra él.
    entre('<p class="pp-rail-int">', '</p>', '<p class="pp-rail-int">Otras opciones, cada una con su propio historial.');
    html = html.replace(/\n *<span class="pp-v-d">[^<]*<\/span>/g, '').replace(/ data-precio="[^"]*"/, ' data-precio=""');
  }
  return html;
}

function pagina(p, s, r, dias, hoy, vecinos) {
  const tienda = tiendaDe(p.l, p.oferta);
  const url = `${BASE}/precios/${s.sec}/${p.slug}/`;
  const nom = p.n;
  /* El título lleva el nombre y la palabra que describe la página. Se recorta
     por el nombre, nunca por «precio e historial», que es por lo que posiciona.
     check-site.js falla por encima de 70. */
  const titulo = p.titulo || recortar(nom);
  const enMin = hoy <= r.min.v;
  const dif = hoy - r.min.v;
  /* LA DESCRIPCION SE ARMA POR FRASES, NO SE REBANA (22-dic-2026). Antes era
     una sola cadena a la que se le quitaban letras hasta caber en 160, y con
     un nombre de vendedor de ML —que son de 100 caracteres— el resultado
     terminaba a media palabra: «… En los últimos 25 días su mínimo f». Lo que
     ve quien busca es eso, cortado, y lo reporto una auditoria externa.
     Ahora: el nombre entra RECORTADO POR PALABRAS y las frases se suman
     mientras quepan, así que lo que se publica siempre son frases enteras. El
     orden es el de su valor: el precio de hoy primero, porque es a lo que se
     viene; el minimo y el maximo despues, que es lo que esta pagina tiene y
     ninguna otra; y el aviso al final, que es lo unico prescindible.
     check-site.js exige entre 25 y 160 sobre el HTML ya escapado. */
  const nomD = cortarPalabras(nom, 52);
  let desc = '';
  for (const frase of [
    `Precio de hoy de ${nomD}: ${money(hoy)}.`,
    `En ${r.n} días su mínimo fue ${money(r.min.v)} y su máximo ${money(r.max.v)}.`,
    'Te avisamos por correo si baja.',
  ]) {
    const t = desc ? desc + ' ' + frase : frase;
    if (esc(t).length > 160) break;
    desc = t;
  }
  /* Red de seguridad: si ni la primera frase cabe (un nombre con muchos `&`,
     que escapan a 5 caracteres), se recorta el nombre hasta que quepa. Nunca
     se corta la cadena ya formada. */
  if (!desc) {
    let n2 = nomD;
    while (n2 && esc(`Precio de hoy de ${n2}: ${money(hoy)}.`).length > 160) n2 = cortarPalabras(n2, esc(n2).length - 4);
    desc = `Precio de hoy de ${n2 || nom.slice(0, 20)}: ${money(hoy)}.`;
  }
  const img = p.i || `${BASE}/fotos/og/suplementos-og.jpg`;

  /* PREGUNTAS Y RESPUESTAS. No son adorno de SEO: son las cuatro cosas que
     alguien teclea en Google o le pregunta a un asistente sobre un producto, y
     van con `FAQPage` en el JSON-LD para que la respuesta se pueda citar sin
     leer la maqueta. Cada respuesta se basta sola —lleva el nombre, la cifra y
     la fecha— porque un asistente cita la respuesta, no la página.
     TODAS SALEN DE LAS CIFRAS DE ESTE PRODUCTO. Es lo que las salva de ser
     relleno repetido en 390 páginas: cambian el precio, el mínimo, su fecha,
     los días registrados, los cambios y los huecos. Un bloque idéntico en las
     390 sería justo el contenido de plantilla que un buscador castiga. */
  const faq = [[
    `¿Cuánto cuesta ${nom}?`,
    `Hoy cuesta ${money(hoy)} en ${tienda.nombre}. Es el precio de la publicación a la que lleva nuestro enlace —el que verás al dar clic—, comprobado el ${fechaLarga(HASTA)}. En los ${r.n} días que llevamos registrándolo, su mínimo fue ${money(r.min.v)} y su máximo ${money(r.max.v)}.`,
  ], [
    `¿Cuál ha sido el precio más bajo de ${nom}?`,
    enMin
      ? `${money(r.min.v)}, que es el de hoy: está en su precio más bajo desde que lo seguimos, el ${fechaLarga(DESDE)}.`
      : `${money(r.min.v)}, el ${fechaLarga(r.min.f)}. Hoy está ${money(dif)} por encima de ese mínimo.`,
  ], [
    `¿Va a bajar de precio ${nom}?`,
    `Nadie lo sabe, y no te vamos a decir que sí para que compres hoy. Lo que sí sabemos es lo que ha hecho: ${r.cambios === 0
      ? `en estos ${r.n} días no cambió de precio ni una vez`
      : `en estos ${r.n} días cambió de precio ${r.cambios} ${r.cambios === 1 ? 'vez' : 'veces'}`}. Si dejas tu correo en esta página, te escribimos el día que baje, con su historial; si no baja, no te escribimos.`,
  ], [
    `¿Dónde se puede ver el historial de precios de ${nom}?`,
    `En esta página, día por día: la tabla trae el precio de cada uno de los ${r.n} días registrados desde el ${fechaLarga(DESDE)}${r.huecos
      ? `, más los ${r.huecos} ${r.huecos === 1 ? 'día' : 'días'} en que la publicación estuvo pausada o sin stock, marcados como «sin registro» en vez de rellenados`
      : ', sin un solo hueco'}. Lo registra comparalo.mx abriendo esa publicación cada día; Mercado Libre no publica el histórico de una publicación ajena.`,
  ]];

  /* LA QUINTA PREGUNTA SOLO EXISTE SI HAY ENLACE DE AMAZON, y la respuesta es
     que no damos esa cifra. Se escribe igual porque es LO QUE SE PREGUNTA —en
     un producto que está en las dos tiendas, «¿dónde está más barato?» es la
     pregunta— y porque callarla deja a quien lee creyendo que el precio de
     arriba es el de Amazon. Decir por qué no está, y llevar a verla, es más
     útil que una cifra de hace una semana, que es lo único que podríamos
     publicar sin saltarnos las reglas de Amazon. */
  if (p.amz) faq.push([
    `¿Cuánto cuesta ${nom} en Amazon?`,
    `Ese precio no se publica aquí: Amazon solo permite enseñarlo si se obtiene de su API en ese momento, y lo que esta página mide cada día es la publicación de Mercado Libre, donde hoy cuesta ${money(hoy)}. En Amazon México es el ASIN ${p.amz.asin}; el botón «Ver precio en Amazon» de esta página abre su ficha para que veas el de hoy.`,
  ]);

  /* LO QUE OFRECEMOS, con las cifras de ESTE producto. Dos motivos para que
     esté escrito en la página y no solo implícito en la gráfica: quien llega
     de un buscador no sabe quiénes somos ni por qué creernos, y un asistente
     que recomiende dónde ver un historial necesita leer en texto qué hacemos
     y con qué método. Nada aquí es una promesa: cada punto es comprobable en
     la misma página. */
  const ofrece = [
    [`Lo medimos, no lo estimamos`, `Cada día abrimos la publicación de ${esc(nom)} a la que lleva nuestro enlace y anotamos el precio que verías tú, no la oferta más barata del catálogo. Llevamos ${r.n} días así.`],
    [`No rellenamos lo que no vimos`, r.huecos
      ? `${r.huecos} ${r.huecos === 1 ? 'día' : 'días'} de estos ${r.n + r.huecos} la publicación estuvo pausada o sin stock. ${r.huecos === 1 ? 'Ese día sale' : 'Esos días salen'} como «sin registro» y la línea se corta ahí: un hueco inventado sería un precio que nadie vio.`
      : `Registramos los ${r.n} días sin un solo hueco. Cuando falta uno —publicación pausada o sin stock— lo marcamos como «sin registro» y cortamos la línea, en vez de rellenarlo.`],
    [`Te avisamos solo si baja`, `Dejas tu correo aquí arriba y te escribimos el día que ${esc(nom)} baje de precio, con su histórico en el mismo correo. No mandamos un boletín diario ni «sigue igual».`],
    /* `p.todas` es el ARTÍCULO («todos los» / «todas las»), no una cifra: aquí
       hace falta el número, que es lo que distingue esta página de las otras
       389 y lo que de verdad contesta «¿contra cuántos lo comparo?». Lo pone
       `p.conPagina`: cuántos de esta categoría tienen su propio historial. */
    /* Dos concordancias que fallaban y que CLAUDE.md ya avisa: el género sale
       del registro (`p.art`), nunca de la terminación —«los otros 78
       cafeteras»—, y el número va en singular cuando es uno —«las mismas 1
       características»—. */
    [`Lo comparas con los de al lado`, `${esc(nom)} se enfrenta a ${p.conPagina > 1
      ? `${p.art === 'las' ? 'las otras' : 'los otros'} ${p.conPagina - 1} ${esc(p.plural)} de la categoría que también tienen historial`
      : `${esc(p.todas)} ${esc(p.plural)} de la categoría`}${p.especs.length
      ? `, con ${p.especs.length === 1 ? 'la misma característica enfrentada' : `las mismas ${p.especs.length} características enfrentadas`}`
      : ''}, y cada uno trae su propia curva de precio.`],
  ];

  /* LA MARCA, SOLO SI LA SABEMOS. Sale de la ficha de la base —el mismo sitio
     del que salen las caracteristicas— y NO se deduce del nombre: la primera
     palabra de un titulo de ML es «Cafetera» igual de a menudo que «Oster», y
     una marca inventada en 390 fichas es peor que ninguna. Google la pide como
     recomendada en Product.

     `sku` SIGUE SIN PONERSE, y la pregunta vuelve cada vez que una auditoria
     pide «identificadores» (23-dic-2026). Un SKU es el numero con el que un
     COMERCIO identifica lo que tiene en almacen, y nosotros no vendemos nada:
     el ID de catalogo de ML es de Mercado Libre, no nuestro, y el slug de la
     pagina es una URL, no una unidad de inventario. Lo que si es un
     identificador de verdad del producto es el codigo de barras, y ese va
     abajo como `gtin`. */
  const marcaP = p.marca ? { '@type': 'Brand', name: p.marca } : undefined;
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [{
      /* LA PAGINA, ATADA A LA ENTIDAD DEL SITIO (22-dic-2026). La auditoria
         marco que aqui no habia ni Organization ni WebSite. No se vuelven a
         declarar —viven en la portada, que es su sitio—: se APUNTA a sus
         `@id`, que es como se enlaza una pagina con la entidad de marca sin
         publicar tres definiciones distintas de lo mismo en 390 paginas. */
      '@type': 'WebPage', '@id': url + '#webpage', url: url, name: titulo, description: desc,
      inLanguage: 'es-MX',
      isPartOf: { '@id': BASE + '/#website' },
      publisher: { '@id': BASE + '/#organization' },
      primaryImageOfPage: p.i ? { '@type': 'ImageObject', url: p.i } : undefined,
      breadcrumb: { '@id': url + '#ruta' },
      about: { '@id': url + '#producto' },
      /* CUANDO SE MIDIO, no cuando se escribio el archivo. Es la fecha del
         ultimo dia de la ventana comparable, la misma que dice el texto. */
      dateModified: HASTA,
    }, {
      '@type': 'Product', '@id': url + '#producto', url: url, name: nom, image: p.i || undefined,
      brand: marcaP,
      gtin: p.gtin || undefined,
      description: `Historial de precio de ${nom} en Mercado Libre México, registrado por comparalo.mx desde el ${fechaLarga(DESDE)}.`,
      offers: {
        '@type': 'Offer', url: url, priceCurrency: 'MXN', price: String(hoy),
        /* La fecha se mueve con cada corrida; `masDias` explica por que son tres. */
        priceValidUntil: masDias(HASTA, 3),
        availability: 'https://schema.org/InStock', seller: { '@type': 'Organization', name: 'Mercado Libre México' },
        itemCondition: p.condicion || undefined,
      },
      /* Las mismas caracteristicas que se ven en la tabla, para que un buscador
         no tenga que leerlas de la maqueta. Si la tabla esta vacia esto no va. */
      additionalProperty: p.especs.length
        ? p.especs.map(([k, v]) => ({ '@type': 'PropertyValue', name: k, value: v }))
        : undefined,
    }, {
      /* Las mismas preguntas que se ven abajo, palabra por palabra. Google ya
         casi no pinta el resultado enriquecido de FAQ, pero esto no se pone
         para eso: es para que un asistente pueda citar la respuesta sin
         interpretar la maqueta. */
      '@type': 'FAQPage', '@id': url + '#faq',
      mainEntity: faq.map(([q, a]) => ({
        '@type': 'Question', name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    }, {
      '@type': 'BreadcrumbList', '@id': url + '#ruta', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: BASE + '/' },
        { '@type': 'ListItem', position: 2, name: s.padre[0], item: BASE + s.padre[1] },
        { '@type': 'ListItem', position: 3, name: p.catTitulo, item: BASE + p.listado },
        { '@type': 'ListItem', position: 4, name: nom, item: url },
      ],
    }],
  };

  /* LA TABLA ES LA SERIE ENTERA, no los ultimos 10. Es el dato que la gente
     viene a ver y el unico que un buscador puede leer sin ejecutar nada, asi
     que se escribe dia por dia: fecha larga, precio y cuanto cambio respecto
     al dia anterior con registro. Los dias SIN registro salen como tales —no
     se interpolan, igual que en la curva—, porque un hueco significa pausado
     o sin stock y rellenarlo seria inventarse un precio. */
  const TOPE_FILAS = 60;
  const serieTabla = dias.slice(-TOPE_FILAS).reverse();
  let prevV = null;
  const filas = serieTabla.map((d, i) => {
    if (d.v == null) {
      return `<tr class="pp-t-hueco"><th scope="row">${fechaLarga(d.f)}</th><td colspan="2">Sin registro <span>(pausado o sin stock)</span></td></tr>`;
    }
    // el anterior con registro, mirando hacia abajo (la tabla va al reves)
    let ant = null;
    for (let k = i + 1; k < serieTabla.length; k++) { if (serieTabla[k].v != null) { ant = serieTabla[k].v; break; } }
    const dif = ant == null ? null : d.v - ant;
    const cambio = dif == null ? '<span class="pp-t-sin">—</span>'
      : dif === 0 ? '<span class="pp-t-igual">sin cambio</span>'
      : dif < 0 ? `<span class="pp-t-baja">▼ ${money(-dif)}</span>`
      : `<span class="pp-t-sube">▲ ${money(dif)}</span>`;
    /* Se marca el DIA del minimo y del maximo, no cada dia que tenga ese
       precio: un precio plano repetia «máximo» en veinte filas seguidas y la
       insignia dejaba de significar nada. */
    const esMin = d.f === r.min.f, esMax = d.f === r.max.f;
    const marca = esMin ? ' <em class="pp-t-mk pp-t-mk-min">mínimo</em>' : (esMax ? ' <em class="pp-t-mk">máximo</em>' : '');
    return `<tr${i === 0 ? ' class="pp-t-hoy"' : ''}><th scope="row">${fechaLarga(d.f)}${i === 0 ? ' <em class="pp-t-mk pp-t-mk-hoy">hoy</em>' : ''}</th><td><strong>${money(d.v)}</strong>${marca}</td><td>${cambio}</td></tr>`;
  }).join('\n        ');

  return `<!DOCTYPE html>
<html lang="es-MX">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow">
<meta name="geo.region" content="MX">
<meta property="og:type" content="article">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:locale" content="es_MX">
<meta property="og:site_name" content="comparalo.mx">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(titulo)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<link rel="icon" type="image/png" href="/logopng.png">
<link rel="manifest" href="/manifest.webmanifest">
<!-- PRECONNECT A LOS TRES ORIGENES QUE ESTA PAGINA ABRE SI O SI. El de
     mlstatic es el que importa: de ahi sale la foto del producto, que es el
     LCP de esta pagina, y sin esto el navegador no empieza el DNS/TLS hasta
     que encuentra el <img>. Los otros dos ya se abrian igual. -->
<link rel="preconnect" href="https://http2.mlstatic.com" crossorigin>
<link rel="preconnect" href="https://www.googletagmanager.com">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Asap:wght@300..900&display=swap" rel="stylesheet">
<script>(function(){try{var s=null;try{s=localStorage}catch(e){}if(/[?&]bot=off/.test(location.search)){if(s)s.removeItem('cmx-bot');return}var b=/[?&]bot=claude/.test(location.search)||/ Claude\\/\\d/.test(navigator.userAgent)||!!(s&&s.getItem('cmx-bot'));if(b&&s)s.setItem('cmx-bot','1');if(b||location.protocol==="file:"||/^(localhost|127\\.0\\.0\\.1|\\[::1\\]|::1)$|\\.local$|\\.test$|\\.netlify\\.app$/.test(location.hostname)){window['ga-disable-G-9TKZ4ER13X']=true;if(window.console&&console.info)console.info('[comparalo] GA4 apagado: revision o fuera de produccion')}}catch(e){}})();</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-9TKZ4ER13X"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-9TKZ4ER13X');</script>
<script src="/assets/js/analytics.js" defer></script>
<script type="application/ld+json">
${JSON.stringify(ld)}
</script>
<link rel="stylesheet" href="/assets/css/cmx-site.css">
<link rel="stylesheet" href="/assets/css/cmx-precio.css">
<!-- MARCA QUE HAY JAVASCRIPT, y va aqui arriba a proposito. El CSS le reserva
     el alto al formulario de correo —que lo inyecta cmx-precio.js— solo
     cuando esta la clase .cmx-js: asi quien tiene JS no ve saltar la pagina y quien
     no lo tiene no se come un hueco en blanco esperando algo que no va a
     llegar. En el <head> y antes del primer pintado, o el hueco aparece tarde
     y el salto vuelve por otra puerta. -->
<script>document.documentElement.className+=' cmx-js'+('PushManager' in window&&window.Notification&&Notification.permission!=='denied'?' cmx-push':'')</script>
<link rel="apple-touch-icon" href="/assets/img/app/apple-touch-icon.png">
<meta name="theme-color" content="#006847">
</head>
<body class="pp" data-pp-cat="${esc(p.favKey)}" data-pp-id="${esc(p.id)}">

<!-- cmx-header:start -->
<!-- cmx-header:end -->

<main class="pp-wrap">
  <!-- La ruta SI estaba, pero como enlaces sueltos separados por «›», y las
       herramientas que buscan un breadcrumb visible no la encontraban (la
       auditoria del 22-dic decia «hay marcado BreadcrumbList pero no el
       elemento visible»). Es una lista ordenada, asi que se escribe como tal:
       mismo aspecto, y ahora se reconoce. Los «›» los pone el CSS. -->
  <nav class="pp-bc" aria-label="Breadcrumb"><ol><li><a href="/">Inicio</a></li><li><a href="${s.padre[1]}">${esc(s.padre[0])}</a></li><li><a href="${p.listado}">${esc(p.catTitulo)}</a></li><li><span aria-current="page">${esc(cortarPalabras(nom, 40))}</span></li></ol></nav>

  <div class="pp-cols">
  <article class="pp-main">
    <!-- ENCABEZADO COMPACTO: la foto, el nombre y el botón de compra en el
         mismo bloque, para que el precio y su gráfica entren en la primera pantalla. -->
    <header class="pp-hd">
      ${p.i ? `<img class="pp-img" src="${esc(p.i)}" alt="${esc(nom)}" width="112" height="112" loading="eager">` : ''}
      <div class="pp-hd-tx">
        <h1>${esc(nom)}</h1>
        <p class="pp-sub">Abrimos su publicación en ${esc(tienda.nombre)} todos los días y anotamos lo que cuesta: <strong>${r.n} días registrados</strong> desde el ${fechaLarga(DESDE)}${r.cambios === 0 ? ', sin un solo cambio de precio' : `, con ${r.cambios} ${r.cambios === 1 ? 'cambio' : 'cambios'} de precio`}.</p>
      </div>
      <div class="pp-hd-cta">${botonTienda(p.l, tienda, nom, hoy)}</div>
    </header>

    <section class="pp-cifras" aria-label="Precio de hoy y del periodo">
      <div class="pp-c pp-c-hoy"><span>Hoy</span><strong>${money(hoy)}</strong></div>
      <div class="pp-c"><span>Mínimo de ${r.n} días</span><strong>${money(r.min.v)}</strong><em>${fechaLarga(r.min.f)}</em></div>
      <div class="pp-c"><span>Máximo de ${r.n} días</span><strong>${money(r.max.v)}</strong><em>${fechaLarga(r.max.f)}</em></div>
    </section>

    ${p.amz ? `<aside class="pp-amz" aria-label="Este producto en Amazon">
      <div class="pp-amz-tx">
        <h2>También está en Amazon</h2>
        <p>Su precio de Amazon <strong>no se publica aquí</strong>: solo se puede enseñar si viene de la API de Amazon, y ese dato caduca en 24 horas. Lo de esta página es de Mercado Libre. Ábrelo y compara tú.</p>
      </div>
      <div class="pp-amz-cta">
        <a class="pp-ml pp-ml--amazon" href="${esc(p.amz.url)}" target="_blank" rel="sponsored nofollow noopener" data-pp-ml data-tienda="amazon" data-n="${esc(nom)}" data-v="0"><img class="pp-ml-ic" src="/logoamazon.png" alt="" width="54" height="17"><span class="lg">Ver precio en Amazon</span><span class="sm">Ver en Amazon</span> <span aria-hidden="true">&#8599;</span></a>
        <span class="pp-amz-asin">ASIN <code>${esc(p.amz.asin)}</code></span>
      </div>
      <p class="pp-amz-leg">Comprueba ahí el modelo, el color y el vendedor antes de pagar. Como Afiliado de Amazon, percibo dinero con las compras elegibles.</p>
    </aside>

    ` : ''}<p class="pp-veredicto ${enMin ? 'is-low' : ''}">${enMin
      ? `<strong>Hoy está en su precio más bajo</strong> desde que lo seguimos (${r.n} días).`
      : `Hoy está <strong>${money(dif)} arriba</strong> de su mínimo de ${r.n} días, que fue el ${fechaLarga(r.min.f)}.`}</p>

    <figure class="pp-fig">
      ${curva(dias, r)}
      <figcaption>Precio diario del ${fechaLarga(DESDE)} al ${fechaLarga(HASTA)}. ${r.cambios === 0
        ? 'No cambió de precio en todo el periodo.'
        : `Cambió de precio ${r.cambios} ${r.cambios === 1 ? 'vez' : 'veces'}.`}${r.huecos ? ` ${r.huecos} ${r.huecos === 1 ? 'día sin registro' : 'días sin registro'} (pausado o sin stock): la línea se corta ahí y no se rellena.` : ''}</figcaption>
    </figure>

    <!-- EL AVISO, DESPUÉS DE LA GRÁFICA (dic-2026). Iba en el encabezado, pero quien llega
         viene de un enlace que dice «Historial de precios»: primero se le enseña eso y
         luego se le ofrece el correo. -->
    <div class="pp-alerta" data-pp-alerta></div>

    <section class="pp-tabla">
      <h2>Historial de precio de ${esc(nom)}, día por día</h2>
      <p class="pp-tabla-int">Del ${fechaLarga(DESDE)} al ${fechaLarga(HASTA)}${r.n > 60 ? ' (los últimos 60 días)' : ''}. Lo que no registramos no se rellena.</p>
      <div class="pp-tabla-sc">
      <table>
        <thead><tr><th scope="col">Día</th><th scope="col">Precio</th><th scope="col">Cambio</th></tr></thead>
        <tbody>
        ${filas}
        </tbody>
      </table>
      </div>
    </section>

    ${p.especs.length ? `<section class="pp-especs">
      <h2>Características de ${esc(nom)}</h2>
      <dl class="pp-esp-g">
        ${p.especs.map(([k, v]) => `<div class="pp-esp"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('\n        ')}
      </dl>
      <p class="pp-fuente">Características de la ficha de catálogo de Mercado Libre. Las que calculamos nosotros —costo por porción, por gramo o por unidad— salen de dividir el precio de hoy entre lo que trae el envase.</p>
    </section>` : ''}

    <section class="pp-ofrece">
      <h2>Cómo registramos el precio de ${esc(nom)}</h2>
      <dl class="pp-of-g">
        ${ofrece.map(([t, d]) => `<div class="pp-of"><dt>${t}</dt><dd>${d}</dd></div>`).join('\n        ')}
      </dl>
    </section>

    <section class="pp-faq">
      <h2>Preguntas sobre el precio de ${esc(nom)}</h2>
      <!-- ABIERTAS, LAS CUATRO (22-dic-2026). Estaban cerradas y es justo el
           bloque por el que existen estas paginas: las respuestas son lo que
           un asistente puede citar y lo que alguien teclea en Google. Google
           indexa lo que hay dentro de un <details> cerrado, pero le da menos
           peso, y un asistente que lee el HTML servido se encuentra el texto
           escondido tras un <summary>. Siguen siendo <details> —se pueden
           plegar, y la maqueta no cambia— pero nacen abiertas. -->
      ${faq.map(([q, a]) => `<details class="pp-q" open><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n      ')}
    </section>

    <p class="pp-volver"><a href="${p.listado}">← Ver ${p.todas} ${esc(p.plural)} con su precio de hoy</a></p>

    <p class="pp-nota">El enlace es de afiliado: si compras ahí, nos pagan una comisión sin que a ti te cueste más. El precio es el de la publicación a la que lleva nuestro enlace, que es la que verás al dar clic.</p>
  </article>

  ${vecinos && vecinos.length ? `<aside class="pp-rail" aria-label="Otras opciones para comparar">
    <div class="pp-rail-in">
      <h2>Compáralo con…</h2>
      <p class="pp-rail-int">Lo más parecido en precio a ${money(hoy)}, cada uno con su propio historial.</p>
      <ul class="pp-vecinos">
        ${vecinos.map((o) => {
          const ot = tiendaDe(o.l, o.oferta);
          /* El botón de comparar abre la comparativa DEL LISTADO con los dos
             productos. Necesita los ids con los que ESA página los conoce, que
             en celulares no son los nuestros (allá la tarjeta es el modelo y
             aquí la variante). Si falta cualquiera de los dos, no se pinta el
             botón: más vale sin botón que un botón que no hace nada. */
          const cmp = (p.listadoId && o.listadoId && p.listadoId !== o.listadoId)
            ? `<a class="pp-v-cmp" href="${esc(p.listado)}#comparar=${encodeURIComponent(p.listadoId)},${encodeURIComponent(o.listadoId)}"><img src="/favicon.svg" alt="" width="18" height="12">Compáralo</a>`
            : '';
          const esp = (o.tarjeta || []).map(([k, v]) => `<span class="pp-v-e"><b>${esc(k)}:</b> ${esc(v)}</span>`).join('');
          /* La segunda tienda solo si de verdad la hay, con SU precio y SU
             enlace: dos ofertas del mismo producto no comparten precio. */
          const otra = (o.oferta && TIENDAS[o.oferta.tienda] && o.oferta.link !== o.l)
            ? `<a class="pp-v-otra" href="${esc(o.oferta.link)}" target="_blank" rel="sponsored nofollow noopener" data-pp-ml data-tienda="${esc(o.oferta.tienda)}" data-n="${esc(o.n)}" data-v="${o.oferta.precio}">También en ${esc(TIENDAS[o.oferta.tienda].nombre)} · ${money(o.oferta.precio)}</a>`
            : '';
          return `<li class="pp-v">
          <a class="pp-v-tap" href="${o.url}">
            ${o.i ? `<img src="${esc(o.i)}" alt="${esc(o.n)}" width="64" height="64" loading="lazy">` : '<span class="pp-sinfoto" aria-hidden="true"></span>'}
            <span class="pp-v-tx">
              <span class="pp-v-n">${esc(o.n)}</span>
              <span class="pp-v-p">${money(o.hoy)}</span>
              <span class="pp-v-d">${o.dif === 0 ? 'cuesta lo mismo' : (o.dif < 0 ? `${money(-o.dif)} más barato` : `${money(o.dif)} más caro`)}</span>
              ${esp ? `<span class="pp-v-esp">${esp}</span>` : ''}
            </span>
          </a>
          <div class="pp-v-acc">${cmp}${botonTienda(o.l, ot, o.n, o.hoy)}</div>
          ${otra}
        </li>`;
        }).join('\n        ')}
      </ul>
      <p class="pp-fuente"><a href="${p.listado}">Compara ${p.todas} ${esc(p.plural)} lado a lado →</a></p>
    </div>
  </aside>` : ''}
  </div>
</main>

<!-- BARRA INFERIOR DEL MOVIL, como la de las guías: en pantalla chica la
     columna de comparables queda al final de todo, así que el acceso baja aquí
     y abre un panel con TODOS los de la sección (no solo los cinco de al lado)
     y un buscador por marca o modelo. La barra la enciende el JS: sin él no se
     pinta, porque sin él no abriría nada. -->
<div class="pp-dock" data-pp-dock data-sec="${esc(s.sec)}" data-yo="${esc(p.slug)}" data-cmp="${esc(p.listadoId || '')}" data-precio="${hoy}" data-listado="${esc(p.listado)}">
  <button type="button" class="pp-dock-b" data-pp-open aria-expanded="false" aria-controls="pp-sheet">
    <img src="/favicon.svg" alt="" width="20" height="13"><span>Compáralo con…</span>
  </button>
</div>
<div class="pp-bd" data-pp-bd></div>
<section class="pp-sheet" id="pp-sheet" data-pp-sheet aria-label="Otros ${esc(p.plural)} para comparar">
  <header class="pp-sheet-h">
    <b>Compáralo con…</b>
    <button type="button" data-pp-close aria-label="Cerrar">&#10005;</button>
  </header>
  <div class="pp-sheet-q">
    <input type="search" data-pp-q placeholder="Busca por marca o modelo" aria-label="Buscar entre ${esc(p.plural)}" autocomplete="off">
  </div>
  <div class="pp-sheet-b" data-pp-list></div>
</section>

<!-- cmx-footer:start -->
<!-- cmx-footer:end -->

<script src="/assets/js/cmx-alertas.js" defer></script>
<script src="/assets/js/cmx-precio.js" defer></script>
<script src="/assets/js/cmx-app.js" defer></script>
<script src="/js/onboarding.js" defer></script>
</body>
</html>
`;
}

/* ── corrida ────────────────────────────────────────────── */
let escritas = 0, borradas = 0, fuera = 0, total = 0, listados = 0;
const avisos = [];
const repetidos = [];
const TITULOS = new Set();   // los titulos ya usados, para que no se repitan entre secciones
const urls = [];
const resumenSec = [];

for (const s of LISTA) {
  const ruta = join(AVISOS, s.archivo);
  if (!existsSync(ruta)) { console.error(`  ✗ ${s.sec}: no está assets/data/avisos/${s.archivo} (corre antes generar-avisos-catalogo.js)`); continue; }
  const cat = JSON.parse(readFileSync(ruta, 'utf8'));
  /* «(página dedicada)» es un desambiguador INTERNO de categorias.js —dos
     claves para la misma categoría con páginas distintas—, no el nombre de
     nada. Se colaba tal cual a la miga de pan, al enlace de vuelta y al
     BreadcrumbList de 33 páginas en vivo: «Ver todos los bicis de montaña
     (página dedicada)». Se quita aquí, donde se lee el título, para que no
     haya que acordarse en cada sitio que lo use. */
  cat.titulo = String(cat.titulo || '').replace(/\s*\(página dedicada\)\s*$/i, '').trim();
  const dir = join(RAIZ, s.sec);
  const vistos = new Set();
  let esc_ = 0, fue = 0;
  /* El array de la página del listado: de ahí salen el id con el que esa
     página conoce al producto (el del botón de comparar) y sus ofertas de
     otras tiendas. Se lee UNA vez por sección, no por producto. */
  const DEL_LISTADO = datosListado(s);

  const usados = new Map();
  const aptos = [];
  const sinHistorial = [];   // las CONSERVADAS que hoy no llegan a página completa
  const retirados = [];      // lo oculto de su listado: solo cuenta si ya tenía página
  for (const id of Object.keys(cat.items || {})) {
    total++;
    const it = cat.items[id];
    const hoy = Number(it.p);
    const slugC = CONSERVADAS[s.cat + '|' + id];
    const vivoC = slugC ? enlaceVigente(fichaDe(s.cat, id, it.l), it) : true;
    /* LO QUE HOY NO SE VENDE (25-dic-2026): ni botón de compra ni opción en las páginas de los
       demás. Si su página ya existía se conserva como la de una CONSERVADA; nunca se crea una. */
    if (!slugC && it.x) { if (it.n) retirados.push({ id, it }); fue++; continue; }
    if (slugC && !vivoC && it.n) { sinHistorial.push({ id, it, slug: slugC, vivo: false }); fue++; continue; }
    if (!it.n || !it.l || !(hoy > 0)) { fue++; continue; }
    const dias = serieDiaria(serieDe(cat.hist, id));
    const r = resumen(dias);
    /* El doble filtro: datos suficientes y algo que contar. */
    if (!r || r.n < MIN_DIAS || r.min.v === r.max.v) {
      if (slugC) sinHistorial.push({ id, it, slug: slugC, vivo: true });
      fue++; continue;
    }

    const ficha = fichaDe(s.cat, id, it.l);
    const amz = amazonDe(ficha);
    if (amz && amz.malo) avisos.push(`${s.sec}: el enlace de Amazon de «${(ficha.nombre || id).slice(0, 44)}» ${amz.malo}; la página va sin el bloque de Amazon`);
    const nombre = nombreDe(it, ficha, s);
    let slug = SLUG_FIJO[s.cat + '|' + id] || slugC || slugificar(nombre);
    if (!slug) slug = 'producto-' + id;
    /* Si DESPUES de nombrar la variante dos siguen llamandose igual, es que no
       tenemos con que distinguirlos: dos fichas del mismo producto. Entonces se
       publica UNA (la primera, que es la mas barata por el orden del catalogo) y
       la otra se reporta. Antes se desempataba pegandole el id al slug, lo que
       publicaba dos paginas identicas con una URL fea cada una. */
    if (usados.has(slug)) { repetidos.push(`${s.sec}: «${nombre}» ya tiene página (${usados.get(slug)}), se omite ${id}`); fue++; continue; }
    usados.set(slug, id);

    /* «todos los creatina» estaba mal dos veces: adivinar el genero por la
       terminacion falla en cuatro de 29 categorias, y un nombre singular no
       concuerda con un articulo plural. Sale del registro compartido. */
    const [, plural] = nombresDe(s.cat, cat.titulo);
    const art = articuloPlural(s.cat, plural);
    aptos.push({ ...it, n: nombre, id, slug, favKey: cat.cat, catTitulo: cat.titulo, listado: cat.url,
      plural, art, todas: art === 'las' ? 'todas las' : 'todos los', hoy, r, dias,
      // cuántos de esta sección tienen página; se rellena abajo, cuando se sabe
      conPagina: 0,
      marca: marcaDe(ficha),
      gtin: gtinDe(ficha),
      condicion: condicionDe(ficha),
      amz: amz && amz.url ? amz : null,
      especs: caracteristicas(ficha, s.cat),
      tarjeta: specsTarjeta(ficha, s.cat),
      listadoId: (DEL_LISTADO.get(String(id)) || {}).listadoId || null,
      oferta: (DEL_LISTADO.get(String(id)) || {}).oferta || null });
    vistos.add(slug);
    urls.push(`${BASE}/precios/${s.sec}/${slug}/`);
  }

  /* SEGUNDA PASADA. Los comparables solo se pueden elegir cuando ya se sabe
     quien mas tiene pagina, asi que las paginas se escriben despues de saberlo.
     Cinco por pagina, los mas cercanos en precio de su misma seccion: es la
     comparacion que de verdad se hace (lo que cuesta parecido) y ademas cruza
     estas paginas entre si, que es lo que las saca de ser huerfanas. */
  ponerTitulos(aptos, TITULOS);
  // Ya se sabe cuántos quedaron: es lo que cita el bloque «Cómo registramos».
  for (const p of aptos) p.conPagina = aptos.length;
  for (const p of aptos) {
    const vecinos = aptos
      .filter((o) => o.slug !== p.slug)
      .sort((a, b) => Math.abs(a.hoy - p.hoy) - Math.abs(b.hoy - p.hoy))
      .slice(0, 5)
      .map((o) => ({ ...o, url: `/precios/${s.sec}/${o.slug}/`, dif: o.hoy - p.hoy }));
    const html = pagina(p, s, p.r, p.dias, p.hoy, vecinos);
    const destino = join(dir, p.slug, 'index.html');
    const antes = existsSync(destino) ? readFileSync(destino, 'utf8') : null;
    if (antes !== html) {
      esc_++;
      if (!DRY) { mkdirSync(join(dir, p.slug), { recursive: true }); writeFileSync(destino, html); }
    }
  }
  // Al final, para que la dirección sea siempre del que sí se vende.
  for (const { id, it } of retirados) {
    const slug = SLUG_FIJO[s.cat + '|' + id] || slugificar(nombreDe(it, fichaDe(s.cat, id, it.l), s));
    if (!slug || usados.has(slug) || !existsSync(join(dir, slug, 'index.html'))) continue;
    usados.set(slug, id);
    sinHistorial.push({ id, it, slug, vivo: false });
  }
  for (const c of sinHistorial) {
    const ficha = fichaDe(s.cat, c.id, c.it.l);
    const nombre = nombreDe(c.it, ficha, s);
    const [, plural] = nombresDe(s.cat, cat.titulo);
    const art = articuloPlural(s.cat, plural);
    const hoy = Number(c.it.p) || 0;
    const p = { ...c.it, n: nombre, id: c.id, slug: c.slug, favKey: cat.cat, catTitulo: cat.titulo, listado: cat.url,
      plural, art, todas: art === 'las' ? 'todas las' : 'todos los', hoy, conPagina: aptos.length,
      marca: marcaDe(ficha), gtin: gtinDe(ficha), condicion: condicionDe(ficha), amz: null,
      // Sin precio de hoy tampoco hay costo por porción ni por gramo.
      especs: caracteristicas(ficha, s.cat).filter(([k]) => c.vivo || !/costo|precio/i.test(k)),
      listadoId: c.vivo ? (DEL_LISTADO.get(String(c.id)) || {}).listadoId || null : null, oferta: null };
    const vecinos = aptos.slice().sort((a, b) => Math.abs(a.hoy - hoy) - Math.abs(b.hoy - hoy)).slice(0, 5)
      .map((o) => ({ ...o, url: `/precios/${s.sec}/${o.slug}/`, dif: o.hoy - hoy }));
    const html = paginaConservada(p, s, vecinos, c.vivo);
    const destino = join(dir, c.slug, 'index.html');
    vistos.add(c.slug);
    urls.push(`${BASE}/precios/${s.sec}/${c.slug}/`);
    if (!existsSync(destino) || readFileSync(destino, 'utf8') !== html) {
      esc_++;
      if (!DRY) { mkdirSync(join(dir, c.slug), { recursive: true }); writeFileSync(destino, html); }
    }
  }
  /* El puente para que el listado pueda enlazar cada tarjeta a su pagina: el
     listado conoce el id, no el slug. Mismo patron que el blob del minimo. */
  enlacesListado(s, cat, aptos);

  /* El índice de la sección para el panel «Compáralo con…» del móvil: TODOS
     los productos con página, no solo los cinco de la barra lateral, que es lo
     que permite buscar por marca o modelo dentro de la categoría. Claves de
     una letra porque esto se baja al móvil. */
  const indice = {
    sec: s.sec,
    titulo: cat.titulo,
    listado: cat.url,
    generado: HASTA,
    items: aptos.map((o) => ({
      s: o.slug, n: o.n, p: o.hoy, i: o.i || '', c: o.listadoId || '', e: o.tarjeta || [],
    })),
  };
  if (!DRY) {
    mkdirSync(INDICES, { recursive: true });
    const destino = join(INDICES, `${s.sec}.json`);
    const texto = JSON.stringify(indice);
    if (!existsSync(destino) || readFileSync(destino, 'utf8') !== texto) writeFileSync(destino, texto);
  }

  for (const [viejo, nuevo] of Object.entries(REDIRIGIDAS[s.sec] || {})) {
    if ((!nuevo.startsWith('/') && !vistos.has(nuevo)) || vistos.has(viejo)) continue;   // sin destino no se redirige a un 404
    vistos.add(viejo);
    const destino = join(dir, viejo, 'index.html');
    const html = htmlRedireccion(nuevo.startsWith('/') ? BASE + nuevo : `${BASE}/precios/${s.sec}/${nuevo}/`);
    if (!DRY && (!existsSync(destino) || readFileSync(destino, 'utf8').replace(/\r\n/g, '\n') !== html)) {
      mkdirSync(join(dir, viejo), { recursive: true }); writeFileSync(destino, html);
    }
  }

  /* Lo que ya no cumple se va: una página de precios de algo que no se vende
     es peor que no tenerla. */
  if (existsSync(dir)) {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (!statSync(p).isDirectory() || vistos.has(n)) continue;
      borradas++;
      if (!DRY) rmSync(p, { recursive: true, force: true });
    }
  }
  escritas += esc_; fuera += fue;
  resumenSec.push({ sec: s.sec, items: Object.keys(cat.items || {}).length, paginas: vistos.size, escritas: esc_, fuera: fue });
}

/* EL SITEMAP NO SE TOCA AQUI (21-dic-2026). `generar-sitemap.js` lo reescribe
   entero recorriendo el arbol, asi que recoge estas paginas solo —comprobado:
   las 110 entraron sin ayuda— y cualquier bloque que escribieramos aqui lo
   borraria la siguiente corrida. Un archivo, un dueño. */

console.log(`Páginas de producto (ventana comparable ${DESDE} → ${HASTA}, ${VENTANA.length} días):`);
for (const r of resumenSec) console.log(`  ${r.sec.padEnd(10)} ${String(r.paginas).padStart(4)} páginas de ${String(r.items).padStart(4)} productos · ${r.fuera} sin datos suficientes`);
console.log(`  ${urls.length} páginas en total${CHECK ? '' : (escritas ? `, ${escritas} escritas` : ', ninguna por escribir')}${borradas ? `, ${borradas} retiradas` : ''}`);
if (listados) console.log(`  ${listados} listado${listados === 1 ? '' : 's'} con el mapa de enlaces al día`);
if (repetidos.length) console.log(`  ${repetidos.length} ficha${repetidos.length === 1 ? '' : 's'} repetida${repetidos.length === 1 ? '' : 's'} sin dato que las distinga (una página por producto, no por ficha)`);
for (const r of repetidos) console.log(`    · ${r}`);
for (const a of avisos) console.log(`  ⚠ ${a}`);
console.log('  el sitemap lo regenera generar-sitemap.js, que recoge estas páginas solo.');
if (CHECK && (escritas || borradas)) process.exit(1);
