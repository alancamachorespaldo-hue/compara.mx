# Páginas de familias: iPhone, Android y tablets

> **Léelo cuando** vas a dar de alta, fusionar o corregir celulares o tablets.

## La regla de alta

- `_familias-alta.js` — **la regla única para dar de alta un catálogo de ML en una página de
  familias** (celulares). En proteína un catálogo es una tarjeta; en `/celulares/iphone/` es una
  VARIANTE de almacenamiento de un modelo que casi siempre ya existe, así que antes de escribir
  hay que contestar dos cosas y si cualquiera queda en duda NO se publica:
  · **¿de qué familia es?** del atributo `MODEL` de la API, normalizado (sin acentos, sin
  «(sólo eSIM)», sin «dual sim») y comparado con el `nombre` de cada familia **exigiendo
  coincidencia exacta**. «iPhone 17» NO cae en «iPhone 17 Pro» y «iPhone 16e» no cae en
  «iPhone 16». El nombre comercial del anuncio nunca se usa para esto: es texto de vendedor
  («Smartphone Apple iPhone 17 Pro Max 512GB Liberado Nuevo Sellado») y adivinar ahí es
  exactamente el atajo que mete una variante en la familia de al lado. Tampoco el campo `modelo`
  de la bandeja, que cae en `LINE` cuando falta `MODEL` —y `LINE` de un 17 Pro es «iPhone 17»—.
  · **¿cuántos GB?** de `INTERNAL_MEMORY`. Es la llave de la variante, y por eso `almacenamiento`
  es la única obligatoria de la categoría.
  **No crea familias nuevas a propósito** (regla de iPhone; tablets y Android sí las crean, ver sus secciones): una familia no es un contenedor, es la ficha editorial
  del modelo (chip, pulgadas, Hz, versión de USB, zoom, colores y los mensajes de «por $5,000 más
  duplicas el almacenamiento»), y la API no da el USB ni el zoom ni los saltos. Una familia creada
  de oficio saldría medio vacía y la página la pintaría igual que a las curadas. Un modelo nuevo
  entra cuando Alan escribe su familia; después sus variantes entran solas. Salida de emergencia:
  el JSON de publicación acepta `modeloBase` por ficha, que es una decisión suya y se respeta.
  Las características del MODELO que van a la base salen de la FAMILIA, no de la API (es el mismo
  teléfono y la familia las tiene curadas), y se convierten al formato de la base ahí mismo:
  `hz: 120` → `"120 Hz"`, `usb: 3` → `"USB 3"`, `zoom: 16` → `"16x"`, `pantalla: 6.3` → `'6.3"'`.

## Tablets

- **TABLETS: UNA TARJETA ES UN CATÁLOGO, Y POR ESO SU ALTA NO PIDE FAMILIA (22-dic-2026).**
  `/tecnologia/tablets/` es `tipo:'familias'` como celulares, pero no es lo mismo: 33 de sus 34
  familias tienen UNA variante y su `nombre` es el del anuncio tal cual (solo el iPad Air M4 es
  un modelo con variantes de verdad). Aun así el alta exigía que la familia existiera antes, así
  que las 23 tablets marcadas en la bandeja salían **«su modelo todavía no tiene familia en la
  página»** y no entraba ninguna — el mismo muro que tuvo Android, y aquí sin nada editorial que
  escribir. La categoría lleva ahora `familiaPorProducto: true` en `categorias.js` y la familia
  se **crea con el producto** (`altaFamiliaProducto` de `_familias-alta.js`, la misma forma que
  ya usaba el alta de HONOR). Lo que eso cambia, pieza por pieza: `aplicar-nuevos.mjs` arma
  familia + variante + ficha de un solo catálogo y las escribe con `agregarFamilias`;
  `descubrir-catalogo.mjs` no resuelve familia ni compara huecos de capacidad (lo que impide duplicar sigue siendo el `mlId`); y `generar-centro.js` devuelve el `modeloBase` que se va a
  crear, así que el Centro deja «Dar de alta». **No vale para iPhone ni Android**: ahí la familia
  sí es ficha editorial (chip, USB, zoom, los saltos de precio) y crearla de oficio la dejaría
  medio vacía.

## Android

- **Android ENTRA, con su propia regla de alta** (dic-2026; antes estaba fuera porque su
  variante es (capacidad, RAM) con campos `storage`/`ram` y iPhone guarda `almacenamientoGB`).
  Hoy tiene `altaVarianteAndroid()` y, a diferencia de iPhone, **crea la familia sola** con
  `crearFamiliaAndroid()` + `agregarFamilias()`: en Android la API sí da lo que una familia
  pinta. Los nombres de atributo que lee `camposFamiliaAndroid()` son los de ML **en castellano**
  («Modelo del procesador», «Con NFC», «Capacidad de la batería»), no las claves inglesas.
  **Y `normalizarModelo()` borra el «5G»**, así que «A16» y «A16 5G» son el mismo nombre para
  `resolverFamilia()`. Eso es lo que salva el caso del 22-dic-2026: con las dos familias
  escritas, el alta NO adivina, responde `ambigua: dime cuál con modeloBase`, y se publica
  pasando `modeloBase` en el JSON. Con una sola familia habría metido el 5G dentro del 4G sin
  decir nada.

## iPhone

