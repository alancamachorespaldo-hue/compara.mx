#!/usr/bin/env node
/**
 * tiendas.js — REGISTRO ÚNICO de tiendas (comercios) de comparalo.mx.
 *
 * Hermano de categorias.js. Igual que una categoría se declara UNA vez y entra sola en todos
 * los scripts, una TIENDA se declara UNA vez aquí y de ahí salen su logo, su color, el texto de
 * su botón, su plataforma de afiliación, su moneda y sus reglas de validación. Así, cuando se
 * apruebe EarFun, LG, Xiaomi, iHerb o Súper Naturista, dar de alta la marca es agregar una
 * entrada a TIENDAS, no rediseñar la página ni tocar cada script (Samsung aún no tiene feed).
 *
 * POR QUÉ UN ARREGLO DE OFERTAS Y NO CAMPOS PLANOS POR MARCA
 * ----------------------------------------------------------
 * Hoy un producto de merged-admin.json guarda dos tiendas con campos PLANOS y paralelos:
 *   Mercado Libre → linkML, precioML, mlId, pausaML, _precioMLAntes, _precioLinkFecha…
 *   Amazon        → linkAmz, precioAmz, pausaAmz, _precioAmzAntes, _precioAmzFecha…
 * Añadir una tercera marca con campos planos (linkHonor, precioHonor, pausaHonor…) son ~8 campos
 * nuevos por marca; con 7 marcas, ~56 campos. Insostenible, y es justo el problema que categorias.js
 * resolvió para las categorías. En vez de eso, las tiendas NUEVAS viven en un arreglo:
 *
 *   producto.ofertas = [ { tienda:'honor', precio, precioAntes, link, idExterno, estado, fecha }, … ]
 *
 * ES ADITIVO: los campos planos de ML y de Amazon NO se tocan ni se migran. ML sigue funcionando
 * exactamente igual. `ofertasDe(p)` da la vista UNIFICADA (ML + Amazon sintetizados desde los
 * campos planos, MÁS las entradas del arreglo) para que la tarjeta, las bajadas y el histórico
 * lean las ofertas de UNA sola forma. Más adelante, si se quiere, ML y Amazon se migran al arreglo
 * sin prisa; nada de esto lo exige.
 *
 * NADA DE AWIN EN PÚBLICO: Awin es solo el PROVEEDOR interno (valor de `afiliacion`). En las
 * tarjetas el usuario ve la marca (HONOR) y su botón, nunca Awin ni la URL de descarga del feed.
 *
 * EL ESTADO (`estado`) de una oferta:
 *   'disponible'    se vende hoy.
 *   'agotado'       existe pero no se puede comprar (botón «Notifícame» de HONOR).
 *   'sin_verificar' el feed lo lista pero no se ha comprobado abriendo el enlace. NO se anuncia
 *                   como disponible (el feed de HONOR trae in_stock=1 en TODAS las filas, así que
 *                   ese dato no vale; la única señal fiable es abrir el aw_deep_link).
 *   'pausada'       apagada a mano o por una corrida (equivalente a pausaML/pausaAmz).
 *   'sin_link'      se perdió el enlace de afiliado (equivalente a _linkMuerto de ML).
 */

export const TIENDAS = {
  // Las dos de siempre, para que `ofertasDe()` pueda nombrarlas al sintetizarlas desde los
  // campos planos. Su `fuente` documenta de dónde salen sus precios hoy; no cambia nada.
  mercadolibre: {
    nombre: 'Mercado Libre',
    logo: '/logomercado.png',
    color: '#f0c000',               // --ml
    boton: 'Ver en Mercado Libre',
    botonCorto: 'Ver en ML',
    afiliacion: 'propia',
    fuente: 'link',                 // precios de la página del enlace de afiliado (precios-por-link.mjs)
    moneda: 'MXN',
    camposPlanos: { link: 'linkML', precio: 'precioML', id: 'mlId', pausa: 'pausaML', precioAntes: '_precioMLAntes' },
  },
  amazon: {
    nombre: 'Amazon',
    logo: '/logoamazon.png',
    color: '#f90',                  // --amz
    boton: 'Ver en Amazon',
    botonCorto: 'Ver en Amazon',
    afiliacion: 'propia',
    fuente: 'manual',               // capturado a mano en el Centro
    moneda: 'MXN',
    camposPlanos: { link: 'linkAmz', precio: 'precioAmz', id: null, pausa: 'pausaAmz', precioAntes: '_precioAmzAntes' },
  },

  // Primera tienda NUEVA en el arreglo de ofertas. Prueba piloto.
  honor: {
    nombre: 'HONOR',
    logo: '/assets/img/tiendas/honor.svg',   // se agrega en la fase visual
    color: '#0a0a0a',                          // negro de marca HONOR
    boton: 'Ver en HONOR',
    botonCorto: 'Ver en HONOR',
    afiliacion: 'awin',
    advertiserId: '50221',
    feedId: '110122',
    publisherId: '3148038',
    fuente: 'awin-feed',           // precios del feed de Awin; disponibilidad abriendo el aw_deep_link
    moneda: 'MXN',                 // el feed NO trae moneda: se fija aquí y se valida antes de publicar
    frecuencia: 'diaria',
    validacion: {
      monedaEsperada: 'MXN',       // nunca convertir USD→MXN automáticamente
      stockFiable: false,          // in_stock del feed es basura (1 en todas las filas)
      precioAntesFiable: 'solo-si-menor',  // usar product_price_old solo si es < precio actual
    },
  },
};

// Estados válidos de una oferta (ver cabecera).
export const ESTADOS_OFERTA = ['disponible', 'agotado', 'sin_verificar', 'pausada', 'sin_link'];

