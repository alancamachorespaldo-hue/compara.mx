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

  // Tienda oficial de Xiaomi en México (Awin la aprobó el 28-dic-2026). Entra como segunda tienda de
  // productos que ya se venden en Mercado Libre. Precio y existencias: precios-xiaomi.mjs.
  xiaomi: {
    nombre: 'Xiaomi',
    logo: '/assets/img/tiendas/xiaomi.jpg',    // logo oficial del perfil de Awin, sin modificar
    color: '#ff6900',
    boton: 'Ver en Xiaomi',
    botonCorto: 'Xiaomi',
    afiliacion: 'awin',
    advertiserId: '105617',
    feedId: '98204',
    publisherId: '3148038',
    fuente: 'mi.com',              // el in_stock del feed es 1 en todo, también en lo agotado
    moneda: 'MXN',
    tracking: { modo: 'feed', columna: 'aw_deep_link', formato: 'pclick' },
    condiciones: 'Comisión 2% sin IVA, cookie 30 días. Prohíbe anuncios en buscadores, Facebook Ads y Google Ads, y cupones u ofertas que no estén en Awin.',
  },

  // Lentes de sol y lentes inteligentes (29-dic-2026). Es SmartBuyGlasses en México: distribuidor, no
  // la tienda de una marca. Precio y existencias salen del feed de Awin (precios-lentesworld.mjs): su
  // sitio bloquea a los programas y no hay que saltárselo.
  lentesworld: {
    nombre: 'LentesWorld',
    logo: '/assets/img/tiendas/lentesworld.svg',
    color: '#ff9900',
    boton: 'Ver en LentesWorld',
    botonCorto: 'LentesWorld',
    afiliacion: 'awin',
    advertiserId: '128565',
    feedId: '116777',
    publisherId: '3148038',
    fuente: 'feed',
    moneda: 'MXN',
    tracking: { modo: 'feed', columna: 'aw_deep_link', formato: 'pclick' },
    condiciones: 'Comisión 8% neto, cookie 30 días. Permite comparadores. Sin afirmaciones médicas ni decir que se compra sin receta.',
  },

  // ── eSIM de viaje (Compáralo eSIM, dic-2026) ─────────────────────────────────────────────
  // No son tiendas de productos físicos: venden PLANES de datos. Viven en su propia sección
  // (/esim/, /en/esim/, /de/esim/) y su importador es scripts/importar-esim.mjs, pero se
  // registran aquí para que el nombre, la afiliación y el tracking salgan de UN solo sitio.
  // A diferencia de HONOR, su moneda NO es MXN y NUNCA se reescribe: el precio se guarda y se
  // enseña en la moneda del feed; la conversión es orientativa y se hace en el navegador con
  // assets/data/esim/tipos-cambio.json (scripts/esim-tipos-cambio.mjs).
  simbye: {
    nombre: 'Simbye',
    logo: '/assets/img/tiendas/simbye.png',   // logo oficial del perfil de Awin (107814.png), sin modificar
    // Logotipo con el nombre: el banner del media kit de Awin (cshow 4964196) recortado y escalado,
    // que los términos de Simbye permiten (punto 8). Es el que se usa donde cabe la marca grande.
    logotipo: '/assets/img/tiendas/simbye-logotipo.png',
    // De los feeds por país que da Awin (GB/GBP, US/USD, DE/EUR, FR/EUR), el que se importa:
    // el alemán, en EUR, el del primer alta (el de US estaba 10 días sin actualizarse, 22-dic-2026).
    feedRegion: 'DE',
    color: '#0f172a',
    boton: 'Ver en Simbye',
    botonCorto: 'Simbye',
    afiliacion: 'awin',
    vertical: 'esim',
    advertiserId: '107814',        // awinmid que trae el propio feed en cada aw_deep_link (verificado en las 784 filas)
    publisherId: '3148038',        // awinaffid, el mismo de HONOR
    fuente: 'awin-feed',
    moneda: 'EUR',                 // el feed 107814-retail-de_DE trae "2.95 EUR" en las 784 filas
    // El feed ya trae el enlace rastreado (columna aw_deep_link). Se usa TAL CUAL: no se
    // reconstruye ni se le agregan parámetros. Abre la página del DESTINO, no del plan exacto.
    tracking: { modo: 'feed', columna: 'aw_deep_link' },
    // Banner del media kit, tal como lo da Awin (cread.php = clic, cshow.php = imagen e impresión).
    // Términos de Simbye (5-dic-2026): sin precios ni «gratis» en anuncios o banners, logos sin
    // modificar (los banners sí se pueden recortar o escalar).
    banner: { s: '4964196', q: '621232' },
    condiciones: 'Comisión 15%, cookie 30 días; prohíbe paid search; solo cupones emitidos por Simbye.',
  },
  wanderly: {
    nombre: 'Wanderly',
    logo: '/assets/img/tiendas/wanderly.png', // logo oficial del perfil de Awin (132005.png), sin modificar
    color: '#0f172a',
    boton: 'Ver en Wanderly',
    botonCorto: 'Wanderly',
    afiliacion: 'awin',
    vertical: 'esim',
    // awinmid 132005: el `v=` del código de banner que da Awin para Wanderly (21-dic-2026), con
    // r=3148038, nuestro publisher. Sus campos `url`/`buy_url` siguen sin ser de afiliado:
    // importar-esim.mjs arma el enlace de Awin con awinDeepLink() y `buy_url` como destino.
    advertiserId: '132005',
    publisherId: '3148038',
    // Su catálogo se baja a diario de https://getwanderly.com/api/catalog.csv, público y sin clave
    // (25-dic-2026, `urlPublica` en importar-esim.mjs). El feed que tiene en Awin (119536) NO se
    // usa: es del 18-nov-2026 y no trae las columnas del plan.
    fuente: 'catalogo-publico',
    moneda: 'USD',                 // catalog.csv trae currency=USD en las 6,870 filas
    // Deep link estándar de Awin (el mismo formato que trae el feed de Simbye):
    //   https://www.awin1.com/cread.php?awinmid=<advertiserId>&awinaffid=<publisherId>&ued=<buy_url>
    tracking: { modo: 'deeplink', columnaDestino: 'buy_url' },
    banner: { s: '5003738', q: '624187' },   // código de banner de Awin (21-dic-2026)
    condiciones: 'Comisión 10%, cookie 30 días; acepta tráfico de México (confirmado por el anunciante).',
  },
  evasim: {
    nombre: 'EVASIM',
    logo: '/assets/img/tiendas/evasim.png',            // ícono oficial del perfil de Awin (130691.png), sin modificar
    // El logo oficial YA trae el nombre: recortado a su contenido (157×78) sirve de logotipo, y así
    // la tarjeta no escribe «EVASIM» dos veces. Solo se recortó el margen en blanco; colores y
    // forma, intactos.
    logotipo: '/assets/img/tiendas/evasim-logotipo.png',
    color: '#1668f2',              // azul de la marca evaSIM
    boton: 'Ver en EVASIM',
    botonCorto: 'EVASIM',
    afiliacion: 'awin',
    vertical: 'esim',
    advertiserId: '130691',        // el `m=` que trae cada aw_deep_link del feed
    publisherId: '3148038',        // el `a=`, el mismo de HONOR y de las otras eSIM
    feedId: '120265',              // feed en español (es_ES). Hay también inglés (118240) y francés (119062)
    fuente: 'awin-feed',
    moneda: 'EUR',                 // currency=EUR en las 2,804 filas del feed español
    // El feed trae el enlace rastreado hecho, pero en el formato CORTO de Awin
    // (pclick.php?p=<producto>&a=<publisher>&m=<anunciante>), no el cread.php?…&ued= de Simbye.
    // Se usa tal cual: no se reconstruye ni se le agregan parámetros.
    tracking: { modo: 'feed', columna: 'aw_deep_link', formato: 'pclick' },
    banner: { s: '4897279', q: '615576' },   // creatividad que mandó EVASIM (22-dic-2026)
    // Código de descuento: EVASIM dijo por correo que prepararía «COMPARALO» (5%) y que avisaría
    // cuando estuviera activo. Ese aviso NO ha llegado, y su guía de afiliación solo permite
    // publicar códigos «expresamente autorizados», así que queda APAGADO: con activo:false no sale
    // en ninguna página. Para publicarlo: confirmar con EVASIM y poner activo:true (nada más).
    // EVASIM confirmó por Awin el 22-dic-2026 que el código está activo (Alain Orairo, anunciante 130691):
    // 5% para el cliente en productos eSIM y planes regionales elegibles. El 10% de comisión es interno
    // y NUNCA se enseña como descuento. El enlace directo que mandaron (evasim.com/discount/COMPARALO) no
    // lleva seguimiento de Awin, así que no se publica: el código se escribe al pagar, tras nuestro enlace.
    cupon: { codigo: 'COMPARALO', descuento: 5, activo: true, tarjeta: true, confirmado: '2026-12-22', nota: 'Confirmado por EVASIM en Awin el 22-dic-2026.' },
    condiciones: 'Comisión 10% por venta validada, cookie 30 días; prohíbe pujar por la marca (EVASIM, EvaSim, evasim.com y términos de marca); solo códigos autorizados por EVASIM.',
  },
  simlocal: {
    nombre: 'Sim Local',
    // Logo oficial del perfil de Awin (87123.png), sin modificar. Ya trae el nombre dentro
    // («sim LOCAL»), así que sirve también de logotipo y la tarjeta no escribe la marca dos
    // veces: el mismo caso de EVASIM.
    logo: '/assets/img/tiendas/simlocal.png',
    logotipo: '/assets/img/tiendas/simlocal.png',
    color: '#45b2aa',              // verde azulado de la marca Sim Local
    boton: 'Ver en Sim Local',
    botonCorto: 'Sim Local',
    afiliacion: 'awin',
    vertical: 'esim',
    advertiserId: '87123',         // el `m=` que trae cada aw_deep_link del feed
    publisherId: '3148038',        // el `a=`, el mismo de las demás
    feedId: '95639',               // feed LATAM en inglés y USD (87123-95639-en_MX)
    fuente: 'awin-feed',
    moneda: 'USD',                 // currency=USD en las 497 filas del feed
    // El feed trae el enlace rastreado hecho, en el formato CORTO de Awin, igual que EVASIM:
    // pclick.php?p=<producto>&a=<publisher>&m=<anunciante>. Se usa TAL CUAL. No se le pega el
    // ?discount=COMPARALO que documenta la guía de Sim Local: ese parámetro es para una URL de
    // simlocal.com, y aquí lo que se publica es el enlace de Awin, cuyo destino no controlamos.
    // Añadírselo sin poder comprobar que la redirección conserva la atribución se jugaría la
    // comisión del clic; por eso el código se escribe al pagar (ver `cupon`).
    tracking: { modo: 'feed', columna: 'aw_deep_link', formato: 'pclick' },
    // Creatividad oficial que mandó Sim Local por Awin (23-dic-2026), tal cual la da su
    // generador de código: cread.php = clic, cshow.php = imagen e impresión.
    banner: { s: '3690906', q: '495229' },
    // Confirmado por Sim Local al aceptarnos en su programa de Awin (23-dic-2026): 10% para el
    // cliente en todos sus planes. Como en EVASIM, el descuento NO se resta del precio (lo
    // aplica la tienda al pagar) y el código se escribe allá. `tarjeta: true` es lo único que
    // enciende además la tarjeta de promoción dentro del listado; las otras tiendas no la tienen.
    cupon: { codigo: 'COMPARALO', descuento: 10, activo: true, tarjeta: true, confirmado: '2026-12-23', nota: 'Confirmado por Sim Local en Awin el 23-dic-2026: 10% en todos sus planes.' },
    condiciones: 'Comisión por venta validada vía Awin; prohíbe pujar por la marca (regla del sitio: nada de búsqueda pagada).',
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
 * awinDeepLink(tienda, destino) — enlace rastreado de Awin hacia `destino`, o null si falta algún
 * dato de la tienda (advertiserId / publisherId). NUNCA devuelve el destino directo como
 * sustituto: quien llama decide qué hacer con un null (importar-esim.mjs deja el plan fuera).
 * Solo para tiendas cuyo tracking es `deeplink`; las de `feed` traen su enlace hecho.
 */
export function awinDeepLink(id, destino) {
  const t = TIENDAS[id];
  if (!t || t.afiliacion !== 'awin' || !t.advertiserId || !t.publisherId || !destino) return null;
  if (!/^https:\/\//.test(destino)) return null;
  return `https://www.awin1.com/cread.php?awinmid=${encodeURIComponent(t.advertiserId)}&awinaffid=${encodeURIComponent(t.publisherId)}&ued=${encodeURIComponent(destino)}`;
}

/** ¿Este enlace es un enlace rastreado de Awin de ESTA tienda y de NUESTRA cuenta? */
/** El banner de la tienda en Awin, tal como lo da su generador de código, o null. */
export function awinBanner(id) {
  const t = TIENDAS[id];
  if (!t || t.afiliacion !== 'awin' || !t.banner || !t.advertiserId || !t.publisherId) return null;
  const q = `s=${t.banner.s}&v=${t.advertiserId}&q=${t.banner.q}&r=${t.publisherId}`;
  return { href: `https://www.awin1.com/cread.php?${q}`, img: `https://www.awin1.com/cshow.php?${q}` };
}

/**
 * Awin tiene DOS formatos de enlace rastreado y los dos son suyos:
 *   cread.php?awinmid=<anunciante>&awinaffid=<publisher>&ued=<destino>   (deep link; Simbye, Wanderly)
 *   pclick.php?p=<producto>&a=<publisher>&m=<anunciante>                 (clic de producto; EVASIM)
 * En los dos se comprueba lo mismo: que sea awin1.com, que el anunciante sea ESA tienda y que el
 * publisher sea el nuestro. Lo que cambia es cómo se llaman los parámetros y qué identifica el
 * destino (`ued` o `p`). Un enlace sin esos datos no se publica: sería un clic sin comisión.
 */
export function esEnlaceAwinDe(id, link) {
  const t = TIENDAS[id];
  if (!t || !t.advertiserId || typeof link !== 'string') return false;
  let u; try { u = new URL(link); } catch { return false; }
  if (u.hostname !== 'www.awin1.com') return false;
  const q = u.searchParams;
  if (/\/pclick\.php$/.test(u.pathname)) {
    return q.get('m') === String(t.advertiserId) && q.get('a') === String(t.publisherId) && !!q.get('p');
  }
  return q.get('awinmid') === String(t.advertiserId) && q.get('awinaffid') === String(t.publisherId) && !!q.get('ued');
}

/**
 * cuponDe(id) — el código de descuento PUBLICABLE de una tienda, o null.
 * Un código que el anunciante no ha confirmado como activo no es publicable: los dos programas de
 * eSIM (Simbye punto 2, guía de EVASIM) solo permiten publicar códigos que ellos autoricen, y un
 * código muerto en la tarjeta es una promesa que el sitio no puede cumplir. Por eso vive apagado
 * en `tiendas.js` (`cupon.activo`) y nada lo enciende solo.
 */
export function cuponDe(id) {
  const c = TIENDAS[id]?.cupon;
  if (!c || !c.activo || !c.codigo) return null;
  return { codigo: c.codigo, descuento: c.descuento ?? null };
}

/**
 * promoDe(id) — la TARJETA de promocion de una tienda, o null: el mismo codigo publicable de
 * cuponDe() mas el enlace rastreado por el que se llega a la tienda desde esa tarjeta. Solo la
 * tienen las tiendas con `cupon.tarjeta` (hoy EVASIM y Sim Local); las demas se quedan con su chip en
 * cada tarjeta de plan y nada mas, para no convertir el listado en una pared de anuncios.
 *
 * El enlace es el de la creatividad oficial de Awin (`cread.php` con nuestro `r=`), no una URL
 * de la tienda: un clic sin tracking no paga comision. No se le agrega el `?discount=<codigo>`
 * que documentan algunas guias (Sim Local, por ejemplo), porque el destino de ese enlace lo
 * resuelve Awin y no podemos comprobar que la redireccion conserve la atribucion; el codigo se
 * escribe al pagar.
 */
export function promoDe(id) {
  const t = TIENDAS[id], c = cuponDe(id);
  if (!c || !t?.cupon?.tarjeta) return null;
  const b = awinBanner(id);
  if (!b) return null;
  return { ...c, href: b.href };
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
