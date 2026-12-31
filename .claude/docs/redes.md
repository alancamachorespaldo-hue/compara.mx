# Redes sociales

> **Léelo cuando** vas a publicar en Facebook o Instagram, tocar la cola, las ofertas del día, las imágenes o la conexión con Meta.

## Armar y publicar

**Redes sociales: armar aquí, publicar desde el workflow (1-dic-2026).** El módulo «Redes
sociales» dejó de estar «por conectar». Arma la publicación (plantilla, producto de la base,
texto de Facebook, pie de Instagram, imagen, enlace con UTM y fecha), la guarda en la colección
`publicaciones` del Centro, y el botón «Copiar para publicar» da el JSON que recibe el workflow
**`publicar-redes.yml`**, donde `scripts/publicar-redes.mjs` llama a la API de Meta con los
secrets `META_ACCESS_TOKEN` (token de PÁGINA, de larga duración), `META_PAGE_ID` y
`META_IG_USER_ID`. **El token no puede vivir en el Centro**: un artifact publicado es público
para quien tenga el enlace, y además su CSP no deja llamar a `graph.facebook.com`. Es el mismo
reparto que el alta de productos: el panel decide, el workflow ejecuta.

Lo que el módulo trata distinto en cada red, porque no son lo mismo:
· Facebook lleva enlace que se puede tocar; Instagram **no** (su pie no hace clic en nada), así
  que cada ficha tiene DOS textos y el de Instagram cierra en «link en la bio», no en una URL.
· **LAS IMÁGENES PROPIAS VIVEN EN EL REPO, NO EN EL CENTRO (23-dic-2026).** Para usar una
  imagen hecha a mano (Meta AI, Canva) en vez de la foto de ML, el reflejo es «la subo en el
  Centro», y no se puede: Instagram **no acepta que le subas un archivo**, exige una URL
  pública y es Meta quien se baja la foto; y el Centro es un artifact publicado, que ni guarda
  ni sirve archivos. Así que van en **`assets/img/redes/`**, igual que el video de un reel, y
  se suben arrastrándolas a esa carpeta en GitHub (`Add file → Upload files`, se puede desde
  el celular). `generar-centro.js` lista lo que hay con sus medidas en `redesImagenes` de
  `datos.json` —nombre, peso, ancho, alto y si le sirve a Instagram, **sin los bytes**: meter
  las fotos en base64 engordaría `datos.json` varios MB y la vista previa se resuelve de otra
  forma— y el Centro las ofrece en un desplegable, con ⚠ en la que no cumple y el motivo
  repetido en «Antes de publicar», para que el aviso no sea un adorno.
  Las medidas las lee `_imagen-info.js` parseando la CABECERA del archivo (SOF del JPEG, IHDR
  del PNG): el repo no tiene build step, así que `sharp` no entra por una docena de líneas.
  El botón «Revisar un archivo de mi compu» **no sube nada**: lo mide en el navegador para
  decir antes de nada si Meta lo va a rechazar, y si ese nombre ya está en la carpeta, lo
  elige. La vista previa sale de ahí (`data:` URI, lo único que pasa la CSP del artifact).
  Y antes de publicar, `publicar-redes.mjs` comprueba con un HEAD que la imagen **esté de
  verdad en el sitio**: elegirla en el Centro y olvidarse de subirla daría 404 a mitad de la
  corrida, quizá con Facebook ya publicado. Un 404 frena esa ficha; un fallo de red **no**,
  porque frenar por no saber dejaría la cola entera sin salir el día que el runner tenga la
  red torcida.
· Instagram EXIGE imagen por URL pública y en **JPEG**. La base guarda la foto de ML en `.webp`,
  y ML sirve la misma imagen cambiando la extensión (comprobado: el mismo `-F.jpg` responde 200
  `image/jpeg`), así que `rJpeg()` la convierte al traerla. Lo que no sea de mlstatic se deja y
  el aviso lo señala.
· Topes que el Centro cuenta y el script vuelve a comprobar: 2,200 caracteres y 30 hashtags en
  Instagram.
