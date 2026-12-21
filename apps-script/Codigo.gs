// ===== SapeaAlToque API =====
// doGet  → ENTREGA los productos (con sus variantes) a la web. Es público.
// doPost → GUARDA. Casi todo pide clave; solo "registrarPedido" es público
//          (lo usa el catálogo cuando una clienta toca "Pedir por WhatsApp").

// ===================== LEER (doGet) =====================
function doGet(e) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();

  // ...?hoja=medidas → la tabla de medidas (pestaña "Medidas"). Si no existe, lista vacía
  if (e && e.parameter && e.parameter.hoja === "medidas") {
    return responder(leerPestana(libro, "Medidas"));
  }

  // ...?hoja=categorias → qué categoría va en qué grupo (Ropa, Calzado...).
  // Pestaña "Categorias": categoria | grupo | activo. El orden de las filas = orden en el catálogo.
  // activo = FALSE → esa categoría NO sale en el catálogo (sus productos se guardan igual)
  if (e && e.parameter && e.parameter.hoja === "categorias") {
    return responder(leerPestana(libro, "Categorias"));
  }

  // 1. Leemos las dos pestañas con la MISMA receta (la función de abajo)
  const productos = leerPestana(libro, "Productos");
  const variantes = leerPestana(libro, "Variantes");

  // 2. A cada producto le "pegamos" sus variantes.
  //    filter = colador: de las variantes, solo pasan las que tienen su id.
  productos.forEach((producto) => {
    // El COSTO es secreto de la tienda: lo sacamos antes de mandarlo a la web pública
    delete producto.costo;
    producto.variantes = variantes.filter((v) => v.producto_id === producto.id);
  });

  return responder(productos);
}

