/* comparalo.mx — lista única de categorías para el buscador de escritorio (nav-search.js) y el panel móvil (site-nav.js). */
window.CMX_CATS = [
  { name: 'Suplementos',          sub: 'Proteína, Creatina, Magnesio, Complejo B, Omega 3', icon: '💊', url: '/suplementos/',                  tags: ['suplemento','nutricion','gym','vitamina','proteina','creatina','magnesio','omega','complejo b'] },
  { name: 'Bicicletas',           sub: 'Urbanas, eléctricas, montaña',                      icon: '🚲', url: '/bicis/',                        tags: ['bici','ciclo','bike','cycling','mountain','ruta','gravel','electrica'] },
  { name: 'Lentes de sol',        sub: 'Ray-Ban, Oakley, Carrera y más, por forma y micas', icon: '🕶️', url: '/lentes-de-sol/',                tags: ['lentes','lentes de sol','gafas de sol','anteojos','sunglasses','ray-ban','rayban','oakley','carrera','polaroid','vogue','persol','aviador','wayfarer','polarizados'] },
  { name: 'Motos',                sub: 'Motonetas, de trabajo, deportivas y cuatrimotos',   icon: '🏍️', url: '/motos/',                        tags: ['moto','motos','motocicleta','motoneta','scooter','cuatrimoto','atv','motocarro','italika','veloci','dinamo','mb motos','vento','bajaj','pulsar','hero','benelli','moto electrica','doble proposito','chopper'] },
  { name: 'Laptops',              sub: 'Universidad, gaming, trabajo',                      icon: '💻', url: '/laptops/',                      tags: ['laptop','computadora','notebook','portatil','pc','macbook','lenovo','hp','dell','asus','gaming','chromebook'] },
  { name: 'Electrodomésticos',    sub: 'Microondas, freidoras de aire',                     icon: '🏠', url: '/electrodomesticos/',            tags: ['electrodomestico','hogar','casa','cocina','appliance'] },
  { name: 'Microondas',           sub: 'Básico, grill, convección',                         icon: '📡', url: '/electrodomesticos/microondas/', tags: ['horno','microwave','grill'] },
  { name: 'Freidoras de Aire',    sub: 'Sin aceite, digital, compactas',                    icon: '🍟', url: '/electrodomesticos/freidoras/',  tags: ['freidora','air fryer','airfryer','freir','fry'] },
  { name: 'Android',              sub: 'Samsung, Pixel, Motorola y más',                    icon: '🤖', url: '/celulares/android/',            tags: ['samsung','google','pixel','motorola','xiaomi','redmi','celular','smartphone'] },
  { name: 'iPhone',               sub: 'iPhone 17, 18 Pro, 18 Pro Max',                     icon: '🍎', url: '/celulares/iphone/',             tags: ['apple','ios','celular'] },
  { name: 'Videojuegos',          sub: 'Consolas Nintendo, PlayStation, Xbox',              icon: '🎮', url: '/videojuegos/',                  tags: ['videojuego','juego','gaming','nintendo','playstation','xbox','ps5','switch'] },
  { name: 'Consolas',             sub: 'Switch 2, PS5, Xbox Series X',                      icon: '🕹️', url: '/videojuegos/consolas/',         tags: ['consola','console','switch','ps5','xbox','serie x'] },
  { name: 'Tecnología',           sub: 'Audífonos, smartwatches, tablets',                  icon: '🎧', url: '/tecnologia/',                   tags: ['gadget','alexa','echo','teclado','mouse','monitor','tablet','tableta','ipad'] },
  { name: 'Bocinas inteligentes', sub: 'Echo, Echo Dot, Google Nest',                       icon: '🔊', url: '/tecnologia/bocinas/',           tags: ['bocina','speaker','echo','alexa','google nest','nest','altavoz','bose','sonos'] },
  { name: 'Audífonos',            sub: 'In-ear, over-ear, true wireless',                   icon: '🎧', url: '/tecnologia/audifonos/',         tags: ['audifono','auricular','headphone','earphone','true wireless','airpods','inalambrico'] },
  { name: 'Smartwatches',         sub: 'Compatibles con iOS y Android',                     icon: '⌚', url: '/tecnologia/smartwatches/',      tags: ['smartwatch','reloj inteligente','apple watch','galaxy watch','garmin','fitbit','wearable'] },
  { name: 'Tablets',              sub: 'iPad, Galaxy Tab, Lenovo y más',                    icon: '📱', url: '/tecnologia/tablets/',           tags: ['tablet','tableta','ipad','galaxy tab','lenovo tab','huawei matepad','xiaomi pad','android','honor pad'] },
  { name: 'Lentes inteligentes', sub: 'Ray-Ban Meta, Oakley Meta y más',                   icon: '🕶️', url: '/tecnologia/lentes-inteligentes/', tags: ['lentes','gafas','smart glasses','ray-ban','rayban','meta','oakley','anteojos','camara'] },
  { name: 'Cámaras de seguridad', sub: 'Interior, exterior, solares y kits',                icon: '📹', url: '/tecnologia/camaras-de-seguridad/', tags: ['camara','camaras','seguridad','vigilancia','cctv','kit de camaras','dvr','nvr','timbre con camara','videoportero','tapo','ezviz','imou','ring','eufy','dahua'] },
  { name: 'Entretenimiento',      sub: 'Streaming y Smart TV',                              icon: '📺', url: '/entretenimiento/',              tags: ['streaming','chromecast','roku','fire tv','apple tv','google tv','smart tv','television'] },
  { name: 'Dispositivos Streaming', sub: 'Roku, Fire TV, Chromecast, Google TV, Xiaomi',   icon: '📺', url: '/entretenimiento/streaming/',    tags: ['streaming','chromecast','roku','fire tv','amazon fire','xiaomi stick','onn','google tv','apple tv'] },
  { name: 'Hogar',                sub: 'Salas, comedores y sillas',                            icon: '🛋️', url: '/hogar/',                        tags: ['hogar','casa','muebles','mueble','decoracion'] },
  { name: 'Salas y sofás',        sub: 'En L, sofá cama, modulares, reclinables',           icon: '🛋️', url: '/hogar/salas/',                  tags: ['sala','salas','sofa','sofas','sillon','sillones','sofa cama','esquinera','love seat','loveseat','futon','reclinable'] },
  { name: 'Sillas',               sub: 'Gamer, de oficina, Acapulco y plegables',                    icon: '🪑', url: '/hogar/sillas/',                 tags: ['silla','sillas','silla gamer','sillas gamer','gaming','silla de oficina','oficina','escritorio','ejecutiva','ergonomica','acapulco','plegable','plegables','camping','playa','visita','home office'] },
  { name: 'Comedores',            sub: 'De 4, 6 y 8 sillas, vidrio y extensibles',          icon: '🍽️', url: '/hogar/comedores/',              tags: ['comedor','comedores','antecomedor','mesa','mesa de comedor','juego de comedor','desayunador','periquera','comedor 4 sillas','comedor 6 sillas','comedor de vidrio','extensible'] },
  { name: 'Mascotas', sub: 'Todo para perros y más', icon: '🐾', url: '/mascotas/', tags: ['mascota','mascotas','perro','perros','animal','pet'] },
  { name: 'Perros', sub: 'Croquetas, suplementos, transportadoras', icon: '🐶', url: '/mascotas/perros/', tags: ['perro','perros','can','canino','cachorro','mascota'] },
  { name: 'Croquetas para perro', sub: 'Alimento seco por marca, etapa y tamaño de raza',   icon: '🐶', url: '/mascotas/perros/croquetas/',   tags: ['croqueta','croquetas','perro','perros','mascota','mascotas','alimento','comida para perro','dog','nupec','diamond','hills','pro plan','pedigree','purina','dog chow','beneful','kirkland','campidog'] },
  { name: 'Suplementos para perro', sub: 'Omega 3, articulares y vitaminas, por presentación y precio por pieza', icon: '🦴', url: '/mascotas/perros/suplementos/', tags: ['suplemento','suplementos','perro','perros','mascota','mascotas','omega','omega 3','aceite de salmon','glucosamina','condroitina','articular','vitaminas','colageno','probioticos','virbac','petmedica','fancy pets','labyes','holliday'] },
  { name: 'Transportadoras y mochilas para perro', sub: 'Aptas para cabina de avión, peso máximo, medidas y material', icon: '🧳', url: '/mascotas/perros/transportadoras/', tags: ['transportadora','transportadoras','mochila','mochilas','jaula','bolso','carriola','perro','perros','mascota','mascotas','avion','cabina','viaje','kennel','canil'] },
  { name: 'Juguetes para perro', sub: 'Pelotas, dispensadores de premios, tapetes olfativos y peluches', icon: '🧸', url: '/mascotas/perros/juguetes/', tags: ['juguete','juguetes','pelota','pelotas','mordedera','peluche','kong','tapete olfativo','dispensador','premios','interactivo','perro','perros','mascota','mascotas','fancy pets'] },
  { name: 'Ropa para perro', sub: 'Suéteres, chalecos, impermeables y disfraces, por contorno de pecho', icon: '🧥', url: '/mascotas/perros/ropa/', tags: ['ropa','sueter','sueteres','chamarra','abrigo','chaleco','impermeable','chubasquero','disfraz','sudadera','mameluco','playera','talla','perro','perros','mascota','mascotas'] },
  { name: 'LEGO', sub: 'Technic, Star Wars, Harry Potter, Botanicals y más', icon: '🧱', url: '/lego/', tags: ['lego','legos','bloques','ladrillos','armables','sets','juguete','juguetes','construccion','technic','star wars','harry potter','speed champions','botanicals','creator','city','classic','minifiguras'] },
  { name: 'Pokémon', sub: 'Tarjetas TCG y más', icon: '🃏', url: '/pokemon/', tags: ['pokemon','pokémon','pikachu','tcg','cartas','tarjetas','coleccionables','tazos','peluches'] },
  { name: 'Tarjetas Pokémon TCG', sub: 'Sobres, bundles, Elite Trainer Box y cajas, por formato, idioma y colección', icon: '🃏', url: '/pokemon/tarjetas-tcg/', tags: ['pokemon','pokémon','tcg','tarjetas','cartas','sobres','booster','bundle','elite trainer box','etb','mini tin','coleccionables','trading card game','prismatic evolutions','charizard','pikachu'] },
  { name: 'Peluches Pokémon', sub: 'Por personaje, tamaño y material', icon: '🧸', url: '/pokemon/peluches/', tags: ['pokemon','pokémon','peluche','peluches','pikachu','snorlax','gengar','eevee','umbreon','gyarados','lugia','pokemon center','felpa'] },
  { name: 'Tazos Pokémon', sub: 'Sets de la 1.ª generación, 3D y colecciones', icon: '🪙', url: '/pokemon/tazos/', tags: ['pokemon','pokémon','tazos','tazo','pogs','coleccion','1ra generacion','sabritas','coleccionables'] },
  { name: 'Tiendas que comparamos', sub: 'Mercado Libre, Temu, HONOR, Xiaomi, eSIM y Amazon',       icon: '🏬', url: '/tiendas/',                      tags: ['tienda','tiendas','comparar tiendas'] },
  { name: 'Temu',                   sub: 'Productos de Temu por categoría',                icon: '🛍️', url: '/tiendas/temu/',                 tags: ['temu'] },
  { name: 'HONOR',                  sub: 'Tienda oficial: celulares, tablets y relojes',   icon: '📱', url: '/tiendas/honor/',                tags: ['honor'] },
  { name: 'Xiaomi',                 sub: 'Tienda oficial: celulares, tablets, relojes y más', icon: '📱', url: '/tiendas/xiaomi/',             tags: ['xiaomi'] },
  { name: 'Mercado Libre',          sub: 'Precios, historial y avisos',                    icon: '🛒', url: '/tiendas/mercado-libre/',        tags: ['mercado libre','mercadolibre','meli'] },
  { name: 'Guías de Amazon',        sub: 'Qué comprar en Amazon México',                   icon: '📦', url: '/tiendas/amazon/',               tags: ['amazon'] },
  { name: 'Historial de precios',   sub: 'Mira si hoy está en su precio más bajo',         icon: '📉', url: '/precios/',                      tags: ['historial','historico','precio historico','minimo'] },
  { name: 'Avisos de precio',       sub: 'Recibe un correo cuando baje',                   icon: '🔔', url: '/alertas/',                      tags: ['alerta','alertas','aviso','avisos','notificacion','correo'] },
  { name: 'eSIM de viaje',          sub: 'Compara planes de datos por país',              icon: '🌐', url: '/esim/',                         tags: ['esim','e-sim','sim','chip','datos','internet','viaje','viajar','roaming','plan de datos','travel','extranjero'] },
  { name: 'Guías de compra',        sub: 'Guías de compra en Amazon México',               icon: '📦', url: '/guias-compra/',                 tags: ['guia','guias','comprar','compra','ofertas','recomendaciones','amazon'] }
];

