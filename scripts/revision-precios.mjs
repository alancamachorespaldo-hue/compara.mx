#!/usr/bin/env node
/**
 * revision-precios.mjs — Alan decide desde el celular los precios que frenó el tope (1-ene-2027).
 *
 * La corrida crea un issue con una lista de casillas y se lo asigna: GitHub le manda el correo, así
 * que ninguna dirección queda en el repo. Alan marca aprobar, rechazar o pausar y al final la casilla
 * «Enviar» (o cierra el issue): eso lanza .github/workflows/revision-precios.yml, que corre `resolver`.
 * Si el precio que ve es otro, lo escribe en un comentario: «2 = 3500» (número de la lista = precio).
 *
 *   node scripts/revision-precios.mjs publicar [--aplicar]
 *   node scripts/revision-precios.mjs resolver --cuerpo=archivo.md [--comentarios=archivo.txt] [--salida=resultado.md] [--aplicar]
 *
 * Sin --aplicar no escribe ni en la base ni en GitHub. Después de `resolver --aplicar` hay que correr
 * rehacer-sitio.mjs. `publicar` usa `gh` (GH_TOKEN en GitHub).
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ruta = f => join(ROOT, 'scripts', f);
const leer = f => JSON.parse(readFileSync(ruta(f), 'utf8'));
const ETIQUETA = 'revision-precios';
const MINIMO = 60;          // % de cambio desde el que se le pregunta: el mismo tope de la corrida
export const TOLERANCIA = 0.10; // cuánto puede moverse el precio y seguir siendo el que vio Alan
const pesos = n => '$' + Math.round(n).toLocaleString('es-MX');
// Los nombres los escriben los vendedores: sin esto un «@alguien» mandaría un correo a un extraño.
export const limpio = s => String(s || '').replace(/https?:\/\/|www\./gi, ' ').replace(/[|<>\[\]()`*_@#\\\r\n]/g, ' ').replace(/\s+/g, ' ').slice(0, 70).trim();
export const igual = (a, b) => a > 0 && b > 0 && Math.abs(a - b) / b <= TOLERANCIA;
const buscar = (db, clave) => {
  const i = clave.indexOf(':');
  return (db[clave.slice(0, i)] || []).find(p => String(p.id) === clave.slice(i + 1));
};

/** La ficha en Mercado Libre, SIN enlace de afiliado: la lista llega por correo y un `meli.la` ahí se juega la cuenta. */
export function fichaDe(f, p) {
  const ml = f.mlIdEnLink || f.mlId;
  if (ml) return 'https://www.mercadolibre.com.mx/p/' + ml;
  if (p.upId) return 'https://www.mercadolibre.com.mx/up/' + p.upId;
  return p.itemId ? 'https://articulo.mercadolibre.com.mx/' + String(p.itemId).replace(/^MLM-?/, 'MLM-') : null;
}

/** Los frenados que siguen sin resolver: ni pausados, ni rechazados, ni con otro precio ya escrito. */
export function pendientes(reporte, db) {
  return reporte.productos.filter(f => {
    if (f.estado !== 'salto' || !(Math.abs(f.variacion) > MINIMO)) return false;
    const p = buscar(db, f.categoria + ':' + f.id);
    return p && !p.pausaML && p.activo !== false && !p._eliminado && p.linkML === f.linkML
      && p.precioML === f.precioEnSitio && !igual(f.precioEnLink, p._saltoRechazado);
  }).sort((a, b) => a.variacion - b.variacion).map(f => ({ ...f, ficha: fichaDe(f, buscar(db, f.categoria + ':' + f.id)) }));
}

const ACCIONES = { aprobar: 'a', rechazar: 'r', pausar: 'p' };
const MARCA = /^\s*[-*] \[([ xX])\].*<!-- (a|r|p) ([\w]+:[\w.-]+) (\d+(?:\.\d+)?) -->\s*$/;

