#!/usr/bin/env node
/**
 * generar-centro.js — arma scripts/centro-datos.json, el archivo que lee el
 * Centro de Control (artifact).
 *
 * NO toca nada: solo lee merged-admin.json, disponibilidad-report.json,
 * ml-report.json y ml-sugerencias.json y los resume.
 *
 *   node scripts/generar-centro.js
 *
 * El artifact se publica con este JSON al lado, así que después de correrlo hay
 * que volver a publicar el Centro de Control para que vea los datos nuevos.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIAS } from './categorias.js';
import { leerArray } from './_html-precios.js';
import { resolverFamilia, identidadFamiliaAndroid, slugFamilia } from './_familias-alta.js';
import { imagenInfo } from './_imagen-info.js';
import { leerGuiasAmz } from './_guias-amz-datos.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(DIR, '..');
const leer = (p, def = null) => {
  try { return JSON.parse(fs.readFileSync(path.join(RAIZ, p), 'utf8')); }
  catch { return def; }
};

const base = leer('scripts/merged-admin.json', {});
const disp = leer('scripts/disponibilidad-report.json', {});
const sug = leer('scripts/ml-sugerencias.json', {});
const alertasRep = leer('scripts/alertas-report.json', null);
const linkRep = leer('scripts/precios-link-report.json', {});
const especsRep = leer('scripts/especs-report.json', {});
const redesRep = leer('scripts/redes-report.json', null);
const redesColaRaw = leer('scripts/redes-cola.json', null);
const bandejaRaw = leer('scripts/bandeja-nuevos.json', { categorias: {} });
const historialRaw = leer('scripts/busquedas-catalogo.json', { busquedas: [] });
const bandejaHonor = leer('scripts/bandeja-honor.json', null);

const DIAS_OFERTA_AMZ = 7;
const hoy = new Date();
const dias = (f) => (f ? Math.round((hoy - new Date(f)) / 86400000) : null);

const urlDe = (file) => '/' + String(file || '').replace(/index\.html$/, '');

// título/página por clave de DATOS (varias páginas pueden compartir la misma clave)
const porDatos = {};
for (const [clave, c] of Object.entries(CATEGORIAS)) {
  const k = c.datos || clave;
  if (!porDatos[k] || c.principal !== false) {
    porDatos[k] = { titulo: c.titulo, file: c.file, varName: c.varName, clavePagina: clave, nutrimental: !!c.nutrimental };
  }
}

/* ── El id con el que la PÁGINA conoce a cada producto ───────────────────────────────────
   Una publicación de redes enlaza a `<categoria>/?utm…#post=<id>` para dejar el listado con
   ESE producto (lo aplica `aplicarVer()` de cmx-list.js). El id que hace falta ahí es el del
   array del HTML, que NO siempre es el de la base —en streaming la base usa `streaming-2` y la
   página `2`—, así que se resuelve aquí leyendo el array, igual que `sync-pausas.js`: por id y,
   si no coincide, por `linkML`. En las páginas de familias el id que entiende el listado es el
   `modeloBase` de la familia, no el de la variante.
   Si no se encuentra, `idPagina` queda en null y el Centro enlaza a la categoría a secas, que
   es lo que hacía hasta hoy: mejor la lista entera que un enlace que no filtra nada. */
const paginaDe = {};
for (const [clave, meta] of Object.entries(porDatos)) {
  if (!meta.file || !meta.varName) continue;
  const abs = path.join(RAIZ, meta.file);
  let html = '';
  try { html = fs.readFileSync(abs, 'utf8'); } catch { continue; }
  /* El filtro de un solo producto lo pinta la plantilla de listado; sin ella el hash no hace
     nada y no tiene sentido ponerlo. */
  const lista = /assets\/js\/cmx-list\.js/.test(html);
  const r = leerArray(abs, meta.varName);
  if (!r.ok) { paginaDe[clave] = { lista, porId: new Set(), porLink: new Map() }; continue; }
  const porId = new Set();
  const porLink = new Map();
  const anotar = (id, link) => {
    if (id === undefined || id === null || id === '') return;
    porId.add(String(id));
    if (link) porLink.set(String(link), String(id));
  };
  for (const it of r.datos) {
    if (it && Array.isArray(it.variantes)) {
      const fam = it.modeloBase || it.id;
      for (const v of it.variantes) anotar(fam, v && (v.linkML || v.link));
      anotar(fam, null);
    } else if (it) anotar(it.id, it.linkML || it.link);
  }
  paginaDe[clave] = { lista, porId, porLink };
}
const idEnPagina = (clave, p) => {
  const pg = paginaDe[clave];
  if (!pg || !pg.lista) return null;
  const id = String(p.id ?? '');
  if (id && pg.porId.has(id)) return id;
  if (p.linkML && pg.porLink.has(String(p.linkML))) return pg.porLink.get(String(p.linkML));
  return null;
};

const tieneBajada = (p) => {
  if (p._precioMLAntes && p.precioML && p._precioMLAntes > p.precioML) return true;
  if (p._precioAmzAntes && p.precioAmz && p._precioAmzAntes > p.precioAmz) {
    const d = dias(p._precioAmzFecha);
    return d !== null && d <= DIAS_OFERTA_AMZ;
  }
  return false;
};

// ¿Se ve hoy en la página? Mismo criterio con el que sync-pausas.js escribe el HTML:
// un producto sale de la lista cuando se queda sin ninguna tienda con link y sin pausa.
const visibilidad = (p) => {
  if (p._eliminado === true) return [false, 'eliminado'];
  if (p.activo === false) return [false, 'inactivo'];
  if (p._publicar === false) return [false, 'sin_publicar'];
  // Quedarse sin tienda se dice antes que lo de la tarjeta: es la causa, y la tarjeta que
  // falta es la consecuencia (`sync-pausas.js` la quita al no haber link). Al revés, los 18
  // productos a los que la revisión del 24-nov les retiró el enlace muerto salían en el
  // panel como "su tarjeta no está en la página" —que invita a reescribir el HTML— cuando
  // lo único que necesitan es un enlace de afiliado nuevo pegado en el Centro.
  if (!p.linkML && p._necesitaLink) return [false, 'necesita_link'];
  if (!p.linkML && !p.linkAmz) return [false, 'sin_tienda'];
  // Estar sano en la base no basta: la tarjeta tiene que existir en el array de su página.
  // `marcar-publicados.js` lo comprueba leyendo el HTML y lo anota en `_enWeb`. Nov-2026, al
  // revivir 30 productos marcados como eliminados a mano, 22 seguían fuera del array de su
  // página: sin esto el panel los habría dado por publicados y nadie habría sabido que faltaba
  // devolverles la tarjeta. `undefined` no cuenta: hay categorías que ese script no mapea.
  if (p._enWeb === false) return [false, 'falta_en_la_pagina'];
  const ml = !!p.linkML && !p.pausaML;
  const amz = !!p.linkAmz && !p.pausaAmz;
  if (ml || amz) return [true, ml && amz ? 'ambas' : (ml ? 'solo_ml' : 'solo_amazon')];
  return [false, p._motivoPausa || p._dispEstado || 'pausado'];
};

