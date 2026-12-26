# Inmobiliarias Zona Norte

Landing que reúne las propiedades de las inmobiliarias de Vicente López, San Isidro, San Fernando y Tigre
(sin Nordelta, Benavídez ni Villa Adelina) en un solo lugar:
portada con búsqueda y accesos rápidos, listado con filtros (apto crédito, operación, tipo, localidad,
inmobiliaria, precio, ambientes, cochera, pileta, etc.) y mapa sincronizado con el listado.

Las propiedades se toman de las webs públicas de las inmobiliarias una vez por día (ver "De dónde salen
las propiedades"). Hoy incluye a DIC, Mieres, Izrastzoff, Rizzi, Valencia, My Home, Zárate, D'Aria,
Basilio y Martín Fonseca. L.J. Ramos está en la lista pero desactivada: su web bloquea la lectura automática.

## Cómo verlo

Es un sitio estático, sin build. Hace falta servirlo por HTTP (no abrir el archivo con doble clic):

```bash
cd personapulpo
python3 -m http.server 8000
# abrir http://localhost:8000
```

Se puede publicar tal cual en GitHub Pages, Netlify, Vercel, etc.

## De dónde salen las propiedades

`scripts/actualizar-propiedades.mjs` recorre las webs de las inmobiliarias de su lista `FUENTES`, se
queda con las propiedades de la zona (`PARTIDOS`, sin `LOCALIDADES_EXCLUIDAS`) y genera
`data/propiedades.json`, que es lo que muestra la página.

- **Se actualiza solo todos los días** con GitHub Actions (`.github/workflows/actualizar-propiedades.yml`).
  Para actualizar en el momento: pestaña *Actions* del repo → *Actualizar propiedades* → *Run workflow*.
- **A mano:** `node scripts/actualizar-propiedades.mjs` (Node 22 o más nuevo).
- Si una inmobiliaria falla, las demás se actualizan igual. Si fallan todas, se conservan los datos del día anterior.

**Qué se guarda y qué no.** Solo datos básicos: precio, operación, tipo, ambientes, superficie, dirección
publicada, coordenadas y características. **No se copian fotos ni descripciones**: cada propiedad linkea a
su publicación en la web de la inmobiliaria. Si la inmobiliaria publica una dirección aproximada, en el mapa
la ubicación también se redondea (~100 m). La dirección exacta que algunas plataformas envían aparte nunca se usa.

**Plataformas.** Muchas inmobiliarias no tienen una web propia sino armada por un proveedor, y todas las de
un mismo proveedor funcionan igual. Hay estos lectores en `PLATAFORMAS`:

- **`mediacore`** (webs de MediaCore sobre Tokko Broker, como DIC): una sola consulta trae todo. Sumar otra
  inmobiliaria con MediaCore es agregar una línea en `FUENTES` con su número de `client`.
- **`jsonld`** (webs que publican cada propiedad con datos estructurados schema.org y las listan en su
  sitemap, como Mieres): abre una página por propiedad, con la pausa que pida su `robots.txt`. Guarda lo
  leído en `data/cache/` y en las corridas siguientes solo vuelve a abrir las que el sitemap marca como
  cambiadas, así que la primera lectura tarda (Mieres: ~1 hora) y las siguientes, minutos.

- **`tokkohtml`** (webs que traen los datos de Tokko dentro de cada página, como Izrastzoff): usa el
  sitemap y guarda lo leído en `data/cache/`.
- **`tokkoweb`** (la web estándar de Tokko Broker, en `*.tuinmobiliaria.com.ar` o con dominio propio, como
  Rizzi, Valencia, My Home, D'Aria, Basilio y Martín Fonseca): recorre `/Propiedades` y abre cada ficha
  `/p/<id>-` en cada corrida. Entiende las dos plantillas de ficha de Tokko. Sumar otra es una línea en
  `FUENTES`.
- **`gam`** (webs de GAM, como Zárate): consulta el mismo servicio que usa su buscador.
- **`cliksi`** (L.J. Ramos): escrito, pero desactivado porque la web bloquea la lectura automática.

Para webs que no encajan en ninguno, hay que escribir un lector nuevo. No se leen portales (Zonaprop,
Argenprop, MercadoLibre, RE/MAX) ni webs que bloquean bots: no se intenta saltear ningún bloqueo.

Para probar una o varias inmobiliarias sin tocar el resto: `SOLO=daria,fonseca node scripts/actualizar-propiedades.mjs`.

**Aviso legal.** Las inmobiliarias no autorizaron esta descarga. El `robots.txt` de DIC permite leer su web,
pero los datos se toman del servicio que usa su web, no de las páginas. El de Mieres permite expresamente
que lo lean bots, y se respeta su pausa de 2 segundos. Las webs de Tokko revisadas no tienen `robots.txt` (devuelven 404). Para bajar el riesgo: se hace una sola
pasada por día con pausas entre pedidos, el programa se identifica con un User-Agent que apunta a este repo,
y si una inmobiliaria pide no aparecer, se la saca de `FUENTES`.

## Cargar propiedades con la planilla (alternativa)

Si no hay `data/propiedades.json`, la página puede leer una planilla de Google Sheets. Sin ninguna de las
dos, muestra datos de ejemplo (inmobiliarias ficticias) con un aviso.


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
| `js/config.js` | Archivo de datos, links de la planilla, API key de Google Maps, centro del mapa |
| `data/propiedades.json` | Propiedades reales, generadas por el script de actualización |
| `scripts/actualizar-propiedades.mjs` | Descarga y filtra las propiedades de las inmobiliarias |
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

## Lo que falta

- **Sumar inmobiliarias.** Cada web nueva hay que revisarla: si usa MediaCore o la web estándar de Tokko es
  una línea; si usa otro proveedor, un lector nuevo.
- **Duplicados entre inmobiliarias.** Una misma propiedad publicada por dos inmobiliarias aparece dos veces.
- **Mantenimiento.** Si una inmobiliaria cambia de proveedor de web, su lectura deja de funcionar. La pestaña
  *Actions* del repo muestra en rojo los días que falló.
- **"Apto crédito"** es lo que informa la inmobiliaria; muchas propiedades figuran como "no especificado".
