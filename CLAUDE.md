# comparalo.mx

Sitio estático de afiliados que compara el mismo producto en Amazon MX y Mercado Libre.
HTML/CSS/JS puro publicado con **GitHub Pages** desde `alancamachorespaldo-hue/compara.mx`, rama `main`
(el deploy es automático 1-2 min después del push; no hay ningún otro servicio de hosting
conectado al repositorio). Alan no programa: explícale en español sencillo.

**El detalle de cada tema está en `.claude/docs/`. Antes de tocar algo, busca su archivo en el índice de abajo.**

## Reglas que nunca se rompen

- **Tag de afiliado Amazon: `tag=guiasdecomp01-20`, en todo el sitio y sin excepciones.**
  Es el StoreID de la cuenta vigente (nov-2026). Las cuentas viejas `comparalo20-20` y
  `comparabici-20` ya no existen: un enlace con esos tags no paga comisión, así que
  `check-site.js` los marca como error. El 20-nov-2026 se migraron de golpe las 1,043
  apariciones de `comparalo20-20` que quedaban. Si aparece una nueva, viene de una página
  vieja sin confirmar o de un script que la genera: corrígela, no agregues el tag a la lista.
- **Enlaces de Amazon SOLO en sus guías (27-dic-2026, decisión de Alan).** La lista única es
  `scripts/_amazon-permitido.js`: `/guias-compra/` y tres guías de `/guias/`. Amazon ya cerró dos cuentas y su
  política prohíbe el seguimiento y las alertas de precio sin permiso por escrito, que es lo que hacen los
  listados, `/precios/` y los 50 mejores celulares. `quitar-amazon.mjs --aplicar` apaga `linkAmz` en lo público
  (la base lo conserva) y corre en los workflows de datos; `check-site.js` falla si uno aparece fuera. Una guía
  nueva se registra en la cuenta de afiliado Y tiene que estar en esa lista (`/guias-compra/` ya entra completa). Un enlace interno hacia una guía de
  Amazon sí puede ir en cualquier página. `sync-links-amazon.mjs` quedó apagado (solo sirve con `--quitar`).
- **Nada de enlaces de afiliado en correos ni notificaciones.** Amazon lo prohíbe y Mercado Libre lo restringe:
  un `meli.la` en un correo se juega la cuenta. Se enlaza a comparalo.mx y de ahí la persona sale con nuestro enlace.
- **En redes el enlace va a comparalo.mx con UTM, nunca a la tienda.** Pegarle parámetros a un `meli.la` lo
  rompe y el clic no paga.
- **`#Publicidad` es obligatoria en el texto de cada red**, porque es publicidad de afiliado y Amazon lo exige.
  `publicar-redes.mjs` rechaza la publicación si falta.
- **Nunca abrir por programa un `temu.to`, una ficha de Temu ni un enlace de Awin de LentesWorld**: cada apertura
  es un clic falso y pone en riesgo la cuenta de afiliado. Temu se lee en su panel, con la skill
  `comparalo-precios-temu`.
- **GA4 `G-9TKZ4ER13X`** debe estar en todas las páginas HTML. No quitarlo, reemplazarlo ni reimplementarlo.
- No modificar `/assets/js/analytics.js`.
- **Al revisar el sitio en vivo, abrir primero `https://comparalo.mx/?bot=claude`.** Las páginas llevan el GA4 de
  producción: una revisión mandó 434 clics falsos en un día y GA4 no deja borrarlos (detalle en `analitica.md`).
- No cambiar precios, especificaciones, ratings, número de reseñas, imágenes, links ni IDs de productos
  salvo que el usuario lo pida explícitamente para ese producto.
- **No inventar datos.** Lo que la fuente no dice queda vacío o «Sin dato»; nunca «No» ni un valor deducido del
  nombre comercial, porque el visitante compra con eso.
- **Publicar en redes, mandar correos y borrar productos no se deshace.** Primero en seco, sin `--aplicar`.
- **El repositorio es el sitio y es público**: lo que se sube queda descargable. Nada de correos, credenciales,
  recorridos de visitantes ni exportaciones completas (ver `.gitignore`).
