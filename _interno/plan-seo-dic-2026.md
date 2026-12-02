# Plan SEO comparalo.mx — diciembre 2026

Escrito el 2-dic-2026 con los datos reales de `scripts/analitica.json`
(GA4 y Search Console, filtrados a México) y una auditoría del repo.

---

## 1. El diagnóstico, en cuatro cifras

Últimos 28 días (5-nov → 2-dic-2026):

| | Sesiones | Clics a tienda |
|---|---|---|
| **ChatGPT** | **851** | **155** |
| Directo | 76 | 22 |
| Bing | 18 | 5 |
| Instagram | 9 | 0 |
| **Google** | **1** | 0 |

Search Console, mismo periodo: **259 impresiones, 1 clic, posición media 43**.

Tres conclusiones que cambian el orden de las prioridades:

1. **El sitio ya gana en IA y no lo sabíamos del todo.** 93% del tráfico viene de
   ChatGPT, y convierte: 155 clics a tienda de 851 sesiones = **18%**. No es tráfico
   de robot; un robot no da clic en el botón de Mercado Libre.
2. **Google no es un canal débil: es un canal inexistente.** Posición media 43
   significa página 4-5. No es un problema técnico (los canónicos, el JSON-LD, el
   sitemap y los metadatos están bien); es falta de autoridad de dominio, y las
   páginas de afiliado comparativas son justo la categoría que más castigaron los
   core updates de 2026.
3. **Bing está despertando solo** (18 sesiones, 0 → 18 en dos meses) y es la puerta
   de entrada al índice de ChatGPT. Es el canal con mejor relación esfuerzo/resultado.

Y un cuarto dato que decide la táctica de contenido: **la mitad del tráfico de IA
entra por 5 páginas de 120.**

| Página de entrada | Sesiones 28d |
|---|---|
| `/guias/celulares/celulares-menos-3000-mexico/` | 101 |
| `/suplementos/proteina/` | 93 |
| `/ofertas/` | 91 |
| `/guias/celulares/mejores-celulares-menos-5000/` | 66 |
| `/suplementos/creatina/` | 63 |

El patrón es claro: **guías por tramo de presupuesto** ("menos de $3,000",
"menos de $5,000") y **categorías de suplementos**. Son preguntas de
"¿cuál me conviene con este dinero?", que es exactamente lo que la gente le
pregunta a ChatGPT. Hoy existen guías por tramo de precio para celulares (3),
televisiones (2) y cafeteras (1). Faltan en las otras 26 categorías registradas.

---

## 2. La decisión de fondo

**No repartir el esfuerzo en tres partes iguales.** El orden que recomiendo:

1. **IA (ChatGPT, Perplexity, Gemini) — 60% del esfuerzo.** Es donde ya ganamos.
   Escalar lo que funciona es más barato y más rápido que abrir un canal nuevo.
2. **Bing — 25%.** Barato, responde rápido a sitios nuevos, y su índice alimenta
   a ChatGPT: subir en Bing sube dos veces.
3. **Google — 15%.** Es una apuesta a 6-12 meses que depende de autoridad, no de
   optimización. Trabajarlo, pero sin esperar resultados este trimestre ni medir
   el trabajo por él.

La razón es que los tres canales **no piden cosas distintas**: piden contenido con
datos propios y verificables. La diferencia es cuánto tardan en premiarlo. La IA
premia en días, Bing en semanas, Google en trimestres.

---

## 3. Fase 0 — esta semana (arreglos técnicos, todos automatizables)

### 0.1 IndexNow (el mayor retorno por hora de trabajo)

El sitio actualiza precios **todos los días** a las 6:00 y nadie se lo dice a
nadie. IndexNow es un ping que avisa a Bing (y por tanto al índice que usa
ChatGPT) de qué URLs cambiaron. Somos uno de los pocos sitios con una razón
legítima para pingear a diario: los precios cambian de verdad.

- `scripts/indexnow.mjs` que empuja las URLs cuyo array JS cambió en la corrida.
- Cablearlo al final de `precios-por-link.yml`, después del commit.
- La llave la genera y la hospeda Bing Webmaster Tools.

### 0.2 Activar el informe "AI Performance" de Bing Webmaster Tools

