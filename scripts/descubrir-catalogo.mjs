#!/usr/bin/env node
/**
 * descubrir-catalogo.mjs — busca en el CATÁLOGO de Mercado Libre productos de una categoría que
 * todavía no tenemos y los deja en una bandeja aparte (`scripts/bandeja-nuevos.json`), apagados
 * y sin tocar nada del sitio.
 *
 * POR QUÉ ESTE CAMINO Y NO OTRO (prueba real del 25-nov-2026, con las credenciales del repo):
 *   ✓ 200  /products/search?site_id=MLM&q=…   descubre productos de CATÁLOGO, con atributos
 *   ✓ 200  /products/{id}                      ficha: imágenes, variantes, descripción, status
 *   ⛔ 403  /sites/MLM/search                   buscar PUBLICACIONES de vendedores — cerrado
 *   ⛔ 403  /products/{id}/items                ofertas y PRECIOS — cerrado (PolicyAgent)
 * O sea: la API sirve para DESCUBRIR e identificar, no para precios. El precio lo sigue sacando
 * `precios-por-link.mjs` de la página del enlace de afiliado, que es lo único que hoy lo da. Por
 * eso un producto de la bandeja no puede publicarse sin que Alan le pegue antes su enlace.
 *
 * LÍMITES MEDIDOS DE LA API (no supuestos):
 *   · `offset` máximo = 100 (con 150 responde 400), así que son ~150 productos por término.
 *     `paging.total` dice 10000 y es mentira. La cobertura se gana con MÁS TÉRMINOS.
 *   · `limit` hasta 50 cómodo.
 *   · `category_id` y `domain_id` se aceptan pero no filtran de verdad: el filtro lo hacemos
 *     aquí sobre el `domain_id` de cada resultado.
 *   · ~45% del catálogo viene `status:"inactive"`: se descarta.
 *
 * DE DÓNDE SALEN LOS CANDIDATOS (dos fuentes, y la diferencia importa):
 *   · `ranking`  — `/highlights/MLM/category/{id}`, los más vendidos de la categoría. Un producto
 *     que está en ese ranking SE ESTÁ VENDIENDO, así que tiene vendedor y stock. De los 21
 *     catálogos que la revisión tenía marcados como pausados, 0 aparecen ahí (medido el
 *     26-nov-2026). Es la única señal de disponibilidad que queda abierta. Da unos 20 productos
 *     por categoría: poco, pero todo aprovechable.
 *   · `busqueda` — `/products/search`, que trae cientos pero SIN saber si se venden; ahí caen los
 *     «no disponible por el momento» (8 de cada 10 en la muestra que revisó Alan).
 * Cada ficha guarda su `fuente`, las del ranking van primero y el Centro las marca «se vende hoy».
 *
 * LO QUE NO PODEMOS SABER AQUÍ: si un producto de la BÚSQUEDA tiene vendedor y stock hoy. Se
 * probó por cuatro caminos y ninguno sirve: `/products/{id}/items` responde 403;
 * `buy_box_winner` viene `null` incluso para el nº1 en ventas, con token de usuario y de
 * aplicación; ningún campo de `/products/{id}` separa 21 pausados de 199 vivos (status, tags,
 * quality_type, ttr y last_updated se solapan por completo); y la ficha pública `/p/MLM…`
 * contesta con el muro de tráfico sospechoso de ML en vez de la página. `status:"active"` del
 * catálogo solo dice que la FICHA existe, no que alguien lo venda. Dónde sí se sabe: al publicar,
 * cuando `aplicar-nuevos.mjs` abre el enlace de afiliado —ahí el precio y la pausa son visibles—
 * y un producto sin stock se queda fuera.
 *
 * LO QUE NUNCA HACE: no escribe en merged-admin.json, no toca ninguna página, no publica nada.
 * Eso es cosa de `aplicar-nuevos.mjs`, y solo con lo que Alan aprueba en el Centro de Control.
 *
 * Uso:
 *   node scripts/descubrir-catalogo.mjs --categoria=proteina
 *   node scripts/descubrir-catalogo.mjs --categoria=proteina --aplicar
 *   node scripts/descubrir-catalogo.mjs --todas --aplicar --tope=200
 *
 * Opciones:
 *   --categoria=a,b   categorías a buscar (tienen que tener `descubrir` en categorias.js)
 *   --todas           todas las que lo tengan
 *   --aplicar         escribe la bandeja y el historial (sin esto solo informa)
 *   --tope=N          máximo de productos NUEVOS que se guardan por corrida (0 = sin tope, 150)
 *   --paginas=N       páginas de 50 por término (1-3; la API no deja más, 3)
 *   --fuente=X        ranking (solo los más vendidos, de los que sabemos que se venden) |
                     busqueda | ambas (por defecto)
   --concurrencia=N  fichas en paralelo (4)
 *   --terminos=a|b    términos a mano, en vez de los de categorias.js
 *   --sin-tendencias  no pedir los términos de /trends (solo los de categorias.js)
 *   --tendencias=N    cuántos términos de /trends se usan por categoría (25)
 */

import 'dotenv/config';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import { entradas, conDescubrir } from './categorias.js';
import { leerArray } from './_html-precios.js';
import { resolverFamilia, gbDeTexto } from './_familias-alta.js';

const ROOT = resolve(import.meta.dirname, '..');
const API = 'https://api.mercadolibre.com';
const ADMIN_PATH = resolve(ROOT, 'scripts/merged-admin.json');
const BANDEJA_PATH = resolve(ROOT, 'scripts/bandeja-nuevos.json');
const LOG_PATH = resolve(ROOT, 'scripts/busquedas-catalogo.json');
const MAX_HISTORIAL = 60;