**iPhone: lo que cambia por ser una página de familias** (27-nov-2026). El circuito es el mismo
—buscar, revisar, pegar enlace, publicar— pero con dos diferencias que vienen de que el array de
`/celulares/iphone/` guarda modelos con variantes dentro, no una tarjeta por producto:

- **El duplicado es «mismo modelo, misma capacidad», no el `mlId`.** Mercado Libre tiene varias
  fichas de catálogo del MISMO teléfono (la normal, la «sólo eSIM», la del distribuidor), cada una
  con su propio MLM, así que comparar solo el `mlId` dejaba la bandeja con 300 iPhones de los que
  9 de cada 10 eran el iPhone 17 Pro 256 GB que ya está publicado con otro número. Lo que
  identifica el teléfono en esta página es (familia, capacidad): `descubrir-catalogo.mjs` arma ese
  par con `_familias-alta.js`, lo compara contra la página **y** contra la base, y lo repetido va
  a `duplicados` con motivo `modelo+capacidad`. Medido el 27-nov-2026: de 306 iPhones de catálogo
  relevantes, 79 eran capacidades ya cubiertas. Lo que sí entra a la bandeja son los huecos reales
  (17 pares familia+capacidad que faltaban) y los modelos que el sitio no cubre.
- **Un producto sin familia no se puede publicar, y se ve desde el Centro.** Cada ficha de la
  bandeja lleva `_familia` (el `modeloBase` donde entraría) o `null` con el motivo; el Centro lo
  enseña como una validación más, así que un iPhone 15 Pro —que no tiene familia escrita— no se
  manda al workflow para que lo rechace allá. De los 225 guardados, 109 tienen familia y 116
  piden que se escriba antes la ficha del modelo (iPhone 16 Pro, 15, 15 Pro, 15 Pro Max,
  16 Pro Max, iPhone 18 no-Pro, iPhone Air 2).
- Varias fichas pueden apuntar al mismo hueco; se guardan todas a propósito, para poder elegir.
  Al publicar una, las hermanas quedan rechazadas con un motivo claro y la siguiente búsqueda ya
  las cuenta como `modelo+capacidad`.
- Qué da la API de un iPhone (63 catálogos activos, 26-nov-2026): `MODEL` 100 %,
  `INTERNAL_MEMORY` 98 %, `DISPLAY_SIZE` 96 %, cámara 90 %, `PROCESSOR_MODEL` 92 % en los viejos
  pero 5 de 8 en los nuevos, `DISPLAY_REFRESH_RATE` 0 %. Y **no se mapean `usb` ni `zoom`**: en
  esta página son números editoriales (versión de USB, aumento del tele), no lo que da la API
  («USB-C»), así que volcarlos pintaría basura.

## Fusionar familias de Android

**UNA FAMILIA DE ANDROID NO ES UN NOMBRE, ES UN TELÉFONO (22-dic-2026).** `/celulares/android/`
tenía el mismo teléfono en dos familias, dos veces, y la API lo zanjó: `oppo-reno14` y
`oppo-reno14-5g` eran los dos *Línea Reno / Modelo Reno14*, 5G, Dimensity 8350, 6.59" y 512/12
(se quedó `MLM74343693`); `samsung-a16` y `samsung-a16-5g` eran los dos *Modelo A16*, `SM-A165M`
y **red 4G** — el «5G» del sitio no lo respaldaba ninguna ficha, y la guía de menos de $5,000 le
dedicaba una sección entera a ese teléfono como «la opción 5G más accesible». Al fusionar, la
variante que sale **no se borra de la base**: en una página de familias es una variante, así que
queda oculta con `_motivoBaja` y `_bajaFecha`, conservando `mlId`, precio e imagen.
El A16 5G de verdad es **`MLM62494613`** (Exynos 1330, red 5G, 6.6"); su familia se escribió el
mismo día con `crearFamiliaAndroid()` y nace con `variantes: []`, que **la página no pinta** (una
familia sin nada que comprar no sale en el listado). Se llena al publicar esa ficha desde la
bandeja **con `modeloBase: 'samsung-a16-5g'` en el JSON**, por lo del «5G» que se normaliza.
Antes de fusionar dos familias, preguntarle a `/products/{id}` por las dos: el nombre que les
pusimos no es prueba de nada.
El 22-dic-2026 cayó la tercera, el **Galaxy Z Flip 8**, y la destapó el arreglo de
`normalizarModelo`: `samsung-galaxy-z-flip-8` y `samsung-galaxy-z-flip8` eran tres fichas de ML
del MISMO `SM-F776B` —Exynos 2600, 6.9", 512/12— en Rosa, Crema y Grafito, y la página las
pintaba como dos teléfonos. Se quedó **`MLM73200227`** (Grafito, $21,999, el más barato de los
tres y los tres vivos), con los tres colores en `colores` y la imagen de ESE anuncio. Lo que
enseña el caso: **una capacidad imposible es señal de duplicado**. La ficha de Crema publica en
ML «Memoria interna 12 GB / Memoria RAM 512 GB— al revés—, y nuestra base lo había copiado tal
cual, así que el listado ofrecía un Flip8 de 12 GB de almacenamiento que no existe y que caía en
el filtro «Hasta 64 GB». No se corrigió el dato: esa ficha sale, y el valor queda como estaba
con su `_motivoBaja` para que se entienda de dónde venía.
