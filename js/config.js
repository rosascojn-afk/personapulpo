// Configuración del sitio.
window.DIRECTORIO_CONFIG = {
  // API key de Google Maps (Maps JavaScript API). Si queda vacía, el mapa usa
  // OpenStreetMap (Leaflet) como respaldo. Restringí la key por dominio (HTTP referrer)
  // en Google Cloud Console: va a quedar visible en el código del sitio.
  googleMapsApiKey: '',
  // Map ID de Google Maps (necesario para los marcadores avanzados). 'DEMO_MAP_ID'
  // sirve para desarrollo; para producción creá uno propio en Google Cloud Console.
  googleMapId: 'DEMO_MAP_ID',
  // Centro inicial del mapa: Zona Norte del GBA.
  center: { lat: -34.45, lng: -58.62 },
  zoom: 11,
  // Archivo generado por scripts/actualizar-propiedades.mjs con las propiedades de las
  // webs de las inmobiliarias. Es la fuente principal; si no existe, se usa la planilla.
  dataUrl: 'data/propiedades.json',
  // Links de la planilla de Google Sheets publicada como CSV (Archivo → Compartir →
  // Publicar en la web → elegir la hoja → "Valores separados por comas"). Uno por hoja.
  // Si no hay archivo de datos ni planilla, la página muestra los datos de ejemplo de js/data.js.
  sheets: {
    inmobiliarias: '',
    propiedades: '',
  },
};
