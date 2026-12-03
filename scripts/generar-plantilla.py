"""Genera plantilla/plantilla-propiedades.xlsx, la planilla que completan las inmobiliarias.

Uso: python3 scripts/generar-plantilla.py   (requiere openpyxl)

Los encabezados tienen que coincidir con los que lee js/sheets.js. Se comparan sin
mayúsculas, acentos ni signos, así que "Apto crédito" y "apto_credito" valen igual.
"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

OUT = Path(__file__).resolve().parent.parent / 'plantilla' / 'plantilla-propiedades.xlsx'
FILAS = 500  # filas con listas desplegables

LOCALIDADES = [
    'Acassuso', 'Beccar', 'Benavídez', 'Boulogne', 'Carapachay', 'Del Viso', 'Don Torcuato',
    'Escobar', 'Florida', 'General Pacheco', 'Ingeniero Maschwitz', 'La Lucila', 'Martínez',
    'Munro', 'Nordelta', 'Olivos', 'Pilar', 'Rincón de Milberg', 'San Fernando', 'San Isidro',
    'Tigre', 'Victoria', 'Villa Adelina', 'Villa Martelli',
]

# (encabezado, ancho, ayuda, lista desplegable)
INMOBILIARIAS = [
    ('Nombre', 32, 'Nombre comercial. Tiene que coincidir exacto con la columna "Inmobiliaria" de la hoja Propiedades.', None),
    ('Teléfono', 20, 'Teléfono o WhatsApp de contacto, por ejemplo +54 11 4444-5555.', None),
    ('Web', 32, 'Sitio web (opcional), con https://', None),
    ('Email', 28, 'Email de contacto (opcional).', None),
]

PROPIEDADES = [
    ('Código', 10, 'Código interno de la propiedad (opcional). Sirve para identificarla.', None),
    ('Inmobiliaria', 28, 'Elegí de la lista. Primero cargá la inmobiliaria en la hoja Inmobiliarias.', 'inmobiliarias'),
    ('Operación', 12, 'Venta o Alquiler.', '"Venta,Alquiler"'),
    ('Tipo', 15, 'Casa, Departamento, PH o Lote.', '"Casa,Departamento,PH,Lote"'),
    ('Título', 34, 'Opcional. Si queda vacío se arma solo, por ejemplo "Casa 4 amb. en Olivos".', None),
    ('Dirección', 28, 'Calle y altura, por ejemplo "Av. Maipú 1200".', None),
    ('Localidad', 18, 'Elegí de la lista o escribí otra.', 'localidades'),
    ('Coordenadas', 24, 'Para que aparezca en el mapa. En Google Maps hacé clic derecho sobre la propiedad y '
                        'tocá los números que aparecen arriba (se copian). Pegalos acá, por ejemplo: -34.50812, -58.48812', None),
    ('Precio', 13, 'Solo el número, sin símbolo. Por ejemplo 185000.', None),
    ('Moneda', 9, 'USD o ARS.', '"USD,ARS"'),
    ('Expensas', 11, 'En pesos, solo el número. Vacío si no tiene.', None),
    ('Ambientes', 11, 'Cantidad de ambientes. Vacío en lotes.', None),
    ('Dormitorios', 12, None, None),
    ('Baños', 8, None, None),
    ('m² cubiertos', 13, None, None),
    ('m² totales', 12, 'Incluye terreno o balcón. En lotes, la superficie del lote.', None),
    ('Apto crédito', 13, 'Sí si la propiedad está en condiciones de comprarse con crédito hipotecario.', '"Sí,No"'),
    ('Cochera', 10, None, '"Sí,No"'),
    ('Pileta', 9, None, '"Sí,No"'),
    ('Jardín', 9, 'Jardín o patio.', '"Sí,No"'),
    ('Balcón', 9, None, '"Sí,No"'),
    ('Amenities', 11, 'SUM, gimnasio, etc.', '"Sí,No"'),
    ('Acepta mascotas', 16, 'Para alquileres.', '"Sí,No"'),
    ('A estrenar', 11, None, '"Sí,No"'),
    ('Link', 34, 'Link a la publicación en la web de la inmobiliaria o en un portal, con https://', None),
    ('Fecha de publicación', 20, 'Formato día/mes/año, por ejemplo 14/08/2026.', None),
]

INSTRUCCIONES = [
    ('Planilla de propiedades — Inmobiliarias Zona Norte', True),
    ('', False),
    ('Cómo completarla', True),
    ('1. En la hoja "Inmobiliarias", cargá una fila por inmobiliaria (nombre y teléfono como mínimo).', False),
    ('2. En la hoja "Propiedades", cargá una fila por propiedad publicada.', False),
    ('3. Las columnas con flechita tienen una lista: elegí la opción en vez de escribirla.', False),
    ('4. Pasá el mouse por los títulos de las columnas para ver una ayuda.', False),
    ('5. Precios, expensas y metros: solo números, sin "$", "USD" ni puntos. Ejemplo: 185000.', False),
    ('6. Cuando una propiedad se vende o alquila, borrá su fila.', False),
    ('', False),
    ('Mínimo obligatorio por propiedad', True),
    ('Inmobiliaria, Operación, Tipo, Localidad, Precio y Moneda. Sin esos datos la propiedad no se muestra.', False),
    ('Sin Coordenadas, la propiedad aparece en el listado pero no en el mapa.', False),
    ('', False),
    ('Ejemplo de una fila', True),
    ('Inmobiliaria: Mi Inmobiliaria · Operación: Venta · Tipo: Casa · Dirección: Av. Maipú 1200 · '
     'Localidad: Olivos · Coordenadas: -34.50812, -58.48812 · Precio: 185000 · Moneda: USD · '
     'Ambientes: 4 · Apto crédito: Sí · Cochera: Sí', False),
    ('', False),
    ('Para quien administra la página', True),
    ('Subí esta planilla a Google Sheets (Archivo → Importar). Después: Archivo → Compartir → Publicar en la web, '
     'elegí la hoja "Propiedades" y el formato "Valores separados por comas (.csv)". Copiá el link. '
     'Repetí con la hoja "Inmobiliarias". Los dos links van en js/config.js (ver README).', False),
]

HEADER_FILL = PatternFill('solid', fgColor='1F4F8A')
HEADER_FONT = Font(bold=True, color='FFFFFF')


def hoja_datos(ws, columnas, listas):
    ws.freeze_panes = 'A2'
    for i, (titulo, ancho, ayuda, lista) in enumerate(columnas, start=1):
        celda = ws.cell(row=1, column=i, value=titulo)
        celda.fill = HEADER_FILL
        celda.font = HEADER_FONT
        celda.alignment = Alignment(vertical='center', wrap_text=True)
        letra = celda.column_letter
        ws.column_dimensions[letra].width = ancho
        if ayuda:
            celda.comment = Comment(ayuda, 'Plantilla', width=260, height=110)
        if lista:
            dv = DataValidation(type='list', formula1=listas.get(lista, lista), allow_blank=True)
            if lista == 'localidades':
                # Deja escribir una localidad que no esté en la lista.
                dv.errorStyle = 'warning'
                dv.error = 'Esa localidad no está en la lista. ¿La querés usar igual?'
            else:
                dv.error = 'Elegí una opción de la lista.'
            dv.showErrorMessage = True
            ws.add_data_validation(dv)
            dv.add(f'{letra}2:{letra}{FILAS + 1}')
    ws.row_dimensions[1].height = 30


def main():
    wb = Workbook()
    ins = wb.active
    ins.title = 'Instrucciones'
    ins.column_dimensions['A'].width = 120
    for fila, (texto, titulo) in enumerate(INSTRUCCIONES, start=1):
        celda = ins.cell(row=fila, column=1, value=texto)
        celda.alignment = Alignment(wrap_text=True, vertical='top')
        if titulo:
            celda.font = Font(bold=True, size=14 if fila == 1 else 12)

    listas = {
        'inmobiliarias': f'Inmobiliarias!$A$2:$A${FILAS + 1}',
        'localidades': f'Listas!$A$2:$A${len(LOCALIDADES) + 1}',
    }
    hoja_datos(wb.create_sheet('Inmobiliarias'), INMOBILIARIAS, listas)
    hoja_datos(wb.create_sheet('Propiedades'), PROPIEDADES, listas)

    lst = wb.create_sheet('Listas')
    lst['A1'] = 'Localidades'
    lst['A1'].font = Font(bold=True)
    for i, loc in enumerate(LOCALIDADES, start=2):
        lst.cell(row=i, column=1, value=loc)
    lst.column_dimensions['A'].width = 24

    OUT.parent.mkdir(exist_ok=True)
    wb.save(OUT)
    print(f'Planilla generada: {OUT}')


if __name__ == '__main__':
    main()
