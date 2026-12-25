#!/usr/bin/env node
/* sync-temu.mjs [--aplicar] — PILOTO (25-dic-2026).
   Mete en el listado de una categoría los productos de Temu que dejó la captura del panel de
   afiliado (scripts/temu-captura.json), ENTREMEZCLADOS con los de Mercado Libre (decisión de
   Alan, 25-dic-2026).

   Cómo: un bloque propio entre `/*TEMU:start*\/` y `/*TEMU:end*\/`, justo antes del bloque de
   pausas, que hace `productos.push(...)`. No toca el array de ML a propósito: ese array lo
   reescriben precios-por-link, sync-pausas y las altas, y un producto sin `linkML` dentro de él
   lo tratarían como un producto de ML sin tienda. Cada ficha lleva su oferta en
   `ofertas: [{ tienda: 'temu', link, precio, fecha }]`, que es lo que pinta `cmx-list.js`
   (temuBox), y la página declara `intercalar: N` para que no se vayan todas al final.

   Lo que NO se escribe, a propósito:
   · `precioLista` («precio de mercado», −77 %, −88 %): no es un precio anterior medido.
   · Asistente de voz: ninguna lo trae y no se deduce.
   · Características que el título no dice con un número o una palabra clara.
   El precio es el del día de la captura y la tarjeta lo dice («Precio del 25 dic»).
*/
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const APLICAR = process.argv.includes('--aplicar');
const PAGINA = 'tecnologia/bocinas/index.html';
const INTERCALAR = 3;   // una de Temu cada 3 de Mercado Libre

const MARCAS = [[/zealot/i, 'ZEALOT'], [/xiaomi/i, 'Xiaomi'], [/link\s?bits/i, 'Linkbits'], [/t&g|\btg\d/i, 'T&G'],
  [/kbroad/i, 'KBroad'], [/newrixing/i, 'Newrixing'], [/aek-?cyber/i, 'AEK-CYBER']];
const marcaDe = n => (MARCAS.find(([re]) => re.test(n)) || [, 'Sin marca'])[1];
const potenciaDe = n => { const m = /(\d+(?:\.\d+)?)\s?W\b/.exec(n); return m ? `${m[1]} W` : null; };
const alimentacionDe = n => /barra de sonido para tv/i.test(n) ? null : /port[aá]til|recargable|bater[ií]a/i.test(n) ? 'Batería' : null;

const cap = JSON.parse(fs.readFileSync(path.join(RAIZ, 'scripts/temu-captura.json'), 'utf8'));
const fecha = cap.capturado.slice(0, 10);
const prods = cap.productos.filter(p => p.linkTemu && /^https:\/\/temu\.to\/k\//.test(p.linkTemu) && typeof p.precio === 'number' && p.precio > 0);

const fichas = prods.map(p => {
  const especs = {};
  const pot = potenciaDe(p.nombre); if (pot) especs.potencia = pot;
  const ali = alimentacionDe(p.nombre); if (ali) especs.alimentacion = ali;
  return {
    id: 'temu-' + p.goodsId,
    nombre: p.nombre,
    marca: marcaDe(p.nombre),
    linkML: null, precioML: null, linkAmz: null, precioAmz: null,
    imagen: p.img,
    estrellas: p.calificacion, resenas: p.resenas, vendidos: p.ventas,
    especs,
    ofertas: [{ tienda: 'temu', goodsId: p.goodsId, link: p.linkTemu, precio: p.precio, fecha }],
  };
});

const bloque = '/*TEMU:start (lo escribe scripts/sync-temu.mjs desde scripts/temu-captura.json; no editar a mano)*/\n'
  + 'productos.push(\n' + fichas.map(f => '  ' + JSON.stringify(f)).join(',\n') + '\n);\n/*TEMU:end*/\n';

const file = path.join(RAIZ, PAGINA);
let html = fs.readFileSync(file, 'utf8');

// 1) Quita la sección aparte del primer piloto, si sigue ahí.
html = html.replace(/\n?\s*<!-- cmx-temu:start[\s\S]*?<!-- cmx-temu:end -->/, '');
html = html.replace(/\n<link rel="stylesheet" href="\/assets\/css\/cmx-temu\.css">/, '');

// 2) El bloque de productos, antes del de pausas.
const re = /\/\*TEMU:start[\s\S]*?\/\*TEMU:end\*\/\n/;
if (re.test(html)) html = html.replace(re, bloque);
else {
  const i = html.indexOf('/*PAUSAS*/');
  if (i < 0) { console.error('No encontré /*PAUSAS*/ en', PAGINA); process.exit(1); }
  html = html.slice(0, i) + bloque + html.slice(i);
}

// 3) Intercalar en el orden por defecto.
if (!/intercalar:\s*\d+/.test(html)) {
  html = html.replace(/(CmxList\.init\(\{\s*\n\s*items: productos,)/, `$1\n    intercalar: ${INTERCALAR},`);
  if (!/intercalar:\s*\d+/.test(html)) { console.error('No pude poner `intercalar` en CmxList.init'); process.exit(1); }
}

// Comprobación: el bloque tiene que ser JS válido antes de escribir.
try { new Function('productos', bloque); } catch (e) { console.error('El bloque generado no es JS válido:', e.message); process.exit(1); }

console.log(`${PAGINA}: ${fichas.length} productos de Temu, intercalados 1 de cada ${INTERCALAR + 1}`);
if (APLICAR) { fs.writeFileSync(file, html); console.log('escrito'); }
else console.log('(simulacro: --aplicar para escribir)');
