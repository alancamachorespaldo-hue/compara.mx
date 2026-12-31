#!/usr/bin/env node
/**
 * aplicar-nuevos.mjs — publica (o descarta) los productos de la BANDEJA que Alan aprobó en el
 * Centro de Control. Es el único camino por el que un producto descubierto por la API entra al
 * sitio: `descubrir-catalogo.mjs` solo llena la bandeja y nunca toca la base ni las páginas.
 *
 *   node scripts/aplicar-nuevos.mjs cambios.json            (simulación: dice qué haría)
 *   node scripts/aplicar-nuevos.mjs cambios.json --aplicar
 *
 * El archivo es el JSON del botón «Copiar cambios» del Gestor:
 *   { "categoria": "proteina",
 *     "publicar": [ { "id":"MLM44664907", "linkML":"https://meli.la/…", "linkAmz":"…" ,
 *                     "nombre":"…", "marca":"…", "especs":{ "proteinaPorPorcion":25, … } } ],
 *     "eliminar": [ "MLM123…" ] }
 *
 * QUÉ COMPRUEBA ANTES DE PUBLICAR (si algo falla, ese producto no entra y los demás sí):
 *   1. que siga en la bandeja de esa categoría;
 *   2. que tenga enlace de afiliado de Mercado Libre;
 *   3. que ese enlace ABRA DE VERDAD el producto aprobado — se resuelve con `resolverAfiliado()`
 *      y se compara el `mlId` de la tarjeta contra el ID de catálogo. Es la comprobación que
 *      pidió Alan ("entro con el ID del catálogo para verificar si es tal"), y de paso es lo que
 *      evita el desastre conocido: un enlace que acaba en la tarjeta por defecto del perfil;
 *   4. que el enlace traiga precio (sin precio la tarjeta sale vacía) y que no esté pausada;
 *   5. que estén las especificaciones obligatorias de la categoría (`categorias.js`);
 *   6. que un `linkAmz`, si lo hay, lleve el tag vigente guiasdecomp01-20;
 *   7. que el ID de catálogo no esté ya en la base (nunca se duplica un producto publicado).
 *
 * Lo que escribe: `merged-admin.json` (producto nuevo, `activo:true`) y el array JS de la página
 * de la categoría, que parsea antes de escribir.
 *
 * DOS FORMAS DE PÁGINA, Y LA DIFERENCIA IMPORTA. En una categoría plana (proteína, freidoras) el
 * catálogo es una tarjeta y entra con `agregarProductos()`. En una de FAMILIAS (celulares) el
 * array guarda modelos con sus variantes de almacenamiento dentro, así que el catálogo es una
 * VARIANTE: `_familias-alta.js` decide de qué familia es —exigiendo que el modelo de la API case
 * exacto con el nombre de una familia de la página— y `agregarVariantes()` la mete ahí dentro, en
 * su sitio por capacidad. Si la familia no existe o queda en duda, ese producto NO se publica y
 * se dice por qué: una variante en la familia equivocada enseñaría dos teléfonos distintos bajo
 * el mismo nombre, que es mucho peor que un alta que se queda pendiente.
 * Borrar desde la bandeja es LÓGICO: el producto queda con estado `eliminado` y su fecha, nunca
 * se toca la base ni ningún producto ya publicado.
 *
 * Después de correrlo: `node scripts/sync-pausas.js`, `node scripts/generar-centro.js`.
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { entradas } from './categorias.js';
/* La tarjeta plana estándar, para la PRIMERA alta de ML en una página que solo tenía Temu. */
const ESQUEMA_PLANO = ['id', 'nombre', 'marca', 'linkML', 'linkAmz', 'precioML', 'precioAmz', 'imagen', 'especs'];
import { agregarProductos, agregarVariantes, agregarFamilias, leerArray } from './_html-precios.js';
import { resolverFamilia, altaVariante, altaVarianteAndroid, crearFamiliaAndroid, identidadFamiliaAndroid, altaFamiliaProducto, gbDeTexto, slugFamilia } from './_familias-alta.js';
import { resolverAfiliado } from './resolver-afiliado.js';
import { mismaPublicacion } from './precios-por-link.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const ADMIN_PATH = resolve(ROOT, 'scripts/merged-admin.json');
/* --up: productos SIN ficha de catálogo (publicaciones /up/MLMU…). Mismo camino y mismos candados,
   pero la bandeja es la de productos-up.mjs y cada uno se identifica por su publicación (itemId/upId). */
const ES_UP = process.argv.includes('--up');
const BANDEJA_PATH = resolve(ROOT, ES_UP ? 'scripts/productos-up.json' : 'scripts/bandeja-nuevos.json');
const TAG_AMZ = 'tag=guiasdecomp01-20';

const APLICAR = process.argv.includes('--aplicar');
const archivo = process.argv.slice(2).find(a => !a.startsWith('--'));
if (!archivo) { console.error('Uso: node scripts/aplicar-nuevos.mjs <cambios.json> [--aplicar]'); process.exit(1); }

const cambios = JSON.parse(readFileSync(resolve(archivo), 'utf8'));

/* El Centro tiene DOS botones «Copiar para publicar» y los dos dan JSON, así que pegar uno en
   el workflow del otro es el error fácil —lo hizo Alan el 9-dic-2026 y el mensaje fue
   «Categoría "undefined" no registrada en categorias.js», que no dice nada—. Aquí se reconoce
   el formato ajeno y se dice a dónde va. El de la BANDEJA es {categoria, publicar:[…]}; el de
   «Editado aquí» es [{cat, id, cambios:{…}}]. */
