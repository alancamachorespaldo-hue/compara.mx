#!/usr/bin/env node
/**
 * productos-up.mjs — productos de Mercado Libre SIN ficha de catálogo (páginas `/up/MLMU…`).
 *
 * El catálogo de la API no los trae. Se leen en el Chrome de Alan (scripts/up/navegador.js), aquí se
 * filtran y se arman los bloques de 30, Alan saca los enlaces y `aplicar-nuevos.mjs --up` los publica
 * con los mismos candados de siempre. Procedimiento: skill comparalo-obtener-productos-up-ml.
 *
 *   preparar --categoria=K [--paginas=3]            direcciones de búsqueda
 *   filtrar  --categoria=K <leido.txt> --suma=N     aplica las reglas y guarda el lote
 *            [--ventas=50] [--stock=5] [--estrellas=4]
 *   bloques  --categoria=K                          total y direcciones por generar, de 30 en 30
 *   enlaces  --categoria=K <pegado.txt> [--cerrar]  abre cada meli.la y lo asigna a su producto
 *   especs   --categoria=K <leido.txt> --suma=N     características de los que tienen enlace
 *   publicar --categoria=K                          escribe el JSON para aplicar-nuevos.mjs
 *
 * Todo vive en scripts/productos-up.json, con la misma forma que bandeja-nuevos.json. Un producto
 * rechazado queda ahí anotado, para no volver a ofrecerlo.
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { entradas } from './categorias.js';
import { resolverAfiliado } from './resolver-afiliado.js';
import { mapearEspecs } from './descubrir-catalogo.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const LOTES = resolve(ROOT, 'scripts/productos-up.json');
const [orden, ...resto] = process.argv.slice(2);
const arg = (n, def) => resto.find(a => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=') ?? def;
const archivo = resto.find(a => !a.startsWith('--'));
const salir = m => { console.error('⛔ ' + m); process.exit(1); };
const leer = p => JSON.parse(readFileSync(p, 'utf8'));

const pedida = arg('categoria');
const hallada = entradas().find(([k, c]) => c.principal !== false && (k === pedida || c.datos === pedida));
if (!hallada) salir(`Categoría "${pedida ?? ''}" no registrada. Hay: ${entradas().filter(([, c]) => c.principal !== false).map(([, c]) => c.datos).join(', ')}`);
const cat = hallada[1], K = cat.datos, cfg = cat.descubrir ?? {};

const todo = existsSync(LOTES) ? leer(LOTES) : { categorias: {} };
const lote = (todo.categorias[K] ??= { productos: [] });
const guardar = () => { lote.actualizado = new Date().toISOString(); writeFileSync(LOTES, JSON.stringify(todo, null, 1) + '\n'); };
const url = p => `https://www.mercadolibre.com.mx/producto/up/${p.id}`;

/** La misma suma que `upSuma` del navegador: detecta un dato mal copiado. */
function lineasComprobadas() {
  if (!archivo) salir('falta el archivo con lo leído');
  const l = readFileSync(resolve(archivo), 'utf8').split(/\r?\n/).filter(x => x.trim());
  let h = 5381; for (const c of l.join('\n')) h = (h * 33 + c.codePointAt(0)) % 4294967291;
  if (String(h) !== arg('suma')) salir(`la suma no coincide (${h} contra ${arg('suma')}): se copió mal alguna línea. No se guardó nada.`);
  return l;
}

/** Los nombres con que la publicación enseña los atributos que usa la categoría: nombre → ID de ML. */
async function atributos(solo) {
  const usados = new Set(solo ?? [...Object.keys(cfg.mapa ?? {}), ...Object.values(cfg.grupos ?? {}).flatMap(g => Object.values(g).filter(v => typeof v === 'string' && /^[A-Z_0-9]{3,}$/.test(v))),
    ...Object.values(cfg.banderas ?? {}).flatMap(b => Object.values(b)), 'BRAND', 'MODEL', 'LINE', 'GTIN']);
  const m = new Map();
  for (const c of cfg.categoriasML ?? []) {
    const r = await fetch(`https://api.mercadolibre.com/categories/${c}/attributes`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) salir(`Mercado Libre no dio los atributos de ${c} (${r.status})`);
    for (const a of await r.json()) if (usados.has(a.id) && !m.has(a.name)) m.set(a.name, a.id);
  }
  return m;
}

const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