· **La UTM va en la página de comparalo.mx, NUNCA en el enlace de afiliado**: pegarle parámetros
  a un `meli.la` lo rompe y el clic se pierde. El script rechaza una publicación cuyo enlace
  apunte a la tienda. El visitante llega a nuestra página y de ahí sale con nuestro enlace.
· **UN POST DE UN PRODUCTO ENLAZA AL PRODUCTO, NO A LA CATEGORÍA (23-dic-2026).** El primer
  post real decía «esta cafetera bajó a $7,699» y soltaba a quien hacía clic en una lista de
  sesenta cafeteras, a buscar otra vez la que le acabábamos de enseñar: la misma fricción que
  arregló `#ver=` en los correos de aviso. Ahora `rLink()` le pega **`#post=<id>`** y el
  listado se abre con esa ficha sola y un chip para quitarlo, desde donde se explora la
  categoría entera. Es el tercer origen del MISMO filtro de `aplicarVer()` en `cmx-list.js`
  (`#ver=` del correo, `#prod=` del buscador, `#post=` de redes), y lleva su propio chip
  —«De nuestra publicación: …»— y su propio evento, `redes_abrir_producto`: a quien llega de
  Facebook no se le puede decir «Tu aviso» ni «Buscaste».
  **El id es el de la PÁGINA, no el de la base**, que no siempre son el mismo (278 productos
  difieren hoy; en Android la base dice `android-samsung-a16-128gb-4gb` y la página
  `samsung-a16`, que es la familia). Lo resuelve `generar-centro.js` leyendo el array del HTML
  —por id y, si no casa, por `linkML`, igual que `sync-pausas.js`— y lo manda como `idPagina`.
  Viene `null` cuando la página no usa la plantilla de listado o el producto no está en su
  array, y entonces el enlace queda en la categoría, como antes: 4,061 de los 4,152 productos
  visibles se pueden enlazar así, y los 91 que no son sobre todo las bicis.
· Publicar es irreversible, así que el workflow sin «aplicar» solo valida y enseña lo que
  saldría. Lo que se publicó NO lo marca la página: lo dice `redes-report.json` → `datos.json`,
  y el Centro marca solas esas fichas (el workflow no puede escribir en la base del artifact).
· «✦ Escribir con Claude» usa la capacidad `sample`: la página le pide el texto con los datos
  reales del producto. Por eso el Centro ahora se publica con `capabilities: {db, user, sample}`.

## Conexión con Meta

**LA CONEXIÓN CON META QUEDÓ HECHA EL 23-DIC-2026, y lo que costó fue esto.** App
«Comparalo.mx Publicador» (`1409676054437299`), en modo desarrollo —publicar en cuentas propias
NO pide App Review— y ligada al portafolio `2366915900778854`. Los valores buenos:
`META_PAGE_ID = 1205859162621886` y `META_IG_USER_ID = 17841432213611123`. Tres trampas, por si
hay que rehacerlo:
· **El id de la página NO es el de la URL del perfil.** `facebook.com/61593774911507` es el id
  del PERFIL; el que entiende la API es el `1205859162621886` que usa Business Suite y que
  devuelve `GET /me/accounts`. Con el otro, todo responde raro.
· **Los permisos no se piden en el Explorador de la API.** En el sistema de casos de uso hay
  que activarlos antes en Casos de uso → Personalizar, uno por uno («Añadir»), en los DOS casos
  (`PAGES_API` e `INSTAGRAM_BUSINESS`). Si no, el Explorador solo ofrece `pages_show_list` y
  `business_management` y no hay manera de pedir el resto.
· **El orden de los tokens.** Ampliar el token de PÁGINA da 60 días. Lo que no caduca nunca es
  el token de página que se pide con un token de USUARIO ya ampliado:
  usuario corto → Depurador → «Ampliar» → usuario largo → `GET /me/accounts?fields=access_token`.
  El botón se llama «Ampliar identificador de acceso», no «Extender».

## La cola