// Convierte una pestaña en una lista de "fichas" (objetos).
// La primera fila son los títulos y se vuelven los nombres de cada dato.
function leerPestana(libro, nombre) {
  const hoja = libro.getSheetByName(nombre);
  if (!hoja) return [];
  const datos = hoja.getDataRange().getValues();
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

    // 0. La ÚNICA puerta sin clave: el catálogo anota un pedido nuevo
    if (sobre.accion === "registrarPedido") {
      registrarPedido(sobre.pedido);
      return responder({ ok: true });
    }

    // 1. Portero: las claves viven escondidas en las Propiedades del script,
    //    NO en el código (el código está público en GitHub).
    //    CLAVE = administrador (dueña) · CLAVE_AYUDANTE = ayudante de tienda
    const rol = rolDe(sobre.clave);
    if (!rol) {
      return responder({ ok: false, error: "Clave incorrecta" });
    }
    // 2. Cosas que SOLO el administrador puede hacer. El portero revisa aquí,
    //    en el servidor: esconder botones en el panel no basta (es como esconder
    //    la llave debajo de la alfombra; la caja fuerte es esto).
    if (rol !== "admin" && SOLO_ADMIN.indexOf(sobre.accion) > -1) {
      return responder({ ok: false, error: "Solo el administrador puede hacer esto" });
    }

    // 3. ¿Qué quiere hacer?
    switch (sobre.accion) {
      case "probarClave":
        return responder({ ok: true, rol: rol });
      case "guardarProducto":
        // El ayudante NO cambia precios ni ofertas (sí nombre, tallas, stock, fotos y costo)
        if (rol !== "admin" && sobre.producto) {
          delete sobre.producto.precio;
          delete sobre.producto.precio_oferta;
          delete sobre.producto.tipo_oferta;          // Oferta o Liquidación: solo la dueña
          // El costo lo pone UNA sola vez: si ya tiene, no se puede cambiar (solo la dueña)
          if ("costo" in sobre.producto && listarCostos()[sobre.id] !== "") delete sobre.producto.costo;
        }
        guardarProducto(sobre);
        return responder({ ok: true });
      case "crearProducto":
        return responder({ ok: true, id: crearProducto(sobre) });
      case "firmarSubida":
        return responder(firmarSubida(sobre.id, sobre.carpeta));
      case "listarCostos": {
        const costos = listarCostos();
        // Al ayudante solo le decimos SI tiene costo (true), nunca cuánto
        if (rol !== "admin") Object.keys(costos).forEach((id) => { costos[id] = costos[id] === "" ? "" : true; });
        return responder({ ok: true, costos: costos });
      }
      case "listarPedidos": {
        hojaPedidos();                       // la crea si todavía no existe
        const filas = leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Pedidos");
        // Al ayudante le llegan los pedidos SIN el costo (así no puede sacar la ganancia)
        if (rol !== "admin") filas.forEach((f) => { delete f.costo; });
        return responder({ ok: true, pedidos: filas });
      }
      case "crearVenta":
        return responder({ ok: true, pedido_id: crearVenta(sobre, rol) });
      case "editarLineas":
        editarLineas(sobre);
        return responder({ ok: true });
      case "actualizarPedido":
        actualizarPedido(sobre);
        return responder({ ok: true });
      case "darDeBaja":
        return responder({ ok: true, stock: darDeBaja(sobre.baja) });
      case "listarBajas":
        return responder({ ok: true, bajas: leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Bajas") });
      case "guardarCategorias":
        guardarCategorias(sobre.categorias);
        return responder({ ok: true });
      case "agregarCategoria":
        agregarCategoria(sobre.categoria, sobre.grupo);
        return responder({ ok: true });
      default:
        return responder({ ok: false, error: "Acción desconocida" });
    }
  } catch (error) {
    return responder({ ok: false, error: String(error) });
  } finally {
    candado.releaseLock();
  }
}

// ===================== ROLES: ADMINISTRADOR Y AYUDANTE =====================
// Dos llaves para la misma puerta: la de la dueña abre todo; la del ayudante,
// solo lo del día a día. Si CLAVE_AYUDANTE no existe, solo entra la dueña.
const SOLO_ADMIN = ["darDeBaja", "listarBajas", "guardarCategorias"];

function rolDe(clave) {
  const propiedades = PropertiesService.getScriptProperties();
  const admin = propiedades.getProperty("CLAVE");
  const ayudante = propiedades.getProperty("CLAVE_AYUDANTE");
  if (!clave) return "";
  if (admin && clave === admin) return "admin";
  if (ayudante && clave === ayudante) return "ayudante";
  return "";
}

// ===================== CATEGORÍAS Y GRUPOS =====================
// Agrega UNA categoría al final de su grupo (si no existía). La usa "Otra…"
// al crear o editar un producto: así el ayudante no reescribe la lista entera.
function agregarCategoria(categoria, grupo) {
  const limpio = (t) => String(t || "").trim().slice(0, 40);
  categoria = limpio(categoria);
  grupo = limpio(grupo);
  if (!categoria || !grupo) throw new Error("Falta la categoría o su grupo");
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = libro.getSheetByName("Categorias");
  if (!hoja) {
    hoja = libro.insertSheet("Categorias");
    hoja.appendRow(["categoria", "grupo", "activo"]);
  }
  columna(hoja, "activo");                       // pestañas viejas: le agrega la columna
  const ya = leerPestana(libro, "Categorias").some((f) => String(f.categoria) === categoria);
  if (!ya) agregarFila(hoja, { categoria: categoria, grupo: grupo, activo: true });
}

// El panel manda la lista COMPLETA [{categoria, grupo}, ...] en el orden
// que quiere la dueña, y la pestaña "Categorias" se reescribe entera.
// (como pasar en limpio una lista: más simple que tachar y corregir)
function guardarCategorias(lista) {
  if (!Array.isArray(lista) || lista.length > 300) throw new Error("Lista de categorías inválida");
  const limpio = (t) => String(t || "").trim().slice(0, 40);
  const vistas = {};
  const filas = [];
  lista.forEach((c) => {
    const categoria = limpio(c.categoria);
    const grupo = limpio(c.grupo);
    if (!categoria || !grupo || vistas[categoria]) return;   // sin nombre o repetida: se salta
    vistas[categoria] = true;
    filas.push([categoria, grupo, c.activo !== false]);    // sin dato = se ve
  });

  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = libro.getSheetByName("Categorias") || libro.insertSheet("Categorias");
  hoja.clearContents();
  hoja.getRange(1, 1, 1, 3).setValues([["categoria", "grupo", "activo"]]);
  if (filas.length) hoja.getRange(2, 1, filas.length, 3).setValues(filas);
}

// ===================== AYUDANTES =====================
// Busca la columna por su título. Si no existe, la crea al final (así podemos
// agregar columnas nuevas como "fotos" sin tocar la hoja a mano).
function columna(hoja, titulo) {
  const titulos = hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0];
  let i = titulos.indexOf(titulo);
  if (i === -1) {
    i = titulos.length;
    hoja.getRange(1, i + 1).setValue(titulo);
  }
  return i + 1;                                // en la hoja se cuenta desde 1
}

// Devuelve el número de fila (desde 1) donde está ese id, o -1
function filaDe(hoja, nombreColumna, valor) {
  const col = columna(hoja, nombreColumna);
  const valores = hoja.getRange(1, col, hoja.getLastRow(), 1).getValues();
  const i = valores.findIndex((f, k) => k > 0 && String(f[0]) === String(valor));
  return i === -1 ? -1 : i + 1;
}

