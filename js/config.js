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
  // Mostrar el aviso de "versión de prueba". Ponerlo en false al cargar datos reales.
  demo: true,
};