- No introducir React, Next.js, Astro, Vue ni ningún framework o build step.
- Todas las páginas cargan `<script src="/js/onboarding.js" defer></script>` antes de `</body>`.

## Git: cómo trabajar sin pisar trabajo previo

En oct-2026 un `git stash pop` aplicó un stash olvidado del 16-sep y sobrescribió 13 páginas públicas
con versiones de 3 semanas atrás (commit `40259fe`, revertido en `4aec04d`). Para que no se repita:

0. **Una sola sesión de Claude a la vez en esta carpeta.** Dos sesiones en el mismo directorio se pisan
   (una hace stash o commit de lo que la otra está editando). Para trabajo en paralelo, usar un worktree
   aparte por sesión.
1. **Al iniciar cada sesión: `git status` y luego `git pull --rebase`.** Si `git status` muestra cambios
   que esta sesión no hizo, son de otra sesión o del usuario: no tocarlos, no descartarlos, preguntar.
   Los workflows de GitHub Actions hacen commits (precios, syncs), así que el remoto casi siempre va adelante.
2. **No usar `git stash`** (bloqueado en `.claude/settings.json`). Si hay cambios sin commit que estorban,
   hacer commit o preguntar. Tampoco en los workflows ni con `--autostash`: el 16-nov-2026 publicó la base con
   1,065 bloques de conflicto.
3. **Agregar archivos por nombre**, nunca `git add -A` ni `git add .` (también bloqueados).
4. **Antes de cada commit revisar `git status` y `git diff --stat`.** Si aparecen páginas públicas que
   no se tocaron a propósito, detenerse y averiguar por qué.
5. Un commit = un tema. Un cambio del admin no debe incluir páginas públicas.
6. Antes de hacer push: `node scripts/check-site.js` (lo mismo corre en CI en cada push).

## Estructura de URLs

URLs limpias con slash final; **no se enlaza a archivos `.html`** (excepto `aviso-afiliados.html`,
`privacidad.html`, `terminos.html`). Los `.html` en la raíz son redirecciones de URLs viejas: no editarlos
como páginas ni enlazarlos.

| Sección | Ruta | Array JS de productos |
|---|---|---|
| Inicio | `/index.html` | — (hero con carrusel "Cómo usar", sección "Nuestro método" y leads) |
| Laptops | `/laptops/` | `productos` |
| Bicis (hub) | `/bicis/` | `ELECTRICAS`, `MONTANA`, `GRAVELRUTA` — es un HUB: su listado no se ve, pero estos tres arrays son la entrada **principal** de la categoría (de aquí salen el buscador y los contadores) |
| Bicis eléctricas | `/bicicletas/bici-electricas/` | `ELECTRICAS` (espejo) |
| Bicis de montaña | `/bicicletas/bici-montana/` | `MONTANA` (espejo) |
| Bicis gravel y ruta | `/bicicletas/bici-ruta/` | `RUTA` (espejo) — **es la que enlaza el hub**; estuvo sin registrar hasta el 23-dic-2026 |
| Bicis gravel | `/bicicletas/bici-gravel/` | — redirige a `/bicicletas/bici-ruta/` desde el 24-dic-2026. Ese día la portada `/bicis/` perdió su comparador antiguo: conserva los tres arrays (datos), pero ya no pinta productos |
| Electrodomésticos | `/electrodomesticos/` | — (portada) |
| Freidoras | `/electrodomesticos/freidoras/` | `productos` |
| Microondas | `/electrodomesticos/microondas/` | `micros` |
| Suplementos | `/suplementos/` | `productos` (hub de categorías) |
| Proteína / Omega 3 / Magnesio / Creatina | `/suplementos/<sub>/` | `productos` |
| Complejo B | `/suplementos/complejo-b/` | `PRODUCTOS` |
| Vitamina D | `/suplementos/vitamina-d/` | `PRODUCTOS` |
| Motos | `/motos/` | `productos` (sin ficha de catálogo: ver `listados-y-tarjetas.md`) |
| Lentes de sol | `/lentes-de-sol/` | `productos` (alta con `alta-lentesworld.mjs`) |
| Sillas (todas menos comedor) | `/hogar/sillas/` | `productos` (clave `hogar_sillas`, con ficha de catálogo; las de comedor van aparte) |
| Comedores (mesa con sillas) | `/hogar/comedores/` | `productos` (clave `hogar_comedores`, con ficha de catálogo; aún sin `descubrir`) |
| LEGO | `/lego/` | `productos` (con ficha de catálogo; aún sin bloque `descubrir`) |
| Cámaras de seguridad | `/tecnologia/camaras-de-seguridad/` | `productos` (clave `tecnologia_camaras`, con ficha de catálogo) |
| Celulares | `/celulares/`, `/celulares/iphone/`, `/celulares/android/` | — |
| Ofertas (todas las categorías) | `/ofertas/` | — (la arma `generar-ofertas.js`) |

