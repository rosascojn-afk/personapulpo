# Inmobiliarias Zona Norte

Landing que reúne las ofertas de todas las inmobiliarias de Zona Norte (GBA) en un solo lugar:
portada con búsqueda y accesos rápidos, listado con filtros (apto crédito, operación, tipo, localidad,
inmobiliaria, precio, ambientes, cochera, pileta, etc.) y mapa sincronizado con el listado.

> Mientras no haya una planilla configurada, la página muestra **datos de ejemplo** (inmobiliarias ficticias)
> con un aviso. Para cargar datos reales, ver "Cargar propiedades con la planilla".

## Cómo verlo

Es un sitio estático, sin build. Hace falta servirlo por HTTP (no abrir el archivo con doble clic):

```bash
cd personapulpo
python3 -m http.server 8000
# abrir http://localhost:8000
```

Se puede publicar tal cual en GitHub Pages, Netlify, Vercel, etc.

## Cargar propiedades con la planilla

Las propiedades se cargan en una planilla de Google Sheets y la página la lee cada vez que alguien la abre:
no hay que tocar código para agregar, cambiar o borrar propiedades.

1. **Subir la planilla modelo a Google Sheets.** En Google Drive: Nuevo → Subir archivo →
   `plantilla/plantilla-propiedades.xlsx`. Abrila y elegí *Abrir con Google Sheets*. Después,
   Archivo → *Guardar como Hojas de cálculo de Google*.
2. **Compartirla con las inmobiliarias** (botón Compartir → con permiso de *Editor*). La hoja
   *Instrucciones* les explica cómo completarla.
3. **Publicarla.** Archivo → Compartir → *Publicar en la web*. En "Vínculo", elegí la hoja **Propiedades**
   y el formato **Valores separados por comas (.csv)** → Publicar. Copiá el link. Repetí lo mismo con la
   hoja **Inmobiliarias**.
4. **Pegar los dos links** en `js/config.js`, en `sheets.inmobiliarias` y `sheets.propiedades`.

Ojo: publicar hace que **cualquiera con el link pueda ver la planilla** (solo lectura). No pongas ahí
datos privados, como el teléfono personal de un dueño o la dirección exacta si la inmobiliaria no la publica.

Google tarda unos minutos en actualizar el CSV publicado después de cada cambio.

**Revisar errores de carga:** abrí la página agregando `#revisar` al final de la URL. Arriba del listado
aparece la lista de filas que se descartaron o tienen problemas (falta un dato obligatorio, coordenadas
mal copiadas, inmobiliaria que no está en su hoja, etc.).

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
| `js/config.js` | Links de la planilla, API key de Google Maps, centro del mapa |
| `js/data.js` | Datos de ejemplo (se usan mientras no haya planilla configurada) |
| `js/sheets.js` | Lee la planilla de Google Sheets y valida cada fila |
| `js/map.js` | Mapa: Google Maps o Leaflet, con agrupación de marcadores |
| `js/app.js` | Portada, filtros, orden, listado, sincronización con el mapa y la URL |
| `scripts/generar-datos-demo.mjs` | Regenera los datos de ejemplo |
| `plantilla/plantilla-propiedades.xlsx` | Planilla modelo para las inmobiliarias |
| `scripts/generar-plantilla.py` | Regenera la planilla modelo |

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
  - **Carga manual en la planilla** (ver arriba) para arrancar con pocas inmobiliarias.
- **"Apto crédito"** lo declara la inmobiliaria. Conviene mostrarlo como "informado por la inmobiliaria".
- Hacen falta **coordenadas** de cada propiedad para el mapa. La planilla explica cómo copiarlas de Google Maps;
  sin coordenadas, la propiedad aparece igual en el listado.
- Con cientos o miles de propiedades, el filtrado y los datos tienen que pasar a un backend con base de datos.