/** Casillas del issue → Map clave → { precio, n, marcadas:Set }. Lo que no tenga su marca se ignora. */
export function leerCuerpo(texto) {
  const m = new Map();
  let n = 0;
  for (const linea of String(texto || '').split(/\r?\n/)) {
    const titulo = /^### (\d+)\. /.exec(linea);
    if (titulo) n = Number(titulo[1]);
    const x = MARCA.exec(linea);
    if (!x) continue;
    const [, caja, accion, clave, precio] = x;
    const e = m.get(clave) || { precio: Number(precio), n, marcadas: new Set() };
    if (caja !== ' ') e.marcadas.add(accion);
    m.set(clave, e);
  }
  return m;
}

/**
 * Precios escritos en los comentarios: «2 = 3500», «2: $3,500», «#2 3500 pesos»; si la lista tiene un solo
 * producto basta el precio. Vale el último de cada uno. Un renglón con números que no se entiende se devuelve
 * en `raros`, para decírselo en vez de ignorarlo.
 */
export function leerEscritos(texto, cuerpo) {
  const casos = [...leerCuerpo(cuerpo)];
  const precios = new Map(), raros = [];
  const num = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)';
  const fin = '\\s*(?:pesos|mxn)?\\.?\\s*$';
  const conNumero = new RegExp('^\\s*#?(\\d{1,2})(?:\\s*[:=)-]\\s*|\\.\\s+|\\s+)\\$?\\s*' + num + fin, 'i');
  const solo = new RegExp('^\\s*\\$?\\s*' + num + fin, 'i');
  for (const linea of String(texto || '').split(/\r?\n/)) {
    const x = conNumero.exec(linea), y = !x && casos.length === 1 ? solo.exec(linea) : null;
    const caso = x ? casos.find(([, e]) => e.n === Number(x[1])) : y ? casos[0] : null;
    const precio = Number((x ? x[2] : y ? y[1] : '').replace(/,/g, ''));
    if (caso && precio > 0) precios.set(caso[0], precio);
    else if (/\d/.test(linea)) raros.push(limpio(linea));
  }
  return { precios, raros };
}

const ENVIAR = '- [ ] 📨 **Enviar mis respuestas**';

export function armarCuerpo(casos, previo = new Map()) {
  const l = ['Estos precios cambiaron más de ' + MINIMO + '% y **no se escribieron**: el sitio conserva el anterior.', '',
    '1. Toca el nombre y revisa que sea el mismo producto, nuevo y de un vendedor confiable.',
    '2. Marca **una** casilla en cada uno.',
    '3. ¿Ves **otro precio**? Escríbelo en un comentario, hasta abajo: el número del producto, un igual y el precio. Por ejemplo `2 = 3500`. Ese precio manda sobre la casilla.',
    '4. Al final marca **Enviar mis respuestas**. Hasta ese momento no se aplica nada.', '',
    'Lo que dejes sin marcar no cambia y te lo vuelvo a preguntar en la siguiente corrida.', ''];
  // Al poner al día una lista abierta cada producto conserva su número: puede haber comentarios que lo citan.
  const numero = (f, i) => previo.get(f.categoria + ':' + f.id)?.n || i + 1;
  const conserva = casos.every(f => previo.get(f.categoria + ':' + f.id)?.n);
  casos.forEach((f, i) => {
    const clave = f.categoria + ':' + f.id;
    const antes = previo.get(clave);
    const caja = a => (antes && igual(f.precioEnLink, antes.precio) && antes.marcadas.has(a) ? '[x]' : '[ ]');
    const fin = a => ` <!-- ${a} ${clave} ${f.precioEnLink} -->`;
    const nombre = /^https:\/\/[\w./-]+$/.test(f.ficha || '') ? `[${limpio(f.nombre)}](${f.ficha})` : limpio(f.nombre);
    const baja = f.variacion < 0;
    l.push('---', `### ${conserva ? numero(f, i) : i + 1}. ${nombre}`, '',
      `${baja ? '🔻 Baja' : '🔺 Sube'} **${Math.abs(f.variacion)}%**: de ${pesos(f.precioEnSitio)} a **${pesos(f.precioEnLink)}**`, '');
    if (f.mlId && f.mlIdEnLink && f.mlId !== f.mlIdEnLink) l.push('⚠ El enlace abre otra ficha: **' + limpio(f.tituloEnLink) + '**', '');
    if (f.saltoVeces) l.push(`Lleva ${f.saltoVeces} de 3 corridas con este precio; a la tercera se escribe solo.`, '');
    l.push(`- ${caja('a')} ✅ **Aprobar**: poner ${pesos(f.precioEnLink)}${fin('a')}`,
      `- ${caja('r')} ❌ **Rechazar**: dejar ${pesos(f.precioEnSitio)} y no volver a preguntar por este precio${fin('r')}`,
      `- ${caja('p')} ⏸ **Pausar**: quitar el producto del sitio${fin('p')}`, '');
  });
  l.push('---', ENVIAR, '');
  return l.join('\n') + '\n';
}

