# Avisos de precio: correo y notificaciones

> **Léelo cuando** vas a tocar los avisos, `cmx-alertas.js`, la Edge Function, `/avisos/` o el envío.

## Reglas y piezas

Lo que el sitio ya sabe —que un precio bajó y cuánto llevaba costando— no sirve de nada si nadie
vuelve a entrar ese día. Las alertas son la salida de ese pipeline: la persona deja su correo y se
le escribe **solo cuando alguno de sus productos baja**, con su histórico. La idea salió del correo
de eDreams que Alan recibió por un vuelo congelado.

- **Nada de enlaces de afiliado en el correo.** Amazon Associates lo prohíbe expresamente y ML lo
  restringe: un `meli.la` en un correo se juega la cuenta. El correo enlaza a la página del producto
  en comparalo.mx con UTM, y de ahí la persona sale con nuestro enlace. Misma regla que en redes.
- **Nada de correo diario.** Se escribe cuando hay noticia (una bajada real), con tope de uno cada
  48 h por persona agrupando todos sus productos. Un correo que dice "sigue igual" es la receta para
  acabar en spam y arrastrar el dominio entero.
- **La gráfica va en barras HTML, no en SVG**: Gmail borra el SVG en línea y no ejecuta JS.
- **La foto del producto va en la ficha** (10-dic-2026), a la izquierda del nombre, en una tabla de
  dos celdas —lo único que todos los clientes maquetan igual—. Sale de los catálogos de `/avisos/`
  (`assets/data/avisos/<favKey>.json`), que el workflow escribe unos pasos antes: ahí la clave es la
  de la página y el id es el del array del HTML, o sea el único sitio donde la pareja `(favKey, id)`
  que llega con la alerta ya está resuelta. La imagen **no** se guarda en la base de alertas: viaja
  en el mismo payload que el precio. Tres candados en `foto()` de la Edge Function: solo
  `http2.mlstatic.com` y `m.media-amazon.com` (un `<img src>` en un correo es una llamada con la IP
  de quien lo abre), **nunca webp** (Outlook de escritorio pinta con el motor de Word y no lo lee;
  en mlstatic la misma foto se sirve en jpg cambiando la extensión), y **el tamaño chico se le pide
  al servidor** (`-I.jpg`, 180 px y 15 KB, contra 1,170 px y 230 KB de la original; Amazon,
  `_AC_SX160_`). La ficha tiene que leerse sin la foto, porque Outlook bloquea las imágenes de
  entrada: celda de ancho fijo para que el texto no salte, `alt=""` —el nombre está justo al lado— y
  nunca un dato que solo exista dentro de la imagen. Las 8 categorías sin catálogo en `/avisos/`
  (bicis, streaming, juegos, controles) van sin foto: es degradación, no error.
- **La marca del correo vive en `cabecera()` y `pie()`**, en la propia función: todo aviso
  nuevo las reutiliza en vez de volver a maquetar. La cabecera va en BLANCO con `logopng.png`,
  no sobre el verde — el logo lleva un chevron rojo que sobre `#006847` se apaga — y la franja
  verde de debajo pone el color de la casa aunque el cliente bloquee las imágenes, que es lo
  que hace Outlook de entrada. El pie lleva siempre el "por qué recibes esto" y el enlace de
  baja con el token: un correo sin eso es el que acaba marcado como spam.
- **Doble confirmación siempre.** El alta queda en `pendiente` y no sale ni un aviso hasta el clic
  del correo de confirmación; lo no confirmado se borra a los 30 días (lo hace `purgaPendientes()`
  en cada alta, porque el aviso de privacidad lo promete). Sin esto cualquiera da de alta correos
  ajenos y la reputación de envío del dominio se va con ellos.
- **Ninguna baja ocurre al abrir un enlace.** Los antivirus y los filtros de correo abren los
  enlaces por su cuenta para revisarlos, así que `/alertas/baja/` siempre pide un clic en un botón,
  incluso cuando el enlace del correo ya trae el producto.

Las piezas:

| Qué | Dónde |
|---|---|
| Esquema (3 tablas, RLS encendido y SIN políticas) | `supabase/alertas.sql` |
| Edge Function `alertas` (alta, confirmar, estado, baja, quitar) | `supabase/functions/alertas/index.ts` |
| Captura en el sitio | `assets/js/cmx-alertas.js` |
| Confirmar el alta y darse de baja | `alertas/confirmar/`, `alertas/baja/` (noindex) |
| **Mis avisos de precio** (lo que sigue cada quien) | `avisos/` (noindex) + `scripts/generar-avisos-catalogo.js` |
| Pasos de Resend, DNS y despliegue | `supabase/README-alertas.md` |