const estadoFila = (p) => {
  if (p.activo === false) return 'inactivo';
  if (p.pausaML && p.pausaAmz) return 'pausado';
  if (p.pausaML) return 'pausado-ml';
  if (p.pausaAmz) return 'pausado-amz';
  if (!p.linkML && !p.linkAmz) return 'sin-tienda';
  if (!p.mlId) return 'sin-id';
  return 'ok';
};

/* Lo que hay hoy en assets/img/redes/, para que el Centro lo ofrezca en un desplegable:
   la imagen tiene que estar YA en el sitio cuando se publique (Instagram se la baja de
   comparalo.mx), así que listar la carpeta es la única forma de que el panel sepa cuáles
   existen de verdad y no se escriba a mano una URL que da 404 media hora después. */
const redesCola = (() => {
  const lista = Array.isArray(redesColaRaw) ? redesColaRaw
    : (redesColaRaw && Array.isArray(redesColaRaw.publicaciones) ? redesColaRaw.publicaciones : []);
  const viva = (p) => p.estado !== 'publicada' && p.estado !== 'cancelada';
  return {
    actualizado: (redesColaRaw && redesColaRaw.actualizado) || null,
    total: lista.length,
    publicadas: lista.filter((p) => p.estado === 'publicada').length,
    pendientes: lista.filter(viva).slice(0, 60).map((p) => ({
      id: p.id,
      estado: p.estado || 'lista',
      auto: !!p.auto,
      cat: p.cat || null,
      programada: p.programada || null,
      hora: p.hora || null,
      pct: p._pct ?? null,
      imagenPropia: !!p.imagenPropia,
        imagenAuto: !!p.imagenAuto,
      // el nombre EXACTO que tiene que tener el archivo para desbloquearla
      archivo: p._imgClave ? p._imgClave + '.jpg' : null,
      titulo: p.titulo || String(p.texto || '').split('\n').filter(Boolean)[1] || String(p.texto || '').slice(0, 80),
      error: p.ultimoError || null,
    })),
  };
})();

const DIR_REDES = 'assets/img/redes';
const redesImagenes = (() => {
  let archivos = [];
  try { archivos = fs.readdirSync(path.join(RAIZ, DIR_REDES)); } catch { return []; }
  return archivos
    .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    .sort()
    .map((f) => {
      const i = imagenInfo(path.join(RAIZ, DIR_REDES, f), f);
      return { ...i, url: 'https://comparalo.mx/' + DIR_REDES + '/' + f };
    });
})();

const productos = [];
const categorias = [];
let sinRegistrar = [];

for (const [clave, lista] of Object.entries(base)) {
  if (!Array.isArray(lista)) continue;
  const meta = porDatos[clave];
  if (!meta) sinRegistrar.push(clave);
  // Las categorías de suplementos llevan ciclo nutrimental (categorias.js: nutrimental:true). Solo
  // en ellas viaja la galería de fotos (`fotos`), que es de donde el Centro deja elegir la etiqueta:
  // meterla en las 29 categorías engordaría datos.json sin que nadie la use.
  const esNutri = !!meta?.nutrimental;

  const filas = lista.map((p) => {
    const [visible, motivo] = visibilidad(p);
    return {
    cat: clave,
    catTitulo: meta?.titulo || clave,
    id: String(p.id ?? ''),
    nombre: p.nombre || '(sin nombre)',
    marca: p.marca || null,
    mlId: p.mlId || null,
    // Sin ficha de catálogo (UP y motos): la publicación concreta, para abrirla desde el Centro.
    upId: (!p.mlId && p.upId) || null,
    pubId: (!p.mlId && p.itemId) || null,
    mlIdFuente: p.mlIdFuente || null,
    linkML: p.linkML || null,
    linkAmz: p.linkAmz || null,
    precioML: p.precioML ?? null,
    precioAmz: p.precioAmz ?? null,
    precioMLAntes: p._precioMLAntes ?? null,
    precioAmzAntes: p._precioAmzAntes ?? null,
    bajada: tieneBajada(p),
    activo: p.activo !== false,
    publicado: p._publicar !== false,
    enWeb: p._enWeb === true,
    pausaML: !!p.pausaML,
    pausaAmz: !!p.pausaAmz,
    pausaAuto: !!p._pausaAuto,
    motivoPausa: p._motivoPausa || null,
    pausaFecha: p._pausaFecha || null,
    estadoML: p.estadoML || null,
    dispEstado: p._dispEstado || null,
    dispFecha: p._dispFecha || null,
    dispFallos: p._dispFallos ?? null,
    revisado: p._mlCheckedAt || p._dispFecha || null,
    imagen: p.imagen || null,
    // El id con el que su página lo conoce, para enlazar al producto desde una publicación.
    idPagina: idEnPagina(clave, p),
    estado: estadoFila(p),
    visible,
    motivo,
    especs: p.especs && typeof p.especs === 'object' && Object.keys(p.especs).length ? p.especs : null,
    // Ciclo nutrimental (14-dic-2026). `nutri` es el bloque revisado (null si nunca se tocó);
    // `fotos` es la galería de ML de donde se elige la etiqueta, solo en suplementos.
    nutri: p.nutri || null,
    ...(esNutri ? { nutrimental: true, fotos: Array.isArray(p._mlFotos) ? p._mlFotos : [] } : {}),
    estrellas: p.estrellas ?? null,
    resenas: p.resenas ?? null,
    mlCatalogo: p._mlCatalogo || null,
    mlItemId: p._mlItemId || null,
    linkRevisar: p._linkRevisar || null,
    dispDesde: p._dispDesde || null,
    necesitaLink: p._necesitaLink === true,
    necesitaEspecs: p._necesitaEspecs === true,
    pausadaDesde: p._pausadaDesde || null,
    linkMuerto: p._linkMuerto || null,
    linkMuertoFecha: p._linkMuertoFecha || null,
    linkMuertoMotivo: p._linkMuertoMotivo || null,
    eliminado: p._eliminado === true,
    pausaAuto: !!p._pausaAuto,
    actualizado: p._updatedAt || null,
  };
  });
  productos.push(...filas);

  const cuenta = (f) => filas.filter(f).length;
  const precios = filas.map((f) => f.precioML).filter((n) => typeof n === 'number' && n > 0);
  categorias.push({
    clave,
    titulo: meta?.titulo || clave,
    file: meta?.file || null,
    url: meta ? urlDe(meta.file) : null,
    varName: meta?.varName || null,
    registrada: !!meta,
    nutrimental: esNutri,
    total: filas.length,
    activos: cuenta((f) => f.activo),
    visibles: cuenta((f) => f.visible),
    pausados: cuenta((f) => f.pausaML || f.pausaAmz),
    pausadosAuto: cuenta((f) => f.pausaAuto),
    sinMlId: cuenta((f) => !f.mlId),
    necesitaLink: cuenta((f) => f.necesitaLink),
    sinLinkML: cuenta((f) => !f.linkML),
    conAmz: cuenta((f) => !!f.linkAmz),
    bajadas: cuenta((f) => f.bajada),
    problemas: cuenta((f) => ['link_roto', 'link_otro', 'no_existe', 'tarjeta_defecto', 'pausado', 'sin_id'].includes(f.dispEstado)),
    nuncaRevisado: cuenta((f) => !f.dispEstado),
    precioMin: precios.length ? Math.min(...precios) : null,
    precioMax: precios.length ? Math.max(...precios) : null,
    ultimaRevision: filas.map((f) => f.dispFecha).filter(Boolean).sort().pop() || null,
    disp: disp?.resumen?.[clave] || null,
  });
}

