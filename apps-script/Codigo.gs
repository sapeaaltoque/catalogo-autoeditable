// ===== SapeaAlToque API =====
// Entrega los productos de la hoja como JSON. Desde el paso 5, cada producto
// trae además su lista de variantes (talla, color, stock, precio).

function doGet(e) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Leemos las dos pestañas con la MISMA receta (la función de abajo)
  const productos = leerPestana(libro, "Productos");
  const variantes = leerPestana(libro, "Variantes");

  // 2. A cada producto le "pegamos" sus variantes.
  //    filter = colador: de las 480 variantes, solo pasan las que tienen su id.
  productos.forEach((producto) => {
    producto.variantes = variantes.filter((v) => v.producto_id === producto.id);
  });

  console.log("Cantidad de productos:", productos.length);
  console.log("Primer producto con variantes:", productos[0]);

  return ContentService
    .createTextOutput(JSON.stringify(productos))
    .setMimeType(ContentService.MimeType.JSON);
}

// Convierte una pestaña en una lista de "fichas" (objetos).
// La primera fila son los títulos y se vuelven los nombres de cada dato.
function leerPestana(libro, nombre) {
  const datos = libro.getSheetByName(nombre).getDataRange().getValues();
  const encabezados = datos.shift();

  return datos
    .filter((fila) => fila[0] !== "")          // salta filas vacías
    .map((fila) => {
      const ficha = {};
      encabezados.forEach((titulo, i) => {
        ficha[titulo] = fila[i];
      });
      return ficha;
    });
}
