# Precios y enlaces de afiliado

> **Léelo cuando** vas a tocar precios, enlaces de Mercado Libre, productos pausados, muertos o que no se ven, o `precios-por-link.mjs`.

## El proceso de datos y qué pasa con lo caído

- **EL PROCESO DE DATOS (nov-2026). Los precios ya no salen de la API.** El 23-nov-2026
  Mercado Libre cerró `/products/{id}/items` con `403 PA_UNAUTHORIZED_RESULT_FROM_POLICIES`
  (`blocked_by: PolicyAgent`): sin token, con las dos apps, con token de usuario y de
  aplicación, desde la máquina local y desde Actions, y también con productos de otros países.
  No es la cuenta, ni la app, ni el token, ni el código; no hubo aviso en el changelog y hay un
  caso de soporte abierto (497988778). **Lo único cerrado son los precios**: `/products/{id}`
  sigue dando 200 con nombre, atributos, imágenes y `status`. De ahí el reparto de hoy:

  | Dato | De dónde sale |
  |---|---|
  | Características, imagen, nombre, ¿sigue existiendo? | API, `/products/{id}` → `especs-por-id.mjs` |
  | Enlace de afiliado | **a mano**, pegado en el Centro (no hay API que lo dé) |
  | Precio | la página del enlace de afiliado → `precios-por-link.mjs` |

  **Alta de un producto:** por la bandeja del Centro (ver `bandeja-altas.md`). Entra apagado; publicarlo es decisión de Alan. También se puede de una, por comando: `especs-por-id.mjs --nuevo=cat:MLM…:enlace --aplicar`.
  **Mantenimiento:** `precios-por-link.mjs` por categoría o `--todas`, en `precios-por-link.yml`, que corre a las 7:00, 13:00 y 20:00 CDMX (ver «Las tres corridas» en `workflows.md`).

  **Qué pasa con lo caído** (lo decide `precios-por-link.mjs`, no hay que acordarse de nada):
  · **Pausada en ML** → se pausa y empiezan **5 días de gracia** (`--dias-gracia`), con los días
  restantes a la vista en el reporte y en el Centro. Si a los 5 días sigue pausada, se borra.
  · **Ya no existe** (404 de `/products/{id}`) → se borra de una; un catálogo borrado no vuelve.
  · **Enlace muerto** → no se borra el producto, se retira el enlace: el catálogo sigue vivo, lo
  que murió es nuestro enlace, y con pegarle uno nuevo vuelve.
  · **Cae en la "tarjeta por defecto del perfil"** (estado `tarjeta_defecto`) → **el producto ya
  no existe: se borra**, confirmado en DOS corridas como un enlace muerto, porque esto se deduce
  de raspar una página. Esa tarjeta no es un enlace nuestro apuntando mal: cuando el destino
  desaparece, ML le devuelve al usuario **sus propias búsquedas recientes**, y en esta cuenta eso
  son gafas inteligentes (de cuando se armó `/tecnologia/lentes-inteligentes/`). Así que el
  `MLM2051584545` que sale en los reportes no tiene nada que ver con el producto ni con el enlace:
  es el síntoma de que el producto murió. No se le busca enlace nuevo ni se deja esperando.
  **Ese ID cambia con el tiempo**, porque son las búsquedas recientes de la cuenta: el 27-nov-2026
  la tarjeta por defecto era `MLM29490409`, una proteína Isolate (de cuando se armó el alta de
  `/suplementos/proteina/`), no las gafas. Por eso `precios-por-link.mjs` la detecta por repetición
  y la recuerda en `tarjetaDefecto` en vez de llevar el ID escrito: no hay un ID fijo que buscar.
  **Y puede venir SIN catálogo** (26-dic-2026): ese día era una publicación suelta, la proteína
  «Birdman Falcon 1.9kg + Creatina», con `mlId` en null, así que 65 productos muertos pasaron por
  `salto` y cinco anunciaron el precio de la proteína. Ahora también se reconoce por TÍTULO: el
  mismo en 3 o más productos que no se le parecen (`DEFECTO_MIN`, recordado en
  `tarjetaDefectoTitulos`). `--solo=categoria:id,…` revisa nada más esos productos.
  Hasta el 25-nov-2026 esto se trataba como `link_roto` —se retiraba el enlace y el producto se
  quedaba esperando uno que nunca iba a llegar—; ese día Alan lo aclaró, se borraron a mano los 8
  celulares que seguían en esa cola y la corrida pasó a borrarlos sola.
  **Borrar es borrar**: el objeto sale de `merged-admin.json` *y* del array de su página, en ese
  orden (al revés, nada quedaría en la base que le dijera a `sync-pausas.js` que esa tarjeta
  sobra, y se quedaría anunciada para siempre). Queda copia completa en
  `scripts/papelera-productos.json`.

  Se retiraron: `ml-update.js`, `ml-report.json`, `update-prices.yml` y los cinco
  `update-prices-<categoria>.yml`. `revisar-disponibilidad.yml` quedó a mano. `generar-admin.js`
  ya no aplica precios: solo lee el reporte para enseñarlo en el gestor.