categorias.sort((a, b) => b.total - a.total);

const cuentaT = (f) => productos.filter(f).length;
const totales = {
  categorias: categorias.length,
  productos: productos.length,
  activos: cuentaT((p) => p.activo),
  pausados: cuentaT((p) => p.pausaML || p.pausaAmz),
  pausadosAuto: cuentaT((p) => p.pausaAuto),
  pausadosManual: cuentaT((p) => (p.pausaML || p.pausaAmz) && !p.pausaAuto),
  sinMlId: cuentaT((p) => !p.mlId),
  sinMlIdConLink: cuentaT((p) => !p.mlId && !!p.linkML),
  sinLinkML: cuentaT((p) => !p.linkML),
  conAmz: cuentaT((p) => !!p.linkAmz),
  bajadas: cuentaT((p) => p.bajada),
  visibles: cuentaT((p) => p.visible),
  ocultos: cuentaT((p) => !p.visible),
  problemas: cuentaT((p) => ['link_roto', 'link_otro', 'no_existe', 'tarjeta_defecto', 'sin_id'].includes(p.dispEstado)),
  nuncaRevisado: cuentaT((p) => !p.dispEstado),
  necesitaLink: cuentaT((p) => p.necesitaLink),
};

const cola = (f, n = 400) => productos.filter(f).slice(0, n).map((p) => ({
  cat: p.cat, catTitulo: p.catTitulo, id: p.id, nombre: p.nombre,
  linkML: p.linkML, mlId: p.mlId, precioML: p.precioML, imagen: p.imagen,
  linkMuerto: p.linkMuerto, linkMuertoFecha: p.linkMuertoFecha, necesitaLink: p.necesitaLink,
  dispEstado: p.dispEstado, dispFecha: p.dispFecha, motivoPausa: p.motivoPausa,
  pausaML: p.pausaML, pausaAuto: p.pausaAuto, activo: p.activo,
}));

const colas = {
  sinId: cola((p) => !p.mlId && p.activo),
  linkRoto: cola((p) => p.dispEstado === 'link_roto' || p.dispEstado === 'link_otro'),
  noExiste: cola((p) => p.dispEstado === 'no_existe' || p.dispEstado === 'tarjeta_defecto' || p.dispEstado === 'pausado'),
  pausadoAuto: cola((p) => p.pausaAuto),
  nuncaRevisado: cola((p) => !p.dispEstado && p.activo),
  enObservacion: cola((p) => (p.dispFallos ?? 0) > 0 && !p.pausaML),
  sinTienda: cola((p) => !p.linkML && !p.linkAmz && p.activo && !p.necesitaLink),
  necesitaLink: cola((p) => p.necesitaLink && p.activo),
};

// duplicados por link de ML y por nombre normalizado
const porLink = {};
for (const p of productos) {
  if (!p.linkML) continue;
  (porLink[p.linkML] ||= []).push(`${p.cat}:${p.id}`);
}
const duplicados = Object.entries(porLink)
  .filter(([, v]) => v.length > 1)
  .map(([link, refs]) => ({ link, refs }))
  .slice(0, 200);

const sugerencias = Object.entries(sug || {})
  .filter(([k]) => k !== 'generado' && k !== 'fecha')
  .map(([cat, v]) => ({ cat, n: Array.isArray(v) ? v.length : 0 }));


/* ── Bandeja de productos nuevos (descubrir-catalogo.mjs) ────────────────────
   Va en su PROPIO archivo, no dentro de datos.json: son 150 fichas con todos sus atributos de
   Mercado Libre y engordarían el arranque del Centro para una vista que casi nunca se abre. El
   Centro lo pide con fetch solo cuando entras al filtro «Nuevos sin publicar», igual que hace
   con las miniaturas. En datos.json queda únicamente el conteo, que es lo que pinta el
   indicador de arriba. */
const PENDIENTES = new Set(['new_unpublished', 'revisar']);
/* En qué familia de la página entra cada ficha de la bandeja. Se calcula AQUÍ, contra la página
   tal como está hoy, y no se copia el `_familia` que dejó el descubrimiento: la página cambia
   por su cuenta —en cuanto se escribe la familia de un modelo, sus fichas dejan de estar
   huérfanas— y un valor guardado seguiría diciendo «sin familia» hasta la siguiente búsqueda.
   Es la misma pregunta que hace `aplicar-nuevos.mjs` al publicar, así que el Centro enseña
   exactamente lo que va a pasar. */