/* Destinos directos que solo aparecen al escribir. */
window.CMX_SUBS = [
  { name: 'Celulares',   sub: 'iPhone y Android',                 icon: '📱', url: '/celulares/',                  tags: ['celular','smartphone','telefono'] },
  { name: 'Proteína',    sub: 'Whey, aislada, vegana',            icon: '💪', url: '/suplementos/proteina/',       tags: ['whey','proteina'] },
  { name: 'Creatina',    sub: 'Monohidratada, micronizada',       icon: '⚡', url: '/suplementos/creatina/',       tags: ['creatina'] },
  { name: 'Magnesio',    sub: 'Citrato, bisglicinato, L-treonato', icon: '🌙', url: '/suplementos/magnesio/',      tags: ['magnesio','dormir'] },
  { name: 'Omega 3',     sub: 'Aceite de pescado, EPA y DHA',     icon: '🐟', url: '/suplementos/omega3/',         tags: ['omega','pescado'] },
  { name: 'Complejo B',  sub: 'B12, B6, ácido fólico',            icon: '🧬', url: '/suplementos/complejo-b/',     tags: ['complejo b','b12','vitamina b'] },
  { name: 'Vitamina D',  sub: 'D3, con o sin K2',                 icon: '☀️', url: '/suplementos/vitamina-d/',     tags: ['vitamina d','d3'] },
  { name: 'Cafeteras',   sub: 'Espresso, cápsulas, automáticas',  icon: '☕', url: '/electrodomesticos/cafeteras/', tags: ['cafetera','cafe','nespresso','dolce gusto','espresso'] },
  { name: 'Estufas', sub: 'De piso, gabinete, empotrables y de mesa', icon: '🔥', url: '/electrodomesticos/estufas/', tags: ['estufa','parrilla','cocina','quemadores','estufa de gas','parrilla empotrable','anafre'] },
  { name: 'Refrigeradores', sub: 'French door, side by side, top mount', icon: '🧊', url: '/electrodomesticos/refrigeradores/', tags: ['refrigerador','refri','nevera','heladera','frigobar','french door','side by side'] },
  { name: 'Ollas Eléctricas', sub: 'Cocción lenta, presión y arroceras', icon: '🍲', url: '/electrodomesticos/ollas/', tags: ['olla','slow cooker','crock pot','crockpot','coccion lenta','olla de presion','olla express','arrocera','multiolla'] },
  { name: 'Controles',   sub: 'Para consola y PC',                icon: '🎮', url: '/videojuegos/controles/',      tags: ['control','joystick','gamepad'] },
  { name: 'Teclados y mouse gamer', sub: 'Mecánicos, inalámbricos y kits', icon: '⌨️', url: '/videojuegos/teclados-mouse/', tags: ['teclado','mouse','raton','ratón','teclado mecanico','mouse gamer','teclado gamer','razer','logitech','redragon','aula'] },
  { name: 'Juegos',      sub: 'Físicos y digitales',              icon: '👾', url: '/videojuegos/juegos/',         tags: ['juego','videojuego'] },
  { name: 'Televisiones', sub: '4K, Full HD, QLED y OLED',        icon: '📺', url: '/entretenimiento/televisiones/', tags: ['television','televisor','tv','pantalla','smart tv','4k','qled','oled','hisense','tcl','samsung','lg','roku tv','google tv'] },
  { name: 'Lavadoras', sub: 'Automáticas, semiautomáticas y de carga frontal', icon: '🧺', url: '/electrodomesticos/lavadoras/', tags: ['lavadora','lavadoras','lavasecadora'] },
  { name: 'Bicis eléctricas', sub: 'Urbanas, plegables y scooters', icon: '🚲', url: '/bicicletas/bici-electricas/', tags: ['bici electrica','ebike','e-bike','scooter'] },
  { name: 'Bicis de montaña', sub: 'Rodada, velocidades y suspensión', icon: '🚵', url: '/bicicletas/bici-montana/', tags: ['mtb','bici de montana','montana'] },
  { name: 'Bicis gravel y ruta', sub: 'Para asfalto y terracería', icon: '🚴', url: '/bicicletas/bici-ruta/', tags: ['gravel','ruta','bici de ruta'] }
];