// Agrega una fila poniendo cada dato bajo su título
function agregarFila(hoja, datos) {
  const titulos = hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0];
  hoja.appendRow(titulos.map((t) => (t in datos ? datos[t] : "")));
}

// ===================== PRODUCTOS =====================
// Escribe en la hoja los cambios de UN producto y de sus tallas
function guardarProducto(sobre) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hojaP = libro.getSheetByName("Productos");
  const fila = filaDe(hojaP, "id", sobre.id);
  if (fila === -1) throw new Error("No existe el producto " + sobre.id);

  // Lista blanca: el panel SOLO puede tocar estas columnas
  const PERMITIDOS = ["nombre", "categoria", "descripcion", "precio", "precio_oferta", "tipo_oferta",
                      "visible", "destacado", "foto_url", "fotos", "costo"];
  // tipo_oferta: "" = Oferta (la de siempre) · "liquidacion" = Liquidación (remate)
  if (sobre.producto && "tipo_oferta" in sobre.producto) {
    sobre.producto.tipo_oferta = sobre.producto.tipo_oferta === "liquidacion" ? "liquidacion" : "";
  }
  PERMITIDOS.forEach((campo) => {
    if (sobre.producto && campo in sobre.producto) {
      hojaP.getRange(fila, columna(hojaP, campo)).setValue(sobre.producto[campo]);
    }
  });

  if (!sobre.variantes) return;
  const hojaV = libro.getSheetByName("Variantes");

  if (sobre.reemplazarVariantes) {
    // Modo "lista completa": borramos sus tallas viejas y escribimos las nuevas.
    // Así se pueden agregar o quitar tallas y colores.
    const cId = columna(hojaV, "producto_id");
    const ids = hojaV.getRange(1, cId, hojaV.getLastRow(), 1).getValues();
    for (let k = ids.length - 1; k >= 1; k--) {         // de abajo hacia arriba, para no "saltar" filas
      if (String(ids[k][0]) === String(sobre.id)) hojaV.deleteRow(k + 1);
    }
    sobre.variantes.forEach((v) => {
      agregarFila(hojaV, { producto_id: sobre.id, talla: v.talla, color: v.color, stock: Number(v.stock) || 0, precio: "" });
    });
    return;
  }

  // Modo "solo stock": cambia el número de las tallas que ya existen
  const filasV = hojaV.getDataRange().getValues();
  const t = filasV[0];
  const cId = t.indexOf("producto_id"), cTalla = t.indexOf("talla"),
        cColor = t.indexOf("color"), cStock = t.indexOf("stock");
  sobre.variantes.forEach((v) => {
    const i = filasV.findIndex((f, k) =>
      k > 0 && f[cId] === sobre.id &&
      String(f[cTalla]) === String(v.talla) && String(f[cColor]) === String(v.color));
    if (i > -1) hojaV.getRange(i + 1, cStock + 1).setValue(Number(v.stock));
  });
}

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
  const id = prefijo + String(Math.max(0, ...numeros) + 1).padStart(2, "0");

  // ----- 2. Fila nueva en Productos -----
  const hojaP = libro.getSheetByName("Productos");
  columna(hojaP, "costo");                       // la crea si todavía no existe
  columna(hojaP, "fecha_ingreso");               // para saber cuánto tiempo lleva en tienda
  const ultima = hojaP.getLastRow();
  agregarFila(hojaP, {
    costo: p.costo === "" || p.costo === undefined ? "" : Number(p.costo),
    id: id, nombre: p.nombre, categoria: p.categoria, precio: Number(p.precio),
    precio_oferta: "", foto_url: p.foto_url || "", descripcion: p.descripcion || "",
    visible: p.visible === true, destacado: p.destacado === true,
    fecha_ingreso: new Date(),
  });
  // Copia el "formato" de la fila de arriba (así visible/destacado salen como casillas)
  // (si la hoja estaba vacía, la fila de arriba es la de TÍTULOS: no copiamos su negrita;
  //  solo ponemos las casillas de visible y destacado)
  const ancho = hojaP.getLastColumn();
  if (ultima > 1) {
    hojaP.getRange(ultima, 1, 1, ancho).copyTo(hojaP.getRange(ultima + 1, 1, 1, ancho), { formatOnly: true });
  } else {
    ["visible", "destacado"].forEach((t) => hojaP.getRange(ultima + 1, columna(hojaP, t)).insertCheckboxes());
  }

  // ----- 3. Una fila por talla en Variantes -----
  const hojaV = libro.getSheetByName("Variantes");
  (sobre.variantes || []).forEach((v) => {
    agregarFila(hojaV, { producto_id: id, talla: v.talla, color: v.color, stock: Number(v.stock) || 0, precio: "" });
  });

  return id;
}