## La corrida de precios

- `precios-por-link.mjs [--todas|--categoria=a,b] [--aplicar] [--concurrencia=4] [--max-salto=60]
  [--umbral=2] [--dias-gracia=5] [--forzar]` — **la corrida de datos**. Abre la página de cada
  enlace de afiliado con `resolverAfiliado()` y de ahí saca el precio y la salud del enlace; al
  que queda en duda le pregunta al catálogo por `/products/{id}` (que sí responde) para separar
  "pausado" de "ya no existe". ~4 min para los ~1,190 con `linkML`, concurrencia 4. El precio que
  devuelve es el de la publicación a la que lleva NUESTRO enlace —el que verá quien dé clic—, no
  la oferta más barata del catálogo; se guarda también en `_precioFicha`. La racha de bajada la
  fija `actualizarRachaML()` de `_ofertas.js`, la misma de siempre, para que una oferta se
  comporte igual venga de donde venga. Estados: `ok`, `sin_cambio`, `pausada`, `no_existe`,
  `tarjeta_defecto`, `link_roto`, `link_otro`, `salto`, `sin_precio`, `error`. Candados:
  **tope de salto** (60%; lo que se pasa va al reporte y no se escribe, salvo una subida repetida 3 corridas); **freno de emergencia**
  (si no sale bien casi ninguno no se escribe nada y la corrida falla: si ML cambia esa página
  todo se vería roto a la vez, y un `link_roto` retira enlaces); un `error` de red o un 5xx nunca
  pausa, borra ni retira nada; `link_roto`/`link_otro`/`tarjeta_defecto` se confirman en DOS
  corridas; una pausa puesta a mano no se toca jamás. **Escribe el precio en la base Y en el array de la página**: el
  precio que ve el visitante sale del array, no de la base, y antes eso lo hacía `ml-update.js`.
  Reconoce la **tarjeta por defecto del perfil de afiliado** (varios productos cayendo en el mismo
  catálogo ajeno) y la recuerda entre corridas en `tarjetaDefecto`, porque una corrida de una sola
  categoría no tiene repetición que la delate: nov-2026 los cuatro enlaces muertos del sitio abrían
  el mismo microondas GE, y el cuarto se salvaba por dos puntos de parecido. Esa tarjeta son **las
  búsquedas recientes de la cuenta**, lo que ML devuelve cuando el destino ya no existe, así que
  caer ahí es `tarjeta_defecto` y el producto se **borra** (no se le retira el enlace).
  Reporte: `precios-link-report.json` (acumulativo por categoría, con la cola de gracia).
  Después de `--aplicar`: `sync-pausas.js`.

## Revivir un enlace retirado

- `revivir-enlaces.mjs [--categoria=a,b] [--aplicar] [--max-salto=25]` — **un enlace retirado se
  vuelve a probar en cada corrida** (26-dic-2026). `precios-por-link.mjs` solo abre lo que tiene
  `linkML`, así que lo retirado (`_linkMuerto`) no lo miraba nadie y un producto que recuperaba su
  stock se quedaba oculto para siempre: ese día volvieron 12 de 158, varios retirados dos días antes.
  Corre en `precios-por-link.yml` justo después de los precios (~35 s) y devuelve el producto SOLO si
  el enlace abre su mismo `mlId`, con precio, sin pausa, con nombre parecido (60%) y un precio a no
  más del 25% del último. Lo que abre el suyo pero falla en algo va a `decidir` de
  `enlaces-revividos-report.json` y a la tabla «Para que decidas» del resumen de la corrida; para
  publicarlo de todos modos, `aplicar-productos.mjs … --forzar`. Nunca vuelve lo eliminado, lo
  inactivo ni lo pausado a mano. Escribe con `aplicar-productos.mjs --automatico`, que marca
  `_revivido` en vez de `_editadoCentro`. **Antes de pedirle a Alan un enlace nuevo, correr esto**: el
  generador de afiliados devuelve casi siempre el mismo `meli.la`.

## Características por ID

