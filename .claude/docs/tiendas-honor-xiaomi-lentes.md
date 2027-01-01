# HONOR, Xiaomi y LentesWorld (Awin)

> **Léelo cuando** vas a tocar productos, precios, altas o características de esas tiendas, o qué tienda manda en la tarjeta.

## Xiaomi

- **XIAOMI, TIENDA OFICIAL (29-dic-2026).** Va en `ofertas[]` como HONOR y usa su mismo lugar en la tarjeta
  (`MARCA_IC` de `cmx-list.js`). `precios-xiaomi.mjs` lee precio y existencias de go.buy.mi.com (el `in_stock` del
  feed es 1 en todo, también en lo agotado) y corre en `precios-honor.yml`. Elige el color más barato con
  existencias y cambia el enlace a ese color. Se agrega a un producto ya publicado con
  `--vincular=<categoria>:<id>=<gid>`, solo si es el mismo modelo, RAM y capacidad; una «Versión Global» no lo es.
  Los enlaces de Awin viven en `scripts/xiaomi-enlaces.json`. Evento `affiliate_click_xiaomi`, que sí suma a
  «clics a tienda». Prohíben los anuncios de pago (buscadores, Facebook Ads y Google Ads).
- `alta-xiaomi.mjs [--aplicar]` — da de alta en `/celulares/android/` los celulares que Xiaomi vende HOY y que no
  tienen su botón (29-dic-2026). Las características salen de `scripts/xiaomi-fichas.json`, leídas a mano de la ficha
  oficial de mi.com/mx; un modelo que no esté ahí se reporta y no entra. Una versión que ya estaba recibe la oferta, y si
  se había retirado porque murió su enlace de Mercado Libre, vuelve solo con Xiaomi. Se puede repetir sin duplicar.
  Precio y existencias diarias: `precios-xiaomi.mjs`, en la misma corrida que HONOR (`precios-honor.yml`).
- `alta-xiaomi-tablets.mjs [--aplicar]` — lo mismo en `/tecnologia/tablets/` (29-dic-2026): una tarjeta por modelo y RAM con sus
  capacidades. Lee `tablets` de `xiaomi-fichas.json`; `ligar` dice qué versión ya estaba publicada. En `xiaomi-enlaces.json`
  las tablets llevan `tablet: true`, y `grupo` separa un paquete (tablet con teclado) de la tablet sola.
- `alta-xiaomi-planas.mjs --tipo=relojes|audifonos|televisiones|freidoras|streaming [--solo=modelo,…] [--aplicar]` — lo mismo en esas
  páginas (29-dic-2026): una tarjeta por modelo, con el color más barato. Lee la clave del tipo en `xiaomi-fichas.json`; ahí `ligar`
  es `{ id nuestro: gid del mismo color }`. En `xiaomi-enlaces.json` llevan `reloj`, `audifono`, `tele`, `freidora` o `stream` y no tienen `ram` ni
  `gb`. La batería es la máxima que anuncia la marca; en audífonos, la total con el estuche.
  Las fichas de las televisiones agotadas ya están escritas: cuando vuelvan a tener existencias, basta con repetir la corrida.
  Dos freidoras (Dual Zone 10L y Smart 6.5L) no tienen ficha a propósito: mi.com dice 220-240 V y en México son 127 V.

## LentesWorld y lentes de sol

- **LENTESWORLD (29-dic-2026).** Distribuidor de lentes (SmartBuyGlasses), no tienda oficial de una marca. Va en `ofertas[]` como Xiaomi.
  `alta-lentesworld.mjs --categoria=…` publica lo que dice `lentesworld-fichas.json`: se liga SOLO por el mismo código de barras, porque el mismo
  armazón cambia de precio según la mica. `precios-lentesworld.mjs` lee el feed 116777 de Awin y corre en `precios-honor.yml`; su `in_stock` es 1 en
  todo, así que agotado = la fila desaparece dos corridas seguidas. Su sitio bloquea a los programas: no saltárselo, y nunca abrir el enlace de Awin.
  **Lentes de sol (`/lentes-de-sol/`, clave `lentes_sol`):** cada par va en una tarjeta con las dos tiendas solo si el código de barras es el mismo
  (bloque `ml` de la ficha, con el enlace ya comprobado). Forma, color y micas se revisaron en la foto; «Polarizados» queda vacío si las tiendas no coinciden.
  Nada de afirmaciones médicas ni de «sin receta». Evento `affiliate_click_lentesworld`, que sí suma a «clics a tienda».

