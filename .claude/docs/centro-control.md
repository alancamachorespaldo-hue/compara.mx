# Centro de Control

> **Léelo cuando** vas a republicar el Centro, cambiar el panel o entender dónde guarda lo que se captura.

## El panel y cómo se republica

**Toda la gestión de productos vive en el Centro de Control. El gestor queda fuera.** Lo decidió
Alan: un solo panel que controla todo, no dos que se pisan. Así que **nunca lo mandes al gestor**
—ni a abrirlo, ni a capturar ahí, ni a guardar y extraer— y cuando algo tenga que verse o tocarse
en un panel, el panel es el Centro.

| | Artifact | Se publica desde | Qué es hoy |
|---|---|---|---|
| **Centro de Control** | https://claude.ai/artifact/ECZ49Kif8wHJMpZa878g41 | `scripts/centro-control.html` + `scripts/centro-datos.json` publicado al lado **como `datos.json`** | **el panel**. Lee `datos.json` y escribe en su propia base de artifact (capacidades `db` y `user`): correcciones de `especs`, tareas y objetivos |
| Gestión Productos (gestor) | https://claude.ai/artifact/BTt8aRBCUZQNWvGAS81rTt | `scripts/admin-artifact.html` (desde `admin-template.html` con `generar-admin.js`) | **retirado como panel.** Se sigue generando y no se ha borrado, pero no se le manda a Alan |

Republicar el Centro: `node scripts/generar-centro.js` y publicar `scripts/centro-control.html`
con `files: {"datos.json": "scripts/centro-datos.json", "imagenes.json": "scripts/centro-imagenes/indice.json",
"analitica.json": "scripts/analitica.json", "bandeja-ids.json": "scripts/centro-bandeja-ids.json"}`
sobre esa URL, **más un archivo por categoría de la
bandeja**: cada `scripts/centro-bandeja/<clave>.json` va como `bandeja-<clave>.json` (el propio `generar-centro.js` lo recuerda al terminar). **Las cuatro fijas van siempre**: un publish
que solo mande `datos.json` conserva el
`imagenes.json` anterior (lo que no se nombra no se toca), así que las altas recientes saldrían sin
foto hasta la siguiente corrida de `generar-miniaturas.mjs`. `bandeja.json` —el de todas juntas—
**ya no existe**: se partió el 9-dic-2026 porque eran 6.5 MB que el Centro se bajaba enteros al
entrar a la bandeja aunque fueras a trabajar una sola categoría, y con la búsqueda ampliada se
iba a ~20 MB. Con «Todas las categorías» el Gestor enseña un resumen —las cuentas salen del
índice que `datos.json` ya trae en `bandeja.categorias`— y no baja ni una ficha hasta que eliges
categoría. **Leer el artifact antes de
republicar** (lo exige la herramienta y evita pisar lo que Alan haya guardado dentro de la página).

**La cara del Centro (30-dic-2026).** Barra lateral verde con el logo EN LÍNEA (SVG: la CSP del artifact bloquea imágenes de fuera), fuente Asap, iconos del menú en `ICO_NAV` (un módulo nuevo agrega ahí el suyo) y, en el Dashboard, «Lanzar en GitHub» con los workflows de todos los días. Un botón que copia lleva la clase `.copy` y recibe su icono solo.

**«Enlace UP» (1-ene-2027, Alan).** Un producto sin ficha de catálogo lleva en el Centro el botón «Enlace UP ↗» a su
publicación (`/up/MLMU…`; las motos sin número UP, a `articulo.mercadolibre.com.mx/MLM-…`), donde los demás tienen
«Ficha de catálogo». Sale de `upId` y `pubId` (el `itemId` de la base), que `generar-centro.js` solo manda si no hay
`mlId`. No es el enlace de afiliado: entrar a consultar no cuenta como clic nuestro.

**El Centro va aligerado (29-dic-2026).** `datos.json` no lleva los campos vacíos: `_vacios` dice cuáles eran y
`reponerVacios()` los devuelve al cargar; quien lea `centro-datos.json` desde un script no debe comparar con `=== null`.
En `imagenes.json` una foto repetida va una vez y las demás dicen `=<clave>`; las URL de origen viven aparte, en
`centro-imagenes-fuentes.json` (sin commit). **Las fotos se publican en partes**: `scripts/centro-imagenes/indice.json` como
`imagenes.json` y cada `N.json` como `imagenes-N.json` (unos 3 MB; un solo archivo de 12 MB no subía con la red lenta). Si un
publish «could not be attached», mandar los archivos por tandas, el índice al final. Ese día salieron de la bandeja 9,046 fichas que el generador de afiliados ya
había rechazado (`_afiliadoEstado: 'no_apto'` sin enlace): quedan como lápida, así que no se vuelven a buscar.

