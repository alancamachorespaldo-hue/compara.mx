# Fase 2 — Matriz de palabras clave y reposicionamiento · comparalo.mx

Fecha: 2026-12-09. **Solo lectura: no toca el sitio.** Basado en datos reales — Search Console
(90 días, México), GA4 (landings reales, de dónde cae el tráfico hoy) e investigación de SERP/competidores.

## Método y honestidad de datos
- **No hay volúmenes inventados.** No tengo herramienta de volumen (Ahrefs/SEMrush). Uso dos
  proxies de demanda **real**: impresiones observadas en GSC (lo que Google ya enseña) y vistas
  en GA4 (lo que la gente —sobre todo ChatGPT— ya visita). Para las keywords de la visión, la
  intención y competencia vistas en la SERP.
- "Imp." = impresiones GSC 90 días MX · "Pos." = posición media GSC · "s/d" = sin impresiones aún.

## El hallazgo que ordena todo: son DOS motores de demanda distintos

| Motor | Qué lo delata | Qué demanda | Estado |
|---|---|---|---|
| **Google** (GSC, impresiones) | 619 impresiones MX, pos. media ~45-50, **0 clics** (página 4-7) | **Electrodomésticos** (cafeteras arrasa), **bicis de ruta**, **audio** (audífonos/bocinas) | Demanda real, ranking malo → ROI de on-page |
| **ChatGPT/IA** (GA4, vistas) | 93% del tráfico; cae directo a páginas internas, no al home | **/ofertas/** (#1), **guías de celulares por presupuesto**, **suplementos** (proteína/creatina) | Ya convierte → **duplicar lo que funciona** |

**Consecuencia:** la Fase 3 no es una sola lista por prioridad, son dos jugadas en paralelo.
Google premia el on-page de categorías con demanda (Tier 1). ChatGPT/Bing premia contenido
citable y guías por presupuesto (Tier 2 + réplica de guías). IndexNow (ya destrabado el 9-dic)
es el canal que alimenta a Bing, de donde bebe ChatGPT.

---

## Motor A — Google: demanda probada, mal ranking (Tier 1, on-page, Fase 3.1)
Páginas que ya existen y ya reciben impresiones de Google. Acción: optimizar title/description/
H1-H3, bloque editorial, schema y enlaces internos. **No crear nada nuevo.** URLs verificadas ✓.

| Cluster | Keywords reales (GSC) | Imp. | Pos. | URL destino | Prioridad |
|---|---|---|---|---|---|
| **Cafeteras/espresso** | cafetera espresso (23), expreso, de grano, económica, 2 en 1, americano… (20+ variantes) | **223** (la más alta del sitio) | ~49 | `/electrodomesticos/cafeteras/` ✓ | **MÁXIMA** |
| **Refrigeradores** | refrigeradores, precio, no frost, mediano/grande, comprar | 86+ | ~49 | `/electrodomesticos/refrigeradores/` ✓ | **MÁXIMA** |
| **Audio (audífonos/bocinas)** | audifonos calidad precio, auriculares, bocinas inteligentes, bocinas buen fin | 15+ | ~50 | `/tecnologia/audifonos/` ✓ `/tecnologia/bocinas/` ✓ | Alta (nuevo cluster visible) |
| **Bicis de ruta** | bicicleta de ruta (aluminio, talla 56), bicicleta ruta | 17+ | ~58 | `/bicicletas/bici-ruta/` ✓ | Alta |
| **Celulares** | comparar celulares, gama alta, buena cámara baratos, apple comparar (pos 2) | 58+ | ~28 | `/celulares/` ✓ `/android/` `/iphone/` | Alta |
| **Proteína** | mejores proteínas, proteína precio/barata, vegana | 51+ | ~61 | `/suplementos/proteina/` ✓ | Alta |
| **Freidoras de aire** | precio freidoras de aire, air fryer | 14+ | ~16 | `/electrodomesticos/freidoras/` ✓ | Alta (ya cerca de pág. 1) |
| **Microondas** | microondas modernos / última generación | 9+ | ~48 | `/electrodomesticos/microondas/` ✓ | Media |
| **Laptops/MacBook** | macbook reacondicionado, laptop estudiante/gamer | 23+ | ~21 | `/laptops/` ✓ + guías | Media-alta |
| **Magnesio/Creatina** | creatina monohidratada, dónde comprar magnesio | 5+ | ~45-88 | `/suplementos/creatina/` ✓ `/magnesio/` ✓ | Media |

Marcas reales para ampliar fichas/filtros (de `merged-admin.json`): cafeteras → Hamilton Beach,
Oster, Nespresso, Krups; refris → Whirlpool, Midea, Mabe, Hisense, Samsung; proteína → Birdman,
BHP, Evolution; laptops → HP, Lenovo, Apple, Dell, Asus; creatina → Birdman, Hero Sport.

---

## Motor B — ChatGPT/IA: lo que YA funciona, para replicar (Fase 3, GEO)
GA4, vistas reales. Esto no es una apuesta: es lo que el 93% del tráfico ya visita. La lección es
clara — **las guías por presupuesto ("mejores X menos de $Y") y /ofertas/ son el formato ganador.**

| Página (landing real) | Vistas | Usuarios | Lección |
|---|---|---|---|
| `/ofertas/` | **164** | 119 | La vista #1 del sitio. Exponer histórico/bajadas/mínimos AQUÍ es lo de mayor retorno. |
| `/guias/celulares/mejores-celulares-menos-5000/` | 92 | 68 | El formato "menos de $X" es el imán de ChatGPT. |
| `/guias/celulares/celulares-menos-3000-mexico/` | 88 | 75 | idem |
| `/suplementos/creatina/` + guía "cuál comprar" | 83+35 | 60+28 | Suplementos con guía de decisión funcionan en par. |
| `/suplementos/proteina/` + guías | 110+29 | 82+26 | idem |
| `/guias/celulares/{calidad-precio, 5000-10000}` | 39+38 | — | Toda la familia de guías por presupuesto rinde. |
| `/guias/{televisiones, cafeteras, tecnologia, suplementos}/…` | 22-28 c/u | — | El formato ya se replicó a otras categorías y jala. |

**Acción de la Fase 3 (no inventar, replicar):** extender el patrón "mejores X menos de $Y" a los
clusters del Motor A que aún no lo tienen (cafeteras por presupuesto, refris, audio, bicis de
ruta) — ya existe la skill `comparalo-crear-guia` y precios reales en la base.

---

## Tier 2 — La visión, VALIDADA por el Motor B (Fase 3.2 y 3.3)
Antes se veía como apuesta a futuro. Ya no: `/ofertas/` es la landing #1. Exponer los datos propios
(histórico de 400 días, bajadas verificadas, alertas) no es esperanza, es duplicar lo que convierte.

| Keyword objetivo | Intención | Competencia SERP (MX) | URL destino | Ventaja única |
|---|---|---|---|---|
| productos que bajaron de precio hoy | Comercial | **Nula en MX** (solo AR: mejorescompras.com.ar) | `/ofertas/` ✓ | Bajadas verificadas contra histórico |
| ofertas reales / ¿cómo saber si una oferta es real? | Info→comercial | Baja (blogs genéricos) | `/ofertas/` + guía "detectar ofertas reales" | El histórico prueba si el descuento es real |
| mínimo histórico / precio más bajo registrado | Info→comercial | Baja | Nueva sección "mínimos históricos" + histórico por producto | 400 días versionados |
| historial de precios mercado libre | Informacional | Media (extensiones + blogs) | Página explicativa + histórico por producto | Único como **sitio** con datos propios, no extensión |
| rastreador / seguimiento de precios ML | Comercial | Media (apps: Melibel, MeliTrack, Lupa Precios, RadarLibre) | Página de alertas + histórico | Alertas por correo ya construidas |
| alertas de precios mercado libre | Comercial | Media | **Nueva `/alertas/` indexable** (hoy solo existen las funcionales noindex) | Servicio real de correo, ya en producción |
| cuándo conviene comprar / cuándo bajan de precio | Informacional | Baja | `/cuando-comprar-amazon-mercado-libre/` ✓ + texto de histórico por categoría | Estacionalidad con datos propios |
| mayores descuentos de la semana/mes | Comercial | Baja | Nueva vista en `/ofertas/` | Ranking por % real |

---

## Tier 3 — Términos cabeza (largo plazo, marca + autoridad)
| Keyword | Imp./Pos. | Competencia | Nota |
|---|---|---|---|
| comparador de precios méxico | 2 imp, pos 70 | Alta (**Lowpi**, Google Shopping, PROFECO) | Juego largo: ganar categorías primero y enlazar al home |
| comparar celulares / comparador de celulares | 4 imp, pos 83 | Media-alta | `/celulares/` + herramienta de comparación |

**Marca:** comparalo / comparlo / comparlos (errores de tecleo, pos 4-10): el home ya rankea;
vigilar. Gente buscando competidores: "lowpi", "cruzalo opiniones", "spot2.mx". **Competidor a
vigilar: Lowpi** (electrónica, 32+ tiendas, fichas `/precio/<producto>` indexables — el modelo de
"fichas individuales" que la Fase 3.4 evalúa con cuidado de no crear páginas finas).

## GEO — por qué el 93% es ChatGPT y cómo se gana
ChatGPT bebe del índice de Bing (por eso IndexNow importa). Una página se vuelve "citable" por una
IA cuando responde la pregunta en TEXTO plano, con tablas, metodología, fecha de actualización y
divulgación de afiliados visibles. El sitio ya tiene la maquinaria (`sync-respuestas.mjs`,
`sync-historico-texto.mjs`, `_faq-ld.js`): la Fase 3 es asegurar que cada página Tier 1 y Tier 2 la
use. No hace falta nada nuevo, hace falta encenderlo donde falte.

## Orden recomendado para la Fase 3
1. **Motor A, Tier 1** (cafeteras → refrigeradores → audio → bicis de ruta → celulares → proteína):
   on-page sobre páginas que ya reciben impresiones de Google. ROI más rápido y medible en GSC.
2. **Motor B** (replicar guías "menos de $X" a los clusters de Tier 1) + **Tier 2** (exponer
   histórico/bajadas/mínimos en `/ofertas/` y la `/alertas/` indexable). Es lo que nadie más tiene
   en MX y lo que ChatGPT ya premia.
3. **Tier 3 y fichas individuales**: evaluar contra Lowpi, con cuidado de páginas finas (decisión
   de Alan).

Regla transversal (de la Fase 3): una página por vez, validar en localhost:8765 y en GSC antes de
la siguiente. Conservar URLs, históricos, enlaces de afiliado y GA4.
