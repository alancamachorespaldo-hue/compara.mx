/**
 * i18n.mjs — textos de Compáralo eSIM en español, inglés y alemán.
 *
 * `UI[lang]` viaja tal cual a la página (JSON en <script id="esim-cfg">) y lo usan la
 * generación estática (scripts/generar-esim.mjs) y el navegador (assets/js/cmx-esim.js):
 * así un botón nunca queda en un idioma y su filtro en otro.
 * `ED[lang]` es el contenido editorial: solo lo usa la generación estática.
 *
 * Reglas: no se traducen marcas ni nombres de plan (el nombre del plan va SIEMPRE tal como lo
 * escribe el proveedor); los términos legales del proveedor se citan en su idioma original.
 * Plantillas con {llave}; `fmt()` las rellena.
 */
export const LANGS = ['es', 'en', 'de'];
export const LOCALE = { es: 'es-MX', en: 'en', de: 'de-DE' };
export const HTML_LANG = { es: 'es-MX', en: 'en', de: 'de' };
export const OG_LOCALE = { es: 'es_MX', en: 'en_US', de: 'de_DE' };
export const fmt = (s, o = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (o[k] ?? ''));

export const UI = {
  es: {
    langName: 'Español', idioma: 'Idioma', sugerirIdioma: 'Esta página también está en {idioma}.', cambiar: 'Cambiar', quedarme: 'Seguir en español',
    destino: '¿A dónde viajas?', elegirDestino: 'Elige un país', populares: 'Destinos frecuentes', verPagina: 'Ver la página de {pais}',
    planes1: '1 plan', planesN: '{n} planes', paraDestino: 'para {pais}', sinPlanes: 'Todavía no tenemos planes de nuestros proveedores para {pais}.', sinFiltro: 'Ningún plan cumple con estos filtros.', quitarFiltros: 'Quitar filtros',
    cargando: 'Cargando planes…', errorCarga: 'No pudimos cargar los planes. Vuelve a intentarlo en un momento.',
    seg_total: 'Datos totales', seg_diario: 'Por día', seg_ilimitado: 'Ilimitados (uso justo)', seg_numero: 'Con número de teléfono', seg_gratis: 'Gratis con condiciones',
    segAyuda_total: 'Un paquete de GB para toda la vigencia.', segAyuda_diario: 'Un tope de datos que se renueva cada día; el precio es por día.', segAyuda_ilimitado: 'Datos a máxima velocidad hasta un tope; después siguen, pero a velocidad reducida.', segAyuda_numero: 'Incluyen un número de teléfono local, según el proveedor.', segAyuda_gratis: 'Promociones con requisitos: léelos antes de pedirla.',
    filtros: 'Filtros', limpiar: 'Limpiar', aplicar: 'Ver planes', proveedor: 'Proveedor', cobertura: 'Cobertura', soloPais: 'Solo este país', regional: 'Regional (varios países)',
    datos: 'Datos', vigencia: 'Vigencia', extras: 'Lo que dice el proveedor', red5g: '5G indicado', recargable: 'Recargable', hotspotF: 'Permite compartir datos (hotspot)',
    hasta1: 'Hasta 1 GB', r1a5: '1 a 5 GB', r5a10: '5 a 10 GB', r10a20: '10 a 20 GB', mas20: 'Más de 20 GB', v1a3: '1 a 3 días', v4a7: '4 a 7 días', v8a15: '8 a 15 días', v16a30: '16 a 30 días', mas30: 'Más de 30 días',
    ordenar: 'Ordenar', o_precio: 'Precio', o_gb: 'Precio por GB', o_datos: 'Más datos', o_dias: 'Más días',
    moneda: 'Ver también en', soloOriginal: 'Solo moneda original',
    fxNota: 'Conversión orientativa con el tipo de cambio de referencia del {fecha} ({fuente}). El proveedor cobra en su moneda y puede aplicar impuestos, cargos o su propio tipo de cambio.',
    fxVieja: 'El tipo de cambio es del {fecha}: puede estar desactualizado.', fxNo: 'Sin tipo de cambio disponible: se muestra solo la moneda del proveedor.',
    ordenConv: 'El orden por precio usa la conversión orientativa, porque los proveedores cobran en monedas distintas.',
    gb: 'GB', mb: 'MB', dia: 'día', dias: 'días', porDia: 'por día', alDia: 'al día', ilimitado: 'Ilimitado',
    c_cob: 'Cobertura', c_soloPais: 'Solo {pais}', c_region: '{region}: {n} países', c_verPaises: 'Ver países', c_red: 'Red', c_ops: 'Operadores', c_hotspot: 'Hotspot', c_recarga: 'Recarga', c_recargaDias: 'Sí, para extender días', c_recargaDatos: 'Sí, para sumar datos',
    c_tel: 'Número de teléfono', c_kyc: 'Verificación de identidad', c_kycNo: 'No requerida, según el proveedor', si: 'Sí', no: 'No', nd: 'Dato no proporcionado',
    c_fup: '{gb} GB {periodo} a máxima velocidad; después, {vel}', c_fupDia: 'al día', c_fupTotal: 'en total', c_fupNombre: 'según el nombre del plan',
    c_diario: '{gb} {u} al día durante {dias}', c_trasTope: 'Al agotar el tope diario: {vel}', c_trasTopeND: 'Qué pasa al agotar el tope diario: dato no proporcionado',
    porGB: '≈ {x} por GB', porDiaX: '≈ {x} por día', ver: 'Ver en {tienda}', disponibilidad: 'Consulta precio final y disponibilidad en {tienda}.',
    comparar: 'Comparar', quitar: 'Quitar', compararN: 'Comparar ({n})', maxComparar: 'Puedes comparar hasta 4 planes.', cerrar: 'Cerrar', limpiarSel: 'Vaciar',
    cmpTitulo: 'Comparación de planes', cmpTipo: 'Tipo de plan', cmpPlan: 'Plan (nombre del proveedor)', cmpPrecio: 'Precio', cmpConv: 'Conversión orientativa', cmpUnit: 'Precio por GB o por día', cmpAviso: 'Ojo: estos planes son de tipos distintos; su precio no se compara directamente.',
    g_badge: 'Gratis con condiciones', g_nuevos: 'Solo para usuarios nuevos', g_app: 'Se reclama en la app de {tienda}', g_metodo: 'Cómo se pide: {m}', g_terminos: 'Condiciones del proveedor (en inglés)',
    actualizado: 'Catálogo de {tienda}: {fecha}', disclosure: 'Enlaces de afiliado: si compras un plan desde aquí, comparalo.mx puede recibir una comisión del proveedor, sin costo extra para ti. No cambia el orden ni lo que mostramos.', avisoCompleto: 'Aviso de afiliados',
    soloUnProveedor: 'Por ahora solo {tienda} tiene planes publicados para este destino.',
  },
  en: {
    langName: 'English', idioma: 'Language', sugerirIdioma: 'This page is also available in {idioma}.', cambiar: 'Switch', quedarme: 'Stay in English',
    destino: 'Where are you travelling?', elegirDestino: 'Choose a country', populares: 'Popular destinations', verPagina: 'See the {pais} page',
    planes1: '1 plan', planesN: '{n} plans', paraDestino: 'for {pais}', sinPlanes: 'We don’t have plans from our providers for {pais} yet.', sinFiltro: 'No plan matches these filters.', quitarFiltros: 'Clear filters',
    cargando: 'Loading plans…', errorCarga: 'We couldn’t load the plans. Please try again in a moment.',
    seg_total: 'Total data', seg_diario: 'Daily', seg_ilimitado: 'Unlimited (fair use)', seg_numero: 'With phone number', seg_gratis: 'Free, with conditions',
    segAyuda_total: 'One data allowance for the whole validity.', segAyuda_diario: 'A data cap that resets every day; the price is per day.', segAyuda_ilimitado: 'Full speed up to a cap; after that data keeps working at reduced speed.', segAyuda_numero: 'Include a local phone number, according to the provider.', segAyuda_gratis: 'Promotions with requirements: read them before claiming.',
    filtros: 'Filters', limpiar: 'Clear', aplicar: 'Show plans', proveedor: 'Provider', cobertura: 'Coverage', soloPais: 'This country only', regional: 'Regional (several countries)',
    datos: 'Data', vigencia: 'Validity', extras: 'What the provider states', red5g: '5G stated', recargable: 'Top-up available', hotspotF: 'Hotspot / tethering allowed',
    hasta1: 'Up to 1 GB', r1a5: '1 to 5 GB', r5a10: '5 to 10 GB', r10a20: '10 to 20 GB', mas20: 'More than 20 GB', v1a3: '1 to 3 days', v4a7: '4 to 7 days', v8a15: '8 to 15 days', v16a30: '16 to 30 days', mas30: 'More than 30 days',
    ordenar: 'Sort', o_precio: 'Price', o_gb: 'Price per GB', o_datos: 'Most data', o_dias: 'Longest validity',
    moneda: 'Also show in', soloOriginal: 'Original currency only',
    fxNota: 'Indicative conversion using the reference exchange rate of {fecha} ({fuente}). The provider charges in its own currency and may add taxes, fees or apply its own rate.',
    fxVieja: 'The exchange rate is from {fecha} and may be out of date.', fxNo: 'No exchange rate available: only the provider’s currency is shown.',
    ordenConv: 'Sorting by price uses the indicative conversion, because providers charge in different currencies.',
    gb: 'GB', mb: 'MB', dia: 'day', dias: 'days', porDia: 'per day', alDia: 'per day', ilimitado: 'Unlimited',
    c_cob: 'Coverage', c_soloPais: '{pais} only', c_region: '{region}: {n} countries', c_verPaises: 'Show countries', c_red: 'Network', c_ops: 'Carriers', c_hotspot: 'Hotspot', c_recarga: 'Top-up', c_recargaDias: 'Yes, to add days', c_recargaDatos: 'Yes, to add data',
    c_tel: 'Phone number', c_kyc: 'ID verification', c_kycNo: 'Not required, according to the provider', si: 'Yes', no: 'No', nd: 'Not provided',
    c_fup: '{gb} GB {periodo} at full speed, then {vel}', c_fupDia: 'per day', c_fupTotal: 'in total', c_fupNombre: 'according to the plan name',
    c_diario: '{gb} {u} per day for {dias}', c_trasTope: 'After the daily cap: {vel}', c_trasTopeND: 'What happens after the daily cap: not provided',
    porGB: '≈ {x} per GB', porDiaX: '≈ {x} per day', ver: 'View on {tienda}', disponibilidad: 'Check the final price and availability on {tienda}.',
    comparar: 'Compare', quitar: 'Remove', compararN: 'Compare ({n})', maxComparar: 'You can compare up to 4 plans.', cerrar: 'Close', limpiarSel: 'Clear',
    cmpTitulo: 'Plan comparison', cmpTipo: 'Plan type', cmpPlan: 'Plan (provider’s name)', cmpPrecio: 'Price', cmpConv: 'Indicative conversion', cmpUnit: 'Price per GB or per day', cmpAviso: 'Note: these plans are of different types, so their prices are not directly comparable.',
    g_badge: 'Free, with conditions', g_nuevos: 'New users only', g_app: 'Claimed in the {tienda} app', g_metodo: 'How to claim: {m}', g_terminos: 'Provider’s terms',
    actualizado: '{tienda} catalogue: {fecha}', disclosure: 'Affiliate links: if you buy a plan through this page, comparalo.mx may earn a commission from the provider at no extra cost to you. It doesn’t change the order or what we show.', avisoCompleto: 'Affiliate disclosure (Spanish)',
    soloUnProveedor: 'For now only {tienda} has published plans for this destination.',
  },
  de: {
    langName: 'Deutsch', idioma: 'Sprache', sugerirIdioma: 'Diese Seite gibt es auch auf {idioma}.', cambiar: 'Wechseln', quedarme: 'Auf Deutsch bleiben',
    destino: 'Wohin reist du?', elegirDestino: 'Land auswählen', populares: 'Beliebte Reiseziele', verPagina: 'Zur Seite {pais}',
    planes1: '1 Tarif', planesN: '{n} Tarife', paraDestino: 'für {pais}', sinPlanes: 'Für {pais} haben unsere Anbieter noch keine Tarife.', sinFiltro: 'Kein Tarif passt zu diesen Filtern.', quitarFiltros: 'Filter zurücksetzen',
    cargando: 'Tarife werden geladen…', errorCarga: 'Die Tarife konnten nicht geladen werden. Bitte versuche es gleich noch einmal.',
    seg_total: 'Datenvolumen gesamt', seg_diario: 'Pro Tag', seg_ilimitado: 'Unbegrenzt (Fair Use)', seg_numero: 'Mit Telefonnummer', seg_gratis: 'Gratis, mit Bedingungen',
    segAyuda_total: 'Ein Datenvolumen für die gesamte Laufzeit.', segAyuda_diario: 'Ein Datenlimit, das sich täglich erneuert; der Preis gilt pro Tag.', segAyuda_ilimitado: 'Volle Geschwindigkeit bis zu einem Limit, danach gedrosselt weiter.', segAyuda_numero: 'Mit lokaler Telefonnummer, laut Anbieter.', segAyuda_gratis: 'Aktionen mit Voraussetzungen: vor dem Einlösen lesen.',
    filtros: 'Filter', limpiar: 'Zurücksetzen', aplicar: 'Tarife anzeigen', proveedor: 'Anbieter', cobertura: 'Abdeckung', soloPais: 'Nur dieses Land', regional: 'Regional (mehrere Länder)',
    datos: 'Daten', vigencia: 'Laufzeit', extras: 'Laut Anbieter', red5g: '5G angegeben', recargable: 'Aufladbar', hotspotF: 'Hotspot / Tethering erlaubt',
    hasta1: 'Bis 1 GB', r1a5: '1 bis 5 GB', r5a10: '5 bis 10 GB', r10a20: '10 bis 20 GB', mas20: 'Mehr als 20 GB', v1a3: '1 bis 3 Tage', v4a7: '4 bis 7 Tage', v8a15: '8 bis 15 Tage', v16a30: '16 bis 30 Tage', mas30: 'Mehr als 30 Tage',
    ordenar: 'Sortieren', o_precio: 'Preis', o_gb: 'Preis pro GB', o_datos: 'Meiste Daten', o_dias: 'Längste Laufzeit',
    moneda: 'Zusätzlich in', soloOriginal: 'Nur Originalwährung',
    fxNota: 'Unverbindliche Umrechnung mit dem Referenzkurs vom {fecha} ({fuente}). Der Anbieter rechnet in seiner Währung ab und kann Steuern, Gebühren oder einen eigenen Kurs berechnen.',
    fxVieja: 'Der Wechselkurs ist vom {fecha} und eventuell nicht aktuell.', fxNo: 'Kein Wechselkurs verfügbar: Es wird nur die Währung des Anbieters angezeigt.',
    ordenConv: 'Die Sortierung nach Preis nutzt die unverbindliche Umrechnung, weil die Anbieter in unterschiedlichen Währungen abrechnen.',
    gb: 'GB', mb: 'MB', dia: 'Tag', dias: 'Tage', porDia: 'pro Tag', alDia: 'pro Tag', ilimitado: 'Unbegrenzt',
    c_cob: 'Abdeckung', c_soloPais: 'Nur {pais}', c_region: '{region}: {n} Länder', c_verPaises: 'Länder anzeigen', c_red: 'Netz', c_ops: 'Netzbetreiber', c_hotspot: 'Hotspot', c_recarga: 'Aufladen', c_recargaDias: 'Ja, um Tage zu verlängern', c_recargaDatos: 'Ja, um Daten nachzukaufen',
    c_tel: 'Telefonnummer', c_kyc: 'Identitätsprüfung', c_kycNo: 'Laut Anbieter nicht nötig', si: 'Ja', no: 'Nein', nd: 'Keine Angabe',
    c_fup: '{gb} GB {periodo} mit voller Geschwindigkeit, danach {vel}', c_fupDia: 'pro Tag', c_fupTotal: 'insgesamt', c_fupNombre: 'laut Tarifname',
    c_diario: '{gb} {u} pro Tag für {dias}', c_trasTope: 'Nach dem Tageslimit: {vel}', c_trasTopeND: 'Was nach dem Tageslimit passiert: keine Angabe',
    porGB: '≈ {x} pro GB', porDiaX: '≈ {x} pro Tag', ver: 'Bei {tienda} ansehen', disponibilidad: 'Endpreis und Verfügbarkeit bei {tienda} prüfen.',
    comparar: 'Vergleichen', quitar: 'Entfernen', compararN: 'Vergleichen ({n})', maxComparar: 'Du kannst bis zu 4 Tarife vergleichen.', cerrar: 'Schließen', limpiarSel: 'Leeren',
    cmpTitulo: 'Tarifvergleich', cmpTipo: 'Tarifart', cmpPlan: 'Tarif (Name des Anbieters)', cmpPrecio: 'Preis', cmpConv: 'Unverbindliche Umrechnung', cmpUnit: 'Preis pro GB oder pro Tag', cmpAviso: 'Hinweis: Diese Tarife sind unterschiedlicher Art, ihre Preise sind nicht direkt vergleichbar.',
    g_badge: 'Gratis, mit Bedingungen', g_nuevos: 'Nur für Neukunden', g_app: 'Einlösung in der {tienda}-App', g_metodo: 'So wird eingelöst: {m}', g_terminos: 'Bedingungen des Anbieters (Englisch)',
    actualizado: 'Katalog von {tienda}: {fecha}', disclosure: 'Affiliate-Links: Wenn du über diese Seite einen Tarif kaufst, kann comparalo.mx vom Anbieter eine Provision erhalten – ohne Mehrkosten für dich. Reihenfolge und Inhalte ändern sich dadurch nicht.', avisoCompleto: 'Affiliate-Hinweis (Spanisch)',
    soloUnProveedor: 'Derzeit hat nur {tienda} Tarife für dieses Reiseziel veröffentlicht.',
  },
};

