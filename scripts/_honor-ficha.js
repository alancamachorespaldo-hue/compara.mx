/**
 * _honor-ficha.js — LA REGLA ÚNICA para leer la FICHA OFICIAL de un producto en honor.com.
 *
 * POR QUÉ EXISTE. El feed de Awin da el nombre, el precio, la imagen y el EAN, y nada más:
 * `specifications` es marketing y `category_name` es basura (ver `importar-honor.mjs`). De ahí
 * que `_honor-especs.js` tenga que leer las características del NOMBRE, que es lo único
 * estructurado que trae. Eso alcanza en laptops y tablets, donde el nombre dice el procesador y
 * las pulgadas, pero NO en relojes ni audífonos: «HONOR Watch 2i Black» o «HONOR Earbuds 4» no
 * dicen nada, y esas 13 fichas salían en el sitio con «Especificaciones no disponibles».
 *
 * LO QUE SÍ HAY es la ficha oficial, que el feed entrega en `merchant_deep_link` y que la base
 * guarda en `_fichaHonor`. honor.com publica sus características por DOS caminos y hay que
 * conocer los dos, porque ningún producto está en los dos a la vez:
 *
 *   1. La página `…/spec/`, servida ya armada. Es la buena: trae pares etiqueta → valor
 *      («Pantalla · Tamaño = 12.1 pulgadas», «Batería · Capacidad = 8300 mAh») en un HTML
 *      regular (`<h3 class="…list-item-p1">` + `data-class="p2" data-value="…"`). La tienen los
 *      celulares, las tablets, los wearables de la línea HONOR y el audio de la línea HONOR.
 *   2. El JSON `…/jcr:content.specs.json`, que es de donde la página se pinta sola cuando la
 *      plantilla es la vieja («v2»): laptops y todo lo de HONOR CHOICE. Ahí no hay pares, hay
 *      bloques de texto por sección (`displayContent`, `sizeContent`, `networkContent`), una
 *      línea por dato, unas veces «Etiqueta: valor» y otras una frase suelta
 *      («Pantalla HONOR FullView de 15.6 pulgadas»).
 *
 * Las dos lecturas devuelven la MISMA forma —un objeto plano `'Sección · Etiqueta': 'valor'`—
 * para que el mapeo a las claves de `categorias.js` sea uno solo y no dos. Lo crudo se guarda en
 * el producto como `_honorFicha`, igual que `_mlAtributos` guarda lo crudo de Mercado Libre: el
 * día que una categoría quiera un dato que hoy no pinta, ya está bajado.
 *
 * NO SE DEDUCE NADA. Lo que la ficha no diga se queda vacío, que es la regla de `_honor-especs.js`
 * y la de `especs-por-id.mjs`: un hueco se ve en el Centro y se llena a mano, un dato inventado se
 * publica y nadie lo vuelve a mirar. Por eso un valor que no se puede normalizar con certeza
 * («Compatible», «Sí/No» donde la página espera pulgadas) no se escribe.
 */

/* ── lectura del HTML de `…/spec/` ──────────────────────────────────────────── */

