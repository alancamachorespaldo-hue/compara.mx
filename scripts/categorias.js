#!/usr/bin/env node
/**
 * categorias.js — REGISTRO ÚNICO de categorías de comparalo.mx.
 *
 * Antes cada script llevaba su propia lista (CATALOG en ml-update.js, PAGES en sync-pausas.js,
 * CATALOGOS en generar-catalog-mini.js, DESCUENTOS en generar-bajadas.js…), y una categoría
 * nueva entraba en unas y se olvidaba en otras: por eso cafeteras, smartwatches, refrigeradores,
 * streaming e iPhone recibían precio pero NO recibían pausas — un producto caído se quedaba
 * anunciado en la página aunque estuviera pausado en la base.
 *
 * Ahora la categoría se registra AQUÍ UNA VEZ y entra sola en:
 *   · ml-update.js              precios de Mercado Libre
 *   · revisar-disponibilidad.js detección de catálogos caídos/pausados
 *   · sync-pausas.js            ocultar en la página lo pausado
 *   · generar-catalog-mini.js   catálogo que leen las guías   (si lleva `catalogMini`)
 *   · generar-bajadas.js        bajadas de precio             (si lleva `descuentos`)
 *   · check-site.js             avisa si una categoría de la base no está registrada
 *
 * CÓMO AGREGAR UNA CATEGORÍA NUEVA (televisiones, lentes inteligentes, …):
 *   1. Agrega una entrada a CATEGORIAS con su clave de merged-admin.json, su página y el
 *      nombre del array JS de productos del HTML.
 *   2. Corre `node scripts/sync-pausas.js` una vez (inserta el bloque de pausas en la página).
 *   3. Listo: el workflow diario ya le actualiza precios, le revisa disponibilidad y la pausa.
 *
 * Campos:
 *   clave (la del objeto)  identificador de la PÁGINA. Normalmente igual al de los datos.
 *   datos                  clave en merged-admin.json. Solo se pone si difiere de la clave
 *                          (p. ej. una página dedicada que muestra la misma lista que el hub).
 *   titulo                 nombre legible, para los reportes.
 *   file                   HTML que muestra la lista.
 *   varName                nombre del array JS dentro de ese HTML.
 *   tipo                   'plano' (un objeto por producto) | 'familias' (celulares: familia
 *                          con variantes, cada variante con su propio id).
 *   principal              false en las páginas espejo: no duplican el producto en los reportes.
 *   catalogMini            { salida:[...segmentos de ruta], especs:[...] } si la categoría
 *                          publica catalog-mini.json para las guías.
 *   descuentos             ruta del descuentos.json de la categoría, si lo tiene.
 *   descubrir              configuración del descubrimiento de productos nuevos en el catálogo
 *                          de Mercado Libre (`descubrir-catalogo.mjs`). Solo las categorías que
 *                          la llevan entran en esa corrida. Campos:
 *                            terminos    términos de búsqueda para /products/search.
 *                            categoriasML  categorías de Mercado Libre para el ranking de más
 *                                        vendidos (`/highlights`), la única fuente que asegura
 *                                        que el producto tiene vendedor hoy.
 *                            dominios    domain_id que SÍ son de esta categoría. Lo demás se
 *                                        descarta (un libro de repostería no es proteína).
 *                            clase       { atributos:[…], rx } — además del dominio, el valor de
 *                                        alguno de esos atributos tiene que casar con rx.
 *                            mapa        atributo de ML → clave del esquema `especs` de la
 *                                        categoría (o varias claves: `TOTAL_CAPACITY:
 *                                        ['capacidadTotal','capacidadL']`, el mismo dato como
 *                                        texto y como número). Mapear es decisión de categoría,
 *                                        por eso vive aquí y no en el script.
 *                            tipos       cómo se guarda cada clave: 'texto' | 'numero' |
 *                                        'gramos' | 'bool' | 'slug'. Hace falta porque la misma
 *                                        clave se guarda distinto según la categoría: en
 *                                        celulares `pantalla` es el número 6.3 y en laptops el
 *                                        texto '15.6 "'; `contenidoGramos` es número en proteína
 *                                        y "450 g" en creatina.
 *                            valores     vocabulario CERRADO de una clave que la página usa para
 *                                        filtrar: { valor de ML normalizado → valor del sitio }.
 *                                        Lo que no está en la tabla NO se escribe y sale en rojo
 *                                        en el Centro. Es a propósito: el filtro de «formato» de
 *                                        audífonos conoce In-ear/On-ear/Over-ear, así que
 *                                        meterle el "Diadema" de ML no llena el dato, esconde el
 *                                        producto de su propio filtro.
 *                            especsPlanas  true en las cinco categorías que NO guardan un objeto
 *                                        `especs` en la base, sino campos del producto
 *                                        (microondas, refrigeradores, lavadoras, ollas,
 *                                        televisiones). `aplicar-nuevos.mjs` escribe el producto
 *                                        nuevo con la forma que ya tiene su categoría.
 *                            obligatorias  claves de `especs` sin las cuales no se deja publicar.
 *                                        Solo se ponen aquí las que la API suele dar: una que
 *                                        nunca da no es un requisito, es un bloqueo.
 *                            recomendadas  las que se avisan en rojo pero no bloquean; si se
 *                                        publica sin ellas entran como `null`, nunca deducidas.
 *                            firma       claves de `especs` con las que se arma el aviso de
 *                                        «posible duplicado» (marca + esas claves). Sin ella no
 *                                        hay aviso: en iPhone esas claves no están en la base y
 *                                        una firma vacía casaría con todos los productos.
 */