const arg = n => process.argv.find(a => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=');
const TODAS = process.argv.includes('--todas');
const APLICAR = process.argv.includes('--aplicar');
/* 300 y no 150 (9-dic-2026, Alan): con `fuente=ambas` y los términos de tendencias, una
   categoría ofrece más de mil candidatos —televisiones da 1,181— y el tope era lo único que
   hacía que una corrida pareciera traer «uno o dos». Cada mil fichas pesan ~1.8 MB en
   bandeja.json, que el Centro se baja entero al abrir la bandeja: por eso hay tope y no barra
   libre. */
const TOPE = arg('tope') != null ? Number(arg('tope')) : 300;
/* Páginas de 100. El tope de la API es offset 100 + limit 100, o sea DOS páginas y 200
   productos por término; pedir una tercera responde 400. */
const PAGINAS = Math.min(Math.max(Number(arg('paginas') ?? 2), 1), 2);
const SIN_TENDENCIAS = process.argv.includes('--sin-tendencias');
const TOPE_TENDENCIAS = Number(arg('tendencias') ?? 25);
const CONC = Number(arg('concurrencia') ?? 4);
const TERMINOS_ARG = (arg('terminos') ?? '').split('|').map(s => s.trim()).filter(Boolean);
const FUENTE = arg('fuente') ?? 'ambas';   // ranking | busqueda | ambas
/* --ids=MLM…,MLM… (26-dic-2026): IDs de catálogo que Alan ya tiene (con su enlace) y que la
   búsqueda no trajo. Se piden uno por uno a /products/{id} y pasan por el MISMO camino que los
   demás —filtro de dominio y clase, duplicados contra la base, ficha—, así que un ID de otra
   categoría o ya publicado se descarta igual. Con --ids no se busca ni se mira el ranking. */
const IDS_ARG = (arg('ids') ?? '').split(/[,\s]+/).map(s => s.trim().toUpperCase()).filter(x => /^MLM\d+$/.test(x));
const CATS_ARG = (arg('categoria') ?? '').split(',').map(s => s.trim()).filter(Boolean);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const leerJSON = (p, def) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : def);

// ── normalización y comparación ──────────────────────────────────────────────
const norm = s => String(s ?? '').toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** "2.27 kg" | "480 g" | "5 lb" → gramos. null si no se entiende: no se inventa. */
function aGramos(txt) {
  const m = String(txt ?? '').replace(',', '.').match(/([\d.]+)\s*(kg|g|gr|lb|lbs|oz)\b/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!isFinite(n)) return null;
  const u = m[2].toLowerCase();
  if (u === 'kg') return Math.round(n * 1000);
  if (u === 'lb' || u === 'lbs') return Math.round(n * 453.592);
  if (u === 'oz') return Math.round(n * 28.3495);
  return Math.round(n);
}
const aNumero = txt => {
  const m = String(txt ?? '').replace(',', '.').match(/[\d.]+/);
  const n = m ? parseFloat(m[0]) : NaN;
  return isFinite(n) ? n : null;
};
const aBool = txt => (/^s[ií]$/i.test(String(txt ?? '').trim()) ? true
  : /^no$/i.test(String(txt ?? '').trim()) ? false : null);

/**
 * "1300 W" | "1.4 kW" → 1300 / 1400. En watts, SIEMPRE.
 * Existe porque la API mezcla las dos unidades en el mismo atributo —de 49 microondas, 8 traen
 * «1.1 kW» y 9 «700 W»— y leer el número a secas dejaba un microondas de 1.1 W en la base.
 */
function aWatts(txt) {
  const m = String(txt ?? '').replace(',', '.').match(/([\d.]+)\s*(kw|w)\b/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!isFinite(n) || n <= 0) return null;
  return Math.round(m[2].toLowerCase() === 'kw' ? n * 1000 : n);
}

/**
 * "84.6 cm" | "1.906 m" | "560 mm" → 84.6 / 190.6 / 56. En centímetros, SIEMPRE, con un decimal.
 * Existe porque la API da el ancho y el fondo de un refrigerador en cm y el alto en METROS
 * («1.776 m»): leer el número a secas dejaba un refrigerador de 1.8 cm de alto. Sin unidad
 * reconocible no se adivina: null.
 */
function aCm(txt) {
  const m = String(txt ?? '').replace(',', '.').match(/([\d.]+)\s*(mm|cm|m)\b/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!isFinite(n) || n <= 0) return null;
  const u = m[2].toLowerCase();
  const cm = u === 'm' ? n * 100 : u === 'mm' ? n / 10 : n;
  return Math.round(cm * 10) / 10;
}

/**
 * "509.703 L" → 510. Litros ENTEROS, y null por debajo de 3 L.
 * Existe porque ML guarda la capacidad de un refrigerador convirtiendo pies cúbicos (18 ft³ →
 * «509.703 L», 3.5 ft³ → «99.109 L») y la página la pintaba con sus tres decimales; y porque en
 * la bandeja hay fichas de 2 y 3 puertas con «1 L» o «0 L». Un refrigerador de 1 L no existe —la
 * página ya no publica nada por debajo de 3 L—, así que ese dato se deja vacío para llenarlo a
 * mano en vez de escribir basura.
 */
function aLitros(txt) {
  const n = aNumero(txt);
  return n == null || n < 3 ? null : Math.round(n);
}

const CLAVES_GRAMOS = new Set(['contenidoGramos', 'gramosPorPorcion', 'pesoNeto']);
const CLAVES_NUMERO = new Set(['porciones', 'potencia', 'capacidad',
  // Celulares: la página pinta estos tres como números (6.3 pulgadas, 48 MP, 120 Hz) y la
  // API los da con su unidad pegada («6.3 "», «48 Mpx», «120 Hz»).
  'pantalla', 'camPrincipal', 'hz']);
const CLAVES_BOOL = new Set(['vegana', 'glutenFree', 'sugarFree', 'pura', 'organico']);

