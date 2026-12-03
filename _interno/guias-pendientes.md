# Guías por hacer — lista de trabajo

Medido el 2-dic-2026 sobre `merged-admin.json` (solo productos vendibles: activos, no
eliminados, sin pausa, con enlace de ML y con precio) y sobre `scripts/analitica.json`
(usuarios de los últimos 28 días, solo México).

**Dos reglas que salieron de hacer la de laptops:**

1. **Mirar el catálogo antes de escribir el título.** La guía de laptops ≤$10,000 iba a ser
   una lista de 20 modelos; al revisarlos, 5 eran tablets Android vendidas como «Laptop 2 en
   1» y 7 eran equipos de 4 GB. Recomendables había tres, y eso cambió la guía entera. La
   columna «productos» de abajo dice cuántos hay, no cuántos valen la pena.
2. **Un tramo necesita ~15 productos para sostener una guía.** Por debajo de eso la
   comparativa queda coja y conviene una guía de «cómo elegir» en vez de una por precio.

---

## Por qué guías por tramo de precio

Las cinco páginas con más usuarios del sitio (28 días, todo tráfico de IA):

| Página | Usuarios |
|---|---|
| `/ofertas/` | 86 |
| `/guias/celulares/celulares-menos-3000-mexico/` | 95 |
| `/suplementos/proteina/` | 84 |
| `/guias/celulares/mejores-celulares-menos-5000/` | 62 |
| `/suplementos/creatina/` | 57 |

Dos de las cinco son guías por tramo de precio, y las dos son de celulares. Es la pregunta
que la gente le hace a ChatGPT: «¿qué me llevo con este dinero?». El resto de categorías no
tiene ninguna.

---

## Tanda 1 — categorías con tráfico probado y sin guía de precio

Son las que ya reciben visitas de IA en su página de categoría, así que la guía entra con
demanda demostrada.

| # | Guía | Ruta | Productos en el tramo | Por qué |
|---|---|---|---|---|
| 1 | Mejor proteína por menos de $700 | `/guias/suplementos/proteina-menos-700/` | 43 | `/suplementos/proteina/` es la 3ª página del sitio (84 usuarios) y no tiene guía por precio. El ángulo propio: **costo por porción**, que ya calculamos y nadie más publica |
| 2 | Mejores cafeteras por menos de $1,500 | `/guias/cafeteras/cafeteras-menos-1500/` | 40 | 34 usuarios en la categoría. Ya existe la de espresso ≤$2,000, que va bien (22 usuarios): esta cubre el tramo de abajo, que es donde está la mitad del catálogo |
| 3 | Mejores bicis de montaña por menos de $6,000 | `/guias/bicis/montana-menos-6000/` | 22 | 29 usuarios en `/bicicletas/bici-montana/` y **cero guías de bicis en todo el sitio**. Es el hueco más grande entre tráfico y contenido |
| 4 | Mejor creatina por menos de $400 | `/guias/suplementos/creatina-menos-400/` | 16 | 57 usuarios en la categoría. Ángulo: **precio por gramo de creatina**, no por bote |

## Tanda 2 — catálogo grande, cero o casi cero guías

Aquí no hay tráfico que lo demuestre todavía, pero hay con qué llenar una comparativa seria.