const familiasDe = {};
for (const clave of Object.keys(bandejaRaw.categorias || {})) {
  const cat = CATEGORIAS[clave];
  if (!cat || (cat.tipo ?? 'plano') !== 'familias' || cat.familiaPorProducto) continue;
  const r = leerArray(path.join(RAIZ, cat.file), cat.varName);
  if (r.ok) familiasDe[clave] = r.datos;
  else console.warn(`  ⚠ no se pudo leer ${cat.file} (${r.motivo}): la bandeja de ${clave} irá sin familia`);
}
const familiaDe = (clave, p) => {
  /* Tablets: la familia se crea con el producto al publicar (`altaFamiliaProducto`), así que
     NUNCA falta y no puede bloquear el alta. Se devuelve el `modeloBase` que se va a crear. */
  if (CATEGORIAS[clave]?.familiaPorProducto) {
    const mb = slugFamilia(p.nombre || p.modelo || '', '');
    return mb ? { familia: mb, motivo: null, nueva: true } : { familia: null, motivo: 'sin nombre: no se puede nombrar la tarjeta', nueva: false };
  }
  const fams = familiasDe[clave];
  if (!fams) return { familia: undefined, motivo: null };
  /* Se prueba el candidato `marca + modelo`, no solo el modelo: el `MODEL` de la API suele ser
     «A16» o «Galaxy S26 Ultra» y la familia se llama «Samsung A16 5G», así que sin la marca no
     casa ninguna (iPhone no cambia: «Apple iPhone 17 Pro» normaliza igual que «iPhone 17 Pro»).
     `modeloML` solo existe en lo descubierto después de mapearlo; para lo anterior se cae al
     `modelo` de la ficha. Siempre con coincidencia EXACTA, igual que al publicar. */
  const marca = p.marca || null;
  const modelo = (p.especs || {}).modeloML || p.modelo || null;
  const r = resolverFamilia(fams, { modelo, marca, linea: (p._mlAtributos || {})['Línea'] || null });
  if (r.ok) return { familia: r.familia.modeloBase, motivo: null, nueva: false };
  /* Android crea la familia al publicar, desde los datos de la API (dic-2026), así que «no existe»
     NO bloquea: se avisa de que se creará y el Centro deja publicar. Ambigua (la familia existe y
     hay que elegir cuál) o sin modelo sí quedan pendientes. */
  if (CATEGORIAS[clave]?.prefix === 'android' && r.codigo === 'no_existe') {
    const idf = identidadFamiliaAndroid(marca, modelo);
    if (idf) return { familia: idf.modeloBase, motivo: null, nueva: true };
  }
  return { familia: null, motivo: r.motivo, nueva: false };
};
/* Las faltantes se RECALCULAN aquí, no se copian de la bandeja: la lista de obligatorias de la
   categoría cambia (en nov-2026 proteinaPorPorcion pasó de bloquear a solo avisar) y las fichas
   guardadas antes del cambio seguirían diciendo que les falta algo que ya no se exige. */
const faltanDe = (p, claves) => (claves || []).filter((k) => {
  const v = (p.especs || {})[k];
  return v === undefined || v === null || String(v).trim() === '';
});
const bandejaCats = [];
const bandejaDetalle = {};
for (const [clave, info] of Object.entries(bandejaRaw.categorias || {})) {
  const todos = info.productos || [];
  const pend = todos.filter((p) => PENDIENTES.has(p.estado));
  const obligatorias = CATEGORIAS[clave]?.descubrir?.obligatorias || [];
  const recomendadas = CATEGORIAS[clave]?.descubrir?.recomendadas || [];
  bandejaCats.push({
    clave,
    titulo: info.titulo || porDatos[clave]?.titulo || clave,
    actualizado: info.actualizado || null,
    nuevos: todos.filter((p) => p.estado === 'new_unpublished').length,
    revisar: todos.filter((p) => p.estado === 'revisar').length,
    sinEnlace: pend.filter((p) => !p.linkML).length,
    // Los del ranking de más vendidos: los únicos de los que sabemos que tienen vendedor hoy.
    seVenden: pend.filter((p) => p.seVende === true).length,
    sinValidar: pend.filter((p) => faltanDe(p, obligatorias).length).length,
    // Los que piden trabajo: sin enlace O sin las características obligatorias. Contados una
    // sola vez, no sumando las dos colas: casi siempre son el mismo producto.
    atencion: pend.filter((p) => !p.linkML || faltanDe(p, obligatorias).length).length,
    publicados: todos.filter((p) => p.estado === 'publicado').length,
    eliminados: todos.filter((p) => p.estado === 'eliminado').length,
    ultimaBusqueda: info.ultimaBusqueda
      ? {
          crudos: info.ultimaBusqueda.crudos, relevantes: info.ultimaBusqueda.relevantes,
          duplicados: info.ultimaBusqueda.duplicados, posiblesDuplicados: info.ultimaBusqueda.posiblesDuplicados,
          descartes: info.ultimaBusqueda.descartes, guardados: info.ultimaBusqueda.guardados,
          candidatos: info.ultimaBusqueda.candidatos, errores: info.ultimaBusqueda.errores,
          ejemplosDescarte: (info.ultimaBusqueda.ejemplosDescarte || []).slice(0, 5),
        }
      : null,
  });
  bandejaDetalle[clave] = {
    titulo: info.titulo || clave,
    actualizado: info.actualizado || null,
    obligatorias,
    recomendadas,
    /* true en las categorías de FAMILIAS (celulares): ahí un catálogo no es una tarjeta, es una
       variante de un modelo, así que la ficha lleva también la familia donde entra y sin ella no
       se puede publicar. El Centro lo usa para no dejar mandar al workflow un alta que
       aplicar-nuevos.mjs va a rechazar. */
    familias: (CATEGORIAS[clave]?.tipo ?? 'plano') === 'familias' || undefined,
    /* CUÁNTO PESA ESTO IMPORTA (27-nov-2026). Con el descubrimiento en 26 categorías la bandeja
       pasó de ~800 fichas a ~4,000, y este archivo —que el Centro se baja de un tirón al entrar
       al filtro— llegó a 10 MB. El desglose decía dónde estaba: los atributos crudos de ML
       (664 B por ficha), la descripción (419 B) y las variantes (241 B), que juntos eran dos
       tercios del archivo. Se recortan a lo que de verdad se usa para decidir si un producto
       entra al sitio; el dato completo sigue en `scripts/bandeja-nuevos.json`, que es la fuente.
       Si algún día hace falta la ficha entera en el Centro, el camino no es engordar esto: es
       partirlo en un archivo por categoría y pedir solo el de la que se está viendo. */
    productos: pend.map((p) => ({
      id: p.id, catalogId: p.catalogId, estado: p.estado, nombre: p.nombre, marca: p.marca,
      modelo: p.modelo, gtin: p.gtin || [], imagen: p.imagen, imagenes: (p.imagenes || []).slice(0, 2),
      descripcion: (p.descripcion || '').slice(0, 260) || null,
      caracteristicas: (p.caracteristicas || []).slice(0, 4),
      variantes: (p.variantes || []).slice(0, 6),
      urlML: p.urlML, especs: p.especs || {},
      // Los atributos crudos de ML sirven para llenar a mano lo que el mapa no mapeó; con 16
      // alcanza para eso y son la mitad de lo que pesaban.
      atributos: Object.fromEntries(Object.entries(p._mlAtributos || {}).slice(0, 16)),
      faltantes: faltanDe(p, obligatorias), avisos: faltanDe(p, recomendadas),
      posibleDuplicadoDe: p.posibleDuplicadoDe || null,
      termino: p.termino, detectadoEn: p.detectadoEn, actualizadoML: p.actualizadoML || null,
      fuente: p.fuente || 'busqueda', seVende: p.seVende === true,
      ...(() => { const f = familiaDe(clave, p); return f.familia === undefined ? {} : { familia: f.familia, familiaMotivo: f.motivo, ...(f.nueva ? { familiaNueva: true } : {}) }; })(),
      linkML: p.linkML || null, linkAmz: p.linkAmz || null,
    })),
  };
}
/* UNA CATEGORÍA RECIÉN DECLARADA SE VE AUNQUE NADIE LA HAYA BUSCADO (22-dic-2026).
   El índice de la bandeja salía solo de `bandeja-nuevos.json`, así que una categoría declarada en
   `categorias.js` con su bloque `descubrir` no aparecía en NINGUNA pantalla del Centro hasta que
   alguien corría la búsqueda: ni en el resumen de la bandeja ni en su barra. Al declarar las
   cuatro de mascotas (suplementos, transportadoras, juguetes y ropa) parecía que la actualización
   no había llegado, cuando lo que faltaba era correr `descubrir-catalogo.yml` para ellas — y no
   había forma de saberlo desde aquí. Entran al índice con todo a cero y `sinBuscar:true`, que es
   lo que el Centro usa para enseñarlas como «nunca buscada» con el botón de buscar catálogo.
   NO se les escribe archivo en `scripts/centro-bandeja/`: no tienen ni una ficha, y el Centro ya
   no pide el archivo de una categoría cuyo índice dice 0 pendientes. */