// El panel HONOR tiene su propio «Copiar para publicar»: { tienda:'honor', publicar:[…] }. Va por
// aplicar-honor.mjs / publicar-honor.yml, no por aquí. Sin esto el JSON de HONOR caía en el error
// genérico «Categoría "undefined"…» (pasó el 17-dic-2026 al pegarlo en «Publicar productos nuevos»).
if (cambios && !Array.isArray(cambios) && cambios.tienda === 'honor') {
  console.error('Este JSON es del panel HONOR del Centro ({ tienda: "honor", publicar: […] }):');
  console.error('son ofertas de HONOR, no altas de la bandeja de Mercado Libre.');
  console.error('Va en el workflow «Publicar ofertas de HONOR» (publicar-honor.yml),');
  console.error('o en la máquina:  node scripts/aplicar-honor.mjs ' + archivo + ' --aplicar');
  process.exit(1);
}

const pareceEdiciones = Array.isArray(cambios)
  ? cambios.some(x => x && x.cambios && (x.cat || x.id))
  : Object.values(cambios || {}).some(x => x && x.cambios);
if (pareceEdiciones) {
  console.error('Este JSON es el de «Editado aquí» del Gestor: son cambios de productos que YA');
  console.error('están en la base (un enlace nuevo, un precio, una pausa), no altas de la bandeja.');
  console.error('Va en el workflow «Aplicar cambios de producto (Centro)» (aplicar-productos.yml),');
  console.error('o en la máquina:  node scripts/aplicar-productos.mjs ' + archivo + ' --aplicar');
  process.exit(1);
}

const cat = Object.fromEntries(entradas())[cambios.categoria]
  ?? entradas().map(([, c]) => c).find(c => c.datos === cambios.categoria);
if (!cat) {
  console.error(`Categoría "${cambios.categoria}" no registrada en categorias.js`);
  console.error('Si pegaste el JSON de la bandeja, su campo `categoria` tiene que ser una clave');
  console.error('de categorias.js. Si no trae `categoria`, quizá sea el JSON de otro botón.');
  process.exit(1);
}

const base = JSON.parse(readFileSync(ADMIN_PATH, 'utf8'));
const bandeja = existsSync(BANDEJA_PATH) ? JSON.parse(readFileSync(BANDEJA_PATH, 'utf8')) : { categorias: {} };
const enBandeja = bandeja.categorias?.[cat.datos]?.productos ?? [];
const porId = new Map(enBandeja.map(p => [p.id, p]));
const prods = base[cat.datos] ?? (base[cat.datos] = []);
const obligatorias = cat.descubrir?.obligatorias ?? [];
const ES_FAMILIAS = (cat.tipo ?? 'plano') === 'familias';
/* iPhone y Android son los dos de familias, pero su variante tiene forma distinta: iPhone la
   identifica por capacidad y Android por (capacidad, RAM). `ES_ANDROID` elige el constructor de
   variante, la llave de «hueco» (para que no entren dos fichas del mismo teléfono) y el orden que
   se le pasa a `agregarVariantes`. */
const ES_ANDROID = ES_FAMILIAS && cat.prefix === 'android';
/* Páginas de familias donde UNA TARJETA ES UN CATÁLOGO (tablets): no hay familia editorial que
   buscar, la familia se crea con el producto. Ver `altaFamiliaProducto` en `_familias-alta.js`. */
const ES_TARJETA = ES_FAMILIAS && cat.familiaPorProducto === true;
const altaFamilia = ES_ANDROID ? altaVarianteAndroid : altaVariante;
const claveHueco = v => (ES_ANDROID ? `${v.storage}|${v.ram}` : v.almacenamientoGB);
const capGB = v => (ES_ANDROID ? v.storage : v.almacenamientoGB);
const opcionesVar = ES_ANDROID
  ? { clave: v => (v && v.storage > 0 && v.ram > 0 ? `${v.storage}|${v.ram}` : null),
      pos: v => (v ? (v.storage || 0) * 1000 + (v.ram || 0) : 0) }
  : {};
const PAGINA = resolve(ROOT, cat.file);

/* En una página de familias hay que LEER la página antes de decidir: la familia a la que
   pertenece el catálogo vive ahí, no en la base. Si no se puede leer, no se publica nada. */
let familiasPagina = [];
if (ES_FAMILIAS) {
  const r = leerArray(PAGINA, cat.varName);
  if (!r.ok) {
    console.error(`No se pudo leer ${cat.file} (${r.motivo}). Sin eso no hay forma de saber en qué familia va cada producto.`);
    process.exit(1);
  }
  familiasPagina = r.datos;
}
/* Ids ya tomados, en la base Y en la página: el id de la variante nueva no puede pisar ninguno. */
const idsUsados = new Set([
  ...prods.map(p => String(p.id)),
  ...familiasPagina.flatMap(f => (f.variantes ?? []).map(v => v && String(v.id))),
].filter(Boolean));
/* `modeloBase` ya tomados, en la página Y en la base: en tablets cada alta crea su familia, así
   que el slug de la nueva no puede chocar con ninguno (ni con el de otra alta de la misma tanda). */
const modelosBaseUsados = new Set([
  ...familiasPagina.map(f => f && String(f.modeloBase)),
  ...prods.map(p => p._modeloBase).filter(Boolean).map(String),
].filter(Boolean));