Hay más (salas, Pokémon, mascotas, tecnología…): la lista completa, con su página y su array, es
`scripts/categorias.js`.

`/celulares/alta-gama/` y `/celulares/smartphones/` redirigen a `/celulares/android/` a propósito.
Errores de URL ya vistos: `/celularesalta-gama`, `/electrodomesticosfreidoras` (falta la barra).

## Lo mínimo sobre los datos

- `scripts/merged-admin.json` es la **fuente de verdad** de los productos, pero el precio y el botón que ve el
  visitante salen del **array JS de su página**. Un cambio va en los dos sitios: usar los scripts, no editar uno a mano.
- **Los precios no salen de la API de Mercado Libre** (cerrada con 403 desde el 23-nov-2026): `precios-por-link.mjs`
  los lee abriendo cada enlace de afiliado, que Alan pega a mano. Corre a las **7:00, 13:00 y 20:00 CDMX**: lo
  lanza una tarea de Windows (`precios-a-su-hora.mjs`), no un cron de GitHub, que llega horas tarde.
- **Si un enlace muere**, el producto se conserva y se retira el enlace; si el producto ya no existe, se borra de la
  base **y** de la página, con copia en `scripts/papelera-productos.json`. Lo decide la corrida, no se hace a mano.
  Antes de pedirle a Alan un enlace nuevo, correr `revivir-enlaces.mjs`: muchos vuelven solos.
- Una pausa puesta a mano no la levanta ningún script.
- **Una categoría se registra una sola vez, en `scripts/categorias.js`**, y después se corre `sync-pausas.js`; si no,
  pausar un producto no lo quita de su página.
- **Todo cambio de precio o de enlace llega también a las guías** (regla de Alan): `sync-guias-retirados.js`,
  `sync-guias-precios.js` y `sync-guias-enlaces.mjs`.