// ===================== FIRMA PARA CLOUDINARY =====================
// La foto viaja directo del celular a Cloudinary, pero con un "ticket sellado".
// El sello (signature) se hace con el API Secret, que vive escondido en las
// Propiedades del script. Sin sello válido, Cloudinary rechaza la subida.
function firmarSubida(nombreFoto, carpeta) {
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty("CLOUDINARY_KEY");
  const secreto = props.getProperty("CLOUDINARY_SECRET");
  if (!apiKey || !secreto) {
    return { ok: false, error: "Faltan CLOUDINARY_KEY o CLOUDINARY_SECRET en las Propiedades del script" };
  }
  // Solo letras, números y guiones (ej: ZA07 o ZA07-k3j9)
  const publicId = String(nombreFoto).replace(/[^A-Za-z0-9_-]/g, "");

  // Lo que vamos a sellar, en orden alfabético (así lo pide Cloudinary)
  const datos = {
    // La carpeta viene de config.js de la tienda (ej: "sileliz"); solo letras, números y guiones
    folder: String(carpeta || "tienda").toLowerCase().replace(/[^a-z0-9_-]/g, "") || "tienda",
    invalidate: "true",              // si reemplaza una foto, borra la copia vieja
    public_id: publicId,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const texto = Object.keys(datos).sort().map((k) => k + "=" + datos[k]).join("&");

  // SHA-1 = una "licuadora": mezcla el texto + el secreto y da un código único
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_1, texto + secreto, Utilities.Charset.UTF_8
  );
  const firma = bytes.map((b) => ("0" + (b & 0xff).toString(16)).slice(-2)).join("");

  return Object.assign({ ok: true, api_key: apiKey, signature: firma }, datos);
}

// ===================== PEDIDOS (mini-CRM) =====================
// Un pedido puede traer VARIAS prendas (carrito). En la hoja va UNA FILA POR PRENDA
// y todas comparten el mismo pedido_id (como los renglones de una boleta).
const TITULOS_PEDIDOS = ["pedido_id", "fecha", "producto_id", "producto", "talla", "color",
  "cantidad", "precio", "costo", "estado", "fecha_pago", "cliente", "celular", "notas", "stock_descontado",
  "adelanto", "fecha_limite", "fecha_cancelado", "fecha_separado", "metodo_pago", "origen", "descuento"];

// Descuento máximo (%) en una venta en tienda: la vendedora hasta 20, la dueña lo que quiera
const DESCUENTO_MAX = { ayudante: 20, admin: 100 };

// Cómo pagó (para cuadrar la caja por medio de pago)
const METODOS_PAGO = ["Efectivo", "Yape", "Plin", "Tarjeta", "Transferencia", "Pago link"];

// Estados en los que la prenda YA NO está disponible para otra clienta
const ESTADOS_SIN_STOCK = ["Separado", "Pagado", "Entregado"];

// Si la pestaña Pedidos no existe, la crea con sus títulos.
// Si ya existía (de antes del carrito), le agrega las columnas que falten.
function hojaPedidos() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = libro.getSheetByName("Pedidos");
  if (!hoja) {
    hoja = libro.insertSheet("Pedidos");
    hoja.appendRow(TITULOS_PEDIDOS);
    hoja.setFrozenRows(1);
  }
  TITULOS_PEDIDOS.forEach((t) => columna(hoja, t));
  return hoja;
}

// Todas las filas (desde 1) que tienen ese valor en esa columna
function filasDe(hoja, nombreColumna, valor) {
  const col = columna(hoja, nombreColumna);
  const valores = hoja.getRange(1, col, hoja.getLastRow(), 1).getValues();
  const filas = [];
  valores.forEach((f, k) => { if (k > 0 && String(f[0]) === String(valor)) filas.push(k + 1); });
  return filas;
}