/* ── Cómo se VE cada categoría en los buscadores (28-dic-2026) ───────────────
   Una foto de producto y sus cuentas, en vez de un emoticón. Lo usan las tres
   cajas de búsqueda y /buscar/. Las fotos son miniaturas propias
   (assets/img/categorias/); las cuentas las escribe scripts/generar-buscador.js
   en assets/data/categorias.json con cada corrida de datos. Una categoría sin
   foto sale con un icono de línea, nunca con un hueco. */
window.CMX_FOTO = {
  '/laptops/': 'laptops', '/suplementos/': 'suplementos', '/bicis/': 'hub-bicis', '/celulares/': 'celulares',
  '/celulares/android/': 'celulares_android', '/celulares/iphone/': 'celulares_iphone',
  '/electrodomesticos/': 'electrodomesticos', '/electrodomesticos/freidoras/': 'freidoras', '/electrodomesticos/microondas/': 'microondas',
  '/electrodomesticos/cafeteras/': 'cafeteras', '/electrodomesticos/estufas/': 'estufas', '/electrodomesticos/refrigeradores/': 'refrigeradores',
  '/electrodomesticos/lavadoras/': 'lavadoras', '/electrodomesticos/ollas/': 'ollas',
  '/suplementos/proteina/': 'proteina', '/suplementos/creatina/': 'creatina', '/suplementos/magnesio/': 'magnesio',
  '/suplementos/omega3/': 'omega3', '/suplementos/complejo-b/': 'complejo_b',
  '/videojuegos/': 'videojuegos', '/videojuegos/consolas/': 'videojuegos_consolas', '/videojuegos/controles/': 'videojuegos_controles',
  '/videojuegos/teclados-mouse/': 'videojuegos_teclados_mouse', '/videojuegos/juegos/': 'videojuegos_juegos',
  '/tecnologia/': 'tecnologia', '/tecnologia/bocinas/': 'tecnologia_bocinas', '/tecnologia/audifonos/': 'tecnologia_audifonos',
  '/tecnologia/smartwatches/': 'tecnologia_smartwatches', '/tecnologia/tablets/': 'tecnologia_tablets', '/tecnologia/lentes-inteligentes/': 'tecnologia_lentes', '/tecnologia/camaras-de-seguridad/': 'tecnologia_camaras',
  '/entretenimiento/': 'entretenimiento', '/entretenimiento/streaming/': 'streaming', '/entretenimiento/televisiones/': 'televisiones',
  '/bicicletas/bici-electricas/': 'bicis', '/bicicletas/bici-montana/': 'bicisMontana', '/bicicletas/bici-ruta/': 'bicisGravelRuta',
  '/motos/': 'motos', '/lego/': 'lego', '/lentes-de-sol/': 'lentes_sol',
  '/hogar/': 'hogar', '/hogar/salas/': 'hogar_salas', '/hogar/sillas/': 'hogar_sillas', '/hogar/comedores/': 'hogar_comedores', '/mascotas/': 'mascotas', '/mascotas/perros/': 'perros',
  '/mascotas/perros/croquetas/': 'mascotas_perros_croquetas', '/mascotas/perros/suplementos/': 'mascotas_perros_suplementos',
  '/mascotas/perros/transportadoras/': 'mascotas_perros_transportadoras', '/mascotas/perros/juguetes/': 'mascotas_perros_juguetes', '/mascotas/perros/ropa/': 'mascotas_perros_ropa',
  '/pokemon/': 'pokemon', '/pokemon/tarjetas-tcg/': 'pokemon_tarjetas', '/pokemon/peluches/': 'pokemon_peluches', '/pokemon/tazos/': 'pokemon_tazos'
};