**La cola: publicar muchos sin estar ahí (23-dic-2026).** `scripts/redes-cola.json` guarda las
publicaciones «listas» con su fecha, y `redes-cola.yml` saca las que tocan, en pasadas cada media hora de 8:00 a 21:30 CDMX (cada publicación sale a su `hora`). Dos piezas:
· `redes-cola-guardar.mjs <pegado.json> [--aplicar]` — mete en la cola lo que exporta el Centro.
  **Fusiona, no sobrescribe**, y esto no es un detalle: el Centro exporta TODAS las listas cada
  vez, así que escribir el archivo tal cual devolvería a la cola lo que ya salió y Meta lo
  publicaría otra vez. Una ficha `publicada` no se toca jamás; una que está en la cola y no
  viene en el pegado se queda (que no aparezca en una exportación no prueba que sobre). Para
  sacar algo, `estado: "cancelada"`.
· `publicar-redes.mjs <cola> --cola [--tope=8] [--pausa=45] [--reintentos=3]` — publica lo que
  toca. Los días se cuentan en **hora de Ciudad de México**, no la del runner: Actions corre en
  UTC y a las 18:00 de México allá ya es mañana. Cada publicación se marca en la cola **en
  cuanto sale**, antes de seguir con la siguiente, porque una caída a la mitad que republique
  no se puede deshacer. El tope de Instagram (100 por 24 h) se **consulta**
  (`content_publishing_limit`), no se supone. Lo que falla se reintenta al día siguiente hasta
  3 veces y luego pasa a `error`.

**LO ATRASADO, LO REPETIDO Y EL PRECIO VIEJO (26-dic-2026).** El reel de eSIM salió 3 veces en
Facebook y 2 en Instagram, y cuatro ofertas de la noche se quedaron sin salir. Cuatro reglas:
· **La hora es la de SU día**: lo atrasado sale en la siguiente pasada, después de lo de hoy.
· **El precio se comprueba antes de publicar** (`_redes-precio.js`): `--revisar` rehace texto e
  imagen con la cifra de hoy (con OTRO nombre de archivo, `…-p3189.jpg`, para que Meta no baje la
  vieja) o cancela la oferta; el resumen de otro día se cancela, y lo de más de 3 días también.
· **Si falla una red se reintenta solo esa** (`resultado` dice en cuáles ya salió).
· **La marca de «publicada» no se pierde**: `redes-cola.yml` baja `ref: main` (en espera del
  candado, el commit del disparo ya es viejo) y guarda con `redes-cola-fusionar.mjs`, sin rebase.
  No volver a poner ahí un `git rebase` que aborte: perder la marca es publicar dos veces.

## Ofertas del día

**LAS OFERTAS DEL DÍA SE PUBLICAN SOLAS, Y SUBIR LA IMAGEN ES EL VISTO BUENO (23-dic-2026,
decisión de Alan).** Hasta aquí la regla era que nada salía sin que él lo dijera.
`generar-redes-ofertas.mjs` es la excepción, con condición: corre en `precios-por-link.yml`
después de `generar-bajadas.js`, toma lo que **bajó HOY**, arma la tanda de esa corrida (ver «Dos tandas al día») y la deja en `scripts/redes-cola.json`.
**La imagen la dibuja la propia corrida** (ver el bloque siguiente), así que desde el
23-dic-2026 salen solas sin que Alan toque nada; si él sube una suya con ese nombre,
la suya manda. Piezas:
· **El nombre del archivo lleva categoría e id** (`cafeteras-56.jpg`). Con el id a secas no
bastaba y el primer ensayo lo enseñó: los ids se repiten entre categorías —ese día había una
oferta de `streaming` con id 56 y otra de `cafeteras` con id 56—, así que `56.jpg` habría
servido para las dos y una estaría anunciando el producto equivocado con un enlace de
afiliado. Por categoría sola o por fecha, lo mismo.
· **`--revisar` sigue existiendo** para la imagen que Alan suba a mano: cada pasada de
`redes-cola.yml` vuelve a mirar la carpeta, pasa a `lista` lo que ya la tiene y **cambia a
la suya** una oferta que ya tuviera la automática.
· **Una publicación cada media hora**, porque cada oferta nace con su `hora` (el horario de cada tanda está en «Dos tandas al día»). Son pasadas cortas cada media hora y no una corrida larga con pausas: todos los workflows
de datos comparten el candado `datos-comparalo`, y una corrida de 2½ horas dejaría el
repositorio bloqueado toda la mañana (el 23-dic-2026 una corrida de redes se canceló sola
por chocar con la de precios). Además, si una pasada falla se pierde un post y no los seis.
· **Una oferta caduca a los 3 días** (`--dias-vigencia`). Un precio de hace una semana ya no
es el de hoy, y publicarla tarde sería anunciar una rebaja que puede no existir.
· **Candados de `toca()`**: `espera_imagen` y `borrador` NO se publican nunca. Sin eso, una
oferta sin imagen saldría sola con la foto de Mercado Libre, que es lo contrario de lo
pedido. Tampoco se repite un producto antes de **14 días** (`--dias-repetir`): sigue en
oferta muchos días seguidos y un seguidor que ve la misma cafetera cada tres días deja de
mirar.
· **El Centro lo enseña** en «Cola del repositorio» (`redesCola` de `datos.json`), con el
**nombre exacto** que debe tener cada archivo: el Centro no puede leer GitHub —su CSP no sale
fuera— y sin ver ese nombre no hay forma de desbloquear nada. Son dos colas distintas: las
«Publicaciones» del Centro viven en su base; esta es la del repo, la que publica el workflow.
· **El texto no se inventa nada**: precio, anterior y porcentaje salen de `bajadas.json`, lo
mismo que ya anuncia la categoría. El enlace lleva `#post=<id>`, así que cae en la ficha.