/** Siguiente id numérico libre, mirando la base Y la página (no siempre coinciden). */
function siguienteId() {
  let max = 0;
  for (const p of prods) { const n = Number(p.id); if (isFinite(n)) max = Math.max(max, n); }
  const abs = PAGINA;
  if (existsSync(abs)) {
    const html = readFileSync(abs, 'utf8');
    for (const m of html.matchAll(/^\s*id:\s*(\d+)\s*,/gm)) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

/** Campos derivados: aritmética sobre datos que ya tenemos, nunca un dato inventado. */
function derivar(o) {
  const { precioML: pr, porciones: po, contenidoGramos: cg, gramosPorPorcion: gp, proteinaPorPorcion: pp } = o;
  const out = {};
  if (pr > 0 && po > 0) out.costoPorPorcion = +(pr / po).toFixed(2);
  if (pr > 0 && cg > 0) out.costoPor5g = +(pr / (cg / 5)).toFixed(2);
  if (pp > 0 && gp > 0) out.concentracionProteina = +((pp / gp) * 100).toFixed(2);
  if (pr > 0 && cg > 0 && gp > 0 && pp > 0) {
    const totalProteina = (cg / gp) * pp;
    if (totalProteina > 0) out.costoPor25gProteina = +(pr / (totalProteina / 25)).toFixed(2);
  }
  return out;
}

/* UP: lo que cambia en la base respecto a un producto de catálogo. */
const camposUp = b => (ES_UP ? {
  mlId: null, mlIdFuente: null, itemId: b.itemId, upId: b.id.startsWith('MLMU') ? b.id : null,
  vendedor: b.vendedor ?? null, _altaDesde: 'publicacion-up', _mlFotos: b.imagenes ?? [],
} : {});
/* UP en páginas de familias: los huecos (modelo + capacidad) ya tomados. Un segundo vendedor del
   mismo teléfono no cabe en la tarjeta del modelo, así que entra con tarjeta propia. */
const huecos = new Set(familiasPagina.flatMap(f => (f.variantes ?? []).map(v => `${f.modeloBase}|${claveHueco(v)}`)));

const hechos = [], fallos = [], avisos = [];
/* mlId → lo que se apuntó para publicar, por si la página lo rechaza y hay que deshacerlo. */
const altas = new Map();
const paraPagina = [];
/* Variantes cuya familia TODAVÍA no está en la página (Android). Cada una lleva su `modeloBase`,
   su `marca`, la `variante` y la `semilla` con la que se arma la ficha de familia (especs, atributos
   crudos, imagen, color). Después del bucle se deduplican igual que `paraPagina` y se agrupan por
   `modeloBase` en una familia nueva cada una, que `agregarFamilias` coloca junto a las de su marca. */
const nuevosFamilia = [];

for (const item of cambios.publicar ?? []) {
  const nota = m => { fallos.push({ id: item.id, motivo: m }); };
  /* Un rechazo que demuestra que el producto NO SIRVE saca la ficha de la bandeja ahí mismo.
     Es la comprobación de disponibilidad que la API no deja hacer: aquí sí se sabe, porque el
     enlace se abrió de verdad. Así, pegar enlaces y mandar a publicar limpia la bandeja sola y
     no hay que revisar nada a mano antes. Lo que NO da de baja: un error de red o un enlace
     ilegible, que no prueban nada. */
  const baja = (m, motivoCorto) => {
    fallos.push({ id: item.id, motivo: m, baja: true });
    const reg = porId.get(item.id);
    if (reg) adelgazarLapida(reg, motivoCorto);
  };
  const enB = porId.get(item.id);
  if (!enB) { nota('no está en la bandeja de esta categoría'); continue; }
  if (prods.some(p => (ES_UP ? p.itemId === enB.itemId || p.upId === item.id : p.mlId === item.id))) { nota(`${ES_UP ? 'esa publicación' : 'ese ID de catálogo'} ya está en la base`); continue; }

  const linkML = (item.linkML ?? enB.linkML ?? '').trim();
  if (!linkML) { nota('sin enlace de afiliado de Mercado Libre'); continue; }
  const linkAmz = (item.linkAmz ?? enB.linkAmz ?? '').trim() || null;
  if (ES_UP && prods.some(p => p.linkML === linkML)) { nota('ese enlace ya es de otro producto'); continue; }
  if (linkAmz && !linkAmz.includes(TAG_AMZ)) { nota(`el enlace de Amazon no lleva ${TAG_AMZ}`); continue; }

  const especs = { ...(enB.especs ?? {}), ...(item.especs ?? {}) };
  const faltan = obligatorias.filter(k => especs[k] == null || especs[k] === '');
  /* `forzar` viene del botón «Dar de alta de todos modos» del Centro: la API no da ese dato en
     muchas fichas (en omega 3, magnesio o vitamina D falla en la mitad), y frenar ahí dejaba
     fuera productos buenos sin que se notara — el 30-nov-2026 se copiaron 13 de 19 omega 3 por
     esto. Con `forzar` la característica entra vacía, que es lo que esas páginas ya hacen con
     las fichas incompletas, y queda el aviso en el resumen. Lo demás (enlace, ID, familia,
     precio) nunca se salta. */
  if (faltan.length && !item.forzar) { nota(`faltan características obligatorias: ${faltan.join(', ')}`); continue; }
  if (faltan.length) avisos.push({ id: item.id, aviso: `publicado sin ${faltan.join(', ')} (forzado desde el Centro)` });

  const r = await resolverAfiliado(linkML).catch(e => ({ ok: false, motivo: 'red: ' + e.message }));
  if (!r.ok) { nota(`el enlace no se pudo leer (${r.motivo})`); continue; }
  if (ES_UP) {
    if (mismaPublicacion({ itemId: enB.itemId, upId: item.id }, r) !== true) { nota(`el enlace abre otra publicación (${r.itemId ?? r.mlId ?? '¿?'})`); continue; }
  } else {
    if (r.mlId && r.mlId !== item.id) { nota(`el enlace abre ${r.mlId}, no ${item.id}`); continue; }
    if (!r.mlId) { nota('el enlace no deja ver a qué producto de catálogo lleva'); continue; }
  }
  if (r.pausada) { baja('la publicación está pausada en ML · fuera de la bandeja', 'pausada'); continue; }
  if (!(r.precio > 0)) { baja('sin precio: hoy no lo vende nadie · fuera de la bandeja', 'sin_precio'); continue; }

  const ahora = new Date().toISOString();
  const estadoPrevio = enB.estado;
  let nuevo, nombre, id;
  // Mismo modelo con otro vendedor: las dos tarjetas se quedan y el nombre dice de quién es cada una.
  const nombreAlta = (item.nombre ?? enB.nombre) + (ES_UP && enB.repetido && enB.vendedor ? ` · ${enB.vendedor}` : '');

  if (ES_TARJETA) {
    /* Tablets: una tarjeta ES un catálogo. No se busca familia —no hay a cuál equivocarse— y no
       hace falta `almacenamiento`: la familia, su única variante y el producto salen del mismo
       catálogo. Lo único que se busca es un `modeloBase` libre. */
    const alta = altaFamiliaProducto({
      nombre: nombreAlta,
      marca: item.marca ?? enB.marca ?? null,
      especs,
      precio: r.precio,
      linkML,
      linkAmz,
      mlId: item.id,
      imagen: item.imagen ?? enB.imagen ?? null,
      tomados: modelosBaseUsados,
      idsUsados,
      extraProducto: {
        mlIdFuente: 'descubrimiento-catalogo',
        estadoML: 'ok',
        gtin: enB.gtin ?? [],
        _mlAtributos: enB._mlAtributos ?? {},
        _precioFicha: r.precio,
        _precioLinkFecha: ahora,
        _altaDesde: 'catalogo-ml',
        _altaFecha: ahora,
        _updatedAt: ahora,
        ...camposUp(enB),
      },
    });
    if (!alta.ok) { nota(alta.motivo); continue; }
    id = alta.variante.id;
    nombre = alta.producto.nombre;
    idsUsados.add(id);
    modelosBaseUsados.add(alta.familia.modeloBase);
    nuevo = alta.producto;
    prods.push(nuevo);
    nuevosFamilia.push({ modeloBase: alta.familia.modeloBase, semilla: alta.familia, variante: alta.variante, color: null });
    altas.set(item.id, { enB, estadoPrevio, nuevo });
  } else if (ES_FAMILIAS) {
    /* Página de familias: el catálogo es una variante de un modelo que ya está en la página.
       `item.modeloBase` es la salida de emergencia —Alan dice la familia a mano— y manda sobre
       lo que diga la API. Sin familia clara no se publica: se explica y se sigue con los demás. */
    /* El modelo tiene que venir del atributo MODEL de la API (`especs.modeloML`), nunca del
       campo `modelo` de la bandeja: ese cae en `TRADE_NAME` o en `LINE` cuando falta MODEL, y
       `LINE` de un iPhone 17 Pro es «iPhone 17» — justo el dato que metería la variante en la
       familia de al lado. Si no hay MODEL, se reporta y no se publica. */
    const marcaFam = item.marca ?? enB.marca ?? null;
    const modeloFam = especs.modeloML ?? item.modeloML ?? item.modelo ?? enB.modelo ?? null;
    const fam = resolverFamilia(familiasPagina, {
      modelo: modeloFam,
      // En Android el nombre de la familia lleva la marca («Samsung A16 5G»), así que se pasa para
      // formar el candidato `marca + modelo`. En iPhone no cambia nada: «Apple iPhone 17 Pro»
      // normaliza igual que «iPhone 17 Pro». Como siempre, solo cuenta una coincidencia EXACTA.
      marca: marcaFam,
      linea: especs.lineaML ?? null,
      modeloBase: item.modeloBase ?? enB.modeloBase ?? null,
    });

    /* La familia no está en la página. En iPhone eso bloquea (la ficha es editorial y la API no da
       USB ni zoom). En Android (dic-2026, a pedido del usuario) se CREA sola con lo que da la API:
       solo cuando de verdad no existe —no si el modelo es ambiguo (ahí la familia existe y hay que
       elegir cuál) ni si falta el MODEL—. Se arma una semilla por `modeloBase` y la variante cuelga
       de ella; el ensamblado final va después del bucle. */
    let destino = fam.ok ? fam.familia : null;
    let esNueva = false;
    if (!fam.ok) {
      if (!(ES_ANDROID && fam.codigo === 'no_existe')) { nota(fam.motivo); continue; }
      const idf = identidadFamiliaAndroid(marcaFam, modeloFam);
      if (!idf) { nota('no se pudo nombrar la familia nueva: falta marca o modelo'); continue; }
      const cf = crearFamiliaAndroid({
        marca: marcaFam, modelo: modeloFam, especs,
        mlAtributos: enB._mlAtributos ?? {}, imagen: item.imagen ?? enB.imagen ?? null,
      });
      if (!cf.ok) { nota(cf.motivo); continue; }
      destino = cf.familia;
      esNueva = true;
    }

    if (ES_UP) {
      const gb = gbDeTexto(especs.almacenamiento);
      const cap = ES_ANDROID ? `${gb}|${gbDeTexto(especs.ram)}` : gb;
      if (huecos.has(`${destino.modeloBase}|${cap}`)) {
        // Una tarjeta por vendedor: sus otras capacidades entran en la misma.
        const vend = enB.vendedor || enB.itemId;
        const raiz = `${destino.modeloBase}-${slugFamilia(vend)}`;
        let mb = raiz;
        for (let n = 2; huecos.has(`${mb}|${cap}`); n++) mb = `${raiz}-${n}`;
        const yaEsta = familiasPagina.find(f => f.modeloBase === mb);
        destino = yaEsta ?? { ...destino, modeloBase: mb, nombre: `${destino.nombre} · ${vend}`, img: item.imagen ?? enB.imagen ?? destino.img, ...(destino.colores ? { colores: [] } : {}), saltos: [], variantes: [] };
        esNueva = !yaEsta;
      }
      huecos.add(`${destino.modeloBase}|${cap}`);
    }

    const alta = altaFamilia({
      familia: destino,
      mlId: item.id,
      especs,
      precio: r.precio,
      linkML,
      linkAmz,
      imagen: item.imagen ?? enB.imagen ?? null,
      idsUsados,
    });
    if (!alta.ok) { nota(alta.motivo); continue; }

    id = alta.variante.id;
    nombre = alta.producto.nombre;
    idsUsados.add(id);
    nuevo = {
      ...alta.producto,
      gtin: enB.gtin ?? [],
      _mlAtributos: enB._mlAtributos ?? {},
      _precioFicha: r.precio,
      _precioLinkFecha: ahora,
      _altaDesde: 'catalogo-ml',
      _altaFecha: ahora,
      _updatedAt: ahora,
      ...camposUp(enB),
    };
    prods.push(nuevo);
    if (esNueva) {
      nuevosFamilia.push({
        modeloBase: destino.modeloBase, marca: destino.marca, variante: alta.variante,
        semilla: destino, color: especs.color ?? (enB._mlAtributos ?? {})['Color'] ?? null,
      });
    } else {
      paraPagina.push({ modeloBase: destino.modeloBase, variante: alta.variante });
    }
    altas.set(item.id, { enB, estadoPrevio, nuevo });
    for (const a of alta.avisos) avisos.push({ id: item.id, aviso: a });
  } else {
    id = siguienteId();
    nombre = nombreAlta;
    nuevo = {
      id,
      nombre,
      marca: item.marca ?? enB.marca ?? null,
      mlId: item.id,
      mlIdFuente: 'descubrimiento-catalogo',
      linkML,
      linkAmz,
      precioML: r.precio,
      precioAmz: null,
      precio: r.precio,
      imagen: item.imagen ?? enB.imagen ?? null,
      // Calificación, opiniones y ventas: la API no las da (reviews responde 403), pero la tarjeta
      // del enlace de afiliado SÍ —es la misma fuente que usa la corrida diaria de precios—.
      estrellas: r.estrellas ?? null,
      resenas: r.resenas ?? null,
      vendidos: r.vendidos ?? null,
      activo: true,
      estadoML: 'ok',
      /* Dónde van las características en la BASE. Casi todas las categorías las guardan en un
         objeto `especs`, pero cinco no: microondas, refrigeradores, lavadoras, ollas y
         televisiones las tienen como CAMPOS del producto (`capacidadKg`, `pulgadas`, `puertas`),
         y así las leen sus páginas y `generar-catalog-mini.js`. Un producto nuevo tiene que
         entrar con la forma que ya tiene su categoría: si no, la base guardaría dos esquemas
         distintos en la misma lista y el producto nuevo saldría sin características en todo lo
         que lee la base. Lo dice la categoría con `descubrir.especsPlanas`. */
      ...(cat.descubrir?.especsPlanas ? especs : { especs }),
      gtin: enB.gtin ?? [],
      _mlAtributos: enB._mlAtributos ?? {},
      _precioFicha: r.precio,
      _precioLinkFecha: ahora,
      _altaDesde: 'catalogo-ml',
      _altaFecha: ahora,
      _updatedAt: ahora,
      ...camposUp(enB),
    };
    prods.push(nuevo);

    const pagina = {
      id, nombre, marca: nuevo.marca,
      precio: r.precio, precioML: r.precio, precioAmz: null,
      linkML, linkAmz,
      img: nuevo.imagen, imagen: nuevo.imagen,
      sabor: especs.sabor ?? null,
      saboresDisponibles: especs.sabor ? [especs.sabor] : [],
      estrellas: r.estrellas ?? null, resenas: r.resenas ?? null, vendidos: r.vendidos ?? null,
      ...especs,
      /* Las páginas cuya tarjeta guarda un objeto `especs` (cafeteras, audífonos, consolas…) lo
         reciben entero; antes entraban con `especs: null` hasta que corría sync-especs.mjs. En una
         tarjeta plana la clave no está en el esquema y se ignora. */
      especs,
    };
    /* Claves que se llaman distinto en la tarjeta y en la base (laptops: `os` ← `so`,
       `duracionBateria` ← `bateria`), declaradas por la categoría en `descubrir.enPagina`. */
    for (const [enTarjeta, enBase] of Object.entries(cat.descubrir?.enPagina ?? {})) {
      if (pagina[enTarjeta] == null && especs[enBase] != null) pagina[enTarjeta] = especs[enBase];
    }
    Object.assign(pagina, derivar({ ...especs, precioML: r.precio }));
    paraPagina.push(pagina);
  }

  enB.estado = 'publicado';
  enB.idBase = id;
  enB.publicadoEn = ahora;
  enB.linkML = linkML;
  enB.linkAmz = linkAmz;
  enB.precioML = r.precio;
  hechos.push({ id: item.id, idBase: id, nombre, precio: r.precio });
}

/* Una ficha eliminada se reduce a LÁPIDA: deja solo lo que la identifica y por qué se fue, y
   suelta la descripción, los atributos crudos, las imágenes y las variantes, que ya no sirven de
   nada. El id basta para que `descubrir-catalogo.mjs` NO vuelva a pedir ese catálogo (lo salta por
   estar ya en la bandeja) y para que `fundir()` conserve el estado al re-descubrir. Sin esto cada
   baja dejaba una ficha de ~3 KB y el archivo crecía hacia el límite de GitHub. Muta EN EL SITIO
   porque `porId` y el array comparten el mismo objeto y la bandeja se escribe desde el array. */
function adelgazarLapida(enB, motivoCorto) {
  const motivo = motivoCorto ?? enB._motivoBaja ?? null;
  const slim = { id: enB.id, catalogId: enB.catalogId, categoria: enB.categoria,
    estado: 'eliminado', eliminadoEn: new Date().toISOString() };
  if (motivo) slim._motivoBaja = motivo;
  for (const k of Object.keys(enB)) delete enB[k];
  Object.assign(enB, slim);
}

for (const id of cambios.eliminar ?? []) {
  const enB = porId.get(id);
  if (!enB) { fallos.push({ id, motivo: 'no está en la bandeja' }); continue; }
  adelgazarLapida(enB, 'descartado');
  hechos.push({ id, accion: 'eliminado de la bandeja (papelera lógica)' });
}

/** Deshace un alta ya apuntada: sale de la base, de la página y de la cola, y la ficha vuelve
    a la bandeja como estaba. Se usa cuando algo se descubre DESPUÉS de resolver el enlace. */
function deshacerAlta(mlId, motivo) {
  fallos.push({ id: mlId, motivo });
  const i = paraPagina.findIndex(x => x.variante && x.variante.mlId === mlId);
  if (i >= 0) paraPagina.splice(i, 1);
  const n = nuevosFamilia.findIndex(x => x.variante && x.variante.mlId === mlId);
  if (n >= 0) nuevosFamilia.splice(n, 1);
  const reg = altas.get(mlId);
  if (!reg) return;
  const j = prods.indexOf(reg.nuevo);
  if (j >= 0) prods.splice(j, 1);
  reg.enB.estado = reg.estadoPrevio;
  delete reg.enB.idBase;
  delete reg.enB.publicadoEn;
  const k = hechos.findIndex(h => h.id === mlId);
  if (k >= 0) hechos.splice(k, 1);
}

/* Agrupa las variantes de familias nuevas por `modeloBase` y arma una familia por modelo: la ficha
   editorial sale de la semilla (lo que dio la API), los colores se juntan de todas sus fichas y las
   variantes son las que sobrevivieron al desempate. */
function armarFamiliasNuevas() {
  const porMB = new Map();
  for (const x of nuevosFamilia) {
    if (!porMB.has(x.modeloBase)) porMB.set(x.modeloBase, { semilla: x.semilla, colores: new Set(), variantes: [] });
    const g = porMB.get(x.modeloBase);
    if (x.color) g.colores.add(x.color);
    g.variantes.push(x.variante);
  }
  return [...porMB.values()].map(g => ({
    ...g.semilla,
    /* `colores` solo donde la familia lo tiene (Android): en tablets esa clave no existe en la
       página y una familia nueva con un campo de más se lee como si fuera de otra categoría. */
    ...(g.semilla.colores || g.colores.size ? { colores: [...new Set([...(g.semilla.colores || []), ...g.colores])] } : {}),
    variantes: g.variantes,
  }));
}

/* ── Varias fichas para un mismo hueco: gana la más barata ───────────────────────────────────
   Mercado Libre tiene una ficha de catálogo por COLOR, pero la página guarda una variante por
   CAPACIDAD: de una tanda salen seis «iPhone 16 Plus 128 GB» —negro, blanco, rosa…— que son el
   mismo teléfono y el mismo sitio. Solo cabe una, y la que tiene que quedarse es la BARATA: el
   sitio existe para decir dónde conviene comprar, y publicar el mismo teléfono $900 más caro
   porque su ficha venía antes en la lista sería mentirle al visitante. El precio ya está
   resuelto a estas alturas —se acaba de abrir el enlace—, así que la comparación es real y no
   una estimación. Las que pierden se reportan con el precio que las dejó fuera, para poder
   revisarlo. Empate: gana la primera, que da igual cuál sea. */
if (ES_FAMILIAS && paraPagina.length) {
  const porHueco = new Map();
  for (const x of paraPagina) {
    const k = x.modeloBase + '|' + claveHueco(x.variante);
    if (!porHueco.has(k)) porHueco.set(k, []);
    porHueco.get(k).push(x);
  }
  for (const [, grupo] of porHueco) {
    if (grupo.length < 2) continue;
    const gana = grupo.reduce((a, b) => (b.variante.precio < a.variante.precio ? b : a));
    for (const x of grupo) {
      if (x === gana) continue;
      const v = x.variante;
      const donde = `${x.modeloBase} de ${capGB(v)} GB${ES_ANDROID ? `/${v.ram} GB RAM` : ''}`;
      deshacerAlta(x.variante.mlId, gana.variante.precio < x.variante.precio
        ? `otra ficha del mismo ${donde} entró más barata ($${gana.variante.precio} contra $${x.variante.precio}): en la página solo cabe una por capacidad`
        : `otra ficha del mismo ${donde} entró al mismo precio ($${x.variante.precio}): en la página solo cabe una por capacidad`);
    }
  }
}

/* Mismo desempate para las variantes de familias NUEVAS: de una tanda del mismo modelo salen varios
   colores con la misma capacidad y solo cabe uno, el más barato. Igual que arriba pero sobre
   `nuevosFamilia`, porque esas no pasan por `paraPagina`. */
if (ES_ANDROID && nuevosFamilia.length) {
  const porHueco = new Map();
  for (const x of nuevosFamilia) {
    const k = x.modeloBase + '|' + claveHueco(x.variante);
    if (!porHueco.has(k)) porHueco.set(k, []);
    porHueco.get(k).push(x);
  }
  for (const [, grupo] of porHueco) {
    if (grupo.length < 2) continue;
    const gana = grupo.reduce((a, b) => (b.variante.precio < a.variante.precio ? b : a));
    for (const x of grupo) {
      if (x === gana) continue;
      const v = x.variante;
      const donde = `${x.modeloBase} de ${capGB(v)} GB/${v.ram} GB RAM`;
      deshacerAlta(v.mlId, gana.variante.precio < v.precio
        ? `otra ficha del mismo ${donde} entró más barata ($${gana.variante.precio} contra $${v.precio}): en la página solo cabe una por capacidad`
        : `otra ficha del mismo ${donde} entró al mismo precio ($${v.precio}): en la página solo cabe una por capacidad`);
    }
  }
}

/* ── La página tiene la última palabra (solo en familias) ─────────────────────────────────────
   `agregarVariantes` es quien de verdad sabe si la variante cabe: puede rechazarla porque esa
   capacidad ya existe en la familia o porque el enlace ya está en otra variante. Se le pregunta
   EN SECO antes de escribir nada, y lo que rechace se deshace también en la base. Si no, la base
   diría que el producto está publicado y la página no lo tendría: justo la clase de desparejo
   que obliga después a averiguar a mano por qué falta una tarjeta. */
if (ES_FAMILIAS && paraPagina.length) {
  const prueba = agregarVariantes(PAGINA, cat.varName, paraPagina, { dryRun: true, ...opcionesVar });
  if (!prueba.ok) {
    console.error(`\n⛔ ${cat.file} no se puede tocar: ${prueba.motivo}`);
    console.error('   No se escribe nada, ni en la base ni en la bandeja.');
    process.exit(1);
  }
  for (const f of prueba.fallos) deshacerAlta(f.mlId, f.motivo);

  /* Aviso, no candado: si en una familia una capacidad MAYOR acaba más barata que una menor, la
     tarjeta se lee como un error aunque los dos precios sean ciertos. Pasa de verdad con los
     modelos descatalogados —el 27-nov-2026 el iPhone 15 Pro quedó con 512 GB a $16,164 y 256 GB
     a $25,999, y las dos publicaciones son nuevas y están vivas: es el mercado, no el dato—. No
     se bloquea porque el precio es el que verá quien dé clic, que es justo lo que este sitio
     promete enseñar; se avisa para poder mirarlo. */
  const porFam = new Map();
  for (const x of paraPagina) {
    if (!porFam.has(x.modeloBase)) {
      const f = familiasPagina.find(y => y.modeloBase === x.modeloBase);
      porFam.set(x.modeloBase, (f?.variantes ?? []).map(v => ({ gb: capGB(v), precio: v.precioML ?? v.precio, nuevo: null })));
    }
    porFam.get(x.modeloBase).push({ gb: capGB(x.variante), precio: x.variante.precio, nuevo: x.variante.mlId });
  }
  for (const [modeloBase, vs] of porFam) {
    const orden = vs.filter(v => v.gb > 0 && v.precio > 0).sort((a, b) => a.gb - b.gb);
    for (let i = 1; i < orden.length; i++) {
      if (orden[i].precio >= orden[i - 1].precio) continue;
      const culpable = orden[i].nuevo ?? orden[i - 1].nuevo;
      if (!culpable) continue;
      avisos.push({ id: culpable, aviso: `en ${modeloBase}, ${orden[i].gb} GB queda a $${orden[i].precio} y ${orden[i - 1].gb} GB a $${orden[i - 1].precio}: los dos enlaces están vivos, pero la tarjeta se va a leer rara` });
    }
  }
}

/* Familias nuevas: se le pregunta EN SECO a `agregarFamilias` si caben (que el modeloBase no choque
   con uno de la página, que el array no se rompa). Lo que rechace se deshace también en la base. */
if ((ES_ANDROID || ES_TARJETA || ES_UP) && nuevosFamilia.length) {
  const prueba = agregarFamilias(PAGINA, cat.varName, armarFamiliasNuevas(), { dryRun: true });
  if (!prueba.ok) {
    console.error(`\n⛔ ${cat.file} no se puede tocar (familias nuevas): ${prueba.motivo}`);
    console.error('   No se escribe nada, ni en la base ni en la bandeja.');
    process.exit(1);
  }
  for (const f of prueba.fallos)
    for (const x of [...nuevosFamilia].filter(y => y.modeloBase === f.modeloBase))
      deshacerAlta(x.variante.mlId, `no se pudo crear su familia "${f.modeloBase}": ${f.motivo}`);
}

// ── informe ──
console.log(`\nCategoría: ${cat.titulo} (${cat.datos})`);
for (const h of hechos) {
  console.log(h.accion ? `  · ${h.id} — ${h.accion}`
    : `  ✓ ${h.id} → id ${h.idBase} · $${h.precio} · ${String(h.nombre).slice(0, 60)}`);
}
for (const f of fallos) console.log(`  ${f.baja ? 'x' : '⛔'} ${f.id} — ${f.motivo}`);
/* Solo los avisos de lo que de verdad entró: los demás se apuntaron antes de saber que esa ficha
   se iba a caer, y leer «revisa los saltos» de un producto que no se publicó solo despista. */
const publicados = new Set(hechos.filter(h => !h.accion).map(h => h.id));
for (const a of avisos) if (publicados.has(a.id)) console.log(`  ⚠ ${a.id} — ${a.aviso}`);
const dadosDeBaja = fallos.filter(f => f.baja).length;
console.log(`\n  publicados ${hechos.filter(h => !h.accion).length} · eliminados ${hechos.filter(h => h.accion).length} · rechazados ${fallos.length}` +
  (dadosDeBaja ? ` · ${dadosDeBaja} salieron de la bandeja por no estar disponibles` : ''));

if (!APLICAR) { console.log('\n(simulación — nada escrito; agrega --aplicar)'); process.exit(0); }

// Las bajas se guardan aunque no se publique ni un producto: son el resultado de la
// comprobación, y perderlas obligaría a volver a abrir los mismos enlaces muertos.
const guardarBandeja = () => {
  if (bandeja.categorias?.[cat.datos]) bandeja.categorias[cat.datos].actualizado = new Date().toISOString();
  writeFileSync(BANDEJA_PATH, JSON.stringify(bandeja, null, 1));
};

/* Hasta aquí el MLMU hizo de llave de la variante; en la página `mlId` es solo de catálogo. */
if (ES_UP) for (const x of [...paraPagina, ...nuevosFamilia]) if (x.variante) x.variante.mlId = null;

if (paraPagina.length) {
  const res = ES_FAMILIAS
    ? agregarVariantes(PAGINA, cat.varName, paraPagina, opcionesVar)
    : agregarProductos(PAGINA, cat.varName, cat.tipo ?? 'plano', paraPagina, { esquemaVacio: ESQUEMA_PLANO });
  if (!res.ok) {
    console.error(`\n⛔ la página NO se tocó: ${res.motivo}`);
    console.error('   Tampoco se escribe la base, para que no queden desparejas.');
    guardarBandeja();
    process.exit(1);
  }
  const n = ES_FAMILIAS ? res.agregadas : res.agregados;
  console.log(`\n✓ ${cat.file}: ${n} ${ES_FAMILIAS ? 'variante(s) metida(s) en su familia' : 'producto(s) agregados'} en el array ${cat.varName}`);

  /* Páginas ESPEJO (`principal:false`, mismos datos en otra URL: /bicicletas/bici-montana/ repite
     la lista MONTANA de /bicis/). Antes el alta solo escribía la principal y el espejo se quedaba
     sin el producto. Si todas las tarjetas del espejo comparten un `tipo` (bici-gravel solo trae
     gravel, mientras la principal mezcla gravel y ruta), solo entra lo de ese tipo. Un espejo que
     falle no deshace nada: la base ya está pareja con la principal, y se avisa. */
  if (!ES_FAMILIAS) {
    const clave = cat.datos ?? cambios.categoria;
    /* Una bici sin `tipo` se quedaba fuera de su página aunque la principal fuera TODA de montaña:
       el 24-dic-2026 había 4 así, que el buscador ofrecía y el listado no enseñaba. */
    const prin = leerArray(PAGINA, cat.varName);
    const unSoloTipo = prin.ok && new Set(prin.datos.map(p => p.tipo).filter(Boolean)).size === 1;
    for (const [k, esp] of entradas()) {
      if (esp.principal !== false || (esp.datos ?? k) !== clave) continue;
      const absEsp = resolve(ROOT, esp.file);
      const actual = leerArray(absEsp, esp.varName);
      if (!actual.ok) { console.warn(`  ⚠ espejo ${esp.file}: ${actual.motivo}`); continue; }
      const tipos = new Set(actual.datos.map(p => p.tipo).filter(Boolean));
      const paraEspejo = tipos.size === 1 ? paraPagina.filter(p => tipos.has(p.tipo) || (!p.tipo && unSoloTipo)) : paraPagina;
      if (!paraEspejo.length) continue;
      const r2 = agregarProductos(absEsp, esp.varName, esp.tipo ?? 'plano', paraEspejo);
      console.log(r2.ok ? `✓ espejo ${esp.file}: ${r2.agregados} producto(s)` : `  ⚠ espejo ${esp.file}: ${r2.motivo}`);
    }
  }
}

if ((ES_ANDROID || ES_TARJETA || ES_UP) && nuevosFamilia.length) {
  /* Lee la página tal como la dejó `agregarVariantes` (si corrió) y mete las familias nuevas, cada
     una junto a las de su marca, ya con su(s) variante(s) dentro. */
  const res = agregarFamilias(PAGINA, cat.varName, armarFamiliasNuevas());
  if (!res.ok) {
    console.error(`\n⛔ la página NO se tocó (familias nuevas): ${res.motivo}`);
    console.error('   Tampoco se escribe la base, para que no queden desparejas.');
    guardarBandeja();
    process.exit(1);
  }
  console.log(`✓ ${cat.file}: ${res.agregadas} familia(s) nueva(s) creada(s) en ${cat.varName}`);
}

writeFileSync(ADMIN_PATH, JSON.stringify(base, null, 2), 'utf8');
guardarBandeja();
console.log(`✓ scripts/merged-admin.json y ${ES_UP ? 'scripts/productos-up.json' : 'scripts/bandeja-nuevos.json'} actualizados`);
console.log('  Siguiente: node scripts/sync-pausas.js · node scripts/sync-hub-counts.js · node scripts/generar-centro.js · node scripts/check-site.js');
