/**
 * _familias-alta.js — la regla única para dar de alta un catálogo de Mercado Libre en una página
 * de FAMILIAS (celulares). Decide a qué familia pertenece, cómo se llama la variante y qué se
 * escribe en la base; escribir el HTML es de `agregarVariantes()` en `_html-precios.js`.
 *
 * EL PROBLEMA QUE RESUELVE. En proteína o freidoras, un catálogo de ML es una tarjeta: se empuja
 * al final del array de la página y listo. En `/celulares/iphone/` el array no guarda productos,
 * guarda familias —iPhone 17 Pro— y dentro de cada una sus variantes de almacenamiento. Un
 * catálogo nuevo («iPhone 17 Pro (sólo eSIM) 256GB color plata») no es una tarjeta: es una
 * VARIANTE de una familia que casi siempre ya existe. Así que antes de escribir hay que contestar
 * dos preguntas, y si cualquiera de las dos queda en duda NO se publica:
 *
 *   1. ¿De qué familia es?  Del atributo `MODEL` de la API, normalizado, comparado con el
 *      `nombre` de cada familia de la página y exigiendo coincidencia EXACTA. «iPhone 17 Pro
 *      (sólo eSIM)» → «iphone 17 pro» → familia `iphone-17-pro`. No hay coincidencia por
 *      prefijo ni «se parece bastante»: «iPhone 17» NO cae en «iPhone 17 Pro», y un iPhone 15
 *      —que no tiene familia en la página— se reporta en vez de colarse en la de al lado.
 *      El nombre comercial del anuncio no se usa para esto: es texto de vendedor («Smartphone
 *      Apple iPhone 17 Pro Max 512GB Liberado Nuevo Sellado Garantía») y adivinar ahí es
 *      exactamente la clase de atajo que mete una variante en la familia equivocada.
 *   2. ¿Cuántos GB?  Del atributo `INTERNAL_MEMORY`. Es la llave de la variante: sin ella no hay
 *      dónde colocarla. Por eso `almacenamiento` es la única obligatoria de la categoría.
 *
 * POR QUÉ NO CREA FAMILIAS NUEVAS SOLO. Una familia no es un contenedor: es la ficha editorial
 * del modelo (chip, pulgadas, Hz, versión de USB, aumento del teleobjetivo, colores, y los
 * mensajes de «por $5,000 más duplicas el almacenamiento»). La API no da ni el USB ni el zoom ni
 * los saltos —en esta página son números y textos escritos a mano—, así que una familia creada
 * de oficio saldría medio vacía y la página la pintaría igual que a las curadas, con sus filtros
 * de chip y de cámara en blanco. Entre eso y una línea en el reporte, la línea en el reporte.
 * Un modelo nuevo entra cuando Alan escribe su familia; después, sus variantes entran solas.
 *
 * SE PUEDE FORZAR, Y A MANO. Si el `MODEL` viene raro o es un modelo que Alan quiere colocar él,
 * el JSON de publicación acepta `modeloBase: 'iphone-17-pro'` para esa ficha: eso NO adivina, es
 * una decisión suya y se respeta tal cual (si ese modeloBase no está en la página, se rechaza).
 */

/**
 * Normaliza un nombre de modelo —de la API o de la página— a algo comparable: sin acentos, sin
 * paréntesis («(sólo eSIM)»), sin las palabras que no distinguen un modelo de otro.
 */