/** ¿Está registrada esta tienda? */
export function tiendaRegistrada(id) {
  return Object.prototype.hasOwnProperty.call(TIENDAS, id);
}

/** Config de una tienda, o undefined. */
export function tiendaDe(id) {
  return TIENDAS[id];
}

/**
 * ofertasDe(producto) — la vista UNIFICADA de todas las ofertas de un producto.
 * Sintetiza Mercado Libre y Amazon desde sus campos planos y añade las del arreglo `ofertas`.
 * Es de SOLO LECTURA: no muta el producto. Es el único punto por el que la tarjeta, las bajadas
 * y el histórico deberían leer las ofertas, para que todas vean lo mismo.
 */
export function ofertasDe(p) {
  const out = [];
  if (!p || typeof p !== 'object') return out;

  // Mercado Libre, desde campos planos.
  if (p.linkML || p.precioML != null || p.mlId) {
    out.push({
      tienda: 'mercadolibre',
      precio: p.precioML ?? null,
      precioAntes: (p._precioMLAntes != null && p._precioMLAntes > (p.precioML ?? Infinity)) ? p._precioMLAntes : null,
      link: p.linkML ?? null,
      idExterno: p.mlId ?? null,
      estado: p.pausaML ? 'pausada' : (p._linkMuerto ? 'sin_link' : 'disponible'),
      fecha: p._precioLinkFecha || p._precioMLFecha || null,
    });
  }
  // Amazon, desde campos planos.
  if (p.linkAmz || p.precioAmz != null) {
    out.push({
      tienda: 'amazon',
      precio: p.precioAmz ?? null,
      precioAntes: (p._precioAmzAntes != null && p._precioAmzAntes > (p.precioAmz ?? Infinity)) ? p._precioAmzAntes : null,
      link: p.linkAmz ?? null,
      idExterno: null,
      estado: p.pausaAmz ? 'pausada' : 'disponible',
      fecha: p._precioAmzFecha || null,
    });
  }
  // Tiendas nuevas (HONOR y las que vengan), desde el arreglo.
  if (Array.isArray(p.ofertas)) {
    for (const o of p.ofertas) if (o && o.tienda) out.push({ ...o });
  }
  return out;
}

/** Solo las ofertas que de verdad se pueden comprar hoy y tienen precio y enlace. */
export function ofertasVendibles(p) {
  return ofertasDe(p).filter((o) => o.estado === 'disponible' && typeof o.precio === 'number' && o.precio > 0 && o.link);
}

/** La oferta más barata que se puede comprar, o null. Es la que lleva el chip «Más barato». */
export function mejorOferta(p) {
  const v = ofertasVendibles(p);
  if (!v.length) return null;
  return v.reduce((a, b) => (b.precio < a.precio ? b : a));
}

/**
 * nuevaOferta(tienda, datos) — constructor de una oferta bien formada para el arreglo.
 * Normaliza precioAntes (solo si es un recorte real) y el estado.
 */
export function nuevaOferta(tienda, { precio = null, precioAntes = null, link = null, idExterno = null, estado = 'sin_verificar', fecha = null } = {}) {
  const antes = (precioAntes != null && precio != null && precioAntes > precio) ? precioAntes : null;
  return {
    tienda,
    precio: precio != null ? Number(precio) : null,
    precioAntes: antes,
    link: link || null,
    idExterno: idExterno || null,
    estado: ESTADOS_OFERTA.includes(estado) ? estado : 'sin_verificar',
    fecha: fecha || null,
  };
}

/**
 * ponerOferta(producto, oferta) — escritura ADITIVA, el único camino para meter/actualizar una
 * oferta del arreglo. Reemplaza la de la misma tienda si ya estaba (por `tienda`), o la agrega.
 * NO toca los campos planos de ML/Amazon. Devuelve el mismo producto, mutado.
 * Las tiendas con campos planos (mercadolibre, amazon) NO van al arreglo: se rechaza para no
 * guardar el mismo precio en dos sitios que luego se desincronizan.
 */
export function ponerOferta(p, oferta) {
  if (!oferta || !tiendaRegistrada(oferta.tienda)) throw new Error(`tienda no registrada: ${oferta && oferta.tienda}`);
  if (TIENDAS[oferta.tienda].camposPlanos) throw new Error(`${oferta.tienda} usa campos planos, no el arreglo de ofertas`);
  if (!Array.isArray(p.ofertas)) p.ofertas = [];
  const i = p.ofertas.findIndex((o) => o.tienda === oferta.tienda);
  if (i >= 0) p.ofertas[i] = oferta; else p.ofertas.push(oferta);
  return p;
}

/**
 * validarOferta(oferta) — devuelve un arreglo de problemas (vacío si está bien). Lo usa
 * check-site.js. No publica nada por su cuenta.
 */
export function validarOferta(o) {
  const problemas = [];
  if (!o || typeof o !== 'object') return ['la oferta no es un objeto'];
  if (!tiendaRegistrada(o.tienda)) problemas.push(`tienda "${o.tienda}" no registrada en tiendas.js`);
  if (o.precio != null && (typeof o.precio !== 'number' || !isFinite(o.precio) || o.precio <= 0)) problemas.push(`precio inválido: ${o.precio}`);
  if (o.precio != null && !o.link) problemas.push('tiene precio pero no tiene enlace');
  if (o.estado && !ESTADOS_OFERTA.includes(o.estado)) problemas.push(`estado "${o.estado}" no es uno de ${ESTADOS_OFERTA.join('/')}`);
  if (o.precioAntes != null && o.precio != null && o.precioAntes <= o.precio) problemas.push('precioAntes no es mayor que el precio (no es un recorte real)');
  return problemas;
}