**`bandeja-ids.json`, y por qué es obligatorio (21-dic-2026).** Lo que capturas en la bandeja
—el enlace, el ✓/✗, la cola de publicar, la de eliminar— vive en la colección `bandeja` de la base
del Centro y deja de servir cuando el repo da esa ficha por `publicado` o `eliminado`. De eso se
encarga `banOlvidarPublicados()`, que **dejó de funcionar el 9-dic-2026**: al partir `bandeja.json`
por categoría, el Centro solo se baja la que estás mirando y `banVigente()` daba por vigente todo
lo que no tenía cargado, así que solo limpiaba la categoría abierta. El 21-dic la colección iba por
**14,365 documentos y 7.9 MB**, y el Centro se los baja ENTEROS al arrancar (`onSnapshot` sin
filtro + una copia profunda por documento): eso era la lentitud, antes de pintar nada.
`generar-centro.js` escribe ahora `scripts/centro-bandeja-ids.json` (198 KB: solo los IDS
pendientes, por categoría), que va al lado como `bandeja-ids.json` y le basta al Centro para saber qué sobra en todas. Si falta, no se borra nada y el Centro se comporta como antes: nunca se tira
captura por no haber podido comprobarlo. El borrado va **de 25 en 25 cada 250 ms**, no de golpe.

**UN BORRADO NO ES UN BORRADO HASTA QUE CORRE EL WORKFLOW.** Marcar «Eliminar» en la bandeja lo
esconde del Centro al instante, pero el producto sigue en `scripts/bandeja-nuevos.json` hasta que
corre `eliminar-bandeja.yml`, y mientras tanto la siguiente búsqueda de catálogo lo vuelve a
traer. Eso no se decía en ninguna parte y el 21-dic-2026 había **9,064 borrados sin aplicar en 20
categorías** (laptops 1,416, audífonos 989, televisiones 697). Ahora el resumen de la bandeja lo
enseña en rojo («N fichas que quitaste aquí siguen en el repo»), la columna se llama **«Quitados
sin aplicar»** y cuenta solo eso, y «Copiar para eliminar» funciona también **sin categoría
elegida**: copia todas las categorías de una, en tandas que quepan en el campo del workflow (~55,000 caracteres;
9,064 ids son tres tandas). Antes el botón solo existía dentro de una categoría, así que limpiar
20 eran 20 viajes al workflow — por eso nunca se hacían.
Son dos artifacts distintos: republicar el gestor no cambia nada en el Centro, que fue justo la
confusión del 25-nov-2026.

**El almacenamiento del Centro (bug del 28-nov-2026).** El Centro preguntaba por `window.claude`
al arrancar, y el runtime de claude.ai lo pone un momento después: la página creía estar fuera de
claude.ai y guardaba tareas, bandeja, ediciones y metas solo en ese navegador (respaldo local) —las
últimas tareas en la cuenta eran del 25-nov—. Ahora espera hasta 6 s a `window.claude`; dentro de
claude.ai nunca usa el respaldo local, y lo que había quedado ahí se sube a la cuenta la primera vez
que conecta (solo crea, nunca pisa). Una tarea que no llega a la cuenta queda en cola en el
dispositivo («sin sincronizar») y se reintenta sola. **No vuelvas a preguntar por `window.claude`
de forma síncrona**: siempre esperar a que aparezca. **Y los documentos que entrega la base llegan CONGELADOS** (solo
lectura): ponerles `o.id=…` lanzaba un error en modo estricto y la lista de tareas y de metas quedaba
vacía aunque la base las tuviera. Siempre trabajar sobre una copia (`pCopia(d.data())`).

**KPIs de la semana, junto a los objetivos (1-dic-2026).** Debajo de «Objetivos de la semana»
el Planificador enseña, de la MISMA semana elegida arriba, lo que pasó en el sitio: usuarios,
clics a tienda, páginas vistas (de GA4), impresiones y clics desde Google (de Search Console) y
publicaciones en redes. Así el trabajo y el resultado se leen de un tirón. Tres reglas que no
son capricho: el cambio contra la semana pasada compara los **mismos días transcurridos** (el
miércoles, tres contra tres; si no, cada lunes diría «caímos 70%»); **Search Console no se
compara mientras la semana va en curso** porque entrega la semana entera y cierra con ~3 días de
retraso, así que ahí solo se da la cifra de la semana pasada como referencia; y las cifras de
usuarios salen de `anTotales`, o sea la cifra exacta de GA4 cuando el periodo tiene una, nunca
una suma por fila. La **meta** de cada KPI se escribe en la misma tarjeta y se guarda en la
colección `kpis`, la misma de la sección Analítica: una meta puesta aquí se ve allá con su curva.

