/**
 * _redes-tarjeta.js — LA PLANTILLA de la imagen de una publicación de ofertas.
 *
 * Devuelve una página HTML de 1080×1350 que un Chrome sin ventana fotografía
 * (`generar-redes-imagen.mjs`). No es un dibujo: es una maqueta rellenada con los
 * datos de verdad, y esa es justo la razón de hacerlo así en vez de pedirle la
 * imagen a un modelo. Un modelo de imagen NO escribe bien los números —«$864» sale
 * «$8G4» cada tantas veces— y un precio equivocado en un anuncio de afiliado es el
 * peor error que podemos cometer: nadie lo descubre hasta que alguien hace clic y
 * ve otra cosa. Aquí la cifra es la misma que la de la base, carácter por carácter,
 * y la foto es la del producto, no una recreación.
 *
 * El diseño es el maquetado que Alan aprobó el 23-dic-2026. Para cambiarlo se toca
 * aquí y en ningún otro sitio.
 *
 * Medidas: 1080×1350 (4:5), el tope vertical que acepta Instagram.
 */

const VERDE = '#006847';
const VERDE_OSC = '#0B3B2A';
const VERDE_SUAVE = '#E7F2EC';
const VERDE_CHIP = '#B9DCC8';
const ROJO = '#C8102E';
const ML = '#FFE600';
const TINTA = '#15201B';
const GRIS = '#6B7A74';
const GRIS_CAJA = '#F2F4F3';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pesos = (n) => '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 0 });

/* Las claves de `especs` son cortas y de casa (`capacidad`, `tazas`, `hz`); aquí se
   dicen como las diría una persona. Lo que no esté en la tabla se escribe tal cual
   con la primera en mayúscula: es preferible un «Tecnologia» sin acento a inventar
   una etiqueta que no corresponda al dato. */
const ETIQUETA = {
  capacidad: 'de capacidad', capacidadL: 'de capacidad', capacidadTotal: 'de capacidad',
  contenidoGramos: 'de contenido', porciones: 'porciones', tazas: 'tazas',
  potencia: 'de potencia', watts: 'W de potencia', voltaje: 'de voltaje',
  pantalla: 'de pantalla', pulgadas: 'pulgadas', resolucion: 'de resolución',
  hz: 'de refresco', panel: 'de panel', chip: 'de procesador', procesador: 'de procesador',
  ram: 'de RAM', almacenamiento: 'de almacenamiento', memoria: 'de memoria',
  bateria: 'de batería', bateriaMah: 'mAh de batería', autonomia: 'de autonomía',
  peso: 'de peso', material: 'de material', velocidades: 'velocidades',
  programable: 'programable', temporizador: 'con temporizador',
  cam: 'de cámara', camPrincipal: 'de cámara', so: 'de sistema', os: 'de sistema',
  tipo: 'de tipo', formato: 'de formato', color: 'en color', garantia: 'de garantía',
  filtro: 'de filtro', presion: 'de presión', proteinaPct: 'de proteína',
  proteinaPorPorcion: 'de proteína por porción', edad: 'de edad',
  gramosPorPorcion: 'por porción', costoPorPorcion: 'por porción', porciones: 'porciones',
  molienda: 'de molienda', sabor: 'de sabor', talla: 'de talla',
};

/* La base guarda muchos números SIN su unidad, porque cada página sabe la suya
   (`peso: 7.5` son kilos en croquetas; `proteinaPct: 31` es un porcentaje). Aquí se
   le pone la unidad a las que conocemos, y la que no conocemos NO SE PINTA: una
   fila que dice «31» a secas no informa de nada, y adivinar la unidad sería peor. */
const UNIDAD = {
  peso: 'kg', proteinaPct: '%', proteinaPorPorcion: 'g', contenidoGramos: 'g',
  bateriaMah: 'mAh', hz: 'Hz', pantalla: '"', pulgadas: '"', ram: 'GB',
  almacenamiento: 'GB', storage: 'GB', capacidadL: 'L', capacidadTotal: 'L',
  potencia: 'W', watts: 'W', cam: 'MP', camPrincipal: 'MP', zoom: 'x',
};
const PEGADA = new Set(['%', '"', 'x']);   // van sin espacio: 31%, 6.3", 16x

