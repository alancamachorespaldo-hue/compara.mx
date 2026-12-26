#!/usr/bin/env node
/* sync-temu.mjs [--categoria=a,b] [--aplicar] — Temu como tercera tienda (25-dic-2026).

   Mete en el listado de una categoría los productos de Temu que dejó la captura del panel de
   afiliado (scripts/temu/<categoria>.json), ENTREMEZCLADOS con los de Mercado Libre (decisión de
   Alan, 25-dic-2026). Sin --categoria hace todas las que tengan captura.

   Cómo: un bloque propio entre `/*TEMU:start*\/` y `/*TEMU:end*\/`, justo antes del bloque de
   pausas, que hace `productos.push(...)`. No toca el array de ML a propósito: ese array lo
   reescriben precios-por-link, sync-pausas y las altas, y un producto sin `linkML` dentro de él
   lo tratarían como un producto de ML sin tienda. Cada ficha lleva su oferta en
   `ofertas: [{ tienda: 'temu', link, precio, fecha }]`, que es lo que pinta `cmx-list.js`
   (temuBox), y la página declara `intercalar: N` para que no se vayan todas al final.

   De dónde sale la captura: NO hay API. Se saca del panel de afiliado con la sesión de Alan,
   en el navegador de la app (el panel firma cada petición con un token antibots, así que no
   corre en GitHub Actions). Reglas de la política de Temu que mandan aquí:
   · Nunca abrir los `temu.to` por programa para comprobarlos: es tráfico inválido.
   · Sin la marca Temu en correos: por eso estas tarjetas no llevan «Avísame si baja».

   Lo que NO se escribe, a propósito:
   · `precioLista` («precio de mercado», −77 %, −88 %): no es un precio anterior medido.
   · La marca, si el título no nombra una conocida: Temu no da el dato y no se inventa.
   · Características que el título no dice con un número o una palabra clara. Los títulos de
     Temu son texto de vendedor; ante la duda, el dato se queda vacío («Sin dato»).
   El precio es el del día de la captura y la tarjeta lo dice («Precio del 25 dic»).
*/
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const ARGS = process.argv.slice(2);
const APLICAR = ARGS.includes('--aplicar');
const SOLO = (ARGS.find(a => a.startsWith('--categoria=')) || '').split('=')[1];
const INTERCALAR = 3;   // una de Temu cada 3 de Mercado Libre
const TEMU_COD = 'alw469626';   // código de referido de la cuenta (lo enseña también cmx-list.js)

/* Marcas que se reconocen en el título. Lo que no está aquí queda sin marca. */
const MARCAS = [[/zealot/i, 'ZEALOT'], [/xiaomi/i, 'Xiaomi'], [/link\s?bits/i, 'Linkbits'], [/t&g|\btg\d/i, 'T&G'],
  [/kbroad/i, 'KBroad'], [/newrixing/i, 'Newrixing'], [/aek-?cyber/i, 'AEK-CYBER'], [/philips/i, 'Philips'],
  [/\bacer\b/i, 'Acer'], [/\bwosd\b/i, 'WOSD'], [/senyang/i, 'Senyang'], [/moreka/i, 'MOREKA'],
  [/realme/i, 'Realme'], [/\bhonor\b/i, 'HONOR'], [/coanr/i, 'COANR'], [/coiusor/i, 'COIUSOR'], [/\berun\b/i, 'ERUN'],
  [/jinmiyun/i, 'Jinmiyun'], [/gamesir/i, 'GameSir'], [/easysmx/i, 'EasySMX'], [/flydigi/i, 'Flydigi'], [/koipsse/i, 'Koipsse'], [/\bpeje\b/i, 'PEJE'], [/sangkee/i, 'SANGKEE'], [/wancle/i, 'Wancle'], [/cliton/i, 'Cliton'], [/nexbor/i, 'NEXBOR'], [/uutvmp/i, 'UUTVMP'],
  [/razer/i, 'Razer'], [/logitech/i, 'Logitech'], [/\baula\b/i, 'AULA'], [/ajazz/i, 'AJAZZ'], [/attack sha(rk|hrk)/i, 'ATTACK SHARK'],
  [/\batk\b/i, 'ATK'], [/inphic/i, 'INPHIC'], [/onikuma/i, 'ONIKUMA'], [/gotbat/i, 'GOTBAT'], [/\bhp\b/i, 'HP']];