/** "Carga frontal" → "carga-frontal". El estilo de las claves que las páginas usan para filtrar. */
const aSlug = txt => String(txt ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/**
 * Atributos de ML → claves del esquema `especs` de la categoría, con su conversión.
 *
 * TRES COSAS QUE DECIDE LA CATEGORÍA, no este script (todas en su bloque `descubrir`):
 *   · `mapa`     atributo de ML → clave (o VARIAS claves: `TOTAL_CAPACITY: ['capacidadTotal',
 *                'capacidadL']`, que es el mismo dato guardado como texto y como número, tal
 *                como ya está en refrigeradores).
 *   · `tipos`    cómo se guarda cada clave: 'texto' | 'numero' | 'gramos' (número en g) |
 *                'gramosTexto' ("2270 g") | 'bool' | 'slug' | 'watts' (número en W) |
 *                'wattsTexto' ("1400 W") | 'litros' (entero, null < 3 L) | 'litrosTexto'
 *                ("510 L") | 'cm' (número en cm; la API mezcla «68.4 cm» con «1.01 m») |
 *                'numero1' (número con un decimal: «4.732 L», un galón convertido, → 4.7) |
 *                'gb' (capacidad en GB con su unidad: «1 TB» → 1024) |
 *                'lista' (texto con comas → array, cada elemento filtrado por `valores`) |
 *                'presente' (existe → 'Sí') | 'horasTexto' ("10 h") | 'pixeles' ("1920×1080") |
 *                'gbTexto' («1 TB», «256 GB») | 'rodada' ('26"', '700c') | 'contiene' (la lista responde sí/no, ver `cfg.contiene`). Los de unidad normalizan: la API mezcla «2.27 kg» con
 *                «450 g» y «1.4 kW» con «1400 W» en el mismo atributo.
 *                Hace falta porque la MISMA clave se guarda distinto según la categoría: en
 *                celulares `pantalla` es el número 6.3 y en laptops y smartwatches es el texto
 *                '15.6"'; `contenidoGramos` es número en proteína y "450 g" en creatina. Sin
 *                esto, los nombres de clave globales de abajo decidían por todas y escribían el
 *                formato de una categoría en la base de otra.
 *   · `valores`  vocabulario CERRADO de una clave que la página usa para filtrar: { valor de ML
 *                normalizado → valor del sitio }. Lo que no esté en la tabla NO SE ESCRIBE y
 *                sale en rojo en el Centro para llenarlo a mano. Es a propósito: el filtro de
 *                «formato» de audífonos conoce In-ear/On-ear/Over-ear, así que meterle el
 *                "Diadema" de ML no llena el dato, esconde el producto de su propio filtro.
 */
/**
 * `rangos` de la categoría: { clave: [mín, máx] }. Un valor numérico (o un texto que empieza por
 * un número, «450 g») fuera de rango no se escribe. Existe porque hay fichas con el peso NETO en
 * el peso de la porción (proteína: 1,250 g por porción) o con «6 g» de contenido: dato de
 * vendedor que rompe el costo por porción. Mejor vacío, en rojo en el Centro, que una cifra
 * imposible. También lo usa sync-especs-plana.mjs.
 */
export function enRango(val, rango) {
  if (!rango) return true;
  const n = typeof val === 'number' ? val : parseFloat(String(val).replace(',', '.'));
  if (!Number.isFinite(n)) return true;
  return n >= rango[0] && n <= rango[1];
}

export function mapearEspecs(attrs, cfg = {}) {
  const { mapa, tipos = {}, valores = {} } = cfg;
  const out = {};
  for (const [idAttr, destino] of Object.entries(mapa ?? {})) {
    const v = attrs[idAttr];
    if (v == null || v === '' || v === '-') continue;
    for (const clave of [].concat(destino)) {
      const tipo = tipos[clave] ?? (CLAVES_GRAMOS.has(clave) ? 'gramos'
        : CLAVES_NUMERO.has(clave) ? 'numero'
        : CLAVES_BOOL.has(clave) ? 'bool' : 'texto');
      let val = tipo === 'gramos' ? aGramos(v)
        : tipo === 'numero' ? aNumero(v)
        // 'gb': capacidad en GIGABYTES, con la unidad que traiga («1 TB» → 1024, «512 GB» →
        // 512). Es `gbDeTexto` de `_familias-alta.js`, el mismo que lee la capacidad al dar
        // de alta la variante: un solo dueño para la conversión.
        : tipo === 'gb' ? gbDeTexto(v)
        /* 'gbTexto': la misma capacidad, pero escrita como la guarda la página («1 TB»,
           «256 GB»). Es la regla de `gbTxt` de tablets y celulares: a partir de 1024 se dice
           en terabytes. Hace falta porque ML escribe el terabyte con separador de miles
           («1.024 TB») y copiado tal cual se lee como un gigabyte con coma. */
        : tipo === 'gbTexto' ? ((n => (n == null ? null : n >= 1024 ? `${n / 1024} TB` : `${n} GB`))(gbDeTexto(v)))
        : tipo === 'bool' ? aBool(v)
        : tipo === 'slug' ? aSlug(v)
        : tipo === 'gramosTexto' ? (aGramos(v) == null ? null : `${aGramos(v)} g`)
        : tipo === 'watts' ? aWatts(v)
        : tipo === 'wattsTexto' ? (aWatts(v) == null ? null : `${aWatts(v)} W`)
        : tipo === 'cm' ? aCm(v)
        // 'presente': el atributo existe → 'Sí' (p. ej. trae capacidad de SSD → tiene SSD). Que
        // falte NO dice «No», así que en ese caso no se escribe nada.
        : tipo === 'presente' ? 'Sí'
        // 'horasTexto': «10 h» → "10 h"; otra unidad («8 s», que existe) no es una duración de batería.
        : tipo === 'horasTexto' ? (/^\s*[\d.,]+\s*(h|hr|hrs|horas?)\b/i.test(v) ? `${aNumero(v)} h` : null)
        // 'pixeles': «1920 px x 1080 px» → "1920×1080", como ya escribe la página.
        : tipo === 'pixeles' ? ((m => (m ? `${m[1]}×${m[2]}` : null))(String(v).match(/(\d{3,5})\D+(\d{3,5})/)))
        // 'rodada': «26» → '26"', «27.5» → '27.5"', «700» → '700c' (como ya escribe la página).
        : tipo === 'rodada' ? ((n => (n == null ? null : n === 700 ? '700c' : `${n}"`))(aNumero(v)))
        : tipo === 'numero1' ? (aNumero(v) == null ? null : Math.round(aNumero(v) * 10) / 10)
        : tipo === 'litros' ? aLitros(v)
        : tipo === 'litrosTexto' ? (aLitros(v) == null ? null : `${aLitros(v)} L`)
        : String(v);
      const tabla = valores[clave];
      /* `lista`: «Freír, Asar, Recalentar» → ['freir', 'asar', 'recalentar']. Cada elemento pasa
         por la tabla de `valores` (vocabulario cerrado de la página); lo que no está se descarta,
         y si no queda ninguno el campo no se escribe. */
      if (tipo === 'lista') {
        const items = String(v).split(/\s*[,;/]\s*|\s+y\s+/).map(norm).filter(Boolean);
        const out1 = [...new Set(items.map(x => (tabla ? tabla[x] : x)).filter(Boolean))];
        if (out1.length) out[clave] = out1;
        continue;
      }
      /* `contiene`: una lista de ML responde una pregunta de la tarjeta. `cfg.contiene[clave]` =
         { patron, si, no }: si el texto normalizado casa con `patron` se escribe `si`, si no, `no`
         (consolas: «Digital, Blu-ray, DVD» → lector de discos «Sí»; «Digital» a secas → «No»). */
      if (tipo === 'contiene') {
        const c = cfg.contiene?.[clave];
        if (c) out[clave] = new RegExp(c.patron).test(norm(v)) ? c.si : c.no;
        continue;
      }
      if (tabla) val = Object.prototype.hasOwnProperty.call(tabla, norm(v)) ? tabla[norm(v)] : null;
      if (val == null || val === '') continue;
      if (!enRango(val, cfg.rangos?.[clave])) continue;
      out[clave] = val;
    }
  }

  /* Grupos: varios atributos de ML → UN objeto del esquema (p. ej. WIDTH/HEIGHT/DEPTH →
     dimensiones{ancho,alto,profundidad}). Lo que no traiga la API se deja fuera del objeto, y
     si no hay ni uno el campo no se escribe. El `tipo` del grupo decide cómo se lee cada valor
     («46.5 cm» → 46.5). */
  for (const [destino, campos] of Object.entries(cfg.grupos ?? {})) {
    // `tipo:'cm'` lee la unidad y pasa a cm («1.906 m» → 190.6). Con `formato:'texto'` el grupo
    // es el TEXTO que ya guarda la página (refrigeradores: «60 × 70 × 170 cm», en el orden de las
    // claves, con `sep` y `sufijo`), y si falta una sola medida no se escribe: un texto con dos de
    // tres medidas no lo entiende la página y además diría otra cosa.
    // `requeridas` (solo con formato texto): las partes sin las que no se escribe; las demás, si
    // faltan, se saltan. `sinRepetir`: una palabra que ya salió no se vuelve a poner («Core i7» +
    // «i7 13620H» → «Core i7 13620H»).
    const { tipo = 'numero', formato = 'objeto', sep = ' × ', sufijo = '', requeridas, sinRepetir,
      ...claves } = campos;
    const obj = {};
    for (const [sub, idAttr] of Object.entries(claves)) {
      const v = attrs[idAttr];
      if (v == null || v === '' || v === '-') continue;
      const val = tipo === 'numero' ? aNumero(v) : tipo === 'watts' ? aWatts(v)
        : tipo === 'cm' ? aCm(v) : String(v).trim();
      if (val != null && val !== '') obj[sub] = val;
    }
    if (formato === 'texto') {
      const subs = Object.keys(claves);
      const obligatorias = requeridas ?? subs;
      if (obligatorias.every(s => obj[s] != null)) {
        let partes = subs.filter(s => obj[s] != null).map(s => String(obj[s]));
        if (sinRepetir) {
          const vistas = new Set();
          partes = partes.map(p => p.split(/\s+/).filter(w => {
            const k = w.toLowerCase(); if (vistas.has(k)) return false; vistas.add(k); return true;
          }).join(' ')).filter(Boolean);
        }
        out[destino] = partes.join(sep) + sufijo;
      }
    } else if (Object.keys(obj).length) out[destino] = obj;
  }

  /* Banderas: booleanos «Sí/No» de ML → el array de slugs que pinta la página (p. ej. los
     WITH_*_DEFROST → funciones:['descongelar-peso', …]). Solo entra el slug cuyo atributo diga
     «Sí»; un «No» o un atributo ausente no agrega nada. Un slug que la página no conozca sería
     invisible, así que aquí solo se listan los que su vocabulario reconoce. */
  for (const [destino, mapaBand] of Object.entries(cfg.banderas ?? {})) {
    const arr = [];
    for (const [slug, idAttr] of Object.entries(mapaBand)) {
      if (aBool(attrs[idAttr]) === true) arr.push(slug);
    }
    if (arr.length) out[destino] = arr;
  }

  /* `noMayorQue`: { clave: otraClave }. Dos casillas que ML intercambia una por otra. Un
     `rangos` no las ve, porque cada número por separado es creíble: «12 GB» y «512 GB» son los
     dos capacidades que existen, y lo único imposible es el ORDEN. Y cuando están al revés no
     se sabe cuál es cuál, así que no se corrige ninguna: se van las DOS y la ficha sale en rojo
     en el Centro. Medido: el Galaxy Z Flip8 «Crema» (MLM73200236) y el Redmi 17 (MLM77856082)
     publican la RAM en la memoria interna y al revés, y los dos se colaron hasta la base. */
  for (const [clave, tope] of Object.entries(cfg.noMayorQue ?? {})) {
    /* Se comparan en GIGABYTES, con `gbDeTexto`, no con el número a secas: «1 TB» de
       almacenamiento contra «16 GB» de RAM son 1024 contra 16, y leyendo solo la cifra serían
       1.024 contra 16 y la ficha buena se tiraría por invertida. */
    const n = (x) => (x == null ? null : gbDeTexto(x));
    const a = n(out[clave]), b = n(out[tope]);
    if (a != null && b != null && a > b) { delete out[clave]; delete out[tope]; }
  }

  return out;
}

// ── API ──────────────────────────────────────────────────────────────────────
let TOKEN = null, LLAMADAS = 0;
const ERRORES = [];

async function getToken() {
  const { ML_CLIENT_ID: id, ML_CLIENT_SECRET: secret, ML_REFRESH_TOKEN: refresh } = process.env;
  if (!id || !secret) throw new Error('Faltan ML_CLIENT_ID y ML_CLIENT_SECRET en .env');
  if (refresh) {
    const r = await fetch(`${API}/oauth/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: id, client_secret: secret, refresh_token: refresh }),
    });
    if (r.ok) return (await r.json()).access_token;
    console.warn(`⚠ refresh_token falló (${r.status}) — se intenta client_credentials`);
  }
  const r = await fetch(`${API}/oauth/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  });
  if (!r.ok) throw new Error(`Token error ${r.status}`);
  return (await r.json()).access_token;
}

async function api(ruta, intentos = 3) {
  for (let i = 0; i < intentos; i++) {
    LLAMADAS++;
    let res;
    try {
      res = await fetch(API + ruta, {
        headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
      });
    } catch (e) { await sleep(800 * (i + 1)); continue; }
    if (res.ok) return { ok: true, data: await res.json() };
    if (res.status === 429 || res.status >= 500) { await sleep(1000 * 2 ** i); continue; }
    return { ok: false, status: res.status };
  }
  return { ok: false, status: 0 };
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

/* `_DOMAIN` es un pseudo-atributo: el `domain_id` del propio catálogo, para que una categoría
   pueda mapearlo como cualquier otro dato de ML. POR QUÉ (22-dic-2026, juguetes para perro): ahí
   el TIPO de juguete no está en ningún atributo —`TOY_TYPE` lo trae 1 de 10 fichas— pero sí en el
   dominio, que es la clasificación que les pone Mercado Libre: `MLM-PET_TOY_BALLS` es una pelota
   y `MLM-STUFFED_PET_TOYS` un peluche. No es deducirlo del nombre comercial: es leer el campo que
   la API ya responde. Pasa por la tabla de `valores` como todo lo demás, así que un dominio que la
   categoría no declare NO escribe nada, y `norm()` lo deja en «mlm pet toy balls»: así se escribe
   la clave en categorias.js. */
const attrsDe = d => Object.fromEntries([
  ...(d?.attributes ?? []).map(a => [a.id, String(a.value_name ?? '').trim()]),
  ['_DOMAIN', String(d?.domain_id ?? '').trim()],
].filter(([, v]) => v && v !== '-'));

/** Los atributos tal como los enseña ML, para guardarlos crudos en `_mlAtributos`. */
const attrsLegibles = d => Object.fromEntries((d?.attributes ?? [])
  .map(a => [String(a.name ?? '').trim(), String(a.value_name ?? '').trim()])
  .filter(([k, v]) => k && v && v !== '-'));

/* Los términos que la gente de verdad busca en esa categoría, de `/trends/MLM/{categoriaML}`.
   POR QUE EXISTE ESTO (9-dic-2026, Alan: «cada busqueda sube uno, dos, tres»). `q` es
   obligatorio en /products/search —no se puede listar un dominio entero— y cada término se
   agota en 200 productos, asi que lo unico que amplia la cobertura son MAS TERMINOS. Los de la
   mano son 7-16 por categoria y traen siempre a los mismos: una corrida mas no descubre nada
   porque ya estan todos en la bandeja. /trends responde 200 en las 28 categorias y da de 34 a
   50 terminos vivos, que ademas cambian solos con la temporada.
   Lo que NO hace: decidir si un producto es de la categoria. Un termino de tendencia puede
   venir de otra cosa —las seis categorias de suplementos comparten la categoria de ML, asi que
   a magnesio le llegan terminos de creatina—, y de eso se encargan, como siempre, el filtro de
   dominio y el de clase. Un termino que no aporta solo cuesta dos llamadas. */
async function terminosTendencia(cfg, aMano) {
  if (SIN_TENDENCIAS || TOPE_TENDENCIAS <= 0) return [];
  const ya = new Set(aMano.map(norm));
  const out = [];
  for (const catML of cfg.categoriasML ?? []) {
    const r = await api(`/trends/MLM/${catML}`);
    if (!r.ok) { ERRORES.push({ tendencias: catML, status: r.status }); continue; }
    for (const t of Array.isArray(r.data) ? r.data : []) {
      const k = String(t?.keyword ?? '').trim();
      // Los nombres completos de una publicacion entran como «termino» en /trends («celular
      // samsung galaxy s23 ultra ram 8gb + 256gb negro bateria 5 ah excelente reacondicionado»)
      // y buscan un solo producto: no valen el par de llamadas.
      if (!k || k.length > 48 || ya.has(norm(k))) continue;
      ya.add(norm(k));
      out.push(k);
      if (out.length >= TOPE_TENDENCIAS) return out;
    }
  }
  return out;
}

// ── descubrimiento de una categoría ──────────────────────────────────────────
async function descubrir(cat, base, bandejaPrevia) {
  const cfg = cat.descubrir;
  const aMano = TERMINOS_ARG.length ? TERMINOS_ARG : cfg.terminos;
  const deTendencia = TERMINOS_ARG.length || IDS_ARG.length ? [] : await terminosTendencia(cfg, aMano);
  const terminos = [...aMano, ...deTendencia];
  const crudos = new Map();
  const porTermino = [];

  // ── fuente 0: IDs dados a mano (--ids) ──
  if (IDS_ARG.length) {
    const fichas = await pool(IDS_ARG, CONC, async id => (await api(`/products/${id}`)).data ?? null);
    fichas.forEach((d, i) => {
      if (!d) { ERRORES.push({ id: IDS_ARG[i], status: 'sin ficha' }); return; }
      crudos.set(d.id, { ...d, _termino: 'ID dado a mano', _fuente: 'ids', _pos: i });
    });
  }

  // ── fuente 1: el ranking de más vendidos (los que SÍ se venden) ──
  const rankings = [];
  if (FUENTE !== 'busqueda' && !IDS_ARG.length) {
    for (const catML of cfg.categoriasML ?? []) {
      const r = await api(`/highlights/MLM/category/${catML}`);
      if (!r.ok) { ERRORES.push({ ranking: catML, status: r.status }); continue; }
      const ids = (r.data?.content ?? []).filter(x => x.type === 'PRODUCT');
      rankings.push({ categoria: catML, productos: ids.length });
      // El ranking solo da el id, así que la ficha se pide aparte.
      const fichas = await pool(ids, CONC, async x => (await api(`/products/${x.id}`)).data ?? null);
      fichas.forEach((d, i) => {
        if (!d) return;
        crudos.set(d.id, { ...d, _termino: `más vendidos ${catML}`, _fuente: 'ranking', _pos: ids[i].position ?? i });
      });
    }
  }

  // ── fuente 2: la búsqueda por términos (mucho más, pero sin saber si se venden) ──
  if (FUENTE !== 'ranking' && !IDS_ARG.length) for (const q of terminos) {
    let n = 0, err = null;
    for (let p = 0; p < PAGINAS; p++) {
      const off = p * 100;
      const r = await api(`/products/search?site_id=MLM&q=${encodeURIComponent(q)}&limit=100&offset=${off}`);
      if (!r.ok) { err = r.status; ERRORES.push({ termino: q, offset: off, status: r.status }); break; }
      const res = r.data?.results ?? [];
      // La posición en los resultados es lo más cerca que estamos de «qué tan buscado es»; se
      // guarda para ordenar la bandeja por ahí y no por cuántos atributos trae la ficha, que no
      // tiene nada que ver con que el producto se venda.
      res.forEach((it, i) => { n++; if (!crudos.has(it.id)) crudos.set(it.id, { ...it, _termino: q, _fuente: 'busqueda', _pos: off + i }); });
      if (res.length < 100) break;
    }
    porTermino.push({ termino: q, resultados: n, error: err });
  }

  // ── filtro de pertenencia a la categoría ──
  const dominios = new Set(cfg.dominios ?? []);
  const descartes = { inactivo: 0, dominio: 0, clase: 0 };
  const ejemplosDescarte = [];
  const relevantes = [];
  for (const it of crudos.values()) {
    if (it.status !== 'active') { descartes.inactivo++; continue; }
    if (dominios.size && !dominios.has(it.domain_id)) {
      descartes.dominio++;
      if (ejemplosDescarte.length < 8) ejemplosDescarte.push({ id: it.id, motivo: `dominio ${it.domain_id}`, nombre: it.name });
      continue;
    }
    if (cfg.clase) {
      const txt = cfg.clase.atributos.map(a => (a === '@nombre' ? it.name : attrsDe(it)[a]) ?? '').join(' ');
      if (!cfg.clase.rx.test(txt)) {
        descartes.clase++;
        if (ejemplosDescarte.length < 8) ejemplosDescarte.push({ id: it.id, motivo: `clase "${txt.trim() || '(sin clase)'}"`, nombre: it.name });
        continue;
      }
    }
    relevantes.push(it);
  }

  // ── duplicados contra la base y contra la bandeja ──
  const prods = base[cat.datos] ?? [];
  const porMlId = new Map(prods.filter(p => p.mlId).map(p => [p.mlId, p]));
  const porGtin = new Map();
  for (const p of prods) for (const g of [].concat(p.gtin ?? [])) if (g) porGtin.set(String(g).replace(/^0+/, ''), p);
  /* ── Categorías de FAMILIAS: el duplicado es «mismo modelo, misma capacidad» ───────────────
     En proteína cada catálogo es un producto distinto, así que basta comparar `mlId` y GTIN. En
     celulares no: Mercado Libre tiene varias fichas de catálogo del MISMO teléfono (la normal,
     la «sólo eSIM», la del distribuidor autorizado…), cada una con su propio MLM. Comparar solo
     el `mlId` dejaba la bandeja con 300 iPhones de los que ~9 de cada 10 eran el iPhone 17 Pro
     256 GB que ya está publicado, con otro número.
     Lo que de verdad identifica el teléfono en esta página es (familia, capacidad): si ya hay un
     iPhone 17 Pro de 512 GB en la página, otra ficha de iPhone 17 Pro de 512 GB es ese mismo
     teléfono y no cabe —`agregarVariantes` la rechazaría al publicar—, así que se cuenta como
     duplicado aquí y no se le hace perder el tiempo a nadie.
     Lo que NO se descarta: un modelo que no tiene familia en la página (un iPhone 15 Pro) o una
     capacidad que falta. Eso es justo lo que vale la pena descubrir, y se guarda con `_familia`
     apuntando a la familia que le toca —o a null, que significa «hay que escribir su familia
     antes de poder publicarlo»— para que el reporte y el alta lo digan sin volver a adivinar. */
  let familiasPagina = null;
  /* `familiaPorProducto` (tablets): ahí una tarjeta ES un catálogo y la familia se crea al
     publicar, así que no hay familia que resolver ni hueco de capacidad que comparar. Lo que
     impide duplicar sigue siendo el `mlId`, que se compara siempre. */
  if (cat.tipo === 'familias' && !cat.familiaPorProducto) {
    const r = leerArray(resolve(ROOT, cat.file), cat.varName);
    if (!r.ok) {
      ERRORES.push({ pagina: cat.file, motivo: r.motivo });
      console.warn(`⚠ no se pudo leer ${cat.file} (${r.motivo}): no se podrá decir de qué familia es cada candidato`);
    } else familiasPagina = r.datos;
  }
  /* La LLAVE del «hueco» (lo que de verdad identifica un teléfono dentro de su familia) no es la
     misma en las dos páginas de familias, y tiene que coincidir letra por letra con la que usa
     `aplicar-nuevos.mjs` al publicar: en iPhone la variante es la capacidad sola
     (`almacenamientoGB`), y en Android es (capacidad, RAM) —la página guarda `{storage, ram}`—.
     Hasta dic-2026 este dedup usaba SIEMPRE `almacenamientoGB`, que las variantes Android NO tienen,
     así que para Android el conjunto `yaEnPagina` quedaba VACÍO y no descartaba nada: la bandeja se
     llenaba de capacidades ya publicadas y la publicación las rechazaba una a una («ya está en la
     base», «la familia ya tiene esa variante»). */
  const ES_ANDROID = cat.prefix === 'android';
  const huecoVar = v => (ES_ANDROID
    ? (v?.storage > 0 && v?.ram > 0 ? `${v.storage}|${v.ram}` : null)
    : (v?.almacenamientoGB ? `${v.almacenamientoGB}` : null));
  const huecoDatos = ({ gb, ram }) => (ES_ANDROID
    ? (gb > 0 && ram > 0 ? `${gb}|${ram}` : null)
    : (gb ? `${gb}` : null));

  const yaEnPagina = new Set();
  if (familiasPagina) {
    for (const f of familiasPagina) {
      for (const v of f.variantes ?? []) { const h = huecoVar(v); if (h) yaEnPagina.add(`${f.modeloBase}|${h}`); }
    }
    // La base manda igual que la página: un producto puede estar en la base y oculto en la
    // página (pausado), y volver a descubrirlo no ayuda a nadie.
    for (const p of prods) {
      const mb = p._modeloBase ?? null;
      const h = huecoDatos({ gb: gbDeTexto(p.especs?.almacenamiento), ram: gbDeTexto(p.especs?.ram) });
      if (mb && h) yaEnPagina.add(`${mb}|${h}`);
    }
  }
  /** (familia, hueco) de un candidato, o null si no se puede saber. `hueco` ya trae capacidad+RAM
      en Android y capacidad sola en iPhone, listo para comparar con `yaEnPagina`. */
  const sitioEnPagina = (attrs, esp) => {
    if (!familiasPagina) return null;
    const fam = resolverFamilia(familiasPagina, { modelo: attrs.MODEL, marca: attrs.BRAND, linea: attrs.LINE });
    const gb = gbDeTexto(esp.almacenamiento ?? attrs.INTERNAL_MEMORY);
    const ram = gbDeTexto(esp.ram ?? attrs.RAM);
    return { modeloBase: fam.ok ? fam.familia.modeloBase : null, gb, hueco: huecoDatos({ gb, ram }), motivo: fam.ok ? null : fam.motivo };
  };

  /* La firma marca+características es un AVISO de posible duplicado, no un descarte, y cada
     categoría dice con qué claves se arma (`descubrir.firma`). Una categoría sin firma declarada
     no recibe ese aviso, a propósito: en iPhone esas claves no existen en la base, y una firma
     vacía casa con TODOS los productos de la categoría —marcaría cada candidato como duplicado
     de un iPhone al azar—. Lo que de verdad impide duplicar algo es el `mlId`, que sí se compara
     siempre, y en las páginas de familias, además, que esa capacidad ya exista en la familia. */
  const clavesFirma = cfg.firma ?? null;
  const firma = vals => (vals.slice(1).some(v => v !== '' && v != null) ? vals.join('|') : null);
  const firmaBase = p => firma([norm(p.marca), ...clavesFirma.map(k => norm(p.especs?.[k]))]);
  const porFirma = new Map(clavesFirma ? prods.map(p => [firmaBase(p), p]).filter(([f]) => f) : []);
  const yaEnBandeja = new Map((bandejaPrevia?.productos ?? []).map(p => [p.id, p]));

  const nuevos = [], duplicados = [], revisar = [];
  for (const it of relevantes) {
    const a = attrsDe(it);
    const gtins = (a.GTIN ?? '').split(/[,;]/).map(s => s.trim().replace(/^0+/, '')).filter(Boolean);
    const dupId = porMlId.get(it.id);
    const dupGtin = gtins.map(g => porGtin.get(g)).find(Boolean);
    if (dupId || dupGtin) {
      duplicados.push({ id: it.id, nombre: it.name, motivo: dupId ? 'mlId' : 'gtin', base: (dupId || dupGtin).id });
      continue;
    }
    const sitio = sitioEnPagina(a, mapearEspecs(a, cfg));
    if (sitio && sitio.modeloBase && sitio.hueco && yaEnPagina.has(`${sitio.modeloBase}|${sitio.hueco}`)) {
      duplicados.push({ id: it.id, nombre: it.name, motivo: 'modelo+capacidad', base: `${sitio.modeloBase} ${sitio.hueco.replace('|', ' GB / ')} GB` });
      continue;
    }
    // Firma marca+contenido+sabor: NO descarta, marca para revisión. Un sabor o un tamaño
    // distinto es otro producto; confundirlos sería peor que tener una tarjeta de más.
    const esp = mapearEspecs(a, cfg);
    const f = clavesFirma ? firma([norm(a.BRAND), ...clavesFirma.map(k => norm(esp[k]))]) : null;
    const posible = f ? porFirma.get(f) : null;
    const reg = { it, a, gtins, sitio, posible: posible ? { id: posible.id, nombre: posible.nombre } : null };
    if (posible) revisar.push(reg); else nuevos.push(reg);
  }

  // Orden: PRIMERO los del ranking de ventas —los únicos de los que sabemos que tienen vendedor—
  // y después los de búsqueda por su posición en los resultados. Hasta el 26-nov-2026 se ordenaba
  // por número de atributos, que no dice nada sobre si el producto se vende: por eso los primeros
  // de la bandeja salían «no disponible» 8 de cada 10.
  const puntua = r => (r.it._fuente === 'ranking' ? 0 : 10000) + (r.it._pos ?? 9999);
  const candidatos = [...nuevos, ...revisar].sort((x, y) => puntua(x) - puntua(y));
  const tope = TOPE > 0 ? TOPE : candidatos.length;
  const aFichar = candidatos.filter(r => !yaEnBandeja.has(r.it.id)).slice(0, tope);

  // ── ficha completa: imágenes, variantes, descripción ──
  const fichas = await pool(aFichar, CONC, async r => (await api(`/products/${r.it.id}`)).data ?? null);

  const ahora = new Date().toISOString();
  const productos = [];
  aFichar.forEach((r, i) => {
    const d = fichas[i] ?? r.it;
    const a = { ...r.a, ...attrsDe(d) };
    const pics = (d.pictures ?? []).map(p => p.secure_url || p.url).filter(Boolean);
    productos.push({
      id: r.it.id,                       // ID de producto de CATÁLOGO (el que va a `mlId`)
      catalogId: d.catalog_product_id ?? r.it.id,
      categoria: cat.datos,
      estado: r.posible ? 'revisar' : 'new_unpublished',
      nombre: d.name ?? r.it.name,
      marca: a.BRAND ?? null,
      modelo: a.MODEL ?? a.TRADE_NAME ?? a.LINE ?? null,
      dominio: d.domain_id ?? r.it.domain_id,
      statusML: d.status ?? r.it.status,
      gtin: r.gtins,
      imagen: pics[0] ?? null,
      imagenes: pics.slice(0, 6),
      descripcion: d.short_description?.content ?? null,
      caracteristicas: (d.main_features ?? []).map(f => f.text).filter(Boolean),
      variantes: (d.pickers ?? []).flatMap(p => (p.products ?? []).map(v => ({
        picker: p.picker_name, etiqueta: v.picker_label, id: v.product_id,
      }))),
      urlML: `https://www.mercadolibre.com.mx/p/${r.it.id}`,
      // Cuándo tocó ML esta ficha por última vez. NO dice si hay stock —eso no lo sabemos, ver
      // abajo—, pero una ficha que lleva semanas sin moverse suele ser una sin vendedores, así
      // que se enseña en el Centro como pista para decidir a cuál pedirle enlace primero.
      actualizadoML: d.last_updated ?? r.it.last_updated ?? null,
      especs: mapearEspecs(a, cfg),
      _mlAtributos: attrsLegibles(d),
      obligatoriasFaltantes: (cfg.obligatorias ?? []).filter(k => mapearEspecs(a, cfg)[k] == null),
      recomendadasFaltantes: (cfg.recomendadas ?? []).filter(k => mapearEspecs(a, cfg)[k] == null),
      posibleDuplicadoDe: r.posible,
      /* Páginas de familias: a qué familia de la página le toca esta variante. null significa
         que ese modelo todavía no tiene familia escrita, así que no se puede publicar hasta que
         Alan la escriba; `_familiaMotivo` dice por qué no se pudo saber. */
      _familia: r.sitio ? r.sitio.modeloBase : undefined,
      _familiaMotivo: r.sitio && !r.sitio.modeloBase ? r.sitio.motivo : undefined,
      termino: r.it._termino,
      fuente: r.it._fuente ?? 'busqueda',
      // true solo para los del ranking: de esos sabemos que alguien los está vendiendo. En los de
      // búsqueda no lo sabemos, y decir que sí sería inventarlo.
      seVende: r.it._fuente === 'ranking',
      detectadoEn: ahora,
      linkML: null,
      linkAmz: null,
      precioML: null,                    // la API no da precio: sale del enlace de afiliado
    });
  });

  return {
    productos,
    resumen: {
      terminos: terminos.length, terminosMano: aMano.length, terminosTendencia: deTendencia.length,
      listaTendencia: deTendencia, porTermino,
      crudos: crudos.size, relevantes: relevantes.length,
      descartes, ejemplosDescarte,
      duplicados: duplicados.length, duplicadosDetalle: duplicados.slice(0, 20),
      duplicadosPorMotivo: duplicados.reduce((o, d) => ({ ...o, [d.motivo]: (o[d.motivo] ?? 0) + 1 }), {}),
      /* Solo en páginas de familias: cuántos de los guardados ya tienen familia donde entrar y
         cuántos piden que se escriba antes la ficha del modelo. */
      conFamilia: familiasPagina ? productos.filter(p => p._familia).length : undefined,
      sinFamilia: familiasPagina ? productos.filter(p => p._familia === null).length : undefined,
      posiblesDuplicados: revisar.length,
      nuevos: productos.filter(p => p.estado === 'new_unpublished').length,
      rankings,
      delRanking: productos.filter(p => p.seVende).length,
      guardados: productos.length,
      candidatos: candidatos.length,
      yaEnBandeja: candidatos.filter(r => yaEnBandeja.has(r.it.id)).length,
      /* Los que la busqueda encontro, no estan en la bandeja y aun asi no se guardaron porque
         el tope se lleno. Es la respuesta a «¿cuantos mas hay si subo el tope?», que antes no
         se decia en ningun lado. */
      fueraDeTope: Math.max(0, candidatos.filter(r => !yaEnBandeja.has(r.it.id)).length - productos.length),
      errores: ERRORES.length,
    },
  };
}

/**
 * Funde lo nuevo con lo que ya hay en la bandeja SIN pisar el trabajo manual: si Alan ya pegó
 * un enlace, corrigió una especificación o descartó un producto, eso manda. Repetir la búsqueda
 * no puede volver a crear lo mismo ni deshacer lo hecho: ese es el requisito del punto 11.
 */
function fundir(previos, frescos) {
  const porId = new Map(previos.map(p => [p.id, p]));
  for (const nuevo of frescos) {
    const viejo = porId.get(nuevo.id);
    if (!viejo) { porId.set(nuevo.id, nuevo); continue; }
    porId.set(nuevo.id, {
      ...nuevo,
      estado: viejo.estado,                                   // lo que decidió Alan manda
      linkML: viejo.linkML ?? nuevo.linkML,
      linkAmz: viejo.linkAmz ?? nuevo.linkAmz,
      precioML: viejo.precioML ?? nuevo.precioML,
      especs: { ...nuevo.especs, ...(viejo.especs ?? {}) },   // lo editado a mano gana
      nombre: viejo._nombreEditado ? viejo.nombre : nuevo.nombre,
      _nombreEditado: viejo._nombreEditado,
      detectadoEn: viejo.detectadoEn,
      _revisadoEn: viejo._revisadoEn,
    });
  }
  return [...porId.values()];
}

// ── main ─────────────────────────────────────────────────────────────────────
// El CLI solo corre cuando el archivo se ejecuta directamente. Al importarse (p. ej. para
// reutilizar `mapearEspecs` desde una prueba o un backfill) no dispara ninguna llamada.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();

async function main() {
const registro = Object.fromEntries(entradas());
const cats = TODAS
  ? conDescubrir()
  : CATS_ARG.map(c => {
      const e = registro[c] ?? conDescubrir().find(x => x.datos === c);
      if (!e) throw new Error(`Categoría "${c}" no existe en categorias.js`);
      if (!e.descubrir) throw new Error(`La categoría "${c}" no tiene bloque \`descubrir\` en categorias.js`);
      return e;
    });

if (!cats.length) {
  console.error('Usa --categoria=proteina o --todas. Categorías con descubrimiento: ' +
    conDescubrir().map(c => c.clave).join(', '));
  process.exit(1);
}

TOKEN = await getToken();
const base = leerJSON(ADMIN_PATH, {});
const bandeja = leerJSON(BANDEJA_PATH, { generado: null, categorias: {} });
const historial = leerJSON(LOG_PATH, { busquedas: [] });

for (const cat of cats) {
  const t0 = Date.now();
  const previa = bandeja.categorias[cat.datos] ?? { productos: [] };
  const { productos, resumen } = await descubrir(cat, base, previa);
  const segundos = ((Date.now() - t0) / 1000).toFixed(1);

  console.log(`\n═══ ${cat.titulo} (${cat.datos}) ═══`);
  console.log(`  términos ${resumen.terminos} (${resumen.terminosMano} de la mano + ${resumen.terminosTendencia} de tendencias) · ${resumen.crudos} de catálogo · ${resumen.relevantes} de la categoría`);
  console.log(`  descartados: ${resumen.descartes.inactivo} inactivos · ${resumen.descartes.dominio} de otro dominio · ${resumen.descartes.clase} de otra clase`);
  console.log(`  duplicados en la base: ${resumen.duplicados} · posibles duplicados: ${resumen.posiblesDuplicados}`);
  if (Object.keys(resumen.duplicadosPorMotivo).length) {
    console.log(`    por: ${Object.entries(resumen.duplicadosPorMotivo).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  }
  console.log(`  NUEVOS guardados: ${resumen.guardados} de ${resumen.candidatos} candidatos (ya en bandeja: ${resumen.yaEnBandeja})`);
  if (resumen.fueraDeTope > 0) console.log(`  ⚠ ${resumen.fueraDeTope} candidatos se quedaron fuera por el tope (--tope=${TOPE}): vuelve a correrla o súbelo`);
  console.log(`  de ellos, del ranking de más vendidos (se venden hoy): ${resumen.delRanking}`);
  if (resumen.conFamilia !== undefined) {
    console.log(`  con familia en la página (publicables con su enlace): ${resumen.conFamilia} · sin familia (hay que escribirla antes): ${resumen.sinFamilia}`);
  }
  console.log(`  ${LLAMADAS} llamadas · ${segundos}s · errores de API: ${resumen.errores}`);
  if (resumen.ejemplosDescarte.length) {
    console.log('  ejemplos descartados:');
    for (const e of resumen.ejemplosDescarte.slice(0, 5)) console.log(`    · ${e.motivo} — ${String(e.nombre).slice(0, 60)}`);
  }

  if (APLICAR) {
    const fundidos = fundir(previa.productos ?? [], productos);
    bandeja.categorias[cat.datos] = {
      titulo: cat.titulo,
      actualizado: new Date().toISOString(),
      productos: fundidos,
      ultimaBusqueda: resumen,
    };
    historial.busquedas.unshift({
      fecha: new Date().toISOString(), categoria: cat.datos, titulo: cat.titulo,
      fuente: FUENTE,
      // Los de verdad usados, tendencias incluidas: si no, el historial no explica por que una
      // corrida encontro mas que la anterior con la misma lista escrita en categorias.js.
      terminos: [...(TERMINOS_ARG.length ? TERMINOS_ARG : cat.descubrir.terminos), ...(resumen.listaTendencia ?? [])],
      terminosTendencia: resumen.listaTendencia ?? [],
      encontrados: resumen.crudos, relevantes: resumen.relevantes, nuevos: resumen.guardados,
      duplicados: resumen.duplicados, posiblesDuplicados: resumen.posiblesDuplicados,
      descartados: resumen.descartes, errores: ERRORES.slice(0, 10), llamadas: LLAMADAS, segundos: Number(segundos),
    });
  }
}

if (APLICAR) {
  bandeja.generado = new Date().toISOString();
  historial.busquedas = historial.busquedas.slice(0, MAX_HISTORIAL);
  writeFileSync(BANDEJA_PATH, JSON.stringify(bandeja, null, 1));
  writeFileSync(LOG_PATH, JSON.stringify(historial, null, 1));
  console.log(`\n✓ escritos scripts/bandeja-nuevos.json y scripts/busquedas-catalogo.json`);
  console.log('  Siguiente: node scripts/generar-centro.js y republicar el Centro de Control.');
} else {
  console.log('\n(simulación — nada escrito; agrega --aplicar)');
}
}