**El navegador nunca toca las tablas**: RLS está encendido y sin políticas, así que la llave
`publishable` del sitio solo sirve para invocar la función; la `service_role` vive dentro de ella.
Una lista de correos es justo lo que no puede quedar a tiro de quien abra el inspector.

**EL BOTÓN DE LA TARJETA ES EL PUNTO DE CAPTURA (4-dic-2026), y el dato es el motivo.**
El corazón de «guardar» llevaba 28 días con **cero** `favorito_guardar` en GA4 — contra 1,173
`page_view` y 167 clics a tienda — y `historico_abrir` solo 2. Nadie guarda, porque guardar no
le devuelve nada a quien lo pulsa. Así que el corazón se convirtió en **«✉ Avísame si baja»** (encendido: «✓ Te avisamos»; desde el 28-dic-2026 dicen «Recibir aviso si baja» y «Aviso activado»), en los tres sitios donde existía: los listados (`cmx-list.js`),
las guías (`cmx-guia.js`) y `/ofertas/` (`cmx-ofertas.js` + `generar-ofertas.js`). Reglas:
· **El favorito y el aviso son lo mismo.** Guardar sin avisar ya no existe: el botón se enciende
  **cuando `pedir()` confirma el alta**, no al tocarlo (24-dic-2026). Un botón que dice «Te avisamos» cuando no se avisó de nada es peor que no
  tenerlo. Por eso `pedir()` devuelve `true` solo si quedó pedido.
· **La ventana del correo aparece UNA vez.** Con el correo ya en `localStorage`, el clic
  siguiente no abre nada: da de alta y lo dice en un aviso de una línea (`aviso()`). Volver a
  pedir lo que ya se sabe es la forma más rápida de que dejen de pulsarlo.
· **Apagarlo da de baja de verdad**, con la acción `quitar` de la Edge Function: por correo y
  producto, sin token, porque el token solo vive dentro del correo. No es autenticación y no
  pretende serlo — quien sepa un correo podría quitarle un aviso — pero el daño llega hasta ahí
  (no se lee ni se da de alta nada, y la baja TOTAL sí pide token) y a cambio el botón no miente.
  Responde **siempre** `ok:true`, exista o no el correo: distinguir los dos casos sería una forma
  cómoda de preguntarle a la base quién está suscrito.
· El panel pasó a llamarse **«Mis avisos de precio»** y el chip del listado, «Mis avisos»; el
  corazón rojo del encabezado es ahora un sobre verde. El texto del chip vive en el HTML de cada
  página (25 páginas), no en el script.

Los otros dos puntos de captura, donde la intención ya está puesta: el panel de **Mis avisos**
(todos de una) y la ventana del **histórico** (ese producto, justo debajo de su gráfica). Los
engancha `cmx-list.js`, que carga el script, y dos eventos nuevos: `cmx:saved-body` (lo lanza
`cmx-saved.js` al repintar el panel) y `cmx:hist-open` (lo lanza `cmx-historico.js` al abrir la
ventana). El histórico y los guardados siguen funcionando igual si ese script no está.

La pareja que identifica un producto en la base de alertas es **(favKey, favId)**, la misma con la
que la página escribe los guardados, y no la del histórico —ahí el id puede ser el de una variante—.
`cmx-list.js` la pasa en el `ctx`.

## Notificaciones al celular (Web Push, 24-dic-2026)

La misma alerta sin correo: la persona toca «Avísame si baja», elige «Notificarme en este celular»
y el permiso del navegador hace de confirmación. No cuesta nada: la entrega Google, Mozilla, Apple
o Microsoft. Piezas: `supabase/functions/alertas/push.ts` (cifrado RFC 8291 y firma VAPID, sin
librerías), `supabase/alertas-push.sql` (3 tablas), `/sw.js`, `/manifest.webmanifest` y
`cmx-alertas.js`. Lo que no se rompe:

- **La opción solo existe si `PUSH_KEY` de `cmx-alertas.js` tiene la llave pública** que devuelve la
  acción `push_clave`. Vacía, la ventana enseña solo el correo: nunca un botón que no pueda cumplir.
  La privada la crea la función y vive en `push_llave`; si se borra esa fila, **todas** las
  suscripciones dejan de servir y hay que cambiar `PUSH_KEY`.
- **Se ofrece donde la página declara `tarjeta: 'veredicto'`** (el 31-dic-2026, las 40 páginas con `cmx-list`), que además enlaza el manifest. Al pasar otra categoría a esa tarjeta entra sola; falta solo la línea del manifest.
- **Tres sitios, una sola pieza (`pintaPush`)**: la ventana de la tarjeta, la del histórico (debajo del
  botón de compra, con el correo plegado) y la página de precio de cada producto. En los dos últimos sale
  si la página enlaza el manifest, que es la marca de «activado»; guías y `/ofertas/` no lo llevan. Un
  aviso pedido en el histórico enciende su tarjeta (`cmx:aviso-pedido`).