// PÚBLICO (sin clave): por eso revisamos todo y cortamos los textos largos.
// NO toca el stock: muchas clientas solo preguntan. El stock baja recién en "Pagado".
function registrarPedido(p) {
  if (!p || !/^[A-Z]{1,3}-[A-Z0-9]{4,10}$/.test(String(p.pedido_id))) throw new Error("Pedido inválido");
  // Pedido viejo (1 prenda) o del carrito (lista "items")
  const items = Array.isArray(p.items) ? p.items : [p];
  if (items.length === 0 || items.length > 20) throw new Error("Pedido inválido");

  const hoja = hojaPedidos();
  if (filaDe(hoja, "pedido_id", p.pedido_id) !== -1) return;   // ya estaba anotado

  const productos = leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Productos");
  const fecha = new Date();
  items.forEach((item) => {
    const producto = productos.find((x) => x.id === item.producto_id);
    if (!producto) throw new Error("Producto inválido");
    const precio = producto.precio_oferta !== "" && producto.precio_oferta < producto.precio
      ? producto.precio_oferta : producto.precio;               // el precio lo pone la hoja, no la web
    agregarFila(hoja, {
      pedido_id: p.pedido_id,
      fecha: fecha,
      producto_id: producto.id,
      producto: producto.nombre,
      talla: String(item.talla || "").slice(0, 10),
      color: String(item.color || "").slice(0, 30),
      cantidad: Math.min(Math.max(parseInt(item.cantidad, 10) || 1, 1), 10),
      precio: precio,
      costo: producto.costo === undefined ? "" : producto.costo,   // la hoja Pedidos es privada
      estado: "Nuevo",
      stock_descontado: false,
      origen: "Web",
    });
  });
}

// Con clave: la dueña cambia estado, cliente, celular o notas del pedido COMPLETO
// (todas sus filas). El stock: "Separado", "Pagado" o "Entregado" sacan las prendas
// (solo una vez); "Cancelado" las devuelve.
function actualizarPedido(sobre) {
  const hoja = hojaPedidos();
  const filas = filasDe(hoja, "pedido_id", sobre.pedido_id);
  if (filas.length === 0) throw new Error("No existe el pedido " + sobre.pedido_id);

  const PERMITIDOS = ["estado", "cliente", "celular", "notas", "adelanto", "fecha_limite", "metodo_pago"];
  if ("metodo_pago" in sobre.cambios && sobre.cambios.metodo_pago !== "" &&
      METODOS_PAGO.indexOf(sobre.cambios.metodo_pago) === -1) throw new Error("Método de pago inválido");
  filas.forEach((fila) => {
    PERMITIDOS.forEach((campo) => {
      if (campo in sobre.cambios) {
        hoja.getRange(fila, columna(hoja, campo)).setValue(String(sobre.cambios[campo]).slice(0, 300));
      }
    });

    const celdaDescontado = hoja.getRange(fila, columna(hoja, "stock_descontado"));
    const yaDescontado = celdaDescontado.getValue() === true;
    // Al pagarse: anotamos la fecha de pago (para el reporte de ventas) y el costo
    // de ese momento (si después cambia el costo, las ventas viejas no se mueven)
    if (sobre.cambios.estado === "Pagado" || sobre.cambios.estado === "Entregado") {
      const celdaFecha = hoja.getRange(fila, columna(hoja, "fecha_pago"));
      if (!celdaFecha.getValue()) celdaFecha.setValue(new Date());
      const celdaCosto = hoja.getRange(fila, columna(hoja, "costo"));
      if (celdaCosto.getValue() === "") {
        const id = hoja.getRange(fila, columna(hoja, "producto_id")).getValue();
        const costo = listarCostos()[id];
        if (costo !== undefined && costo !== "") celdaCosto.setValue(costo);
      }
    }
    // Cuándo se separó: la "Caja de hoy" cuenta los adelantos cobrados hoy
    if (sobre.cambios.estado === "Separado") {
      const celdaSep = hoja.getRange(fila, columna(hoja, "fecha_separado"));
      if (!celdaSep.getValue()) celdaSep.setValue(new Date());
    }
    // Separar también saca la prenda del stock: queda guardada para esa clienta
    if (ESTADOS_SIN_STOCK.indexOf(sobre.cambios.estado) > -1 && !yaDescontado) {
      if (moverStock(hoja, fila, -1)) celdaDescontado.setValue(true);
    }
    // Cuándo se canceló: el panel lo esconde de "Todos" desde el día siguiente
    if (sobre.cambios.estado === "Cancelado") {
      hoja.getRange(fila, columna(hoja, "fecha_cancelado")).setValue(new Date());
    }
    if (sobre.cambios.estado === "Cancelado" && yaDescontado) {
      if (moverStock(hoja, fila, +1)) celdaDescontado.setValue(false);
    }
  });
}

// ===================== VENTA EN TIENDA y CAMBIAR PRENDAS =====================
// Precio que paga la clienta según la hoja (el de oferta si hay)
function precioDe(producto) {
  return producto.precio_oferta !== "" && producto.precio_oferta < producto.precio
    ? producto.precio_oferta : producto.precio;
}

// 89 con 10% → 80.10 (redondeado a céntimos)
function conDescuento(precio, porcentaje) {
  return Math.round(Number(precio) * (100 - (Number(porcentaje) || 0))) / 100;
}