| # | Guía | Ruta | Productos | Por qué |
|---|---|---|---|---|
| 5 | Mejores smartwatches por menos de $1,000 | `/guias/tecnologia/smartwatches-menos-1000/` | 87 | 124 productos en catálogo, el 2º más grande, y solo existe «cómo elegir» (10 usuarios). El tramo de $1,000 se lleva el 70% |
| 6 | Mejores lavadoras por menos de $10,000 | `/guias/electrodomesticos/lavadoras-menos-10000/` | 49 | 82 productos, **ninguna guía**. Compra de decisión lenta y muy buscada |
| 7 | Mejores refrigeradores por menos de $10,000 | `/guias/electrodomesticos/refrigeradores-menos-10000/` | 40 | 81 productos, **ninguna guía** |
| 8 | Mejores audífonos por menos de $500 | `/guias/tecnologia/audifonos-menos-500/` | 43 | 65 productos y dos tercios caben en el tramo. Solo hay «cómo elegir» |
| 9 | Mejores televisiones por menos de $6,000 | `/guias/televisiones/tv-menos-6000/` | 56 | 136 productos, el catálogo más grande. Ya hay guías de ≤$3,000 y ≤$5,000: este es el escalón siguiente |
| 10 | Mejores ollas por menos de $1,500 | `/guias/electrodomesticos/ollas-menos-1500/` | 32 | 63 productos, **ninguna guía** |
| 11 | Mejores salas y sofás por menos de $8,000 | `/guias/hogar/salas-menos-8000/` | 30 | 64 productos, **ninguna guía**, categoría nueva |
| 12 | Mejores laptops por menos de $15,000 | `/guias/laptops/mejores-laptops-menos-15000/` | 29 | El escalón natural tras la de $10,000, y aquí el catálogo ya es sano: sin tablets disfrazadas |

## Tanda 3 — tramos más chicos o ángulo distinto al precio

| # | Guía | Ruta | Productos | Nota |
|---|---|---|---|---|
| 13 | Mejores microondas por menos de $2,500 | `/guias/electrodomesticos/microondas-menos-2500/` | 21 | 41 productos; el tramo se lleva la mitad |
| 14 | Mejores controles por menos de $800 | `/guias/videojuegos/controles-menos-800/` | 26 | Ya hay «cómo elegir controles y videojuegos» |
| 15 | Juegos por menos de $500 | `/guias/videojuegos/juegos-menos-500/` | 20 | 109 productos pero muy repartidos; funciona mejor como «los más baratos del mes» |
| 16 | Mejores bicis eléctricas por menos de $9,000 | `/guias/bicis/electricas-menos-9000/` | 18 | 31 productos en total: el tramo deja fuera poco |

## No hacer por ahora

- **Omega 3 (15 en el tramo), magnesio (15), complejo B (14):** el catálogo aguanta, pero la
  API no da los datos por porción (EPA/DHA, mg) y hay que capturarlos a mano. Sin ese dato la
  guía no puede decir nada que la página de categoría no diga ya.
- **Bicis gravel y ruta (12 bajo $15,000), estufas (14 bajo $5,000), bocinas (15 bajo
  $1,000):** quedan justo en el límite. Si el catálogo crece, suben a la tanda 2.
- **Consolas:** ya existe «mejores consolas 2026» y el catálogo son 46 productos muy
  concentrados; una guía por precio diría casi lo mismo.
- **iPhone:** ya hay dos guías (`precios-iphone-mexico`, `iphone-menos-20000-mexico`).

---

## Lo que hay que hacer en cada una (receta de la de laptops)

1. Contar el catálogo del tramo y **leer los 20 primeros productos** antes de escribir nada.
   Si la mitad son basura, ese es el tema de la guía.
2. Bloque de **respuesta rápida** arriba: un párrafo autosuficiente, con la cifra y el mes
   dentro, que se entienda fuera de la página. Es lo que ChatGPT extrae.
3. Declarar `catalogMini` en `scripts/categorias.js` si la categoría no lo tiene, para que la
   guía enseñe el precio de hoy (laptops no lo tenía; le faltaba a todas sus guías).
4. Registrarla en `GUIAS_V2` de `sync-site.js` (encabezado nuevo) y en `GUIAS` de
   `sync-guias-precios.js` (precio estático al día).
5. Revisar que la columna de ofertas no anuncie justo lo que la guía desaconseja: para eso
   está `ofertaOk` en `window.CMX_GUIA`.
6. Enlazarla desde el hub `/guias/`, que se mantiene a mano, y agregarla a `sitemap.xml`.
7. `node scripts/check-site.js` y `node scripts/validar-datos.js` antes del push.

`check-site.js` **no** comprueba que los enlaces internos existan: en la de laptops tres
apuntaban a `/guias/laptops/…` cuando esas guías viven en `/laptops/…`. Revisarlos a mano.