- `especs-por-id.mjs [--todas|--categoria=a,b] [--aplicar] [--forzar-imagen]`,
  `[--id=MLM…]`, `[--nuevo=categoria:MLM…:enlace]` — características, imagen y nombre desde
  `/products/{id}`. **No pisa nada puesto a mano**: una característica con valor se respeta y la
  diferencia se reporta. Los atributos crudos de ML van a `_mlAtributos`; `especs` solo se siembra
  cuando el producto no tiene ninguna. Por qué: cada categoría tiene su esquema de claves cortas
  (`potencia`, `capacidad`, `panel`) y la API devuelve los nombres que enseña ML (`Potencia`,
  `Capacidad en volumen`), así que volcar unos sobre otros llenaría `especs` de claves paralelas
  que ninguna página pinta. Mapear un atributo a una clave del esquema es decisión de categoría.
  `--id` solo enseña lo que trae un catálogo, sin tocar nada. Reporte: `especs-report.json`.

## Candidatos de mlId

- `sugerir-ids.mjs [--todas|--categoria=a,b]` — candidatos de `mlId` para los productos con
  enlace y sin ID, vía `/products/search` (que sigue respondiendo). Era el `--sugerir` de
  `ml-update.js`; se mudó aquí al retirarlo porque no es una llamada de precios. Perdió el
  desempate por cercanía de precio, que usaba el endpoint cerrado: ahora la nota es solo el
  parecido de nombre. Escribe `ml-sugerencias.json`; los enseña el gestor tras `generar-admin.js`.

## Revisión de disponibilidad (dormida) y enlaces muertos

- `revisar-disponibilidad.js [--todas|--categoria=a,b] [--links] [--aplicar] [--umbral=N]` — revisa si
  cada producto publicado SIGUE existiendo en ML y pausa lo caído. Dos capas: la de catálogo
  (`/products/{mlId}` + sus ofertas; **la parte de ofertas ya no responde**, así que este script quedó a mano) y la
  de links (`--links`: abre cada `meli.la` y comprueba que siga llevando a SU producto; ~20 min; `revisar-disponibilidad.yml` está dormido y es manual). La segunda es la que descubre lo peor: nov-2026 dos
  laptops abrían una barra de sonido Sonos porque el link caído cae en la tarjeta por defecto del perfil de afiliado (hoy ese caso lo decide `precios-por-link.mjs`: producto muerto, se borra). Estados: `ok`, `sin_ofertas`, `pausado`, `no_existe`, `link_roto`, `link_otro`, `sin_id`,
  `error`. **Un `error` de API nunca pausa nada** y un producto se pausa solo si se ve caído en DOS
  corridas seguidas (`_dispFallos`, `--umbral`), porque pausar de más también quita credibilidad.
  `--aplicar` escribe `pausaML` + `_pausaAuto` + `_motivoPausa` + `_pausaFecha` sin borrar el producto,
  el link ni el precio, reactiva solo lo que él mismo pausó y **nunca toca una pausa puesta a mano**.
  Un link de afiliado caído **no se pausa: se retira** (`_link-muerto.js`; algunos sí vuelven, y para eso está `revivir-enlaces.mjs`, arriba), porque casi nunca resucita y
  volver a abrirlo cada domingo era tiempo tirado. Antes se pausaba, y hacía falta la regla "un pausado
  por link_roto solo se reactiva con `--links`" para que la corrida diaria no lo devolviera al sitio
  con el link roto; esa excepción ya no existe.
  También anota en cada producto revisado `_dispEstado` y `_dispFecha` (y `_dispFallos` mientras está
  en observación): el gestor los muestra en la columna "Revisado en ML" y en las colas "Pausados por
  la revisión", "En observación" y "Nunca revisados". El reporte **acumula**: revisar una categoría
  suelta no borra lo que se sabe de las demás.
  Escribe `disponibilidad-report.json`, que `generar-admin.js` embebe en el gestor (tarjeta
  "Disponibilidad en Mercado Libre", con botón para pausar). Después de `--aplicar` hay que correr
  `sync-pausas.js` para que las páginas lo reflejen.
- `_link-muerto.js` — la regla única para un link de afiliado que ya no abre su producto: sale de
  `linkML` y queda en `_linkMuerto` + `_linkMuertoFecha` + `_linkMuertoMotivo` + `_necesitaLink`,
  se levanta la pausa automática que lo ocultaba (una pausa puesta a mano nunca se toca) y
  `_dispEstado` pasa a `sin_link`. El producto se queda sin tienda, así que `sync-pausas.js` lo saca
  de la página, y conserva `mlId`, precio, imagen y características: pegar un link nuevo lo devuelve.
  La usan `revisar-disponibilidad.js` (de aquí en adelante) y `limpiar-links-muertos.mjs` (para lo ya
  marcado). Solo retira lo **confirmado** por la revisión: la marca suelta `_linkRevisar:'link_caido'`
  de una auditoría no basta, porque en algún producto la revisión posterior dijo que el link servía.
- `limpiar-links-muertos.mjs [--categoria=a,b] [--aplicar]` — aplica esa regla a lo que ya está
  marcado en la base y escribe `links-muertos-report.json` (incluye los que no tienen `mlId`, que son
  los únicos irrecuperables, y los marcados por la auditoría sin confirmar). Después: `sync-pausas.js`.