/* El orden en que se enseñan sin escribir nada. Lo que no esté aquí sale al final, en «Más». */
window.CMX_GRUPOS = [
  { t: 'Celulares', u: '/celulares/', de: ['/celulares/android/', '/celulares/iphone/'] },
  { t: 'Tecnología', u: '/tecnologia/', de: ['/laptops/', '/tecnologia/tablets/', '/tecnologia/audifonos/', '/tecnologia/smartwatches/', '/tecnologia/bocinas/', '/tecnologia/lentes-inteligentes/', '/tecnologia/camaras-de-seguridad/'] },
  { t: 'Electrodomésticos', u: '/electrodomesticos/', de: ['/electrodomesticos/cafeteras/', '/electrodomesticos/freidoras/', '/electrodomesticos/microondas/', '/electrodomesticos/refrigeradores/', '/electrodomesticos/lavadoras/', '/electrodomesticos/estufas/', '/electrodomesticos/ollas/'] },
  { t: 'Entretenimiento', u: '/entretenimiento/', de: ['/entretenimiento/televisiones/', '/entretenimiento/streaming/'] },
  { t: 'Videojuegos', u: '/videojuegos/', de: ['/videojuegos/consolas/', '/videojuegos/juegos/', '/videojuegos/controles/', '/videojuegos/teclados-mouse/'] },
  { t: 'Suplementos', u: '/suplementos/', de: ['/suplementos/proteina/', '/suplementos/creatina/', '/suplementos/magnesio/', '/suplementos/omega3/', '/suplementos/complejo-b/'] },
  { t: 'Bicicletas', u: '/bicis/', de: ['/bicicletas/bici-electricas/', '/bicicletas/bici-montana/', '/bicicletas/bici-ruta/'] },
  { t: 'Motos', u: '/motos/', de: ['/motos/'] },
  { t: 'Lentes de sol', u: '/lentes-de-sol/', de: ['/lentes-de-sol/'] },
  { t: 'Mascotas', u: '/mascotas/', de: ['/mascotas/perros/croquetas/', '/mascotas/perros/suplementos/', '/mascotas/perros/transportadoras/', '/mascotas/perros/juguetes/', '/mascotas/perros/ropa/'] },
  { t: 'Hogar', u: '/hogar/', de: ['/hogar/salas/', '/hogar/sillas/', '/hogar/comedores/'] },
  { t: 'LEGO', u: '/lego/', de: ['/lego/'] },
  { t: 'Pokémon', u: '/pokemon/', de: ['/pokemon/tarjetas-tcg/', '/pokemon/peluches/', '/pokemon/tazos/'] },
  { t: 'Tiendas', u: '/tiendas/', de: ['/tiendas/mercado-libre/', '/tiendas/temu/', '/tiendas/honor/', '/tiendas/xiaomi/', '/tiendas/amazon/'] },
  { t: 'Herramientas', u: '', de: ['/precios/', '/alertas/', '/esim/', '/guias-compra/'] }
];