Microsoft lo lanzó en febrero de 2026 (preview pública): dice en qué respuestas de
Copilot y de IA aparece el sitio. Es **la única medición de citas de IA que
podemos tener** — GitHub Pages no nos da logs de servidor, así que no podemos ver
las visitas de `OAI-SearchBot` ni de `PerplexityBot` por nuestra cuenta.

### 0.3 Decir en la página cuándo se verificó el precio

`dateModified` de la mejor guía dice **15-nov** y sus precios se actualizaron
**hoy**. Estamos regalando la única ventaja que tenemos sobre un artículo de
revista: la frescura.

- Línea visible: «Precios verificados el 2 de diciembre de 2026 en Mercado Libre».
- `dateModified` escrito por la corrida de precios, no a mano.
- Es un script nuevo del estilo de `sync-guias-precios.js`, idempotente.

### 0.4 robots.txt: nombrar a los robots de IA uno por uno

Hoy `User-agent: *` los cubre y están entrando, así que no hay nada roto. Pero
nombrar `OAI-SearchBot`, `Bingbot`, `Applebot-Extended`, `meta-externalagent` y
`Amazonbot` deja la decisión escrita, y evita que un cambio futuro de robots.txt
los corte sin darnos cuenta. Cinco minutos de seguro.

### 0.5 Limpieza menor

- `/guias-amazon/*` sigue indexado en Google y devuelve 404. Son 2 impresiones:
  dejar el 404 es correcto, solo conviene saber que no es un error pendiente.
- Los PNG de 1.5-2 MB de la raíz (`fotosmartphone.png`, `fotos/imgbicicletas.png`…)
  **no los referencia ninguna página**: son peso muerto del repo, no un problema
  de velocidad. Se pueden borrar sin tocar nada visible.

---

## 4. Fase 1 — diciembre y enero: escalar lo que ya funciona (IA)

### 4.1 Una guía por tramo de presupuesto en cada categoría

Es replicar, categoría por categoría, el molde de las dos páginas que más tráfico
traen. Orden propuesto por volumen de catálogo y por lo que ya pide la gente:

1. Laptops: «menos de $10,000», «menos de $15,000», «menos de $20,000»
2. Suplementos: proteína «por kilo más barata», creatina «menos de $500»
3. Freidoras de aire: «menos de $1,500», «menos de $3,000»
4. Audífonos: «menos de $500», «menos de $1,500»
5. Refrigeradores y lavadoras: «menos de $10,000»
6. Bicicletas de montaña: «menos de $8,000»

Dos a la semana es un ritmo sostenible: **12 guías para final de enero**.

### 4.2 Bloque de respuesta directa arriba de cada guía

ChatGPT extrae **pasajes**, no páginas. Un párrafo de 40-60 palabras al principio
que conteste la pregunta del título de forma autosuficiente (con la cifra y la
fecha dentro, sin "como vimos arriba") es lo que acaba citado. Hoy nuestras guías
empiezan con contexto y la respuesta llega después.

### 4.3 La apuesta grande: publicar el histórico de precios

Esto es lo más importante del plan y lo que nadie más puede copiar.

Tenemos **400 días de histórico de 1,633 series de precios**, versionado en el
repo. Ningún comparador mexicano lo tiene, y ninguna IA puede contestar «¿este
precio es realmente una oferta?» sin una fuente como nosotros.

- Por producto: «$4,299 hoy · mínimo de 90 días: $3,990 · máximo: $5,499 ·
  bajó 4 veces este año».
- Una página por categoría tipo «¿Cuándo baja de precio la proteína en México?»
  con la curva real.
- `/ofertas/` ya lee `assets/data/historico/ofertas.json`: la cañería existe.

Por qué importa más allá de la IA: Google dice explícitamente que a las páginas de
afiliado les falta **experiencia de primera mano**. Un histórico medido a diario
durante un año *es* experiencia de primera mano, y es la clase de dato que la gente
enlaza. Es a la vez la palanca de IA, la de autoridad para Google y un argumento
de compra real para el visitante.

### 4.4 Metodología visible en cada guía

«Revisamos N productos en Mercado Libre el <fecha>; el precio es el de la
publicación a la que lleva nuestro enlace, no el más barato del catálogo.» Ya
existe «Nuestro método» en el inicio; hay que bajarlo a cada guía. Es señal de
confianza para Google y material citable para la IA.