// ── Encabezado y pie de las páginas en inglés y alemán (los escribe sync-site.js) ──────────
export const LAYOUT = {
  es: { inicio: 'Inicio', esim: 'Compáralo eSIM', esimMx: 'eSIM para México', sitio: 'comparalo.mx', navLabel: 'Navegación principal' },
  en: { inicio: 'Home', esim: 'Compáralo eSIM', esimMx: 'eSIM for Mexico', sitio: 'comparalo.mx (Spanish)', navLabel: 'Main navigation',
    pie: 'Compáralo eSIM compares travel eSIM plans using the providers’ own catalogues. comparalo.mx is a Mexican price-comparison site.',
    pieAfiliados: 'comparalo.mx takes part in the affiliate programmes of the eSIM providers listed on these pages: if you buy through our links we may earn a commission, at no extra cost to you. Prices and availability can change; check the final price with the provider.',
    legal: 'Legal', aviso: 'Affiliate disclosure (Spanish)', privacidad: 'Privacy (Spanish)', terminos: 'Terms (Spanish)', recursos: 'Resources', quienes: 'About us (Spanish)', contacto: 'Contact (Spanish)' },
  de: { inicio: 'Start', esim: 'Compáralo eSIM', esimMx: 'eSIM für Mexiko', sitio: 'comparalo.mx (Spanisch)', navLabel: 'Hauptnavigation',
    pie: 'Compáralo eSIM vergleicht Reise-eSIM-Tarife anhand der Kataloge der Anbieter. comparalo.mx ist ein mexikanisches Preisvergleichsportal.',
    pieAfiliados: 'comparalo.mx nimmt an den Partnerprogrammen der hier aufgeführten eSIM-Anbieter teil: Wenn du über unsere Links kaufst, erhalten wir eventuell eine Provision – ohne Mehrkosten für dich. Preise und Verfügbarkeit können sich ändern; prüfe den Endpreis beim Anbieter.',
    legal: 'Rechtliches', aviso: 'Affiliate-Hinweis (Spanisch)', privacidad: 'Datenschutz (Spanisch)', terminos: 'Nutzungsbedingungen (Spanisch)', recursos: 'Ressourcen', quienes: 'Über uns (Spanisch)', contacto: 'Kontakt (Spanisch)' },
};
