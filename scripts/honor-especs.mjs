#!/usr/bin/env node
/**
 * honor-especs.mjs — completa las CARACTERÍSTICAS de los productos de HONOR que YA están
 * publicados, con DOS fuentes: su nombre (`_honor-especs.js`) y su ficha oficial de honor.com
 * (`_honor-ficha.js`, bajada antes por `honor-ficha.mjs`).
 *
 * POR QUÉ. Hasta dic-2026 el alta de HONOR solo guardaba RAM, almacenamiento y color, así que
 * las 11 tablets y las 5 laptops del feed salían en el sitio con tres datos y «Sin dato» en
 * pantalla, procesador y sistema, aunque su propio nombre los dijera
 * («MagicBook X 15 Intel® Core™ i3-10110U/Windows 10 Home/8GB + 256GB/15.6 pulgadas»). El alta
 * nueva ya las escribe; esto pone al día lo que entró antes.
 *
 * Y POR QUÉ NO BASTA EL NOMBRE. Donde el nombre no dice nada —los 8 relojes y los 5 audífonos,
 * «HONOR Watch 2i Black», «HONOR Earbuds 4»— no había NADA que leer, y esas tarjetas salían en
 * el sitio con «Especificaciones no disponibles». Eso lo arregla la ficha oficial, que sí trae
 * pantalla, GPS, NFC, autonomía, batería, cámaras y procesador (dic-2026).
 *
 * EL ORDEN DE LAS FUENTES NO ES CAPRICHO: primero lo que ya está, luego el NOMBRE, y al final la
 * ficha. El nombre es de nuestro SKU y la ficha es del MODELO, y no siempre son el mismo aparato:
 * la página de la MagicBook 15 anuncia «Ryzen 5 3500U / 8GB» y el producto del feed es el
 * «Ryzen 5 5500U / 16+512GB». Por eso `_honor-ficha.js` no mapea RAM, capacidad ni procesador de
 * laptops, y por eso aquí el nombre pisa a la ficha cuando los dos hablan.
 *
 * SOLO RELLENA, EN LOS DOS SITIOS. Una clave con valor —en la base o en la página— se respeta
 * siempre; solo se escriben los huecos. Escribe `merged-admin.json` Y el array JS de cada
 * página (que es de donde salen el filtro, la comparativa y la tarjeta), emparejando por `id` en
 * las categorías planas y por `_modeloBase` en las de familias (tablets), donde las
 * características del modelo viven en la familia y no en la variante.
 *
 * Uso:
 *   node scripts/honor-especs.mjs                       # simulación: dice qué cambiaría
 *   node scripts/honor-especs.mjs --aplicar
 *   node scripts/honor-especs.mjs --categoria=laptops,tecnologia_tablets [--aplicar]
 *
 * Después de --aplicar: node scripts/check-site.js (y generar-centro.js si vas a republicarlo).
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { entradas } from './categorias.js';
import { escribirEspecsObjeto, escribirCamposFamilia } from './_html-precios.js';
import { especsDeNombre, memoriaDe } from './_honor-especs.js';
import { especsDeFicha } from './_honor-ficha.js';

const ROOT = resolve(import.meta.dirname, '..');
const ADMIN = resolve(ROOT, 'scripts/merged-admin.json');
const FICHAS = resolve(ROOT, 'scripts/honor-fichas.json');
const APLICAR = process.argv.includes('--aplicar');
/* El repaso normal SOLO RELLENA huecos. `--corregir-memoria` es la excepción, para lo que el
   lector viejo de nombres leyó MAL y no vacío: el HONOR Pad X7 («4GB+128G», sin la B final)
   quedó publicado con `almacenamiento: 4 GB`, que es su RAM. Va aparte y hay que pedirlo porque
   es lo único aquí que pisa un dato que ya estaba. No toca la variante del array de una página
   de familias (`storage`, `etiqueta`): eso se arregla a mano y el script lo dice. */
const CORREGIR = process.argv.includes('--corregir-memoria');
const CATS = (process.argv.find(a => a.startsWith('--categoria=')) || '').split('=').slice(1).join('=')
  .split(',').map(s => s.trim()).filter(Boolean);

const vacio = v => v == null || String(v).trim() === '';
/**
 * Claves que son EL MISMO HECHO con dos nombres. Si una tiene valor, la otra no se rellena desde
 * la ficha: el HONOR X7d tenía `cam: '50 MP'` de Mercado Libre y la ficha oficial dice 108 MP, y
 * escribir la segunda en `camPrincipal` dejaba el mismo teléfono anunciando dos cámaras
 * distintas. La diferencia se REPORTA para decidirla a mano, que es lo que ya se hace con la
 * memoria discordante.
 */
const ALIAS = { cam: 'camPrincipal', camPrincipal: 'cam' };
const cifra = v => { const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null; };