**CADA PUBLICACIÓN LLEVA SU HORA, Y LA PASADA CORRE CADA MEDIA HORA (23-dic-2026).**
La cadencia vivía en los crons —una pasada por post, `tope` de 1, y el orden de la cola
decidía cuál salía—, así que una publicación escrita en el Centro no podía salir a las 15:00:
no había pasada a esa hora, y la hora no era un dato de la publicación sino del workflow.
Ahora el Centro tiene el campo **«A qué hora»** (de 8:00 a 21:00, de media en media, o «en la
primera pasada»), ese campo viaja en el JSON y `redes-cola-guardar.mjs` lo conserva, y
`redes-cola.yml` corre **cada media hora de 8:00 a 21:30 CDMX** (dos crons) sacando lo que ya
le toca: su día llegó y su `hora` pasó. Las ofertas del día que arma la corrida reciben su hora
al armarse (9:00 en adelante, media hora entre una y otra), y el resumen de cada tanda sale media hora después del último suelto. La corrida de precios ya no tiene horario: si está corriendo, ocupa el candado `datos-comparalo` y la pasada de redes espera. **Lo que el Centro NO puede hacer es mandarlo a GitHub
solo**: su CSP no sale fuera y un token suyo sería un token regalado, así que el paso de pegar
el JSON en el workflow se queda, como en la bandeja y en las ediciones.

**DOS TANDAS AL DÍA, CADA UNA CON SU RESUMEN (25-dic-2026, decisión de Alan; sustituye a los
resúmenes de las 19:00 y 20:00).** `precios-por-link.yml` **ya no tiene horario: Alan lo lanza
a mano dos veces al día, a la hora que elija**, porque GitHub entregaba sus crons a cualquier
hora y no había rutina. Cada corrida completa arma **su tanda**: **5 publicaciones sueltas**
(una por categoría, media hora entre una y otra; la de la mañana no antes de las 9:00 y la de la
tarde media hora después de lo último ya programado ese día, o desde la siguiente media hora si
es más tarde) **+ 1 resumen** con **otros 5** en una sola
imagen —los que más bajaron en PORCENTAJE, sin límite por categoría y **sin repetir a los
sueltos de su tanda**—, media hora después del último suelto. Diez productos por tanda, y la
tarde **excluye todo lo que ya usó la mañana** (sueltos y filas del resumen), así que son
productos distintos. Reglas que no son capricho:
· **La tanda se cuenta por la cola, no por el reloj**: la corrida se lanza a cualquier hora. Primera corrida
  del día que arma = tanda 1 (`_tanda`), segunda = tanda 2, una tercera no agrega nada (el
  tope es por DÍA: el 23-dic-2026 un relanzamiento dejó doce posts). Una tanda que no encontró
  nada no se marca y la siguiente corrida la reintenta. Una corrida manual de UNA categoría no
  arma tanda (el paso solo corre con `categoria: all`).