const ENTIDADES = { quot: '"', '#34': '"', lt: '<', gt: '>', nbsp: ' ', '#39': "'", apos: "'", amp: '&' };
const desescapar = (s) => String(s ?? '').replace(/&(quot|#34|lt|gt|nbsp|#39|apos|amp);/g, (_, e) => ENTIDADES[e]);
const aTexto = (s) => desescapar(String(s ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/**
 * Pares etiqueta → valor de una página `…/spec/`. Las secciones son los `<h2>` del índice y las
 * etiquetas los `<h3>` de cada dato; el valor es el `data-value` de la primera línea `p2` que
 * cae entre esa etiqueta y la siguiente (las `p4` son notas al pie y no se leen). Se recorren
 * los dos en el ORDEN en que aparecen en el documento, porque una etiqueta sola no dice de qué
 * sección es y «Tipo» aparece en Pantalla y en Batería.
 */
export function leerSpecHtml(html) {
  const fuente = String(html ?? '');
  const marcas = [];
  for (const m of fuente.matchAll(/<h2[^>]*products-spec-component-title-text[^>]*>([\s\S]*?)<\/h2>/g)) {
    marcas.push({ tipo: 'seccion', i: m.index, texto: aTexto(m[1]) });
  }
  for (const m of fuente.matchAll(/<h3[^>]*list-item-p1[^>]*>([\s\S]*?)<\/h3>/g)) {
    marcas.push({ tipo: 'etiqueta', i: m.index, fin: m.index + m[0].length, texto: aTexto(m[1]) });
  }
  marcas.sort((a, b) => a.i - b.i);

  const out = {};
  let seccion = '';
  for (let k = 0; k < marcas.length; k++) {
    const m = marcas[k];
    if (m.tipo === 'seccion') { seccion = m.texto; continue; }
    const hasta = marcas[k + 1] ? marcas[k + 1].i : fuente.length;
    const trozo = fuente.slice(m.fin, hasta);
    const valores = [...trozo.matchAll(/data-class="p2"\s+data-value="([^"]*)"/g)].map((x) => aTexto(x[1])).filter(Boolean);
    if (valores.length && m.texto) out[`${seccion} · ${m.texto}`] = valores.join(' | ');
  }
  return out;
}

/* ── lectura del JSON `…/jcr:content.specs.json` ────────────────────────────── */

/* Los bloques de la plantilla vieja. El nombre de la clave NO dice de qué habla —`gpsContent`
   lleva los puertos USB de una laptop y la carga de unos audífonos—, así que el título real se
   toma del `…Title` de al lado y el nombre de la clave solo sirve de respaldo. */
const BLOQUES = [
  ['features', 'Características'], ['display', 'Pantalla'], ['size', 'Dimensiones'],
  ['camera', 'Cámara'], ['network', 'Red'], ['gps', 'Posicionamiento'],
  ['connectivity', 'Conectividad'], ['wireless', 'Inalámbrico'], ['battery', 'Batería'],
  ['audio', 'Audio'], ['sensor', 'Sensor'], ['processor', 'Procesador'], ['storage', 'Almacenamiento'],
];

export function leerSpecJson(json) {
  const d = (json && json.detailMode) || {};
  const out = {};
  for (const [clave, porDefecto] of BLOQUES) {
    const cuerpo = d[`${clave}Content`];
    if (typeof cuerpo !== 'string' || !cuerpo.trim()) continue;
    const seccion = aTexto(d[`${clave}Title`]) || porDefecto;
    const lineas = aTexto(cuerpo.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|h\d|li)>/gi, '\n'))
      .split('\n').map((l) => l.trim()).filter(Boolean);
    /* `aTexto` aplasta los saltos, así que se parte ANTES de limpiar las etiquetas. */
    const crudas = String(cuerpo).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|h\d|li)>/gi, '\n')
      .split('\n').map((l) => aTexto(l)).filter(Boolean);
    const usar = crudas.length >= lineas.length ? crudas : lineas;
    let suelta = 0;
    for (const linea of usar) {
      const m = linea.match(/^([^:]{2,60}):\s*(.+)$/);
      if (m) out[`${seccion} · ${m[1].trim()}`] = m[2].trim();
      else out[`${seccion} · (${++suelta})`] = linea;
    }
  }
  /* `ksp` es el titular de la ficha («Pantalla AMOLED de 1.85 pulgadas | Llamada por Bluetooth»).
     En HONOR CHOICE es LO ÚNICO que hay, así que viaja como una entrada más y el mapeo decide. */
  if (typeof d.ksp === 'string' && d.ksp.trim()) out['Resumen · ksp'] = aTexto(d.ksp);
  if (typeof d.productName === 'string' && d.productName.trim()) out['Resumen · Nombre oficial'] = aTexto(d.productName);
  return out;
}

/* ── normalizadores ─────────────────────────────────────────────────────────── */