/** Lo que va en el correo: el informe solo, sin un enlace (pedido por Alan). */
export function armarInforme(casos) {
  return [`${casos.length === 1 ? 'Este precio cambió' : 'Estos ' + casos.length + ' precios cambiaron'} más de ${MINIMO}% y **no se ${casos.length === 1 ? 'escribió' : 'escribieron'}**: el sitio conserva el anterior.`, '',
    'Abre esta lista en la app de GitHub para ver cada producto y aprobar, rechazar o pausar. Las casillas aparecen en un minuto.', '',
    '| Producto | En el sitio | En Mercado Libre | Cambio |', '|---|---|---|---|',
    ...casos.map(f => `| ${limpio(f.nombre)} | ${pesos(f.precioEnSitio)} | ${pesos(f.precioEnLink)} | ${f.variacion > 0 ? '+' : ''}${f.variacion}% |`), ''].join('\n');
}

/** Qué hacer con lo marcado. Dos casillas en el mismo producto no se adivinan: se deja como está. */
export function decisiones(cuerpo, db, escritos = new Map()) {
  const d = { aprobar: [], rechazar: [], pausar: [], dudosas: [], sinMarcar: [] };
  for (const [clave, e] of leerCuerpo(cuerpo)) {
    const p = buscar(db, clave);
    const x = { clave, precio: e.precio, p, nombre: limpio(p?.nombre || clave) };
    if (!p || p.activo === false || p._eliminado) d.dudosas.push({ ...x, motivo: 'ya no está en el sitio' });
    else if (escritos.has(clave)) {
      // Un dedazo (350 por 3500) se publicaría como ofertón: lo que se sale mucho de los dos precios no entra.
      const v = escritos.get(clave), ref = [e.precio, p.precioML].filter(n => n > 0);
      if (v < Math.min(...ref) * 0.4 || v > Math.max(...ref) * 2.5) d.dudosas.push({ ...x, motivo: `escribiste ${pesos(v)} y se aleja demasiado de los otros precios; si es correcto, dile a Claude Code` });
      else d.aprobar.push({ ...x, precio: v, escrito: true });
    }
    else if (!e.marcadas.size) d.sinMarcar.push(x);
    else if (e.marcadas.size > 1) d.dudosas.push({ ...x, motivo: 'marcaste más de una casilla' });
    else d[Object.keys(ACCIONES).find(k => ACCIONES[k] === [...e.marcadas][0])].push(x);
  }
  return d;
}