for (const clave of Object.keys(CATEGORIAS)) {
  if (!CATEGORIAS[clave]?.descubrir) continue;
  if (bandejaRaw.categorias?.[clave]) continue;
  bandejaCats.push({
    clave,
    titulo: porDatos[clave]?.titulo || CATEGORIAS[clave].titulo || clave,
    actualizado: null,
    nuevos: 0, revisar: 0, sinEnlace: 0, seVenden: 0, sinValidar: 0, atencion: 0,
    publicados: 0, eliminados: 0,
    ultimaBusqueda: null,
    sinBuscar: true,
  });
}
/* UN ARCHIVO POR CATEGORÍA (9-dic-2026, Alan), no uno con todas dentro.
   Antes esto era `scripts/centro-bandeja.json`, publicado al lado del Centro como
   `bandeja.json`: 3,550 fichas y 6.5 MB que el panel se bajaba ENTERAS la primera vez que
   entrabas a la bandeja, aunque fueras a mirar una sola categoría. Al ampliar la búsqueda de
   catálogo (fuente=ambas + términos de tendencias) ese archivo se iba a ~20 MB, que es una
   espera en cada recarga del Centro y por los 28 a la vez.
   Ahora cada categoría tiene el suyo y el Centro baja solo el de la que estás trabajando
   (~200-700 KB). El ÍNDICE no es un archivo nuevo: son las cuentas por categoría que
   `datos.json` ya lleva en `bandeja.categorias`, y que el Centro tiene desde que arranca; con
   eso pinta el resumen de «Todas las categorías» sin bajar una sola ficha.
   Se publican como `bandeja-<clave>.json` (ver la sección del Centro en CLAUDE.md). */
const BANDEJA_DIR = path.join(RAIZ, 'scripts', 'centro-bandeja');
fs.mkdirSync(BANDEJA_DIR, { recursive: true });
let bandejaKB = 0;
for (const [clave, detalle] of Object.entries(bandejaDetalle)) {
  const dest = path.join(BANDEJA_DIR, `${clave}.json`);
  fs.writeFileSync(dest, JSON.stringify(detalle));
  bandejaKB += fs.statSync(dest).size / 1024;
}
/* Una categoría que se queda sin pendientes —todo publicado o eliminado— deja de tener archivo:
   si no, el Centro se bajaría una lista vieja y enseñaría fichas que ya no existen. */
for (const f of fs.readdirSync(BANDEJA_DIR)) {
  if (f.endsWith('.json') && !bandejaDetalle[f.replace(/\.json$/, '')]) fs.unlinkSync(path.join(BANDEJA_DIR, f));
}
/* El de antes se borra para que nadie lo publique por costumbre: un `bandeja.json` viejo al lado
   del Centro sería una bandeja congelada en el día que se generó. */
const viejo = path.join(RAIZ, 'scripts', 'centro-bandeja.json');
if (fs.existsSync(viejo)) fs.unlinkSync(viejo);

/* EL ÍNDICE DE IDS PENDIENTES, Y POR QUÉ EXISTE (21-dic-2026).
   Lo que capturas en la bandeja —el enlace que pegas, el ✓/✗, la cola de publicar y la de
   eliminar— vive en la colección `bandeja` de la base del Centro, y deja de servir en cuanto el
   repo da esa ficha por `publicado` o `eliminado`: la captura ya viajó al sitio. Para eso estaba
   `banOlvidarPublicados()`, que borra de la base lo que ya salió de la bandeja.
   Dejó de funcionar el 9-dic-2026, al partir `bandeja.json` en un archivo por categoría: desde
   entonces el Centro solo se baja la categoría que estás mirando, y `banVigente()` responde «sí,
   sigue vigente» de todo lo que no tiene cargado. O sea que solo limpiaba la categoría abierta y
   las otras 30 acumulaban lápidas para siempre. El 21-dic la colección iba por 14,365 documentos
   y 7.9 MB, y el Centro se los baja ENTEROS al arrancar (un `onSnapshot` sin filtro, más una
   copia profunda por documento): eso es lo que se sentía lento, antes de pintar nada.
   Así que aquí sale un archivo chico —solo los IDS que siguen pendientes, por categoría— que el
   Centro pide una vez y le basta para saber qué documentos ya sobran en las 31. Son ids, no
   fichas: ~200 KB contra los 27 MB de las fichas completas.
   Se publica al lado del Centro como `bandeja-ids.json`. Si falta, el Centro no borra nada y se
   comporta como antes: nunca se tira captura por no haber podido comprobarlo. */