// Revisa la lista de prendas que manda el panel y la "limpia"
function limpiarItems(items, productos) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) throw new Error("Agrega al menos una prenda");
  return items.map((item) => {
    const producto = productos.find((x) => String(x.id) === String(item.producto_id));
    if (!producto) throw new Error("No existe el producto " + item.producto_id);
    const cantidad = Math.floor(Number(item.cantidad));
    if (!(cantidad >= 1 && cantidad <= 50)) throw new Error("Cantidad inválida en " + producto.nombre);
    return { producto: producto, talla: String(item.talla || ""), color: String(item.color || ""), cantidad: cantidad };
  });
}

// ¿Alcanza el stock? "extra" = lo que se va a devolver antes (al cambiar prendas)
// Manzanita: antes de vender, miras el colgador; si falta, no se vende.
function revisarStock(items, extra) {
  const filasV = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Variantes").getDataRange().getValues();
  const t = filasV[0];
  const llave = (id, talla, color) => [id, talla, color].map(String).join("|");
  const stock = {};
  filasV.slice(1).forEach((f) => {
    stock[llave(f[t.indexOf("producto_id")], f[t.indexOf("talla")], f[t.indexOf("color")])] = Number(f[t.indexOf("stock")]) || 0;
  });
  const pide = {};
  items.forEach((i) => {
    const k = llave(i.producto.id, i.talla, i.color);
    if (!(k in stock)) throw new Error(i.producto.nombre + ": no existe la talla " + i.talla + (i.color ? " · " + i.color : ""));
    pide[k] = (pide[k] || 0) + i.cantidad;
    const hay = stock[k] + ((extra || {})[k] || 0);
    if (pide[k] > hay) throw new Error(i.producto.nombre + " " + i.talla + ": solo hay " + hay);
  });
}

// Código único para ventas en tienda: T-XXXXX
function codigoNuevo(hoja, letra) {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let intento = 0; intento < 20; intento++) {
    let c = letra + "-";
    for (let i = 0; i < 5; i++) c += letras.charAt(Math.floor(Math.random() * letras.length));
    if (filaDe(hoja, "pedido_id", c) === -1) return c;
  }
  throw new Error("No se pudo crear el código");
}

// Con clave (dueña o vendedora): venta en la tienda física.
// Se anota como pedido (origen "Tienda") y pasa de frente a Pagado o Separado,
// así el stock baja al instante y entra en la Caja de hoy.
// Descuento en SOLES: se reparte entre las prendas según lo que cuesta cada una
// (la más cara lleva más rebaja). Devuelve el precio final por unidad de cada línea.
// Las líneas de 1 unidad van al final para que se queden con los céntimos sueltos.
function repartirDescuento(lineas, centavos) {
  const cent = lineas.map((l) => Math.round(Number(l.precio) * 100));
  const sub = lineas.reduce((s, l, i) => s + cent[i] * l.cantidad, 0);
  const total = Math.min(Math.max(Math.round(centavos) || 0, 0), sub);
  const parte = lineas.map((l, i) => (sub ? Math.floor(total * cent[i] * l.cantidad / sub) : 0));
  let sobra = total - parte.reduce((a, b) => a + b, 0);
  const orden = lineas.map((l, i) => i).sort((a, b) => (lineas[b].cantidad > 1) - (lineas[a].cantidad > 1));
  const unidad = cent.slice();
  orden.forEach((i) => {
    const q = lineas[i].cantidad;
    const quiere = parte[i] + sobra;
    const rebaja = Math.min(Math.floor(quiere / q), cent[i]);
    unidad[i] = cent[i] - rebaja;
    sobra = quiere - rebaja * q;
  });
  return unidad.map((c) => c / 100);
}