· **Videojuegos no, salvo GTA.** `videojuegos_juegos` queda fuera de sueltas y resumen (un
  FIFA 21 rebajado no le interesa a nadie); el único juego que entra es **GTA** con una bajada
  de **15 % o más** (`--gta-min-pct`). Consolas y controles no son juegos y entran normal.
· **Preferidas en las sueltas**: laptops, celulares Android, iPhone y bicis llenan primero los
  huecos (por % de bajada); luego el resto. El resumen no tiene preferencia: manda el %.
· Con menos de tres productos el resumen no sale. El texto pone **primero el enlace de
  `/ofertas/`** y después el de cada producto (en Instagram, «link en la bio»).

## Texto e imagen

**NI FACEBOOK NI INSTAGRAM TIENEN NEGRITAS NI TACHADO (23-dic-2026).** No existe el formato
en un post: lo único que funciona es escribir con otros CARACTERES Unicode —no son letras en
negrita, son letras distintas— y superponerle a cada carácter el trazo U+0336 para tacharlo.
Se usa **solo en las cifras** ($𝟴𝟲𝟰, 𝟰𝟱%, y el precio anterior tachado), decisión de Alan, por
dos razones: las vocales con acento NO tienen versión «negrita» (en «Bajó» la ó se quedaría
normal, y en español eso pasa a cada frase) y un lector de pantalla lee «$𝟴𝟲𝟰» carácter por
carácter. Las cifras no llevan acento y son lo que tiene que saltar a la vista.
**Y el texto dice lo que el sitio sabe hacer**, no solo el precio: comparar contra el resto de
la categoría (con la cuenta real de productos visibles), el histórico de 30 días y el aviso
por correo cuando vuelva a bajar. Un post que solo anuncia un precio es lo que hace cualquiera.

**«Síguenos @comparalo.mx» va en TODAS las publicaciones** (23-dic-2026), las que se escriben
en el Centro y las que arma la corrida, y también dentro de la imagen. Un post que no dice
dónde seguirte no gana seguidores, que es lo único que hace que el trabajo de hoy sirva para
el post de dentro de un mes. El usuario es el mismo en las dos redes y vive en `R_USUARIO`
(Centro) y `USUARIO` (`generar-redes-ofertas.mjs`).

