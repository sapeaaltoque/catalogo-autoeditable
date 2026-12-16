// ===== SapeaAlToque API =====
// doGet  → ENTREGA los productos (con sus variantes) a la web. Es público.
// doPost → GUARDA cambios del panel de la dueña. Pide clave.

// ===================== LEER (doGet) =====================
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

  return responder(productos);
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

// ===================== GUARDAR (doPost) =====================
// El panel manda un "sobre" (JSON) con: clave, accion y los datos.
function doPost(e) {
  // El "candado": si dos personas guardan al mismo tiempo, una espera su turno
  const candado = LockService.getScriptLock();
  candado.waitLock(10000);

  try {
    const sobre = JSON.parse(e.postData.contents);

    // 1. Portero: la clave vive escondida en las Propiedades del script,
    //    NO en el código (el código está público en GitHub).
    const claveReal = PropertiesService.getScriptProperties().getProperty("CLAVE");
    if (!claveReal || sobre.clave !== claveReal) {
      return responder({ ok: false, error: "Clave incorrecta" });
    }

    // 2. ¿Qué quiere hacer?
    if (sobre.accion === "probarClave") {
      return responder({ ok: true });
    }
    if (sobre.accion === "guardarProducto") {
      guardarProducto(sobre);
      return responder({ ok: true });
    }
    return responder({ ok: false, error: "Acción desconocida" });
  } catch (error) {
    return responder({ ok: false, error: String(error) });
  } finally {
    candado.releaseLock();
  }
}

// Escribe en la hoja los cambios de UN producto y de sus tallas
function guardarProducto(sobre) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();

  // ----- 1. Pestaña Productos -----
  const hojaP = libro.getSheetByName("Productos");
  const filasP = hojaP.getDataRange().getValues();
  const titulosP = filasP[0];
  const colId = titulosP.indexOf("id");

  // findIndex = como find, pero devuelve el NÚMERO de fila
  const fila = filasP.findIndex((f, i) => i > 0 && f[colId] === sobre.id);
  if (fila === -1) throw new Error("No existe el producto " + sobre.id);

  // Lista blanca: el panel SOLO puede tocar estas columnas
  const PERMITIDOS = ["precio", "precio_oferta", "visible", "destacado"];
  PERMITIDOS.forEach((campo) => {
    if (campo in sobre.producto) {
      const col = titulosP.indexOf(campo);
      // +1 porque en la hoja las filas y columnas empiezan en 1, no en 0
      hojaP.getRange(fila + 1, col + 1).setValue(sobre.producto[campo]);
    }
  });

  // ----- 2. Pestaña Variantes (stock por talla y color) -----
  const hojaV = libro.getSheetByName("Variantes");
  const filasV = hojaV.getDataRange().getValues();
  const t = filasV[0];
  const cId = t.indexOf("producto_id"), cTalla = t.indexOf("talla"),
        cColor = t.indexOf("color"), cStock = t.indexOf("stock");

  (sobre.variantes || []).forEach((v) => {
    const i = filasV.findIndex((f, k) =>
      k > 0 &&
      f[cId] === sobre.id &&
      String(f[cTalla]) === String(v.talla) &&
      String(f[cColor]) === String(v.color)
    );
    if (i > -1) hojaV.getRange(i + 1, cStock + 1).setValue(Number(v.stock));
  });
}

// Empaqueta cualquier dato como JSON para mandarlo de vuelta
function responder(dato) {
  return ContentService
    .createTextOutput(JSON.stringify(dato))
    .setMimeType(ContentService.MimeType.JSON);
}