const escribirJson = (f, obj) => {
  const raw = readFileSync(ruta(f), 'utf8');
  const sangria = /^\{\r?\n( +)/.exec(raw)?.[1].length || 0;
  writeFileSync(ruta(f), JSON.stringify(obj, null, sangria) + (raw.endsWith('\n') ? '\n' : ''));
};

function resolver(arg, APLICAR) {
  const cuerpo = readFileSync(arg('cuerpo'), 'utf8');
  const { precios, raros } = leerEscritos(arg('comentarios') ? readFileSync(arg('comentarios'), 'utf8') : '', cuerpo);
  const d = decisiones(cuerpo, leer('merged-admin.json'), precios);
  const l = [];
  const linea = (icono, x, texto) => l.push(`- ${icono} ${x.nombre}: ${texto}`);
  const hoy = new Date().toISOString().slice(0, 10);

  if (d.aprobar.length) {
    // Se vuelve a abrir el enlace: entre el correo y la decisión pudo cambiar el precio.
    // Lo que falle por red se reintenta; lo demás ya quedó decidido en la primera vuelta.
    let faltan = d.aprobar, filas;
    for (let intento = 1; faltan.length && intento <= 3; intento++) {
      const corrida = spawnSync(process.execPath, [ruta('precios-por-link.mjs'), '--todas', '--solo=' + faltan.map(x => x.clave).join(','),
        ...[['--aprobados=', false], ['--escritos=', true]].map(([op, e]) => op + faltan.filter(x => !!x.escrito === e).map(x => x.clave + '=' + x.precio).join(',')), '--forzar', ...(APLICAR ? ['--aplicar'] : [])], { cwd: ROOT, stdio: 'inherit' });
      // Si se cayó, que falle todo: el workflow reabre la lista y avisa, en vez de decir «Listo».
      if (corrida.status !== 0) throw new Error('precios-por-link.mjs terminó mal (' + corrida.status + ')');
      filas = new Map(leer('precios-link-report.json').productos.map(f => [f.categoria + ':' + f.id, f]));
      faltan = faltan.filter(x => filas.get(x.clave)?.estado === 'error');
    }
    const db = leer('merged-admin.json');
    const hist = leer('historico-precios.json');
    for (const x of d.aprobar) {
      const f = filas.get(x.clave), p = buscar(db, x.clave);
      const bien = f && ['ok', 'sin_cambio'].includes(f.estado) && (!APLICAR || p?.precioML === f.precioEnLink);
      if (!bien) {
        const motivo = f?.estado === 'error' ? 'no pude abrir el enlace' : f?.estado === 'salto' ? `el enlace ya no da ${pesos(x.precio)}, hoy da ${pesos(f.precioEnLink)}`
          : 'el enlace ya no abre ese producto a la venta';
        linea('⚠', x, `**no se cambió**: ${motivo}. Si sigue igual, te lo vuelvo a preguntar en la siguiente corrida`);
        continue;
      }
      linea('✅', x, `quedó en ${pesos(f.precioEnLink)}` + (x.escrito && f.precioLeido ? `, como escribiste. Ojo: a mí el enlace me da ${pesos(f.precioLeido)}, así que la próxima corrida puede cambiarlo` : igual(f.precioEnLink, x.precio) ? '' : `; ya no estaba en ${pesos(x.precio)}`));
      // Una bajada así casi siempre es que antes vendía alguien caro. Se pone el precio sin presumirla
      // como oferta: fuera el ancla y el histórico empieza hoy (historico-precios.js lo vuelve a crear).
      if (f.precioEnLink < x.p.precioML * (1 - MINIMO / 100)) {
        delete p._precioMLAntes; delete p._precioMLFecha;
        delete hist.series[x.clave.replace(':', '|')];
      }
    }
    if (APLICAR) { escribirJson('merged-admin.json', db); escribirJson('historico-precios.json', hist); }
  }

  const db = leer('merged-admin.json');
  for (const x of d.rechazar) {
    const p = buscar(db, x.clave);
    p._saltoRechazado = x.precio; delete p._saltoPrecio; delete p._saltoVeces;
    linea('❌', x, `se queda en ${pesos(p.precioML)}`);
  }
  for (const x of d.pausar) {
    const p = buscar(db, x.clave);
    // Sin _pausaAuto: es una pausa a mano y ningún script la levanta.
    p.pausaML = true; delete p._pausaAuto; p._motivoPausa = 'pausado por Alan en la revisión de precios'; p._pausaFecha = hoy;
    linea('⏸', x, 'ya no sale en el sitio');
  }
  if (APLICAR && (d.rechazar.length || d.pausar.length)) escribirJson('merged-admin.json', db);
  for (const x of d.dudosas) linea('⚠', x, x.motivo + '; no se tocó');
  for (const t of raros) l.push(`- ⚠ No entendí «${t}» en tu comentario. Escríbelo así: \`2 = 3500\``);
  for (const x of d.sinMarcar) linea('▫', x, 'sin marcar; te lo vuelvo a preguntar en la siguiente corrida');

  const hubo = d.aprobar.length + d.rechazar.length + d.pausar.length;
  const texto = (hubo ? '**Ya revisé lo que marcaste.** Los cambios salen en el sitio en unos minutos.' : 'No había nada marcado que aplicar; no cambió nada.') + '\n\n' + l.join('\n') + '\n';
  console.log('\n' + texto);
  if (arg('salida')) writeFileSync(arg('salida'), texto);
  if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `hubo=${hubo ? 'si' : 'no'}\n`, { flag: 'a' });
}