/* Algunas etiquetas van DELANTE del valor, porque detrás no se dicen: «Adulto de
   etapa» no lo diría nadie, «Etapa Adulto» sí. */
const ETIQUETA_PRE = {
  etapa: 'Etapa', raza: 'Raza', sabor: 'Sabor', color: 'Color', material: 'Material',
  tipo: 'Tipo', formato: 'Formato', panel: 'Panel', tecnologia: 'Tecnología',
  so: 'Sistema', os: 'Sistema', procesador: 'Procesador', chip: 'Procesador',
};

/* Un icono por concepto. No hace falta uno por clave: la gracia es que la fila se
   lea de un vistazo, no acertar con el dibujo. Lo que no encaje lleva la paloma. */
const ICONOS = {
  gota: '<path d="M12 3.2c3.3 3.6 5.6 6.8 5.6 9.6a5.6 5.6 0 1 1-11.2 0c0-2.8 2.3-6 5.6-9.6z"/>',
  taza: '<path d="M4.5 7.5h11v5.5a5.5 5.5 0 0 1-11 0z"/><path d="M15.5 9h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M4 20h12"/>',
  rayo: '<path d="M13.5 2.5 5 13.2h5.3L9.8 21.5l8.7-10.7h-5.4z"/>',
  pantalla: '<rect x="2.5" y="4.5" width="19" height="12.5" rx="2"/><path d="M8.5 20.5h7"/>',
  chip: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><path d="M10 3v3.5M14 3v3.5M10 17.5V21M14 17.5V21M3 10h3.5M3 14h3.5M17.5 10H21M17.5 14H21"/>',
  bateria: '<rect x="2.5" y="7" width="15" height="10" rx="2.5"/><path d="M20.5 10.5v3"/>',
  reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.4 2"/>',
  engrane: '<circle cx="12" cy="12" r="3.4"/><path d="M12 2.3 13.8 4.4c.7.2 1.3.4 1.9.8l2.6-.8 1.9 3.2-2 1.8c.1.6.1 1.3 0 2l2 1.8-1.9 3.2-2.6-.8c-.6.4-1.2.6-1.9.8L12 21.7l-1.8-2.1c-.7-.2-1.3-.4-1.9-.8l-2.6.8-1.9-3.2 2-1.8a7.4 7.4 0 0 1 0-2l-2-1.8 1.9-3.2 2.6.8c.6-.4 1.2-.6 1.9-.8L12 2.3z"/>',
  hoja: '<path d="M20 4C9.5 4 4.5 9 4.5 15.5c0 1.6.4 3 1 4"/><path d="M5.5 19.5C6.5 13 11 9 20 4c0 11-5 16-12 15.5z"/>',
  pesa: '<rect x="2.5" y="9.5" width="3" height="5" rx="1"/><rect x="18.5" y="9.5" width="3" height="5" rx="1"/><rect x="6.5" y="6.5" width="3.5" height="11" rx="1.2"/><rect x="14" y="6.5" width="3.5" height="11" rx="1.2"/><path d="M10 12h4"/>',
  paloma: '<path d="M4.5 12.3 9.6 17.4 19.5 6.8"/>',
};
const ICONO_DE = (k) => {
  const s = k.toLowerCase();
  if (/capac|contenid|litr|volum/.test(s)) return 'gota';
  if (/taza|porcion|jarra/.test(s)) return 'taza';
  if (/potenc|watt|voltaj|energ/.test(s)) return 'rayo';
  if (/pantalla|pulgad|resolu|panel|hz/.test(s)) return 'pantalla';
  if (/chip|proces|ram|memoria|almacen/.test(s)) return 'chip';
  if (/bater|autonom|dura/.test(s)) return 'bateria';
  if (/program|temporiz|tiempo|hora/.test(s)) return 'reloj';
  if (/materi|ecolog|natur/.test(s)) return 'hoja';
  if (/peso|kg|gram/.test(s)) return 'pesa';
  if (/tipo|tecnolog|modo|sistem|formato|velocid/.test(s)) return 'engrane';
  return 'paloma';
};