/**
 * Las FAMILIAS de `/celulares/android/` no guardan un objeto `especs`: guardan campos sueltos,
 * con otros nombres y otros tipos que la base (`bateriaMah` en MILES, `pantalla` y `camPrincipal`
 * como número, `nfc` como booleano). Esta es esa traducción, y es lo único que separa un dato que
 * ya está en la base de una tarjeta que lo pinta. Lo que no se pueda convertir a número no se
 * manda: un `bateriaMah: '7.1k mAh'` escrito como texto rompería el filtro de la página.
 */
function camposDeFamilia(especs, clave) {
  if (clave !== 'celulares_android') return null;
  const e = especs || {};
  const campos = {};
  if (e.chip) campos.chip = String(e.chip);
  if (cifra(e.pantalla)) campos.pantalla = cifra(e.pantalla);
  if (cifra(e.hz)) campos.hz = cifra(e.hz);
  if (cifra(e.camPrincipal ?? e.cam)) campos.camPrincipal = cifra(e.camPrincipal ?? e.cam);
  const mah = cifra(e.bateria);
  if (mah) campos.bateriaMah = /k\s*mah/i.test(String(e.bateria)) ? mah : Math.round(mah / 100) / 10;
  if (e.nfc === 'Sí' || e.nfc === 'No') campos.nfc = e.nfc === 'Sí';
  return Object.keys(campos).length ? campos : null;
}
/**
 * Una ficha es de HONOR si la publicó el feed, si tiene una oferta de la tienda HONOR o si es de
 * la marca y entró por Mercado Libre: su ficha oficial describe el mismo aparato, y los relojes
 * HONOR de ML eran justamente los que salían sin una sola característica.
 */
const esHonor = p => p.estadoML === 'honor'
  || (Array.isArray(p.ofertas) && p.ofertas.some(o => o && o.tienda === 'honor'))
  || String(p.marca ?? '').trim().toLowerCase() === 'honor';

const db = JSON.parse(readFileSync(ADMIN, 'utf8'));
/* La caché de fichas oficiales. Si no está, esto sigue funcionando con el nombre y lo dice: una
   pieza que falta no puede dejar sin repaso a las categorías que sí se leen del nombre. */
let FICHAS_CACHE = {};
if (existsSync(FICHAS)) FICHAS_CACHE = JSON.parse(readFileSync(FICHAS, 'utf8')).fichas || {};
else console.log('(sin scripts/honor-fichas.json: solo se leerá el nombre — córrelo con node scripts/honor-ficha.mjs)');
let totBase = 0, totPagina = 0, totFicha = 0;
const discordantes = [], corregidos = [];