function crearVenta(sobre, rol) {
  const productos = leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Productos");
  const items = limpiarItems(sobre.items, productos);
  // Descuento en %: lo revisa el SERVIDOR (aunque alguien cambie el panel, no pasa del tope)
  const descuento = Number(sobre.descuento) || 0;
  const tope = DESCUENTO_MAX[rol] || 0;
  if (descuento < 0 || descuento > tope) throw new Error("El descuento máximo es " + tope + "%");
  // ...o en SOLES (ej. prenda de S/ 59 a S/ 50 = S/ 9). El tope es el mismo % pero en plata.
  const soles = Number(sobre.descuento_soles) || 0;
  const lista = items.map((i) => ({ precio: precioDe(i.producto), cantidad: i.cantidad }));
  let precios = lista.map((l) => conDescuento(l.precio, descuento));
  if (soles) {
    if (descuento) throw new Error("Usa descuento en % o en soles, no los dos");
    const subCent = lista.reduce((s, l) => s + Math.round(l.precio * 100) * l.cantidad, 0);
    const topeSoles = Math.floor(subCent * tope / 100) / 100;
    if (soles < 0 || soles > topeSoles + 0.001) throw new Error("El descuento máximo es S/ " + topeSoles.toFixed(2) + " (" + tope + "%)");
    precios = repartirDescuento(lista, soles * 100);
  }
  const estado = sobre.estado === "Separado" ? "Separado" : "Pagado";
  if (METODOS_PAGO.indexOf(sobre.metodo_pago) === -1) throw new Error("Elige cómo pagó");
  revisarStock(items);

  const hoja = hojaPedidos();
  const id = codigoNuevo(hoja, "T");
  const fecha = new Date();
  items.forEach((i, n) => {
    agregarFila(hoja, {
      pedido_id: id, fecha: fecha, producto_id: i.producto.id, producto: i.producto.nombre,
      talla: i.talla.slice(0, 10), color: i.color.slice(0, 30), cantidad: i.cantidad,
      precio: precios[n], descuento: soles ? "S/ " + soles.toFixed(2) : (descuento || ""),
      costo: i.producto.costo === undefined ? "" : i.producto.costo,
      estado: "Nuevo", stock_descontado: false, origen: "Tienda",
    });
  });
  // El resto (stock, fecha de pago, adelanto...) lo hace la misma receta de siempre
  const cambios = {
    estado: estado, metodo_pago: sobre.metodo_pago,
    cliente: String(sobre.cliente || ""), celular: String(sobre.celular || ""), notas: String(sobre.notas || ""),
  };
  if (estado === "Separado") {
    cambios.adelanto = Number(sobre.adelanto) || 0;
    cambios.fecha_limite = String(sobre.fecha_limite || "");
  }
  actualizarPedido({ pedido_id: id, cambios: cambios });
  return id;
}

// Con clave: la clienta cambió de idea. Se reemplazan las prendas del pedido.
// Si el pedido ya había sacado stock (Separado/Pagado), primero se devuelven
// las prendas viejas y luego se sacan las nuevas. Entregado/Cancelado no se tocan.
function editarLineas(sobre) {
  const hoja = hojaPedidos();
  const filas = filasDe(hoja, "pedido_id", sobre.pedido_id);
  if (filas.length === 0) throw new Error("No existe el pedido " + sobre.pedido_id);
  const titulos = hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0];
  const viejas = filas.map((fila) => {
    const valores = hoja.getRange(fila, 1, 1, titulos.length).getValues()[0];
    const datos = {};
    titulos.forEach((t, i) => { datos[t] = valores[i]; });
    return { fila: fila, datos: datos };
  });
  const base = viejas[0].datos;
  if (base.estado === "Entregado" || base.estado === "Cancelado") {
    throw new Error("Un pedido " + base.estado + " ya no se puede cambiar");
  }
  const productos = leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Productos");
  const items = limpiarItems(sobre.items, productos);
  const descuenta = ESTADOS_SIN_STOCK.indexOf(base.estado) > -1;

  // 1. Revisamos ANTES de mover nada (contando lo que se va a devolver)
  if (descuenta) {
    const extra = {};
    viejas.forEach((v) => {
      if (v.datos.stock_descontado !== true) return;
      const k = [v.datos.producto_id, v.datos.talla, v.datos.color].map(String).join("|");
      extra[k] = (extra[k] || 0) + (Number(v.datos.cantidad) || 1);
    });
    revisarStock(items, extra);
  }
  // 2. Devolvemos las prendas viejas al colgador
  viejas.forEach((v) => { if (v.datos.stock_descontado === true) moverStock(hoja, v.fila, +1); });
  // 3. Borramos las filas viejas (de abajo hacia arriba, para no saltar filas)
  filas.slice().sort((a, b) => b - a).forEach((f) => hoja.deleteRow(f));
  // 4. Escribimos las nuevas con los mismos datos del pedido (clienta, estado, fechas...)
  const COMPARTIDOS = ["pedido_id", "fecha", "estado", "fecha_pago", "cliente", "celular", "notas",
    "adelanto", "fecha_limite", "fecha_cancelado", "fecha_separado", "metodo_pago", "origen", "descuento"];
  items.forEach((i) => {
    // Si la prenda ya estaba en el pedido, conserva su precio y costo de ese momento
    const igual = viejas.find((v) => String(v.datos.producto_id) === String(i.producto.id) &&
      String(v.datos.talla) === i.talla && String(v.datos.color) === i.color);
    const fila = {};
    COMPARTIDOS.forEach((t) => { fila[t] = base[t] === undefined ? "" : base[t]; });
    Object.assign(fila, {
      producto_id: i.producto.id, producto: i.producto.nombre,
      talla: i.talla.slice(0, 10), color: i.color.slice(0, 30), cantidad: i.cantidad,
      // Una prenda nueva lleva el mismo descuento en % que tenía el pedido
      // (si fue en soles, "S/ 9.00" no es número: la nueva va a precio normal)
      precio: igual ? igual.datos.precio : conDescuento(precioDe(i.producto), base.descuento),
      costo: igual ? igual.datos.costo : (i.producto.costo === undefined ? "" : i.producto.costo),
      stock_descontado: false,
    });
    agregarFila(hoja, fila);
    if (descuenta) {
      const nueva = hoja.getLastRow();
      if (moverStock(hoja, nueva, -1)) hoja.getRange(nueva, columna(hoja, "stock_descontado")).setValue(true);
    }
  });
}