**Escribir la tarea como se dice (1-dic-2026).** Arriba de «Nueva tarea» hay un campo donde se
escribe de corrido —«hoy subir la categoría de comedores», «3 guías de Amazon de laptops el
viernes»— y `pEntender()` saca de ahí la fecha, el tipo de trabajo, la cantidad, la prioridad y
la categoría del sitio, y **rellena el formulario de abajo** en vez de guardar a ciegas: se ve
qué entendió y se corrige antes de agregar (Enter agrega). Lo que no reconoce lo deja en blanco;
nunca inventa un tipo que el texto no diga. Sin fecha escrita, es para hoy: esto es una lista de
pendientes, no un archivo. El texto se lee sobre una copia sin acentos de la MISMA largura y lo
reconocido se tacha por posición, no borrando trozos con expresiones regulares: así el título
sale del original tal como se escribió y nunca se queda vacío.

**Planificador: objetivos de la semana por tipo de trabajo** (colección `semanas`, un documento por
lunes `{objetivos:{tipo:meta}}`). Tipos: categorías nuevas, guías de Amazon, guías de ML, productos
dados de alta, categorías a la plantilla nueva, SEO, redes, mantenimiento, otro. Cada tarea lleva
`tipo` y `cantidad`; cuentan las HECHAS en la semana (con su cantidad) y aparte las programadas.

## Filtros, cola y edición

**Un filtro puesto se tiene que ver puesto (9-dic-2026).** Al elegir «Pausado (en cualquier
tienda)» en el desplegable, la lista salía recortada y nada en la pantalla decía por qué: ni el
chip de arriba ni el desplegable cambiaban de aspecto. Ahora el control con filtro se marca con
el color de la casa (`.inp.act`), el chip de los KPIs que corresponde al filtro lleva contorno, y
la fila «Viendo» lista **cada filtro activo con su ✕** (estado, motivo, texto, tienda, bajadas),
así que se quita uno sin perder los demás. «Quitar todos» aparece solo cuando hay más de uno.

**Del Centro a GitHub sin pasar por la máquina (9-dic-2026).** Pegar el enlace que le falta a un
producto es lo que más se hace en esta pantalla, así que el campo está **en el Resumen**, junto a
«Ficha de catálogo ↗»: se abre la ficha, se copia el enlace, se pega y se guarda, sin cambiar de
pestaña. Lleva el mismo `data-edi="linkML"` que el formulario de Editar, así que lo guarda
`ediGuardar()` con los mismos candados; esa función **parte de lo que ya estaba pendiente** y no
borra un precio o una pausa capturados antes, que es lo que pasaría si tomara como cambios solo
los campos que hay en pantalla.

Abajo, la barra enseña **«N cambios sin aplicar»** y, con «Ver y elegir ▾», **la cola entera con
casillas**: qué producto, de qué categoría, qué campo cambió, cuándo se guardó, y una ✕ para
sacarlo. «Copiar para publicar (N)» copia **solo lo marcado**, como JSON a secas —el único
formato que acepta el campo del workflow `aplicar-productos.yml`—. Nació de un caso real: al
pegar tres enlaces de smartwatches el botón copiaba también unas cafeteras guardadas otro día,
sin manera de ver qué llevaba el JSON. El botón «Copiar cambios» de dentro de la ficha sigue
donde estaba, con las instrucciones para la terminal alrededor. Un cambio que la base ya trae
**sale solo de la cola** (`ediOlvidarAplicados()`), que es lo que evita que «3 sin aplicar» se
quede ahí para siempre después de correr el workflow.

**Editar un producto desde el Centro** (pestaña «Editar» del detalle, 25-nov-2026): nombre, marca,
`precioML`, `precioAmz`, `linkML`, `linkAmz`, `mlId`, `activo`, `pausaML`, `pausaAmz` y
`_eliminado`. Se guarda en la colección `productos` de su `db` —**solo los campos que cambiaron**,
no la base entera, que es la diferencia con el gestor: una corrida de precios que ocurra mientras
el Centro está abierto ya no se pisa—. El botón «Copiar cambios» da el JSON y
`aplicar-productos.mjs` lo mete a la base y a la página. El alta va por la bandeja (ver `bandeja-altas.md`; por comando, `especs-por-id.mjs --nuevo=…`) y la baja la decide `precios-por-link.mjs`.