export const CATEGORIAS = {
  /* MOTOS (dic-2026): publicaciones SIN ficha de catálogo. Cada producto se identifica por `itemId`
     (el número de su publicación) y no por `mlId`; precios-por-link.mjs y revivir-enlaces.mjs lo
     entienden. No lleva `descubrir`: no hay catálogo donde buscar, el alta es por enlaces. */
  // Lentes de sol (29-dic-2026): se dan de alta con alta-lentesworld.mjs, no desde la bandeja.
  lentes_sol: { titulo: 'Lentes de sol', file: 'lentes-de-sol/index.html', varName: 'productos' },
  motos: { titulo: 'Motos', file: 'motos/index.html', varName: 'productos' },
  /* LEGO (1-ene-2027): alta manual por ficha de catálogo + enlace de Alan. Todavía sin bloque `descubrir`:
     falta medir en la API su dominio y sus atributos antes de declararlo. */
  lego: { titulo: 'LEGO', file: 'lego/index.html', varName: 'productos' },
  // ── Cómputo ────────────────────────────────────────────────────────────────
  laptops: {
    titulo: 'Laptops', file: 'laptops/index.html', varName: 'productos',
    descuentos: 'laptops/descuentos.json',
    /* Lo leen las guías de laptops para enseñar el precio de hoy y no el que se escribió
       el día que se publicó la guía. */
    catalogMini: {
      salida: ['laptops', 'catalog-mini.json'],
      especs: ['procesador', 'ram', 'almacenamiento', 'pantalla', 'resolucion', 'gpu', 'so', 'peso'],
    },
    /* Medido el 27-nov-2026 sobre la API: el dominio de una laptop es MLM-NOTEBOOKS y los
       accesorios tienen el suyo (MLM-LAPTOP_BRIEFCASES, MLM-LAPTOP_STANDS, MLM-RAM_MEMORY…),
       así que el filtro de dominio solo deja laptops y no hace falta filtro de clase.
       Cobertura de atributos sobre 76 catálogos activos: RAM 74, SSD 70, pantalla 68,
       procesador 63, GPU dedicada 40. */
    descubrir: {
      terminos: [
        'laptop', 'notebook', 'laptop gamer', 'macbook air', 'macbook pro', 'laptop hp',
        'laptop lenovo', 'laptop dell', 'laptop asus', 'laptop acer', 'laptop i7',
        'laptop i5', 'laptop ryzen 7', 'laptop 16gb ram', 'chromebook', 'laptop 2 en 1',
      ],
      categoriasML: ['MLM1652'],
      dominios: ['MLM-NOTEBOOKS'],
      mapa: {
        PROCESSOR_MODEL: 'procesador',
        RAM_MEMORY_MODULE_TOTAL_CAPACITY: 'ram',
        // El mismo atributo da dos datos: la capacidad y que el disco es SSD (`ssd` es 'presente').
        SSD_DATA_STORAGE_CAPACITY: ['almacenamiento', 'ssd'],
        DISPLAY_SIZE: 'pantalla',
        DISPLAY_RESOLUTION: 'resolucion',
        DEDICATED_GRAPHIC_CARD_MODEL: 'gpu',
        OS_NAME: 'so',
        WEIGHT: 'peso',
        WITH_TOUCH_SCREEN: 'touch',
        COLOR: 'color',
        /* Medido el 30-nov-2026 (17 laptops): PROCESSOR_BRAND 10/17, SSD_DATA_STORAGE_CAPACITY
           10/17, MAX_BATTERY_LIFE 6/17, DEDICATED_GRAPHIC_CARD_BRAND 4/17. */
        PROCESSOR_BRAND: 'marcaProcesador',
        MAX_BATTERY_LIFE: 'bateria',
        // Marca de gráfica dedicada NVIDIA o AMD → la tiene (ver `valores`). Hay fichas que ponen
        // «Intel» ahí para una integrada, y que falte no dice que no: en los dos casos, vacío.
        DEDICATED_GRAPHIC_CARD_BRAND: 'gpuDedicada',
      },
      /* `pantalla` va como TEXTO ('15.6 "') porque así está en esta base; en celulares la misma
         clave es el número 6.3. Por eso los tipos los declara la categoría. La página guarda
         números y sí/no (16, 512, true): eso lo convierte el alta al escribir la tarjeta. */
      tipos: {
        pantalla: 'texto', touch: 'texto', ssd: 'presente', bateria: 'horasTexto',
        resolucion: 'pixeles',
      },
      valores: { gpuDedicada: { nvidia: 'Sí', amd: 'Sí' } },
      /* Dos claves se llaman distinto en la base y en la tarjeta: { clave de la tarjeta: clave de
         la base }. Lo leen el alta (aplicar-nuevos.mjs) y sync-especs-plana.mjs. */
      enPagina: { os: 'so', duracionBateria: 'bateria' },
      /* PROCESSOR_MODEL a secas es «i7 13620H», «355» o «A18 Pro», y la página saca la LÍNEA del
         procesador («Core i7», «Apple A») de ese texto para su filtro. Marca + línea + modelo, sin
         repetir palabras: «Intel Core i7 13620H», «Apple A18 Pro», «AMD Ryzen 9 9955HX3D». Sin
         modelo no se escribe. */
      grupos: {
        procesador: {
          marca: 'PROCESSOR_BRAND', linea: 'PROCESSOR_LINE', modelo: 'PROCESSOR_MODEL',
          tipo: 'texto', formato: 'texto', sep: ' ', requeridas: ['modelo'], sinRepetir: true,
        },
      },
      // Una laptop con «1024 GB de RAM» es el almacenamiento puesto en la casilla de al lado.
      rangos: { ram: [2, 256] },
      /* ML intercambia estas dos casillas en algunas fichas: el Galaxy Z Flip8 «Crema» anuncia
         «Memoria interna 12 GB / Memoria RAM 512 GB». `rangos` no lo ve, porque cada número por
         separado es creíble y lo imposible es el orden; y al revés no se sabe cuál es cuál, así
         que no se corrige ninguna: se van las dos y la ficha sale en rojo en el Centro. */
      noMayorQue: { ram: 'almacenamiento' },
      obligatorias: ['ram', 'almacenamiento'],
      recomendadas: ['procesador', 'pantalla', 'resolucion', 'gpu', 'so', 'peso', 'touch'],
      firma: ['procesador', 'ram', 'almacenamiento'],
    },
  },

  // ── Electrodomésticos ──────────────────────────────────────────────────────
  freidoras: {
    titulo: 'Freidoras de aire', file: 'electrodomesticos/freidoras/index.html', varName: 'productos',
    descuentos: 'electrodomesticos/freidoras/descuentos.json',
    descubrir: {
      terminos: [
        'freidora de aire', 'air fryer', 'freidora de aire doble', 'horno freidora de aire',
        'freidora de aire 8 litros', 'freidora de aire grande', 'freidora sin aceite',
        'air fryer doble canasta', 'freidora de aire con ventana',
      ],
      categoriasML: ['MLM456045'],
      dominios: ['MLM-AIR_FRYERS'],
      mapa: {
        VOLUME_CAPACITY: 'capacidad',
        POWER: 'potencia',
        BASKETS_NUMBER: 'canastos',
        MAX_TEMPERATURE: 'tempMax',
        WITH_SEE_THROUGH_WINDOW: 'ventana',
        WITH_NON_STICK_SURFACE: 'antiadherente',
        WEIGHT: 'peso',
        // Medido el 30-nov-2026 (15 freidoras): WITH_TOUCHSCREEN 13/15, FUNCTIONS 11/15.
        WITH_TOUCHSCREEN: 'panel',
        FUNCTIONS: 'funciones',
      },
      /* Todo texto con su unidad, como ya está en esta base ("4 L", "1300 W", "200 °C", "Sí").
         `potencia` pasa por wattsTexto porque la API da «1.4 kW» tanto como «1400 W». La PÁGINA
         guarda números y sí/no (6, 1700, true): la conversión la hace el alta al escribir la
         tarjeta (`aTipoDePagina` de _html-precios.js), no aquí, para no mezclar dos formatos en
         la base. */
      tipos: {
        capacidad: 'texto', potencia: 'wattsTexto', canastos: 'texto', tempMax: 'texto',
        ventana: 'texto', antiadherente: 'texto', peso: 'texto', funciones: 'lista',
      },
      // «Cantidad de canastos: 0» y «Temperatura máxima: 0 °C» son la casilla que el vendedor
      // dejó en cero, no una freidora sin canasta y sin calor.
      rangos: { canastos: [1, 6], tempMax: [120, 320] },
      valores: {
        // «Con pantalla táctil: Sí» → 'tactil'. Un «No» no separa perillas de mecánico: vacío.
        panel: { si: 'tactil' },
        // El vocabulario que ya pinta la página (sus funciones se muestran tal cual, en minúsculas).
        funciones: {
          freir: 'freir', recalentar: 'recalentar', deshidratar: 'deshidratar', asar: 'asar',
          hornear: 'hornear', descongelar: 'descongelar', vapor: 'vapor', tostar: 'tostar',
          rostizar: 'asar', gratinar: 'tostar', 'asar a la parrilla': 'asar a la parrilla',
          'freir con aire': 'freir', calentar: 'recalentar',
        },
      },
      obligatorias: ['capacidad'],
      /* `tipo` NO se mapea: es vocabulario de la página ('freidora-aire', 'horno-freidora',
         'freidora-aire-dual') y la API no lo da (LINE y MODEL traen texto de vendedor). Tampoco
         `programas` (no hay atributo). Van en rojo en el Centro, para llenarlas al publicar. */
      recomendadas: ['tipo', 'panel', 'potencia', 'canastos', 'tempMax', 'ventana', 'antiadherente', 'peso'],
      firma: ['capacidad', 'potencia'],
    },
  },
  microondas: {
    titulo: 'Microondas', file: 'electrodomesticos/microondas/index.html', varName: 'micros',
    descuentos: 'electrodomesticos/microondas/descuentos.json',
    descubrir: {
      terminos: [
        'horno de microondas', 'microondas', 'microondas con grill', 'microondas 20 litros',
        'microondas 1.1 pies', 'microondas digital', 'microondas espejo',
        'microondas empotrable', 'microondas inverter',
      ],
      categoriasML: ['MLM1577'],
      dominios: ['MLM-MICROWAVES'],
      // Esta categoría guarda las características como CAMPOS del producto, no en `especs`.
      especsPlanas: true,
      /* Mapeo medido sobre la API el 29-nov-2026 (13 microondas, incl. MLM64956766): la ficha
         `/products/{id}` trae toda la tabla de la página. MODEL viene 13/13; ALPHANUMERIC_MODEL
         solo 1/13, por eso `modelo` sale de MODEL. */
      mapa: {
        VOLUME_CAPACITY: 'capacidad',
        POWER: 'potencia',
        POWER_LEVELS: 'nivelPotencia',
        VOLTAGE: 'voltaje',
        COLOR: 'color',
        MODEL: 'modelo',
        PROGRAMS_NUMBER: 'programas',
        WEIGHT: 'peso',
        TURNTABLE_DIAMETER: 'platoDiametro',
        // «Con puerta espejada: Sí» → acabado 'espejo'. Un «No» no distingue liso de acero
        // inoxidable, así que no se escribe y el acabado se pone a mano (ver `valores`).
        WITH_MIRRORED_DOOR: 'acabado',
      },
      tipos: {
        capacidad: 'numero', potencia: 'watts', nivelPotencia: 'numero',
        voltaje: 'texto', color: 'slug',
        programas: 'numero', peso: 'numero', platoDiametro: 'numero',
      },
      valores: {
        acabado: { si: 'espejo' },
      },
      // WIDTH/HEIGHT/DEPTH → dimensiones{ancho,alto,profundidad} (el objeto que ya usa la página).
      grupos: {
        dimensiones: { ancho: 'WIDTH', alto: 'HEIGHT', profundidad: 'DEPTH', tipo: 'numero' },
      },
      // Los «Sí/No» de ML → el array funciones[] con los slugs del vocabulario de la página.
      banderas: {
        funciones: {
          'descongelar-peso': 'WITH_AUTO_WEIGHT_DEFROST',
          'descongelar-tiempo': 'WITH_TIME_DEFROST',
          'descongelar-rapido': 'WITH_FAST_DEFROST',
          'seguridad-ninos': 'WITH_CHILD_SAFETY_LOCK',
          'mantener-caliente': 'WITH_KEEP_WARM_FUNCTION',
          'silencio': 'WITH_SILENT_FUNCTION',
        },
      },
      obligatorias: ['capacidad'],
      // `panel` ('táctil'/'mecánico'/'mixto') no lo da la API en ese idioma: a mano.
      recomendadas: ['potencia', 'nivelPotencia', 'panel', 'acabado', 'color', 'modelo', 'programas', 'funciones'],
      firma: ['capacidad', 'potencia'],
    },
  },
  cafeteras: {
    titulo: 'Cafeteras', file: 'electrodomesticos/cafeteras/index.html', varName: 'productos',
    descuentos: 'electrodomesticos/cafeteras/descuentos.json',
    catalogMini: {
      salida: ['electrodomesticos', 'cafeteras', 'catalog-mini.json'],
      especs: ['tipo', 'capacidad', 'presion', 'vaporizador', 'potencia', 'molinillo'],
    },
    descubrir: {
      terminos: [
        'cafetera', 'cafetera espresso', 'cafetera de capsulas', 'cafetera de goteo',
        'cafetera automatica', 'cafetera superautomatica', 'nespresso', 'dolce gusto',
        'cafetera con molino', 'cafetera italiana', 'cafetera percoladora', 'cafetera 12 tazas',
      ],
      categoriasML: ['MLM31573'],
      // Solo las eléctricas: las manuales (prensa francesa, moka) son otro dominio y otra página.
      dominios: ['MLM-ELECTRIC_COFFEE_MAKERS'],
      mapa: {
        COFFEE_MAKER_TYPES: 'tipo',
        WATER_CAPACITY: 'capacidad',
        PRESSURE: 'presion',
        POWER: 'potencia',
        TECHNOLOGY: 'tecnologia',
        RECOMMENDED_DRINKS: 'bebidas',
        COMPATIBLE_CAPSULES: 'compatible',
        INCLUDES_TIMER: 'programable',
        // Medido el 30-nov-2026 (14 cafeteras): CUPS_CAPACITY 5/14, FILTER_TYPES 7/14. Vaporizador
        // y molinillo no tienen atributo: a mano.
        CUPS_CAPACITY: 'tazas',
        FILTER_TYPES: 'filtro',
      },
      tipos: {
        capacidad: 'texto', presion: 'texto', potencia: 'wattsTexto', programable: 'texto',
        tazas: 'texto',
      },
      // Una cafetera de «50 W» o de 150 tazas es dato de vendedor.
      rangos: { potencia: [300, 3500], tazas: [1, 60] },
      /* `tipo` es el filtro de la página y su vocabulario es el de la casa (Espresso, Goteo,
         Cápsulas, Percoladora); la API dice «Expreso», «Cápsulas monodosis», «De goteo». */
      valores: {
        tipo: {
          'expreso': 'Espresso', 'cafetera espresso': 'Espresso',
          'cafetera espresso cafetera de capsulas': 'Espresso',
          'capsulas monodosis': 'Cápsulas', 'cafetera de capsulas': 'Cápsulas',
          'capsulas monodosis expreso': 'Cápsulas',
          'de goteo': 'Goteo', 'cafetera de goteo': 'Goteo', 'con filtro goteo': 'Goteo',
          'percoladora': 'Percoladora',
        },
        tecnologia: {
          'automatica': 'Automática', 'semi automatica': 'Semi automática',
          'super automatica': 'Superautomática',
        },
        filtro: {
          permanente: 'Permanente', descartable: 'Descartable',
          'descartable permanente': 'Descartable, Permanente',
          'permanente descartable': 'Descartable, Permanente',
        },
      },
      obligatorias: ['capacidad'],
      recomendadas: ['tipo', 'potencia', 'presion', 'tecnologia', 'molinillo', 'vaporizador'],
      firma: ['capacidad', 'potencia'],
    },
  },
  estufas: {
    titulo: 'Estufas', file: 'electrodomesticos/estufas/index.html', varName: 'productos',
    /* Medido sobre la API el 2-dic-2026 con los 19 catálogos de la categoría. Los tres dominios
       que son estufa: MLM-RANGES (estufa de piso con horno, lo que ML llama «cocina»),
       MLM-COOKTOPS (parrillas de mesa, empotrables, de gabinete y eléctricas) y
       MLM-CAMPING_STOVES (la de cartucho de butano). El ranking responde en las dos categorías
       de Electrodomésticos > Cocción: Estufas (MLM158434, MLM-RANGES) y Parrillas (MLM158540,
       MLM-COOKTOPS); las de campamento viven en otra rama y solo entran por búsqueda.
       Cobertura: BURNERS_NUMBER 19/19, HEIGHT y DEPTH 18/19, IGNITION_TYPE 17/19, WIDTH 16/19,
       GRATES_MATERIAL 15/19, válvulas 16/19, GAS_TYPE+RANGE_GAS_TYPE 14/19,
       OVEN_VOLUME_CAPACITY 3/19.
       `tipo` NO se mapea a propósito: el atributo de instalación de ML (MOUNTING_TYPE) dice
       «De pie» en parrillas de mesa de 10 cm de alto y en una empotrable de 5 quemadores, así
       que volcarlo metería el producto en el filtro equivocado. Es la clave con la que la página
       separa piso / gabinete / empotrable / mesa / eléctrica / portátil, así que va como
       obligatoria y se elige a mano en el Centro antes de publicar. */
    descubrir: {
      terminos: [
        'estufa', 'estufa de piso', 'estufa 4 quemadores', 'estufa 6 quemadores',
        'estufa de gas', 'estufa empotrable', 'parrilla empotrable', 'parrilla de gas',
        'parrilla de mesa', 'estufa de gabinete', 'estufa de anaquel', 'cocina integral de gas',
        'parrilla electrica de induccion', 'estufa portatil para acampar',
      ],
      categoriasML: ['MLM158434', 'MLM158540'],
      dominios: ['MLM-RANGES', 'MLM-COOKTOPS', 'MLM-CAMPING_STOVES'],
      mapa: {
        BURNERS_NUMBER: 'quemadores',
        IGNITION_TYPE: 'encendido',
        POWER_SUPPLY_TYPES: 'energia',
        GAS_TYPE: 'gas',
        WIDTH: 'ancho',
        HEIGHT: 'alto',
        DEPTH: 'profundidad',
        GRATES_MATERIAL: 'parrillas',
        WITH_SAFETY_VALVES: 'valvulas',
        OVEN_VOLUME_CAPACITY: 'hornoLitros',
        COOKTOPS_TOTAL_POWER: 'potenciaW',
        MODEL: 'modelo',
      },
      tipos: {
        quemadores: 'numero', ancho: 'cm', alto: 'cm', profundidad: 'cm',
        hornoLitros: 'litros', potenciaW: 'watts', valvulas: 'bool',
      },
      /* Vocabulario cerrado: lo que no está aquí se queda vacío y sale en rojo en el Centro.
         `energia` solo tiene dos valores en la página (Gas / Eléctrica) y el «Gas/Eléctrica» de
         una estufa de piso con encendido de 127 V es una estufa de gas. */
      valores: {
        encendido: { manual: 'Manual', 'electronico': 'Electrónico' },
        energia: { gas: 'Gas', 'gas electrica': 'Gas', 'corriente domestica': 'Eléctrica' },
        gas: {
          lp: 'LP', glp: 'LP', 'licuado glp lp': 'LP', 'gas licuado': 'LP',
          multigas: 'Multigas', natural: 'Natural', 'gas natural': 'Natural', butano: 'Butano',
        },
      },
      // «Potencia total: 10.8 W» en una parrilla de 5 quemadores son kilovatios mal etiquetados.
      /* Una estufa de piso mide ~91 cm de alto y 66 de fondo, y una parrilla de mesa ~11 y 51;
         la Acros de ML decía 2.311 m y 1.397 m, que es su medida en cm tomada por pulgadas. */
      rangos: { potenciaW: [500, 30000], alto: [4, 130], profundidad: [20, 100] },
      obligatorias: ['tipo', 'quemadores'],
      recomendadas: ['energia', 'encendido', 'ancho', 'alto', 'profundidad', 'parrillas', 'valvulas', 'gas'],
      firma: ['quemadores', 'ancho'],
    },
  },
  refrigeradores: {
    titulo: 'Refrigeradores', file: 'electrodomesticos/refrigeradores/index.html', varName: 'productos',
    descuentos: 'electrodomesticos/refrigeradores/descuentos.json',
    descubrir: {
      terminos: [
        'refrigerador', 'refrigerador french door', 'refrigerador side by side',
        'refrigerador 2 puertas', 'refrigerador top mount', 'refrigerador inverter',
        'frigobar', 'refrigerador 18 pies', 'refrigerador 11 pies', 'refrigerador con dispensador',
      ],
      categoriasML: ['MLM158119'],
      // Los congeladores son MLM-FREEZERS: otra cosa, fuera.
      dominios: ['MLM-REFRIGERATORS'],
      especsPlanas: true,
      /* Mapeo medido sobre la API el 29-nov-2026 (16 refrigeradores: 9 de /products/search y 7
         de la página). Cobertura: TOTAL_CAPACITY 16/16, WITH_FREEZER 16/16, DOORS_NUMBER 15/16,
         WITH_ICE_DISPENSER 15/16, WIDTH 14/16, HEIGHT 14/16, DEPTH 13/16. La tarjeta pinta
         capacidad, tipo, puertas, congelador, dispensador de hielo y medidas; todo sale de aquí
         menos el TIPO, que la página deduce del nombre en su propio JS (no lee ningún campo).
         La API sí trae pistas (FREEZER_LOCATION 14/16, IS_MINIBAR 16/16, LINE 9/16), pero
         «Inferior» no separa French door de bottom freeze, así que no se guarda nada. */
      mapa: {
        // El mismo dato en los dos formatos que ya usa esta base: texto y número.
        TOTAL_CAPACITY: ['capacidadTotal', 'capacidadL'],
        DOORS_NUMBER: 'puertas',
        // «Con freezer», no WITH_FREEZE_BOX («Con congelador», 9/16): el filtro «Congelador» de
        // la página siempre se ha llenado con este.
        WITH_FREEZER: 'conFreezer',
        WITH_ICE_DISPENSER: 'dispensadorHielo',
      },
      tipos: {
        // Litros enteros y vacío por debajo de 3 L: ML convierte pies cúbicos («509.703 L») y
        // hay fichas de 2 puertas con «1 L». Lo vacío sale en rojo en el Centro, a mano.
        capacidadTotal: 'litrosTexto', capacidadL: 'litros', puertas: 'numero',
        conFreezer: 'bool', dispensadorHielo: 'bool',
      },
      /* `dimensiones` es el texto que ya guarda la página, en SU orden: ancho × profundidad ×
         alto. La API da el alto en metros («1.776 m») y el resto en cm, de ahí `tipo:'cm'`; si
         falta una de las tres no se escribe. */
      grupos: {
        dimensiones: {
          ancho: 'WIDTH', profundidad: 'DEPTH', alto: 'HEIGHT',
          tipo: 'cm', formato: 'texto', sep: ' × ', sufijo: ' cm',
        },
      },
      obligatorias: ['capacidadTotal'],
      recomendadas: ['puertas', 'conFreezer', 'dispensadorHielo', 'dimensiones'],
      firma: ['capacidadTotal', 'puertas'],
    },
  },
  lavadoras: {
    titulo: 'Lavadoras', file: 'electrodomesticos/lavadoras/index.html', varName: 'productos',
    descuentos: 'electrodomesticos/lavadoras/descuentos.json',
    descubrir: {
      terminos: [
        'lavadora', 'lavadora automatica', 'lavadora carga frontal', 'lavasecadora',
        'lavadora 20 kg', 'lavadora 16 kg', 'lavadora inverter', 'lavadora semiautomatica',
        'lavadora dos tinas', 'lavadora digital',
      ],
      categoriasML: ['MLM27576'],
      dominios: ['MLM-WASHING_MACHINES'],
      especsPlanas: true,
      /* Mapeo medido sobre la API el 30-nov-2026 (18 lavadoras: 10 de /products/search y 8 de
         la base). La tarjeta pinta capacidad, tipo de carga, centrifugado, tinas y profundidad,
         y los cinco salen de aquí. Cobertura: LOADING_TYPE 18/18, WASHING_MACHINE_CAPACITY
         16/18, DEPTH 12/18, DRUMS_NUMBER 9/18 y SPIN_SPEED solo 4/18: las RPM casi nunca vienen
         en la ficha y se quedan a mano. */
      mapa: {
        WASHING_MACHINE_CAPACITY: 'capacidadKg',
        LOADING_TYPE: 'tipo',
        DEPTH: 'profundidad',
        DRUMS_NUMBER: 'tinas',
        SPIN_SPEED: 'rpm',
      },
      // `profundidad` en cm leyendo la unidad: la API mezcla «68.4 cm» con «1.01 m», y leer el
      // número a secas dejó en la base lavadoras de 1.01 y 5.49 cm que la página esconde.
      tipos: {
        capacidadKg: 'numero', tipo: 'slug', profundidad: 'cm', tinas: 'numero', rpm: 'numero',
      },
      // El filtro de la página conoce exactamente estos dos valores.
      valores: { tipo: { superior: 'superior', frontal: 'frontal' } },
      // ML publicó esta lavadora de 20 libras como «Capacidad de la lavadora: 1 kg».
      rangos: { capacidadKg: [3, 30] },
      obligatorias: ['capacidadKg'],
      recomendadas: ['tipo', 'tinas', 'rpm', 'profundidad'],
      firma: ['capacidadKg', 'tipo'],
    },
  },
  ollas: {
    titulo: 'Ollas', file: 'electrodomesticos/ollas/index.html', varName: 'productos',
    descuentos: 'electrodomesticos/ollas/descuentos.json',
    descubrir: {
      terminos: [
        'olla de presion electrica', 'olla arrocera', 'olla de coccion lenta',
        'multiolla electrica', 'olla electrica', 'olla programable', 'vaporera electrica',
        'olla multifuncional', 'arrocera electrica',
      ],
      categoriasML: ['MLM189675'],
      // Solo las ELÉCTRICAS: las de cocina (MLM-KITCHEN_POTS) no son de esta página.
      dominios: ['MLM-ELECTRIC_POTS_SKILLETS_AND_RICE_COOKERS'],
      especsPlanas: true,
      /* Medido sobre la API el 30-nov-2026 (12 ollas de cocción lenta: 8 de /products/search y
         4 de la base). La tarjeta pinta capacidad, potencia, material, tapa, programable,
         mantiene caliente, panel digital y color, y todo sale de aquí. Cobertura:
         WITH_KEEP_WARM_FUNCTION 12/12, COLOR 12/12, LID_MATERIAL 11/12, POWER 10/12,
         VOLUME_CAPACITY 10/12, WITH_DIGITAL_DISPLAY 10/12, IS_PROGRAMMABLE 9/12, MATERIALS 9/12. */
      mapa: {
        VOLUME_CAPACITY: 'capacidadL',
        POWER: 'potenciaW',
        LID_MATERIAL: 'tapaMaterial',
        COLOR: 'color',
        WITH_DIGITAL_DISPLAY: 'displayDigital',
        IS_PROGRAMMABLE: 'programable',
        WITH_KEEP_WARM_FUNCTION: 'mantenerCaliente',
        // POT_MATERIAL no existe en este dominio, pero MATERIALS sí (9/12).
        MATERIALS: 'material',
      },
      tipos: {
        // Un decimal: ML convierte galones y deja «4.732 L» o «5.678 L».
        capacidadL: 'numero1', potenciaW: 'watts',
        displayDigital: 'bool', programable: 'bool', mantenerCaliente: 'bool',
      },
      /* El filtro «Material» de la página agrupa por el valor tal cual: solo los dos que ya usa.
         Una lista («Acero inoxidable, Aluminio») no dice de qué es el recipiente: vacío, a mano. */
      valores: {
        material: { ceramica: 'Cerámica', 'acero inoxidable': 'Acero inoxidable' },
      },
      obligatorias: ['capacidadL'],
      recomendadas: ['potenciaW', 'material', 'programable', 'mantenerCaliente', 'tapaMaterial'],
      firma: ['capacidadL', 'potenciaW'],
    },
  },

  // ── Suplementos ────────────────────────────────────────────────────────────
  proteina: {
    titulo: 'Proteína', file: 'suplementos/proteina/index.html', varName: 'productos', nutrimental: true,
    nutriPublicar: true, // compuerta de la etiqueta nutrimental abierta (ver omega3)
    nutriPorcion: 'g', // en la etiqueta de un polvo: `porcion` = gramos y `unidades` = porciones del bote
    descuentos: 'suplementos/proteina/descuentos.json',
    // Lo que una guía de proteína necesita para hablar de costo real: el precio no basta, porque
    // el argumento es «cuánto cuestan 25 g de proteína» y eso sale de las porciones y de los
    // gramos de proteína de cada una.
    catalogMini: {
      salida: ['suplementos', 'proteina', 'catalog-mini.json'],
      especs: ['tipoProteina', 'contenidoGramos', 'gramosPorPorcion', 'proteinaPorPorcion', 'concentracion', 'porciones', 'vegana'],
    },
    // Piloto del descubrimiento por catálogo (nov-2026). Los términos salen de la prueba real:
    // con offset máximo 100 la API da ~150 productos por término, así que la cobertura se
    // consigue con varios términos, no paginando más hondo.
    descubrir: {
      terminos: [
        'proteina whey', 'whey protein', 'proteina vegana', 'proteina aislada',
        'proteina isolate', 'proteina en polvo', 'caseina', 'proteina hidrolizada',
        'proteina concentrada', 'whey isolate',
      ],
      // Categorías de ML de las que se pide el RANKING de más vendidos. Es la única fuente que
      // garantiza que el producto se vende hoy: de los 21 pausados conocidos, 0 salen ahí
      // (medido el 26-nov-2026). Da ~20 por categoría, así que es poco pero bueno.
      categoriasML: ['MLM438195'],
      dominios: ['MLM-SUPPLEMENTS'],
      clase: { atributos: ['SUPPLEMENT_CLASS', 'MAIN_SUPPLEMENT', 'TRADE_NAME'], rx: /prote|whey|case/i },
      mapa: {
        BRAND: 'marca',
        FLAVOR: 'sabor',
        NET_WEIGHT: 'contenidoGramos',
        SERVING_WEIGHT: 'gramosPorPorcion',
        SERVINGS_NUMBER: 'porciones',
        /* Antes era SUPPLEMENT_CLASS, que solo dice «Proteínas» o «Creatina»: no es un tipo de
           proteína y dejó 37 fichas de la base con `tipoProteina:"Proteínas"`. MAIN_SUPPLEMENT
           (14/18, medido el 30-nov-2026) a veces sí lo dice; solo entra lo que está en `valores`. */
        MAIN_SUPPLEMENT: 'tipoProteina',
        IS_VEGAN: 'vegana',
        IS_GLUTEN_FREE: 'glutenFree',
        SUPPLEMENT_FORMAT: 'presentacion',
        // «Contiene lactosa: No» → sinLactosa:true (16/18).
        CONTAINS_LACTOSE: 'sinLactosa',
      },
      valores: {
        tipoProteina: {
          'whey protein': 'Whey', whey: 'Whey', 'proteina de suero': 'Whey',
          'proteina vegetal': 'Proteína vegetal', 'proteina vegana': 'Proteína vegetal',
        },
        sinLactosa: { no: true, si: false },
      },
      // Lo creíble para un bote de proteína; fuera de aquí es el peso neto puesto en la porción
      // (1,250 g por porción) o un contenido de «6 g» (ver `enRango`).
      rangos: { contenidoGramos: [100, 10000], gramosPorPorcion: [5, 120], porciones: [1, 400] },
      // `obligatorias` BLOQUEA la publicación; `recomendadas` solo avisa. La diferencia la
      // decidió el uso: proteinaPorPorcion no la da la API en NINGÚN producto (0% medido, porque
      // NUTRITIONAL_VALUES_PER_SERVING es texto libre), así que exigirla convertía dar de alta
      // 150 fichas en 150 capturas a mano. Queda como recomendada: se ve en rojo, se puede
      // llenar aquí mismo, y si se publica sin ella entra como `null` —que es lo que esa página
      // ya hace con las fichas incompletas— en vez de deducirla del nombre comercial.
      obligatorias: ['contenidoGramos', 'porciones', 'gramosPorPorcion'],
      recomendadas: ['proteinaPorPorcion', 'sabor', 'tipoProteina'],
      // Con qué claves se arma la firma del aviso «posible duplicado». Es un aviso, nunca un
      // descarte: un sabor o un tamaño distinto es otro producto.
      firma: ['contenidoGramos', 'sabor'],
    },
  },
  /* Los cinco suplementos comparten dominio (MLM-SUPPLEMENTS) y ranking (MLM438195, el único
     «Suplementos Alimenticios» que responde), así que lo único que los separa es el filtro de
     clase: sin él, buscar «omega 3» y buscar «creatina» acabarían llenando la misma bandeja.
     Y comparten también el límite de la API: los datos por porción (EPA, DHA, mg de magnesio,
     las B, UI de vitamina D) viven en NUTRITIONAL_VALUES_PER_SERVING e INGREDIENTS, que son
     TEXTO LIBRE («690mg de Omega 3 forma TG, 330mg de EPA»). No se deducen: van como
     recomendadas y se escriben a mano, igual que `proteinaPorPorcion` en proteína.
     INGREDIENTS tampoco entra en el filtro de clase, y eso se aprendió probándolo: una proteína
     lleva creatina en la lista de ingredientes, y un multivitamínico lleva magnesio, así que con
     INGREDIENTS la primera corrida metió tres proteínas en la bandeja de creatina. El filtro usa
     lo que dice QUÉ ES el producto (MAIN_SUPPLEMENT, SUPPLEMENT_CLASS, TRADE_NAME, LINE). */
  omega3: {
    titulo: 'Omega 3', file: 'suplementos/omega3/index.html', varName: 'productos', nutrimental: true,
    // Candado de publicación de la etiqueta nutrimental (Fase 5): la página solo muestra el bloque
    // nutrimental si está en true. Las demás categorías de suplementos entran sin él —apagadas— hasta
    // que Alan apruebe cada una. Apagarlo NO borra la base: solo deja de pintarse en la página.
    nutriPublicar: true,
    nutriPorcion: 'capsulas', // `porcion` = cápsulas por porción y `unidades` = cápsulas del envase
    descuentos: 'suplementos/omega3/descuentos.json',
    descubrir: {
      terminos: [
        'omega 3', 'omega 3 epa dha', 'aceite de pescado', 'omega 3 salmon', 'aceite de krill',
        'omega 3 1000 mg', 'omega 3 vegano', 'omega 3 de algas', 'omega 3 anchoa', 'fish oil',
      ],
      categoriasML: ['MLM438195'],
      dominios: ['MLM-SUPPLEMENTS'],
      clase: {
        atributos: ['MAIN_SUPPLEMENT', 'SUPPLEMENT_CLASS', 'TRADE_NAME', 'LINE'],
        rx: /omega|pescado|fish\s*oil|krill|epa|dha/i,
      },
      mapa: { SERVINGS_NUMBER: 'porciones' },
      tipos: { porciones: 'numero' },
      obligatorias: ['porciones'],
      recomendadas: ['porPorcion', 'epa', 'dha', 'omegaTotal', 'fuenteOmega'],
      // Sin `firma`: la única clave que la API llena es `porciones`, y marca+porciones casaría
      // con medio catálogo. El `mlId` sigue impidiendo el duplicado de verdad.
    },
  },
  magnesio: {
    titulo: 'Magnesio', file: 'suplementos/magnesio/index.html', varName: 'productos', nutrimental: true,
    // Abierta el 29-dic-2026, igual que creatina y complejo B: con tabla arriba, sin tabla hasta abajo.
    nutriPublicar: true, // cada ficha lleva su propia `medida` en `nutri`
    descuentos: 'suplementos/magnesio/descuentos.json',
    descubrir: {
      terminos: [
        'magnesio', 'citrato de magnesio', 'glicinato de magnesio', 'bisglicinato de magnesio',
        'magnesio malato', 'cloruro de magnesio', 'treonato de magnesio', 'magnesio en polvo',
        'magnesio capsulas', 'magnesio y potasio',
      ],
      categoriasML: ['MLM438195'],
      dominios: ['MLM-SUPPLEMENTS'],
      clase: {
        atributos: ['MAIN_SUPPLEMENT', 'SUPPLEMENT_CLASS', 'TRADE_NAME', 'LINE'],
        rx: /magnesio|magnesium/i,
      },
      /* MAIN_SUPPLEMENT (12/13, medido el 30-nov-2026) dice la forma cuando es exactamente
         «Glicinato de magnesio», «Citrato de magnesio»…; «Citrato de magnesio Plus» o «Magnesio»
         a secas no entran. */
      mapa: { SERVINGS_NUMBER: 'porciones', IS_VEGAN: 'vegano', MAIN_SUPPLEMENT: 'formaMagnesio' },
      tipos: { porciones: 'numero', vegano: 'texto' },
      valores: {
        formaMagnesio: {
          'glicinato de magnesio': 'glicinato', 'citrato de magnesio': 'citrato',
          'bisglicinato de magnesio': 'bisglicinato', 'treonato de magnesio': 'treonato',
          'l treonato de magnesio': 'treonato',
        },
      },
      obligatorias: ['porciones'],
      recomendadas: ['formaMagnesio', 'compuesto', 'mgMagnesio', 'porPorcion', 'absorcion'],
    },
  },
  creatina: {
    titulo: 'Creatina', file: 'suplementos/creatina/index.html', varName: 'productos', nutrimental: true,
    // Abierta el 28-dic-2026: con tabla arriba, sin tabla hasta abajo (decisión de Alan).
    nutriPublicar: true,
    nutriPorcion: 'g', // polvos; una ficha de cápsulas lleva su propia `medida: 'capsulas'` en `nutri`
    descuentos: 'suplementos/creatina/descuentos.json',
    catalogMini: {
      salida: ['suplementos', 'creatina', 'catalog-mini.json'],
      especs: ['tipoCreatina', 'presentacion', 'contenidoGramos', 'grPorPorcion', 'porciones', 'costoPor5g', 'pura'],
    },
    descubrir: {
      terminos: [
        'creatina', 'creatina monohidratada', 'creatina micronizada', 'creapure',
        'creatina en polvo', 'creatina capsulas', 'creatina 300 g', 'creatina hcl',
        'creatina sin sabor',
      ],
      categoriasML: ['MLM438195'],
      dominios: ['MLM-SUPPLEMENTS'],
      clase: {
        atributos: ['MAIN_SUPPLEMENT', 'SUPPLEMENT_CLASS', 'TRADE_NAME', 'LINE'],
        rx: /creatina|creatine/i,
      },
      mapa: {
        NET_WEIGHT: 'contenidoGramos',
        SERVING_WEIGHT: 'grPorPorcion',
        SERVINGS_NUMBER: 'porciones',
        SUPPLEMENT_FORMAT: 'presentacion',
        /* Medido el 30-nov-2026 (14 creatinas): MAIN_SUPPLEMENT 14/14 e INGREDIENTS 12/14 dicen el
           tipo cuando son exactamente «Creatina monohidratada (micronizada)». Si los ingredientes
           son SOLO eso, además es pura; con maltodextrina u otra cosa no entra nada. */
        MAIN_SUPPLEMENT: 'tipoCreatina',
        INGREDIENTS: ['tipoCreatina', 'creatinaPura'],
      },
      /* Aquí `contenidoGramos` es TEXTO ("450 g") y en proteína es el número 450: la misma clave
         con dos formatos en dos páginas, que es justo para lo que existe `tipos`. Va por
         `gramosTexto` y no por `texto` porque la API da «2.27 kg» igual que «300 g», y un bote
         de "2.27 kg" junto a otro de "450 g" no se compara de un vistazo. */
      tipos: { contenidoGramos: 'gramosTexto', grPorPorcion: 'texto', porciones: 'numero', presentacion: 'slug' },
      valores: {
        presentacion: { polvo: 'polvo', capsula: 'capsulas', capsulas: 'capsulas' },
        tipoCreatina: {
          'creatina monohidratada': 'Creatina monohidratada',
          'creatina monohidratada micronizada': 'Creatina monohidratada micronizada',
          'creatina monohidratada y micronizada': 'Creatina monohidratada micronizada',
        },
        creatinaPura: {
          'creatina monohidratada': true, 'creatina monohidratada micronizada': true,
          'creatina monohidratada y micronizada': true,
        },
      },
      // Sin contenido no hay costo por 5 g, que es la columna con la que se compara en esta página.
      obligatorias: ['contenidoGramos'],
      recomendadas: ['tipoCreatina', 'presentacion', 'grPorPorcion', 'porciones', 'pura'],
      firma: ['contenidoGramos'],
    },
  },
  complejo_b: {
    titulo: 'Complejo B', file: 'suplementos/complejo-b/index.html', varName: 'PRODUCTOS', nutrimental: true, nutriPublicar: true,
    descuentos: 'suplementos/complejo-b/descuentos.json',
    descubrir: {
      terminos: [
        'complejo b', 'vitamina b12', 'complejo b12', 'vitaminas del complejo b', 'b complex',
        'metilcobalamina', 'complejo b capsulas', 'vitamina b1 b6 b12',
      ],
      categoriasML: ['MLM438195'],
      dominios: ['MLM-SUPPLEMENTS'],
      clase: {
        atributos: ['MAIN_SUPPLEMENT', 'SUPPLEMENT_CLASS', 'TRADE_NAME', 'LINE'],
        rx: /complejo\s*b|complexo\s*b|vitamina\s*b|b-?\s*complex|cobalamina|b\s*12/i,
      },
      mapa: { SERVINGS_NUMBER: 'porciones' },
      tipos: { porciones: 'numero' },
      obligatorias: ['porciones'],
      recomendadas: ['porPorcion', 'capsulasPorDia', 'b12', 'formaB12'],
    },
  },
  vitamina_d: {
    titulo: 'Vitamina D', file: 'suplementos/vitamina-d/index.html', varName: 'PRODUCTOS', nutrimental: true,
    descuentos: 'suplementos/vitamina-d/descuentos.json',
    descubrir: {
      terminos: [
        'vitamina d3', 'vitamina d', 'vitamina d3 k2', 'vitamina d 5000 ui',
        'vitamina d3 2000 ui', 'vitamina d gotas', 'colecalciferol', 'vitamina d infantil',
      ],
      categoriasML: ['MLM438195'],
      dominios: ['MLM-SUPPLEMENTS'],
      clase: {
        atributos: ['MAIN_SUPPLEMENT', 'SUPPLEMENT_CLASS', 'TRADE_NAME', 'LINE'],
        rx: /vitamina\s*d|vitamin\s*d|colecalciferol|\bd3\b/i,
      },
      mapa: {
        SERVINGS_NUMBER: 'porciones',
        SUPPLEMENT_FORMAT: 'formato',
        IS_VEGAN: 'vegano',
        IS_GLUTEN_FREE: 'sinGluten',
        MIN_RECOMMENDED_AGE: 'edadMinima',
      },
      tipos: {
        porciones: 'numero', formato: 'slug', vegano: 'texto', sinGluten: 'texto',
        edadMinima: 'texto',
      },
      valores: { formato: { capsula: 'cápsula', capsulas: 'cápsula', gotas: 'gotas', tabletas: 'tabletas' } },
      obligatorias: ['porciones'],
      // `ui` y `conK2` salen del texto libre de la etiqueta: a mano.
      recomendadas: ['ui', 'formaVitD', 'formato', 'conK2'],
    },
  },

  // ── Videojuegos ────────────────────────────────────────────────────────────
  videojuegos_consolas: {
    titulo: 'Consolas', file: 'videojuegos/consolas/index.html', varName: 'productos',
    descuentos: 'videojuegos/consolas/descuentos.json',
    catalogMini: {
      salida: ['videojuegos', 'consolas', 'catalog-mini.json'],
      especs: ['generacion', 'tipoConsola', 'almacenamiento', 'lectorDiscos', 'formatoJuegos', 'accesorios', 'condicion'],
    },
    /* Los términos tienen que decir «consola»: buscar «playstation 5» a secas devuelve 71
       videojuegos de cada 77 resultados (medido), porque el catálogo de ML llama igual al juego
       y a la máquina. Con «consola …» el dominio ya sale MLM-GAME_CONSOLES. */
    descubrir: {
      terminos: [
        'consola playstation 5', 'playstation 5 pro', 'consola xbox series x',
        'consola xbox series s', 'consola nintendo switch 2', 'nintendo switch oled',
        'nintendo switch lite', 'steam deck', 'rog ally', 'meta quest 3',
      ],
      categoriasML: ['MLM167860'],
      dominios: ['MLM-GAME_CONSOLES'],
      mapa: {
        CAPACITY: 'almacenamiento',
        CONSOLE_TYPE: 'tipoConsola',
        ACCESSORIES_INCLUDED: 'accesorios',
        /* GAME_FORMATS (5/11, medido el 30-nov-2026) responde dos preguntas de la tarjeta: si
           trae Blu-ray/DVD tiene lector y juega físico y digital; «Digital» a secas, no. */
        GAME_FORMATS: ['lectorDiscos', 'formatoJuegos'],
      },
      tipos: { almacenamiento: 'texto', lectorDiscos: 'contiene', formatoJuegos: 'contiene' },
      contiene: {
        lectorDiscos: { patron: 'blu ray|dvd|fisico|disco', si: 'Sí', no: 'No' },
        formatoJuegos: { patron: 'blu ray|dvd|fisico|disco', si: 'Físico y digital', no: 'Solo digital' },
      },
      valores: {
        tipoConsola: { 'de sobremesa': 'Sobremesa', hibrida: 'Híbrida', portatil: 'Portátil' },
      },
      obligatorias: ['almacenamiento'],
      // `generacion` y `condicion` son editoriales de esta página («9na generación»,
      // «Reacondicionado»): la API no los da así.
      recomendadas: ['tipoConsola', 'generacion', 'lectorDiscos', 'formatoJuegos', 'condicion', 'accesorios'],
      firma: ['almacenamiento', 'tipoConsola'],
    },
  },
  videojuegos_controles: {
    titulo: 'Controles', file: 'videojuegos/controles/index.html', varName: 'productos',
    descuentos: 'videojuegos/controles/descuentos.json',
    descubrir: {
      terminos: [
        'control playstation 5', 'control dualsense', 'control xbox series x',
        'control xbox inalambrico', 'control pro nintendo switch', 'joy con nintendo switch 2',
        'control para pc', 'gamepad inalambrico', 'control retro usb',
      ],
      // MLM455266 es «Gamepads y Joysticks» de PS5, la única subcategoría de controles cuyo
      // ranking responde; su ranking trae controles de varias marcas.
      categoriasML: ['MLM455266'],
      // Las fundas y los cargadores de control tienen dominio propio: fuera.
      dominios: ['MLM-GAMEPADS_AND_JOYSTICKS'],
      mapa: {
        COMPATIBLE_DEVICES: 'dispositivosCompatibles',
        IS_WIRELESS: 'inalambrico',
        WITH_VIBRATION: 'vibracion',
        WITH_MOVEMENT_SENSOR: 'sensorMovimiento',
        WITH_LIGHT_BAR: 'barraLuz',
        POWER_SUPPLY_TYPES: 'alimentacion',
      },
      tipos: {
        inalambrico: 'texto', vibracion: 'texto', sensorMovimiento: 'texto',
        barraLuz: 'texto', alimentacion: 'texto',
      },
      obligatorias: ['dispositivosCompatibles'],
      recomendadas: ['inalambrico', 'vibracion', 'sensorMovimiento', 'barraLuz', 'alimentacion', 'condicion'],
      firma: ['dispositivosCompatibles'],
    },
  },
  /* Teclados y mouse gamer (26-dic-2026): UNA página con filtro de tipo (decisión de Alan), así
     que tres dominios de ML caben aquí y cada tarjeta enseña solo las características de su tipo.
     Medido ese día: 747 catálogos activos entre los tres dominios; MLM418451 (Teclados Físicos)
     y MLM1714 (Mouse) son las categorías cuyo ranking responde. Los mousepads tienen dominio
     propio (MLM-MOUSE_PADS) y quedan fuera por el filtro de dominio. */
  videojuegos_teclados_mouse: {
    titulo: 'Teclados y mouse gamer', file: 'videojuegos/teclados-mouse/index.html', varName: 'productos',
    descubrir: {
      terminos: [
        'teclado gamer mecanico', 'teclado gamer inalambrico', 'teclado mecanico 60', 'teclado mecanico 75',
        'mouse gamer', 'mouse gamer inalambrico', 'mouse logitech g', 'mouse razer',
        'kit teclado y mouse gamer', 'teclado redragon', 'teclado aula', 'mouse attack shark',
      ],
      categoriasML: ['MLM418451', 'MLM1714'],
      dominios: ['MLM-PC_KEYBOARDS', 'MLM-COMPUTER_MICE', 'MLM-KEYBOARD_AND_MOUSE_KITS'],
      /* Las claves de teclado y de mouse no se pisan entre sí (salvo color, conexión e
         inalámbrico, que significan lo mismo en los dos), así que un solo mapa sirve para los
         tres dominios: cada ficha se queda con las que su tipo trae. */
      mapa: {
        KEYBOARD_COLOR: 'color', COLOR: 'color',
        IS_WIRELESS: 'inalambrico', WITH_BLUETOOTH: 'bluetooth', CONNECTIVITY: 'conectividad',
        WITH_RETROILLUMINATION: 'retroiluminacion', BACKLIGHTING_COLOR: 'colorRetro',
        KEYBOARD_SIZE: 'tamano', WITH_NUMERIC_PAD: 'padNumerico',
        LANGUAGE: 'idioma', WITH_ANTI_GHOST_KEYS: 'antiGhost',
        SENSOR_RESOLUTION: 'dpi', SENSOR_TYPE: 'sensor', BUTTONS_NUMBER: 'botones',
        HAND_ORIENTATION: 'mano', WEIGHT: 'peso', WITH_LIGHTS: 'luces',
      },
      tipos: {
        inalambrico: 'texto', bluetooth: 'texto', retroiluminacion: 'texto', padNumerico: 'texto',
        antiGhost: 'texto', luces: 'texto', dpi: 'numero', botones: 'numero', peso: 'gramos',
      },
      /* `tamano` es filtro de la página: lo que ML llame de otra forma se queda vacío. */
      valores: {
        tamano: { 'full size': 'Completo', 'tamano completo': 'Completo', '100%': 'Completo', '96%': '96%',
          'tkl': 'TKL', '80%': 'TKL', '75%': '75%', '65%': '65%', '60%': '60%', '40%': '40%' },
      },
      rangos: { dpi: [400, 50000], botones: [2, 30], peso: [20, 2000] },
      obligatorias: [],
      recomendadas: ['inalambrico', 'retroiluminacion', 'tamano', 'dpi', 'botones', 'peso'],
    },
  },
  videojuegos_juegos: {
    titulo: 'Juegos', file: 'videojuegos/juegos/index.html', varName: 'productos',
    descuentos: 'videojuegos/juegos/descuentos.json',
    catalogMini: {
      salida: ['videojuegos', 'juegos', 'catalog-mini.json'],
      especs: ['plataforma', 'formato', 'desarrollador', 'anio', 'genero', 'multijugador'],
    },
    descubrir: {
      terminos: [
        'juego ps5', 'juego ps4', 'juego nintendo switch 2', 'juego nintendo switch',
        'juego xbox series x', 'ea sports fc 26', 'call of duty', 'mario kart world',
        'pokemon switch', 'gran turismo', 'minecraft', 'the legend of zelda',
      ],
      categoriasML: ['MLM151595'],
      dominios: ['MLM-VIDEO_GAMES'],
      mapa: {
        CONSOLE_VERSION: 'plataforma',
        FORMAT: 'formato',
        GENRES: 'genero',
        DEVELOPERS: 'desarrollador',
        RELEASE_YEAR: 'anio',
        IS_MULTIPLAYER: 'multijugador',
      },
      tipos: { anio: 'texto', multijugador: 'texto' },
      /* `plataforma` es el filtro de la página y usa los nombres cortos de la casa. Lo que la API
         llame de otra forma se queda vacío y se elige a mano: meter «Xbox 360» donde el filtro
         espera «Xbox Series X|S» escondería el juego de su propia lista. */
      valores: {
        plataforma: {
          'playstation 5': 'PS5', 'playstation 4': 'PS4',
          'switch': 'Nintendo Switch', 'nintendo switch': 'Nintendo Switch',
          'switch 2': 'Switch 2', 'nintendo switch 2': 'Switch 2',
          'xbox one': 'Xbox One',
          'xbox series x': 'Xbox Series X|S', 'xbox series s': 'Xbox Series X|S',
          'xbox series x s': 'Xbox Series X|S', 'pc': 'PC',
        },
        formato: { fisico: 'Físico', digital: 'Digital' },
      },
      obligatorias: ['formato'],
      recomendadas: ['plataforma', 'genero', 'anio', 'desarrollador', 'multijugador'],
      // Sin `firma`: la «marca» de un juego es la editorial, y Nintendo+Switch marcaría como
      // duplicado cada juego de Nintendo contra el primero que haya en la base.
    },
  },

  // ── Tecnología ─────────────────────────────────────────────────────────────
  tecnologia_bocinas: {
    titulo: 'Bocinas inteligentes', file: 'tecnologia/bocinas/index.html', varName: 'productos',
    descuentos: 'tecnologia/bocinas/descuentos.json',
    catalogMini: {
      salida: ['tecnologia', 'bocinas', 'catalog-mini.json'],
      especs: ['modelo', 'asistentes', 'potencia', 'alimentacion', 'sistemas', 'pantallaTactil', 'camara'],
    },
    descubrir: {
      terminos: [
        'bocina inteligente', 'bocina con alexa', 'echo dot', 'echo show', 'echo pop',
        'google nest audio', 'nest mini', 'nest hub', 'homepod mini',
        'bocina con google assistant',
      ],
      // MLM187752 «Asistentes Virtuales». MLM2868 «Bocinas» es el de bocinas normales, que no
      // son de esta página.
      categoriasML: ['MLM187752'],
      dominios: ['MLM-SMART_SPEAKERS'],
      mapa: {
        MODEL: 'modelo',
        VIRTUAL_ASSISTANTS: 'asistentes',
        POWER: 'potencia',
        POWER_SUPPLY_TYPES: 'alimentacion',
        WITH_TOUCHSCREEN: 'pantallaTactil',
        WITH_CAMERA: 'camara',
        OPERATIVE_SYSTEMS_COMPATIBILITY: 'sistemas',
      },
      tipos: { potencia: 'wattsTexto', pantallaTactil: 'texto', camara: 'texto' },
      obligatorias: ['modelo'],
      recomendadas: ['asistentes', 'potencia', 'alimentacion', 'pantallaTactil', 'camara', 'sistemas'],
      firma: ['modelo'],
    },
  },
  tecnologia_audifonos: {
    titulo: 'Audífonos', file: 'tecnologia/audifonos/index.html', varName: 'productos',
    descuentos: 'tecnologia/audifonos/descuentos.json',
    catalogMini: {
      salida: ['tecnologia', 'audifonos', 'catalog-mini.json'],
      especs: ['formato', 'inalambrico', 'microfono', 'cancelacionRuido', 'bateria', 'manosLibres', 'cargaInalambrica'],
    },
    descubrir: {
      terminos: [
        'audifonos inalambricos', 'audifonos bluetooth', 'audifonos in ear', 'audifonos diadema',
        'audifonos con cancelacion de ruido', 'airpods', 'audifonos deportivos',
        'audifonos gamer', 'audifonos true wireless', 'audifonos over ear',
      ],
      categoriasML: ['MLM7533'],
      dominios: ['MLM-HEADPHONES'],
      mapa: {
        HEADPHONE_FORMAT: 'formato',
        IS_WIRELESS: 'inalambrico',
        WITH_MICROPHONE: 'microfono',
        HEADPHONE_MAX_BATTERY_LIFE: 'bateria',
        WITH_HANDS_FREE_MODE: 'manosLibres',
        WITH_WIRELESS_CHARGING: 'cargaInalambrica',
        WITH_NOISE_CANCELLING: 'cancelacionRuido',
      },
      tipos: {
        inalambrico: 'texto', microfono: 'texto', bateria: 'texto', manosLibres: 'texto',
        cargaInalambrica: 'texto', cancelacionRuido: 'texto',
      },
      /* `formato` es el filtro de esta página. «Diadema» y «Clip-ear» se quedan FUERA de la
         tabla a propósito: diadema no dice si es on-ear o over-ear, y adivinarlo pondría el
         producto en el tramo equivocado del filtro. Se llena a mano al publicar. */
      valores: {
        formato: {
          'in ear': 'In-ear', 'in ear style': 'In-ear', 'on ear': 'On-ear',
          'over ear': 'Over-ear', headset: 'Headset', neckband: 'Neckband',
        },
      },
      obligatorias: ['formato'],
      recomendadas: ['inalambrico', 'microfono', 'bateria', 'manosLibres', 'cargaInalambrica', 'cancelacionRuido'],
    },
  },
  tecnologia_smartwatches: {
    titulo: 'Smartwatches', file: 'tecnologia/smartwatches/index.html', varName: 'productos',
    descuentos: 'tecnologia/smartwatches/descuentos.json',
    catalogMini: {
      salida: ['tecnologia', 'smartwatches', 'catalog-mini.json'],
      especs: ['pantalla', 'gps', 'bateria', 'nfc', 'compatibilidad', 'tieneIA'],
    },
    descubrir: {
      terminos: [
        'smartwatch', 'reloj inteligente', 'apple watch', 'galaxy watch', 'amazfit',
        'smartwatch deportivo', 'reloj inteligente con gps', 'huawei watch', 'garmin',
        'smartwatch amoled', 'smartwatch con llamadas',
      ],
      categoriasML: ['MLM126793'],
      // Las correas y los protectores tienen dominio propio: fuera.
      dominios: ['MLM-SMARTWATCHES'],
      mapa: {
        SMARTWATCH_COMPATIBLE_OS: 'compatibilidad',
        DISPLAY_SIZE: 'pantalla',
        BATTERY_LIFE: 'bateria',
        WITH_GPS: 'gps',
        WITH_NFC: 'nfc',
      },
      // `pantalla` como texto ('1.85 "'), que es como está en esta base.
      tipos: { pantalla: 'texto', bateria: 'texto', gps: 'texto', nfc: 'texto' },
      valores: {
        compatibilidad: {
          'android ios': 'Android e iOS', 'ios android': 'Android e iOS',
          android: 'Android', ios: 'iOS',
        },
      },
      obligatorias: ['pantalla'],
      recomendadas: ['compatibilidad', 'bateria', 'gps', 'nfc', 'tieneIA'],
    },
  },
  tecnologia_tablets: {
    titulo: 'Tablets', file: 'tecnologia/tablets/index.html', varName: 'familias',
    // Modelo de familias (como /celulares/android/): una tarjeta por modelo con variantes
    // (capacidad·color) dentro; el precio se escribe en la variante por su linkML. El iPad Air
    // M4 tiene 4 variantes comprables; las demás tablets son familias de una sola variante.
    tipo: 'familias',
    /* UNA TARJETA = UN CATÁLOGO (dic-2026). A diferencia de celulares, aquí la familia no es una
       ficha editorial del modelo: 33 de las 34 que hay son familias de UNA variante y su `nombre`
       es el del anuncio tal cual. Exigir que la familia existiera antes de publicar dejaba el alta
       bloqueada —las 23 tablets de la bandeja salían «su modelo todavía no tiene familia en la
       página» y no entraba ninguna—, así que con esta bandera la familia se CREA con el producto
       (`altaFamiliaProducto` de `_familias-alta.js`), que es lo que ya hacía el alta de HONOR. */
    familiaPorProducto: true,
    descuentos: 'tecnologia/tablets/descuentos.json',
    catalogMini: {
      salida: ['tecnologia', 'tablets', 'catalog-mini.json'],
      especs: ['pantalla', 'almacenamiento', 'ram', 'so', 'procesador', 'bateria', 'color'],
    },
    descubrir: {
      terminos: [
        'tablet', 'tableta', 'ipad', 'galaxy tab', 'lenovo tab', 'huawei matepad',
        'tablet android', 'tablet con teclado', 'tablet 11 pulgadas', 'xiaomi pad',
        'tablet para niños', 'tablet con lapiz',
      ],
      // Computación > Tablets y Accesorios > Tablets (confirmada el 31-dic-2026 en /categories).
      categoriasML: ['MLM82070'],
      dominios: ['MLM-TABLETS'],
      mapa: {
        OS_NAME: 'so',
        DISPLAY_SIZE: 'pantalla',
        RAM_MEMORY_MODULE_TOTAL_CAPACITY: 'ram',
        INTERNAL_MEMORY: 'almacenamiento',
        BATTERY_CAPACITY: 'bateria',
        PROCESSORS: 'procesador',
        COLOR: 'color',
        MAX_SCREEN_RESOLUTION: 'resolucionPantalla',
        WITH_FACIAL_UNLOCK: 'desbloqueoFacial',
        TABLET_REAR_CAMERAS_RESOLUTIONS: 'camaraTrasera',
        REAR_CAMERAS_RESOLUTION: 'camaraTrasera',
        FRONT_CAMERAS_RESOLUTION: 'camaraFrontal',
        ACCESSORIES_INCLUDED: 'accesorios',
      },
      // `pantalla` como texto ('11 "'), igual que en el resto de la base. Las opciones de variante
      // (capacidad, color, tamaño) salen de los `pickers` del catálogo → `_opcCapacidad` /
      // `_opcColor` / `_opcPantalla`, que escribe el alta/enriquecimiento, no este mapa.
      tipos: {
        pantalla: 'texto', ram: 'texto', almacenamiento: 'gbTexto', bateria: 'texto', procesador: 'texto', so: 'texto',
        color: 'texto', resolucionPantalla: 'texto', desbloqueoFacial: 'texto', camaraTrasera: 'texto', camaraFrontal: 'texto', accesorios: 'texto',
      },
      valores: {
        so: { android: 'Android', ipados: 'iPadOS', ios: 'iPadOS', harmonyos: 'HarmonyOS', windows: 'Windows' },
      },
      /* ML intercambia estas dos casillas en algunas fichas: el Galaxy Z Flip8 «Crema» anuncia
         «Memoria interna 12 GB / Memoria RAM 512 GB». `rangos` no lo ve, porque cada número por
         separado es creíble y lo imposible es el orden; y al revés no se sabe cuál es cuál, así
         que no se corrige ninguna: se van las dos y la ficha sale en rojo en el Centro. */
      noMayorQue: { ram: 'almacenamiento' },
      obligatorias: ['pantalla'],
      recomendadas: ['so', 'ram', 'almacenamiento', 'bateria', 'marca', 'color'],
    },
  },
  tecnologia_lentes: {
    titulo: 'Lentes inteligentes', file: 'tecnologia/lentes-inteligentes/index.html', varName: 'productos',
    descuentos: 'tecnologia/lentes-inteligentes/descuentos.json',
    catalogMini: {
      salida: ['tecnologia', 'lentes-inteligentes', 'catalog-mini.json'],
      especs: ['armazon', 'forma', 'micas', 'intercambiables', 'compatibilidad', 'camara', 'familia', 'generacion', 'video', 'bateria', 'bateriaEstuche', 'peso', 'agua'],
    },
    /* La categoría donde la API da menos: MLM459592 «Lentes Inteligentes» NO tiene ranking
       (404), así que aquí solo hay búsqueda, y de 150 resultados salen ~17 activos, casi todos
       genéricos. Los Ray-Ban Meta y Oakley Meta que esta página cura se siguen dando de alta a
       mano; esto sirve para ver si aparece algo nuevo. */
    descubrir: {
      terminos: [
        'lentes inteligentes', 'ray ban meta', 'gafas inteligentes', 'lentes con camara',
        'lentes inteligentes con ia', 'meta ray ban display', 'oakley meta', 'lentes bluetooth',
      ],
      categoriasML: [],
      dominios: ['MLM-SMART_GLASSES'],
      mapa: {
        FRAME_SHAPE: 'forma',
        COMPATIBLE_OPERATING_SYSTEM: 'compatibilidad',
        WITH_INTERCHANGEABLE_LENSES: 'intercambiables',
        FRAME_MATERIAL: 'armazon',
        // LENS_TREATMENT (3/11, medido el 30-nov-2026): «Clásica», «Degradé», «Transitions®».
        LENS_TREATMENT: 'micas',
      },
      tipos: { intercambiables: 'texto' },
      /* Medido sobre los 53 catálogos publicados (30-nov-2026): la API habla el idioma de cada
         vendedor, así que el mismo dato llega en diez redacciones. Con el vocabulario corto de
         antes se descartaban 35 valores que SÍ teníamos —«iOS/Android» no casaba con
         'android ios', «Cuadrado» no casaba con 'cuadrada', «Transiciones» no casaba con
         'transitions'— y las tarjetas salían en «Sin dato» teniendo el dato en la mano.
         Lo ambiguo se sigue dejando fuera: «Cuadrado/Rectangular» no se decide por el sitio. */
      valores: {
        forma: {
          rectangular: 'Rectangular', 'rectangular wayfarer': 'Rectangular',
          cuadrada: 'Cuadrada', cuadrado: 'Cuadrada',
          redonda: 'Redonda', redondo: 'Redonda',
          ovalada: 'Ovalada', ovalado: 'Ovalada',
          // Envolventes: las de realidad aumentada (VITURE Luma) y las deportivas (Oakley Vanguard).
          wraparound: 'Envolvente', envolvente: 'Envolvente', deportivo: 'Envolvente', deportiva: 'Envolvente',
        },
        /* Casi todas son compatibles con los dos sistemas y cada ficha lo escribe distinto.
           «Bluetooth» y «Genérica» no dicen el sistema operativo: se quedan fuera a propósito. */
        compatibilidad: {
          'android ios': 'Android e iOS', 'ios android': 'Android e iOS',
          'apple android ios': 'Android e iOS', 'android y apple': 'Android e iOS',
          'android e ios': 'Android e iOS', 'ios y android': 'Android e iOS',
          'compatible con los sistemas android y apple': 'Android e iOS',
          'bluetooth compatible ios y android': 'Android e iOS',
          'ios 14 4 o superior y android 10 0 o superior': 'Android e iOS',
          android: 'Solo Android', ios: 'Solo iOS',
        },
        // El vocabulario que ya enseña la página; la API mezcla español e inglés («Plastic»).
        armazon: {
          plastico: 'Plástico', plastic: 'Plástico', inyectado: 'Inyectado', tr90: 'TR90', abs: 'ABS',
          'propionato inyectado': 'Propionato (Inyectado)', propionato: 'Propionato (Inyectado)',
          policarbonato: 'Policarbonato', polycarbonate: 'Policarbonato', pc: 'Policarbonato',
          'pc abs': 'PC+ABS', 'tr90 abs': 'TR90+ABS',
          // O Matter es el nylon propio de Oakley; se nombra así en sus fichas.
          'o matter': 'O Matter (Oakley)',
        },
        /* «Protector UV» lo cumple cualquier lente de sol y no distingue nada; «G15 VERDE» es un
           color, no un tratamiento; «Prizm» es el tinte de Oakley y va por su cuenta. Fuera los tres. */
        micas: {
          clasica: 'Clásicas', clasicas: 'Clásicas', degrade: 'Degradadas', degradadas: 'Degradadas',
          transitions: 'Transitions (fotocromáticas)', fotocromaticas: 'Transitions (fotocromáticas)',
          transiciones: 'Transitions (fotocromáticas)', 'cambio de color': 'Transitions (fotocromáticas)',
          'color solido transitions': 'Transitions (fotocromáticas)',
          espejadas: 'Espejadas', espejada: 'Espejadas', 'espejada degradada': 'Espejadas',
          'filtro de luz azul': 'Filtro de luz azul', 'filtro de luz azul violeta': 'Filtro de luz azul',
          'proteccion luz azul': 'Filtro de luz azul',
          'polarizado lineal': 'Polarizadas', 'polarizado uv400': 'Polarizadas',
          polarizado: 'Polarizadas', polarizada: 'Polarizadas', polarizadas: 'Polarizadas',
        },
      },
      // Nada bloquea: lo que define a estos lentes en la página (familia, generación, micas) es
      // editorial y la API no lo da. El candado de verdad lo pone el enlace al publicar.
      obligatorias: [],
      recomendadas: ['familia', 'generacion', 'forma', 'micas', 'compatibilidad', 'armazon', 'intercambiables'],
    },
  },

  // ── Entretenimiento ────────────────────────────────────────────────────────
  streaming: {
    titulo: 'Streaming', file: 'entretenimiento/streaming/index.html', varName: 'productos',
    descuentos: 'entretenimiento/streaming/descuentos.json',
    descubrir: {
      terminos: [
        'fire tv stick', 'fire tv stick 4k', 'fire tv cube', 'chromecast google tv',
        'apple tv 4k', 'roku streaming stick', 'roku express', 'tv box android',
        'mi tv stick', 'reproductor de streaming',
      ],
      categoriasML: ['MLM126075'],
      /* Buscar «roku» trae 20 controles remotos de cada 61 resultados: los controles son
         MLM-TV_REMOTE_CONTROLS y las fundas otro dominio, así que este filtro es el que deja
         solo reproductores. */
      dominios: ['MLM-STREAMING_MEDIA_DEVICES'],
      mapa: {
        DEVICE_FORMAT: 'formato',
        MAX_VIDEO_RESOLUTION: 'resolucion',
        INTEGRATED_VOICE_ASSISTANTS: 'asistente',
        // INTERNAL_STORAGE_CAPACITY no existe en este dominio, pero STORAGE_CAPACITY sí (9/13,
        // medido el 30-nov-2026), en el mismo formato que la página («16 GB»).
        STORAGE_CAPACITY: 'almacenamiento',
      },
      valores: {
        formato: { stick: 'Stick', 'tv box': 'TV Box', 'pendant box': 'Pendant Box' },
        resolucion: {
          '4k': '4K', 'full hd': 'Full HD', hd: 'HD', '8k': '8K', 'hd 720p': 'HD',
          'full hd 1080p': 'Full HD', '4k ultra hd': '4K',
        },
        // El filtro de la página conoce Roku, Google, Alexa y Multi; la API dice «Google Assistant».
        asistente: { 'google assistant': 'Google', google: 'Google', alexa: 'Alexa', roku: 'Roku' },
      },
      obligatorias: ['formato'],
      recomendadas: ['resolucion', 'almacenamiento', 'asistente'],
    },
  },
  televisiones: {
    titulo: 'Televisiones', file: 'entretenimiento/televisiones/index.html', varName: 'productos',
    descuentos: 'entretenimiento/televisiones/descuentos.json',
    /* Las especs de televisiones son campos del propio producto, no un objeto `especs`;
       generar-catalog-mini.js las busca en los dos lugares. */
    catalogMini: {
      salida: ['entretenimiento', 'televisiones', 'catalog-mini.json'],
      especs: ['pulgadas', 'resolucion', 'panel', 'so', 'hdmi', 'hdr', 'bluetooth'],
    },
    /* La categoría con mejor cobertura de toda la API: sobre 140 catálogos activos, pulgadas 138,
       smart 127, resolución 116, panel 112, HDR 102, Wi-Fi 93, sistema operativo 89. */
    descubrir: {
      terminos: [
        'smart tv 32 pulgadas', 'smart tv 43 pulgadas', 'smart tv 50 pulgadas',
        'smart tv 55 pulgadas', 'smart tv 65 pulgadas', 'smart tv 75 pulgadas',
        'tv qled', 'tv oled', 'tv mini led', 'pantalla 4k', 'smart tv google tv',
        'smart tv roku', 'smart tv 8k',
      ],
      categoriasML: ['MLM1002'],
      dominios: ['MLM-TELEVISIONS'],
      especsPlanas: true,
      mapa: {
        DISPLAY_SIZE: 'pulgadas',
        RESOLUTION_TYPE: 'resolucion',
        DISPLAY_TYPE: 'panel',
        OPERATIVE_SYSTEM: 'so',
        ALPHANUMERIC_MODEL: 'modelo',
        HDMI_PORTS_NUMBER: 'hdmi',
        USB_PORTS_NUMBER: 'usb',
        SPEAKERS_NUMBER: 'bocinas',
        DISPLAY_REFRESH_RATE: 'hz',
        WITH_HDR: 'hdr',
        WITH_BLUETOOTH: 'bluetooth',
        IS_CURVED: 'curva',
        IS_SMART: 'smart',
        WITH_WI_FI: 'wifi',
      },
      tipos: {
        pulgadas: 'numero', hdmi: 'numero', usb: 'numero', bocinas: 'numero', hz: 'numero',
        hdr: 'bool', bluetooth: 'bool', curva: 'bool', smart: 'bool', wifi: 'bool',
      },
      // Los tres filtros de la página, con el vocabulario de la casa.
      valores: {
        resolucion: {
          '4k': '4K', '4k uhd': '4K', uhd: '4K', 'smart 4k': '4K',
          'full hd': 'Full HD', hd: 'HD', '8k': '8K',
          // Medido el 30-nov-2026 sobre la API, la base y la bandeja: formas que se perdían.
          '4k ultra hd': '4K', fhd: 'Full HD', '1366x768': 'HD',
        },
        panel: {
          led: 'LED', dled: 'DLED', qled: 'QLED', oled: 'OLED', lcd: 'LCD', uled: 'ULED',
          qned: 'QNED', 'mini led': 'Mini-LED', 'neo qled 4k': 'QLED', 'lcd led': 'LED',
          'qd mini led': 'Mini-LED', 'oled evo': 'OLED', '4k nanocell': 'NanoCell',
          // «UHD», «4K» y «Crystal UHD» son resoluciones o nombres comerciales, no paneles: fuera.
        },
        so: {
          'google tv': 'Google TV', google: 'Google TV', tizen: 'Tizen',
          'android tv': 'Android TV', android: 'Android TV', vidaa: 'Vidaa',
          'roku tv': 'Roku TV', 'roku os': 'Roku OS', roku: 'Roku TV',
          'fire tv': 'Fire TV', webos: 'webOS',
          'webos 25': 'webOS', 'webos 26': 'webOS', 'android nougat': 'Android TV',
          'android pie': 'Android TV', '1 ui tizentm': 'Tizen', 'titan os': 'Titan OS',
          // «SMART» no es un sistema operativo: fuera.
        },
      },
      obligatorias: ['pulgadas'],
      recomendadas: ['resolucion', 'panel', 'so', 'hdmi', 'usb', 'hdr', 'bluetooth', 'hz'],
      firma: ['pulgadas', 'resolucion', 'panel'],
    },
  },

  // ── Bicis ──────────────────────────────────────────────────────────────────
  // El hub /bicis/ y las páginas dedicadas /bicicletas/… muestran las MISMAS listas:
  // las dedicadas van como espejo (principal:false) para no contar dos veces el producto.
  bicis: {
    titulo: 'Bicis eléctricas', file: 'bicis/index.html', varName: 'ELECTRICAS',
    descuentos: 'bicis/descuentos.json',
    /* Lo lee la guía /guias/bicis/bicicletas-electricas-por-presupuesto/ para sus precios vivos. */
    catalogMini: {
      salida: ['bicicletas', 'bici-electricas', 'catalog-mini.json'],
      especs: ['motor', 'velocidad', 'batAh', 'voltaje', 'batTipo', 'peso', 'rueda', 'plegable', 'removible', 'cargaMax'],
    },
    descubrir: {
      terminos: [
        'bicicleta electrica', 'bici electrica plegable', 'bicicleta electrica de montaña',
        'bicicleta electrica urbana', 'e-bike', 'bicicleta electrica 500w',
        'bicicleta electrica adulto', 'bicicleta electrica con acelerador',
      ],
      categoriasML: ['MLM123977'],
      dominios: ['MLM-ELECTRIC_BICYCLES'],
      mapa: {
        POWER: 'motor',
        MAX_SPEED: 'velocidad',
        BATTERY_CAPACITY: 'batAh',
        BATTERY_VOLTAGE: 'voltaje',
        BATTERY_TYPE: 'batTipo',
        IS_FOLDABLE: 'plegable',
        WHEEL_SIZE: 'rueda',
        WEIGHT: 'peso',
        MAX_WEIGHT_SUPPORTED: 'cargaMax',
        WITH_LIGHTS: 'luces',
        WITH_REMOVABLE_BATTERY: 'removible',
      },
      tipos: {
        motor: 'wattsTexto', velocidad: 'texto', batAh: 'numero', voltaje: 'texto',
        plegable: 'texto', rueda: 'rodada', peso: 'texto', cargaMax: 'texto',
        luces: 'texto', removible: 'texto',
      },
      /* La tarjeta llama distinto a tres datos de la base: { clave de la tarjeta: de la base }. */
      enPagina: { motorStr: 'motor', batV: 'voltaje', batRemovible: 'removible' },
      /* Medido el 30-nov-2026 (13 eléctricas): hay «1 W», «1 km/h», «127V» y «907 g» de vendedor.
         Fuera de rango no se escribe (las claves de la tarjeta también, para el sync). */
      rangos: {
        motor: [100, 3000], motorStr: [100, 3000], velocidad: [10, 80], voltaje: [12, 96],
        batV: [12, 96], batAh: [2, 60], peso: [8, 80], cargaMax: [50, 250],
      },
      valores: {
        batTipo: { 'ion de litio': 'Li-ion', litio: 'Li-ion', 'plomo acido': 'Plomo-ácido' },
      },
      obligatorias: ['motor'],
      /* `autonomia` NO se mapea aunque la API tenga ELECTRIC_BICYCLE_AUTONOMY: ahí viene en HORAS
         («40 h») y esta página la enseña en KILÓMETROS. Convertirla sería inventarse la
         velocidad media, así que se escribe a mano. `tipo` (urbana/plegable/montaña) también. */
      recomendadas: ['tipo', 'velocidad', 'voltaje', 'batAh', 'batTipo', 'plegable', 'rueda', 'peso', 'cargaMax', 'autonomia'],
      firma: ['motor', 'batAh'],
    },
  },
  bicisElectricasDed: {
    datos: 'bicis', titulo: 'Bicis eléctricas (página dedicada)', principal: false,
    file: 'bicicletas/bici-electricas/index.html', varName: 'ELECTRICAS',
  },
  bicisMontana: {
    titulo: 'Bicis de montaña', file: 'bicis/index.html', varName: 'MONTANA',
    descuentos: 'bicis/descuentos.json',
    /* Lo lee la guía /guias/bicis/bicicletas-montana-menos-10000/ para sus precios vivos. */
    catalogMini: {
      salida: ['bicicletas', 'bici-montana', 'catalog-mini.json'],
      especs: ['rodada', 'velocidades', 'suspension', 'frenos', 'peso', 'cargaMax'],
    },
    /* Montaña y gravel/ruta comparten el dominio MLM-BICYCLES, así que lo único que las separa
       es el atributo BICYCLE_TYPE («Mountain bike» / «De ruta»). Sin ese filtro, buscar
       «bicicleta de montaña» y «bicicleta de ruta» llenaría las dos bandejas con lo mismo. */
    descubrir: {
      terminos: [
        'bicicleta de montaña', 'bicicleta mtb', 'bicicleta montaña rodada 29',
        'bicicleta mtb doble suspension', 'bicicleta rodada 27.5', 'bicicleta montaña aluminio',
        'mtb 29', 'bicicleta montaña shimano',
      ],
      categoriasML: ['MLM62091'],
      dominios: ['MLM-BICYCLES'],
      clase: { atributos: ['BICYCLE_TYPE', 'LINE', 'MODEL'], rx: /mountain|monta[nñ]a|mtb/i },
      mapa: {
        WHEEL_SIZE: ['rodada', 'rueda'],
        SPEEDS_NUMBER: 'velocidades',
        SUSPENSION_TYPES: 'suspension',
        FRONT_BRAKE_TYPE: 'frenos',
        WEIGHT: 'peso',
        MAX_WEIGHT_SUPPORTED: 'cargaMax',
      },
      tipos: {
        // «26» de la API → '26"' de la página (y «700» → '700c').
        rodada: 'rodada', rueda: 'rodada', velocidades: 'texto', peso: 'texto', cargaMax: 'texto',
      },
      /* Las tarjetas traen `peso: 0` y `cargaMax: 0` como «sin dato»: con el rango, el sync los
         trata como hueco y un valor imposible de la API no entra. */
      rangos: { peso: [5, 40], cargaMax: [50, 250] },
      valores: {
        suspension: { delantera: 'Delantera', 'delantera trasera': 'Doble' },
        frenos: {
          'disco hidraulico': 'Disco hidráulico', 'freno hidraulico': 'Disco hidráulico',
          'disco mecanico': 'Disco mecánico', 'v brakes': 'V-brake', 'v brake': 'V-brake',
          'freno de disco': 'Disco', discos: 'Disco', herradura: 'Herradura',
        },
      },
      obligatorias: ['rodada'],
      recomendadas: ['tipo', 'velocidades', 'suspension', 'frenos', 'peso', 'cargaMax'],
      firma: ['rodada', 'velocidades'],
    },
  },
  bicisMontanaDed: {
    datos: 'bicisMontana', titulo: 'Bicis de montaña (página dedicada)', principal: false,
    file: 'bicicletas/bici-montana/index.html', varName: 'MONTANA',
  },
  bicisGravelRuta: {
    titulo: 'Bicis gravel y ruta', file: 'bicis/index.html', varName: 'GRAVELRUTA',
    descuentos: 'bicis/descuentos.json',
    /* Lo lee la guía /guias/bicis/mejores-bicicletas-de-ruta/ para sus precios vivos. */
    catalogMini: {
      salida: ['bicicletas', 'bici-ruta', 'catalog-mini.json'],
      especs: ['rodada', 'velocidades', 'frenos', 'peso', 'cargaMax'],
    },
    descubrir: {
      terminos: [
        'bicicleta de ruta', 'bicicleta gravel', 'bicicleta ruta carbono',
        'bicicleta ruta aluminio', 'bici gravel 700', 'bicicleta ruta shimano',
        'bicicleta de ruta 22 velocidades',
      ],
      categoriasML: ['MLM62091'],
      dominios: ['MLM-BICYCLES'],
      clase: { atributos: ['BICYCLE_TYPE', 'LINE', 'MODEL'], rx: /ruta|gravel|road|fixie/i },
      mapa: {
        WHEEL_SIZE: ['rodada', 'rueda'],
        SPEEDS_NUMBER: 'velocidades',
        SUSPENSION_TYPES: 'suspension',
        FRONT_BRAKE_TYPE: 'frenos',
        WEIGHT: 'peso',
        MAX_WEIGHT_SUPPORTED: 'cargaMax',
      },
      tipos: {
        // «26» de la API → '26"' de la página (y «700» → '700c').
        rodada: 'rodada', rueda: 'rodada', velocidades: 'texto', peso: 'texto', cargaMax: 'texto',
      },
      /* Las tarjetas traen `peso: 0` y `cargaMax: 0` como «sin dato»: con el rango, el sync los
         trata como hueco y un valor imposible de la API no entra. */
      rangos: { peso: [5, 40], cargaMax: [50, 250] },
      valores: {
        suspension: { delantera: 'Delantera', 'delantera trasera': 'Doble' },
        frenos: {
          'disco hidraulico': 'Disco hidráulico', 'freno hidraulico': 'Disco hidráulico',
          'disco mecanico': 'Disco mecánico', 'v brakes': 'V-brake', 'v brake': 'V-brake',
          'freno de disco': 'Disco', discos: 'Disco', herradura: 'Herradura',
        },
      },
      obligatorias: ['rodada'],
      // `tipo` dice si es gravel o ruta, y eso lo decide quien publica: la API dice «De ruta» a
      // las dos.
      recomendadas: ['tipo', 'velocidades', 'suspension', 'frenos', 'peso', 'cargaMax'],
      firma: ['rodada', 'velocidades'],
    },
  },
  /* 23-dic-2026: la página de gravel/ruta que ENLAZA el hub es /bicicletas/bici-ruta/, no
     /bicicletas/bici-gravel/ (que desde el 24-dic-2026 solo redirige aquí). Al no estar aquí,
     bici-ruta no recibía precios ni pausas: 17 de sus 27 tarjetas anunciaban un precio distinto
     al de la base (la 327 a $55,680 cuando cuesta $69,600) y pausar una bici en el Centro no la
     quitaba del sitio, porque la página ni siquiera tenía el bloque /*PAUSAS* /. */
  bicisRutaDed: {
    datos: 'bicisGravelRuta', titulo: 'Bicis gravel y ruta (página dedicada)', principal: false,
    file: 'bicicletas/bici-ruta/index.html', varName: 'RUTA',
  },

  // ── Hogar ──────────────────────────────────────────────────────────────────
  /* Sección nueva (30-nov-2026): muebles y equipo de casa. Salas es la primera; detrás vendrán
     comedores, recámara, baño y cocina, cada una con su clave `hogar_<sub>` y su página
     `hogar/<sub>/`. */
  mascotas_perros_croquetas: {
    titulo: 'Croquetas para perro', file: 'mascotas/perros/croquetas/index.html', varName: 'productos',
    // Alta manual (dic-2026): 49 catálogos de ML, primer listado de /mascotas/. Precio por enlace
    // (precios-por-link.mjs); características (peso, etapa de vida, tamaño de raza, sabor, proteína)
    // desde /products/{id}.
    // Descubrimiento (dic-2026). El dominio `MLM-CAT_AND_DOG_FOODS` es COMPARTIDO perros+gatos y
    // mezcla comida seca y húmeda, así que `clase` exige las dos cosas a la vez con un lookahead:
    // RECOMMENDED_PET contiene «perro» Y PET_FOOD_TYPE contiene «seca». Una comida de gato o una
    // lata de perro no pasan. El ranking sale de MLM1077 (Alimentos de Perros; /highlights 200).
    descubrir: {
      terminos: [
        'croquetas perro', 'croquetas para perro adulto', 'croquetas cachorro',
        'alimento seco perro', 'alimento balanceado perro', 'comida para perro',
        'croquetas razas pequeñas', 'croquetas razas grandes', 'croquetas premium perro',
        'croquetas perro senior',
      ],
      categoriasML: ['MLM1077'],
      dominios: ['MLM-CAT_AND_DOG_FOODS'],
      // Lookahead: el texto unido de los dos atributos («Perro Seca») debe tener AMBAS palabras.
      clase: { atributos: ['RECOMMENDED_PET', 'PET_FOOD_TYPE'], rx: /(?=.*perro)(?=.*seca)/i },
      mapa: {
        BRAND: 'marca',
        NET_WEIGHT: 'peso',                       // kg, número (precio por kg = precioML/peso)
        PET_LIFE_STAGE: 'etapa',                  // vocabulario cerrado (ver `valores`)
        BREED_SIZE: 'raza',                       // texto crudo; el filtro de la página usa regex
        FLAVOR: 'sabor',                          // texto crudo; el filtro usa regex (pollo/carne…)
        CRUDE_PROTEIN_PERCENTAGE: 'proteinaPct',  // número («16 %» → 16)
        IS_ORAL_HEALTH_PROTECTOR: 'saludOral',    // «Sí» / «No», tal cual
      },
      tipos: { peso: 'numero', proteinaPct: 'numero' },
      // `etapa` se filtra con igualdad EXACTA (etapaIs) en la página, así que es vocabulario
      // cerrado: lo que no caiga en estas cuatro se deja vacío (rojo en el Centro) en vez de
      // escribir «Adulto Senior», que no entraría en ningún filtro.
      valores: {
        etapa: {
          adulto: 'Adulto', cachorro: 'Cachorro', senior: 'Senior',
          'todas las edades': 'Todas las edades',
        },
      },
      // peso en kg: un «500 g» leído como 500 queda fuera de rango y NO se escribe (es el candado
      // contra el bug de unidades). proteína bruta creíble: 10–60 %.
      rangos: { peso: [0.5, 60], proteinaPct: [10, 60] },
      // `peso` alimenta el precio por kg, el argumento de compra de la página: sin él no se publica.
      obligatorias: ['marca', 'peso'],
      recomendadas: ['etapa', 'raza', 'sabor', 'proteinaPct', 'saludOral'],
      // Mismo catálogo si coinciden marca + peso + sabor; otro sabor o tamaño es otro producto.
      firma: ['marca', 'peso', 'sabor'],
    },
  },
  mascotas_perros_suplementos: {
    titulo: 'Suplementos para perro', file: 'mascotas/perros/suplementos/index.html', varName: 'productos',
    // Alta manual (22-dic-2026): 44 catálogos de ML. Precio, calificación y vendidos por enlace
    // (precios-por-link.mjs); características desde /products/{id}.
    // Descubrimiento. El dominio `MLM-CAT_AND_DOG_SUPPLEMENTS` es COMPARTIDO perros+gatos, así que
    // `clase` exige que RECOMMENDED_PET nombre al perro (un suplemento solo de gato no pasa). El
    // ranking sale de MLM168696 (Suplementos Alimenticios de Perros; /highlights 200, 20 fichas).
    // Se deja FUERA `MLM-PET_TREATS`: ahí viven todos los premios, y abrirlo metería la golosina
    // que no suplementa nada. El único premio-suplemento de la lista entró a mano.
    descubrir: {
      terminos: [
        'suplementos para perro', 'vitaminas para perro', 'omega 3 para perro',
        'glucosamina perro', 'condroprotector perro', 'probioticos para perro',
        'aceite de salmon perro', 'colageno para perro', 'suplemento articular perro',
        'multivitaminico perro',
      ],
      categoriasML: ['MLM168696'],
      dominios: ['MLM-CAT_AND_DOG_SUPPLEMENTS'],
      clase: { atributos: ['RECOMMENDED_PET'], rx: /perro|c(a|ã)o|mascota/i },
      mapa: {
        BRAND: 'marca',
        MAIN_SUPPLEMENT: 'tipo',        // para qué sirve; vocabulario cerrado (ver `valores`)
        SUPPLEMENT_FORMAT: 'formato',   // presentación; vocabulario cerrado
        PET_LIFE_STAGE: 'etapa',        // vocabulario cerrado, como en croquetas
        BREED_SIZE: 'raza',             // texto crudo; el filtro de la página usa regex
        FLAVOR: 'sabor',                // texto crudo
        NET_WEIGHT: 'contenidoG',       // gramos («800 g» → 800, «1 kg» → 1000)
        NET_VOLUME: 'contenidoMl',      // mililitros («100 mL» → 100)
        UNITS_PER_PACK: 'unidades',     // piezas por envase; ver el rango, que es el candado
        IS_GLUTEN_FREE: 'sinGluten',    // «Sí» / «No» (la API también responde en portugués)
      },
      tipos: { contenidoG: 'gramos', contenidoMl: 'numero', unidades: 'numero' },
      /* Vocabularios CERRADOS. La página filtra por igualdad, así que lo que no esté en la tabla
         se deja vacío («Sin dato») en vez de escribir el texto del vendedor, que no entraría en
         ningún filtro. Los 24 valores de MAIN_SUPPLEMENT que devuelve la API son el mismo puñado
         de familias escritas de diez maneras («Omega», «Omega 3 Epa Dha», «Aceite de pescado»,
         «Ácidos grasos esenciales» y «Ômega-3» son todos Omega 3). Los activos sueltos
         —quercetina, ginkgo biloba, árnica, passiflora— NO se agrupan: inventarles una familia
         sería editorializar, y son cuatro fichas. */
      valores: {
        tipo: {
          vitaminas: 'Vitaminas',
          aminoacidos: 'Aminoácidos',
          proteinas: 'Proteínas',
          omega: 'Omega 3', 'omega 3': 'Omega 3', 'omega 3 epa dha': 'Omega 3',
          'aceite de pescado': 'Omega 3', 'acidos grasos': 'Omega 3',
          'acidos grasos esenciales': 'Omega 3',
          glucosamina: 'Articular', 'protector articular': 'Articular',
          'glucosamina condoitina': 'Articular', 'colageno y glucosamina': 'Articular',
          'condroprotector and antioxidant': 'Articular',
          'joint articular health supplement': 'Articular',
          probioticos: 'Probióticos y digestión', prebioticos: 'Probióticos y digestión',
          colageno: 'Colágeno', 'colageno y elastina': 'Colágeno',
        },
        // «900 ml» aparece como formato en una ficha: es un volumen, no una presentación, y por
        // no estar en la tabla no se escribe.
        formato: {
          polvo: 'Polvo',
          tabletas: 'Tabletas', comprimidos: 'Tabletas', 'comprimidos masticables': 'Tabletas',
          capsula: 'Cápsulas', capsulas: 'Cápsulas',
          liquido: 'Líquido',
          gomitas: 'Gomitas', 'gomas masticables': 'Gomitas',
          premio: 'Premio masticable',
        },
        etapa: {
          cachorro: 'Cachorro', adulto: 'Adulto', senior: 'Senior',
          'todas las edades': 'Todas las edades', 'todas las etapas': 'Todas las edades',
          'cualquier etapa': 'Todas las edades', cualquiera: 'Todas las edades',
          todas: 'Todas las edades',
        },
        sinGluten: { si: 'Sí', no: 'No', nao: 'No' },
      },
      /* `unidades` es el candado de esta categoría. UNITS_PER_PACK mezcla DOS significados: en un
         frasco de tabletas es la cuenta de piezas (60, 90, 120, 180) y en un líquido es el número
         de envases (1, 2, 3). Publicar «1 pieza» de un aceite sería falso, así que el rango deja
         pasar solo lo que de verdad puede ser una cuenta de piezas; lo demás queda vacío. Es la
         misma lección de «unidades por envase no es porciones». */
      rangos: { contenidoG: [5, 5000], contenidoMl: [10, 5000], unidades: [10, 400] },
      obligatorias: ['marca', 'tipo'],
      recomendadas: ['formato', 'contenidoG', 'contenidoMl', 'unidades', 'etapa', 'raza', 'sabor', 'sinGluten'],
      firma: ['marca', 'tipo', 'contenidoG'],
    },
  },
  mascotas_perros_transportadoras: {
    titulo: 'Transportadoras y mochilas para perro', file: 'mascotas/perros/transportadoras/index.html', varName: 'productos',
    // Alta manual (22-dic-2026): 26 catálogos de ML. Mismo reparto que el resto de /mascotas/.
    // La API NO da la ALTURA: solo LENGTH y WIDTH (el único «Package height» es del empaque de una
    // ficha). Así que la página enseña «largo × ancho» y lo dice con esas palabras; no se compone
    // una medida de tres lados que no tenemos.
    descubrir: {
      terminos: [
        'transportadora para perro', 'mochila para perro', 'bolsa transportadora perro',
        'jaula transportadora perro', 'transportadora avion perro', 'carriola para perro',
        'canil de viaje perro', 'transportadora plastico perro',
        'mochila cabina avion mascota', 'bolso transportador perro',
      ],
      categoriasML: ['MLM8040', 'MLM126288'],
      dominios: ['MLM-PET_CARRIERS_AND_CARRYING_BAGS'],
      // Deja fuera las transportadoras SOLO de gato. Cuesta las fichas que no traen el atributo
      // (2 de 26 en la lista medida), que es el precio de no anunciar una jaula de gato aquí.
      clase: { atributos: ['RECOMMENDED_PET'], rx: /perro|mascota|pet/i },
      mapa: {
        BRAND: 'marca',
        TRANSPORT_TYPE: 'tipo',                      // vocabulario cerrado (ver `valores`)
        IS_SUITABLE_FOR_AIRCRAFT_CABINS: 'avion',    // «Sí» / «No» — el dato que más decide aquí
        MAX_WEIGHT_SUPPORTED: 'pesoMax',             // kg que aguanta («8 kg» → 8)
        BAG_MATERIAL: 'material',                    // vocabulario cerrado
        PRODUCT_SIZE: 'tamano',                      // vocabulario cerrado
        IS_WATERPROOF: 'impermeable',
        INCLUDES_BAG_POCKETS: 'bolsillos',
        INCLUDES_INTERNAL_CARPET: 'colchoneta',
        MAIN_COLOR: 'color',
        WEIGHT: 'pesoProducto',                      // lo que pesa la transportadora vacía, en gramos
      },
      tipos: { pesoMax: 'numero', pesoProducto: 'gramos' },
      // WITH_VENTILATION no se mapea: responde «Sí» en 25 de 26, así que no distingue nada.
      grupos: {
        medidas: { tipo: 'cm', formato: 'texto', sufijo: ' cm', largo: 'LENGTH', ancho: 'WIDTH' },
      },
      valores: {
        tipo: {
          jaula: 'Jaula', bolso: 'Bolso',
          mochila: 'Mochila', 'mochila transportadora': 'Mochila', 'mochila plegable': 'Mochila',
          'carriola transportadora': 'Carriola', carreola: 'Carriola',
        },
        material: {
          plastico: 'Plástico', acero: 'Metal', metal: 'Metal',
          nailon: 'Nailon', nylon: 'Nailon', 'pvc nylon': 'Nailon',
          poliester: 'Poliéster',
          'tela oxford': 'Tela Oxford', 'tejido oxford impermeable de 600d': 'Tela Oxford',
        },
        tamano: {
          pequeno: 'Pequeño', chico: 'Pequeño',
          mediano: 'Mediano', 'talla mediana': 'Mediano',
          grande: 'Grande',
        },
        avion: { si: 'Sí', no: 'No' },
        impermeable: { si: 'Sí', no: 'No' },
        bolsillos: { si: 'Sí', no: 'No' },
        colchoneta: { si: 'Sí', no: 'No' },
      },
      /* `pesoProducto` en gramos: hay fichas que ponen «10 g» y «8 g» en el peso de una
         transportadora, que no existe. El rango las deja vacías en vez de publicar un dato
         imposible. `pesoMax`, lo que aguanta, va de 1 a 60 kg. */
      rangos: { pesoMax: [1, 60], pesoProducto: [200, 15000] },
      obligatorias: ['marca', 'tipo'],
      recomendadas: ['avion', 'pesoMax', 'medidas', 'material', 'tamano', 'impermeable', 'bolsillos', 'colchoneta', 'color', 'pesoProducto'],
      firma: ['marca', 'tipo', 'medidas'],
    },
  },
  mascotas_perros_juguetes: {
    titulo: 'Juguetes para perro', file: 'mascotas/perros/juguetes/index.html', varName: 'productos',
    /* Alta manual (22-dic-2026): 10 catálogos de ML. Mismo reparto que el resto de /mascotas/:
       la API da características, nombre e imagen; el enlace de afiliado se pega a mano y de su
       página sale el precio.

       EL TIPO DE JUGUETE SALE DEL DOMINIO, NO DE UN ATRIBUTO, y está medido: de los 10 catálogos,
       `TOY_TYPE` lo trae UNO. El dominio lo traen los 10 y es la clasificación que les pone
       Mercado Libre —`MLM-PET_TOY_BALLS` es una pelota, `MLM-STUFFED_PET_TOYS` un peluche—, así
       que se lee por el pseudo-atributo `_DOMAIN` (ver `attrsDe` en descubrir-catalogo.mjs) y pasa
       por la tabla de `valores` como cualquier otro dato: un dominio que no esté declarado no
       escribe nada. No es deducirlo del nombre comercial, que es texto de vendedor.
       `MLM-CAT_TOYS` entra en `dominios` porque ahí archiva ML las pelotas interactivas que se
       venden para perro y gato (una de las 10 lo es), pero NO se le da un tipo: ese dominio no
       dice qué forma tiene el juguete. Lo que impide que entren juguetes solo de gato es `clase`. */
    descubrir: {
      terminos: [
        'juguetes para perro', 'pelota para perro', 'juguete mordedera perro',
        'juguete interactivo perro', 'dispensador de premios perro', 'tapete olfativo perro',
        'peluche para perro', 'cuerda para perro', 'hueso de juguete perro',
        'kong para perro', 'juguete masticable perro', 'frisbee para perro',
      ],
      categoriasML: ['MLM126287'],
      dominios: [
        'MLM-PET_TOY_BALLS', 'MLM-PET_TOY_KITS', 'MLM-TREAT_DISPENSING_PET_TOYS',
        'MLM-STUFFED_PET_TOYS', 'MLM-CAT_TOYS',
      ],
      // Deja fuera los juguetes SOLO de gato. El atributo es `RECOMMENDED_PETS`, en plural (en
      // transportadoras y suplementos es `RECOMMENDED_PET`, singular): son atributos distintos.
      // Cuesta las 2 de 10 fichas que no lo traen, igual que en transportadoras.
      clase: { atributos: ['RECOMMENDED_PETS'], rx: /perro|mascota|raza|cachorro/i },
      mapa: {
        // `_DOMAIN` va PRIMERO a propósito: si la ficha trae además el atributo específico, ese
        // gana (se escribe después), y si su valor no está en la tabla no borra al dominio.
        _DOMAIN: 'tipo',
        TOY_TYPE: 'tipo',
        BRAND: 'marca',
        MATERIAL: 'material',
        MATERIALS: 'material',
        WITH_SOUND: 'sonido',                 // 6 de 10: el dato que más decide en un juguete
        IS_INTERACTIVE: 'interactivo',
        WITH_MOVEMENT: 'movimiento',
        IS_EASY_TO_CLEAN: 'lavable',
        PET_TOY_SIZE: 'tamano',               // el mismo dato con tres nombres según el dominio
        TREAT_DISPENSING_PET_TOY_SIZE: 'tamano',
        STUFFED_PET_TOY_SIZE: 'tamano',
        DIAMETER: 'diametro',                 // en una pelota, la medida que importa
        TOYS_NUMBER: 'piezas',
        WEIGHT: 'peso',
        WEIGTH: 'peso',                       // el typo existe tal cual en una ficha de ML
        MAIN_COLOR: 'color',
        COLOR: 'color',
      },
      tipos: { diametro: 'cm', piezas: 'numero', peso: 'gramos' },
      /* `UNITS_PER_PACK` NO se mapea a `piezas`, y es la misma lección de los suplementos: dice
         «1» en el kit de 12 piezas, porque ahí cuenta ENVASES y no juguetes. Las piezas salen de
         `TOYS_NUMBER`, que las cuenta de verdad (y cuyo «0» deja fuera el rango). */
      grupos: {
        medidas: { tipo: 'cm', formato: 'texto', sufijo: ' cm', largo: 'LENGTH', ancho: 'WIDTH' },
      },
      valores: {
        tipo: {
          'mlm pet toy balls': 'Pelota',
          'mlm treat dispensing pet toys': 'Dispensador de premios',
          'mlm stuffed pet toys': 'Peluche',
          'mlm pet toy kits': 'Kit de varios juguetes',
          pelota: 'Pelota', peluche: 'Peluche', cuerda: 'Cuerda', hueso: 'Hueso',
          mordedera: 'Mordedera', frisbee: 'Frisbee', disco: 'Frisbee',
          interactivo: 'Dispensador de premios',
        },
        material: {
          plastico: 'Plástico', polipropileno: 'Plástico', 'abs pp': 'Plástico', abs: 'Plástico',
          silicona: 'Silicona',
          tpr: 'Caucho TPR', caucho: 'Caucho', hule: 'Caucho', latex: 'Látex',
          poliester: 'Poliéster', 'polar fabric': 'Peluche', 'tela polar': 'Peluche',
          felpa: 'Peluche', algodon: 'Algodón', cuerda: 'Cuerda', nailon: 'Nailon',
          nylon: 'Nailon', madera: 'Madera',
        },
        tamano: {
          pequeno: 'Pequeño', chico: 'Pequeño', s: 'Pequeño',
          mediano: 'Mediano', m: 'Mediano',
          grande: 'Grande', g: 'Grande', l: 'Grande',
        },
        // «Universal size» no entra: no dice de qué tamaño es, y la página filtra por talla.
        sonido: { si: 'Sí', no: 'No' },
        interactivo: { si: 'Sí', no: 'No' },
        movimiento: { si: 'Sí', no: 'No' },
        lavable: { si: 'Sí', no: 'No' },
        color: {
          negro: 'Negro', blanco: 'Blanco', gris: 'Gris', azul: 'Azul', 'azul claro': 'Azul',
          'azul marino': 'Azul', rojo: 'Rojo', verde: 'Verde', amarillo: 'Amarillo',
          naranja: 'Naranja', rosa: 'Rosa', morado: 'Morado', violeta: 'Morado',
          cafe: 'Café', marron: 'Café', 'marron claro': 'Café', beige: 'Beige',
          multicolor: 'Multicolor', 'varios colores': 'Multicolor',
        },
      },
      /* `peso` en gramos: es lo que pesa el juguete. `diametro` de 2 a 40 cm deja fuera el
         «158 cm» que saldría de leer mal un «15.8 cm», y `piezas` empieza en 2 porque «1 pieza»
         no es un kit y «0» es un campo sin llenar. */
      rangos: { peso: [10, 5000], diametro: [2, 40], piezas: [2, 60] },
      obligatorias: ['marca', 'tipo'],
      recomendadas: ['material', 'sonido', 'tamano', 'medidas', 'diametro', 'lavable',
        'interactivo', 'movimiento', 'piezas', 'peso', 'color'],
      firma: ['marca', 'tipo', 'tamano'],
    },
  },
  mascotas_perros_ropa: {
    titulo: 'Ropa para perro', file: 'mascotas/perros/ropa/index.html', varName: 'productos',
    /* Alta manual (22-dic-2026): 7 catálogos de ML. Como en juguetes, el TIPO de prenda sale del
       dominio (`MLM-PET_RAINCOATS` es un impermeable, `MLM-PET_COSTUMES` un disfraz) y, cuando la
       ficha además trae `PET_JACKET_AND_COAT_TYPE`, ese gana porque afina («Chaleco», «Suéter»).

       LA TALLA DE LA FICHA NO SE PUEDE COMPARAR ENTRE MARCAS, así que no es el filtro. Las 6
       fichas que la traen dicen XXL, XXXXG, M, Grande y G: dos sistemas de letras mezclados, y
       una XXL de una marca es la M de otra. Lo que sí es objetivo y lo traen 6 de 7 es el
       CONTORNO DE PECHO en centímetros (`CHEST_GIRTH`), que es además la medida con la que se
       compra ropa de perro. Así que `pecho` es el filtro y la fila principal, y `talla` se
       enseña como lo que es: la etiqueta que le puso esa marca. */
    descubrir: {
      terminos: [
        'ropa para perro', 'sueter para perro', 'chamarra para perro', 'abrigo para perro',
        'impermeable para perro', 'chaleco para perro', 'disfraz para perro',
        'sudadera para perro', 'playera para perro', 'ropa perro invierno',
        'mameluco para perro', 'pijama para perro',
      ],
      categoriasML: ['MLM8036'],
      dominios: [
        'MLM-PET_JACKETS_AND_COATS', 'MLM-PET_DRESSES', 'MLM-PET_COSTUMES', 'MLM-PET_RAINCOATS',
      ],
      // Deja fuera la ropa SOLO de gato. `RECOMMENDED_PETS` en plural, como en juguetes.
      clase: { atributos: ['RECOMMENDED_PETS'], rx: /perro|mascota|raza/i },
      mapa: {
        _DOMAIN: 'tipo',                      // primero: el atributo específico de abajo gana
        PET_JACKET_AND_COAT_TYPE: 'tipo',
        BRAND: 'marca',
        SIZE: 'talla',                        // la etiqueta de la marca, no una medida comparable
        CHEST_GIRTH: 'pecho',                 // la medida con la que de verdad se elige la talla
        NECK_GIRTH: 'cuello',
        LENGTH: 'largo',                      // del cuello a la cola
        BREED_SIZE: 'raza',
        IS_SUITABLE_FOR_WASHING_MACHINE: 'lavadora',
        IS_IMPERMEABLE: 'impermeable',
        WITH_LEASH_OPENING: 'correa',         // abertura para la correa: se usa a diario
        WITH_ADJUSTABLE_STRAPS: 'tirantes',
        WITH_VELCRO: 'velcro',
        IS_REVERSIBLE: 'reversible',
        MATERIALS: 'material',
        MATERIAL: 'material',
        MAX_RECOMMENDED_WEIGHT: 'pesoMax',
        COLOR: 'color',
        MAIN_COLOR: 'color',
      },
      tipos: { pecho: 'cm', cuello: 'cm', largo: 'cm', pesoMax: 'numero' },
      valores: {
        tipo: {
          'mlm pet jackets and coats': 'Abrigo',
          'mlm pet dresses': 'Vestido o mameluco',
          'mlm pet costumes': 'Disfraz',
          'mlm pet raincoats': 'Impermeable',
          sueter: 'Suéter', chaleco: 'Chaleco', abrigo: 'Abrigo', chamarra: 'Chamarra',
          sudadera: 'Sudadera', playera: 'Playera', camisa: 'Playera',
          vestido: 'Vestido o mameluco', mameluco: 'Vestido o mameluco',
          impermeable: 'Impermeable', piloto: 'Impermeable', disfraz: 'Disfraz',
          pijama: 'Pijama',
        },
        /* Vocabulario CERRADO de tallas: las dos escalas que usa ML en México (CH/M/G/XG y
           S/M/L/XL) se normalizan a una sola. Lo que no esté aquí se queda vacío: una talla que
           la página no sepa colocar en la escala es peor que «Sin dato». */
        talla: {
          xch: 'XCH', 'extra chico': 'XCH', xs: 'XCH',
          ch: 'CH', chico: 'CH', s: 'CH',
          m: 'M', mediano: 'M', 'talla mediana': 'M',
          g: 'G', grande: 'G', l: 'G',
          xg: 'XG', 'extra grande': 'XG', xl: 'XG',
          xxg: 'XXL', xxl: 'XXL', '2xl': 'XXL', '2xg': 'XXL',
          xxxg: '3XL', xxxl: '3XL', '3xl': '3XL', '3xg': '3XL',
          xxxxg: '4XL', xxxxl: '4XL', '4xl': '4XL', '4xg': '4XL',
        },
        raza: {
          'todos los tamanos': 'Todos los tamaños',
          pequeno: 'Pequeña', chico: 'Pequeña', 'raza pequena': 'Pequeña',
          mediano: 'Mediana', 'raza mediana': 'Mediana',
          grande: 'Grande', 'raza grande': 'Grande',
          'raza mediana y raza grande': 'Mediana y grande',
        },
        material: {
          algodon: 'Algodón', poliester: 'Poliéster', nailon: 'Nailon', nylon: 'Nailon',
          lana: 'Lana', acrilico: 'Acrílico', polar: 'Polar', 'tela polar': 'Polar',
          franela: 'Franela', mezclilla: 'Mezclilla', pana: 'Pana',
          'tela oxford': 'Tela Oxford', pvc: 'PVC',
        },
        lavadora: { si: 'Sí', no: 'No' },
        impermeable: { si: 'Sí', no: 'No' },
        correa: { si: 'Sí', no: 'No' },
        tirantes: { si: 'Sí', no: 'No' },
        velcro: { si: 'Sí', no: 'No' },
        reversible: { si: 'Sí', no: 'No' },
        /* El color de ML viene sucio en esta categoría: «Amarillo 4XL» y «Beige 2XL» traen la
           talla pegada. La tabla los deja fuera en vez de publicar un color que no se entiende. */
        color: {
          negro: 'Negro', blanco: 'Blanco', gris: 'Gris', azul: 'Azul', 'azul marino': 'Azul',
          'azul claro': 'Azul', rojo: 'Rojo', verde: 'Verde', amarillo: 'Amarillo',
          naranja: 'Naranja', rosa: 'Rosa', morado: 'Morado', cafe: 'Café', marron: 'Café',
          beige: 'Beige', vino: 'Vino', multicolor: 'Multicolor',
        },
      },
      /* Rangos de lo que puede medir un perro de verdad: un pecho de 15 a 130 cm, un largo de 12
         a 110. Fuera de ahí el dato es del empaque o está mal escrito, y se deja vacío. */
      rangos: { pecho: [15, 130], cuello: [10, 80], largo: [12, 110], pesoMax: [1, 90] },
      obligatorias: ['marca', 'tipo'],
      recomendadas: ['talla', 'pecho', 'largo', 'raza', 'lavadora', 'impermeable', 'correa',
        'material', 'cuello', 'pesoMax', 'color'],
      firma: ['marca', 'tipo', 'talla'],
    },
  },
  pokemon_tarjetas: {
    titulo: 'Tarjetas Pokémon TCG', file: 'pokemon/tarjetas-tcg/index.html', varName: 'productos',
    /* Alta manual (24-dic-2026): 25 catálogos de ML que pasó Alan, casi todos PRODUCTOS SELLADOS
       (sobres, bundles, Elite Trainer Box, cajas de sobres, latas). La carta suelta entra después
       por la bandeja, con este mismo bloque.

       EL FORMATO NO SALE DE LA API, A PROPÓSITO. `PRODUCT_TYPE` existe pero ML lo llena sin
       criterio: una Elite Trainer Box dice «Caja de colección», una Poster Collection dice «Caja
       de entrenador élite» y un sobre suelto dice «Sobre de cartas» igual que una caja de 36.
       Volcarlo escondería productos de su propio filtro, así que `formato` se escribe a mano al
       dar de alta y NO está en el `mapa` (sale en rojo en el Centro, que es lo correcto). Lo
       mismo la colección/expansión: `MODEL` y `LINE` traen «Bundle», «Inglés» o «Booster». El
       IDIOMA sí sale de la API (`LANGUAGE`) y es el dato que más decide: una caja en japonés no
       se puede jugar con un mazo en español.

       `CARDS_NUMBER` mezcla cartas con sobres («1» en un sobre suelto de ~10 cartas), por eso
       lleva rango: lo que cae fuera se deja vacío. */
    descubrir: {
      terminos: [
        'pokemon tcg', 'cartas pokemon', 'sobres pokemon', 'booster pokemon',
        'elite trainer box pokemon', 'booster bundle pokemon', 'booster box pokemon',
        'mini tin pokemon', 'collection box pokemon', 'mazo pokemon tcg',
        'carta pokemon', 'pokemon trading card game',
      ],
      categoriasML: [],
      dominios: ['MLM-TRADING_CARD_GAMES'],
      // Deja fuera Magic, Yu-Gi-Oh!, Lorcana, One Piece… que comparten el dominio.
      clase: { atributos: ['BRAND', 'CARD_GAME_NAME', 'MODEL', 'LINE'], rx: /pok[eé]mon/i },
      mapa: {
        BRAND: 'marca',
        LANGUAGE: 'idioma',
        CARDS_NUMBER: 'cartas',
        IS_HOLOGRAPHIC: 'holografica',
        YEAR: 'anio',
      },
      tipos: { cartas: 'numero', anio: 'numero' },
      valores: {
        idioma: {
          ingles: 'Inglés', espanol: 'Español', japones: 'Japonés', 'ingles 9': 'Inglés',
          'ingles 18': 'Inglés', coreano: 'Coreano', 'chino tradicional': 'Chino', frances: 'Francés',
        },
        holografica: { si: 'Sí', no: 'No' },
      },
      rangos: { cartas: [5, 2000], anio: [1996, 2030] },
      obligatorias: ['marca', 'idioma'],
      recomendadas: ['formato', 'coleccion', 'cartas'],
      firma: ['marca', 'idioma', 'formato', 'coleccion'],
    },
  },
  pokemon_peluches: {
    titulo: 'Peluches Pokémon', file: 'pokemon/peluches/index.html', varName: 'productos',
    /* Alta manual (24-dic-2026): catálogos de ML pasados por Alan, con enlace de afiliado.

       EL PERSONAJE SE CAPTURA A MANO AL DAR DE ALTA y no sale del atributo `CHARACTER`: en una
       ficha de Eevee de Pokémon Center Japón, ML dice `CHARACTER=Umbreon` (y en otra, `COLOR=Eevee`).
       Por eso `personaje` no está en el `mapa`: volcarlo mandaría un Eevee al filtro de Umbreon.
       `HEIGHT` sí se lee —es una medida— y es lo que decide el tamaño. `STUFFED_TOY_SIZE` no:
       dice «Pequeño» en 15 cm y «Mediano» en 18 y en 25, y en un caso trae «68 cm» como talla. */
    descubrir: {
      terminos: [
        'peluche pokemon', 'peluches pokemon', 'peluche pikachu', 'peluche charizard',
        'peluche eevee', 'peluche snorlax', 'peluche gengar', 'pokemon center peluche',
        'jazwares pokemon peluche', 'pokemon plush', 'peluche pokemon grande',
      ],
      categoriasML: [],
      dominios: ['MLM-STUFFED_TOYS'],
      // Deja fuera los peluches de otras marcas y los kits genéricos «Pikachu y amigos».
      clase: { atributos: ['BRAND', 'LICENSE', '@nombre'], rx: /pok[eé]mon/i },
      mapa: {
        BRAND: 'marca',
        HEIGHT: 'altura',
        IS_HYPOALLERGENIC_MATERIAL: 'hipoalergenico',
        MATERIALS: 'material',
      },
      tipos: { altura: 'cm' },
      valores: {
        hipoalergenico: { si: 'Sí', no: 'No' },
        material: { felpa: 'Felpa', poliester: 'Poliéster', algodon: 'Algodón', terciopelo: 'Terciopelo' },
      },
      rangos: { altura: [3, 200] },
      obligatorias: ['marca'],
      recomendadas: ['personaje', 'altura', 'hipoalergenico', 'material'],
      firma: ['marca', 'personaje', 'altura'],
    },
  },
  pokemon_tazos: {
    titulo: 'Tazos Pokémon', file: 'pokemon/tazos/index.html', varName: 'productos',
    /* Alta manual (24-dic-2026). Los tazos viejitos viven en el dominio `MLM-POGS` (las búsquedas
       por texto casi no los traen: 3 de 20 variantes) y uno en `MLM-STICKER_ALBUMS`, donde ML
       archivó un set de 1.ª generación. `BRAND` no se mapea: dice «Inside Store Chile» o «C&A»,
       que es quien lo vende, no una marca de tazo. */
    descubrir: {
      terminos: [
        'tazos pokemon', 'tazos pokemon 1ra generacion', 'tazos pokemon coleccion completa',
        'tazos pokemon 3d', 'pogs pokemon', 'tazos pokemon sabritas', 'tazos pokemon vintage',
      ],
      categoriasML: [],
      dominios: ['MLM-POGS', 'MLM-STICKER_ALBUMS'],
      clase: { atributos: ['POG_THEME', 'NAME', 'BRAND'], rx: /pok[eé]mon/i },
      mapa: {
        POGS_NUMBER: 'piezas',
        IS_3D: 'estilo',
      },
      tipos: { piezas: 'numero' },
      valores: { estilo: { si: '3D' } },
      rangos: { piezas: [10, 2000] },
      obligatorias: [],
      recomendadas: ['piezas', 'estilo', 'coleccion'],
      firma: ['coleccion', 'piezas', 'estilo'],
    },
  },
  /* SILLAS (1-ene-2027): gamer, oficina, Acapulco, visita, plegables y camping; alta manual por ficha de catálogo + enlace de Alan. Las de comedor van
     aparte. Dominio de ML: MLM-OFFICE_CHAIRS; rankings MLM447782 (gamer) y MLM437196 (oficina). Sin `descubrir` todavía. */
  hogar_sillas: { titulo: 'Sillas', file: 'hogar/sillas/index.html', varName: 'productos' },
  /* COMEDORES (1-ene-2027): juegos de mesa con sillas; alta manual por ficha de catálogo + enlace de Alan. Dominio de ML:
     MLM-DINING_KITS; ranking MLM31550. Sin `descubrir` todavía. */
  hogar_comedores: { titulo: 'Comedores', file: 'hogar/comedores/index.html', varName: 'productos' },
  /* CÁMARAS DE SEGURIDAD (1-ene-2027): casa y oficina; alta manual por ficha de catálogo + enlace de Alan. Rankings de ML:
     MLM437575 (cámaras), MLM417835 (kits) y MLM189223 (timbres, casi todos sin cámara). Sin `descubrir` todavía. */
  tecnologia_camaras: { titulo: 'Cámaras de seguridad', file: 'tecnologia/camaras-de-seguridad/index.html', varName: 'productos' },
  hogar_salas: {
    titulo: 'Salas y sofás', file: 'hogar/salas/index.html', varName: 'productos',
    descuentos: 'hogar/salas/descuentos.json',
    /* Medido el 30-nov-2026 con los 59 catálogos del alta: la API los reparte en DOS dominios,
       el sofá suelto (MLM-SOFAS_FUTONS_AND_ARMCHAIRS) y la sala completa de varias piezas
       (MLM-LIVING_ROOM_KITS), con atributos distintos para lo mismo: el sofá dice
       SEATERS_NUMBER/SOFA_FORMAT y la sala TOTAL_SEATERS_NUMBER/SOFA_TYPES. Por eso esos pares
       van a la misma clave (el segundo del par gana si están los dos). Cobertura de los 53 con
       precio: marca, color, estilo y armado 100 %, tapizado 91 %, formato ~60 %, medidas,
       cuerpos y reclinable ~57 %. */
    descubrir: {
      terminos: [
        'sala esquinera', 'sala en l', 'sofa cama', 'sala modular', 'sofa reclinable',
        'sillon reclinable', 'sofa 3 plazas', 'love seat', 'sala moderna', 'futon',
      ],
      categoriasML: ['MLM429729'],
      dominios: ['MLM-SOFAS_FUTONS_AND_ARMCHAIRS', 'MLM-LIVING_ROOM_KITS'],
      mapa: {
        SOFA_TYPES: 'formato',
        SOFA_FORMAT: 'formato',
        SEATERS_NUMBER: 'cuerpos',
        TOTAL_SEATERS_NUMBER: 'cuerpos',
        UPHOLSTERY_MATERIAL: 'tapizado',
        SOFAS_STRUCTURE_MATERIAL: 'estructura',
        STRUCTURE_MATERIALS: 'estructura',
        IS_RECLINABLE: 'reclinable',
        REQUIRES_ASSEMBLY: 'armado',
        IS_SOFA_IN_A_BOX: 'enCaja',
        STYLE: 'estilo',
        COLOR: 'color',
        MAIN_COLOR: 'color',
        WIDTH: 'ancho',
        DEPTH: 'profundidad',
        HEIGHT: 'alto',
        MAX_WEIGHT_SUPPORTED: 'pesoMax',
        ACCESSORIES_INCLUDED: 'incluye',
      },
      tipos: {
        formato: 'lista', cuerpos: 'numero', ancho: 'cm', profundidad: 'cm', alto: 'cm', pesoMax: 'numero',
      },
      // Fichas con «8800 cm» de profundidad o «4800 cm» de alto: dato de vendedor, se deja vacío.
      rangos: { cuerpos: [1, 12], ancho: [30, 450], profundidad: [30, 300], alto: [30, 200], pesoMax: [60, 1500] },
      valores: {
        // Vocabulario del filtro «Formato» de la página. «Reclinable» también sale de IS_RECLINABLE.
        formato: {
          'sofa cama': 'Sofá cama', futon: 'Sofá cama',
          'sofa esquinero': 'Esquinera / en L', esquinero: 'Esquinera / en L', 'sala esquinera': 'Esquinera / en L',
          'en l': 'Esquinera / en L', 'esquinero modular': 'Esquinera / en L',
          modular: 'Modular', 'sala modular': 'Modular',
          reclinable: 'Reclinable',
          rectangular: 'Recto', recto: 'Recto',
        },
        /* El tapizado viene en texto libre de vendedor («Oslo», «Dalton», «Premium», «Ljno»):
           solo entra lo que se reconoce como material. Linato es una tela sintética con aspecto
           de lino, no lino, así que va aparte. */
        tapizado: {
          lino: 'Lino', ljno: 'Lino', linato: 'Linato', boucle: 'Bouclé', chenille: 'Chenille',
          chenilla: 'Chenille', terciopelo: 'Terciopelo', 'tela de pana': 'Pana', pana: 'Pana',
          poliester: 'Poliéster', tela: 'Tela', suede: 'Gamuza', gamuza: 'Gamuza',
          'piel sintetica': 'Piel sintética', vinipiel: 'Piel sintética', 'tacto piel': 'Piel sintética',
          piel: 'Piel',
        },
        // Colores de vendedor («Personalizado - Izquierda», «A elegir», «Late») se quedan fuera.
        color: {
          gris: 'Gris', 'gris oscuro': 'Gris', 'gris claro': 'Gris', plateado: 'Gris', oxford: 'Gris',
          negro: 'Negro', beige: 'Beige', marfil: 'Beige', crema: 'Beige', blanco: 'Blanco',
          chocolate: 'Café', marron: 'Café', cafe: 'Café', azul: 'Azul', 'azul marino': 'Azul',
          'azul oscuro': 'Azul', verde: 'Verde', esmeralda: 'Verde',
        },
        reclinable: { si: 'Sí', no: 'No' },
        armado: { si: 'Sí', no: 'No' },
        enCaja: { si: 'Sí', no: 'No' },
      },
      obligatorias: [],
      recomendadas: ['formato', 'tapizado', 'cuerpos', 'ancho', 'profundidad', 'alto', 'reclinable'],
      firma: ['formato', 'tapizado', 'color'],
    },
  },

  // ── Celulares (familias + variantes) ───────────────────────────────────────
  /* ANDROID: DESCUBRIMIENTO Y ALTA (11-dic-2026, Alan: «que aparezcan celulares nuevos cada
     búsqueda»). El catálogo de iPhone en ML ya está agotado —cada corrida reencuentra los mismos
     ~136 candidatos, todos ya en la bandeja— así que la única fuente de celulares nuevos es Android,
     que hasta hoy ni se buscaba. El bloque `descubrir` de abajo los trae a la bandeja; la clase se
     decide por `OPERATING_SYSTEM_NAME=Android` (el iPhone es iOS), que separa marcas limpio sin
     listar cada una.

     CÓMO SE PUBLICA, QUE ES LO QUE CAMBIÓ HOY. En esta página la variante no es la capacidad sola,
     es (capacidad, RAM) —`{id:'android-samsung-a16-5g-128gb-4gb', storage:128, ram:4}`— mientras
     iPhone guarda `{almacenamientoGB:512}`. Para eso, `_familias-alta.js` tiene `altaVarianteAndroid`
     (escribe `android-…`, la marca de la familia y la variante storage/ram), `agregarVariantes` de
     `_html-precios.js` acepta por qué llave deduplica y ordena (`opts.clave`/`opts.pos`), y
     `resolverFamilia` prueba el candidato `marca + modelo` —porque el `MODEL` de la API es solo
     «A16» y la familia se llama «Samsung A16 5G»—, siempre con coincidencia EXACTA.

     LO QUE SIGUE IGUAL QUE EN iPHONE, A PROPÓSITO: no se crea una familia nueva sola. La familia es
     la ficha editorial del modelo (chip, pantalla, Hz, cámara, batería, colores), y la API no da
     todo eso. Un Android cuyo modelo no case con ninguna familia entra con `_familia: null` y no se
     publica hasta que Alan escriba su familia (o fije `modeloBase` a mano en el JSON): sus variantes
     entran solas después.

     DEDUPLICACIÓN. Los ya publicados se filtran por `mlId`/GTIN contra `merged-admin.json` (94 de
     107 Android tienen `mlId`) y por la bandeja entre corridas (`yaEnBandeja`); al publicar,
     `agregarVariantes` rechaza una variante cuya (capacidad, RAM) ya esté en la familia o cuyo
     enlace ya exista. La dedup por (familia, capacidad) al DESCUBRIR es más floja que en iPhone
     —depende de que `resolverFamilia` acierte sobre el array de la página—, así que en la bandeja
     pueden aparecer fichas alternas del mismo teléfono; el candado de arriba las frena al publicar. */
  celulares_android: {
    titulo: 'Android', file: 'celulares/android/index.html', varName: 'familias',
    tipo: 'familias', prefix: 'android',
    descuentos: 'celulares/descuentos.json',
    catalogMini: {
      salida: ['celulares', 'catalog-mini.json'],
      especs: ['pantalla', 'ram', 'almacenamiento', 'cam'],
    },
    descubrir: {
      // Términos por marca y línea vigente. Como en iPhone, la cobertura real se gana con MÁS
      // términos (la búsqueda se agota a 200 por término), y `/trends/MLM/MLM1055` suma los que la
      // gente busca hoy y cambian solos con la temporada.
      terminos: [
        'samsung galaxy s25 ultra', 'samsung galaxy s25', 'samsung galaxy s24',
        'samsung galaxy a56', 'samsung galaxy a36', 'samsung galaxy a16',
        'samsung galaxy z flip', 'samsung galaxy z fold',
        'motorola edge', 'motorola moto g', 'motorola razr',
        'xiaomi 15', 'xiaomi redmi note 14', 'xiaomi poco x7',
        'google pixel 9', 'google pixel 9a', 'google pixel 10',
        'oppo reno', 'realme', 'honor magic', 'huawei nova',
        'nothing phone', 'oneplus', 'tecno', 'vivo',
      ],
      // MLM1055 «Celulares y Smartphones»: su ranking de más vendidos da ~20 de todas las marcas y
      // el filtro de clase deja solo los Android. Es la única señal de «se vende hoy» que queda.
      categoriasML: ['MLM1055'],
      // Los celulares son MLM-CELLPHONES; los accesorios tienen dominio propio
      // (MLM-CELLPHONE_CASES_AND_COVERS, etc.), así que este filtro solo deja teléfonos.
      dominios: ['MLM-CELLPHONES'],
      // La clase se decide por el sistema operativo —`OPERATING_SYSTEM_NAME=Android`, que el iPhone
      // nunca trae (es iOS)—, con las marcas como respaldo cuando la ficha no declara el SO.
      clase: {
        atributos: ['OPERATING_SYSTEM_NAME', 'BRAND', 'LINE', 'MODEL', 'MANUFACTURER'],
        rx: /\bandroid\b|samsung|galaxy|motorola|\bmoto\b|xiaomi|redmi|\bpoco\b|pixel|\boppo\b|realme|infinix|honor|huawei|nothing|tecno|\bvivo\b|nubia|oneplus|\bzte\b/i,
      },
      // Atributos de ML → claves informativas de la bandeja. `almacenamiento` y `ram` son la LLAVE
      // de la variante (storage, ram) de esta página, por eso son las obligatorias; el resto es
      // para ver la ficha de un vistazo. `storage`/`ram` como número, como los guarda la variante.
      mapa: {
        INTERNAL_MEMORY: 'almacenamiento',
        RAM: 'ram',
        DISPLAY_SIZE: 'pantalla',
        MAIN_REAR_CAMERA_RESOLUTION: 'camPrincipal',
        PROCESSOR_MODEL: 'chip',
        DISPLAY_REFRESH_RATE: 'hz',
        COLOR: 'color',
        // `modeloML` es el MODEL limpio de la API («A16», «Galaxy S26 Ultra»): lo lee el alta para
        // resolver la familia (marca + modelo), nunca el campo `modelo` de la bandeja, que cae en
        // LINE/TRADE_NAME cuando falta MODEL. No es una característica que pinte la página.
        MODEL: 'modeloML',
      },
      /* 'gb', NO 'numero' (23-dic-2026). `aNumero` se queda con la primera cifra y tira la
         unidad, así que «Memoria interna: 1 TB» entraba como 1 y la página anunciaba ocho
         celulares de 1 GB de almacenamiento —el Pixel 10 Pro, el Z Fold 7, dos Razr…—, que
         además caían en el filtro «Hasta 64 GB». 'gb' lee la unidad: «1 TB» → 1024. Vale para
         `ram` por lo mismo, aunque hoy ninguna venga en otra unidad. */
      tipos: { almacenamiento: 'gb', ram: 'gb' },
      // Una pantalla de «3.2 Hz» son los GHz del procesador en la casilla equivocada.
      rangos: { hz: [24, 480] },
      /* ML intercambia estas dos casillas en algunas fichas: el Galaxy Z Flip8 «Crema» anuncia
         «Memoria interna 12 GB / Memoria RAM 512 GB». `rangos` no lo ve, porque cada número por
         separado es creíble y lo imposible es el orden; y al revés no se sabe cuál es cuál, así
         que no se corrige ninguna: se van las dos y la ficha sale en rojo en el Centro. */
      noMayorQue: { ram: 'almacenamiento' },
      obligatorias: ['almacenamiento', 'ram'],
      recomendadas: ['pantalla', 'camPrincipal', 'chip', 'hz', 'color'],
    },
  },
  celulares_iphone: {
    titulo: 'iPhone', file: 'celulares/iphone/index.html', varName: 'familias',
    tipo: 'familias', prefix: 'iphone',
    descuentos: 'celulares/descuentos.json',
    /* catalog-mini.json propio: el de Android (celulares/catalog-mini.json) solo trae
       `android-*`, así que una guía de iPhone no encontraba ahí ni precio vivo ni oferta
       verificada. Las guías de iPhone leen este archivo en C.catalogUrl. */
    catalogMini: {
      salida: ['celulares', 'iphone', 'catalog-mini.json'],
      especs: ['pantalla', 'chip', 'almacenamiento', 'hz'],
    },
    /* Descubrimiento por catálogo en una página de FAMILIAS (nov-2026). A diferencia de
       proteína, aquí un catálogo de ML no es una tarjeta: es una VARIANTE de almacenamiento
       dentro de una familia (iPhone 17 Pro 256 GB ⊂ «iPhone 17 Pro»). Quién decide la familia y
       qué pasa cuando no está claro vive en `scripts/_familias-alta.js`; aquí solo se declara
       de dónde salen los candidatos y qué atributo de ML es cada campo. */
    descubrir: {
      // Términos por generación: la búsqueda tiene offset máximo 100, así que la cobertura se
      // gana con más términos. Se pide de iPhone 15 en adelante porque de ahí para atrás el
      // catálogo de ML está lleno de fichas de reacondicionados viejos que el sitio no cubre.
      terminos: [
        'iphone 18 pro', 'iphone 18', 'iphone 17 pro max', 'iphone 17 pro', 'iphone 17e',
        'iphone 17', 'iphone air', 'iphone 16 pro max', 'iphone 16 pro', 'iphone 16e',
        'iphone 16 plus', 'iphone 16', 'iphone 15 pro max', 'iphone 15 pro', 'iphone 15',
      ],
      // MLM1055 «Celulares y Smartphones» — no tiene subcategorías, y su ranking de más
      // vendidos da 20 productos de todas las marcas; el filtro de clase deja solo los iPhone.
      categoriasML: ['MLM1055'],
      // Medido el 26-nov-2026: los celulares son MLM-CELLPHONES y los accesorios tienen dominio
      // propio (MLM-CELLPHONE_CASES_AND_COVERS, MLM-CELLPHONE_CAMERA_PROTECTORS, MLM-BOOKS…),
      // así que este filtro solo deja teléfonos. Buscar «iphone 17» trae 10 fundas de cada 10.
      dominios: ['MLM-CELLPHONES'],
      // Dos cosas a la vez: que sea Apple y que sea de una generación que el sitio cubre. Sin lo
      // segundo la bandeja se llena de iPhone 6/7/8 —la búsqueda devuelve decenas— que no tienen
      // familia en la página ni sentido comercial.
      clase: { atributos: ['BRAND', 'LINE', 'MODEL'], rx: /iphone\s*(?:1[5-9]|[2-9]\d)|iphone\s*air/i },
      // Coverage real sobre 63 catálogos de iPhone activos (26-nov-2026): MODEL 100%,
      // INTERNAL_MEMORY 98%, DISPLAY_SIZE 96%, cámara 90%, PROCESSOR_MODEL 92% en los viejos
      // pero 5/8 en los nuevos, DISPLAY_REFRESH_RATE 0% en la muestra.
      // NO se mapean `usb` ni `zoom`: en esta página son números editoriales (versión de USB y
      // aumento del tele), no lo que da la API («USB-C»). Volcarlos ahí pintaría basura.
      mapa: {
        MODEL: 'modeloML',
        INTERNAL_MEMORY: 'almacenamiento',
        DISPLAY_SIZE: 'pantalla',
        MAIN_REAR_CAMERA_RESOLUTION: 'camPrincipal',
        PROCESSOR_MODEL: 'chip',
        DISPLAY_REFRESH_RATE: 'hz',
        COLOR: 'color',
      },
      // Solo `almacenamiento` bloquea, y no por rigor: es LA LLAVE de la variante. Sin saber si
      // son 256 o 512 GB no hay dónde meter el producto dentro de su familia. Todo lo demás es
      // de la familia (que ya lo tiene) o editorial, así que exigirlo convertiría cada alta en
      // una captura a mano — el error que ya se pagó en proteína con proteinaPorPorcion.
      obligatorias: ['almacenamiento'],
      recomendadas: ['pantalla', 'camPrincipal', 'chip', 'hz', 'color'],
    },
  },
};

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Entradas normalizadas: [clavePagina, {datos, tipo, principal, …}] */
export function entradas() {
  return Object.entries(CATEGORIAS).map(([clave, c]) => [clave, {
    tipo: 'plano', principal: true, ...c, datos: c.datos || clave, clave,
  }]);
}