/**
 * Hasta tres características, de las `especs` del producto.
 * Lo que vale 'No' NO entra: anunciar como característica algo que el producto no
 * tiene es justo lo contrario de informar («Programable: No» en una tarjeta de
 * oferta se lee como una pega, y además ocupa el sitio de un dato de verdad).
 */
const sinAcentos = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/* Lo que IDENTIFICA al producto no es una característica suya: el modelo, la línea
   y el SKU no le dicen nada a nadie. La tele TCL traía «Q5K», «65Q5K» y «65Q5K» —
   tres filas, dos repetidas— en vez de las 65 pulgadas y el 4K, que es lo que
   cualquiera quiere saber. */
const FUERA = new Set([
  'marca', 'linea', 'modelo', 'modelo alfanumerico', 'nombre', 'sku', 'serie',
  'familia', 'codigo', 'ean', 'gtin', 'modelobase', 'id',
  'origen del dato del paquete de fabrica', 'formato de venta', 'unidades por envase',
]);

/* Una característica que no cabe en dos líneas deja de ser una característica. El
   OBY Magnesio guarda en `tipos` la fórmula entera («Citrato 200 mg · Gluconato
   200 mg · Bisglicinato quelado 100 mg · L-Treonato 100 mg · Taurato 100 mg»): es
   un dato cierto y en la tarjeta ocupaba cinco líneas, se comía las otras dos cajas
   y empujaba el precio. Lo que no se lee de un vistazo no va en una imagen de
   redes; está en la página, que es a donde lleva el post. */
const LARGO_MAX = 48;

export function caracteristicas(especs, max = 3) {
  if (!especs || typeof especs !== 'object') return [];
  const malo = new Set(['no', 'sin dato', 'n/a', 'na', '-', '', 'null', 'undefined']);
  const filas = [];
  const vistos = new Set();
  for (const [k, v] of Object.entries(especs)) {
    const kn = sinAcentos(k);
    if (FUERA.has(kn)) continue;
    let val = String(v ?? '').trim();
    if (!val || malo.has(val.toLowerCase())) continue;
    if (vistos.has(val.toLowerCase())) continue;   // «65Q5K» dos veces es una fila, no dos

    const soloNumero = /^\d+(?:[.,]\d+)?$/.test(val);
    if (soloNumero) {
      const u = UNIDAD[k];
      if (u) val += (PEGADA.has(u) ? '' : ' ') + u;
      else if (!ETIQUETA[k]) continue;   // «31» a secas no se publica
    }

    if (/^s[ií]$/i.test(val)) {          // un 'Sí' es la etiqueta: «con temporizador»
      if (!ETIQUETA[k]) continue;
      vistos.add(val.toLowerCase());
      filas.push({ k, pre: '', valor: '', etiqueta: ETIQUETA[k], icono: ICONO_DE(kn) });
      continue;
    }

    /* Dos formas de guardar lo mismo, y las dos existen en la base: las claves
       cortas de casa (`capacidad`, `tazas`) y las etiquetas crudas de Mercado Libre
       («Tamaño de la pantalla»), que YA son el nombre del dato. En las segundas la
       etiqueta va delante, que es como se leen. */
    const crudaDeML = /\s/.test(k) || /^[A-ZÁÉÍÓÚÑ]/.test(k);
    const pre = crudaDeML ? k : (ETIQUETA_PRE[k] || '');
    const etq = pre ? '' : (ETIQUETA[k] || '');
    if ([pre, val, etq].filter(Boolean).join(' ').length > LARGO_MAX) continue;
    vistos.add(val.toLowerCase());
    filas.push({ k, pre, valor: val, etiqueta: etq, icono: ICONO_DE(kn) });
  }
  /* Orden: primero lo que lleva número («6.7 L de capacidad» dice más que
     «Analógico») y al final lo flojo. El color y los accesorios son ciertos, pero
     en una tele de 65 pulgadas 4K nadie elige por «Negro». */
  const flojo = /^(color|accesorios|asistentes|origen|garantia|incluye)/;
  const punto = (f) => (/\d/.test(f.valor) ? 2 : 0) - (flojo.test(sinAcentos(f.k)) ? 1 : 0);
  filas.sort((x, y) => punto(y) - punto(x));
  return filas.slice(0, max);
}