(function () {
  var LOGO = { '/tiendas/temu/': '/assets/img/tiendas/temu.png', '/tiendas/honor/': '/assets/img/tiendas/honor.svg', '/tiendas/xiaomi/': '/assets/img/tiendas/xiaomi.jpg', '/tiendas/mercado-libre/': '/logomercado-ic.png' };
  var T = {
    lupa: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    tienda: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6M3 10h18M9 20v-6h6v6"/>',
    curva: '<path d="M4 4v16h16M7 9l4 4 3-3 5 6"/>',
    aviso: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
    globo: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    guia: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h6"/>',
    caja: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>'
  };
  var IC = { '/tiendas/': 'tienda', '/tiendas/amazon/': 'guia', '/precios/': 'curva', '/alertas/': 'aviso', '/esim/': 'globo', '/guias-compra/': 'guia', buscar: 'lupa' };
  var D = null, P = null;
  function num(n) { return Number(n).toLocaleString('es-MX'); }

  /* El cuadro de la izquierda: foto, logo de la tienda o icono de línea. */
  window.CMX_VIS = function (url) {
    var f = window.CMX_FOTO[url], src = f ? '/assets/img/categorias/' + f + '.webp' : LOGO[url];
    return '<span class="cmx-cv' + (src ? '' : ' cmx-cv--ic') + '" aria-hidden="true">' + (src
      ? '<img src="' + src + '" alt="" loading="lazy" decoding="async">'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + T[IC[url] || 'caja'] + '</svg>') + '</span>';
  };
  /* [productos, cuántos bajaron de precio] o null si no se sabe. */
  window.CMX_NUM = function (url) { return D && D.rutas[url] || null; };
  /* «163 productos · 66 bajaron de precio»; sin cuentas, la descripción de siempre. */
  window.CMX_META = function (url, sub) {
    var n = window.CMX_NUM(url);
    if (!n) return String(sub || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return num(n[0]) + (n[0] === 1 ? ' producto' : ' productos')
      + (n[1] ? '<i class="cmx-cb">' + num(n[1]) + (n[1] === 1 ? ' bajó de precio' : ' bajaron de precio') + '</i>' : '');
  };
  window.CMX_CARGA = function (fn) {
    if (D) { fn(); return; }
    if (!P) P = fetch('/assets/data/categorias.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { D = j && j.rutas ? j : null; }).catch(function () {});
    P.then(function () { if (D) fn(); });
  };

  /* Un producto lleva SU foto, nunca la de la categoría: sería enseñar otro producto. Sale del
     catálogo de /avisos/ (el índice del buscador no trae fotos) y se rellena al llegar. */
  var CAT = {};
  window.CMX_VIS_PROD = function (p) {
    return '<span class="cmx-cv" aria-hidden="true" data-fk="' + String(p.cat.f || p.cat.k).replace(/"/g, '') + '" data-fi="' + String(p.id).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"></span>';
  };
  window.CMX_FOTOS_PROD = function (raiz) {
    [].forEach.call(raiz.querySelectorAll('.cmx-cv[data-fk]'), function (el) {
      var k = el.getAttribute('data-fk');
      CAT[k] = CAT[k] || fetch('/assets/data/avisos/' + encodeURIComponent(k) + '.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      CAT[k].then(function (j) {
        var it = j && j.items && j.items[el.getAttribute('data-fi')];
        if (!it || !it.i || el.firstChild) return;
        var im = document.createElement('img');
        im.alt = ''; im.decoding = 'async'; im.referrerPolicy = 'no-referrer';
        im.src = /mlstatic\.com/.test(it.i) ? it.i.replace(/-[A-Z]\.(webp|jpe?g)$/, '-V.webp') : it.i;
        im.onerror = function () { im.remove(); };
        el.appendChild(im);
      });
    });
  };

  if (typeof document === 'undefined') return; // sync-site.js lo lee desde Node
  var st = document.createElement('style');
  st.textContent = '.cmx-cv{flex-shrink:0;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:52px;height:52px;padding:5px;background:#fff;border:1px solid #e6e9e7;border-radius:10px;color:#006847}'
    + '.cmx-cv img{display:block;width:100%;height:100%;max-width:100%;object-fit:contain;margin:0;border-radius:0}'
    + '.cmx-cv--ic{background:#f0f8f3;border-color:#dcebe3}.cmx-cv svg{width:24px;height:24px;display:block}'
    + '.cmx-cb{display:block;font-style:normal;font-weight:700;color:#006847}';
  document.head.appendChild(st);
})();

(window.__cmxQ || []).forEach(function (fn) { try { fn(); } catch (e) {} });
window.__cmxQ = [];