Camino viejo del gestor, por si hace falta tocarlo: leer el artifact con la herramienta Artifact,
`node scripts/extraer-artifact.js <html guardado>` y luego `node scripts/generar-admin.js`. El
artifact se reconstruye a sí mismo al guardar; si se edita `admin-template.html`, regenerar y
republicar.

## Los datos y las miniaturas

- `generar-centro.js` — resume la base y los reportes en `centro-datos.json`, que lee el **Centro de
  Control** (`scripts/centro-control.html`, publicado como artifact con ese JSON al lado, que ahí se
  llama `datos.json`). El Centro es **el panel** (ver el principio de este archivo); de
  este JSON solo lee: calcula si cada producto **se ve o no en la página** y por qué, con el mismo criterio con
  el que `sync-pausas.js` escribe el HTML. Su bloque `preciosLink` lleva al Centro cómo le fue a la
  última corrida de precios por enlace (cuándo, cuántos cambiaron, cuántos enlaces se vieron rotos,
  cuántos quedaron fuera por el tope de salto, si se frenó y si la API volvió); el dashboard avisa en
  rojo si la corrida se frenó o si lleva dos días o más sin pasar, porque un sitio con precios viejos
  no se queja solo.
- `generar-miniaturas.mjs [--categoria=a,b] [--forzar] [--concurrencia=8]` — las miniaturas del
  Centro, en `scripts/centro-imagenes.json`, que se publica en partes (`scripts/centro-imagenes/`: ver «El Centro va aligerado»; las parte este mismo script).
  Existe porque **el artifact corre con una CSP que bloquea toda imagen externa**: las URLs de
  `http2.mlstatic.com` y `m.media-amazon.com` que guarda la base son correctas —se abren en el
  navegador— pero dentro del Centro no cargan nunca y las tarjetas salían vacías (25-nov-2026). Lo
  único que pasa esa CSP son los bytes que viajan con el artifact, así que baja cada foto en tamaño
  miniatura y la guarda como `data:` URI con la clave `<categoria>:<id>`. No encoge nada: pide el
  tamaño chico al propio servidor (ML cambia la letra final, `…-F.jpg` → `…-I.webp`, 90 px y ~1.3 KB;
  Amazon con `_AC_SX90_`), porque redimensionar aquí pediría `sharp` y el repo no tiene build step.
  Es **incremental**: solo baja lo que no está o cuya URL de origen cambió, y borra la miniatura del
  producto que ya no está en la base. El Centro lo pide con `fetch` solo al abrir el Gestor, no al
  arrancar. Correrlo después de dar de alta productos o de `especs-por-id.mjs`, que es quien trae
  la imagen.

## Artifact del gestor viejo

- `extraer-artifact.js <archivo.html>` — pasa los datos de un artifact guardado a `merged-admin.json`. Además detecta
  bajadas de precio de Amazon capturadas con una versión del artifact que no las registraba (compara contra la base
  actual y escribe `_precioAmzAntes`/`_precioAmzFecha`). La base de comparación es `merged-admin.json` tal como está:
  no la confirmes (commit) hasta que el usuario termine de capturar precios, o se pierde la referencia.

## Lista completa para republicar

URL: https://claude.ai/artifact/ECZ49Kif8wHJMpZa878g41 · página: `scripts/centro-control.html` · leer el artifact antes.

| Se publica como | Sale de | Cuándo |
|---|---|---|
| `datos.json` | `scripts/centro-datos.json` | siempre |
| `imagenes.json` | `scripts/centro-imagenes/indice.json` | siempre |
| `analitica.json` | `scripts/analitica.json` | siempre |
| `bandeja-ids.json` | `scripts/centro-bandeja-ids.json` | siempre |
| `bandeja-<clave>.json` | cada `scripts/centro-bandeja/<clave>.json` | siempre |
| `imagenes-N.json` | cada `scripts/centro-imagenes/N.json` | cuando cambian las fotos |
| `visitantes.json` | `scripts/visitantes.json` (solo en la máquina) | si se regeneró; ver `analitica.md` |

Capacidades de la página: `{db, user, sample}` (`sample` es la de «Escribir con Claude»). Al republicar se omiten para conservar las que ya
tiene; si se pasan, van las tres.