/* El marcador con el que `generar-redes-imagen.mjs` sabe si las fotos llegaron a
   cargar: sin él, una foto caída daría una tarjeta con el hueco vacío y nadie se
   enteraría hasta verla publicada. Vale para una foto y para las cinco del resumen:
   basta con que UNA falle para no publicar. */
const MARCADOR = `<pre id="foto" style="position:fixed;left:-9999px;top:0">FOTO-PENDIENTE</pre>
  <script>
    var ims = document.querySelectorAll('img.prodimg'), mk = document.getElementById('foto');
    var ver = function () {
      var falta = 0, mal = 0;
      for (var i = 0; i < ims.length; i++) {
        if (!ims[i].complete) falta++;
        else if (!ims[i].naturalWidth) mal++;
      }
      if (mal) mk.textContent = 'FOTO-FALLA';
      else if (!falta) mk.textContent = 'FOTO-OK';
    };
    if (!ims.length) mk.textContent = 'FOTO-OK';
    for (var i = 0; i < ims.length; i++) { ims[i].onload = ver; ims[i].onerror = ver; }
    ver();
  </script>`;

/**
 * @param {object} d
 *   nombre, precio, antes, pct, foto, categoria (p. ej. 'Cafeteras'),
 *   especs (objeto de la base), logo / mlIcono (data: URI), usuario, gancho
 */