if (orden === 'preparar') {
  const paginas = Number(arg('paginas', 3));
  const terminos = arg('terminos')?.split(',') ?? cfg.terminos ?? [cat.titulo];
  // La ruta de la categoría («computacion/laptops-accesorios/laptops»): sin ella salen fundas y refacciones.
  let ruta = '';
  if (cfg.categoriasML?.length) {
    const r = await fetch(`https://api.mercadolibre.com/categories/${cfg.categoriasML[0]}`, { signal: AbortSignal.timeout(20000) });
    if (r.ok) ruta = (await r.json()).path_from_root.map(c => norm(c.name).split(' ').filter(p => !/^(y|e|o|de|del|para|la|el|los|las|a|en)$/.test(p)).join('-')).join('/') + '/';
  }
  console.log(`${cat.titulo} (${K}) · ${terminos.length} búsquedas × ${paginas} páginas`);
  for (const t of terminos) for (let i = 0; i < paginas; i++)
    console.log(`https://listado.mercadolibre.com.mx/${ruta}nuevo/${norm(t).replace(/ /g, '-')}${i ? `_Desde_${i * 48 + 1}` : ''}_NoIndex_True`);
  console.log(`\nupResumen(ids, ${JSON.stringify(cfg.clase ? [...(await atributos(cfg.clase.atributos)).keys()] : [])})`);
  if (!cfg.mapa) console.log('\n⚠ Esta categoría no tiene mapa de características: se escriben a mano, como en motos.');
} else if (orden === 'filtrar') {
  const min = { ventas: Number(arg('ventas', 50)), stock: Number(arg('stock', 5)), estrellas: Number(arg('estrellas', 4)) };
  const base = leer(resolve(ROOT, 'scripts/merged-admin.json'))[K] ?? [];
  const enBase = new Set(base.flatMap(p => [p.itemId, p.upId]).filter(Boolean));
  const vistos = new Set(lote.productos.flatMap(p => [p.id, p.itemId]));
  const fuera = {}; let entran = 0;
  for (const l of lineasComprobadas()) {
    const [id, itemId, dominio, cond, ventas, stock, precio, est, res, rep, vendedor, clase, ...n] = l.split('|');
    const no = m => { fuera[m] = (fuera[m] ?? 0) + 1; };
    if (itemId === 'x') { no('ya no existe'); continue; }
    if (!/^MLMU\d+$/.test(id) || !/^MLM\d+$/.test(itemId)) { no('sin número de publicación'); continue; }
    if (enBase.has(id) || enBase.has(itemId)) { no('ya está en el sitio'); continue; }
    if (vistos.has(id) || vistos.has(itemId)) { no('ya salió en un lote anterior'); continue; }
    if (cfg.dominios?.length && !cfg.dominios.includes(dominio)) { no('es de otra categoría'); continue; }
    if (cfg.clase && !cfg.clase.rx.test(clase + (cfg.clase.atributos.includes('@nombre') ? ' ' + n.join('|') : ''))) { no('es de otra categoría'); continue; }
    if (cond !== 'new') { no('no es nuevo'); continue; }
    if (Number(ventas) < min.ventas) { no(`menos de ${min.ventas} ventas`); continue; }
    if (!(Number(stock) > min.stock)) { no(`${min.stock} piezas o menos`); continue; }
    if (est && Number(est.replace(',', '.')) < min.estrellas) { no(`calificación menor a ${min.estrellas}`); continue; }
    if (/^[12]_/.test(rep)) { no('vendedor con mala reputación (no da enlace)'); continue; }
    vistos.add(id); vistos.add(itemId); entran++;
    lote.productos.push({ id, itemId, up: true, categoria: K, estado: 'por_enlazar', nombre: n.join('|'), vendedor: vendedor || null,
      ventas: Number(ventas), stock: Number(stock), precioLeido: Number(precio) || null, estrellas: Number(est.replace(',', '.')) || null,
      resenas: Number(res) || null, dominio, detectadoEn: new Date().toISOString(), linkML: null });
  }
  guardar();
  console.log(`Entran ${entran}. Fuera:`); for (const [m, c] of Object.entries(fuera)) console.log(`  ${c} · ${m}`);
} else if (orden === 'bloques') {
  const l = lote.productos.filter(p => p.estado === 'por_enlazar').sort((a, b) => b.ventas - a.ventas);
  console.log(`TOTAL: ${l.length} enlaces en ${Math.ceil(l.length / 30)} bloque(s)`);
  for (let i = 0; i < l.length; i += 30) console.log(`\nBloque ${i / 30 + 1} (${Math.min(30, l.length - i)})\n` + l.slice(i, i + 30).map(url).join('\n'));
} else if (orden === 'enlaces') {
  if (!archivo) salir('falta el archivo con lo que pegó Alan');
  const links = [...new Set(readFileSync(resolve(archivo), 'utf8').match(/https:\/\/meli\.la\/\w+/g) ?? [])];
  const espera = lote.productos.filter(p => p.estado === 'por_enlazar');
  let bien = 0, i = 0; const mal = [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < links.length) {
      const link = links[i++];
      const r = await resolverAfiliado(link).catch(e => ({ ok: false, motivo: e.message }));
      // Se asigna por el producto que ABRE, no por el orden en que se pegó.
      const p = r.ok && espera.find(x => x.itemId === r.itemId || x.id === r.upId);
      if (!p) { if (!lote.productos.some(x => x.linkML === link)) mal.push(`${link} → ${r.ok ? `abre otra cosa: ${String(r.titulo).slice(0, 50)}` : r.motivo}`); continue; }
      if (!r.afiliado) { mal.push(`${link} → no lleva nuestra cuenta de afiliado`); continue; }
      if (r.pausada || !(r.precio > 0)) { p.estado = 'eliminado'; p._motivoBaja = 'pausada'; mal.push(`${p.id} → ya está pausada`); continue; }
      Object.assign(p, { estado: 'con_enlace', linkML: link, precioML: r.precio, imagen: r.imagen }); bien++;
    }
  }));
  const sin = lote.productos.filter(p => p.estado === 'por_enlazar');
  // --cerrar: Alan ya devolvió todos los bloques; lo que quedó sin enlace no se vuelve a ofrecer.
  if (resto.includes('--cerrar')) for (const p of sin) { p.estado = 'eliminado'; p._motivoBaja = 'sin_enlace'; }
  guardar();
  console.log(`${links.length} enlaces · ${bien} comprobados · ${mal.length} con problema · ${sin.length} productos sin enlace`);
  for (const m of mal) console.log('  ⚠ ' + m);
  const ids = lote.productos.filter(p => p.estado === 'con_enlace' && !p._mlAtributos).map(p => p.id);
  if (ids.length) console.log(`\nPara el navegador:\nupEspecs(${JSON.stringify(ids)}, ${JSON.stringify([...(await atributos()).keys()])})`);
} else if (orden === 'especs') {
  const pares = [...await atributos()]; let n = 0;
  const base = leer(resolve(ROOT, 'scripts/merged-admin.json'))[K] ?? [];
  for (const l of lineasComprobadas()) {
    const [id, fotos, ...attrs] = l.split('|');
    const p = lote.productos.find(x => x.id === id && x.estado === 'con_enlace');
    if (!p) { console.log(`  ⚠ ${id}: no está en espera`); continue; }
    const a = { _DOMAIN: p.dominio }; p._mlAtributos = {};
    for (const s of attrs) { const k = s.indexOf(':'); const par = pares[Number(s.slice(0, k))]; if (par) { a[par[1]] = s.slice(k + 1).replace(/^(\d{1,3}),(\d{3})(?=\s*(W|mL|mAh)$)/, '$1$2'); /* «1,500 W»: la coma de millares hacía perder la potencia */ p._mlAtributos[par[0]] = s.slice(k + 1); } }
    p.especs = mapearEspecs(a, cfg);
    // Las dos claves con las que las páginas de celulares buscan a qué modelo pertenece.
    if (cat.tipo === 'familias') { if (a.MODEL) p.especs.modeloML = a.MODEL; if (a.LINE) p.especs.lineaML = a.LINE; }
    p.marca = a.BRAND ?? null; p.modelo = a.MODEL ?? null; p.gtin = (a.GTIN ?? '').split(/[,;]/).map(s => s.trim()).filter(s => /^\d{8,14}$/.test(s));
    p.imagenes = fotos.split(',').filter(Boolean).map(f => `https://http2.mlstatic.com/D_NQ_NP_${f}-F.jpg`);
    p.imagen ??= p.imagenes[0] ?? null;
    n++;
  }
  // El mismo modelo con otro vendedor SÍ entra (decisión de Alan, 31-dic-2026): se distingue por el vendedor.
  const claves = cfg.firma;
  const firma = p => { const v = claves ? claves.map(k => norm(p.especs?.[k] ?? p[k])) : [norm(p.nombre)]; return v.every(Boolean) ? [norm(p.marca), ...v].join('|') : 'n|' + norm(p.nombre); };
  const cuenta = new Map(); const listos = lote.productos.filter(p => p.estado === 'con_enlace' && p.especs);
  for (const p of [...base.filter(b => b.activo !== false && !b._eliminado), ...listos]) cuenta.set(firma(p), (cuenta.get(firma(p)) ?? 0) + 1);
  for (const p of listos) p.repetido = cuenta.get(firma(p)) > 1;
  guardar();
  console.log(`${n} con características · ${listos.filter(p => p.repetido).length} del mismo modelo que otro (entran con el nombre del vendedor)`);
  for (const p of listos) { const f = (cfg.obligatorias ?? []).filter(k => p.especs[k] == null); console.log(`  ${p.id} · ${p.nombre.slice(0, 55)} · ${JSON.stringify(p.especs).slice(0, 230)}${f.length ? ` · ⚠ falta ${f.join(', ')}` : ''}`); }
} else if (orden === 'publicar') {
  const l = lote.productos.filter(p => p.estado === 'con_enlace' && p.especs);
  if (!l.length) salir('no hay productos con enlace y características');
  const sal = resolve(ROOT, `scripts/up/publicar-${K}.json`);
  writeFileSync(sal, JSON.stringify({ categoria: K, publicar: l.map(p => ({ id: p.id })) }));
  console.log(`${l.length} listos. Ensayo:\n  node scripts/aplicar-nuevos.mjs scripts/up/publicar-${K}.json --up\nPublicar: la misma línea con --aplicar`);
} else salir('Orden: preparar | filtrar | bloques | enlaces | especs | publicar');
