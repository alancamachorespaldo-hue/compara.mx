# Dar de alta productos nuevos: la bandeja

> **Léelo cuando** vas a dar de alta, publicar o eliminar productos nuevos desde la bandeja del Centro, o a tocar `aplicar-nuevos.mjs`.

## El flujo completo

El flujo completo, de la API al sitio:

1. **Buscar.** En el Gestor del Centro, el botón «🔎 Buscar catálogo en API de Mercado Libre» abre
   el workflow `descubrir-catalogo.yml` (manual; el campo de categoría acepta `todas`, una clave
   o varias con coma, más fuente y tope). El Centro es un artifact: no puede guardar credenciales
   ni llamar a ML desde el navegador, por eso la búsqueda corre en Actions o en la máquina
   (`node scripts/descubrir-catalogo.mjs --todas --aplicar`, o `--categoria=proteina`).
2. **Revisar.** En el Gestor, estado **«Nuevos sin publicar (bandeja)»** (más «pendientes de
   enlace» y «pendientes de validación»): otra tabla, con imagen, marca, características, ID de
   catálogo, estado y enlace. **Primero se elige la categoría**: sin ella sale un resumen con una
   fila por categoría (pendientes, se venden hoy, falta enlace, requieren atención, quitados
   aquí) y un botón «Trabajar». Los datos salen de `scripts/centro-bandeja/<clave>.json`, que
   publica `generar-centro.js` al lado del Centro **como `bandeja-<clave>.json`** y se pide con
   `fetch` solo el de la categoría elegida. Las miniaturas son las de siempre (`generar-miniaturas.mjs`, clave
   `bandeja:<MLM…>`), porque la CSP del artifact bloquea toda imagen externa.
3. **Completar.** El enlace de afiliado se pega en la pestaña **Identificación** (es lo primero
   que uno quiere hacer al abrir la ficha) o en **Enlace y publicación**, que además trae el de
   Amazon, la corrección de características y la lista de validaciones. «Publicar producto» está
   **deshabilitado** hasta que pasen todas. Lo capturado vive en la colección `bandeja` del
   almacenamiento del Centro, nunca en el repo.
4. **Dar de alta, varios de una vez.** Cada fila tiene casilla y la cabecera marca todo lo que se
   ve. Con algo marcado aparecen **Dar de alta** y **Eliminar**: el alta mete en la cola de
   publicación solo lo que pasa las validaciones y dice en un aviso cuántos quedaron fuera y por
   qué («3 dados de alta · 2 sin enlace»).
5. **Publicar.** «Copiar para publicar» copia el JSON; se pega en el workflow
   **`publicar-nuevos.yml`** y ahí corre todo: abre cada enlace, saca el precio, escribe el
   producto en la base y su tarjeta en la página, y hace commit. En la máquina es lo mismo con
   `node scripts/aplicar-nuevos.mjs cambios.json --aplicar`. Nada se publica solo al pegar el enlace.

**Nada se queda fuera en silencio (30-nov-2026).** Alan marcó 19 omega 3 con enlace, dio
«Dar de alta», copió y solo se publicaron 13: a 6 les faltaba `porciones` (la obligatoria de la
categoría), y el único aviso era un toast que se va solo. La API da `porciones` en ~55% de omega 3,
47% de vitamina D y 51% de complejo B, así que la pérdida era de todos los días y en todas las
categorías. Ahora: «Dar de alta» deja un **aviso fijo** con la lista de los que no entraron y por
qué (con «Marcar solo estos»), la barra pinta un chip rojo **«N marcados que NO van»**, y «Copiar
para publicar» dice «Copiados 13 de 19 marcados» cuando copia de menos. Y cuando lo único que
falta es una característica, el botón **«Dar de alta de todos modos»** los manda con `forzar:true`
en el JSON; `aplicar-nuevos.mjs` publica esos con la característica vacía —lo que esas páginas ya
hacen con las fichas incompletas— y lo dice en el resumen. `forzar` **solo** se salta las
obligatorias: sin enlace, sin ID, sin familia o sin precio no se publica nunca.