const bandejaIds = {};
for (const [clave, info] of Object.entries(bandejaRaw.categorias || {})) {
  bandejaIds[clave] = (info.productos || []).filter((p) => PENDIENTES.has(p.estado)).map((p) => p.id);
}
const IDS_DEST = path.join(RAIZ, 'scripts', 'centro-bandeja-ids.json');
fs.writeFileSync(IDS_DEST, JSON.stringify({ generado: bandejaRaw.generado || null, categorias: bandejaIds }));
const bandejaIdsKB = fs.statSync(IDS_DEST).size / 1024;

/* ── HONOR (tienda del feed de Awin) ─────────────────────────────────────────
   Paralelo a la bandeja de ML pero en UN archivo (83 productos, ~95 KB): la de ML se partió por
   peso (miles de fichas); HONOR cabe entero. Se publica al lado del Centro como honor.json. Los
   accesorios y garantías quedan FUERA del piloto (decisión de Alan, 16-dic-2026): se cuentan
   aparte y no se publican. El `_cruce` (seguro/candidato/sin_match) lo anotó cruzar-honor.mjs. */
let honorSalida = null;
if (bandejaHonor && Array.isArray(bandejaHonor.productos)) {
  const prods = bandejaHonor.productos;
  const tituloCat = (clave) => (porDatos[clave]?.titulo) || CATEGORIAS[clave]?.titulo || clave;
  const porCat = {};
  const cruce = { seguro: 0, candidato: 0, sin_match: 0 };
  let accesorios = 0, garantias = 0, productosN = 0, publicados = 0;
  const pendientes = [];
  for (const p of prods) {
    if (p.tipo === 'garantia') { garantias++; continue; }
    if (p.tipo === 'accesorio') { accesorios++; continue; }
    /* Lo que ya se publicó (aplicar-honor.mjs lo deja en `estado:'publicado'`) sale del panel: si
       siguiera ahí, el alta se volvería a intentar y el único que lo frenaría sería el candado
       del EAN duplicado, media hora después y en el resumen de un workflow. Se cuenta aparte. */
    if (p.estado === 'publicado') { publicados++; continue; }
    pendientes.push(p);
    productosN++;
    const est = (p._cruce && p._cruce.estado) || 'sin_match';
    if (cruce[est] != null) cruce[est]++;
    const c = p.categoria || 'sin_categoria';
    const r = porCat[c] || (porCat[c] = { clave: c, titulo: tituloCat(c), total: 0, seguro: 0, candidato: 0, sin_match: 0 });
    r.total++; if (r[est] != null) r[est]++;
  }
  const sueltos = prods.filter((p) => p.tipo === 'garantia' || p.tipo === 'accesorio');
  fs.writeFileSync(path.join(RAIZ, 'scripts', 'centro-honor.json'), JSON.stringify({ generado: bandejaHonor.generado, origen: bandejaHonor.origen || null, productos: pendientes.concat(sueltos) }));
  honorSalida = {
    generado: bandejaHonor.generado || null,
    total: prods.length, productos: productosN, publicados, accesorios, garantias,
    categorias: Object.values(porCat).sort((a, b) => b.total - a.total),
    cruce,
  };
}

// Auditoría del ciclo nutrimental (Fase 5): por categoría de suplementos, cuántos están verificados
// (los que se publican), cuántos revisados sin poder publicar y cuántos sin tocar, más el estado del
// CANDADO de publicación (categorias.js: nutriPublicar). Es lo que el Centro enseña para decidir
// cuándo encender una categoría.
const nutriResumen = [];
for (const [clave, c] of Object.entries(CATEGORIAS)) {
  if (!c.nutrimental) continue;
  const arr = base[clave] || [];
  let verificado = 0, completo = 0, incompleto = 0, sin_etiqueta = 0, pendiente = 0, sinTocar = 0;
  for (const p of arr) {
    const n = p.nutri;
    if (!n) { sinTocar++; continue; }
    if (n.verificado) verificado++;
    const e = n.estado;
    if (e === 'completo') completo++;
    else if (e === 'incompleto') incompleto++;
    else if (e === 'sin_etiqueta') sin_etiqueta++;
    else if (e === 'pendiente') pendiente++;
  }
  nutriResumen.push({
    clave, titulo: c.titulo, url: urlDe(c.file), total: arr.length,
    publicado: !!c.nutriPublicar, verificado, completo, incompleto, sin_etiqueta, pendiente, sinTocar,
  });
}

