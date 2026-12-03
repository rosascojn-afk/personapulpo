# Inmobiliarias Zona Norte

Landing que reúne las ofertas de todas las inmobiliarias de Zona Norte (GBA) en un solo lugar:
portada con búsqueda y accesos rápidos, listado con filtros (apto crédito, operación, tipo, localidad,
inmobiliaria, precio, ambientes, cochera, pileta, etc.) y mapa sincronizado con el listado.

> **Los datos actuales son de ejemplo** (inmobiliarias ficticias). Ver "Datos reales" abajo.

## Cómo verlo

Es un sitio estático, sin build. Hace falta servirlo por HTTP (no abrir el archivo con doble clic):

```bash
cd personapulpo
python3 -m http.server 8000
# abrir http://localhost:8000
```

Se puede publicar tal cual en GitHub Pages, Netlify, Vercel, etc.

## Google Maps

Sin configuración, el mapa usa OpenStreetMap (Leaflet). Para usar Google Maps:

1. En Google Cloud Console, crear un proyecto, **activar facturación** y habilitar *Maps JavaScript API*.
   Google da un cupo mensual gratuito, pero exige tarjeta.
2. Crear una API key y **restringirla por HTTP referrer** a tu dominio (la key queda visible en el sitio).
3. Crear un *Map ID* (Map Management) para producción.
4. Completar `googleMapsApiKey` y `googleMapId` en `js/config.js`.

Si la key falla, el sitio vuelve solo a OpenStreetMap.

## Estructura

| Archivo | Qué hace |
|---|---|
| `index.html` | Portada, filtros, listado y mapa |
| `js/config.js` | API key de Google Maps, centro del mapa, modo demo |
| `js/data.js` | Inmobiliarias y propiedades (hoy: datos de ejemplo) |
| `js/map.js` | Mapa: Google Maps o Leaflet, con agrupación de marcadores |
| `js/app.js` | Portada, filtros, orden, listado, sincronización con el mapa y la URL |
| `scripts/generar-datos-demo.mjs` | Regenera los datos de ejemplo |

Los filtros quedan en la URL (`?aptoCredito=on&locality=Pilar`), así que una búsqueda se puede compartir.

## Formato de los datos

```js
// Inmobiliaria
{ id: 'costa-norte', name: 'Costa Norte Propiedades', phone: '+54 11 ...', web: '', localities: ['Olivos'] }

// Propiedad
{
  id: 'p001', agencyId: 'costa-norte', title: 'PH 4 amb. en Olivos',
  operation: 'venta' | 'alquiler', type: 'casa' | 'departamento' | 'ph' | 'lote',
  locality: 'Olivos', partido: 'Vicente López', address: 'Av. Centenario 1893',
  lat: -34.508, lng: -58.488,            // obligatorias para el mapa
  price: 293000, currency: 'USD' | 'ARS', expenses: 0,
  rooms: 4, bedrooms: 3, bathrooms: 2, coveredM2: 111, totalM2: 111,
  aptoCredito: true,
  features: { cochera, pileta, jardin, balcon, amenities, mascotas, aEstrenar }, // booleanos
  url: '',                                // link a la publicación original
  publishedAt: '2026-08-14'
}
```

## Datos reales: lo que falta resolver

La parte difícil no es la página, es **conseguir y mantener los datos**:

- **No existe una base pública** de todas las inmobiliarias y sus propiedades.
- **Scrapear portales** (Zonaprop, Argenprop, MercadoLibre) viola sus términos de uso y se rompe seguido.
- Opciones viables:
  - **Que cada inmobiliaria cargue o exporte sus propiedades.** Muchas usan CRMs como Tokko Broker,
    que ofrecen API o feeds XML. Integrar esos feeds es lo más escalable.
  - **Carga manual** con un formulario o una planilla (Google Sheets → JSON) para arrancar con pocas inmobiliarias.
- **"Apto crédito"** lo declara la inmobiliaria. Conviene mostrarlo como "informado por la inmobiliaria".
- Hacen falta **coordenadas** de cada propiedad. Si solo hay dirección, se geocodifican una vez al importar
  (Geocoding API de Google o Nominatim) y no en cada visita.
- Con cientos o miles de propiedades, el filtrado y los datos tienen que pasar a un backend con base de datos.