async function publicar(APLICAR) {
  const r = leer('precios-link-report.json');
  const casos = pendientes(r, leer('merged-admin.json'));
  const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8' }).trim();
  const abiertos = JSON.parse(gh('issue', 'list', '--label', ETIQUETA, '--state', 'open', '--json', 'number,body', '--limit', '20') || '[]');
  const viejo = abiertos[0];
  const previo = leerCuerpo(viejo?.body);
  const cuerpo = armarCuerpo(casos, previo);
  const nuevos = casos.filter(f => !igual(f.precioEnLink, previo.get(f.categoria + ':' + f.id)?.precio));
  console.log(`Por revisar: ${casos.length} · nuevos: ${nuevos.length} · lista abierta: ${viejo ? viejo.number : 'ninguna'}`);
  if (!APLICAR) { console.log('\n' + armarInforme(casos) + '\n' + cuerpo); return; }

  const tmp = mkdtempSync(join(tmpdir(), 'rev-'));
  const archivo = join(tmp, 'cuerpo.md');
  writeFileSync(archivo, cuerpo);
  try {
    // Solo una lista NUEVA manda correo. Si no hay casos nuevos se pone al día la que ya tiene.
    if (viejo && casos.length && !nuevos.length) gh('issue', 'edit', String(viejo.number), '--body-file', archivo);
    else if (casos.length) {
      gh('label', 'create', ETIQUETA, '--color', '006847', '--description', 'Precios que Alan aprueba, rechaza o pausa', '--force');
      const dueno = process.env.GITHUB_REPOSITORY_OWNER;
      // GitHub manda por correo el texto con el que NACE la lista, y no avisa de las ediciones: nace como informe
      // sin enlaces y un minuto después, ya enviado el correo, se le ponen los enlaces y las casillas.
      const informe = join(tmp, 'informe.md');
      writeFileSync(informe, armarInforme(casos));
      const url = gh('issue', 'create', '--title', `Revisar ${casos.length} ${casos.length === 1 ? 'precio' : 'precios'} de la corrida del ${r.fecha}`,
        '--body-file', informe, '--label', ETIQUETA, ...(dueno ? ['--assignee', dueno] : []));
      console.log(url);
      for (let i = 1; ; i++) {
        await new Promise(r => setTimeout(r, i === 1 ? 60000 : 10000));
        try { gh('issue', 'edit', url.split('/').pop(), '--body-file', archivo); break; }
        catch (e) { if (i >= 5) throw e; }
      }
    }
    // Las cierra el robot, y un cierre suyo no aplica nada (el workflow exige que cierre el dueño).
    if (!casos.length || nuevos.length) for (const a of abiertos) gh('issue', 'close', String(a.number), '--reason', 'not planned');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = n => process.argv.find(a => a.startsWith(`--${n}=`))?.slice(n.length + 3);
  const APLICAR = process.argv.includes('--aplicar');
  if (process.argv[2] === 'publicar') await publicar(APLICAR);
  else if (process.argv[2] === 'resolver' && arg('cuerpo')) resolver(arg, APLICAR);
  else { console.error('Uso: revision-precios.mjs publicar | resolver --cuerpo=archivo [--aplicar]'); process.exit(1); }
}
