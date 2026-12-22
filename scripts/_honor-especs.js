/**
 * _honor-especs.js — LA REGLA ÚNICA para leer las características de un producto de HONOR a
 * partir de su NOMBRE, que es casi todo lo que da el feed de Awin.
 *
 * POR QUÉ EXISTE. El feed de HONOR trae `product_name`, precio, imagen, EAN y poco más: la
 * columna `specifications` es texto de marketing y `category_name` es basura (ver la cabecera de
 * `importar-honor.mjs`). Hasta dic-2026 solo se leían RAM, almacenamiento y color, así que las
 * 11 tablets y las 5 laptops de HONOR salían en el sitio con dos o tres datos y «Sin dato» en
 * todo lo demás —pantalla, procesador, sistema— aunque el nombre los dijera en voz alta:
 *
 *   «HONOR MagicBook X 15 Intel® Core™ i3-10110U/Windows 10 Home/8GB + 256GB/15.6 pulgadas/Gris»
 *   «HONOR Pad X9, 2K de 11,5 pulgadas y120Hz, 13GB(8+5)+128GB,Wi-Fi,Gris espacial, cover inbox»
 *
 * Las claves que devuelve son las de cada categoría en `categorias.js` (`descubrir.mapa`), con el
 * MISMO formato que ya tiene la base: `pantalla` es '15.6 "', `bateria` es '6600 mAh', `so` es
 * 'Windows 11 Home'. Lo que no se puede leer con certeza NO se escribe: un hueco se ve en el
 * Centro y se llena a mano, un dato inventado se publica y nadie lo vuelve a mirar. Por eso aquí
 * no se deduce el sistema operativo de una tablet HONOR («son Android, ¿no?»): el feed no lo dice.
 *
 * La usan `importar-honor.mjs` (al traer el feed a la bandeja), `aplicar-honor.mjs` (al publicar)
 * y `honor-especs.mjs` (para completar lo que ya está publicado sin pisar nada).
 */

/* ── RAM física / RAM virtual / capacidad ────────────────────────────────────
   El feed no las trae en columnas: van dentro del nombre, y cada ficha lo escribe distinto.
   Dos trampas, las dos encontradas en dic-2026 con productos publicados:
     · el paréntesis de la RAM virtual cae a los dos lados del «GB» («16GB(8+8)+256GB» en
       celulares, «16(8+8)GB+256GB» en el HONOR Pad 9), y con una sola de las dos formas el Pad 9
       se quedó sin RAM;
     · la «B» final a veces falta («HONOR Pad X7 … 4GB+128G»), y eso dejó al Pad X7 publicado con
       «almacenamiento: 4 GB», que es su RAM. */
export function memoriaDe(nombre) {
  const n = String(nombre ?? '');
  let m = n.match(/(\d+)\s*GB\s*\(\s*(\d+)\s*\+\s*(\d+)\s*\)\s*\+\s*(\d+)\s*GB/i)
    || n.match(/(\d+)\s*\(\s*(\d+)\s*\+\s*(\d+)\s*\)\s*GB\s*\+\s*(\d+)\s*GB/i);
  if (m) return { ram: +m[2], ramVirtual: +m[3], almacenamiento: +m[4] };
  m = n.match(/(\d+)\s*(?:GB)?\s*\+\s*(\d+)\s*GB?\b/i);
  if (m) return { ram: +m[1], ramVirtual: null, almacenamiento: +m[2] };
  return { ram: null, ramVirtual: null, almacenamiento: null };
}

const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/* ── pantalla ────────────────────────────────────────────────────────────────
   «15.6 pulgadas», «11,5 pulgadas», «11.0 inch», «13.0 pulgadas». Siempre con la unidad escrita:
   un número suelto en el nombre de HONOR es casi siempre la RAM o los GB. Sale en el formato de
   la base: '15.6 "'. */