// Suma (+1) o resta (-1) × cantidad al stock de la talla/color de esa fila. true si la encontró
function moverStock(hoja, fila, signo) {
  const get = (t) => hoja.getRange(fila, columna(hoja, t)).getValue();
  const cantidad = Number(get("cantidad")) || 1;
  const hojaV = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Variantes");
  const filasV = hojaV.getDataRange().getValues();
  const t = filasV[0];
  const i = filasV.findIndex((f, k) => k > 0 &&
    String(f[t.indexOf("producto_id")]) === String(get("producto_id")) &&
    String(f[t.indexOf("talla")]) === String(get("talla")) &&
    String(f[t.indexOf("color")]) === String(get("color")));
  if (i === -1) return false;
  const celdaStock = hojaV.getRange(i + 1, t.indexOf("stock") + 1);
  celdaStock.setValue(Math.max(0, Number(celdaStock.getValue()) + signo * cantidad));
  return true;
}

// ===================== BAJAS (dañada, perdida, regalo...) =====================
// Saca prendas del stock SIN venderlas y anota cuánto costaron: eso es pérdida.
// Pestaña "Bajas" (se crea sola): fecha | producto_id | producto | talla | color | cantidad | costo | motivo
const MOTIVOS_BAJA = ["Dañada", "Perdida", "Regalo o muestra", "Otro"];

function darDeBaja(b) {
  if (!b || MOTIVOS_BAJA.indexOf(b.motivo) === -1) throw new Error("Motivo inválido");
  const cantidad = Math.floor(Number(b.cantidad));
  if (!(cantidad >= 1 && cantidad <= 100)) throw new Error("Cantidad inválida");

  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const producto = leerPestana(libro, "Productos").find((p) => String(p.id) === String(b.producto_id));
  if (!producto) throw new Error("No existe el producto " + b.producto_id);

  // Buscamos la talla/color y bajamos su stock
  const hojaV = libro.getSheetByName("Variantes");
  const filasV = hojaV.getDataRange().getValues();
  const t = filasV[0];
  const i = filasV.findIndex((f, k) => k > 0 &&
    String(f[t.indexOf("producto_id")]) === String(b.producto_id) &&
    String(f[t.indexOf("talla")]) === String(b.talla) &&
    String(f[t.indexOf("color")]) === String(b.color));
  if (i === -1) throw new Error("No existe esa talla/color");
  const celda = hojaV.getRange(i + 1, t.indexOf("stock") + 1);
  const stock = Number(celda.getValue()) || 0;
  if (cantidad > stock) throw new Error("Solo hay " + stock + " en stock");
  celda.setValue(stock - cantidad);

  // Anotamos la baja con el costo de HOY (queda congelado, como en las ventas)
  const hojaB = libro.getSheetByName("Bajas") || libro.insertSheet("Bajas");
  if (hojaB.getLastRow() === 0) {
    hojaB.appendRow(["fecha", "producto_id", "producto", "talla", "color", "cantidad", "costo", "motivo"]);
  }
  hojaB.appendRow([new Date(), producto.id, producto.nombre, String(b.talla), String(b.color), cantidad,
    producto.costo === "" || producto.costo === undefined ? "" : Number(producto.costo), b.motivo]);
  return stock - cantidad;
}

// Con clave: { BL01: 25, ZA01: 30, ... } para el panel
function listarCostos() {
  const costos = {};
  leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Productos").forEach((p) => {
    costos[p.id] = p.costo === undefined ? "" : p.costo;
  });
  return costos;
}

function sinTildes(texto) {
  return String(texto).normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Empaqueta cualquier dato como JSON para mandarlo de vuelta
function responder(dato) {
  return ContentService
    .createTextOutput(JSON.stringify(dato))
    .setMimeType(ContentService.MimeType.JSON);
}