**Ver y arreglar lo que le falta una característica (30-nov-2026).** La columna «Características» de la bandeja llevaba escritas a mano cuatro claves de suplementos, así que en laptops o televisiones decía «—» aunque la ficha viniera llena, y nunca decía qué falta. Ahora sale de las `especs` de la propia categoría y pinta en rojo **«⚠ falta porciones»**, y la barra tiene el chip **«⚠ Falta característica N»** (el filtro existía solo dentro del desplegable, que es donde no se ve). En la pestaña Características, debajo de cada obligatoria vacía, `banPistas()` cita las frases de la ficha de ML donde aparece esa palabra —atributos crudos, bullets y descripción— para no tener que abrir la publicación: el Kion de omega 3 no trae el atributo «Cantidad de porciones», pero su descripción dice «SOFTGELS … MINI: 30 porciones». También busca con los SINÓNIMOS de la clave, porque ML guarda el mismo hecho con otro nombre según el vendedor: el GNC Fish Oil no trae «Cantidad de porciones» pero sí «Unidades por envase: 360». Y cuando falta una obligatoria, la lista completa de atributos de la API se abre sola (un `<details>` cerrado no se abre nunca). Cubre el 64% de los huecos. **Los sinónimos amplian la cita, nunca el mapeo**: de 42 fichas de suplementos que traen los dos atributos, 11 NO coinciden —una porción puede ser 2 o 3 cápsulas, así que 120 unidades son 60 porciones—, o sea que copiar unidades a porciones se equivocaría en 1 de cada 4. **Solo cita, no rellena**: se probó extraer el número pegado a la palabra y acertaba a medias («Peso de la porción: 1.2 g» → 1.2), y un botón que mete el dato equivocado de un clic es peor que teclearlo. Lo que se escribe a mano ahí vale como válido y desbloquea la publicación sin forzar nada.

**«Unidades por envase» NO es «porciones», y está medido (1-dic-2026).** La pregunta vuelve sola al ver una ficha de ML: si la API trae `UNITS_PER_PACKAGE: 90`, ¿por qué no se copia a `porciones` y deja de frenar? Porque no es el mismo dato. De **260** fichas de suplementos de formato cápsula/tableta que traen los DOS atributos, **98 no coinciden** (u=60/p=720, u=1/p=150, u=500/p=250, u=360/p=180): una porción puede ser 2 o 3 cápsulas, y a veces el vendedor cuenta envases. Restringir a formato cápsula no ayudó: 62% de acierto. Y `porciones` es lo que alimenta el **costo por porción** y el costo por gramo de omega 3 de la página —el argumento de compra—, así que equivocarlo en 4 de cada 10 es peor que dejarlo vacío. Lo que sí se hace: enseñar «Unidades por envase: 90» como PISTA junto al campo. No volver a proponer el mapeo.

**Completar características en bloque.** El botón de la bandeja (aparece cuando hay alguna ficha con hueco) pone hasta 40 fichas en el panel, cada una con su pista de ML al lado y un campo, y se teclean de corrido; lo que se deja vacío sigue pendiente. Es el gemelo de «Pegar enlaces en bloque» para el otro cuello de botella del alta: en los suplementos son ~70 productos por categoría, y abrirlos de uno en uno era el paso que mataba el alta. Se guarda en la colección `bandeja` del Centro, igual que una edición de ficha.

**Un producto no publicado no se va de la bandeja.** `aplicar-nuevos.mjs` pone `estado:'publicado'` solo en el que publicó, y `generar-centro.js` manda al Centro únicamente los pendientes (los publicados pasan a contarse en el chip «✓ N ya en publicados»). Así que lo que se quedó fuera por una característica sigue ahí, en «Nuevos sin publicar», hasta que se complete o se elimine a mano.