### 4.5 Retirar o rehacer lo caducado

Hay cinco guías de «Buen Fin 2026» que ya pasó. O se convierten en
«Ofertas de diciembre / Navidad» o se despublican. Una guía caducada en el
sitemap resta: dice que el sitio no se mantiene.

---

## 5. Fase 2 — enero y febrero: Bing en serio

Bing premia antes que Google a los sitios nuevos y su índice alimenta a ChatGPT.
Con la Fase 0 (IndexNow) y la Fase 1 (contenido), lo que falta es poco:

- Revisar en Bing Webmaster Tools los errores que ya marca y cerrarlos.
  El límite de 70 caracteres de `<title>` y 25-160 de `meta description` que
  valida `check-site.js` salió justo de ahí; mantener esa disciplina.
- Enviar el sitemap a mano la primera vez y comprobar la cobertura real de las
  120 páginas (no solo las 15 que hoy tienen impresiones).
- Medir con el informe de AI Performance qué consultas nos traen y escribir para
  esas, no para las que imaginamos.

**Meta realista a 8 semanas:** de 18 a 150 sesiones de Bing al mes.

---

## 6. Fase 3 — todo 2027: Google, como apuesta de fondo

Que Google no mande tráfico con el sitio técnicamente bien significa que el
problema es **autoridad**: nadie nos enlaza y la marca no existe para Google.
No hay truco técnico que lo arregle. Lo que sí funciona, por orden de
honestidad y de efecto:

1. **Que el histórico de precios sea citable.** Es lo único nuestro que un medio
   o un foro enlazaría («según comparalo.mx, el precio de X bajó 12% desde
   septiembre»). Una nota de prensa trimestral con esos datos es el camino más
   limpio a un enlace real.
2. **Profundidad en vez de amplitud.** 32 categorías registradas y la mayoría con
   una sola página. Google premia cubrir un tema a fondo. Mejor 6 categorías con
   5 guías cada una que 32 con una.
3. **Presencia donde se pregunta.** Reddit (r/mexico, r/MexicoFinanciero),
   foros de ciclismo y de gym: contestar con el dato del histórico y la fuente.
   Esto además alimenta a la IA, que lee Reddit.
4. **Autoría de persona, no de organización.** Hoy todo el JSON-LD dice
   `author: Organization`. Google valora una persona identificable con criterio.
   Esto es decisión tuya, no técnica.

**Expectativa honesta:** los primeros clics constantes de Google, entre 6 y
12 meses. No medir el trabajo de este trimestre con Google.

---

## 7. Lo que NO haría

- **No comprar enlaces.** Es el riesgo que hundiría el único canal que funciona.
- **No apoyarse en `llms.txt`.** Mantenerlo (está bien hecho y cuesta cero), pero
  no hay evidencia de que sea la causa del tráfico de ChatGPT. El tráfico viene
  del contenido y de que GPTBot tiene permiso.
- **No abrir categorías nuevas hasta febrero.** 32 ya es mucho para la
  profundidad que tienen. El alta por API hace fácil crecer a lo ancho; el SEO
  pide crecer a lo hondo.
- **No tocar el CTR de Google.** Con posición 43 el CTR no es el problema.

---

## 8. Medición: tres cifras y nada más

En los KPIs de la semana del Centro (la colección `kpis` ya existe):

| KPI | Hoy (28d) | Meta a 8 semanas | Mide |
|---|---|---|---|
| Clics a tienda desde IA | 155 | 250 | si la Fase 1 funciona |
| Sesiones de Bing | 18 | 150 | si la Fase 0 + 2 funcionan |
| Impresiones de Google | 259 | 800 | si Google empieza a vernos |

Google se mide por **impresiones y posición media**, no por clics: con posición 43
los clics seguirán en cero aunque todo vaya bien, y mirar los clics haría parecer
un fracaso lo que es progreso.

---

## 9. Lo primero, concreto

Si solo hay tiempo para tres cosas esta semana:

1. **IndexNow cableado a la corrida de precios** (medio día, efecto en días).
2. **Fecha de verificación visible + `dateModified` automático** (medio día).
3. **La primera guía por tramo de precio de laptops** (una tarde).