for (const [clave, cat] of entradas()) {
  if (cat.principal === false) continue;                    // páginas espejo: las escribe su principal
  if (CATS.length && !CATS.includes(clave) && !CATS.includes(cat.datos)) continue;
  const datosKey = cat.datos || clave;
  const arr = db[datosKey];
  if (!Array.isArray(arr)) continue;
  const honor = arr.filter(esHonor);
  if (!honor.length) continue;

  const esFamilias = (cat.tipo ?? 'plano') === 'familias';
  const paraPagina = [];
  let enBase = 0, campos = 0;

  for (const p of honor) {
    const mem = memoriaDe(p.nombre);
    const gbDe = t => { const m = String(t ?? '').match(/([\d.]+)\s*(TB|GB)/i); if (!m) return null; const n = parseFloat(m[1]); return /tb/i.test(m[2]) ? n * 1024 : n; };
    const cap = n => (n >= 1024 ? `${n / 1024} TB` : `${n} GB`);
    for (const [clv, val] of [['ram', mem.ram], ['almacenamiento', mem.almacenamiento]]) {
      if (!val) continue;
      const actual = gbDe((p.especs || {})[clv]);
      if (actual == null || actual === val) continue;
      const linea = `${clave} ${p.id}: ${clv} dice "${p.especs[clv]}" y el nombre dice "${cap(val)}"`;
      if (!CORREGIR) { discordantes.push(`${linea} — corrígelo con --corregir-memoria`); continue; }
      p.especs[clv] = cap(val); corregidos.push(linea);
    }
    /* El nombre manda sobre la ficha (es del SKU; la ficha es del modelo), y lo que ya está en
       la base manda sobre los dos. */
    const ficha = FICHAS_CACHE[String(p.id)];
    const deFicha = ficha ? especsDeFicha(ficha.atributos, datosKey) : {};
    if (ficha && Object.keys(deFicha).length) {
      /* `_honorFicha` ya existe y es la página de COMPRA que trae el feed: no se pisa. Esto es
         de dónde salieron las características, que es otra URL y otra fecha. */
      p._honorSpecUrl = ficha.url;
      p._honorSpecFecha = ficha.fecha;
      totFicha++;
    }
    const leido = { ...deFicha, ...especsDeNombre(p.nombre, datosKey) };
    if (!Object.keys(leido).length) continue;
    const especs = p.especs && typeof p.especs === 'object' ? p.especs : (p.especs = {});
    const nuevos = {};
    for (const [k, v] of Object.entries(leido)) {
      if (!vacio(especs[k])) continue;                      // lo que ya hay manda, venga de donde venga
      const otro = ALIAS[k];
      if (otro && !vacio(especs[otro])) {
        if (String(especs[otro]).trim() !== String(v).trim()) {
          discordantes.push(`${clave} ${p.id}: ${otro} dice "${especs[otro]}" y la ficha oficial dice "${v}" — decídelo a mano`);
        }
        continue;
      }
      nuevos[k] = v;
    }
    if (Object.keys(nuevos).length) {
      Object.assign(especs, nuevos);
      enBase++; campos += Object.keys(nuevos).length;
    }
    /* A la página va TODO lo leído, no solo lo que faltaba en la base: la página puede tener el
       hueco aunque la base no, y `escribirEspecsObjeto` vuelve a filtrar por lo que esté vacío
       allí. En familias la ficha del modelo es la FAMILIA, así que se empareja por `_modeloBase`. */
    if (esFamilias) {
      paraPagina.push({ modeloBase: p._modeloBase ?? null, id: String(p.id), especs: leido, producto: p });
    } else {
      paraPagina.push({ id: String(p.id), especs: leido });
    }
  }

  let pag = { cambios: 0, campos: 0, sinCampo: 0 };
  if (paraPagina.length) {
    const r = escribirEspecsObjeto(resolve(ROOT, cat.file), cat.varName, paraPagina, { dryRun: !APLICAR });
    if (!r.ok) { console.log(`· ${clave}: la página NO se tocó (${r.motivo})`); }
    else pag = r;
    /* Las familias de campos planos (celulares) no las toca `escribirEspecsObjeto` —no tienen
       objeto `especs`—, así que van por su propio camino con lo que YA está en la base: ahí el
       dato puede venir de la ficha de hoy o de Mercado Libre de otro día, y la tarjeta lo
       necesita igual. */
    if (esFamilias) {
      const planas = [];
      for (const it of paraPagina) {
        const campos = camposDeFamilia({ ...(it.producto.especs || {}), ...it.especs }, datosKey);
        if (campos) planas.push({ modeloBase: it.modeloBase, id: it.id, campos });
      }
      if (planas.length) {
        const rf = escribirCamposFamilia(resolve(ROOT, cat.file), cat.varName, planas, { dryRun: !APLICAR });
        if (!rf.ok) console.log(`· ${clave}: las familias NO se tocaron (${rf.motivo})`);
        else { pag.campos += rf.campos; pag.cambios += rf.cambios; }
      }
      /* Una familia de campos planos ya la atendió `escribirCamposFamilia`, así que no es un
         pendiente de `sync-especs-plana.mjs` —que además se niega en las páginas de familias—. */
      pag.sinCampo = 0;
    }
  }

  console.log(`· ${clave}: ${honor.length} ficha(s) de HONOR · base ${enBase} con ${campos} dato(s) nuevo(s)`
    + ` · página ${pag.cambios} tarjeta(s) con ${pag.campos} dato(s)`
    + (pag.sinCampo ? ` · ${pag.sinCampo} con tarjeta de campos planos` : ''));
  /* Tarjetas PLANAS (laptops: `procesador`, `pantalla`, `os`… como campos sueltos y la pantalla
     como número, no como '15.6 "'). Esa conversión ya la hace `sync-especs-plana.mjs`, que es su
     dueño; aquí solo se deja la base lista y se dice el paso que falta, en vez de tener dos
     scripts escribiendo el mismo array con dos criterios. */
  if (pag.sinCampo) console.log(`    → tarjetas de campos planos: node scripts/sync-especs-plana.mjs --categoria=${clave} --aplicar`);
  totBase += campos; totPagina += pag.campos;
}

for (const d of discordantes) console.log(`  ⚠ ${d}`);
for (const d of corregidos) console.log(`  ✎ corregido ${d}`);
if (corregidos.length) {
  console.log('  → en una página de FAMILIAS la variante guarda además `storage` y `etiqueta`:');
  console.log('    revísalos a mano en el array de la página, este script no los toca.');
}

if (APLICAR) {
  writeFileSync(ADMIN, JSON.stringify(db, null, 2), 'utf8');
  console.log(`\n✅ ${totBase} dato(s) escritos en la base y ${totPagina} en las páginas (${totFicha} ficha(s) oficiales usadas).`);
  console.log('   Siguiente: node scripts/check-site.js');
} else {
  console.log(`\n(ensayo) ${totBase} dato(s) entrarían en la base y ${totPagina} en las páginas`
    + ` (${totFicha} ficha(s) oficiales usadas). Agrega --aplicar.`);
}