export function normalizarModelo(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    /* Un paréntesis que solo lleva la versión es el NOMBRE: «Nothing Phone (4a)» y «(4b)» son
       dos teléfonos, y borrarlo los igualaba (23-dic-2026). Los demás paréntesis son ruido de
       anuncio («(sólo eSIM)», «(Version Global)») y se siguen quitando. */
    .replace(/\(\s*(\d{1,2}[a-z]{0,2})\s*\)/g, ' $1 ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(apple|smartphone|celular|telefono|movil|liberado|nuevo|sellado)\b/g, ' ')
    .replace(/\b(solo\s+)?e\s*-?\s*sim\b/g, ' ')
    .replace(/\bdual\s*sim\b/g, ' ')
    .replace(/\b[45]g\b/g, ' ')
    /* El «+» es parte del nombre: «Galaxy S26+» y «Galaxy S26» son dos teléfonos. La limpieza
       de abajo lo borraba y los dos quedaban en «samsung galaxy s 26», así que un S26+ salía
       «ambiguo» o, con una sola de las dos familias escrita, entraba en la del otro (23-dic-2026).
       Se escribe «plus», que es como lo llaman otras fichas («S25 Plus»): así casan las dos formas. */
    .replace(/\s*\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, ' ')
    /* El espacio entre la palabra y la cifra no significa nada y cada fuente lo pone donde
       quiere: el feed de HONOR dice «Magic8 Lite» y la familia de la página se llama
       «Honor Magic 8 lite». Sin esto, el mismo teléfono no se reconocía y el alta pretendía
       crear una familia que ya estaba. Separar SIEMPRE letra de cifra no afloja la
       comparación exacta: «16e» sigue siendo «16 e» y no cae en «16». */
    .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Las capacidades que existen. Solo se usan para redondear un TERABYTE mal escrito (abajo). */
const CAPACIDADES = [64, 128, 256, 512, 1024, 2048, 4096];

/** "512 GB" | "1 TB" | "1024" → 1024. null si no se entiende: no se adivina. */
export function gbDeTexto(txt) {
  const m = String(txt ?? '').replace(',', '.').match(/([\d.]+)\s*(tb|gb|mb)?\b/i);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (!isFinite(n) || n <= 0) return null;
  const u = (m[2] || 'gb').toLowerCase();
  if (u === 'mb') n /= 1024;
  if (u === 'tb') {
    /* ML NO SE PONE DE ACUERDO CONSIGO MISMO EN LOS TERABYTES (23-dic-2026). El mismo atributo
       llega como «1 TB», «1.024 TB» y «1.02 TB» para el MISMO disco: unos cuentan el tera como
       1024 GB y otros como 1000, y el tercero viene redondeado a dos decimales. Multiplicar y ya
       daría 1024, 1049 y 1044 para tres fichas del mismo teléfono. Como las capacidades que se
       fabrican son una lista corta y conocida, se redondea a la más cercana si está a menos del
       5%; lo que no caiga cerca de ninguna se deja tal cual, porque entonces no sabemos qué es.
       Solo se hace al convertir desde TB, que es donde está el desorden: un valor en GB se
       respeta siempre. */
    n *= 1024;
    const cerca = CAPACIDADES.find((c) => Math.abs(n - c) / c <= 0.05);
    if (cerca) n = cerca;
  }
  n = Math.round(n);
  return n > 0 ? n : null;
}

/** 1024 → "1tb" · 256 → "256gb". El estilo de los ids que ya están en la página. */
const slugGb = gb => (gb % 1024 === 0 ? `${gb / 1024}tb` : `${gb}gb`);

/* `especs.almacenamiento` y el nombre van en GIGAS, siempre, porque es lo que ya hay en la base
   ("iPhone 17 Pro 1024GB", `almacenamiento: "1024 GB"`). Solo el id usa el estilo corto `1tb`,
   que también es el que ya está ahí (`apple-iphone-17-pro-1tb-esim`). */
const textoGb = gb => `${gb} GB`;

/**
 * ¿A qué familia de la página pertenece este catálogo?
 *
 * @param {Array<object>} familias  el array de la página, ya parseado
 * @param {{modelo?:string, modeloBase?:string}} datos
 * @returns {{ok:true, familia:object}|{ok:false, motivo:string}}
 */
export function resolverFamilia(familias, { modelo, modeloBase, marca, linea } = {}) {
  if (modeloBase) {
    const f = familias.find(x => x.modeloBase === modeloBase);
    return f ? { ok: true, familia: f }
      : { ok: false, codigo: 'pedida_no_esta', motivo: `se pidió la familia "${modeloBase}" y no está en la página` };
  }
  /* Candidatos de nombre, todos comparados EXACTO (nunca por prefijo ni parecido). En iPhone el
     `MODEL` ya trae el modelo completo —«iPhone 17 Pro»—, así que basta con él. En Android el
     `MODEL` suele ser solo «A16» o «Galaxy S26 Ultra», y el nombre de la familia lleva la marca
     («Samsung A16 5G»): por eso se prueba también `marca + modelo`. Los candidatos de más no
     relajan nada —un nombre que no case exacto con una familia no resuelve— y por eso iPhone no
     cambia: «Apple iPhone 17 Pro» normaliza igual que «iPhone 17 Pro» (apple se quita). */
  const claves = [...new Set([
    modelo,
    marca && modelo ? `${marca} ${modelo}` : null,
    marca && linea && modelo ? `${marca} ${linea} ${modelo}` : null,
    linea && modelo ? `${linea} ${modelo}` : null,
  ].map(normalizarModelo).filter(Boolean))];
  if (!claves.length) {
    return { ok: false, codigo: 'sin_modelo', motivo: 'la API no dio el modelo (atributo MODEL): no se puede saber de qué familia es' };
  }
  const iguales = familias.filter(f => claves.includes(normalizarModelo(f.nombre))
    || claves.includes(normalizarModelo(f.modeloBase)));
  if (!iguales.length) {
    return { ok: false, codigo: 'no_existe', motivo: `no hay familia para "${modelo}" en la página (hay: ${familias.map(f => f.nombre).join(', ')})` };
  }
  // Varias familias con el mismo nombre: pasa cuando el modelo tiene ficha nueva y
  // reacondicionada. Gana la de equipo nuevo; si ni eso desempata, se reporta.
  const nuevas = iguales.filter(f => !f.reacondicionado);
  const cand = nuevas.length ? nuevas : iguales;
  if (cand.length > 1) {
    return { ok: false, codigo: 'ambigua', motivo: `hay ${cand.length} familias llamadas "${modelo}": dime cuál con modeloBase` };
  }
  return { ok: true, familia: cand[0] };
}

/**
 * Arma la variante que va a la página y el producto que va a `merged-admin.json`.
 *
 * Las características del MODELO (chip, pulgadas, Hz, USB, zoom, serie) salen de la FAMILIA, no
 * de la API: es el mismo teléfono, la familia ya las tiene curadas y la API ni siquiera da el
 * USB ni el zoom en el formato que esta página pinta. La API solo rellena lo que la familia
 * tenga vacío. Lo que es de la variante —capacidad, precio, enlace, imagen— sale del catálogo y
 * del enlace de afiliado.
 *
 * @returns {{ok:true, variante:object, producto:object, avisos:string[]}|{ok:false, motivo:string}}
 */
export function altaVariante({ familia, mlId, especs = {}, precio, linkML, linkAmz = null, imagen = null, idsUsados = new Set() }) {
  const gb = gbDeTexto(especs.almacenamiento);
  if (!gb) return { ok: false, motivo: 'no se pudo leer el almacenamiento (`almacenamiento`): sin eso no hay variante' };
  if (!(precio > 0)) return { ok: false, motivo: 'sin precio' };

  // Id en el estilo de los que ya están: apple-iphone-17-pro-512gb. Si estuviera tomado se le
  // pone sufijo en vez de pisar nada.
  const raiz = `apple-${familia.modeloBase}-${slugGb(gb)}`;
  let id = raiz;
  for (let n = 2; idsUsados.has(id); n++) id = `${raiz}-${n}`;

  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const pulgadas = num(familia.pantalla) ?? num(especs.pantalla);
  const avisos = [];
  if (!familia.chip && !especs.chip) avisos.push('sin chip: la ficha de la familia lo tiene vacío y la API no lo dio');
  if ((familia.saltos ?? []).length) {
    avisos.push(`revisa los «saltos» de ${familia.modeloBase}: entró una capacidad nueva y esos mensajes se escriben a mano`);
  }

  const variante = {
    id,
    almacenamientoGB: gb,
    precio,
    precioML: precio,
    precioAmz: null,
    linkML,
    linkAmz,
    img: imagen,
    estrellas: null,
    resenas: null,
    vendidos: null,
    preventa: familia.preventa ?? false,
    mlId,
  };

  const producto = {
    id,
    nombre: `${familia.nombre} ${gb}GB`,
    marca: 'Apple',
    mlId,
    mlIdFuente: 'descubrimiento-catalogo',
    linkML,
    linkAmz,
    precioML: precio,
    precioAmz: null,
    precio,
    imagen,
    activo: true,
    estadoML: 'ok',
    estrellas: null,
    resenas: null,
    /* La base guarda estas características como TEXTO con su unidad ("120 Hz", "USB 3", "16x",
       '6.3"') mientras la familia de la página las guarda como números. La conversión va aquí,
       en un solo sitio, y con lo que la familia no tenga se queda en null —nunca deducido. */
    especs: {
      chip: familia.chip ?? especs.chip ?? null,
      pantalla: pulgadas != null ? `${pulgadas}"` : null,
      hz: (num(familia.hz) ?? num(especs.hz)) != null ? `${num(familia.hz) ?? num(especs.hz)} Hz` : null,
      usb: num(familia.usb) != null ? `USB ${familia.usb}` : null,
      zoom: num(familia.zoom) != null ? `${familia.zoom}x` : null,
      almacenamiento: textoGb(gb),
      serie: familia.serie ?? null,
    },
    _modeloBase: familia.modeloBase,
  };

  return { ok: true, variante, producto, avisos };
}

/**
 * La hermana de `altaVariante` para Android. La diferencia que obliga a tener dos: en iPhone la
 * variante es la capacidad sola (`almacenamientoGB`), y en Android es (capacidad, RAM) —
 * `{storage:128, ram:4}`—, con otro esquema de variante, otro id (`android-…`, no `apple-…`) y la
 * marca que diga la familia (Samsung, Motorola…), no «Apple». El reparto de datos es el mismo que
 * en iPhone: lo del MODELO (chip, pantalla, Hz, cámara, batería, NFC) sale de la FAMILIA curada —la
 * API ni siquiera da varios de esos campos en el formato que pinta la página— y lo de la VARIANTE
 * (capacidad, RAM, precio, enlace, imagen) sale del catálogo y del enlace de afiliado.
 *
 * @returns {{ok:true, variante:object, producto:object, avisos:string[]}|{ok:false, motivo:string}}
 */
export function altaVarianteAndroid({ familia, mlId, especs = {}, precio, linkML, linkAmz = null, imagen = null, idsUsados = new Set() }) {
  const storage = gbDeTexto(especs.almacenamiento);
  const ram = gbDeTexto(especs.ram);
  if (!storage) return { ok: false, motivo: 'no se pudo leer el almacenamiento (`almacenamiento`): sin eso no hay variante' };
  if (!ram) return { ok: false, motivo: 'no se pudo leer la RAM (`ram`): es la otra mitad de la llave de variante en Android' };
  if (!(precio > 0)) return { ok: false, motivo: 'sin precio' };

  // Id en el estilo de los que ya están: android-samsung-a16-5g-128gb-4gb. Con sufijo si chocara.
  const raiz = `android-${familia.modeloBase}-${storage}gb-${ram}gb`;
  let id = raiz;
  for (let n = 2; idsUsados.has(id); n++) id = `${raiz}-${n}`;

  const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const pulgadas = num(familia.pantalla) ?? num(especs.pantalla);
  const hz = num(familia.hz) ?? num(especs.hz);
  const cam = num(familia.camPrincipal) ?? num(especs.camPrincipal);
  const bateriaMah = num(familia.bateriaMah);
  const avisos = [];
  if (!familia.chip && !especs.chip) avisos.push('sin chip: la ficha de la familia lo tiene vacío y la API no lo dio');

  const variante = {
    id,
    storage,
    ram,
    precio,
    precioML: precio,
    precioAmz: null,
    linkML,
    linkAmz,
    img: imagen,
    estrellas: null,
    resenas: null,
    vendidos: null,
    mlId,
  };

  const producto = {
    id,
    nombre: `${familia.nombre} ${storage}GB/${ram}GB RAM`,
    marca: familia.marca ?? especs.marcaML ?? null,
    mlId,
    mlIdFuente: 'descubrimiento-catalogo',
    linkML,
    linkAmz,
    precioML: precio,
    precioAmz: null,
    precio,
    imagen,
    activo: true,
    estadoML: 'ok',
    estrellas: null,
    resenas: null,
    /* La base de Android guarda estas características como TEXTO con su unidad ("6.7\"", "5k mAh",
       "50 MP", "Sí") mientras la familia de la página las guarda como números y booleanos. La
       conversión va aquí, en un solo sitio, y con lo que la familia no tenga se queda en null. */
    especs: {
      chip: familia.chip ?? especs.chip ?? null,
      pantalla: pulgadas != null ? `${pulgadas}"` : null,
      hz: hz != null ? `${hz} Hz` : null,
      bateria: bateriaMah != null ? `${bateriaMah}k mAh` : null,
      nfc: familia.nfc === true ? 'Sí' : familia.nfc === false ? 'No' : null,
      almacenamiento: `${storage} GB`,
      ram: `${ram} GB`,
      cam: cam != null ? `${cam} MP` : null,
    },
    _modeloBase: familia.modeloBase,
  };

  return { ok: true, variante, producto, avisos };
}

/* "5 Ah" → 5 · "5000 mAh" → 5 · "4500 mAh" → 4.5. El campo `bateriaMah` de la familia guarda
   los miles de mAh (5 se pinta "5k mAh"), igual que las familias ya escritas a mano. */
function bateriaMahDe(txt) {
  const m = String(txt ?? '').replace(',', '.').match(/([\d.]+)\s*(m)?ah\b/i);
  if (!m) return null;
  let n = parseFloat(m[1]);
  if (!isFinite(n) || n <= 0) return null;
  if ((m[2] || '').toLowerCase() === 'm') n = n / 1000; // mAh → Ah
  return Math.round(n * 10) / 10;
}
const siNoABool = v => {
  const s = String(v ?? '').trim();
  if (/^s[ií]$/i.test(s)) return true;
  if (/^no$/i.test(s)) return false;
  return null;
};

/**
 * Identidad de la familia Android que le corresponde a un catálogo: nombre y `modeloBase`. El
 * nombre es `marca + modelo` (así, al publicar OTRA capacidad del mismo teléfono, `resolverFamilia`
 * reconstruye el mismo candidato y cae en esta familia), y el `modeloBase` su slug. null si falta
 * marca o modelo: sin eso no hay cómo nombrarla.
 */
export function identidadFamiliaAndroid(marca, modelo) {
  const m = String(marca ?? '').trim();
  const mo = String(modelo ?? '').trim();
  if (!m || !mo) return null;
  const nombre = `${m} ${mo}`.replace(/\s+/g, ' ').trim();
  const modeloBase = nombre
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return modeloBase ? { modeloBase, nombre } : null;
}

/**
 * Crea la ficha de familia de un modelo Android que todavía no está en la página, con lo que da la
 * API. A DIFERENCIA de iPhone, aquí SÍ se crea de oficio: el usuario lo pidió (dic-2026) y la API
 * de celulares da pantalla, cámara, batería, NFC, colores y casi siempre el chip —todo lo que una
 * familia Android pinta—. El USB y el zoom quedan en null, que es como ya están en las familias
 * Android escritas a mano (son editoriales y la API no los da), así que no se pierde nada. `chip`,
 * `hz` y demás editoriales se pulen después. Devuelve la familia con `variantes: []`: las llena el
 * llamador con `altaVarianteAndroid`, una por capacidad publicada. `colores` junta los colores de
 * todas las fichas del mismo modelo (cada catálogo de ML es un color).
 */
/**
 * Las características del MODELO que una familia Android pinta, sacadas de los atributos crudos de ML
 * (`_mlAtributos`) con el `especs` ya mapeado por encima. ESTA es la única traducción atributo→campo
 * de familia Android, y la comparten quien CREA una familia (`crearFamiliaAndroid`) y quien RELLENA
 * las que ya están pero vacías (`sync-especs-familias.mjs`): si vivieran por separado una llenaría la
 * «pantalla» desde un atributo que la otra no mira. `usb` y `zoom` no salen de aquí a propósito: en
 * esta página son editoriales (versión de USB, aumento del tele) y la API no los da en ese formato.
 * Devuelve solo las claves que se pudieron leer; lo que no, no viaja (así nunca pisa un valor puesto
 * a mano con un null).
 */
export function camposFamiliaAndroid(mlAtributos = {}, especs = {}) {
  const num = v => {
    if (typeof v === 'number' && isFinite(v)) return v;
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return isFinite(n) ? n : null;
  };
  const crudo = {
    chip: especs.chip ?? mlAtributos['Modelo del procesador'] ?? null,
    camPrincipal: num(especs.camPrincipal) ?? num(mlAtributos['Resolución de la cámara trasera principal']),
    camFrontal: num(mlAtributos['Resolución de la cámara frontal principal']),
    pantalla: num(especs.pantalla) ?? num(mlAtributos['Tamaño de la pantalla']),
    hz: num(especs.hz) ?? num(mlAtributos['Frecuencia de actualización de la pantalla']),
    bateriaMah: bateriaMahDe(mlAtributos['Capacidad de la batería']),
    nfc: siNoABool(mlAtributos['Con NFC']),
  };
  const out = {};
  for (const [k, v] of Object.entries(crudo)) if (v != null) out[k] = v;
  return out;
}

export function crearFamiliaAndroid({ marca, modelo, especs = {}, mlAtributos = {}, imagen = null, colores = [] }) {
  const id = identidadFamiliaAndroid(marca, modelo);
  if (!id) return { ok: false, motivo: 'sin marca o modelo: no se puede nombrar la familia' };
  const cols = [...new Set([...(colores || []), especs.color, mlAtributos['Color']].filter(Boolean))];
  const familia = {
    modeloBase: id.modeloBase,
    nombre: id.nombre,
    marca: String(marca).toLowerCase(),
    chip: null, camPrincipal: null, pantalla: null, hz: null,
    usb: null,
    zoom: null,
    bateriaMah: null,
    nfc: null,
    ...camposFamiliaAndroid(mlAtributos, especs),
    colores: cols,
    img: imagen,
    variantes: [],
  };
  return { ok: true, familia };
}

/* ─────────────────────────────────────────────────────────────────────────────
 * PÁGINAS DE FAMILIAS DONDE UNA TARJETA ES UN MODELO (tablets)
 *
 * En `/celulares/iphone/` y `/celulares/android/` una familia es la ficha editorial de un
 * teléfono y sus variantes son las capacidades: por eso arriba no se crea de oficio en iPhone
 * y en Android se crea con cuidado. `/tecnologia/tablets/` NO es eso. Ahí la página se armó
 * como «una tarjeta = un catálogo de ML»: las 34 familias que tiene hoy son, salvo el iPad Air
 * M4, familias de UNA variante, y su `nombre` es el nombre comercial del anuncio tal cual
 * («Tablet Huawei Matepad 11.5 Papermatte 8gb+256gb+teclado Morado»). No hay nada editorial que
 * escribir a mano, así que exigir que la familia exista antes de publicar bloqueaba el alta
 * entera: las 23 tablets de la bandeja salían «su modelo todavía no tiene familia en la página»
 * y no había forma de meter ninguna (dic-2026).
 *
 * Esta es la regla para ese caso: la familia se CREA con el producto, con el nombre del catálogo,
 * y lleva dentro su única variante. La usa `aplicar-nuevos.mjs` (altas de la bandeja de ML).
 * `aplicar-honor.mjs` hace lo mismo con el feed de HONOR y tiene todavía su propia copia (su
 * ficha es solo-HONOR: sin `mlId` ni `linkML`, con `ofertas[]` y `estadoML:'honor'`); si se toca
 * una de las dos, tocar la otra — la forma de la familia y de la variante tiene que ser la misma
 * o la página acaba con dos clases de tarjeta.
 * ───────────────────────────────────────────────────────────────────────────── */

/** Slug en el estilo de los ids que ya están en la página. */
export function slugFamilia(s, fallback = 'producto') {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60) || fallback;
}

/** "256" → "256 GB" · "1024" → "1 TB". El estilo de `etiqueta` que ya usa la página. */
const gbEtiqueta = n => (n >= 1024 ? `${n / 1024} TB` : `${n} GB`);

/**
 * Arma la familia, su variante y el producto de la base para una página de «una tarjeta = un
 * modelo». No decide nada por parecido: el modelo ES este catálogo, así que no hay familia a la
 * que equivocarse. Lo único que se busca es un `modeloBase` libre.
 *
 * @param {object}  o
 * @param {string}  o.nombre     nombre comercial del catálogo (el que verá el visitante)
 * @param {string}  o.marca
 * @param {string}  [o.modelo]   para el slug, si lo hay; si no, el nombre
 * @param {string}  [o.sufijo]   se pega al slug ('honor' en el feed de HONOR)
 * @param {object}  [o.especs]   características ya mapeadas a las claves de la categoría
 * @param {number}  o.precio
 * @param {string}  [o.linkML]   enlace de afiliado de ML (null en una ficha solo-HONOR)
 * @param {string}  [o.mlId]
 * @param {Array}   [o.ofertas]  ofertas de otras tiendas (HONOR); se copian a variante y producto
 * @param {Set}     [o.tomados]  `modeloBase` ya usados (página + base)
 * @param {Set}     [o.idsUsados] ids de variante/producto ya usados
 * @returns {{ok:true, familia:object, variante:object, producto:object}|{ok:false, motivo:string}}
 */
export function altaFamiliaProducto({
  nombre, marca = null, modelo = null, sufijo = null, especs = {}, precio = null,
  linkML = null, linkAmz = null, mlId = null, imagen = null, ofertas = null,
  storage = null, color = null, tomados = new Set(), idsUsados = new Set(), extraProducto = {},
} = {}) {
  if (!nombre) return { ok: false, motivo: 'sin nombre: una tarjeta sin nombre no se puede pintar' };
  if (!(precio > 0)) return { ok: false, motivo: 'sin precio' };

  const raiz = slugFamilia(modelo || nombre) + (sufijo ? `-${sufijo}` : '');
  let modeloBase = raiz;
  for (let n = 2; tomados.has(modeloBase); n++) modeloBase = `${raiz}-${n}`;

  const cap = storage ?? gbDeTexto(especs.almacenamiento);
  const col = color ?? especs.color ?? null;
  const etiqueta = cap ? gbEtiqueta(cap) : (col || 'Única');

  let id = `${modeloBase}-1`;
  for (let n = 2; idsUsados.has(id); n++) id = `${modeloBase}-${n}`;

  const variante = {
    id,
    etiqueta,
    storage: cap ?? null,
    color: col,
    precio,
    precioML: linkML ? precio : null,
    linkML,
    mlId,
    estrellas: null,
    vendidos: null,
    ...(ofertas ? { ofertas } : {}),
  };
  const familia = {
    modeloBase,
    nombre,
    marca: marca || null,
    img: imagen || null,
    especs,
    _opcCapacidad: cap ? [etiqueta] : [],
    _opcColor: col ? [col] : [],
    variantes: [variante],
  };
  const producto = {
    id,
    nombre,
    marca: marca || null,
    mlId,
    linkML,
    linkAmz,
    precioML: linkML ? precio : null,
    precioAmz: null,
    precio,
    imagen: imagen || null,
    especs,
    activo: true,
    estrellas: null,
    resenas: null,
    ...(ofertas ? { ofertas } : {}),
    _modeloBase: modeloBase,
    ...extraProducto,
  };
  return { ok: true, familia, variante, producto };
}