export function pantallaDe(nombre) {
  const t = sinAcentos(nombre);
  /* Los celulares viejos del feed la escriben sin unidad, pegada al nombre de la pantalla de la
     casa: «6.67 “HONOR FullView screen», «6.71 HONOR Full View screen». Ahí la referencia es
     «HONOR …View screen», no un «pulgadas» que no aparece. */
  let m = t.match(/(\d{1,2}[.,]\d{1,2})\s*["“”'′″]?\s*HONOR\s*Full\s*View\s*screen/i)
    || t.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:pulgadas?|inch(?:es)?|["“”′″])/i);
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  return n >= 4 && n <= 20 ? `${n} "` : null;
}

/* ── procesador (laptops y celulares) ────────────────────────────────────────
   «Intel® Core™ i3-10110U» · «AMD Ryzen™ 5 5500U» · «Snapdragon 778G» · «Snapdragon 8 Gen 1».
   Se limpian los símbolos de marca registrada, que en el nombre vienen pegados. */
export function procesadorDe(nombre) {
  const n = String(nombre ?? '').replace(/[®™©]/g, ' ').replace(/\s+/g, ' ');
  let m = n.match(/\bIntel\s+Core\s+(i[3579])\s*-\s*(\w+)/i);
  if (m) return `Intel Core ${m[1].toLowerCase()}-${m[2]}`;
  m = n.match(/\bAMD\s+Ryzen\s+([3579])\s+(\w+)/i);
  if (m) return `AMD Ryzen ${m[1]} ${m[2]}`;
  m = n.match(/\bSnapdragon\s+(\d+\s*Gen\s*\d+|\d+\s*Plus|\d+[A-Z]?)/i);
  if (m) return `Snapdragon ${m[1].replace(/\s+/g, ' ').trim()}`;
  m = n.match(/\b(Dimensity|Helio|Kirin)\s+([A-Z]?\d+[A-Z]?)/i);
  if (m) return `${m[1]} ${m[2]}`;
  return null;
}

/** 'Intel' | 'AMD' | 'Qualcomm' — la marca del chip, que laptops guarda aparte. */
export function marcaProcesadorDe(nombre) {
  const p = procesadorDe(nombre);
  if (!p) return null;
  if (/^Intel/i.test(p)) return 'Intel';
  if (/^AMD/i.test(p)) return 'AMD';
  if (/^Snapdragon/i.test(p)) return 'Qualcomm';
  return null;
}

/** «Windows 11 Home» · «Windows 10 Home». Solo lo que el nombre dice. */
export function soDe(nombre) {
  const m = String(nombre ?? '').match(/\bWindows\s*(\d{1,2})\s*(Home|Pro(?:fessional)?)?\b/i);
  if (!m) return null;
  return `Windows ${m[1]}${m[2] ? ' ' + (/^pro/i.test(m[2]) ? 'Pro' : 'Home') : ''}`;
}

/** «6600mAh» · «5200 mAh» · «8800mah» → '6600 mAh'. */
export function bateriaDe(nombre) {
  const m = String(nombre ?? '').match(/(\d{3,5})\s*mAh\b/i);
  return m ? `${m[1]} mAh` : null;
}

/** «14 días de duración de batería» (relojes) → '14 días'. */
export function bateriaDiasDe(nombre) {
  const m = sinAcentos(nombre).match(/(\d{1,2})\s*dias\b/i);
  return m ? `${m[1]} días` : null;
}

/** «Cámara de 108MP» · «108 MP» → '108 MP'. Solo con la unidad pegada, para no leer una RAM. */
export function camaraDe(nombre) {
  const m = sinAcentos(nombre).match(/(\d{2,3})\s*MP\b/i);
  return m ? `${m[1]} MP` : null;
}

/** «120Hz» · «y120Hz» → '120 Hz'. */
export function hzDe(nombre) {
  const m = String(nombre ?? '').match(/(\d{2,3})\s*Hz\b/i);
  return m ? `${m[1]} Hz` : null;
}

/* ── accesorios incluidos (tablets) ──────────────────────────────────────────
   El feed los escribe en inglés y pegados al final: «keyboard inbox», «cover inbox», «US Charger».
   La página los pinta como texto libre («Pluma Teclado», «Funda, Lápiz»), así que se traducen a
   ese vocabulario. «US Charger» NO entra: es el enchufe de la caja, no un accesorio de uso. */
export function accesoriosDe(nombre) {
  const n = sinAcentos(nombre).toLowerCase();
  const out = [];
  if (/\b(keyboard|teclado)\b/.test(n)) out.push('Teclado');
  if (/\b(cover|funda|case)\b/.test(n)) out.push('Funda');
  if (/\b(pen|stylus|pluma|lapiz|magic\s*pencil)\b/.test(n)) out.push('Lápiz');
  if (/\b(mouse|raton)\b/.test(n)) out.push('Ratón');
  return out.length ? out.join(', ') : null;
}

/**
 * Las características que se pueden leer del nombre para la CATEGORÍA dada, con las claves y el
 * formato de `categorias.js`. Devuelve solo lo que se pudo leer: una clave ausente es «no se
 * sabe», nunca un null que pise un dato puesto a mano.
 */
export function especsDeNombre(nombre, categoria) {
  const e = {};
  const poner = (k, v) => { if (v != null && String(v).trim() !== '') e[k] = v; };
  /* RAM y capacidad también viajan aquí: son las dos que el alta ya escribía por su cuenta, pero
     el repaso de lo publicado las necesita (el HONOR Pad 9 se quedó sin RAM porque su nombre pone
     el paréntesis donde no se esperaba). Con el mismo formato de la base: «8 GB», «1 TB». */
  const mem = memoriaDe(nombre);
  const cap = n => (n >= 1024 ? `${n / 1024} TB` : `${n} GB`);
  if (['tecnologia_tablets', 'laptops', 'celulares_android'].includes(categoria)) {
    if (mem.ram) poner('ram', cap(mem.ram));
    if (mem.almacenamiento) poner('almacenamiento', cap(mem.almacenamiento));
  }

  switch (categoria) {
    case 'tecnologia_tablets':
      poner('pantalla', pantallaDe(nombre));
      poner('procesador', procesadorDe(nombre));
      poner('accesorios', accesoriosDe(nombre));
      break;
    case 'laptops':
      poner('procesador', procesadorDe(nombre));
      poner('marcaProcesador', marcaProcesadorDe(nombre));
      poner('so', soDe(nombre));
      poner('pantalla', pantallaDe(nombre));
      break;
    case 'celulares_android':
      poner('chip', procesadorDe(nombre));
      poner('pantalla', pantallaDe(nombre));
      poner('camPrincipal', camaraDe(nombre));
      poner('bateria', bateriaDe(nombre));
      poner('hz', hzDe(nombre));
      break;
    case 'tecnologia_smartwatches':
      poner('pantalla', pantallaDe(nombre));
      poner('bateria', bateriaDiasDe(nombre));
      break;
    default:
      break;
  }
  return e;
}