## Qué tienda manda

- **MANDA LA TIENDA MÁS BARATA, Y CADA TIENDA TIENE SU HISTORIAL (29-dic-2026, decisión de Alan).** En `cmx-list.js`
  `price()` es el más bajo entre Mercado Libre y HONOR o Xiaomi (precio grande, primer botón, orden, filtro y
  comparativa); `priceML()` es solo el de Mercado Libre, y con él van el veredicto y los avisos. A igual precio gana
  Mercado Libre, y una oferta sin leer hace más de 3 días no se pone primero. `historico-tiendas.mjs` guarda el
  precio diario de HONOR y Xiaomi en `scripts/historico-tiendas.json` (corre en `precios-honor.yml`) y
  `generar-historico.js` lo publica como `otras.<tienda>`: nunca se mezcla con la serie de Mercado Libre. La ventana
  dibuja la segunda línea con 7 días registrados.

## Características de HONOR

- `_honor-especs.js` — **la regla única para leer las características de un producto de HONOR
  desde su NOMBRE**, que es casi lo único que da el feed de Awin (`specifications` es marketing).
  Hasta dic-2026 solo se leían RAM, capacidad y color, así que las 11 tablets y las 5 laptops de
  HONOR salían con «Sin dato» en pantalla, procesador y sistema **teniéndolos escritos en el
  nombre** («MagicBook X 15 Intel® Core™ i3-10110U/Windows 10 Home/8GB + 256GB/15.6 pulgadas»).
  Devuelve las claves de `categorias.js` con el formato de la base (`pantalla: '15.6 "'`,
  `bateria: '6600 mAh'`, `so: 'Windows 11 Home'`). Lo que no se puede leer con certeza **no se
  escribe**: no se deduce que una tablet HONOR es Android porque «todas lo son». También vive
  aquí `memoriaDe()`, con las dos trampas que costaron datos publicados: el paréntesis de la RAM
  virtual cae a los dos lados del «GB» (`16GB(8+8)+256GB` y `16(8+8)GB+256GB`, que dejó al Pad 9
  sin RAM) y la «B» final a veces falta (`4GB+128G`, que dejó al Pad X7 con «almacenamiento: 4 GB»).
  La usan `importar-honor.mjs`, `aplicar-honor.mjs` y `honor-especs.mjs`.
- **LAS CARACTERÍSTICAS DE HONOR SALEN DE SU FICHA OFICIAL, NO SOLO DEL NOMBRE (22-dic-2026).**
  Leerlas del nombre alcanza en laptops y tablets y no alcanza en nada más: «HONOR Watch 2i
  Black» y «HONOR Earbuds 4» no dicen una sola característica, así que los 8 relojes y los 5
  audífonos del feed salían en el sitio con **«Especificaciones no disponibles»**. Lo que sí hay
  es la ficha de honor.com, cuya URL ya trae el feed (`_fichaHonor`). `_honor-ficha.js` la lee
  por los DOS caminos que publica HONOR, porque ningún producto está en los dos:
  · la página `…/spec/`, servida ya armada, con pares etiqueta → valor
  (`<h3 class="…list-item-p1">` + `data-class="p2" data-value="…"`): celulares, tablets,
  wearables y el audio de la línea HONOR;
  · el JSON `…/jcr:content.specs.json`, de donde la plantilla vieja se pinta sola: laptops y
  todo HONOR CHOICE, que en HTML llegan VACÍOS. Ahí no hay pares, hay bloques de texto por
  sección (`displayContent`, `sizeContent`), una línea por dato.
  Las dos lecturas devuelven lo mismo —`'Sección · Etiqueta': 'valor'`— y lo crudo se cachea en
  `scripts/honor-fichas.json`, como `_mlAtributos` guarda lo crudo de ML.
  **El orden de las fuentes no es capricho: lo que ya está, luego el NOMBRE, y al final la
  ficha.** El nombre es de nuestro SKU y la ficha es del MODELO, y no siempre son el mismo
  aparato: la página de la MagicBook 15 anuncia «Ryzen 5 3500U / 8GB» y el producto del feed es
  el «Ryzen 5 5500U / 16+512GB». Por eso **no se mapean RAM, capacidad ni procesador de
  laptops**, ni el `formato` de audífonos (es el vocabulario cerrado del filtro y la ficha no lo
  dice con esas palabras: deducirlo de «Earbuds» metería los de oído abierto en In-ear).
  Tampoco sale nunca un 'No' de un dato que falta.
