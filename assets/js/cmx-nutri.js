/* cmx-nutri.js — la etiqueta nutrimental verificada en el listado (compartido por las categorías de
 * suplementos). Fuente ÚNICA de `badge` y `extra` para el CmxList de cada página, para no repetir el
 * mismo bloque en seis listados.
 *
 * Los datos los escribe scripts/sync-nutrimental-paginas.mjs en `var CMX_NUTRI` (global de la página),
 * SOLO para los productos con etiqueta verificada y SOLO si la categoría tiene el candado de
 * publicación encendido (categorias.js: nutriPublicar). Aquí solo se pinta.
 *
 * Uso en la página, dentro de CmxList.init({...}):
 *   badge: function (p) { return window.cmxNutri.badge(p); },
 *   extra: function (p) { return window.cmxNutri.extra(p, precio); },   // precio(p) → número|null
 *
 * El botón NO expande la tarjeta: abre un recuadro emergente (lo hace cmx-list.js, nutModal), con el
 * contenido que viaja en un <div class="cl-nutri-src" hidden> dentro de la tarjeta.
 *
 * Se carga sin defer, junto a cmx-list.js y antes del inline que llama a CmxList.init, para estar listo
 * cuando se pinta la primera tarjeta.
 */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function peso(n) { return '$' + Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function num(v) { if (v == null || v === '') return null; var n = Number(String(v).replace(/[^\d.]/g, '')); return isFinite(n) ? n : null; }

  // Nombres legibles de las claves de `valores`. Superset de las categorías de suplementos; lo que no
  // esté aquí se pinta con la clave «humanizada» (guiones bajos → espacios).
  var NLAB = {
    // comunes
    energia_kcal: 'Energía (kcal)', energia_kj: 'Energía (kJ)', proteinas_g: 'Proteínas (g)',
    grasas_g: 'Grasas totales (g)', grasas_saturadas_g: 'Grasas saturadas (g)', grasas_monoinsaturadas_g: 'Grasas monoinsaturadas (g)',
    grasas_poliinsaturadas_g: 'Grasas poliinsaturadas (g)', grasas_trans_g: 'Grasas trans (g)', colesterol_mg: 'Colesterol (mg)',
    carbohidratos_g: 'Carbohidratos (g)', fibra_g: 'Fibra (g)', azucares_g: 'Azúcares (g)', azucares_anadidos_g: 'Azúcares añadidos (g)', sodio_mg: 'Sodio (mg)',
    // omega 3
    aceite_pescado_mg: 'Aceite de pescado (mg)', aceite_salmon_mg: 'Aceite de salmón (mg)', aceite_krill_mg: 'Aceite de krill (mg)',
    aceite_linaza_mg: 'Aceite de linaza (mg)', aceite_oregano_mg: 'Aceite de orégano (mg)', aceite_semilla_negra_mg: 'Aceite de semilla negra (mg)',
    epa_mg: 'EPA (mg)', dha_mg: 'DHA (mg)', epa_dha_mg: 'EPA + DHA (mg)', otros_omega3_mg: 'Otros omega 3 (mg)', otros_acidos_grasos_mg: 'Otros ácidos grasos (mg)',
    omega3_mg: 'Omega 3 (mg)', omega6_mg: 'Omega 6 (mg)', omega9_mg: 'Omega 9 (mg)', ala_mg: 'ALA (mg)', fosfolipidos_mg: 'Fosfolípidos (mg)',
    astaxantina_mg: 'Astaxantina (mg)', resveratrol_mg: 'Resveratrol (mg)', aceite_omega3_mg: 'Aceite de omega 3 (mg)', coenzima_q10_mg: 'Coenzima Q10 (mg)', colina_mg: 'Colina (mg)',
    esteres_esteroles_vegetales_mg: 'Ésteres de esteroles vegetales (mg)', beta_sitosterol_mg: 'Beta-sitosterol (mg)',
    epa_krill_mg: 'EPA de krill (mg)', dha_krill_mg: 'DHA de krill (mg)', epa_pescado_mg: 'EPA de pescado (mg)', dha_pescado_mg: 'DHA de pescado (mg)',
    // proteína
    proteina_g: 'Proteína (g)', bcaa_g: 'BCAA (g)', bcaa_mg: 'BCAA (mg)', leucina_mg: 'Leucina (mg)', glutamina_mg: 'Glutamina (mg)',
    aminoacidos_g: 'Aminoácidos (g)', calcio_mg: 'Calcio (mg)', hierro_mg: 'Hierro (mg)', potasio_mg: 'Potasio (mg)',
    // magnesio
    magnesio_mg: 'Magnesio (mg)', magnesio_elemental_mg: 'Magnesio elemental (mg)', complejo_magnesio_mg: 'Complejo de magnesio (mg)',
    citrato_magnesio_mg: 'Citrato de magnesio (mg)', glicinato_magnesio_mg: 'Glicinato de magnesio (mg)', bisglicinato_magnesio_mg: 'Bisglicinato de magnesio (mg)',
    treonato_magnesio_mg: 'L-treonato de magnesio (mg)', malato_magnesio_mg: 'Malato de magnesio (mg)', taurato_magnesio_mg: 'Taurato de magnesio (mg)',
    gluconato_magnesio_mg: 'Gluconato de magnesio (mg)', oxido_magnesio_mg: 'Óxido de magnesio (mg)', cloruro_magnesio_mg: 'Cloruro de magnesio (mg)',
    lactato_magnesio_mg: 'Lactato de magnesio (mg)', orotato_magnesio_mg: 'Orotato de magnesio (mg)', magnesio_marino_mg: 'Magnesio marino (mg)',
    estearato_magnesio_mg: 'Estearato de magnesio (mg)', citrato_potasio_mg: 'Citrato de potasio (mg)', piperina_mg: 'Piperina (mg)', pimienta_negra_mg: 'Pimienta negra (mg)',
    teanina_mg: 'L-teanina (mg)', manzanilla_mg: 'Manzanilla (mg)', melatonina_mg: 'Melatonina (mg)', pasiflora_mg: 'Pasiflora (mg)', valeriana_mg: 'Valeriana (mg)',
    melena_leon_mg: 'Melena de león (mg)', camu_camu_mg: 'Camu camu (mg)', acerola_mg: 'Acerola (mg)', colageno_mg: 'Colágeno (mg)', alfa_gpc_mg: 'Alfa-GPC (mg)',
    mezcla_liposomal_mg: 'Mezcla liposomal (mg)', minerales_traza_mg: 'Minerales traza (mg)', gaba_mg: 'GABA (mg)', gluconato_zinc_mg: 'Gluconato de zinc (mg)',
    estevia_mg: 'Estevia (mg)', sucralosa_mg: 'Sucralosa (mg)', semilla_uva_mg: 'Semilla de uva (mg)', platano_mg: 'Plátano (mg)', brocoli_mg: 'Brócoli (mg)',
    espinaca_mg: 'Espinaca (mg)', manzana_mg: 'Manzana (mg)', acido_malico_mg: 'Ácido málico (mg)', lactobacilos_millones: 'Lactobacilos (millones)',
    proteina_soya_mg: 'Proteína de soya (mg)', carbonato_calcio_mg: 'Carbonato de calcio (mg)',
    // creatina
    creatina_g: 'Creatina (g)', creatina_mg: 'Creatina (mg)', creatina_monohidrato_g: 'Creatina monohidrato (g)',
    creatina_hcl_mg: 'Creatina HCl (mg)', creatina_acido_libre_mg: 'Creatina de ácido libre (mg)', astragin_mg: 'AstraGin® (mg)',
    // vitamina D
    vitamina_d_ui: 'Vitamina D (UI)', vitamina_d_mcg: 'Vitamina D (mcg)', vitamina_d3_ui: 'Vitamina D3 (UI)', vitamina_d3_mcg: 'Vitamina D3 (mcg)',
    vitamina_k2_mcg: 'Vitamina K2 (mcg)',
    // complejo B
    vitamina_b1_mg: 'Vitamina B1 (mg)', vitamina_b2_mg: 'Vitamina B2 (mg)', vitamina_b3_mg: 'Vitamina B3 (mg)',
    vitamina_b5_mg: 'Vitamina B5 (mg)', vitamina_b6_mg: 'Vitamina B6 (mg)', vitamina_b7_mcg: 'Vitamina B7 / Biotina (mcg)',
    vitamina_b9_mcg: 'Vitamina B9 / Ácido fólico (mcg)', vitamina_b12_mcg: 'Vitamina B12 (mcg)',
    acido_folico_mcg: 'Ácido fólico (mcg)', biotina_mcg: 'Biotina (mcg)', acido_pantotenico_mg: 'Ácido pantoténico (mg)', niacina_mg: 'Niacina (mg)',
    vitamina_c_mg: 'Vitamina C (mg)', zinc_mg: 'Zinc (mg)', folato_efd_mcg: 'Folato, en equivalentes de folato (mcg EFD)',
    vitamina_a_mcg: 'Vitamina A (mcg)', vitamina_e_mg: 'Vitamina E (mg)', vitamina_k_mcg: 'Vitamina K (mcg)', inositol_mg: 'Inositol (mg)',
    bitartrato_colina_mg: 'Bitartrato de colina (mg)', paba_mg: 'PABA (mg)', benfotiamina_mg: 'Benfotiamina (mg)', mezcla_mg: 'Mezcla patentada (mg)',
    betabel_mg: 'Betabel (mg)', curcuma_mg: 'Raíz de cúrcuma (mg)', inulina_mg: 'Inulina de agave (mg)', arandano_mg: 'Arándano (mg)', te_verde_mg: 'Té verde (mg)',
    germen_trigo_mg: 'Aceite de germen de trigo (mg)', calcio_coral_mg: 'Calcio de coral (mg)', lecitina_soya_mg: 'Lecitina de soya (mg)',
    gluconato_calcio_mg: 'Gluconato de calcio (mg)', sulfato_ferroso_mg: 'Sulfato ferroso (mg)', extracto_manzana_mg: 'Extracto de manzana (mg)',
    extracto_papaya_mg: 'Extracto de papaya (mg)', extracto_cereza_mg: 'Extracto de cereza (mg)',
    // minerales, aminoácidos y otros que traen las etiquetas
    grasas_trans_mg: 'Grasas trans (mg)', otras_grasas_g: 'Otras grasas (g)', aceite_aguacate_g: 'Aceite de aguacate (g)',
    fosforo_mg: 'Fósforo (mg)', cobre_mg: 'Cobre (mg)', cloruro_mg: 'Cloruro (mg)', probioticos_ufc: 'Probióticos (UFC)',
    acido_aspartico_mg: 'Ácido aspártico (mg)', arginina_mg: 'Arginina (mg)', lisina_mg: 'Lisina (mg)', fenilalanina_mg: 'Fenilalanina (mg)',
    valina_mg: 'Valina (mg)', isoleucina_mg: 'Isoleucina (mg)', serina_mg: 'Serina (mg)', prolina_mg: 'Prolina (mg)', alanina_mg: 'Alanina (mg)',
    glicina_mg: 'Glicina (mg)', tirosina_mg: 'Tirosina (mg)', treonina_mg: 'Treonina (mg)', histidina_mg: 'Histidina (mg)', cisteina_mg: 'Cisteína (mg)',
    metionina_mg: 'Metionina (mg)', triptofano_mg: 'Triptófano (mg)', asparagina_mg: 'Asparagina (mg)', acido_hialuronico_mg: 'Ácido hialurónico (mg)',
    myo_inositol_g: 'Myo-inositol (g)', d_chiro_inositol_mg: 'D-chiro-inositol (mg)',
  };
  var PIEZA = { capsulas: ['cápsula', 'cápsulas'], gomitas: ['gomita', 'gomitas'], tabletas: ['tableta', 'tabletas'], ml: ['ml', 'ml'], sobres: ['sobre', 'sobres'] };
  function nlabel(k) { return NLAB[k] || String(k).replace(/_/g, ' '); }

  function de(p) { return (window.CMX_NUTRI && p) ? window.CMX_NUTRI[p.id] : null; }
  function badge(p) { return de(p) ? 'Etiqueta nutrimental verificada' : null; }

  /* Arma el botón de la tarjeta + el contenido del recuadro (oculto hasta el clic). `priceFn(p)`
     devuelve el precio vivo para los costos; si no se pasa, se omiten los costos. */
  function extra(p, priceFn, sinBoton) {   // sinBoton: la página abre el recuadro desde la etiqueta de arriba
    var n = de(p); if (!n) return '';
    var rows = '';
    Object.keys(n.valores || {}).forEach(function (k) { var v = n.valores[k]; if (v === '' || v == null) return; rows += '<tr><th>' + esc(nlabel(k)) + '</th><td>' + esc(v) + '</td></tr>'; });
    /* `porcion` y `unidades` no significan lo mismo en todas las categorías (n.medida, de
       nutriPorcion en categorias.js): en cápsulas son «2 cápsulas» y «60 cápsulas por envase»; en
       polvo son «30.5 gramos» y ya las PORCIONES del bote. Dividir gramos entre porciones daba
       «30.5 cápsulas · 1 porción» y un costo por porción disparatado. Sin medida no se calcula. */
    var uni = num(n.unidades), por = num(n.porcion);
    var serv = n.medida === 'g' ? uni : (PIEZA[n.medida] && uni && por) ? Math.floor(uni / por) : null; // una porción incompleta no es porción
    /* La tarjeta ya enseña su costo por porción con p.porciones: si la etiqueta dice otra cantidad,
       aquí no se da un segundo costo distinto del mismo producto. */
    var cuadra = serv && (!p.porciones || Math.round(Number(p.porciones)) === Math.round(serv));
    var pr = priceFn && cuadra && !n.kit ? /* n.kit: el precio incluye otro producto */ priceFn(p) : null;
    var epadha = (Number(n.valores && n.valores.epa_mg) || 0) + (Number(n.valores && n.valores.dha_mg) || 0);
    if (num(n.porcion) === 100 && n.medida === 'g') por = null; // tabla por 100 g, sin porción definida
    var cps = (pr && serv) ? pr / Math.round(serv) : null; // porciones enteras, igual que la tarjeta
    if (!epadha) epadha = Number(n.valores && n.valores.epa_dha_mg) || 0; // la tabla los da sumados
    var cpg = (cps != null && epadha > 0) ? cps / epadha * 1000 : null;
    var eco = '';
    if (cps != null) eco += '<li><b>Costo por porción:</b> ' + peso(cps) + '</li>';
    if (cpg != null) eco += '<li><b>Costo por 1 g de EPA+DHA:</b> ' + peso(cpg) + '</li>';
    var porcTxt = n.medida === 'g'
      ? [por ? 'Porción: ' + esc(n.porcion) + ' g' : '', serv ? esc(n.unidades) + ' porciones por envase' : ''].filter(Boolean).join(' · ')
      : (n.porcion ? 'Porción: ' + esc(n.porcion) + (PIEZA[n.medida] ? ' ' + PIEZA[n.medida][por === 1 ? 0 : 1] : '') : '') + (n.unidades ? ((n.porcion ? ' · ' : '') + esc(n.unidades) + ' por envase' + (serv ? ' (' + serv + ' porciones)' : '')) : '');
    var vit = (n.vitaminas || []).map(function (v) { return esc((v.nombre || '') + (v.cantidad ? ' (' + v.cantidad + ')' : '')); }).filter(Boolean).join(', ');
    var ing = (n.ingredientes || []).map(esc).filter(Boolean).join(', ');
    var img = n.etiquetaImg ? '<button type="button" class="cl-nutri-img" data-nutimg="' + esc(n.etiquetaImg) + '" data-nutname="' + esc(p.nombre) + '"><img src="' + esc(n.etiquetaImg) + '" alt="Etiqueta nutrimental de ' + esc(p.nombre) + '" loading="lazy" referrerpolicy="no-referrer"><span>Ampliar etiqueta</span></button>' : '';
    return (sinBoton ? '' : '<button type="button" class="cl-nutri-trigger" data-nutri-open>Datos de la etiqueta nutrimental</button>') +
      '<div class="cl-nutri-src" hidden>' +
        '<h4 class="cl-nutri-h">Etiqueta nutrimental · ' + esc(p.nombre) + '</h4>' +
        '<div class="cl-nutri-bd">' + img +
          '<div class="cl-nutri-data">' +
            (porcTxt ? '<p class="cl-nutri-porc">' + porcTxt + '</p>' : '') +
            (n.aviso ? '<p class="cl-nutri-aviso"><b>Ojo:</b> ' + esc(n.aviso) + '</p>' : '') +
            (rows ? '<table class="cl-nutri-tbl"><caption>' + (num(n.porcion) === 100 && n.medida === 'g' ? 'Por 100 g' : 'Por porción') + '</caption><tbody>' + rows + '</tbody></table>' : '') +
            (eco ? '<ul class="cl-nutri-eco">' + eco + '</ul>' : '') +
            (vit ? '<p class="cl-nutri-x"><b>Vitaminas:</b> ' + vit + '</p>' : '') +
            (ing ? '<p class="cl-nutri-x"><b>Ingredientes:</b> ' + ing + '</p>' : '') +
            '<p class="cl-nutri-note">Leído de la foto de la etiqueta que publica Mercado Libre. No sustituye la información del empaque ni es consejo médico.</p>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* Un valor por porción de la etiqueta VERIFICADA, como número, o null. Para que la tabla, el orden
     y la comparativa de cada página puedan caer en la etiqueta cuando el campo del producto está
     vacío (p. ej. los krill traen EPA/DHA en la etiqueta pero no en `p.epa`). No inventa nada: solo
     lee lo verificado. Uso: cmxNutri.val(p, 'epa_mg'). */
  function val(p, clave) { var n = de(p); var v = n && n.valores ? n.valores[clave] : null; return num(v); }

  /* La foto de la etiqueta como segunda imagen de la tarjeta (cfg.foto2 de cmx-list.js). */
  function chica(u) { return /mlstatic\.com/.test(u) ? String(u).replace(/-F\.jpg$/, '-O.webp') : u; }
  function foto(p) { var n = de(p); return n && n.etiquetaImg ? { img: chica(n.etiquetaImg), t: 'Tabla nutrimental', alt: 'Tabla nutrimental de ' + p.nombre } : null; }

  /* Renglones de la tabla nutrimental para la comparativa. Quien no la publica no enseña cifras aquí:
     se dice que no la publica. `omite`: claves que la página ya compara arriba. */
  function filas(ps, omite) {
    if (!ps.some(de)) return [];
    var falta = function (p) { return de(p) ? 'Su tabla no lo dice' : 'No publica su tabla nutrimental'; };
    var out = [{ grupo: 'Tabla nutrimental, por porción', nota: 'Leída de la foto de la etiqueta. Cada marca define su porción: compárala antes que las demás cifras.' },
      { label: 'Foto de la etiqueta', icon: 'tag', html: function (p) {
        var n = de(p);
        if (!n || !n.etiquetaImg) return '<span class="cl-et-no">No publica su tabla nutrimental<small>Sus datos son los del vendedor</small></span>';
        return '<button type="button" class="cl-et" data-nutimg="' + esc(n.etiquetaImg) + '" data-nutname="' + esc(p.nombre) + '"><img src="' + esc(chica(n.etiquetaImg)) + '" alt="Tabla nutrimental de ' + esc(p.nombre) + '" loading="lazy" referrerpolicy="no-referrer"><span>Ampliar</span></button>';
      } },
      { label: 'Tamaño de la porción', icon: 'tag', falta: falta, get: function (p) {
        var n = de(p); if (!n || !n.porcion) return null;
        return n.medida === 'g' ? n.porcion + ' g' : PIEZA[n.medida] ? n.porcion + ' ' + PIEZA[n.medida][num(n.porcion) === 1 ? 0 : 1] : n.porcion;
      } }], claves = [];
    ps.forEach(function (p) { var n = de(p); Object.keys((n && n.valores) || {}).forEach(function (k) { if (claves.indexOf(k) < 0 && (omite || []).indexOf(k) < 0 && k !== 'energia_kj') claves.push(k); }); });
    claves.forEach(function (k) {
      var m = /^(.*) \(([^)]+)\)$/.exec(nlabel(k));
      out.push({ label: m ? m[1] : nlabel(k), icon: 'tag', falta: falta, get: function (p) { var n = de(p), v = n && n.valores ? n.valores[k] : null; return v == null || v === '' ? null : v + (m ? ' ' + m[2] : ''); } });
    });
    var lista = function (n) { return ((n && n.vitaminas) || []).map(function (v) { return (v.nombre || '') + (v.cantidad ? ' (' + v.cantidad + ')' : ''); }).filter(Boolean).join(', ') || null; };
    out.push({ label: 'Vitaminas', icon: 'tag', largo: true, falta: falta, get: function (p) { return lista(de(p)); } });
    out.push({ label: 'Ingredientes', icon: 'tag', largo: true, falta: falta, get: function (p) { var n = de(p); return ((n && n.ingredientes) || []).join(', ') || null; } });
    if (ps.some(function (p) { return de(p) && de(p).aviso; })) out.push({ label: 'Ojo con esta etiqueta', icon: 'tag', html: function (p) { var n = de(p); return n && n.aviso ? '<span class="cl-et-ojo">' + esc(n.aviso) + '</span>' : '<span class="cl-et-na">—</span>'; } });
    return out;
  }

  window.cmxNutri = { foto: foto, filas: filas, de: de, badge: badge, extra: extra, nlabel: nlabel, val: val };
})();