**UN ENLACE SOLO PUEDE SER DE UN PRODUCTO (21-dic-2026).** Al pegar enlaces en bloque es fácil
que dos fichas acaben con el MISMO `meli.la`: una línea mal alineada al pegar de Excel y ya está.
Entonces una de las dos lleva al producto equivocado, `aplicar-nuevos.mjs` lo descubre al abrir el
enlace (`resolverAfiliado()` comprueba que abra ESE ID de catálogo) y la rechaza — pero eso se ve
media hora después, en el resumen del workflow, y no dice cuál de las dos es la buena. Por eso el
Centro lo detecta antes: `banIndiceLinks()` indexa por `linkML` todo lo capturado y
`banLinkRepetido()` dice con qué otra ficha choca. Se ve en cuatro sitios —el chip rojo
**«⚠ Enlace repetido»** en la fila, el filtro **«Nuevos · con el enlace de otra ficha»** y su chip
en la barra, una validación en la pestaña «Enlace y publicación», y la anotación `⚠ REPETIDO con
MLM…` dentro de «Pegar enlaces en bloque»— y **bloquea «Dar de alta»**, así que una ficha repetida
no entra en la cola ni viaja en «Copiar para publicar». Se arregla en el mismo cuadro de pegado:
pegar el bueno encima, o escribir un **`-`** en lugar del enlace para quitarlo (dejar la línea en
blanco NO lo borra: eso es «todavía no lo tengo», y borrar por omisión le costaría los enlaces a
quien pega media lista). Encontrado así: de 12,383 fichas capturadas, 635 con enlace, exactamente
**2 enlaces repetidos y 4 fichas**, las cuatro en celulares_android — `meli.la/1GMSHG2` en
`MLM22322431` (Huawei Nova 10 Pro) y `MLM62631456` (Pixel 10), y `meli.la/1mC4Zqk` en
`MLM52050903` (Z Fold7) y `MLM58366169` (Oppo Reno 14).

**Eliminar es en dos pasos, sin `confirm()`**: el artifact corre en un iframe de caja de arena,
donde `confirm()` no abre nada y devuelve `false` — por eso el botón Eliminar no hacía nada
(26-nov-2026). Ahora el primer clic lo pone en «¿Seguro?» y el segundo lo quita de la bandeja.
Quitar de la bandeja no toca la base ni ningún producto publicado.

**Obligatorias contra recomendadas.** `obligatorias` bloquea la publicación; `recomendadas` solo
avisa. Solo se ponen como obligatorias las que la API suele dar: `proteinaPorPorcion` pasó a
recomendada porque la API no la da en NINGÚN producto, así que exigirla convertía dar de alta 150
fichas en 150 capturas a mano. Si se publica sin ella entra como `null` —lo que esa página ya hace
con las fichas incompletas—, nunca deducida del nombre comercial.

## Comprobar si se vende

**El paso «comprobar» es manual, y no hay manera de que no lo sea** (26-nov-2026, decisión de
Alan tras encontrar 8 pausados de cada 10). Lo que se hizo es que cueste un clic: cada fila de la
bandeja lleva **Abrir ↗** (la ficha en ML), **✓ Sí** y **✗ No**. El ✗ saca el producto de la
bandeja para siempre —una búsqueda futura no lo vuelve a traer una vez que corre `eliminar-bandeja.yml` (hasta entonces el borrado solo vive en el Centro), porque `fundir()` respeta el
estado `eliminado`— y el ✓ lo deja marcado como comprobado (`revisado:'ok'` en el almacenamiento
del Centro). Los del ranking cuentan como comprobados de entrada. Filtros: **«Por comprobar en
ML»** y **«✓ Comprobados»**. Así el orden de trabajo es: comprobar en bloque primero (barato,
un vistazo por ficha) y pegar enlaces solo en los que sobreviven, en vez de ir alternando las dos
cosas producto por producto.

**El camino sin revisar a mano (26-nov-2026).** Comprobar abriendo fichas una por una sigue
disponible, pero no hace falta: el enlace de afiliado SÍ se puede abrir por programa —es lo que
hace la corrida de precios en cada pasada— así que la publicación hace de comprobación. En el Centro,
**«Pegar enlaces en bloque»** acepta una línea por producto (ID y enlace en cualquier orden,
pegado de Excel tal cual) y los reparte por la bandeja. Después, al publicar,
`aplicar-nuevos.mjs` abre cada enlace y:
· da precio → publica el producto;
· está **pausada** o **no da precio** → el producto **sale solo de la bandeja**
(`estado:'eliminado'` + `_motivoBaja`), que es la comprobación hecha sin un clic de más;
· el enlace abre **otro** producto, o falla la red → NO da de baja nada: eso es un problema del
enlace, no del producto, y se reporta para revisarlo.
Las bajas se escriben aunque no se publique ni un producto, para no tener que volver a abrir los
mismos enlaces muertos.

