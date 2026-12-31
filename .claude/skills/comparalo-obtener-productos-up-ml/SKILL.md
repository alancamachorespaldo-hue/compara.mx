---
name: comparalo-obtener-productos-up-ml
description: Busca en Mercado Libre productos SIN ficha de catálogo (publicaciones /up/MLMU…) de la categoría que diga Alan, los filtra por ventas, stock, calificación y reputación del vendedor, le entrega el total y las direcciones en bloques de 30 para generar los enlaces de afiliado y, cuando los devuelve, los comprueba, saca sus características y los publica con precio diario. Úsala cuando Alan diga "/comparalo-obtener-productos-up-ml <categoría>", "saca productos UP de X", "productos fuera del catálogo de X", "más productos independientes de X" o cuando pegue los meli.la de un bloque que salió de aquí.
---

# Productos UP de Mercado Libre

Sirve para cualquier categoría de `scripts/categorias.js`. Si Alan no dijo cuál, pregúntasela.
Responde siempre en español. Las reglas de git del `CLAUDE.md` son obligatorias. Antes de publicar, lee `.claude/docs/bandeja-altas.md`.

## Reglas acordadas con Alan (31-dic-2026)

- Entran: **nuevos**, con **50 ventas o más**, **más de 5 piezas** y calificación de **4 o más** (si no
  tiene calificación, entra). Si salen muy pocos, baja a `--ventas=25` y díselo.
- El stock se mira **solo al entrar**. Que después queden 3 piezas no importa: mientras se venda, se queda.
- **Los repetidos entran.** El mismo modelo con dos vendedores son dos tarjetas, para que la gente
  compare; el nombre lleva «· vendedor». Lo único que no se repite es la misma publicación.
- Se descartan vendedores con reputación roja o naranja: el generador de afiliados los rechaza.
- Un dato que la publicación no dice, o que se contradice, queda vacío. Nunca se deduce del título:
  un «12gb (4+8 boost)» son 4 GB de RAM.
- Reacondicionados no, salvo que Alan los pida.

## A. Buscar y entregar los bloques

1. `git status` y `git pull --rebase`. Luego
   `node scripts/productos-up.mjs preparar --categoria=<clave> --paginas=3`: da las direcciones de
   búsqueda y la línea `upResumen(ids, […])`. Las publicaciones UP abundan más de la página 2 en adelante.

2. **Listados**, en el Chrome de Alan (`mcp__claude-in-chrome__*`; el navegador de la app da 403), en una
   pestaña nueva. Abre cada dirección y pega el bloque **LISTADO** de `scripts/up/navegador.js`. Usa
   `browser_batch` (navegar + pegar) con 4 o 5 páginas por llamada.
   · Mira `ruta` en la primera: si no es la categoría, abre la búsqueda sin ruta, entra a la categoría
     en el filtro de la izquierda y usa esa ruta en las demás.
   · Para cuando dos búsquedas seguidas ya no agreguen `nuevos`.
   · Al final, recoge los ids con la línea que está al pie del bloque.

3. **Fichas**, en la misma pestaña: abre `https://www.mercadolibre.com.mx/producto/up/<un id>`, pega el
   bloque **FICHAS** y lanza `upLeer([ids])` (5 s entre cada una; no lo bajes). Consulta `upEstado` de vez
   en cuando con llamadas cortas: una llamada de más de 45 s se corta, aunque la lectura sigue.
   · **Tandas de 60 como máximo**, con unos minutos entre una y otra: tras unas 110 seguidas Mercado
     Libre pide verificación. Si `alto` dice algo, para. La verificación la resuelve Alan, nunca tú.
   · Lo leído queda guardado en esa pestaña: repetir `upLeer` sigue donde se quedó.

4. `upResumen(ids, […])` de 25 en 25. Copia sus `lineas` tal cual a un archivo del scratchpad y corre
   `node scripts/productos-up.mjs filtrar --categoria=<clave> <archivo> --suma=<suma>`. Si la suma no
   coincide, copiaste mal una línea: corrígela, no la saltes.

5. `node scripts/productos-up.mjs bloques --categoria=<clave>` y respóndele a Alan: el **total de
   enlaces**, cuántos se descartaron y por qué en una línea, y **cada bloque de 30 en su propio recuadro
   de código**. Ahí termina el turno. No cierres la pestaña: guarda las características. Si se
   pierde, se vuelven a leer solo las que tengan enlace.

## B. Cuando devuelve los enlaces

1. Guarda lo pegado en un archivo y corre
   `node scripts/productos-up.mjs enlaces --categoria=<clave> <archivo>`. Abre cada `meli.la` y lo asigna
   por el producto que **abre**, así que el orden da igual. Con `--cerrar` cuando ya devolvió todos los
   bloques: lo que quedó sin enlace no se le vuelve a ofrecer.
   · Si algún enlace abre otra cosa, pásale esas direcciones en bloque para que saque el correcto.
2. Pega en Chrome la línea `upEspecs(…)` que imprime (de 20 en 20 ids), copia las líneas a un archivo y
   corre `… especs --categoria=<clave> <archivo> --suma=<suma>`. **Lee la lista**: revisa que las
   características tengan sentido con el nombre y corrige en `scripts/productos-up.json` lo que no.
   Lo que diga «⚠ falta» se busca en la descripción del anuncio; si no está, se queda fuera o entra con
   `forzar:true` y el dato vacío, si Alan está de acuerdo.
3. `… publicar --categoria=<clave>` y el ensayo que imprime. Dile a Alan cuántos entran y, si algo
   quedó fuera, por qué. Que haya devuelto los enlaces es su visto bueno para publicarlos.
4. Con `--aplicar`, y después, en este orden: `sync-especs.mjs --categoria=<clave> --aplicar`,
   `sync-especs-plana.mjs --categoria=<clave> --aplicar`, `sync-enlaces-ml.mjs --aplicar`,
   `quitar-amazon.mjs --aplicar`, `sync-pausas.js`, `sync-hub-counts.js`, `generar-avisos-catalogo.js`,
   `generar-buscador.js`, `generar-miniaturas.mjs --categoria=<clave>`, `generar-centro.js`,
   `check-site.js` y `validar-datos.js`.
5. Mira la página en local (`localhost:8765`) en computadora y en celular: foto, precio, botón y nombre.
   Commit con los archivos por nombre (incluido `scripts/productos-up.json`) y push.
6. Cuéntale: cuántos se publicaron, cuántos no dieron enlace y cuántos son del mismo modelo que otro.
   La **corrida de precios los incluye sola**: los reconoce por `itemId`/`upId`, como a las motos.

## Casos especiales

- **Celulares**: si el modelo no tiene esa capacidad, entra en la tarjeta del modelo; si ya la tiene, en una
  tarjeta aparte con el nombre del vendedor. En iPhone, un modelo sin ficha escrita no se publica.
- **Motos y lentes de sol** no tienen mapa de características: se escriben a mano en `especs`, leyendo
  la descripción. `preparar` lo avisa.
- **Suplementos**: «unidades por envase» no son «porciones». No las copies.
- `scripts/productos-up.json` es el registro de todo lo que ya se ofreció: no lo borres.