const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Clave de comparación de una etiqueta: sin acentos, sin signos, minúsculas. */
export const normEtiqueta = (s) => sinAcentos(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** '12.1 pulgadas' · '6,79 inch' · 'Pantalla HONOR FullView de 15.6 pulgadas' → 15.6 */
export function pulgadasDe(valor) {
  const t = sinAcentos(valor);
  const m = t.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:pulgadas?|inch(?:es)?|["“”'′″])/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  return n >= 0.5 && n <= 20 ? n : null;
}

/** '8300 mAh (valor típico)' → '8300 mAh'. Devuelve null si no hay un número con mAh. */
export function mahDe(valor) {
  /* El separador de millares va primero y con cuidado: «7,250mAh» sin quitarlo deja que el
     número leído sea 250, que es lo que publicó el HONOR Pad X9 hasta que se vio. */
  const limpio = String(valor ?? '').replace(/(?<=\d)[.,](?=\d{3}(?!\d))/g, '');
  const m = limpio.match(/(\d{3,6})\s*mAh/i);
  return m ? `${m[1]} mAh` : null;
}

/** '256 GB' · 'PCIe NVME SSD 256GB' · '1 TB' → { gb, texto }. */
export function capacidadDe(valor) {
  const m = String(valor ?? '').match(/(\d+(?:\.\d+)?)\s*(TB|GB)\b/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const gb = /tb/i.test(m[2]) ? n * 1024 : n;
  return { gb, texto: gb >= 1024 ? `${gb / 1024} TB` : `${gb} GB` };
}

/** 'Plataforma móvil Snapdragon® 6 Gen 1' → 'Snapdragon 6 Gen 1'. Lo que no se reconoce, null. */
export function chipDe(valor) {
  /* Los selectores de variante (U+FE0F) van pegados al ® y NO son espacio en blanco, así que
     «Snapdragon®️ 8 Elite Gen 5» dejaba un carácter entre la marca y el número y no casaba nada.
     Por eso se quitan aquí, con los símbolos de marca. */
  const n = String(valor ?? '').replace(/[®™©︎️]/g, ' ').replace(/\s+/g, ' ').trim();
  let m = n.match(/\bSnapdragon\s+(\d+\s*(?:Elite\s*)?Gen\s*\d+|\d+\s*Elite|\d+\s*Plus|\d+[A-Z]?)/i);
  if (m) return `Snapdragon ${m[1].replace(/\s+/g, ' ').trim()}`;
  m = n.match(/\b(Dimensity|Helio|Kirin|Exynos|Unisoc)\s+([A-Z]?\d+[A-Z]?(?:\s*(?:Ultimate|Ultra))?)/i);
  if (m) return `${m[1]} ${m[2]}`;
  m = n.match(/\bIntel\s+Core\s+(i[3579])\s*-\s*(\w+)/i);
  if (m) return `Intel Core ${m[1].toLowerCase()}-${m[2]}`;
  m = n.match(/\bAMD\s+Ryzen\s+([3579])\s+(\w+)/i);
  if (m) return `AMD Ryzen ${m[1]} ${m[2]}`;
  return null;
}

/**
 * Los megapíxeles de la cámara PRINCIPAL. Una línea de honor.com enumera todo el módulo
 * («Cámara principal gran angular de 50 MP … Cámara telefoto de 200 MP»), así que quedarse con
 * la cifra MAYOR anunciaría el teleobjetivo como si fuera la cámara del teléfono: el Magic7 Pro
 * salía con «200 MP». Se toma la primera cifra que va después de la palabra «principal» y, si la
 * línea no la dice, la primera de todas, que es el orden en que honor.com las escribe.
 */
export function mpDe(valor) {
  const t = String(valor ?? '');
  const desde = (txt) => {
    /* La «P» de «MP» a veces falta: el X7c dice «Cámara principal de 108 M (f1.75)» y, al exigirla,
       la única cifra que casaba era la de la cámara de profundidad de 2 MP — y eso es lo que se
       habría publicado como cámara del teléfono. Se acepta una «M» suelta (no seguida de letra). */
    const m = txt.match(/(\d{1,3})\s*(?:MP|Mpx|megap[íi]xel\w*|M(?![a-záéíóú]))/i);
    return m ? `${m[1]} MP` : null;
  };
  const i = sinAcentos(t).toLowerCase().indexOf('principal');
  return (i >= 0 ? desde(t.slice(i)) : null) ?? desde(t);
}

/** '120 Hz' dentro de cualquier frase. */
export function hzDe(valor) {
  const m = String(valor ?? '').match(/(\d{2,3})\s*Hz/i);
  return m ? `${m[1]} Hz` : null;
}

/** '2560*1600' · '1920 x 1080' · '2640*1200 píxeles' → '2560 x 1600'. */
export function resolucionDe(valor) {
  const m = String(valor ?? '').replace(/[.,](?=\d{3}\b)/g, '').match(/(\d{3,5})\s*[x*×]\s*(\d{3,5})/i);
  return m ? `${m[1]} x ${m[2]}` : null;
}

/** Un valor de sí-o-no de honor.com → 'Sí' | 'No' | null. */
export function siNoDe(valor) {
  const t = normEtiqueta(valor);
  if (!t) return null;
  if (/^(si|yes|compatible|admite|soportado|support(ed)?|true)\b/.test(t)) return 'Sí';
  if (/^(no|not supported|no compatible|ninguno|none|false)\b/.test(t)) return 'No';
  return null;
}

/** 'MagicOS 9.0 (Android 15)' → 'Android'. 'Windows 11 Home' → 'Windows 11 Home'. */
export function soDe(valor) {
  const t = String(valor ?? '');
  if (/windows/i.test(t)) { const m = t.match(/Windows\s*\d+(?:\s+\w+)?/i); return m ? m[0] : 'Windows'; }
  if (/android/i.test(t) || /magicos/i.test(t)) return 'Android';
  if (/harmonyos/i.test(t)) return 'HarmonyOS';
  return null;
}

/* ── de la ficha de honor.com a las claves de `categorias.js` ───────────────── */

/**
 * EL MAPEO, categoría por categoría. Cada entrada dice qué ETIQUETAS de la ficha valen para una
 * clave y cómo se convierte el valor al formato que ya tiene esa categoría en la base (que no es
 * el mismo en todas: la pantalla es '12.1 "' en tablets y '6.7"' en celulares).
 *
 * TRES COSAS QUE NO SE MAPEAN, Y POR QUÉ:
 *
 * · RAM, CAPACIDAD y PROCESADOR de laptops y tablets. La ficha de honor.com es del MODELO, no de
 *   nuestro SKU, y a veces es de una revisión vieja: la página de la MagicBook 15 anuncia «AMD
 *   Ryzen 5 3500U / 8GB» y el producto que vendemos es el «Ryzen 5 5500U / 16+512GB». El nombre
 *   del feed sí es del SKU, así que esos tres datos se siguen leyendo del nombre con
 *   `_honor-especs.js` y la ficha no los toca. En tablets el procesador sí entra, porque ahí la
 *   variante es capacidad/color y el chip es del modelo.
 * · `formato` de audífonos (In-ear / On-ear / Over-ear). Es el vocabulario CERRADO del filtro de
 *   la página y la ficha no lo dice con esas palabras; deducirlo de «Earbuds» metería los de
 *   oído abierto en In-ear, que es justo lo contrario de lo que son.
 * · Cualquier «Sí» por ausencia. Que la ficha no mencione NFC no significa que no lo tenga, así
 *   que de un dato que falta no sale un 'No'.
 */
const MAPA = {
  tecnologia_smartwatches: [
    { clave: 'pantalla', etiquetas: ['tamano', 'tamano de la pantalla'], desde: (v) => (pulgadasDe(v) ? `${pulgadasDe(v)} "` : null) },
    { clave: 'pantalla', etiquetas: ['ksp'], desde: (v) => (pulgadasDe(v) ? `${pulgadasDe(v)} "` : null) },
    { clave: 'gps', etiquetas: ['gps', 'posicionamiento'], desde: (v) => (/\bgps\b/i.test(v) ? 'Sí' : null) },
    { clave: 'nfc', etiquetas: ['nfc'], desde: (v) => siNoDe(v) },
    { clave: 'bateria', etiquetas: ['duracion de la bateria', 'vida util de la bateria', 'tiempo de uso'], desde: (v) => duracionDe(v) },
  ],
  tecnologia_audifonos: [
    { clave: 'bateria', etiquetas: ['tiempo de uso', 'duracion de la bateria'], desde: (v) => duracionDe(v) },
    { clave: 'inalambrico', etiquetas: ['compatible con bluetooth', 'bluetooth'], desde: (v) => (/bluetooth/i.test(v) ? 'Sí' : null) },
    { clave: 'cargaInalambrica', etiquetas: ['carga'], desde: (v) => (/carga\s+inal[áa]mbrica|wireless charg/i.test(v) ? 'Sí' : null) },
    /* La cancelación de ruido casi nunca es una etiqueta suya: aparece dicha en otra
       («Active Noise Cancellation» entre las características, «ANC activada» en la autonomía).
       Por eso esta regla mira el texto ENTERO de la ficha, y solo para decir que sí: que no se
       mencione no prueba que no la tenga, así que de aquí nunca sale un 'No'. */
    { clave: 'cancelacionRuido', enTexto: /cancelaci[óo]n\s+(?:activa\s+)?de\s+ruido|active\s+noise\s+cancell|\bANC\b/i, valor: 'Sí' },
    { clave: 'microfono', enTexto: /micr[óo]fono|microphone/i, valor: 'Sí' },
  ],
  tecnologia_tablets: [
    { clave: 'pantalla', etiquetas: ['tamano'], desde: (v) => (pulgadasDe(v) ? `${pulgadasDe(v)} "` : null) },
    { clave: 'resolucionPantalla', etiquetas: ['resolucion'], desde: (v) => (resolucionDe(v) ? resolucionDe(v).replace(/^(\d+) x (\d+)$/, '$1 px x $2 px') : null) },
    { clave: 'procesador', etiquetas: ['modelo de cpu'], desde: (v) => chipDe(v) },
    { clave: 'bateria', etiquetas: ['capacidad de bateria', 'capacidad'], desde: (v) => mahDe(v) },
    { clave: 'camaraTrasera', busca: (e) => /^camara (trasera|posterior)/.test(e), desde: (v) => mpDe(v) },
    { clave: 'camaraFrontal', busca: (e) => /^camara frontal/.test(e), desde: (v) => mpDe(v) },
  ],
  celulares_android: [
    { clave: 'pantalla', etiquetas: ['tamano'], desde: (v) => (pulgadasDe(v) ? `${pulgadasDe(v)}"` : null) },
    { clave: 'hz', etiquetas: ['frecuencia de actualizacion', 'tasa de refresco'], desde: (v) => hzDe(v) },
    { clave: 'chip', etiquetas: ['modelo de cpu'], desde: (v) => chipDe(v) },
    /* El nombre de la etiqueta cambia de una ficha a otra («Cámara trasera», «Cámara posterior
       dual», «Cámara principal»), así que aquí vale CUALQUIER etiqueta que empiece por «cámara»
       dentro de la sección de la cámara trasera. */
    { clave: 'cam', busca: (e, s2) => /^camara/.test(e) && /trasera|posterior/.test(`${e} ${s2}`), desde: (v) => mpDe(v) },
    { clave: 'camPrincipal', busca: (e, s2) => /^camara/.test(e) && /trasera|posterior/.test(`${e} ${s2}`), desde: (v) => mpDe(v) },
    { clave: 'bateria', etiquetas: ['capacidad'], desde: (v) => mahDe(v) },
    { clave: 'nfc', etiquetas: ['nfc'], desde: (v) => (String(v).trim() ? 'Sí' : null) },
    { clave: 'so', etiquetas: ['sistema operativo'], desde: (v) => soDe(v) },
  ],
  laptops: [
    { clave: 'resolucion', etiquetas: ['resolucion'], desde: (v) => (resolucionDe(v) ? resolucionDe(v).replace(' x ', '×') : null) },
    { clave: 'peso', etiquetas: ['peso'], desde: (v) => pesoDe(v) },
  ],
};

/** '9 horas' · '18 días' · '502 h' dentro de una frase → '9 h' / '18 días'. */
export function duracionDe(valor) {
  const t = sinAcentos(valor).toLowerCase();
  let m = t.match(/(\d+(?:[.,]\d+)?)\s*(horas?|hrs?|\bh\b)/);
  if (m) return `${parseFloat(m[1].replace(',', '.'))} h`;
  m = t.match(/(\d+(?:[.,]\d+)?)\s*dias?/);
  if (m) return `${parseFloat(m[1].replace(',', '.'))} días`;
  return null;
}

/** 'Alrededor de 1.56kg *1' · '1,53 kg' → '1.56 kg'. */
export function pesoDe(valor) {
  const m = sinAcentos(valor).match(/(\d+(?:[.,]\d+)?)\s*kg/i);
  if (m) return `${parseFloat(m[1].replace(',', '.'))} kg`;
  const g = sinAcentos(valor).match(/(\d{3,4})\s*g\b/i);
  return g ? `${(+g[1] / 1000).toFixed(2)} kg` : null;
}

/**
 * Las características de una ficha ya traducidas a las claves de su categoría. Solo devuelve lo
 * que se pudo normalizar con certeza; una etiqueta que no está, o un valor que el normalizador no
 * entiende, no deja nada. Gana la PRIMERA regla de la clave que dé valor, que es por lo que las
 * reglas están en orden de confianza (la etiqueta propia antes que el titular `ksp`).
 */
export function especsDeFicha(atributos, categoria) {
  const reglas = MAPA[categoria];
  if (!reglas || !atributos) return {};
  /* La etiqueta viaja como 'Sección · Etiqueta'; se compara solo la etiqueta, normalizada. */
  const porEtiqueta = new Map();
  const filas = [];
  for (const [k, v] of Object.entries(atributos)) {
    const partes = String(k).split('·');
    const etiqueta = normEtiqueta(partes.pop());
    filas.push({ etiqueta, seccion: normEtiqueta(partes.join(' ')), valor: v });
    if (!porEtiqueta.has(etiqueta)) porEtiqueta.set(etiqueta, v);
    /* Las líneas sueltas de la plantilla vieja no tienen etiqueta propia («Bluetooth · (1)»):
       ahí la etiqueta es el TÍTULO de la sección, que es lo que el bloque está diciendo. */
    if (/^\d+$/.test(etiqueta) && partes.length) {
      const seccion = normEtiqueta(partes.join(' '));
      porEtiqueta.set(seccion, [porEtiqueta.get(seccion), v].filter(Boolean).join(' · '));
    }
  }
  const textoEntero = Object.values(atributos).join(' \n ');
  const out = {};
  for (const r of reglas) {
    if (out[r.clave] != null) continue;
    if (r.enTexto) { if (r.enTexto.test(textoEntero)) out[r.clave] = r.valor; continue; }
    if (r.busca) {
      for (const f of filas) {
        if (!r.busca(f.etiqueta, f.seccion)) continue;
        const valor = r.desde(f.valor);
        if (valor != null && String(valor).trim() !== '') { out[r.clave] = valor; break; }
      }
      continue;
    }
    for (const e of r.etiquetas) {
      const crudo = porEtiqueta.get(normEtiqueta(e));
      if (crudo == null) continue;
      const valor = r.desde(crudo);
      if (valor != null && String(valor).trim() !== '') { out[r.clave] = valor; break; }
    }
  }
  return out;
}

/** Las categorías que este lector sabe mapear hoy. */
export const categoriasConMapa = () => Object.keys(MAPA);

/**
 * Lo que una FAMILIA de `/celulares/android/` necesita, sacado de la ficha oficial, en la forma
 * que pide `crearFamiliaAndroid` de `_familias-alta.js`: `{especs, mlAtributos}`.
 *
 * Por qué existe: hasta dic-2026 el alta de HONOR no creaba familias de Android «porque el feed de
 * Awin no trae chip, pantalla ni cámara». Eso era cierto del FEED, no de HONOR: su ficha oficial
 * los trae todos, así que lo que bloqueaba el alta de 54 celulares era la fuente, no el dato.
 * `crearFamiliaAndroid` lee la batería y el NFC de los nombres de atributo de Mercado Libre, así
 * que aquí se le entregan con esos nombres —es su idioma— en vez de duplicar su lógica.
 *
 * Devuelve null si la ficha no da NI chip NI pantalla: una familia así saldría medio vacía y la
 * página la pintaría igual que a las curadas, que es justo lo que la regla de la casa evita.
 */
export function camposFamiliaDeFicha(atributos) {
  const especs = especsDeFicha(atributos, 'celulares_android');
  if (especs.chip == null && especs.pantalla == null) return null;
  return {
    especs,
    mlAtributos: {
      'Capacidad de la batería': especs.bateria ?? null,
      'Con NFC': especs.nfc ?? null,
    },
  };
}