## Qué es un enlace meli.la

- Los links `meli.la` no contienen el producto: abren el perfil de afiliado. Lo que sí trae esa
  página es la tarjeta destacada con el producto y su precio, y de ahí lo saca `resolverAfiliado()`.
  El `mlId` se pega a mano en el Centro o sale del propio enlace.

## Un precio cambió más de 60% y no se escribió: qué hacer

**El tope es 60% desde el 1-ene-2027 (decisión de Alan); antes era 25%.** Se lanzaba unas veces con 25 y otras con 60, así
que los cambios de 25 a 60% se quedaban esperando y salían todos juntos en la siguiente corrida de 60: el 29-dic fueron 152. No
se quitó del todo porque una oferta falsa se anunciaría y mandaría correos: ese día unos AirPods 5 de $2,859 aparecieron a $492.

La lista de frenados, con enlace y clave `categoria:id`, sale en el resumen de la corrida de GitHub (`resumen-saltos.mjs`): Alan la
lee en el celular. No hacer nada es seguro: el sitio conserva el precio anterior.

### La lista de revisión en GitHub (1-ene-2027)

Si hay casos, la corrida crea un issue «Revisar N precios» con casillas y se lo asigna a Alan: GitHub le manda el correo, así que su
dirección no está en el repo. Marca aprobar, rechazar o pausar y al final **«Enviar mis respuestas»** (cerrar el issue también sirve); eso lanza
`revision-precios.yml`. La casilla se agregó porque Alan marcó todo en el celular, no vio el botón de cerrar y nada se aplicó.
- **Aprobar** reabre el enlace y escribe si el precio sigue a ±10% del que vio, o si quedó entre el del sitio y ese. Una bajada aprobada de más de 60% entra sin
  anunciarse como oferta y con el histórico desde hoy: casi siempre el precio anterior era de un vendedor caro.
- **Otro precio:** lo escribe en un comentario, `2 = 3500` (número de la lista = precio), y manda sobre la casilla. Se pone el suyo si
  el enlace abre ese producto a la venta, aunque aquí se lea otro; la corrida siguiente puede volver a cambiarlo. Muy lejos de los
  dos precios conocidos no entra (dedazo). Solo cuentan los comentarios del dueño.
- **Rechazar** guarda `_saltoRechazado`: no se vuelve a preguntar ni se confirma solo mientras siga ese precio.
- **Pausar** es una pausa a mano. Sin marcar: se vuelve a preguntar en la siguiente corrida.
- Solo una lista con casos nuevos manda correo; si son los mismos, se pone al día la que está abierta y conserva las casillas.
- Exige que la haya creado el robot y que la envíe el dueño: el repo es público. Si algo falla, la reabre y lo dice ahí.
- `rehacer-sitio.mjs` toma los pasos de `precios-por-link.yml`, sin correos ni redes: un paso nuevo se agrega solo allá.

Queda como `salto` en `scripts/precios-link-report.json`. Primero abrir el enlace y comprobar que sea el mismo
producto: una bajada así suele ser un enlace que abre otra cosa o un vendedor dudoso; una subida casi siempre es real.

**Las subidas repetidas entran solas (1-ene-2027, decisión de Alan).** Si el enlace abre exactamente el mismo producto
(mismo `mlId`, o `itemId`/`upId` en los UP) y la misma subida, con 10% de margen, sale en 3 corridas seguidas con
`--aplicar`, la tercera la escribe. Antes el tope frenaba el mismo precio para siempre: ese día había 78 productos con 3
a 9 corridas anunciándose hasta a la mitad de lo que costaban. La cuenta vive en la base (`_saltoPrecio`,
`_saltoVeces`); un error de red no la toca y cualquier otra lectura la reinicia. **Las bajadas nunca entran solas**:
saldrían como oferta y mandarían correos. Tampoco las que abren otra ficha. Se ajusta con `--salto-corridas=N`.

- **Si el precio es real:** solo ese producto, `node scripts/precios-por-link.mjs --solo=<categoria>:<id> --max-salto=<N> --aplicar`;
  o capturarlo en el Centro y aplicarlo con `forzar` (ver `editar-productos.md`).
- **Si abre otro producto:** el enlace está mal; pasarle a Alan el `MLM…` para que saque el correcto.
- `--forzar` de `precios-por-link.mjs` **no** es para esto: salta el freno de emergencia de toda la corrida, que es lo
  que evita retirar miles de enlaces buenos si Mercado Libre cambia su página.

**Ya le pegué un enlace nuevo y sigue sin verse:** ver «RESCATAR UN PRODUCTO» en `editar-productos.md`.