- `honor-ficha.mjs [--categoria=a,b] [--forzar] [--pausa=900] [--mapear=<id>:<url>]` — baja esas
  fichas y las cachea. **No toca la base ni ninguna página.** Resuelve la URL desde `_fichaHonor`
  y, cuando esa apunta a `/mx/shop/buy/?skucode=…` (que no dice qué producto es), buscando el
  slug en el **sitemap** de honor.com. El emparejamiento **no compara palabras**: arma un patrón
  del slug (el guion vale por cualquier separador, entre letra y cifra puede haber espacio) y lo
  exige entero y con límites de palabra, que es lo que separa «Pad X9» de «Pad X9a» y «X7» de
  «X7b»; un slug de una sola palabra sin cifras es el GENÉRICO de la línea («honor-watch») y se
  descarta, porque casaría con cualquier reloj de la marca. Si dos empatan no elige ninguno: eso
  sale como `sin_ficha` y se resuelve con `--mapear`. Cuenta como HONOR lo del feed, lo que tiene
  oferta de la tienda **y lo de la marca que entró por Mercado Libre** (un «Reloj Inteligente
  Honor Watch X5i» de ML es el mismo aparato). 22-dic-2026: 110 fichas de 118 productos; las 8
  que faltan son modelos que honor.com MX no publica (X9d, Magic V5, Play 20A, Play 10A,
  Choice T10) y el HONOR CHOICE Earbuds X5 Pro no publica ni una característica.
  También es **la fuente con la que el alta crea una familia de Android** (ver «Altas de HONOR»): sin
  correrlo antes, un celular de HONOR cuyo modelo no esté en la página no se puede publicar.
- `honor-especs.mjs [--categoria=a,b] [--aplicar] [--corregir-memoria]` — pone al día lo que YA
  está publicado de HONOR, con esa regla **y con la ficha oficial** (`honor-fichas.json`).
  **Solo rellena huecos**, en la base y en la página (por `id` en las planas y por `_modeloBase`
  en las de familias, donde las características del modelo viven en la FAMILIA y no en la
  variante, con `escribirEspecsObjeto` de `_html-precios.js`). `cam` y `camPrincipal` son **el
  mismo hecho con dos nombres**: si una tiene valor, la otra no se rellena desde la ficha y la
  diferencia se reporta (el X7d tenía `cam: '50 MP'` de ML y la ficha dice 108, y escribir las
  dos dejaba el mismo teléfono anunciando dos cámaras). Las familias de **campos planos**
  (`/celulares/android/`: `chip`, `pantalla`, `hz`, `bateriaMah` en MILES, `nfc` booleano) no las
  tocaba nadie —`escribirEspecs` se niega en familias y `escribirEspecsObjeto` necesita un objeto
  `especs`—, así que ahora van con `escribirCamposFamilia`, que empareja por `modeloBase` o por
  el `id` de una variante y **puede agregar un campo que falte, solo si otra familia del mismo
  array lo tiene** (prueba de que la página lo pinta: 111 de 151 traen `bateriaMah` y la HONOR
  600 5G no). `--corregir-memoria` es la única excepción y hay
  que pedirla: pisa una RAM o una capacidad que el lector viejo leyó MAL (no vacía). Las tarjetas
  de **campos planos** (laptops: `procesador`, `os`, y la pantalla como número) no las toca: ahí
  lo dice y el paso es `sync-especs-plana.mjs --categoria=laptops --aplicar`, su dueño.

## Precios diarios de HONOR

- **SIN OFERTA NO ES UN ERROR DE RED (31-dic-2026).** Si la ficha de honor.com abre y ya no publica oferta de nuestro SKU,
  `precios-honor.mjs` lo esconde (`agotado`) cuando se confirma en un segundo día; si la oferta vuelve, regresa solo. Antes se tomaba
  como falla de red y 14 productos siguieron dos semanas a la vista con el precio del feed.
- **El tope de salto es 60 % en HONOR, Xiaomi y LentesWorld** desde el 1-ene-2027 (decisión de Alan; antes 25), igual que en Mercado
  Libre. Lo que lo pasa queda en el reporte de cada tienda; no sale en la lista de revisión de GitHub.
- En HONOR, una **subida** mayor al tope se acepta si otro día se lee el mismo precio (casi siempre terminó una rebaja); una **bajada**
  mayor al tope no se escribe y se revisa a mano. `--confirmar` acepta las subidas y las faltas de oferta sin esperar al segundo día.