const salida = {
  generado: new Date().toISOString(),
  fuente: {
    base: 'scripts/merged-admin.json',
    disponibilidad: disp?.fecha || null,
    dispConLinks: disp?.conLinks ?? null,
    dispAplicado: disp?.aplicado ?? null,
  },
  totales,
  disponibilidad: { fecha: disp?.fecha || null, totales: disp?.totales || null },
  // `precios` era el resumen de ml-report.json, el actualizador por API que se retiró en
  // nov-2026. Lo que hay ahora es `preciosLink`, abajo.
  // Cómo le fue a la última corrida de PRECIOS POR ENLACE (el plan B mientras la API de ML
  // esté cerrada). Lo importante aquí no es solo cuántos precios cambiaron, sino si la corrida
  // se frenó o lleva días sin ejecutarse: si nadie avisa, el sitio enseña precios viejos con
  // toda naturalidad, que es exactamente lo que pasó entre el 23 y el 24 de noviembre.
  // Avisos de precio por correo. Aqui NO hay ni un correo: `scripts/alertas-report.json`
  // trae solo cifras, porque este JSON se publica al lado del Centro y el repo es el sitio.
  // Lo que importa ver: cuanta gente confirmo (un `pendiente` que no confirma no recibe
  // nada), cuantos avisos salieron en la ultima corrida y si la corrida pudo hablar con la
  // Edge Function; sin la clave compartida no manda nada y lo dice sin fallar.
  alertas: (() => {
    const r = alertasRep;
    if (!r) return { conectado: false, nota: 'Todavia no ha corrido el envio: falta ALERTAS_CRON_SECRET en el repo y en la Edge Function.' };
    const s = r.suscriptores || {};
    const pr = r.productos || {};
    const e = r.envio || {};
    // Enriquecer cada producto seguido con su NOMBRE actual y su mlId desde la base, para
    // enseñar el nombre (no la clave) y enlazarlo a la ficha del catálogo de ML. La base de
    // alertas guarda el nombre que la persona vio al suscribirse (a veces vacío si se suscribió
    // desde el histórico), así que el de la base manda. Se resuelve por PÁGINA (la url del
    // item), no por id a secas: los ids se repiten entre categorías. item.cat es el favKey
    // (suplementos_magnesio), que no siempre es la clave de la base (magnesio).
    const normPag = (u) => String(u || '').replace(/^https?:\/\/[^/]+/, '').replace(/[#?].*$/, '').replace(/index\.html$/, '').replace(/^\/|\/$/g, '');
    const idxProd = {};   // clave base → Map(id → {nombre, mlId})
    const pag2clave = {}; // 'suplementos/magnesio' → clave base
    for (const [clave, info] of Object.entries(CATEGORIAS)) {
      const arr = Array.isArray(base[clave]) ? base[clave] : (base[clave] && base[clave].productos) || [];
      const m = new Map();
      for (const p of arr) if (p && p.id != null) m.set(String(p.id), { nombre: p.nombre || '', mlId: p.mlId || '' });
      idxProd[clave] = m;
      if (info && info.file) pag2clave[normPag(info.file)] = clave;
    }
    const resuelveProd = (it) => {
      const clave = idxProd[it.cat] ? it.cat : pag2clave[normPag(it.url)];
      const m = clave && idxProd[clave];
      return (m && m.get(String(it.id))) || null;
    };
    const tablaEnriquecida = Array.isArray(r.personas)
      ? r.personas.map((per) => {
          if (!Array.isArray(per.items)) return per;
          const items = per.items.map((it) => {
            const p = resuelveProd(it);
            return { ...it, nombre: (p && p.nombre) || it.nombre || '', mlId: (p && p.mlId) || null };
          });
          return { ...per, items };
        })
      : null;
    return {
      conectado: !!r.suscriptores,
      generado: r.generado || null,
      dias: dias(r.generado),
      aplicado: r.aplicado === true,
      activos: s.activo || 0,
      pendientes: s.pendiente || 0,
      bajas: s.baja || 0,
      siguiendo: pr.activo || 0,
      comprados: pr.comprado || 0,
      porCategoria: r.porCategoria || {},
      // Tabla por persona con el correo ENMASCARADO (lo enmascara la Edge Function, no
      // este repo). Agregados por quien dejo su correo: cuantos productos sigue, cuantos
      // se le avisaron y cuantos de los que sigue bajaron hoy. Los correos completos para
      // el newsletter NO estan aqui: salen del reporte local alertas-personas.mjs.
      // OJO: no usar la clave `personas` aqui — ya existe abajo (e.personas, el conteo
      // de a cuantos se escribio en la ultima corrida) y una clave duplicada la pisaria.
      tabla: tablaEnriquecida,
      // De la ultima corrida: cuantos productos seguidos bajaron y a cuantas personas se
      // escribio. `conBajada` por encima de `avisos` es lo normal: el tope de 48 h por
      // persona agrupa, y no se repite el aviso del mismo precio.
      // Notificaciones al celular: `push` es lo que hay guardado (sin correo ni nombre) y
      // `pushEnvio`, la última corrida. null = la función todavía no lo reporta.
      push: r.push || null,
      pushEnvio: e.push || null,
      seguidosRevisados: r.seguidos ?? null,
      conBajada: r.conBajada ?? null,
      personas: e.personas ?? 0,
      avisos: e.avisos ?? 0,
      mandados: e.mandados ?? 0,
      fallos: e.fallos ?? 0,
      enviosTotal: r.envios?.total ?? null,
      enviosConError: r.envios?.conError ?? null,
      ultimoEnvio: r.envios?.ultimo || null,
      alerta: !r.suscriptores
        ? 'La corrida de precios no pudo hablar con la Edge Function de alertas: nadie recibio aviso.'
        : ((e.fallos || 0) > 0 ? e.fallos + ' correo(s) no salieron; revisa Resend.' : null),
    };
  })(),
  preciosLink: (() => {
    const t = linkRep?.totales;
    if (!t) return null;
    const diasDesde = dias(linkRep.generado || linkRep.fecha);
    return {
      fecha: linkRep.fecha || null,
      generado: linkRep.generado || null,
      dias: diasDesde,
      aplicado: linkRep.aplicado ?? null,
      escribio: linkRep.escribio ?? null,
      frenado: linkRep.frenado === true,
      maxSalto: linkRep.maxSalto ?? null,
      categorias: linkRep.categorias || [],
      revisadas: linkRep.revisadas || {},
      porCategoria: linkRep.porCategoria || {},
      revisados: t.revisados ?? 0,
      cambiaron: t.ok ?? 0,
      bajaron: t.bajaron ?? 0,
      subieron: t.subieron ?? 0,
      sinCambio: t.sin_cambio ?? 0,
      fueraPorSalto: t.salto ?? 0,
      linksRotos: (t.link_roto ?? 0) + (t.link_otro ?? 0),
      yaNoExisten: (t.tarjeta_defecto ?? 0) + (t.no_existe ?? 0),
      linksRetirados: t.links_retirados ?? 0,
      pausados: t.pausados_ahora ?? 0,
      reactivados: t.reactivados_ahora ?? 0,
      enObservacion: t.en_observacion ?? 0,
      errores: t.error ?? 0,
      apiViva: linkRep.api?.viva === true,
      apiStatus: linkRep.api?.status ?? null,
      // Qué tiene que ver Alan en rojo en el dashboard, y por qué.
      alerta: linkRep.frenado === true
        ? 'La última corrida se frenó: casi nada se resolvió bien y no se escribió nada en la base.'
        : (diasDesde != null && diasDesde >= 2
          ? 'La última revisión de precios es de hace ' + diasDesde + ' días: los precios del sitio se están quedando viejos.'
          : null),
      // La cola de gracia: pausadas en ML con los días que les quedan antes de borrarse.
      diasGracia: linkRep.diasGracia ?? null,
      enGracia: (linkRep.enGracia || []).slice(0, 300),
      borrados: (linkRep.borrados || []).slice(0, 300),
      // Los que el tope de salto dejó fuera: hay que mirarlos a mano.
      revisar: (linkRep.productos || []).filter((p) => p.estado === 'salto').slice(0, 200).map((p) => ({
        cat: p.categoria, catTitulo: p.titulo, id: p.id, nombre: p.nombre,
        precioEnSitio: p.precioEnSitio, precioEnLink: p.precioEnLink,
        variacion: p.variacion, linkML: p.linkML, mlId: p.mlId, fecha: p.fecha,
      })),
    };
  })(),
  // Características e imagen traídas de la API (lo único que sigue respondiendo).
  especs: especsRep?.totales ? {
    fecha: especsRep.fecha || null, aplicado: especsRep.aplicado ?? null,
    ...especsRep.totales,
  } : null,
  // Altas pegadas en el gestor que todavía no han pasado por especs-por-id.mjs.
  necesitanEspecs: productos.filter((p) => p.necesitaEspecs).length,
  // La bandeja: solo el conteo. Las fichas van en bandeja.json, que el Centro pide aparte.
  bandeja: {
    generado: bandejaRaw.generado || null,
    categorias: bandejaCats,
    pendientes: bandejaCats.reduce((n, c) => n + c.nuevos + c.revisar, 0),
    sinEnlace: bandejaCats.reduce((n, c) => n + c.sinEnlace, 0),
    sinValidar: bandejaCats.reduce((n, c) => n + c.sinValidar, 0),
    atencion: bandejaCats.reduce((n, c) => n + c.atencion, 0),
    seVenden: bandejaCats.reduce((n, c) => n + c.seVenden, 0),
    historial: (historialRaw.busquedas || []).slice(0, 20),
  },
  // HONOR: solo el resumen (conteos y cruce). Las fichas van en honor.json, que el Centro pide
  // aparte, igual que la bandeja de ML. null si aún no se ha corrido importar-honor.mjs.
  honor: honorSalida,
  // Lo que salió en redes la última vez que corrió publicar-redes.yml. El Centro lo
  // usa para marcar como publicadas las fichas que el workflow sacó: el workflow no
  // puede escribir en la base del artifact, así que el reporte es el acuse de recibo.
  redes: redesRep ? {
    generado: redesRep.generado || null,
    aplicado: !!redesRep.aplicado,
    publicadas: (redesRep.publicadas || []).slice(0, 300),
    fallidas: (redesRep.fallidas || []).slice(0, 100),
    rechazadas: (redesRep.rechazadas || []).slice(0, 100),
    ids: redesRep.ids || [],
  } : null,
  // Las imágenes propias de los posts (assets/img/redes/). Van APARTE del reporte, que es
  // null hasta la primera publicación, y sin los bytes: solo nombre, medidas y si le sirven
  // a Instagram. La vista previa la hace el Centro leyendo el archivo del disco, porque su
  // CSP bloquea toda imagen externa y meter aquí las fotos enteras en base64 engordaría
  // datos.json varios MB por nada.
  redesImagenes,
  // La cola de publicaciones del repo (scripts/redes-cola.json). El Centro no puede leerla
  // —su CSP no sale a GitHub— y sin esto las 6 ofertas que arma sola la corrida de precios
  // no se verían en ninguna parte: ni cuáles son, ni cuál espera imagen, ni con qué nombre
  // hay que subirla. Viaja recortada a lo pendiente y sin los textos enteros.
  redesCola,
  // Todos los productos de Amazon que anuncian las guías, para revisarlos a mano en el Centro.
  enlacesAmz: leerGuiasAmz().map(({ url, titulo, productos: ps }) => ({ url, titulo, productos: ps })),
  nutrimental: nutriResumen,
  categoriasSinRegistrar: sinRegistrar,
  categorias,
  colas,
  duplicados,
  sugerencias,
  productos,
};

const dest = path.join(RAIZ, 'scripts', 'centro-datos.json');
/* Los campos vacíos no viajan (29-dic-2026). De 5,763 productos con ~50 campos, casi un tercio del
   archivo eran `null` y `false` repetidos. `_vacios` dice qué valor tenía cada uno y el Centro los
   repone al cargar (`reponerVacios`), así que ninguna vista nota la diferencia. */
const vacios = {};
for (const k of new Set(productos.flatMap((p) => Object.keys(p)))) {
  const n = { null: 0, false: 0 };
  let faltan = false;
  for (const p of productos) {
    if (!(k in p) || p[k] === undefined) { faltan = true; break; }
    if (p[k] === null) n.null++; else if (p[k] === false) n.false++;
  }
  // Un campo que no lleva todo el mundo no se toca: reponerlo se lo pondría a quien no lo tenía.
  if (!faltan && n.null + n.false > 0) vacios[k] = n.false > n.null ? false : null;
}
salida._vacios = vacios;
salida.productos = productos.map((p) => Object.fromEntries(
  Object.entries(p).filter(([k, v]) => !(k in vacios) || v !== vacios[k])));
fs.writeFileSync(dest, JSON.stringify(salida));
const kb = (fs.statSync(dest).size / 1024).toFixed(0);
console.log(`centro-datos.json escrito (${kb} KB)`);
console.log(`  ${totales.categorias} categorías · ${totales.productos} productos · ${totales.activos} activos`);
console.log(`  sin mlId: ${totales.sinMlId} (con link: ${totales.sinMlIdConLink}) · pausados: ${totales.pausados} (auto ${totales.pausadosAuto})`);
console.log(`  problemas de disponibilidad: ${totales.problemas} · nunca revisados: ${totales.nuncaRevisado}`);
const sinBuscar = bandejaCats.filter((c) => c.sinBuscar).length;
console.log(`  bandeja: ${salida.bandeja.pendientes} sin publicar en ${bandejaCats.length} categoría(s) → scripts/centro-bandeja/<clave>.json (${bandejaKB.toFixed(0)} KB en total)`);
if (sinBuscar) console.log(`  ${sinBuscar} categoría(s) declarada(s) a las que nunca se les corrió la búsqueda: salen en el Centro como «nunca buscada»`);
console.log('  al republicar el Centro van como bandeja-<clave>.json, uno por categoría');
console.log(`  índice de pendientes → scripts/centro-bandeja-ids.json (${bandejaIdsKB.toFixed(0)} KB), va como bandeja-ids.json`);
if (honorSalida) console.log(`  HONOR: ${honorSalida.productos} productos (${honorSalida.cruce.seguro} seguros, ${honorSalida.cruce.candidato} candidatos, ${honorSalida.cruce.sin_match} nuevos) + ${honorSalida.accesorios} accesorios + ${honorSalida.garantias} garantías → scripts/centro-honor.json`);
if (sinRegistrar.length) console.log(`  OJO categorías sin registrar en categorias.js: ${sinRegistrar.join(', ')}`);