export function tarjetaHTML(d) {
  const nombre = esc(d.nombre || '');
  const largo = (d.nombre || '').length;
  const cuerpoNombre = largo > 86 ? 36 : largo > 58 ? 42 : 48;
  const logo = d.logo || 'https://comparalo.mx/logopng.png';
  const mlIcono = d.mlIcono || 'https://comparalo.mx/logomercado-ic.png';
  const usuario = esc(d.usuario || '@comparalo.mx');
  const hayAntes = typeof d.antes === 'number' && d.antes > (d.precio || 0);
  const feats = caracteristicas(d.especs, 3);
  /* El gancho se parte en dos líneas: la última palabra en rojo, como el maquetado
     («Bajó de / precio»). Con una sola palabra, toda va en rojo. */
  const partes = (d.gancho || 'Bajó de precio').trim().split(/\s+/);
  const g2 = partes.pop();
  const g1 = partes.join(' ');

  const filaFeat = (f) => `<div class="f">
      <svg viewBox="0 0 24 24" fill="none" stroke="${VERDE}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONOS[f.icono]}</svg>
      <i></i><span>${f.pre ? `${esc(f.pre)} ` : ''}${f.valor ? `<b>${esc(f.valor)}</b>` : ''}${f.etiqueta ? ` ${esc(f.etiqueta)}` : ''}</span>
    </div>`;

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<link rel="preconnect" href="https://api.fontshare.com">
<link href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:1080px;height:1350px;overflow:hidden}
  body{
    font-family:'Satoshi',system-ui,-apple-system,'Segoe UI',sans-serif;
    color:${TINTA};background:#fff;position:relative;
    padding:46px 56px 36px;display:flex;flex-direction:column;
    -webkit-font-smoothing:antialiased;
  }
  body>*{flex:0 0 auto;position:relative;z-index:1}

  /* El remate de abajo a la derecha: dos trazos de la bandera, decorativos. */
  .remate,.remate2{position:absolute;z-index:0}
  .remate{right:-130px;bottom:-120px;width:380px;height:220px;background:${ROJO};
    border-radius:64% 36% 0 0;transform:rotate(-10deg)}
  .remate2{right:-170px;bottom:-140px;width:300px;height:190px;background:${VERDE};
    border-radius:64% 36% 0 0;transform:rotate(-10deg)}

  .marca{display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:22px}
  .marca img{width:64px;height:64px;object-fit:contain}
  .marca span{font-size:52px;font-weight:900;letter-spacing:-2.4px;color:${VERDE_OSC}}
  .marca i{font-style:normal;color:${ROJO}}

  .hero{display:flex;align-items:flex-start;justify-content:space-between;gap:20px}
  .blob{
    background:${VERDE_SUAVE};border-radius:46% 54% 44% 56%/58% 42% 58% 42%;
    padding:24px 52px 28px 34px;margin:-10px 0 0 -16px;
  }
  .gan{font-size:74px;font-weight:900;line-height:.93;letter-spacing:-3px;color:${VERDE_OSC}}
  .gan em{font-style:normal;color:${ROJO};display:block}
  .cat{
    display:inline-block;margin-top:12px;background:${VERDE_CHIP};color:${VERDE_OSC};
    font-size:26px;font-weight:900;letter-spacing:1.2px;text-transform:uppercase;
    padding:9px 26px;border-radius:999px;
  }
  .lema{text-align:right;padding-top:12px}
  .lema b{font-size:26px;font-weight:900;color:${VERDE_OSC};letter-spacing:-.3px}
  .lema div{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}
  .lema s{display:block;width:80px;height:6px;border-radius:3px;background:${VERDE};text-decoration:none}
  .lema s+s{background:${ROJO}}

  .medio{display:flex;gap:20px;margin-top:18px;flex:1 1 auto;min-height:0}
  .foto{
    flex:1 1 50%;border:2px solid #E6EAE8;border-radius:22px;
    display:flex;align-items:center;justify-content:center;padding:16px;min-width:0;
  }
  .foto img{max-width:100%;max-height:100%;object-fit:contain}
  .feats{flex:1 1 50%;display:flex;flex-direction:column;gap:13px;justify-content:center;min-width:0}
  .f{
    background:${GRIS_CAJA};border-radius:18px;padding:18px 20px;
    display:flex;align-items:center;gap:16px;min-height:90px;
  }
  .f svg{width:40px;height:40px;flex:0 0 40px}
  .f i{width:2px;align-self:stretch;background:#D7DEDA;border-radius:1px}
  .f span{font-size:26px;font-weight:500;color:#2C3A34;line-height:1.2}
  .f b{font-weight:900;color:${TINTA}}
  /* Sin características, la foto se queda con todo el ancho: una columna de cajas
     vacías diría que al producto le falta algo. */
  .medio.solo .foto{flex:1 1 100%}

  .nombre{
    margin-top:22px;font-size:${cuerpoNombre}px;font-weight:900;line-height:1.12;
    letter-spacing:-1.2px;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
  }

  .precio{
    margin-top:16px;background:${VERDE_SUAVE};border-radius:22px;padding:20px 26px;
    display:flex;align-items:center;gap:24px;
  }
  .precio>div:first-child{flex:1 1 auto;min-width:0}
  .antes{font-size:29px;font-weight:500;color:${GRIS}}
  .antes s{text-decoration-thickness:2.5px}
  .hoy{font-size:80px;font-weight:900;letter-spacing:-3.5px;line-height:1;color:${VERDE_OSC};margin-top:2px}
  .raya{width:2px;align-self:stretch;background:#C9DCD1;border-radius:1px}
  .lado{display:flex;flex-direction:column;gap:11px;align-items:stretch}
  .pct{
    background:${ROJO};color:#fff;font-size:42px;font-weight:900;letter-spacing:-1px;
    padding:11px 28px;border-radius:14px;text-align:center;
  }
  .ml{
    background:${ML};color:#15201B;font-size:25px;font-weight:900;
    padding:10px 20px;border-radius:14px;display:flex;align-items:center;gap:11px;justify-content:center;
  }
  .ml img{width:42px;height:29px;object-fit:contain}

  .cta{
    margin-top:18px;background:${VERDE};color:#fff;border-radius:999px;
    font-size:36px;font-weight:900;letter-spacing:-.5px;
    padding:22px;text-align:center;
  }
  .pie{margin-top:16px;text-align:center;color:${GRIS};font-size:24px;font-weight:500}
  .pie b{color:${VERDE_OSC};font-weight:900}
  .pie i{font-style:normal;color:#C7D0CC;margin:0 14px}
</style></head>
<body>
  <div class="remate"></div><div class="remate2"></div>

  <div class="marca"><img src="${esc(logo)}" alt=""><span>comparalo<i>.mx</i></span></div>

  <div class="hero">
    <div class="blob">
      <div class="gan">${esc(g1)}<em>${esc(g2)}</em></div>
      ${d.categoria ? `<div class="cat">${esc(d.categoria)}</div>` : ''}
    </div>
    <div class="lema"><b>Compara. Elige. Ahorra.</b><div><s></s><s></s></div></div>
  </div>

  <div class="medio${feats.length ? '' : ' solo'}">
    <div class="foto">${d.foto ? `<img class="prodimg" src="${esc(d.foto)}" alt="">` : ''}</div>
    ${feats.length ? `<div class="feats">${feats.map(filaFeat).join('')}</div>` : ''}
  </div>

  <div class="nombre">${nombre}</div>

  <div class="precio">
    <div>
      ${hayAntes ? `<div class="antes">Antes: <s>${pesos(d.antes)}</s></div>` : ''}
      <div class="hoy">${pesos(d.precio)}</div>
    </div>
    <div class="raya"></div>
    <div class="lado">
      ${d.pct ? `<div class="pct">−${d.pct}%</div>` : ''}
      <div class="ml"><img src="${esc(mlIcono)}" alt="">en Mercado Libre</div>
    </div>
  </div>

  <div class="cta">Compara en comparalo.mx →</div>
  <div class="pie"><b>Síguenos ${usuario}</b><i>|</i>#Publicidad</div>

  <!-- El marcador con el que \`generar-redes-imagen.mjs\` sabe si la foto del
       producto llegó a cargar: sin él, una foto caída daría una tarjeta con el
       hueco vacío y nadie se enteraría hasta verla publicada. -->
  ${MARCADOR}
</body></html>`;
}

/**
 * Dibuja el RESUMEN del día: las cinco que más bajaron, en una lista, con el pie
 * llevando a /ofertas/. Sale a otra hora que las individuales (19:00), así que que
 * se repita un producto no estorba: refuerza.
 * @param {object} d  items: [{nombre, precio, antes, pct, foto, categoria}], fecha
 */
export function resumenHTML(d) {
  const items = (d.items || []).slice(0, 5);
  const logo = d.logo || 'https://comparalo.mx/logopng.png';
  const usuario = esc(d.usuario || '@comparalo.mx');
  /* El gancho se parte igual que en la tarjeta de un producto: la última palabra en
     rojo. Lo manda el llamador porque hay dos resúmenes al día («Lo que bajó hoy» con
     las cinco primeras y «Y 5 más hoy» con las siguientes). */
  const rp = (d.gancho || 'Lo que bajó hoy').trim().split(/\s+/);
  const rg2 = rp.pop();
  const rg1 = rp.join(' ');

  const fila = (it, i) => `<div class="r">
      <span class="n">${(d.desde || 1) + i}</span>
      <div class="rf">${it.foto ? `<img class="prodimg" src="${esc(it.foto)}" alt="">` : ''}</div>
      <div class="rt">
        <b>${esc(it.nombre)}</b>
        ${it.categoria ? `<span>${esc(it.categoria)}</span>` : ''}
      </div>
      <div class="rp">
        ${typeof it.antes === 'number' && it.antes > it.precio ? `<s>${pesos(it.antes)}</s>` : ''}
        <b>${pesos(it.precio)}</b>
      </div>
      ${it.pct ? `<div class="rd">−${it.pct}%</div>` : ''}
    </div>`;

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<link rel="preconnect" href="https://api.fontshare.com">
<link href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:1080px;height:1350px;overflow:hidden}
  body{
    font-family:'Satoshi',system-ui,-apple-system,'Segoe UI',sans-serif;
    color:${TINTA};background:#fff;position:relative;
    padding:46px 56px 36px;display:flex;flex-direction:column;
    -webkit-font-smoothing:antialiased;
  }
  body>*{flex:0 0 auto;position:relative;z-index:1}
  .remate,.remate2{position:absolute;z-index:0}
  .remate{right:-130px;bottom:-120px;width:380px;height:220px;background:${ROJO};
    border-radius:64% 36% 0 0;transform:rotate(-10deg)}
  .remate2{right:-170px;bottom:-140px;width:300px;height:190px;background:${VERDE};
    border-radius:64% 36% 0 0;transform:rotate(-10deg)}

  .marca{display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:22px}
  .marca img{width:64px;height:64px;object-fit:contain}
  .marca span{font-size:52px;font-weight:900;letter-spacing:-2.4px;color:${VERDE_OSC}}
  .marca i{font-style:normal;color:${ROJO}}

  .hero{display:flex;align-items:flex-start;justify-content:space-between;gap:20px}
  .blob{
    background:${VERDE_SUAVE};border-radius:46% 54% 44% 56%/58% 42% 58% 42%;
    padding:24px 52px 28px 34px;margin:-10px 0 0 -16px;
  }
  .gan{font-size:74px;font-weight:900;line-height:.93;letter-spacing:-3px;color:${VERDE_OSC}}
  .gan em{font-style:normal;color:${ROJO};display:block}
  .cat{
    display:inline-block;margin-top:12px;background:${VERDE_CHIP};color:${VERDE_OSC};
    font-size:26px;font-weight:900;letter-spacing:.6px;
    padding:9px 26px;border-radius:999px;
  }
  .lema{text-align:right;padding-top:12px}
  .lema b{font-size:26px;font-weight:900;color:${VERDE_OSC};letter-spacing:-.3px}
  .lema div{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}
  .lema s{display:block;width:80px;height:6px;border-radius:3px;background:${VERDE};text-decoration:none}
  .lema s+s{background:${ROJO}}

  .lista{margin-top:20px;flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:12px;justify-content:center}
  .r{
    background:${GRIS_CAJA};border-radius:18px;padding:14px 20px;
    display:flex;align-items:center;gap:16px;min-height:0;flex:1 1 0;
  }
  .r .n{
    flex:0 0 42px;width:42px;height:42px;border-radius:50%;background:${VERDE};color:#fff;
    font-size:24px;font-weight:900;display:flex;align-items:center;justify-content:center;
  }
  .rf{flex:0 0 104px;height:104px;background:#fff;border-radius:14px;display:flex;
    align-items:center;justify-content:center;padding:6px}
  .rf img{max-width:100%;max-height:100%;object-fit:contain}
  .rt{flex:1 1 auto;min-width:0}
  .rt b{display:block;font-size:26px;font-weight:900;line-height:1.14;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .rt span{display:block;margin-top:4px;font-size:21px;font-weight:500;color:${GRIS}}
  .rp{flex:0 0 auto;text-align:right}
  .rp s{display:block;font-size:21px;color:${GRIS};text-decoration-thickness:2px}
  .rp b{font-size:38px;font-weight:900;color:${VERDE_OSC};letter-spacing:-1.4px}
  .rd{
    flex:0 0 auto;background:${ROJO};color:#fff;font-size:27px;font-weight:900;
    padding:9px 16px;border-radius:12px;min-width:112px;text-align:center;
  }

  .cta{
    margin-top:18px;background:${VERDE};color:#fff;border-radius:999px;
    font-size:34px;font-weight:900;letter-spacing:-.5px;
    padding:22px;text-align:center;
  }
  .pie{margin-top:16px;text-align:center;color:${GRIS};font-size:24px;font-weight:500}
  .pie b{color:${VERDE_OSC};font-weight:900}
  .pie i{font-style:normal;color:#C7D0CC;margin:0 14px}
</style></head>
<body>
  <div class="remate"></div><div class="remate2"></div>

  <div class="marca"><img src="${esc(logo)}" alt=""><span>comparalo<i>.mx</i></span></div>

  <div class="hero">
    <div class="blob">
      <div class="gan">${esc(rg1)}<em>${esc(rg2)}</em></div>
      ${d.fecha ? `<div class="cat">${esc(d.fecha)}</div>` : ''}
    </div>
    <div class="lema"><b>Compara. Elige. Ahorra.</b><div><s></s><s></s></div></div>
  </div>

  <div class="lista">${items.map(fila).join('')}</div>

  <div class="cta">Todas en comparalo.mx/ofertas →</div>
  <div class="pie"><b>Síguenos ${usuario}</b><i>|</i>#Publicidad</div>

  ${MARCADOR}
</body></html>`;
}