## Altas de HONOR

**EL ALTA DE HONOR SÍ CREA FAMILIAS DE ANDROID, CON LA FICHA OFICIAL (22-dic-2026).**
`aplicar-honor.mjs` se negaba a crear la familia de un celular «porque el feed de Awin no trae
chip, pantalla ni cámara», y con eso los 54 celulares de la tienda HONOR llevaban semanas sin
poder publicarse: **ninguno** de sus 31 modelos existía como familia en la página —los HONOR que
hay vinieron de Mercado Libre y son otros (X7d, X9d, Magic 8 lite, 600 5G)—. Lo que no tenía esos
datos era el FEED; la **ficha oficial de honor.com los trae todos**, así que la familia se crea
con ella y solo con ella (`camposFamiliaDeFicha` de `_honor-ficha.js` → `crearFamiliaAndroid`,
cuya batería y NFC se le entregan con los nombres de atributo de ML, que es su idioma). Si la
ficha tampoco da **ni chip ni pantalla**, se reporta para escribirla a mano: esa es la regla de
siempre, porque una familia creada de oficio medio vacía la pinta la página igual que a las
curadas. La familia nace **con sus variantes dentro y se escribe de una sola vez**
(`agregarFamilias`): con dos escrituras el simulacro mentiría siempre, porque la segunda fallaría
al no haberse escrito la primera. Dos fichas del mismo (capacidad, RAM) son dos COLORES del mismo
teléfono y la variante es una sola: entra la primera y la otra se reporta. El `nombre` lleva la
marca en MAYÚSCULAS («HONOR 600 Pro») porque el feed la trae en minúsculas y el listado la
enseñaba junto a «Honor X7d». Una familia **ambigua** no la decide el alta: sigue pidiendo
`modeloBase`.

«**Magic8 Lite**» y «**Magic 8 lite**» son el mismo teléfono (22-dic-2026). `normalizarModelo()`
separa ahora letra de cifra en los dos sentidos, porque ese espacio no significa nada y cada
fuente lo pone donde quiere: sin eso el alta de HONOR iba a crear una familia que YA estaba. No
afloja la comparación exacta —«16e» sigue siendo «16 e» y no cae en «16»— y lo único que destapó
en las 151 familias de Android fue un duplicado real, ya fusionado (ver `familias-celulares.md`):
`samsung-galaxy-z-flip-8` y `samsung-galaxy-z-flip8` eran el mismo modelo (mientras estuvieron las dos salía «ambigua», que es lo seguro: no se publica nada mal).

**UN PRODUCTO AGOTADO NO SE PUBLICA, Y HAY QUE MIRARLO ANTES (22-dic-2026).** El `estado` de la
oferta en `bandeja-honor.json` es `sin_verificar`: lo escribe el feed y no dice si hoy se vende.
De los 54 celulares de HONOR, al abrir su enlace con `resolverHonor()` resultaron **7 con stock**,
29 agotados y 18 cuya ficha ya no publica JSON-LD de oferta (descatalogados). Publicar los 54
habría metido 47 tarjetas que nadie puede comprar y que `precios-honor.mjs` iba a esconder sola
dos corridas después. Antes de un alta de HONOR en bloque: abrir los enlaces, publicar lo vivo y
dejar lo demás en la bandeja, de donde vuelve cuando regrese el stock. Lo medido se guarda ahí
(`oferta.estado` + `_stockFecha`), así que el panel no vuelve a prometer lo que no hay. Y lo
publicado **sale del panel**: `aplicar-honor.mjs` no marcaba nada y `generar-centro.js` mandaba la
bandeja entera, así que un producto ya publicado seguía ofreciéndose y lo único que lo frenaba era
el candado del EAN duplicado, media hora después y en el resumen de un workflow; ahora lleva
`estado:'publicado'` y el Centro lo cuenta aparte.

## Workflows

- `precios-honor.yml`: precios y existencias de HONOR, Xiaomi y LentesWorld, a diario a las 16:17 UTC (10:17 CDMX; GitHub
  suele retrasarlo) y manual. Tiene su propio candado (ver `workflows.md`).
- `publicar-honor.yml`: manual; recibe el JSON del Centro y corre `aplicar-honor.mjs`, `sync-pausas.js`, `sync-hub-counts.js`,
  `generar-centro.js`, `check-site.js` y `validar-datos.js`.