- **El único panel es el Centro de Control** (https://claude.ai/artifact/ECZ49Kif8wHJMpZa878g41). El gestor está
  retirado: nunca mandar a Alan ahí. El Centro refleja el repo solo cuando se republica.
- Lo que va entre marcadores (encabezado, pie, accesos, tiendas, respuestas), los tops, `/esim/` y las páginas de
  `/precios/` lo escribe un script: se cambia el script, no la página, porque la siguiente corrida lo pisa.

## Índice: si vas a tocar X, lee antes Y

Los archivos están en `.claude/docs/`. Ahí están los candados y los errores que ya costaron datos publicados.

| Si vas a… | Lee antes |
|---|---|
| Actualizar precios; un precio no se escribió por el salto; un enlace murió; un producto está pausado o abre otro | `precios-y-enlaces.md` |
| Corregir, rescatar o pegarle enlace a un producto ya publicado («Editado aquí» del Centro); le pegaste enlace y no se ve | `editar-productos.md` |
| Dar de alta, publicar o eliminar productos nuevos (bandeja); características que faltan, como `porciones` | `bandeja-altas.md` |
| Buscar productos nuevos en Mercado Libre o declarar una categoría en el descubrimiento | `descubrir-catalogo.md` |
| Productos de Mercado Libre sin catálogo (`/up/MLMU…`) | skill `comparalo-obtener-productos-up-ml` |
| Alta o fusión de iPhone, Android o tablets | `familias-celulares.md` |
| HONOR, Xiaomi o LentesWorld, sus altas y sus precios diarios; qué tienda manda en la tarjeta | `tiendas-honor-xiaomi-lentes.md` |
| Temu | skill `comparalo-precios-temu` |
| Crear una categoría | skill `comparalo-crear-apartado` y `paginas-y-datos.md` |
| Base, arrays, pausas, encabezado, pie, accesos a ofertas o a guías de Amazon, `/tiendas/` | `paginas-y-datos.md` |
| Tarjeta, orden, variantes o fotos de un listado; Motos | `listados-y-tarjetas.md` |
| Histórico, `/precios/`, `/ofertas/`, descuentos y bajadas | `historico-y-ofertas.md` |
| Crear o tocar una guía de Mercado Libre, sus precios o su botón «Comparar» | `guias.md` y skill `comparalo-guia-ml-noviembre-2026` |
| Crear una guía de Amazon | `guias.md` («Guías de Amazon») y skill `comparalo-crear-guia-amazon` (`comparalo-crear-guia-ofertas` si Alan la trae redactada) |
| Los 50 mejores celulares, las 30 laptops, los smartwatches | `tops-con-nota.md` |
| Títulos, descripciones, respuestas automáticas, datos estructurados | `seo-y-textos.md` |
| Republicar o cambiar el Centro de Control | `centro-control.md` |
| Publicar en Facebook o Instagram, la cola, imágenes, Meta | `redes.md` (videos: skill `comparalo-crear-video`) |
| Avisos de precio por correo o al celular, `/avisos/` | `alertas-y-avisos.md` |
| GA4, eventos, KPIs, metas, visitantes; revisar el sitio en vivo | `analitica.md` |
| Lanzar, crear o arreglar un workflow de GitHub Actions | `workflows.md` |
| Buscador del sitio y `/buscar/` | `buscador.md` |
| App instalable, manifest, `/sw.js` | `app-instalable.md` |
| `/esim/` | `esim.md` y `scripts/README-esim.md` |

## Validación

`node scripts/check-site.js` revisa en todas las páginas: GA4 presente, onboarding presente, tag de
afiliado correcto, sin links a `.html` de categorías, sin URLs sin barra tipo `/celularesalta-gama`,
y que los scripts inline y el JSON-LD no tengan errores de sintaxis. Además revisa el registro de
categorías: que toda categoría de `merged-admin.json` esté en `scripts/categorias.js`, que su página
exista con el array declarado y que tenga el bloque `/*PAUSAS*/` (si no, pausar un producto en el
Centro no lo quitaría del sitio). En toda página indexable exige un `<title>` de 70 caracteres como máximo y una
`meta description` de 25 a 160 (los límites que Bing marca como error). Si falla, no hacer push.

`node scripts/validar-datos.js` revisa los JSON de datos (la base, los reportes, el histórico,
`descuentos.json`, `catalog-mini.json`, la papelera): que no tengan marcas de conflicto de git, que se puedan
leer y que `merged-admin.json` no se haya quedado vacío. Corre en cada push y antes de cada commit
de los workflows. Es la red que faltaba el 16-nov-2026, cuando `git add` + `git commit` publicaron
la base con marcas de conflicto sin que nada fallara.

## Diseño

Plantilla de referencia: `/electrodomesticos/freidoras/`. Colores `--ac:#006847`, `--ml:#f0c000`,
`--amz:#f90`. Fuente **Asap** (Google Fonts, 24-dic-2026: Satoshi se veía hecha con IA); solo el logotipo y las
tarjetas de redes siguen con Satoshi. Antes de dar por terminado un cambio visual, probarlo en el
navegador (`.claude/launch.json` levanta el sitio en http://localhost:8765).

## Mantenimiento de este archivo

Se carga en todas las sesiones, así que cada línea cuesta siempre. **Lo nuevo va al archivo de su tema en
`.claude/docs/`; aquí, máximo una línea**, y solo si hace falta en cualquier sesión o protege dinero, cuentas o
datos. Cada regla lleva su porqué en una frase. Si un hecho cambia, se corrige donde está escrito, sin agregar otro
párrafo que lo contradiga. Un tema nuevo necesita su archivo y su fila en el índice. Sin importaciones con arroba:
cargarían todo otra vez. Meta: menos de 30,000 caracteres.