/** Solo las páginas con array plano de productos. */
export const planas = () => entradas().filter(([, c]) => c.tipo === 'plano');

/** Solo las páginas de familias+variantes (celulares). */
export const familias = () => entradas().filter(([, c]) => c.tipo === 'familias');

/** Claves de merged-admin.json registradas (sin duplicar las páginas espejo). */
export function clavesDeDatos() {
  return [...new Set(entradas().map(([, c]) => c.datos))];
}

/** Todas las páginas que muestran una clave de datos dada. */
export function paginasDe(dato) {
  return entradas().filter(([, c]) => c.datos === dato).map(([, c]) => c);
}

/** La entrada principal (no espejo) de una clave de datos. */
export function principalDe(dato) {
  return entradas().find(([, c]) => c.datos === dato && c.principal)?.[1] ?? null;
}

/** Mapa { 'ruta/descuentos.json': ['clave de datos', …] } para generar-bajadas.js. */
export function mapaDescuentos() {
  const out = {};
  for (const [, c] of entradas()) {
    if (!c.descuentos) continue;
    (out[c.descuentos] ??= []).includes(c.datos) || out[c.descuentos].push(c.datos);
  }
  return out;
}

/** Categorías que publican catalog-mini.json para las guías. */
export function conCatalogMini() {
  return entradas().filter(([, c]) => c.catalogMini).map(([, c]) => c);
}

/** Categorías con descubrimiento por catálogo de Mercado Libre configurado. */
export function conDescubrir() {
  return entradas().filter(([, c]) => c.descubrir).map(([, c]) => c);
}

/** Título legible de una clave de datos. */
export function tituloDe(dato) {
  return principalDe(dato)?.titulo ?? dato;
}