Una categoría entra al descubrimiento agregándole un bloque `descubrir` en `categorias.js`
(términos, `categoriasML` para el ranking, dominios, clase, mapa de atributos → `especs`,
`tipos`, `valores`, obligatorias, recomendadas, y opcionalmente `firma` para el aviso de posible
duplicado). El workflow `descubrir-catalogo.yml` ya NO lleva lista de categorías: su campo
`categoria` es texto y acepta `todas`, una clave o varias con coma (GitHub admite 20 opciones de
`choice` como máximo y el registro ya tiene 26); `publicar-nuevos.yml` nunca llevó lista, la
categoría viaja dentro del JSON pegado.

## Publicar: `aplicar-nuevos.mjs`

- `aplicar-nuevos.mjs <cambios.json> [--aplicar]` — publica lo que Alan aprobó en el Centro. Es el
  ÚNICO camino de la bandeja al sitio. Antes de publicar comprueba, producto por producto: que
  siga en la bandeja, que tenga enlace de ML, que **ese enlace abra de verdad ese ID de catálogo**
  (`resolverAfiliado()`, el mismo de los precios: si abre otra cosa, no publica), que dé precio y
  no esté pausada, que estén las `obligatorias` de la categoría, que un `linkAmz` lleve
  `tag=guiasdecomp01-20` y que el ID no esté ya en la base. Escribe el producto en
  `merged-admin.json` **y** su tarjeta en el array JS de la página con `agregarProductos()` de
  `_html-precios.js`, que copia el esquema de campos del primer producto que ya está en esa página
  y parsea el array antes de escribirlo. Borrar desde la bandeja es lógico (`estado:'eliminado'`):
  no toca la base ni ningún producto publicado. Después: `sync-pausas.js`, `sync-hub-counts.js`,
  `generar-centro.js`, `check-site.js`.

## Workflow

- `publicar-nuevos.yml` ("Publicar productos nuevos") — **manual**: recibe en `cambios` el JSON
  del botón «Copiar para publicar» del Centro y corre `aplicar-nuevos.mjs --aplicar` (un archivo
  por categoría), `sync-pausas.js`, `sync-hub-counts.js`, `generar-avisos-catalogo.js`,
  `generar-buscador.js`, `marcar-publicados.js`, `generar-centro.js`, `check-site.js` y
  `validar-datos.js`, y hace commit. Es el camino por el
  que un producto de la bandeja llega al sitio sin tocar la máquina. Lo pegado viaja por variable
  de entorno, no interpolado en el shell.

## Productos UP: publicaciones sin ficha de catálogo

Para cualquier categoría (31-dic-2026), con la skill `comparalo-obtener-productos-up-ml`. Se leen en el Chrome de Alan
(`scripts/up/navegador.js`), `productos-up.mjs` los filtra y `aplicar-nuevos.mjs --up` los publica desde
`scripts/productos-up.json`, no desde la bandeja. Llevan `itemId`/`upId` y `mlId: null`, como las motos, y la corrida de
precios los reconoce por ahí. **El mismo modelo con dos vendedores son dos tarjetas a propósito** (decisión de Alan: que la
gente compare); el nombre lleva «· vendedor». No fusionarlas.

## Al terminar un alta

1. Leer el resumen del workflow: lo rechazado sigue en la bandeja; lo pausado o sin precio salió solo.
2. En la máquina: `git pull --rebase`, `node scripts/generar-centro.js` y `node scripts/generar-miniaturas.mjs` (si no, lo nuevo
   sale sin foto en el Centro).
3. Republicar el Centro (ver `centro-control.md`): solo refleja el repo cuando se republica.

Un `linkAmz` capturado aquí se guarda en la base, pero no se enseña en los listados: los enlaces de Amazon van solo en
sus guías (regla de `CLAUDE.md`). `eliminar-bandeja.yml` recibe el JSON de «Copiar para eliminar»; por qué hace falta está en
`centro-control.md` («UN BORRADO NO ES UN BORRADO…»). El workflow corre además `sync-enlaces-ml.mjs`, `quitar-amazon.mjs`,
los `sync-guias-*` y los tops: la lista completa y vigente es el propio `publicar-nuevos.yml`.