- **`/sw.js` no guarda nada en caché ni intercepta peticiones**: enseñaría precios viejos.
- **En iPhone solo funciona desde la pantalla de inicio** (lo impone Apple). En Safari se ofrece el
  correo y los tres pasos para agregarla.
- Mismas reglas que el correo: ni el mismo precio dos veces, uno cada 48 h agrupado, y el enlace va
  a comparalo.mx con `#ver=<id>`, nunca al de afiliado. Si las tablas nuevas fallan, el correo sigue.
- **La notificación abre el historial del producto** (`/precios/<sec>/<slug>/`), que `alertas-enviar.mjs`
  resuelve con el mapa `cl-ppag` del listado y manda como `pagina`; sin historial, el listado con `#ver=`.
  Si bajaron varios, abre el que más bajó.
- **Medición:** `push_activar` es cada intento (con `resultado`); `push_activado`, solo permiso aceptado Y
  aviso guardado; `push_toque`, quien llega tocando una. En el Centro son `pushOk` y `pushToque`, y la vista
  Avisos enseña los celulares activos y los envíos, que salen de la base y no de GA4.
- **El botón se enciende cuando el aviso quedó pedido, no al tocarlo** (listados, guías y ofertas).
  Antes, quien salía con la ventana abierta se quedaba con un «Te avisamos» que era mentira.

**EN LAS PÁGINAS DE FAMILIAS EL AVISO VA CON EL ID DE LA VARIANTE (24-dic-2026).** Celulares y tablets
guardaban el aviso con el id del MODELO (`samsung-a16`) y `bajadas.json` lleva ids de variante, así que
no casaba con ninguna bajada y ese aviso no salía nunca. `idPrecio()` de `cmx-list.js` resuelve el id
(con `cfg.histId`) y `cmx-aviso-var:<favKey>` recuerda cuál se pidió, para poder quitarlo. Los pedidos
antes, y los de las guías, se resuelven con `modelos` de `assets/data/avisos/<favKey>.json`.

## El envío (fase 2, dic-2026)

El paso **«Avisar por correo a quien sigue un producto que bajó»** de `precios-por-link.yml` corre
`scripts/alertas-enviar.mjs --aplicar` después de `generar-bajadas.js` y antes de
`generar-centro.js`. **El reparto es el mismo que en redes: el repo decide, el servidor ejecuta.**
El repo no tiene la `service_role` de Supabase ni la llave de Resend —un secret en Actions no se
puede leer, pero un JSON del repo se publica en comparalo.mx—, así que el script solo **toca el
timbre** de la Edge Function con una clave compartida (`ALERTAS_CRON_SECRET`, el MISMO valor como
secret del repo y como secret de la Edge Function). **Aquí nunca entra un correo:** la función
devuelve `{categoria, id, url, personas, avisado}` y los correos no salen de Supabase.

- `seguidos` (en la función) lista lo que alguien sigue, con `alertas_suscriptores!inner` filtrado a
  `estado=activo`: un alta sin confirmar no cuenta para nada.
- El script cruza eso con `bajadas.json` **por la URL guardada**, no por la clave de categoría. Es a
  propósito: la pareja `(favKey, favId)` con la que la página escribe los guardados **no siempre es
  la clave de `categorias.js`** —una alerta de magnesio llega como `suplementos_magnesio` y
  `bajadas.json` la llama `magnesio`—, así que cruzar por clave perdería avisos en silencio. Se
  prueban la `favKey` y todas las claves cuyo `file` apunte a esa misma página.
- La serie de 30 días sale de `historico-precios.json` con el mismo `expandir()` de siempre: tramos
  (`r`) más puntos de cambio (`p`), y **los huecos no se interpolan** (un día sin registro es un día
  pausado o sin stock, no un precio).
- `enviar` arma y manda el correo. Candados, todos dentro de la función: no se repite el aviso del
  **mismo precio** (`ultimo_aviso_precio`), **uno cada 48 h** por persona agrupando sus productos
  (`HORAS_ENTRE_ENVIOS`), tope de **8 fichas** por correo ordenadas por % de bajada (`TOPE_FICHAS`),
  y `ultimo_aviso_precio` se escribe **solo** en las fichas que de verdad viajaron en ese correo —si
  se marcaran todas, las que no entraron por el tope no volverían a avisarse nunca.