const marcaDe = n => (MARCAS.find(([re]) => re.test(n)) || [, null])[1];
const num = s => parseFloat(String(s).replace(',', '.'));
/* La foto que da el panel puede ser un PNG de 4167 px (varios MB): se le pide al propio CDN
   de Temu en 600 px, que es lo que pinta una tarjeta. */
const imgChica = u => /^https:\/\/img\.kwcdn\.com\//.test(u || '') && !u.includes('?') ? u + '?imageView2/2/w/600/q/80' : u;
const tws = n =>/\btws\b|true wireless|verdaderamente inal/i.test(n);

/* Una entrada por categoría: la página y cómo se arma la ficha con la forma que YA usa esa
   página (cada una guarda sus datos distinto: `especs` o campos planos, `imagen` o `img`). */
const CATS = {
  tecnologia_bocinas: {
    pagina: 'tecnologia/bocinas/index.html',
    ficha(p) {
      const e = {};
      const w = /(\d+(?:\.\d+)?)\s?W\b/.exec(p.nombre); if (w) e.potencia = `${w[1]} W`;
      if (!/barra de sonido para tv/i.test(p.nombre) && /port[aá]til|recargable|bater[ií]a/i.test(p.nombre)) e.alimentacion = 'Batería';
      return { imagen: p.img, especs: e };
    },
  },
  tecnologia_audifonos: {
    pagina: 'tecnologia/audifonos/index.html',
    ficha(p) {
      const n = p.nombre, e = {};
      /* Vocabulario cerrado del filtro (In-ear / On-ear / Over-ear). Un TWS que se anuncia
         «On-Ear» es de clip u oreja abierta, así que con TWS solo vale In-ear explícito. */
      if (/over-?ear/i.test(n) && !tws(n)) e.formato = 'Over-ear';
      else if (/supra-?a?ural|on-?ear/i.test(n) && !tws(n) && !/no in-?ear/i.test(n)) e.formato = 'On-ear';
      else if (/\bin-?ear\b|intracanal|intraudit/i.test(n) && !/semi|oreja abierta|clip/i.test(n)) e.formato = 'In-ear';
      if (/bluetooth|inal[aá]mbric/i.test(n) || tws(n)) e.inalambrico = 'Sí';
      if (/micr[oó]fono/i.test(n)) e.microfono = 'Sí';
      const h = /(\d{1,3})\s?(?:h|horas)\s+de\s+(?:reproducci|duraci|bater)/i.exec(n); if (h) e.bateria = `${h[1]} h`;
      return { imagen: p.img, especs: e };
    },
  },
  tecnologia_smartwatches: {
    pagina: 'tecnologia/smartwatches/index.html',
    ficha(p) {
      const n = p.nombre, e = {};
      const pul = /(\d[.,]\d{1,2})\s?(?:pulgadas|")/i.exec(n); if (pul && num(pul[1]) >= 1 && num(pul[1]) <= 2.5) e.pantalla = `${num(pul[1])} "`;
      if (/android/i.test(n) && /iphone|\bios\b/i.test(n)) e.compatibilidad = 'Android e iOS';
      if (/\bgps\b/i.test(n)) e.gps = 'Sí';
      if (/\bnfc\b/i.test(n)) e.nfc = 'Sí';
      const b = /bater[ií]a de (\d{1,2}) d[ií]as/i.exec(n); if (b) e.bateria = `${b[1]} días`;
      return { imagen: p.img, especs: e };
    },
  },
  hogar_salas: {
    pagina: 'hogar/salas/index.html',
    ficha(p) {
      const n = p.nombre, e = {}, fmt = [];
      if (/esquiner|en l\b|forma de l/i.test(n)) fmt.push('Esquinera / en L');
      if (/sof[aá] ?cama/i.test(n)) fmt.push('Sofá cama');
      if (/modula/i.test(n)) fmt.push('Modular');
      if (/reclinable/i.test(n)) { fmt.push('Reclinable'); e.reclinable = 'Sí'; }
      if (fmt.length) e.formato = fmt;
      const c = /(\d)\s?(?:plazas|cuerpos)/i.exec(n); if (c) e.cuerpos = +c[1];
      return { imagen: p.img, especs: e };
    },
  },
  mascotas_perros_juguetes: {
    pagina: 'mascotas/perros/juguetes/index.html',
    ficha(p) {
      const n = p.nombre, e = {};
      if (/dispensador|alimentaci[oó]n|premio|puzzle|rompecabezas/i.test(n)) e.tipo = 'Dispensador de premios';
      else if (/(\d+)\s?(?:piezas|pcs)|juego de|set de/i.test(n)) e.tipo = 'Kit de varios juguetes';
      else if (/peluche|felpa/i.test(n)) e.tipo = 'Peluche';
      else if (/pelota/i.test(n)) e.tipo = 'Pelota';
      const k = /(\d+)\s?(?:piezas|pcs)/i.exec(n) || /(?:juego|set) de (\d+)/i.exec(n); if (k && +k[1] > 1) e.piezas = +k[1];
      if (/chirri|sonor|graznador|squeak/i.test(n)) e.sonido = 'Sí';
      if (/interactiv/i.test(n)) e.interactivo = 'Sí';
      return { imagen: p.img, especs: e };
    },
  },
  mascotas_perros_ropa: {
    pagina: 'mascotas/perros/ropa/index.html',
    ficha(p) {
      const n = p.nombre, e = {};
      if (/impermeable|cortavientos/i.test(n)) e.impermeable = 'Sí';
      if (/^impermeable/i.test(n)) e.tipo = 'Impermeable';
      else if (/vestido|\bmono\b|mameluco/i.test(n)) e.tipo = 'Vestido o mameluco';
      else if (/chaleco/i.test(n)) e.tipo = 'Chaleco';
      else if (/chaqueta|chamarra/i.test(n)) e.tipo = 'Chamarra';
      else if (/sudadera|buzo|capucha/i.test(n)) e.tipo = 'Sudadera';
      else if (/su[eé]ter|jersey/i.test(n)) e.tipo = 'Suéter';
      else if (/abrigo/i.test(n)) e.tipo = 'Abrigo';
      if (/reversible/i.test(n)) e.reversible = 'Sí';
      if (/forro polar|polar/i.test(n)) e.material = 'Polar';
      else if (/poli[eé]ster/i.test(n)) e.material = 'Poliéster';
      return { imagen: p.img, especs: e };
    },
  },
  mascotas_perros_transportadoras: {
    pagina: 'mascotas/perros/transportadoras/index.html',
    ficha(p) {
      const n = p.nombre, e = {};
      if (/cochecito|carriola/i.test(n)) e.tipo = 'Carriola';
      else if (/mochila/i.test(n)) e.tipo = 'Mochila';
      else if (/bols[ao]|transport[ií]n suave|bandolera/i.test(n)) e.tipo = 'Bolso';
      if (/aerol[ií]nea|avi[oó]n/i.test(n)) e.avion = 'Sí';
      return { imagen: p.img, especs: e };
    },
  },
  ollas: {
    pagina: 'electrodomesticos/ollas/index.html',
    ficha(p) {
      const n = p.nombre, f = { img: p.img };
      const l = /(\d+(?:[.,]\d+)?)\s?(?:l|litros)\b/i.exec(n); if (l) f.capacidadL = num(l[1]);
      const w = [...n.matchAll(/(\d{3,4})\s?W\b/g)].map(m => +m[1]); if (w.length) f.potenciaW = Math.max(...w);
      if (/program/i.test(n)) f.programable = true;
      if (/t[aá]ctil|digital|pantalla/i.test(n)) f.displayDigital = true;
      if (/mantenimiento al calor|mantener (?:el )?calor|mantener caliente/i.test(n)) f.mantenerCaliente = true;
      return f;
    },
  },
  cafeteras: {
    pagina: 'electrodomesticos/cafeteras/index.html',
    filtro: true,
    ficha(p) {
      /* El tipo (Espresso, Goteo, Cápsulas, Molinillo) lo pone la captura: es el vocabulario
         cerrado del filtro y el título de Temu no lo dice con esas palabras. */
      const n = p.nombre, e = {};
      const l = /(\d+(?:[.,]\d+)?)\s?(?:l|lts?|litros)\b/i.exec(n), ml = /(\d{3,4})\s?ml\b/i.exec(n);
      if (l) e.capacidad = num(l[1]) + ' L'; else if (ml) e.capacidad = ml[1] + ' mL';
      const w = /(\d{3,4})\s?W\b/.exec(n); if (w) e.potencia = w[1] + ' W';
      const b = /(\d{1,2})\s?bar\b/i.exec(n); if (b) e.presion = b[1] + ' bar';
      const t = /(\d{1,2})\s?tazas\b/i.exec(n); if (t) e.tazas = t[1];
      if (/espumador|vaporizador/i.test(n)) e.vaporizador = 'Sí';
      if (/con molinillo/i.test(n)) e.molinillo = 'Sí';
      return { imagen: p.img, especs: e };
    },
  },
  tecnologia_lentes: {
    pagina: 'tecnologia/lentes-inteligentes/index.html',
    ficha(p) {
      const n = p.nombre, e = {};
      /* «800W» es como Temu traduce 800万 (8 millones de píxeles): es una cámara de 8 MP. */
      const mp = /(\d+)\s?(?:MP|megap[ií]xeles)\b/i.exec(n) || (/\b800\s?W\b/.test(n) ? [0, '8'] : null);
      if (mp) e.camara = mp[1] + ' MP';
      if (/fotocrom|cambian de color/i.test(n)) e.micas = 'Transitions (fotocromáticas)';
      else if (/luz azul/i.test(n)) e.micas = 'Filtro de luz azul';
      return { imagen: p.img, especs: e };
    },
  },
  videojuegos_controles: {
    pagina: 'videojuegos/controles/index.html',
    ficha(p) {
      /* Lo que el título NIEGA no cuenta: «(Aviso) No compatible con Xbox, PS5», y «emuladores
         para consolas PS5» no es compatibilidad con la consola. */
      const n = p.nombre.replace(/no compatible con[^.|,(]*(?:,[^.|,(]*)?/gi, ' ').replace(/emuladores? para consolas?[^,.]*/gi, ' ').replace(/xbox cloud gaming/gi, ' ');
      /* «sin varillas» es la traducción automática de Temu para «wireless»: así sale en mandos
         que el propio título describe con receptor de 2.4G. */
      const e = {}, pl = [];
      if (/xbox|x-box|\bxb\b/i.test(n)) pl.push('Xbox');
      if (/switch|\bns\b/i.test(n)) pl.push('Nintendo Switch');
      if (/\bpc\b|windows|steam/i.test(n)) pl.push('PC');
      if (/android|harmonyos/i.test(n)) pl.push('Android');
      if (/\bios\b|iphone/i.test(n)) pl.push('iOS');
      if (/m[oó]vil|tel[eé]fono/i.test(n) && !pl.includes('Android')) pl.push('celular');
      if (pl.length) e.dispositivosCompatibles = pl.join(', ');
      if (/inal[aá]mbric|sin varillas|2[.,]4\s?g|\bbt\b|bluetooth|triple modo|tri-?mode/i.test(n)) e.inalambrico = 'Sí';
      else if (/con cable|cableado/i.test(n)) e.inalambrico = 'No';
      if (/vibraci/i.test(n)) e.vibracion = 'Sí';
      if (/giroscopio/i.test(n)) e.sensorMovimiento = 'Sí';
      return { imagen: p.img, especs: e };
    },
  },
  /* Teclados y mouse gamer (26-dic-2026): una página con filtro de tipo. Del título solo se lee
     lo que dice con número o palabra clara; el tamaño se deduce del porcentaje o del número de
     teclas, que es lo que DEFINE cada formato (61 teclas = 60%, 87 = TKL), y el teclado
     numérico solo de ese formato. */
  videojuegos_teclados_mouse: {
    pagina: 'videojuegos/teclados-mouse/index.html',
    ficha(p) {
      const n = p.nombre, e = {};
      const k = /teclado|keyboard/i.test(n), m = /mouse|rat[oó]n/i.test(n);
      e.tipo = k && m ? 'Kit teclado y mouse' : k ? 'Teclado' : 'Mouse';
      if (/con cable|cablead|alámbrico/i.test(n) && !/inal[aá]mbric|sin varillas|2[.,]4\s?g/i.test(n)) e.inalambrico = 'No';
      else if (/inal[aá]mbric|sin varillas|2[.,]4\s?g|bluetooth|\bbt\s?\d|tri-?modo|tri-?mode|tres modos/i.test(n)) e.inalambrico = 'Sí';
      if (/bluetooth|\bbt\s?\d/i.test(n)) e.bluetooth = 'Sí';
      if (/anti-?ghost/i.test(n)) e.antiGhost = 'Sí';
      const cols = [['negro', 'Negro'], ['blanco', 'Blanco'], ['rosa', 'Rosa'], ['gris', 'Gris'], ['azul marino', 'Azul marino']].filter(([w]) => new RegExp('\\b' + w + '\\b', 'i').test(n)).map(c => c[1]);
      if (cols.length && !/led azul/i.test(n)) e.color = cols.join(' y ');
      if (e.tipo !== 'Mouse') {
        if (/rgb|retroilumin|luminoso|\bled\b|iluminaci/i.test(n)) { e.retroiluminacion = 'Sí'; if (/rgb|arco[ií]ris|colores/i.test(n)) e.colorRetro = 'RGB'; }
        const pc = /(\d{2,3})\s?(?:%|por ciento)/i.exec(n), te = /(\d{2,3})\s?teclas/i.exec(n);
        const T = { 40: '40%', 60: '60%', 65: '65%', 75: '75%', 96: '96%', 100: 'Completo' };
        const PT = { 61: '60%', 68: '65%', 84: '75%', 87: 'TKL', 98: '96%', 99: '96%', 104: 'Completo', 108: 'Completo' };
        if (pc && T[pc[1]]) e.tamano = T[pc[1]];
        else if (/tama[nñ]o completo/i.test(n)) e.tamano = 'Completo';
        else if (te && PT[te[1]]) e.tamano = PT[te[1]];
        if (e.tamano) e.padNumerico = e.tamano === 'Completo' || e.tamano === '96%' ? 'Sí' : 'No';
        if (/teclado num[eé]rico/i.test(n)) e.padNumerico = 'Sí';
      }
      if (e.tipo === 'Mouse') {
        const d = /(\d+(?:[.,]\d+)?)\s?(k)?\s?dpi/i.exec(n);
        if (d) { const v = Math.round(num(d[1]) * (d[2] ? 1000 : 1)); if (v >= 400 && v <= 50000) e.dpi = v; }
        const b = /(\d{1,2})\s?botones/i.exec(n); if (b) e.botones = +b[1];
        const g = /(\d{2,3})\s?g\b(?!\s*acelera)/i.exec(n); if (g && +g[1] >= 20) e.peso = +g[1];
        if (/[oó]ptic/i.test(n)) e.sensor = 'Óptico'; else if (/l[aá]ser/i.test(n)) e.sensor = 'Láser';
        if (/ambidiestr/i.test(n)) e.mano = 'Ambidiestro'; else if (/diestros?\b/i.test(n)) e.mano = 'Diestro';
        if (/rgb|\bled\b|iluminaci|chroma/i.test(n)) e.luces = 'Sí';
      }
      return { imagen: p.img, especs: e };
    },
  },
  freidoras: {
    pagina: 'electrodomesticos/freidoras/index.html',
    ficha(p) {
      const n = p.nombre, f = { img: p.img, tipo: 'freidora-aire' };
      const l = /(\d+(?:[.,]\d+)?)\s?(?:l|litros)\b/i.exec(n); if (l) f.capacidad = num(l[1]);
      const w = /(\d{3,4})\s?W\b/.exec(n); if (w) f.potencia = +w[1];
      const t = /(\d{3})\s?°\s?C/.exec(n); if (t) f.tempMax = +t[1];
      if (/t[aá]ctil/i.test(n)) f.panel = 'tactil';
      if (/ventana/i.test(n)) f.ventana = true;
      if (/antiadherente/i.test(n)) f.antiadherente = true;
      return f;
    },
  },
};

let fallo = false;
const cats = Object.keys(CATS).filter(c => (!SOLO || SOLO.split(',').includes(c)) && fs.existsSync(path.join(RAIZ, `scripts/temu/${c}.json`)));
if (!cats.length) { console.error('No hay capturas en scripts/temu/ para', SOLO || 'ninguna categoría'); process.exit(1); }

for (const cat of cats) {
  const cfg = CATS[cat];
  const cap = JSON.parse(fs.readFileSync(path.join(RAIZ, `scripts/temu/${cat}.json`), 'utf8'));
  const fecha = cap.capturado.slice(0, 10);
  /* `retirado` lo pone precios-temu.mjs cuando Temu deja de reconocer el producto en dos
     revisiones seguidas: la tarjeta sale de la página y vuelve sola si el producto regresa. */
  const prods = cap.productos.filter(p => !p.retirado && p.linkTemu && /^https:\/\/temu\.to\/k\//.test(p.linkTemu) && typeof p.precio === 'number' && p.precio > 0);

  const fichas = prods.map(p => {
    const q = Object.assign({}, p, { img: imgChica(p.img) });
    const f = Object.assign({
      id: 'temu-' + p.goodsId,
      nombre: p.nombre,
      marca: p.marca || marcaDe(p.nombre),
      linkML: null, precioML: null, linkAmz: null, precioAmz: null,
    }, cfg.ficha(q), {
      estrellas: p.calificacion, resenas: p.resenas, vendidos: p.ventas,
      ofertas: [{ tienda: 'temu', goodsId: p.goodsId, link: p.linkTemu, precio: p.precio, fecha: p.fecha || fecha }],
    });
    /* Lo LEÍDO de las fotos de la galería (medidas, ficha técnica) viene en `p.especs` de la
       captura y manda sobre lo deducido del título: es el dato que el vendedor publica con su
       número, no texto de anuncio. En las páginas de campos planos (freidoras) va al producto. */
    if (p.especs) { if (f.especs) Object.assign(f.especs, p.especs); else Object.assign(f, p.especs); }
    return f;
  });

  const bloque = `/*TEMU:start (lo escribe scripts/sync-temu.mjs desde scripts/temu/${cat}.json; no editar a mano)*/\n`
    + `${cfg.arreglo || 'productos'}.push(\n` + fichas.map(f => '  ' + JSON.stringify(f)).join(',\n') + '\n);\n/*TEMU:end*/\n';
  try { new Function(cfg.arreglo || 'productos', bloque); } catch (e) { console.error(cat, 'el bloque generado no es JS válido:', e.message); fallo = true; continue; }

  const file = path.join(RAIZ, cfg.pagina);
  let html = fs.readFileSync(file, 'utf8');
  // Restos del primer piloto de bocinas (sección aparte), si siguieran ahí.
  html = html.replace(/\n?\s*<!-- cmx-temu:start[\s\S]*?<!-- cmx-temu:end -->/, '');
  html = html.replace(/\n<link rel="stylesheet" href="\/assets\/css\/cmx-temu\.css">/, '');

  const re = /\/\*TEMU:start[\s\S]*?\/\*TEMU:end\*\/\r?\n/;
  if (re.test(html)) html = html.replace(re, bloque);
  else {
    const i = html.indexOf('/*PAUSAS*/');
    if (i < 0) { console.error(cat, ': no encontré /*PAUSAS*/ en', cfg.pagina); fallo = true; continue; }
    html = html.slice(0, i) + bloque + html.slice(i);
  }
  if (!/intercalar:\s*\d+/.test(html)) {
    html = html.replace(/(CmxList\.init\(\{\s*\r?\n\s*items: \w+,)/, `$1\n    intercalar: ${INTERCALAR},`);
    if (!/intercalar:\s*\d+/.test(html)) { console.error(cat, ': no pude poner `intercalar` en CmxList.init'); fallo = true; continue; }
  }

  /* Páginas que filtran su listado a «tiene enlace de ML o de HONOR» (cafeteras): sin esto las
     tarjetas de Temu se escribían en el array y la página las tiraba antes de pintarlas. */
  if (cfg.filtro && !html.includes('/*temu-items*/')) {
    const antes = html;
    html = html.replace(/(var items = \w+\.filter\(function \(p\) \{ return !!p\.linkML \|\|)/, "$1 /*temu-items*/(p.ofertas && p.ofertas.some(function (o) { return o && o.tienda === 'temu' && o.link && typeof o.precio === 'number'; })) ||");
    if (html === antes) { console.error(cat, ': no encontré el filtro de items para dejar pasar a Temu'); fallo = true; continue; }
  }

  /* El código de referido, también como HTML estático (25-dic-2026): Temu verifica el sitio como
     fuente de tráfico pidiendo una URL donde se vea el código, y la tarjeta lo pinta con JS. */
  const nota = `<!-- temu-codigo:start (lo escribe scripts/sync-temu.mjs) -->\n<p class="cl-temu-nota">Algunos productos de esta lista son de Temu (enlace de afiliado). ¿Primera compra en la app de Temu? Usa el código <b>${TEMU_COD}</b> y obtén 30% de descuento; lo aplica Temu al pagar, así que los precios que ves aquí no lo incluyen.</p>\n<!-- temu-codigo:end -->\n`;
  const reN = /<!-- temu-codigo:start[\s\S]*?<!-- temu-codigo:end -->\r?\n/;
  if (reN.test(html)) html = html.replace(reN, nota);
  else if (html.includes('<!-- cmx-related:start -->')) html = html.replace('<!-- cmx-related:start -->', nota + '<!-- cmx-related:start -->');
  else { console.error(cat, ': no encontré dónde poner la nota del código'); fallo = true; continue; }

  const conDato = fichas.filter(f => Object.keys(f.especs || {}).length || f.capacidad || f.potencia).length;
  console.log(`${cfg.pagina}: ${fichas.length} productos de Temu (${conDato} con alguna característica del título), 1 de cada ${INTERCALAR + 1}`);
  if (APLICAR) fs.writeFileSync(file, html);
}
console.log(APLICAR ? 'escrito' : '(simulacro: --aplicar para escribir)');
if (fallo) process.exit(1);
