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
    if (sobre.accion === "crearProducto") {
      const id = crearProducto(sobre);
      return responder({ ok: true, id: id });
    }
    if (sobre.accion === "firmarSubida") {
      return responder(firmarSubida(sobre.id));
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
  const PERMITIDOS = ["precio", "precio_oferta", "visible", "destacado", "foto_url"];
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

// ===================== CREAR PRODUCTO (parte 2) =====================
// Agrega una fila en Productos y una fila por talla en Variantes.
// El id lo inventa el script: mismo prefijo que su categoría + el siguiente número.
function crearProducto(sobre) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const p = sobre.producto;
  if (!p.nombre || !p.categoria || !(Number(p.precio) > 0)) {
    throw new Error("Faltan nombre, categoría o precio");
  }

  // ----- 1. Inventar el id (ej: Zapatos → ZA, el último es ZA06 → ZA07) -----
  const productos = leerPestana(libro, "Productos");
  const hermanos = productos.filter((x) => x.categoria === p.categoria);
  const prefijo = hermanos.length
    ? String(hermanos[0].id).slice(0, 2)
    : sinTildes(p.categoria).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2);

  const numeros = productos
    .map((x) => String(x.id))
    .filter((id) => id.startsWith(prefijo))
    .map((id) => Number(id.slice(2)) || 0);
  const siguiente = Math.max(0, ...numeros) + 1;
  const id = prefijo + String(siguiente).padStart(2, "0");

  // ----- 2. Fila nueva en Productos, en el orden de los títulos -----
  const hojaP = libro.getSheetByName("Productos");
  const titulosP = hojaP.getRange(1, 1, 1, hojaP.getLastColumn()).getValues()[0];
  const nuevo = {
    id: id,
    nombre: p.nombre,
    categoria: p.categoria,
    precio: Number(p.precio),
    precio_oferta: "",
    foto_url: p.foto_url || "",
    descripcion: p.descripcion || "",
    visible: p.visible === true,
    destacado: p.destacado === true,
  };
  const ultima = hojaP.getLastRow();
  hojaP.appendRow(titulosP.map((t) => (t in nuevo ? nuevo[t] : "")));
  // Copia el "formato" de la fila de arriba (así visible/destacado salen como casillas)
  hojaP.getRange(ultima, 1, 1, titulosP.length)
    .copyTo(hojaP.getRange(ultima + 1, 1, 1, titulosP.length), { formatOnly: true });

  // ----- 3. Una fila por talla en Variantes -----
  const hojaV = libro.getSheetByName("Variantes");
  const titulosV = hojaV.getRange(1, 1, 1, hojaV.getLastColumn()).getValues()[0];
  (sobre.variantes || []).forEach((v) => {
    const fila = { producto_id: id, talla: v.talla, color: v.color, stock: Number(v.stock) || 0, precio: "" };
    hojaV.appendRow(titulosV.map((t) => (t in fila ? fila[t] : "")));
  });

  return id;
}

// ===================== FIRMA PARA CLOUDINARY (parte 2) =====================
// La foto viaja directo del celular a Cloudinary, pero con un "ticket sellado".
// El sello (signature) se hace con el API Secret, que vive escondido en las
// Propiedades del script. Sin sello válido, Cloudinary rechaza la subida.
function firmarSubida(id) {
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty("CLOUDINARY_KEY");
  const secreto = props.getProperty("CLOUDINARY_SECRET");
  if (!apiKey || !secreto) {
    return { ok: false, error: "Faltan CLOUDINARY_KEY o CLOUDINARY_SECRET en las Propiedades del script" };
  }

  // Lo que vamos a sellar, en orden alfabético (así lo pide Cloudinary)
  const datos = {
    folder: "sileliz",
    invalidate: "true",              // si reemplaza una foto, borra la copia vieja
    public_id: id,                   // la foto se llamará igual que el producto: ZA07
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const texto = Object.keys(datos).sort()
    .map((k) => k + "=" + datos[k])
    .join("&");

  // SHA-1 = una "licuadora": mezcla el texto + el secreto y da un código único
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_1, texto + secreto, Utilities.Charset.UTF_8
  );
  const firma = bytes.map((b) => ("0" + (b & 0xff).toString(16)).slice(-2)).join("");

  return Object.assign({ ok: true, api_key: apiKey, signature: firma }, datos);
}

function sinTildes(texto) {
  return String(texto).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Empaqueta cualquier dato como JSON para mandarlo de vuelta
function responder(dato) {
  return ContentService
    .createTextOutput(JSON.stringify(dato))
    .setMimeType(ContentService.MimeType.JSON);
}