- **Cuántas gráficas lleva el correo:** solo las
  **3 primeras** fichas la llevan (`CON_GRAFICA`); el resto va en lista, porque 8 gráficas hacen un
  correo que ningún cliente pinta igual. Una serie de menos de 7 días no dibuja nada, y un precio
  plano sale como barras a media altura en vez de todas pegadas al borde.
- Sin la clave el script **no manda nada y termina bien** (`exit 0` + `continue-on-error`): una
  pieza por conectar no puede tumbar la corrida de precios del sitio entero.
- **El correo lleva al PRODUCTO, no al listado** (`#ver=<id>`, 4-dic-2026). Cada ficha enlaza a
  `/<categoria>/?utm…#ver=<id>` y `cmx-list.js` deja la lista con ESE producto y un chip
  («Tu aviso: …») para quitarlo. Sin esto el correo decía «bajó este» y soltaba a la persona en
  una lista de sesenta a buscarlo otra vez, que es la fricción que hace que un aviso no sirva de
  nada. Detalles que no son capricho: empareja por id y, si no, por el enlace de la tienda —el id
  guardado sale de la tarjeta, pero el del panel o el de la ventana del histórico puede ser el de
  una variante—; si no lo encuentra **no filtra nada**, porque la lista completa es mejor que una
  página vacía cuando el producto ya se retiró; y se aplica también en `hashchange`, porque dos
  productos de la misma categoría en un mismo correo son dos enlaces que solo se diferencian en el
  hash y el segundo no recarga la página. Evento GA4 `aviso_abrir_producto`, con `encontrado`.
  Funciona en las categorías que usan `cmx-list`; en las demás el enlace cae en la categoría, como antes.
- **`/avisos/?t=<token>`, la página de quien recibe** (4-dic-2026). El correo la enlaza arriba
  («Todo lo que sigues, en una página») y en el pie, y el pie separa **«Ver mis avisos»** de
  **«Darme de baja»**: con un solo enlace que decía «administrar o darme de baja», quien solo
  quería mirar tenía que hacer clic en algo que nombra la baja. `/alertas/baja/` sigue existiendo
  y es la que tiene que seguir siendo, porque es la URL de la cabecera `List-Unsubscribe`
  (RFC 8058). Como la de baja, **no da de baja a nadie al abrirse**: los antivirus abren los
  enlaces solos.
  Cada producto sale con foto, precio de HOY, cuánto cambió desde que lo siguió, su histórico (el
  mismo `cmx-historico.js` del listado), «Ver en Mercado Libre» y «Ver la ficha» (que usa el
  `#ver=` de arriba). Eso **no sale de la base de alertas**, que solo guarda lo que la persona vio
  al suscribirse, sino de `assets/data/avisos/<favKey>.json`.
- `scripts/generar-avisos-catalogo.js` — escribe esos archivos (uno por listado) desde **el array de cada
  página** (no desde `merged-admin.json`: el id de la base no siempre es el de la página, y el
  precio que importa es el que ve el visitante). Corre tras `sync-pausas.js` en
  `precios-por-link.yml`, `publicar-nuevos.yml` y `aplicar-productos.yml`. **A los dos últimos les
  faltaba hasta el 23-dic-2026**, así que un producto recién publicado o rescatado no tenía ficha
  en `/avisos/` hasta la corrida de precios siguiente: a quien pulsaba «Avísame si baja»
  el alta le quedaba en la base y la página no tenía nada que enseñarle. Se vio al dar de alta 12
  bicis de montaña y encontrar que el iPhone 18 Pro 1TB y el iPhone 16 256GB, publicados el día
  anterior, seguían fuera de `avisos/celulares-iphone.json`. **La clave del
  archivo es el `favKey` de la página**, porque es la que viaja a la base de alertas y lo único
  que `/avisos/` recibe: magnesio es `suplementos_magnesio` y iPhone es `celulares-iphone`.
  Dentro va además la clave del HISTÓRICO —una tercera forma: `magnesio`, `celulares_iphone`— y
  la URL del listado, para que la página no lleve escrita una tabla de equivalencias que se
  desincronice en silencio. No es `catalog-mini.json` porque aquel lo publican 12 categorías con
  las especificaciones enteras (62 KB solo laptops) y aquí hacen falta todas con cuatro campos.
- `resumen` devuelve solo cuentas → `scripts/alertas-report.json` (que se commitea, así que **no
  lleva ni un correo**) → `generar-centro.js` lo pone en `alertas` de `datos.json` → el Centro lo
  enseña como el KPI **«Avisos de precio»** y avisa si la corrida no pudo hablar con la función
  (nadie recibió nada), si Resend rechazó algún correo o si hay 3 o más altas sin confirmar.

- `avisos-celular.yml`: manual; corre `alertas-enviar.mjs --solo-celular`, que avisa solo a los celulares, sin correos.