**LA IMAGEN LA DIBUJA EL REPO, NO UN MODELO DE IMAGEN (23-dic-2026).** La idea de pedirle
cada tarjeta a ChatGPT por programa se descartó por una razón que no es de gusto: **los
modelos de imagen no escriben bien los números**. «$864» sale «$8G4» cada tantas veces, y un
precio equivocado en un anuncio de afiliado es el peor error posible — no lo detecta nadie
hasta que alguien hace clic y ve otra cosa. Además volvería a dibujar el producto, que es
justo lo que el proyecto no hace. Y esa tarjeta no es arte: es una maqueta rellenada.
· `_redes-tarjeta.js` es **la plantilla**, en HTML, con el diseño que Alan aprobó ese día
(logo, «Bajó de precio» sobre la mancha verde, el chip de categoría, el lema, la foto, tres
características, el precio con el anterior tachado, el −%, el botón verde y el pie con
«Síguenos @comparalo.mx» y «#Publicidad»). Para cambiar el diseño se toca aquí y en ningún
otro sitio; `scripts/redes-prompt-imagenes.md` es el prompt con el que se le pidió el DISEÑO
a ChatGPT, no cada imagen.
· `generar-redes-imagen.mjs [--aplicar] [--rehacer] [--id=] [--chrome=]` la pinta y la deja
en `assets/img/redes/auto/<categoria>-<id>.jpg`, y pasa esa oferta a `lista`. Corre en
`precios-por-link.yml` después de armar las ofertas, y otra vez en `redes-cola.yml` como red
de seguridad. **Lo de Alan vive en `assets/img/redes/` y lo automático en `auto/`**: así una
imagen suya nunca la pisa la corrida.
· **Sin una sola dependencia**, porque el repo no tiene build step: dibuja con el **Chrome
que ya trae el runner** (`--headless --screenshot`) y pasa el PNG a JPEG en un canvas dentro
del propio Chrome. Nada de `sharp` ni de ImageMagick, que en Windows no está y en el runner
podría irse en cualquier actualización de la imagen.
· **La foto se comprueba**: Chrome dice en el DOM si la cargó (`--dump-dom` a la vez que
`--screenshot`), y si no, esa oferta se queda esperando en vez de salir con el hueco vacío.
Un fallo no tumba la corrida: se reintenta en la pasada siguiente.
· **Las tres características salen de `especs` y hay que mirarlas.** Lo que vale 'No' no
entra (anunciar lo que el producto NO tiene es lo contrario de informar); un número sin
unidad tampoco (`peso: 7.5` son kilos y `proteinaPct: 31` un porcentaje, pero eso lo sabe
cada página, no la base: lo que no esté en `UNIDAD` no se pinta, porque una fila que dice
«31» no informa); lo que IDENTIFICA al producto se descarta (la tele TCL traía «Q5K»,
«65Q5K» y «65Q5K» —dos repetidas— en vez de las 65 pulgadas y el 4K); y los valores
repetidos se funden. La base guarda las claves de DOS formas —las cortas de casa
(`capacidad`) y las etiquetas crudas de ML («Tamaño de la pantalla»)— y la etiqueta cruda
ya es el nombre del dato, así que va delante del valor. Sin características, la foto ocupa
todo el ancho: tres cajas vacías dirían que al producto le falta algo.

## UTM, reels, #Publicidad y API

**La UTM es distinta en cada red, y se arregla al publicar (23-dic-2026).** El Centro arma UN
enlace con `utm_source=facebook`, así que una publicación en las dos redes contaba el tráfico de
Instagram como de Facebook. `conRed()` lo reescribe justo antes de mandar. Se hace en el script
y no en el Centro **porque el enlace viaja dentro del TEXTO**, no solo en el campo `link` (un
post con foto no tiene campo `link`), así que hay que tocar los dos; y así queda bien aunque el
JSON venga de una versión vieja del Centro. Solo se tocan las URL de comparalo.mx.

**Reels (23-dic-2026).** Campo `video`: URL `.mp4` **alojada en comparalo.mx** —lo único que
controlamos y lo único que podemos quitar—. Las dos redes no lo hacen igual: Instagram es el
camino de siempre con `media_type=REELS`, y Facebook son TRES pasos contra otro host
(`rupload.facebook.com`, que lleva la versión en la ruta: al subir la API hay que cambiarla
ahí también) pasándole la URL en la cabecera `file_url`, sin subir bytes. Un video tarda en
procesarse, así que la espera del contenedor pasa de 30 s a 5 minutos.

**`#Publicidad` es obligatoria y bloquea (23-dic-2026).** Es publicidad de afiliado y hay que
decirlo en el post: lo exige Amazon Associates y es regla fija del proyecto. `validar()` revisa
el texto de CADA red por separado —son dos textos y es fácil ponerla en uno y olvidarla en el
otro— y las plantillas del Centro ya la escriben solas (`rHash` la pone primera en Instagram;
en Facebook va al pie). También se rechaza una **imagen de Amazon** y un **enlace de tienda
dentro del texto**, que antes solo se revisaba en el campo `link` y es justo donde acaba el
enlace en un post con foto.

**La API es v27.0, no v21.0.** v21 la apaga Meta el 21-ene-2027. Se eligió v27 sobre v25 —que
también sigue viva— por margen: Meta retira una versión cada ~2 años y nada de lo que usa el
script cambia entre las dos.

## Workflows

- `publicar-redes.yml` ("Publicar en redes (Facebook e Instagram)") — **manual**: recibe en
  `publicaciones` el JSON del botón «Copiar para publicar» del Centro y corre
  `publicar-redes.mjs`. Sin marcar «aplicar» solo valida (publicar es irreversible). Al final
  regenera el Centro y commitea `redes-report.json`, que es el acuse de recibo con el que el
  Centro marca las fichas que salieron. Secrets: `META_ACCESS_TOKEN`, `META_PAGE_ID`,
  `META_IG_USER_ID`. Lo pegado viaja por variable de entorno, no interpolado en el shell.
  La casilla **diagnostico** (`publicar-redes.mjs --diagnostico`, sin JSON) le pregunta a Meta
  quien es el token, a que pagina llega, si ve la cuenta de Instagram, cuando caduca y si trae
  los cuatro permisos; nunca imprime el token, solo su largura. Existe porque la revision en
  seco solo comprueba que los secrets no esten VACIOS, asi que un token mal pegado o caducado
  no se descubriria hasta la publicacion de verdad, que es irreversible.
- `redes-cola-guardar.yml` ("📥 Guardar la cola de redes") — **manual**: recibe en `cola` el JSON
  de «Copiar para publicar» y corre `redes-cola-guardar.mjs --aplicar`, que lo FUSIONA en
  `scripts/redes-cola.json`. No publica nada.
- `redes-cola.yml` ("📅 Publicar la cola de redes") — **una pasada cada media hora, de
  8:00 a 21:30 CDMX** (dos crons, `0,30 14-23` y `0,30 0-3` UTC), `tope=2`, y manual. La hora
  la decide cada publicación por su campo `hora`, no el cron. Cada
  pasada corre antes `generar-redes-ofertas.mjs --revisar --aplicar` y
  `generar-redes-imagen.mjs --aplicar`, así que lo que se desbloquee o no se pudiera dibujar
  en la corrida de precios entra igual. Saca de la cola lo que toca hoy, regenera el Centro y commitea la cola y el reporte.
  **No lanzarla a la vez que la de precios**, que ocupa el candado `datos-comparalo` ~19 min (y desde el 25-dic-2026 la lanza Alan a mano, sin hora fija): el 23-dic-2026 una corrida de redes se canceló sola
  por eso, sin llegar a ejecutar un solo job. El paso de publicar lleva `continue-on-error` para
  que la cola se commitee aunque Meta rechace alguna —si no, lo que SÍ salió no quedaría marcado
  y se republicaría mañana— y un paso final recupera el rojo.

  **QUIEN LA DESPIERTA ES LA MÁQUINA, NO EL CRON DE GITHUB (23-dic-2026).** GitHub entrega
  los crons de este repo con horas de retraso: la corrida de precios, cuando tenía cron a las 6:00, llevaba días arrancando entre las 10:30 y las 14:50 CDMX, y el día que se escribieron estos crons la
  primera pasada de redes del día llegó a las 21:00 —cuatro horas después del inicio de la
  ventana—. A la de precios el retraso no le hacía nada; aquí la gracia es
  justo la hora, así que se quedaron sin salir a la suya los dos resúmenes del día y dos
  publicaciones del Centro. Por eso la despierta una **tarea programada de Windows**,
  «Comparalo - pasada de redes», cada media hora, que corre
  `scripts/redes-pasada-local.ps1`. Ese script **solo toca el timbre**
  (`gh workflow run`): publicar sigue pasando en Actions, que es donde viven los secrets de
  Meta, así que en la máquina no hay ni un token. Qué publicación sale lo sigue decidiendo
  `toca()` de `publicar-redes.mjs` y nadie más — el script no lee la cola, porque hacerlo
  obligaría a reescribir esa regla en PowerShell y dos copias de una regla se separan—. La
  ventana se convierte a hora de México dentro del script y no se deja escrita en la hora de
  la tarea: el reloj de la máquina va en Mountain Time, una hora menos que CDMX en invierno y
  la misma en verano. Corre **solo con la sesión de Windows iniciada**, porque el token de
  `gh` vive en el llavero del usuario. **Los crons de GitHub se quedan como red**: si la
  máquina está apagada llegarán tarde, pero llegarán, y dos pasadas a la vez no publican dos
  veces (cada publicación se marca `publicada` en cuanto sale, y el `concurrency` las pone en
  fila). Deja un cuaderno en `scripts/.redes-pasada.log`, que está en `.gitignore`.

## ¿Qué workflow uso?

El botón «Copiar para publicar» da el mismo JSON para los dos:

- **Para que salga en su día y a su hora:** pegarlo en `redes-cola-guardar.yml` (con «aplicar»). Solo lo guarda; `redes-cola.yml` lo publica
  en la pasada que toque.
- **Para que salga ahora:** pegarlo en `publicar-redes.yml`. Sin «aplicar» solo valida; con «aplicar» publica en el momento y no se deshace.
