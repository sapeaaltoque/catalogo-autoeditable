// ===== SapeaAlToque API =====
// doGet  → ENTREGA los productos (con sus variantes) a la web. Es público.
// doPost → GUARDA. Casi todo pide clave; solo son públicos "registrarPedido"
//          (una clienta toca "Pedir por WhatsApp") y "registrarReclamo" (Libro de Reclamaciones)
//          y "registrarVisita" (Agenda tu visita).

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

  // ...?hoja=promociones → solo las promos que corren HOY (las futuras o pausadas no se cuentan)
  if (e && e.parameter && e.parameter.hoja === "promociones") {
    const hoy = diaDe(new Date());
    return responder(leerPromos().filter((p) => promoVigente(p, hoy)));
  }

  // ...?hoja=cerrados → los días que la tienda no abre (para no ofrecerlos en "Agenda tu visita")
  if (e && e.parameter && e.parameter.hoja === "cerrados") {
    return responder(leerCerrados());
  }

  // 1. Leemos las dos pestañas con la MISMA receta (la función de abajo)
  const productos = leerProductos();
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
  titulosLeidos = {};
  // El "candado": si dos personas guardan al mismo tiempo, una espera su turno.
  // Solo MIRAR (listar) no pide candado: así una venta no hace cola detrás de una lista.
  const candado = LockService.getScriptLock();
  let conCandado = false;
  const cerrarCandado = () => { candado.waitLock(10000); conCandado = true; };

  try {
    const sobre = JSON.parse(e.postData.contents);
    if (SOLO_MIRAR.indexOf(sobre.accion) === -1) cerrarCandado();

    // 0. Puerta sin clave: el catálogo anota un pedido nuevo
    if (sobre.accion === "registrarPedido") {
      registrarPedido(sobre.pedido);
      return responder({ ok: true });
    }

    // 0b. También sin clave: una clienta llena el Libro de Reclamaciones (reclamaciones.html)
    if (sobre.accion === "registrarReclamo") {
      return responder(registrarReclamo(sobre.reclamo));
    }

    // 0c. También sin clave: una clienta agenda su visita a la tienda
    if (sobre.accion === "registrarVisita") {
      registrarVisita(sobre.visita);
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
        return responder({ ok: true, variantes: guardarProducto(sobre) });
      case "crearProducto":
        return responder({ ok: true, id: crearProducto(sobre) });
      case "ingresarMercaderia":
        return responder({ ok: true, variantes: ingresarMercaderia(sobre.ingreso) });
      case "listarIngresos":
        return responder({ ok: true, ingresos: leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Ingresos").slice(-30).reverse() });
      case "firmarSubida":
        return responder(firmarSubida(sobre.id, sobre.carpeta));
      case "listarCostos": {
        const costos = listarCostos();
        // Al ayudante solo le decimos SI tiene costo (true), nunca cuánto
        if (rol !== "admin") Object.keys(costos).forEach((id) => { costos[id] = costos[id] === "" ? "" : true; });
        return responder({ ok: true, costos: costos });
      }
      case "listarPedidos": {
        const libro = SpreadsheetApp.getActiveSpreadsheet();
        // Solo escribe (y ahí sí con candado) si hay ventas de antes de "Cobros"
        if (cobrosQueFaltan(leerPestana(libro, "Pedidos"), leerPestana(libro, "Cobros")).length) {
          cerrarCandado();
          completarCobros();
        }
        return responder(Object.assign({ ok: true }, datosPedidos(rol)));
      }
      case "crearVenta": {
        const repetida = ventaRepetida(sobre.intento);
        const datos = repetida ? { ok: true, pedido_id: repetida, repetida: true } : { ok: true, pedido_id: crearVenta(sobre, rol) };
        return responder(Object.assign(datos, datosPedidos(rol)));
      }
      case "editarLineas":
        editarLineas(sobre, rol);
        return responder(Object.assign({ ok: true }, datosPedidos(rol)));
      case "actualizarPedido":
        actualizarPedido(sobre, rol);
        return responder(Object.assign({ ok: true }, datosPedidos(rol)));
      case "guardarCerrado":
        guardarCerrado(sobre.dia, sobre.cerrado);
        return responder({ ok: true, cerrados: leerCerrados() });
      case "marcarVisita":
        marcarVisita(sobre.visita_id, sobre.estado);
        return responder({ ok: true });
      case "anotarBoleta":
        return responder({ ok: true, boleta: anotarBoleta(sobre.cobro_id, sobre.boleta) });
      case "enviarComprobante":
        enviarComprobante(sobre.cobro_id, sobre.correo, rol);
        return responder({ ok: true });
      case "darDeBaja":
        return responder({ ok: true, stock: darDeBaja(sobre.baja) });
      case "listarBajas":
        return responder({ ok: true, bajas: leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Bajas") });
      case "guardarCategorias":
        guardarCategorias(sobre.categorias);
        return responder({ ok: true });
      case "listarPromos":
        return responder({ ok: true, promos: leerPromos() });
      case "guardarPromo":
        return responder({ ok: true, promo_id: guardarPromo(sobre.promo, rol, sobre.clave_admin), promos: leerPromos() });
      case "eliminarPromo":
        eliminarPromo(sobre.promo_id, rol, sobre.clave_admin);
        return responder({ ok: true, promos: leerPromos() });
      case "agregarCategoria":
        agregarCategoria(sobre.categoria, sobre.grupo);
        return responder({ ok: true });
      default:
        return responder({ ok: false, error: "Acción desconocida" });
    }
  } catch (error) {
    return responder({ ok: false, error: String(error) });
  } finally {
    if (conCandado) {
      SpreadsheetApp.flush();              // que todo quede escrito ANTES de dejar pasar al siguiente
      candado.releaseLock();
    }
  }
}

// ===================== ROLES: ADMINISTRADOR Y AYUDANTE =====================
// Dos llaves para la misma puerta: la de la dueña abre todo; la del ayudante,
// solo lo del día a día. Si CLAVE_AYUDANTE no existe, solo entra la dueña.
// (La vendedora MIRA los productos y las promos, pero no los cambia. El stock
//  igual se mueve solo cuando registra una venta o cambia un pedido)
const SOLO_MIRAR = ["probarClave", "listarPedidos", "listarCostos", "listarPromos", "listarBajas", "listarIngresos", "firmarSubida",
  "enviarComprobante"];      // manda un correo, no cambia ventas: no hace cola
const SOLO_ADMIN = ["guardarCerrado", "anotarBoleta", "guardarProducto", "firmarSubida", "agregarCategoria", "guardarPromo", "eliminarPromo",
  "darDeBaja", "listarBajas", "guardarCategorias", "crearProducto", "ingresarMercaderia", "listarIngresos"];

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

// ===================== PROMOCIONES (3x2 y 3 x monto) =====================
// Pestaña "Promociones" (se crea sola), una fila por promo:
//   promo_id | nombre | tipo | monto | desde | hasta | activo | productos
// pendiente = TRUE: la armó la vendedora y falta que la administradora la apruebe
// tipo: "3x2" o "3xmonto" · hasta vacío = sin fecha de fin · productos: ids separados por coma
const TITULOS_PROMOS = ["promo_id", "nombre", "tipo", "monto", "desde", "hasta", "activo", "productos", "pendiente"];

// Una fecha → "2026-12-28", siempre con la hora de Perú
function diaDe(fecha) {
  return Utilities.formatDate(new Date(fecha), "America/Lima", "yyyy-MM-dd");
}

function leerPromos() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  // Si alguien escribe la fecha a mano, la hoja la guarda como fecha y no como texto
  const dia = (v) => (v instanceof Date
    ? Utilities.formatDate(v, libro.getSpreadsheetTimeZone(), "yyyy-MM-dd") : String(v || "").trim());
  return leerPestana(libro, "Promociones").map((f) => ({
    promo_id: String(f.promo_id),
    nombre: String(f.nombre),
    tipo: f.tipo === "3x2" ? "3x2" : "3xmonto",
    monto: Number(f.monto) || 0,
    desde: dia(f.desde),
    hasta: dia(f.hasta),
    activo: f.activo === true || String(f.activo).toUpperCase() === "TRUE",
    pendiente: f.pendiente === true || String(f.pendiente).toUpperCase() === "TRUE",
    eliminada: f.eliminada === true || String(f.eliminada).toUpperCase() === "TRUE",
    productos: String(f.productos || "").split(",").map((x) => x.trim()).filter((x) => x),
  })).filter((p) => p.tipo === "3x2" || p.monto > 0);      // 3 x S/ 0 regalaría todo: se ignora
}

// Crea (sin promo_id) o cambia una promo.
// La vendedora puede armarla y pausarla, pero para que quede ACTIVA la administradora
// tiene que poner su clave. Se revisa aquí, en el servidor: el panel solo la pide.
function guardarPromo(p, rol, claveAdmin) {
  if (!p) throw new Error("Promo inválida");
  if (rol !== "admin" && p.activo !== false && rolDe(claveAdmin) !== "admin") {
    throw new Error(claveAdmin ? "La clave de administrador no es correcta" : "Falta la clave de administrador para activar la promo");
  }
  const nombre = String(p.nombre || "").trim().slice(0, 40);
  const tipo = p.tipo === "3x2" ? "3x2" : p.tipo === "3xmonto" ? "3xmonto" : "";
  const monto = tipo === "3x2" ? "" : Math.round(Number(p.monto) * 100) / 100;
  const desde = String(p.desde || ""), hasta = String(p.hasta || "");
  const esDia = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t);
  if (!nombre) throw new Error("Ponle un nombre a la promo");
  if (!tipo) throw new Error("Elige el tipo de promo");
  if (tipo === "3xmonto" && !(monto > 0)) throw new Error("Escribe cuánto cuestan las 3 prendas");
  if (!esDia(desde)) throw new Error("Elige desde qué día empieza");
  if (hasta && (!esDia(hasta) || hasta < desde)) throw new Error("La fecha de fin no puede ser antes del inicio");

  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const existen = {};
  leerPestana(libro, "Productos").forEach((x) => { existen[String(x.id)] = x.nombre; });
  const ids = (Array.isArray(p.productos) ? p.productos : []).map(String)
    .filter((id, i, todos) => id in existen && todos.indexOf(id) === i);
  if (!ids.length) throw new Error("Marca al menos una prenda");

  // Una prenda no puede estar en dos promos a la vez: no se sabría cuál aplicar
  const activo = p.activo !== false;
  if (activo) {
    leerPromos().forEach((otra) => {
      const seCruzan = (!hasta || otra.desde <= hasta) && (!otra.hasta || desde <= otra.hasta);
      if (otra.promo_id === String(p.promo_id || "") || !otra.activo || !seCruzan) return;
      const repetida = ids.find((id) => otra.productos.indexOf(id) > -1);
      if (repetida) throw new Error(existen[repetida] + " ya está en la promo «" + otra.nombre + "» en esas fechas");
    });
  }

  // Si la vendedora CAMBIÓ algo de una promo sin la clave, queda por aprobar
  // (pausarla tal como está no cuenta como cambio)
  const antes = leerPromos().find((x) => x.promo_id === String(p.promo_id || ""));
  const cambio = !antes || antes.nombre !== nombre || antes.tipo !== tipo || antes.monto !== Number(monto) ||
    antes.desde !== desde || antes.hasta !== hasta || antes.productos.join(",") !== ids.join(",");
  const pendiente = !activo && (p.pendiente === true || (rol !== "admin" && (cambio || antes.pendiente)));

  let hoja = libro.getSheetByName("Promociones");
  if (!hoja) {
    hoja = libro.insertSheet("Promociones");
    hoja.appendRow(TITULOS_PROMOS);
    hoja.setFrozenRows(1);
  }
  let id = String(p.promo_id || "");
  let fila = id ? filaDe(hoja, "promo_id", id) : -1;
  if (id && fila === -1) throw new Error("No existe esa promo");
  if (antes && antes.eliminada) throw new Error("Esa promo ya fue eliminada");
  if (!id) {
    const numeros = leerPestana(libro, "Promociones").map((x) => Number(String(x.promo_id).slice(2)) || 0);
    id = "PR" + String(Math.max(0, ...numeros) + 1).padStart(2, "0");
    fila = hoja.getLastRow() + 1;
  }
  const datos = { promo_id: id, nombre: nombre, tipo: tipo, monto: monto, desde: desde, hasta: hasta,
    activo: activo, productos: ids.join(","), pendiente: pendiente };
  TITULOS_PROMOS.forEach((t) => {
    const celda = hoja.getRange(fila, columna(hoja, t));
    // "@" = formato texto: así la hoja no convierte "2026-12-28" en otra cosa
    if (["monto", "activo", "pendiente"].indexOf(t) === -1) celda.setNumberFormat("@");
    celda.setValue(datos[t]);
  });
  return id;
}

// Eliminar = se apaga y ya no sale en el panel ni en el catálogo. La fila se queda en la hoja
// (eliminada = TRUE): así los pedidos que ya la usaron se pueden seguir cambiando con su precio,
// y una promo nueva nunca hereda su código.
// La vendedora borra sola lo que está por aprobar; para lo demás hace falta la clave de administrador.
function eliminarPromo(id, rol, claveAdmin) {
  const promo = leerPromos().find((x) => x.promo_id === String(id || ""));
  if (!promo) throw new Error("No existe esa promo");
  if (promo.eliminada) return;                 // ya estaba: no pasa nada
  if (rol !== "admin" && !promo.pendiente && rolDe(claveAdmin) !== "admin") {
    throw new Error(claveAdmin ? "La clave de administrador no es correcta" : "Falta la clave de administrador para eliminar la promo");
  }
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Promociones");
  const fila = filaDe(hoja, "promo_id", promo.promo_id);
  hoja.getRange(fila, columna(hoja, "activo")).setValue(false);
  hoja.getRange(fila, columna(hoja, "eliminada")).setValue(true);
}

// >>> CALCULADORA DE PROMOS (este bloque es IGUAL en js/promos.js y en Codigo.gs)
// Manzanita: juntamos en una mesa las prendas de la misma promo, de la más cara
// a la más barata, y probamos cada una: ¿va suelta o entra en un trío?
// Nos quedamos con la combinación en la que la clienta paga MENOS. Por eso:
//  - si lleva 4, la que queda suelta va a su precio de siempre;
//  - si lleva 6, salen 2 tríos;
//  - si la promo saliera más cara que comprar suelto, no se aplica.
//
// lineas = [{ producto_id, cantidad, precio, normal }]
//   precio = lo que cuesta suelta (el de oferta, si tiene) · normal = precio sin oferta
// Devuelve:
//   partes = las líneas ya con su precio final por unidad (una línea se puede partir en dos)
//   promos = qué promo se usó, cuántas veces, cuánto ahorra y cuántas prendas faltan para otro trío
function aplicarPromos(lineas, promos) {
  const cent = (n) => Math.round(Number(n || 0) * 100);      // en céntimos, para no perder decimales
  const partes = {};
  const anotar = (i, precio, promo) => {
    const k = [i, precio, promo ? promo.promo_id : ""].join("|");
    if (!partes[k]) partes[k] = { i: i, cantidad: 0, precio: precio / 100, promo_id: promo ? promo.promo_id : "", promo: promo ? promo.nombre : "" };
    partes[k].cantidad++;
  };
  const usadas = {};
  const resumen = [];

  promos.forEach((promo) => {
    // 1. A la mesa: una ficha por UNIDAD (si lleva 2 iguales, son 2 fichas)
    const mesa = [];
    lineas.forEach((l, i) => {
      if (usadas[i] || promo.productos.indexOf(String(l.producto_id)) === -1) return;
      usadas[i] = true;
      for (let n = 0; n < l.cantidad; n++) mesa.push({ i: i, suelta: cent(l.precio), normal: cent(l.normal) });
    });
    if (!mesa.length) return;
    mesa.sort((a, b) => b.normal - a.normal || a.i - b.i);

    // 2. Lo que se paga al poner una prenda en el lugar 0, 1 o 2 del trío
    //    3x2: se pagan las dos primeras (las más caras) · 3xmonto: el monto, una vez por trío
    const paga = (u, lugar) => (promo.tipo === "3x2" ? (lugar < 2 ? u.normal : 0) : (lugar === 2 ? cent(promo.monto) : 0));

    // 3. De atrás para adelante: lo mínimo que se paga desde cada prenda
    //    (minimo[k][lugar] = con "lugar" prendas ya puestas en el trío abierto)
    const minimo = [];
    minimo[mesa.length] = [0, Infinity, Infinity];           // no se vale dejar un trío a medias
    for (let k = mesa.length - 1; k >= 0; k--) {
      minimo[k] = [0, 1, 2].map((lugar) => Math.min(
        mesa[k].suelta + minimo[k + 1][lugar],
        paga(mesa[k], lugar) + minimo[k + 1][(lugar + 1) % 3]));
    }

    // 4. Recorremos la mesa siguiendo ese mínimo y armamos los tríos
    let trio = [], veces = 0, ahorro = 0;
    mesa.forEach((u, k) => {
      const lugar = trio.length;
      if (mesa[k].suelta + minimo[k + 1][lugar] === minimo[k][lugar]) { anotar(u.i, u.suelta, null); return; }
      trio.push(u);
      if (trio.length < 3) return;
      // 5. Trío completo: la rebaja se reparte según el precio de cada prenda
      const total = trio.reduce((s, x, lug) => s + paga(x, lug), 0);
      const normal = trio.reduce((s, x) => s + x.normal, 0);
      let queda = total;
      trio.forEach((x, n) => {
        const parte = n === 2 ? queda : Math.floor(total * x.normal / (normal || 1));   // la última se lleva el céntimo suelto
        queda -= parte;
        anotar(x.i, parte, promo);
      });
      veces++;
      ahorro += trio.reduce((s, x) => s + x.suelta, 0) - total;
      trio = [];
    });
    const sueltas = mesa.length - veces * 3;
    resumen.push({ promo_id: promo.promo_id, nombre: promo.nombre, veces: veces, ahorro: ahorro / 100,
      faltan: sueltas === 1 || sueltas === 2 ? 3 - sueltas : 0 });
  });

  // 6. Lo que no está en ninguna promo va a su precio
  lineas.forEach((l, i) => { if (!usadas[i]) for (let n = 0; n < l.cantidad; n++) anotar(i, cent(l.precio), null); });
  const lista = Object.keys(partes).map((k) => partes[k]).sort((a, b) => a.i - b.i);
  return {
    partes: lista, promos: resumen,
    total: lista.reduce((s, p) => s + Math.round(p.precio * 100) * p.cantidad, 0) / 100,
    ahorro: resumen.reduce((s, p) => s + Math.round(p.ahorro * 100), 0) / 100,
  };
}

// ¿La promo corre ese día? Las fechas son textos "2026-12-28": se comparan como en un diccionario
function promoVigente(promo, dia) {
  return promo.activo === true && promo.desde <= dia && (!promo.hasta || dia <= promo.hasta);
}
// La promo en la que está esa prenda (o undefined). Regla de la tienda: una prenda
// que está en una promo NO lleva otro descuento (ni oferta, ni liquidación, ni el
// de la venta), aunque la clienta lleve solo 1 o 2.
function promoDePrenda(id, promos) {
  return promos.find((p) => p.productos.indexOf(String(id)) > -1);
}
// <<< FIN CALCULADORA DE PROMOS

// ===================== AYUDANTES =====================
// Busca la columna por su título. Si no existe, la crea al final (así podemos
// agregar columnas nuevas como "fotos" sin tocar la hoja a mano).
// Los títulos de cada pestaña se leen UNA vez por pedido. Manzanita: en vez de ir a
// mirar el letrero del estante cada vez, lo miramos una vez y lo recordamos.
// (Cada viaje a la hoja cuesta tiempo: antes una venta hacía más de 130.)
let titulosLeidos = {};
function titulosDe(hoja) {
  const nombre = hoja.getName();
  if (!titulosLeidos[nombre]) titulosLeidos[nombre] = hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0];
  return titulosLeidos[nombre];
}

function columna(hoja, titulo) {
  const titulos = titulosDe(hoja);
  let i = titulos.indexOf(titulo);
  if (i === -1) {
    i = titulos.length;
    hoja.getRange(1, i + 1).setValue(titulo);
    titulos.push(titulo);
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

// Si alguien escribe "=Productos!J2" en una nota, la hoja lo tomaría como fórmula y
// podría mostrar datos privados (los costos). Con la comilla queda como texto.
const sinFormula = (v) => (typeof v === "string" && /^[=+]/.test(v) ? "'" + v : v);

// Agrega una fila poniendo cada dato bajo su título
function agregarFila(hoja, datos) {
  hoja.appendRow(titulosDe(hoja).map((t) => (t in datos ? sinFormula(datos[t]) : "")));
}

// Igual, pero varias filas en un solo viaje
function agregarFilas(hoja, lista) {
  if (!lista.length) return;
  const titulos = titulosDe(hoja);
  const desde = hoja.getLastRow() + 1;
  const faltan = desde + lista.length - 1 - hoja.getMaxRows();
  if (faltan > 0) hoja.insertRowsAfter(hoja.getMaxRows(), faltan);
  hoja.getRange(desde, 1, lista.length, titulos.length)
    .setValues(lista.map((datos) => titulos.map((t) => (t in datos ? sinFormula(datos[t]) : ""))));
  // Las fechas se ven con su hora (antes la hoja mostraba solo el día)
  titulos.forEach((t, c) => {
    if (lista[0][t] instanceof Date) hoja.getRange(desde, c + 1, lista.length, 1).setNumberFormat("dd/mm/yyyy hh:mm");
  });
}

// ===================== PRODUCTOS =====================
// Los productos con su precio de HOY: si el precio especial ya venció (oferta_hasta quedó
// atrás), se lee como si no lo tuviera. Así la preventa termina sola, sin que nadie la apague.
function leerProductos() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hoy = diaDe(new Date());
  return leerPestana(libro, "Productos").map((p) => {
    const v = p.oferta_hasta;
    const hasta = v instanceof Date
      ? Utilities.formatDate(v, libro.getSpreadsheetTimeZone(), "yyyy-MM-dd") : String(v || "").trim();
    p.oferta_hasta = hasta;
    if (hasta && hasta < hoy) { p.precio_oferta = ""; p.tipo_oferta = ""; p.oferta_hasta = ""; }
    return p;
  });
}
// Escribe en la hoja los cambios de UN producto y de sus tallas
function guardarProducto(sobre) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hojaP = libro.getSheetByName("Productos");
  const fila = filaDe(hojaP, "id", sobre.id);
  if (fila === -1) throw new Error("No existe el producto " + sobre.id);
  // Las tallas se revisan ANTES de escribir nada: si algo no cuadra, no se guarda a medias
  const lista = sobre.variantes && sobre.reemplazarVariantes ? variantesNuevas(sobre) : null;

  // Lista blanca: el panel SOLO puede tocar estas columnas
  const PERMITIDOS = ["nombre", "categoria", "descripcion", "precio", "precio_oferta", "tipo_oferta", "oferta_hasta",
                      "visible", "destacado", "foto_url", "fotos", "costo"];
  // tipo_oferta: "" = Oferta (la de siempre) · "preventa" = precio especial de lanzamiento, por unos días
  //              "liquidacion" = Liquidación (remate)
  if (sobre.producto && "tipo_oferta" in sobre.producto) {
    if (["liquidacion", "preventa"].indexOf(sobre.producto.tipo_oferta) === -1) sobre.producto.tipo_oferta = "";
  }
  // oferta_hasta: último día del precio especial ("2026-12-31"; vacío = sin fin). La preventa siempre lleva
  if (sobre.producto && "oferta_hasta" in sobre.producto) {
    const hasta = String(sobre.producto.oferta_hasta || "");
    if (hasta && !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) throw new Error("La fecha de fin no es válida");
    if (!hasta && sobre.producto.tipo_oferta === "preventa") throw new Error("Elige hasta qué día dura la preventa");
    sobre.producto.oferta_hasta = hasta;
  }
  PERMITIDOS.forEach((campo) => {
    if (sobre.producto && campo in sobre.producto) {
      const celda = hojaP.getRange(fila, columna(hojaP, campo));
      if (campo === "oferta_hasta") celda.setNumberFormat("@");     // texto: que la hoja no cambie la fecha
      celda.setValue(sobre.producto[campo]);
    }
  });

  if (!sobre.variantes) return variantesDe(sobre.id);        // el panel se queda con el stock al día
  const hojaV = libro.getSheetByName("Variantes");

  if (sobre.reemplazarVariantes) {
    // Modo "lista completa": borramos sus tallas viejas y escribimos las nuevas.
    // Así se pueden agregar o quitar tallas y colores.
    const cId = columna(hojaV, "producto_id");
    const ids = hojaV.getRange(1, cId, hojaV.getLastRow(), 1).getValues();
    for (let k = ids.length - 1; k >= 1; k--) {         // de abajo hacia arriba, para no "saltar" filas
      if (String(ids[k][0]) === String(sobre.id)) hojaV.deleteRow(k + 1);
    }
    lista.forEach((v) => agregarFila(hojaV, Object.assign({ producto_id: sobre.id }, v)));
    return variantesDe(sobre.id);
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
  return variantesDe(sobre.id);
}

const variantesDe = (id) => leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Variantes").filter((v) => String(v.producto_id) === String(id));
// "negro" y "Negro " son el mismo color
const mismaVariante = (a, b) => ["talla", "color"].every((t) =>
  String(a[t] === undefined ? "" : a[t]).trim().toLowerCase() === String(b[t] === undefined ? "" : b[t]).trim().toLowerCase());

// Tallas y colores que se van a escribir: sin repetidas y con stock entero
// (dos filas de la misma talla confunden: la venta bajaría una y la tienda miraría la otra)
function limpiarVariantes(lista) {
  const limpias = lista.map((v) => ({ talla: String(v.talla || "").trim() || "Única", color: String(v.color || "").trim(),
    stock: Number(v.stock) || 0, precio: "" }));
  limpias.forEach((v, n) => {
    const nombre = v.talla + (v.color ? " · " + v.color : "");
    if (v.stock < 0 || Math.floor(v.stock) !== v.stock) throw new Error("Stock inválido en " + nombre);
    if (v.talla.length > LARGO_TEXTO || v.color.length > LARGO_TEXTO) throw new Error("El nombre de talla o color es muy largo: " + nombre);
    if (limpias.findIndex((x) => mismaVariante(x, v)) !== n) throw new Error(nombre + " está dos veces. Deja una sola fila con el total");
  });
  return limpias;
}

// La lista nueva de tallas, SIN pisar lo que se vendió o ingresó mientras se editaba.
// Manzanita: antes de corregir el cuaderno, miras si alguien escribió después que tú.
//   sobre.antes = cómo estaban las tallas al abrir la tarjeta
//   v.de        = de cuál de esas viene cada fila (las nuevas no traen)
function variantesNuevas(sobre) {
  const nuevas = limpiarVariantes(sobre.variantes);
  if (!Array.isArray(sobre.antes)) return nuevas;
  const ahora = variantesDe(sobre.id);
  const aviso = (v, hay) => new Error("El stock de " + v.talla + (v.color ? " · " + v.color : "") +
    " cambió mientras editabas: ahora hay " + hay + ". Toca Cerrar, abre la prenda otra vez y corrige ahí");
  const usadas = {};
  sobre.variantes.forEach((v, n) => {
    const antes = Number.isInteger(v.de) ? sobre.antes[v.de] : null;
    if (!antes) return;
    usadas[v.de] = true;
    const hoy = ahora.find((x) => mismaVariante(x, antes));
    if (!hoy) throw aviso(antes, 0);
    const hay = Number(hoy.stock) || 0;
    if (nuevas[n].stock === Number(antes.stock)) nuevas[n].stock = hay;      // no tocó el número: vale el de la hoja
    else if (hay !== Number(antes.stock)) throw aviso(antes, hay);           // lo tocó, pero ya era otro
    nuevas[n].precio = hoy.precio === undefined ? "" : hoy.precio;
  });
  // Tallas que quitó de la lista: solo se borran si siguen como las vio
  sobre.antes.forEach((antes, k) => {
    const hoy = !usadas[k] && ahora.find((x) => mismaVariante(x, antes));
    if (hoy && (Number(hoy.stock) || 0) !== Number(antes.stock)) throw aviso(antes, Number(hoy.stock) || 0);
  });
  // Tallas que entraron por otro lado y no estaban en su pantalla: se conservan
  ahora.filter((x) => !sobre.antes.some((antes) => mismaVariante(x, antes))).forEach((x) => {
    if (nuevas.some((v) => mismaVariante(v, x))) throw aviso(x, Number(x.stock) || 0);
    nuevas.push({ talla: x.talla, color: x.color, stock: Number(x.stock) || 0, precio: x.precio });
  });
  return nuevas;
}

// Agrega una fila en Productos y una fila por talla en Variantes.
// El id lo inventa el script: mismo prefijo que su categoría + el siguiente número.
function crearProducto(sobre) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const p = sobre.producto;
  if (!p.nombre || !p.categoria || !(Number(p.precio) > 0)) {
    throw new Error("Faltan nombre, categoría o precio");
  }
  // Si se cortó el internet y lo mandan otra vez, no se crea dos veces
  const yaEsta = sobre.intento && leerPestana(libro, "Ingresos").find((x) => String(x.ingreso_id) === String(sobre.intento));
  if (yaEsta) return yaEsta.producto_id;
  const variantes = limpiarVariantes(sobre.variantes || []);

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
  variantes.forEach((v) => agregarFila(hojaV, Object.assign({ producto_id: id }, v)));

  // ----- 4. Queda en el cuaderno de ingresos -----
  anotarIngresos(variantes.filter((v) => v.stock > 0).map((v) => ({
    ingreso_id: sobre.intento || "", tipo: "Producto nuevo", producto_id: id, producto: p.nombre, talla: v.talla, color: v.color,
    cantidad: v.stock, stock_queda: v.stock,
    costo: p.costo === "" || p.costo === undefined ? "" : Number(p.costo),
  })));

  return id;
}

// ===================== INGRESO DE MERCADERÍA =====================
// Manzanita: el cuaderno de la puerta del almacén. Cada caja que llega se anota
// (pestaña "Ingresos") y lo que trae se SUMA a lo que ya había en el colgador.
// Sumar (y no "escribir el número nuevo") evita borrar una venta hecha hace un minuto.
const TITULOS_INGRESOS = ["fecha", "ingreso_id", "tipo", "producto_id", "producto", "talla", "color",
                          "cantidad", "stock_queda", "costo", "nota"];

function anotarIngresos(filas) {
  if (!filas.length) return;
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = libro.getSheetByName("Ingresos") || libro.insertSheet("Ingresos");
  if (hoja.getLastRow() === 0) hoja.appendRow(TITULOS_INGRESOS);
  const fecha = new Date();
  filas.forEach((f) => agregarFila(hoja, Object.assign({ fecha: fecha }, f)));
}

// n = { ingreso_id, producto_id, items: [{ talla, color, cantidad }], costo, nota }
// Devuelve las tallas y colores del producto con su stock ya actualizado.
function ingresarMercaderia(n) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const producto = leerPestana(libro, "Productos").find((p) => String(p.id) === String(n && n.producto_id));
  if (!producto) throw new Error("No existe ese producto");
  const deEste = () => variantesDe(producto.id);

  // Si se cortó el internet y lo mandan otra vez, no se suma dos veces
  if (!n.ingreso_id) throw new Error("Falta el código del ingreso");
  if (leerPestana(libro, "Ingresos").some((x) => String(x.ingreso_id) === String(n.ingreso_id))) return deEste();

  // Primero revisamos TODO; recién después tocamos la hoja
  const items = (Array.isArray(n.items) ? n.items : []).slice(0, 100).map((i) => ({
    talla: String(i.talla || "").trim() || "Única", color: String(i.color || "").trim(), cantidad: Number(i.cantidad),
  }));
  if (!items.length) throw new Error("Escribe cuántas prendas llegaron");
  if (items.some((i) => Math.floor(i.cantidad) !== i.cantidad || i.cantidad < 1 || i.cantidad > 1000)) throw new Error("Cantidad inválida");
  if (items.some((i) => i.talla.length > LARGO_TEXTO || i.color.length > LARGO_TEXTO)) throw new Error("El nombre de talla o color es muy largo");
  const conCosto = n.costo !== "" && n.costo !== undefined && n.costo !== null;
  if (conCosto && !(Number(n.costo) >= 0)) throw new Error("Costo inválido");

  const hojaV = libro.getSheetByName("Variantes");
  const cStock = columna(hojaV, "stock");
  const anotadas = items.map((i) => {
    const filas = hojaV.getDataRange().getValues();
    const t = filas[0];
    const k = filas.findIndex((f, x) => x > 0 && String(f[t.indexOf("producto_id")]) === String(producto.id) &&
      mismaVariante({ talla: f[t.indexOf("talla")], color: f[t.indexOf("color")] }, i));
    let queda = i.cantidad;
    if (k > -1) {
      queda += Number(filas[k][cStock - 1]) || 0;
      hojaV.getRange(k + 1, cStock).setValue(queda);
    } else {
      agregarFila(hojaV, { producto_id: producto.id, talla: i.talla, color: i.color, stock: queda, precio: "" });
    }
    return { ingreso_id: n.ingreso_id, tipo: "Reposición", producto_id: producto.id, producto: producto.nombre,
      talla: i.talla, color: i.color, cantidad: i.cantidad, stock_queda: queda,
      costo: conCosto ? Number(n.costo) : "", nota: String(n.nota || "").slice(0, 200) };
  });
  anotarIngresos(anotadas);

  // Si esta vez costó distinto, el producto queda con el costo nuevo
  // (las ventas ya hechas conservan el costo que tenían)
  if (conCosto) {
    const hojaP = libro.getSheetByName("Productos");
    hojaP.getRange(filaDe(hojaP, "id", producto.id), columna(hojaP, "costo")).setValue(Number(n.costo));
  }
  return deEste();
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
  "adelanto", "fecha_limite", "fecha_cancelado", "fecha_separado", "metodo_pago", "origen", "descuento",
  "promo_id", "promo", "precio_antes",    // si entró en una promo: cuál, y cuánto costaba suelta
  "intento",                              // código del envío: evita anotar dos veces la misma venta
  "comprobante",                          // qué pidió la clienta: "Boleta" o "Nota de venta"
  "entrega",                              // cómo la recibe: recojo en tienda, delivery o envío nacional
  "nombre_venta", "descuento_prenda"];    // si en esa venta se le cambió el nombre o se le rebajó solo a esa prenda

// Solo queda ANOTADO: la boleta se sigue emitiendo en KeyFacil
const COMPROBANTES = ["Boleta", "Nota de venta"];
const YA_ENTREGADO = ["Entregado", "Cancelado"];
const ENTREGAS = ["Recojo en tienda", "Delivery", "Envío nacional"];

// Tope de letras de una talla o un color. El pedido los guarda COMPLETOS: si se cortaran,
// no se encontraría la prenda para bajar o devolver su stock
const LARGO_TEXTO = 60;

// Descuento máximo (%) en una venta en tienda: la vendedora hasta 10, la dueña lo que quiera
const DESCUENTO_MAX = { ayudante: 10, admin: 100 };

// Cómo pagó (para cuadrar la caja por medio de pago)
const METODOS_PAGO = ["Efectivo", "Yape", "Plin", "Tarjeta", "Transferencia", "Pago link"];

// Estados en los que la prenda YA NO está disponible para otra clienta
const ESTADOS_SIN_STOCK = ["Separado", "Pagado", "Entregado"];
const ESTADOS_PEDIDO = ["Nuevo", "Separado", "Pagado", "Entregado", "Cancelado"];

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

// La pestaña entera de un solo viaje: [{ fila: 2, datos: { pedido_id: ..., ... } }, ...]
function leerFilas(hoja) {
  const titulos = titulosDe(hoja);
  return hoja.getDataRange().getValues().slice(1).map((valores, k) => {
    const datos = {};
    titulos.forEach((t, i) => { datos[t] = valores[i] === undefined ? "" : valores[i]; });
    return { fila: k + 2, datos: datos };
  });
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

  const productos = leerProductos();
  const fecha = new Date();
  const prendas = items.map((item) => {
    const producto = productos.find((x) => x.id === item.producto_id);
    if (!producto) throw new Error("Producto inválido");
    return { producto: producto, talla: String(item.talla || ""), color: String(item.color || ""),
      cantidad: Math.min(Math.max(parseInt(item.cantidad, 10) || 1, 1), 10) };
  });
  // El precio lo pone la hoja, no la web (y las promos también)
  const hoy = diaDe(fecha);
  const promos = leerPromos().filter((x) => promoVigente(x, hoy));
  const lista = prendas.map((x) => lineaDePromo(x, promos));
  aplicarPromos(lista, promos).partes.forEach((parte) => {
    const item = prendas[parte.i];
    const producto = item.producto;
    agregarFila(hoja, {
      pedido_id: p.pedido_id,
      fecha: fecha,
      producto_id: producto.id,
      producto: producto.nombre,
      talla: item.talla.slice(0, LARGO_TEXTO),
      color: item.color.slice(0, LARGO_TEXTO),
      cantidad: parte.cantidad,
      precio: parte.precio,
      promo_id: parte.promo_id, promo: parte.promo, precio_antes: parte.promo_id ? lista[parte.i].precio : "",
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
// La vendedora solo va hacia adelante (separar, cobrar, entregar): ver revisarVendedora.
function actualizarPedido(sobre, rol) {
  const hoja = hojaPedidos();
  const cambios = sobre.cambios;
  // Leemos la pestaña UNA vez; de ahí en adelante solo se escribe
  const todas = leerFilas(hoja);
  const filas = todas.filter((f) => String(f.datos.pedido_id) === String(sobre.pedido_id));
  if (filas.length === 0) throw new Error("No existe el pedido " + sobre.pedido_id);
  const base = filas[0].datos;

  const PERMITIDOS = ["estado", "cliente", "celular", "notas", "adelanto", "fecha_limite", "metodo_pago", "comprobante", "entrega"];
  if ("comprobante" in cambios) {
    // La vendedora lo elige al cobrar un pedido web; una vez anotado, solo lo cambia la administradora
    if (rol !== "admin" && textoDe(base.comprobante) && cambios.comprobante !== textoDe(base.comprobante)) {
      throw new Error("Solo la administradora puede cambiar el comprobante de una venta");
    }
    if (cambios.comprobante !== "" && COMPROBANTES.indexOf(cambios.comprobante) === -1) throw new Error("Elige boleta o nota de venta");
  }
  if ("entrega" in cambios) {
    if (cambios.entrega !== "" && ENTREGAS.indexOf(cambios.entrega) === -1) throw new Error("Elige cómo se entrega");
    if (rol !== "admin" && YA_ENTREGADO.indexOf(base.estado) > -1 && cambios.entrega !== textoDe(base.entrega)) {
      throw new Error("Este pedido ya se cerró: solo la administradora puede cambiar cómo se entregó");
    }
  }
  if ("metodo_pago" in cambios && cambios.metodo_pago !== "" &&
      METODOS_PAGO.indexOf(cambios.metodo_pago) === -1) throw new Error("Método de pago inválido");
  if ("estado" in cambios && ESTADOS_PEDIDO.indexOf(cambios.estado) === -1) throw new Error("Estado inválido");

  const estadoAntes = base.estado;
  const nuevoEstado = cambios.estado || estadoAntes;
  if (rol !== "admin") revisarVendedora(base, nuevoEstado, cambios);

  // Si va a sacar prendas del colgador, miramos ANTES si alcanzan (sin cambiar nada todavía)
  const sacar = ESTADOS_SIN_STOCK.indexOf(cambios.estado) > -1
    ? filas.filter((f) => f.datos.stock_descontado !== true) : [];
  if (sacar.length) {
    revisarStock(sacar.map(({ datos: d }) => ({ producto: { id: d.producto_id, nombre: d.producto },
      talla: d.talla, color: d.color, cantidad: Number(d.cantidad) || 1 })));
  }
  // Cancelado, o de vuelta a Nuevo: las prendas regresan al colgador
  const devolver = cambios.estado === "Cancelado" || cambios.estado === "Nuevo"
    ? filas.filter((f) => f.datos.stock_descontado === true) : [];

  // ¿Cuánta plata debería haber entrado con el estado nuevo? La diferencia con lo
  // ya cobrado es el cobro (o la devolución) de hoy.
  const total = filas.reduce((s, f) => s + aCentavos(f.datos.precio) * (Number(f.datos.cantidad) || 1), 0);
  const cobrado = cobradoDe(sobre.pedido_id, completarCobros(todas.map((f) => f.datos)));
  let debeHaber = cobrado;
  if (nuevoEstado === "Separado") {
    debeHaber = aCentavos("adelanto" in cambios ? cambios.adelanto : base.adelanto);
    if (debeHaber < 0 || debeHaber > total) throw new Error("El adelanto no puede ser mayor que el total");
  } else if (YA_COBRADO.indexOf(nuevoEstado) > -1) debeHaber = total;
  else if (nuevoEstado === "Nuevo") debeHaber = 0;
  else if (estadoAntes !== "Cancelado" && sobre.devolver !== false) debeHaber = 0;   // Cancelado: se devolvió la plata
  const diferencia = debeHaber - cobrado;
  if (diferencia < 0 && rol !== "admin") throw new Error("Solo la administradora puede bajar lo que ya se cobró");
  const metodoAntes = String(base.metodo_pago);
  const metodo = "metodo_pago" in cambios ? cambios.metodo_pago : metodoAntes;
  if (diferencia > 0 && !metodo) throw new Error("Elige cómo pagó");
  if (rol !== "admin") {
    if (cobrado > 0 && diferencia === 0 && metodo !== metodoAntes) {
      throw new Error("Solo la administradora puede corregir la forma de pago de algo ya cobrado");
    }
    if (nuevoEstado === "Separado" && estadoAntes !== "Separado") adelantoMinimo(debeHaber, total);
  }

  // Todo está bien: ahora sí se escribe
  const ahora = new Date();
  const salieron = moverStocks(sacar.map((f) => f.datos), -1);
  moverStocks(devolver.map((f) => f.datos), +1);
  let costos = null;
  const nombres = { fecha_limite: "paga hasta", metodo_pago: "forma de pago" };
  const historia = [];
  filas.forEach((f, n) => {
    const d = f.datos;
    const poner = (campo, valor) => {
      if (d[campo] !== valor) hoja.getRange(f.fila, columna(hoja, campo)).setValue(sinFormula(valor));
    };
    PERMITIDOS.forEach((campo) => {
      const valor = String(cambios[campo]).slice(0, 300);
      if (!(campo in cambios) || textoDe(d[campo]) === valor) return;
      poner(campo, valor);
      if (n === 0) historia.push((nombres[campo] || campo) + ": " + (textoDe(d[campo]) || "vacío") + " → " + (valor || "vacío"));
    });
    // Al pagarse: anotamos la fecha de pago (para el reporte de ventas) y el costo
    // de ese momento (si después cambia el costo, las ventas viejas no se mueven)
    if (YA_COBRADO.indexOf(cambios.estado) > -1) {
      // Si no estaba cobrado (ej. se canceló y volvió), la fecha es la de HOY
      if (!d.fecha_pago || YA_COBRADO.indexOf(estadoAntes) === -1) poner("fecha_pago", ahora);
      if (d.costo === "") {
        costos = costos || listarCostos();
        const costo = costos[d.producto_id];
        if (costo !== undefined && costo !== "") poner("costo", costo);
      }
    }
    // Cuándo se separó
    if (cambios.estado === "Separado" && !d.fecha_separado) poner("fecha_separado", ahora);
    // Cuándo se canceló: el panel lo esconde de "Todos" desde el día siguiente
    if (cambios.estado === "Cancelado" && estadoAntes !== "Cancelado") poner("fecha_cancelado", ahora);
    // Separar también saca la prenda del stock: queda guardada para esa clienta
    if (salieron[sacar.indexOf(f)]) poner("stock_descontado", true);
    if (devolver.indexOf(f) > -1) poner("stock_descontado", false);
  });

  // El cuaderno de la caja
  if (diferencia > 0) {
    const tipo = nuevoEstado === "Separado" ? "Adelanto" : cobrado > 0 ? "Saldo" : "Venta";
    anotarCobro(sobre.pedido_id, tipo, diferencia, metodo, rol);
  } else if (diferencia < 0) {
    anotarCobro(sobre.pedido_id, nuevoEstado === "Cancelado" ? "Devolución" : "Corrección", diferencia, metodo || metodoAntes, rol);
  } else if (metodo && metodo !== metodoAntes) {
    // Solo corrigieron la forma de pago: se corrige en el último cobro
    const hojaC = hojaCobros();
    const suyos = leerFilas(hojaC).filter((f) => String(f.datos.pedido_id) === String(sobre.pedido_id) && Number(f.datos.monto) > 0);
    if (suyos.length) hojaC.getRange(suyos[suyos.length - 1].fila, columna(hojaC, "metodo_pago")).setValue(metodo);
  }
  anotarCambio(sobre.pedido_id, historia.join(" · "), rol);
}

// ===================== SEGURIDAD: lo que la vendedora NO puede hacer =====================
// Regla general: una vez que hay plata o prendas de por medio, solo se avanza
// (separar → pagar → entregar). Corregir hacia atrás es de la administradora.
const AVANCE = { Nuevo: 0, Separado: 1, Pagado: 2, Entregado: 3 };
const DIAS_SEPARADO = 7;                         // plazo máximo que da la vendedora
const DIAS_PEDIDO_WEB = 7;                       // un pedido web más viejo ya no conserva su precio
const DIA_MS = 24 * 60 * 60 * 1000;

// Fecha o texto → texto comparable ("2027-01-05")
function textoDe(v) {
  return v instanceof Date
    ? Utilities.formatDate(v, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), "yyyy-MM-dd") : String(v === undefined || v === null ? "" : v);
}

function revisarVendedora(base, nuevoEstado, cambios) {
  const antes = base.estado;
  if (nuevoEstado !== antes) {
    if (nuevoEstado === "Cancelado") throw new Error("Solo la administradora puede cancelar un pedido");
    if (antes === "Cancelado") throw new Error("Solo la administradora puede reactivar un pedido cancelado");
    if (AVANCE[nuevoEstado] < AVANCE[antes]) throw new Error("Solo la administradora puede regresar un pedido a " + nuevoEstado);
    if (antes === "Nuevo" && Date.now() - new Date(base.fecha).getTime() > DIAS_PEDIDO_WEB * DIA_MS) {
      throw new Error("Este pedido tiene más de " + DIAS_PEDIDO_WEB + " días y su precio puede haber cambiado. Regístralo como venta nueva");
    }
  }
  if (nuevoEstado !== "Separado") {              // adelanto y plazo solo tienen sentido en un separado
    delete cambios.adelanto;
    delete cambios.fecha_limite;
  } else if (antes !== "Separado") plazoSeparado(cambios.fecha_limite);
  else if ("fecha_limite" in cambios && !textoDe(base.fecha_limite)) plazoSeparado(cambios.fecha_limite);
  else if ("fecha_limite" in cambios && (!cambios.fecha_limite || String(cambios.fecha_limite) > textoDe(base.fecha_limite))) {
    throw new Error("Solo la administradora puede cambiar hasta cuándo se guarda un separado");
  }
}

// Un separado de la vendedora: mínimo la mitad y hasta 7 días (la regla de la tienda)
function adelantoMinimo(adelanto, total) {
  if (adelanto < Math.floor(total / 2)) {
    throw new Error("El adelanto mínimo es la mitad: S/ " + (Math.ceil(total / 2) / 100).toFixed(2) + ". Para menos, avisa a la administradora");
  }
}
function plazoSeparado(limite) {
  const dia = String(limite || "");
  const hoy = diaDe(new Date());
  const tope = diaDe(new Date(Date.now() + DIAS_SEPARADO * DIA_MS));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia < hoy) throw new Error("Pon hasta qué día se guarda el separado");
  if (dia > tope) throw new Error("Un separado se guarda hasta " + DIAS_SEPARADO + " días. Para más, avisa a la administradora");
}

// Historial: quién cambió qué y cuándo (pestaña "Cambios", se crea sola). Nunca se borra desde el panel.
const TITULOS_CAMBIOS = ["fecha", "pedido_id", "quien", "cambio"];
function anotarCambio(pedidoId, cambio, rol) {
  if (!cambio) return;
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = libro.getSheetByName("Cambios");
  if (!hoja) {
    hoja = libro.insertSheet("Cambios");
    hoja.appendRow(TITULOS_CAMBIOS);
    hoja.setFrozenRows(1);
  }
  // La comilla evita que un texto que empieza con "=" se vuelva fórmula
  agregarFila(hoja, { fecha: new Date(), pedido_id: pedidoId, quien: rol === "admin" ? "Administradora" : "Vendedora", cambio: "'" + cambio.slice(0, 1000) });
}

// ===================== COBROS: una fila por cada vez que entra (o sale) plata =====================
// Manzanita: Pedidos es la boleta; Cobros es el cuaderno de la caja. Un separado
// tiene 2 cobros (adelanto y saldo), cada uno con su fecha, su forma de pago y su
// número de boleta. Si se devuelve plata, se anota otra fila en negativo: nunca se borra.
const TITULOS_COBROS = ["cobro_id", "fecha", "pedido_id", "tipo", "monto", "metodo_pago", "boleta", "registrado_por"];
const YA_COBRADO = ["Pagado", "Entregado"];

function hojaCobros() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = libro.getSheetByName("Cobros");
  if (!hoja) {
    hoja = libro.insertSheet("Cobros");
    hoja.appendRow(TITULOS_COBROS);
    hoja.setFrozenRows(1);
  }
  TITULOS_COBROS.forEach((t) => columna(hoja, t));
  return hoja;
}

const aCentavos = (n) => Math.round((Number(n) || 0) * 100);

function anotarCobro(pedidoId, tipo, centavos, metodo, rol, fecha) {
  agregarFila(hojaCobros(), {
    cobro_id: "C-" + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase(),
    fecha: fecha || new Date(), pedido_id: pedidoId, tipo: tipo, monto: centavos / 100,
    metodo_pago: metodo || "", boleta: "", registrado_por: rol === "admin" ? "Administradora" : rol ? "Vendedora" : "",
  });
}

// Pedidos cobrados ANTES de que existiera esta pestaña: qué cobros les faltan,
// con las fechas que ya tenían
function cobrosQueFaltan(pedidos, cobros) {
  const conCobro = {};
  cobros.forEach((c) => { conCobro[c.pedido_id] = true; });
  const grupos = {};
  pedidos.forEach((f) => {
    const g = grupos[f.pedido_id] = grupos[f.pedido_id] || { base: f, total: 0 };
    g.total += aCentavos(f.precio) * (Number(f.cantidad) || 1);
  });
  const faltan = [];
  Object.keys(grupos).forEach((id) => {
    const b = grupos[id].base, total = grupos[id].total;
    if (conCobro[id] || ESTADOS_SIN_STOCK.indexOf(b.estado) === -1) return;
    const adelanto = b.fecha_separado ? Math.min(aCentavos(b.adelanto), total) : 0;
    if (adelanto > 0) faltan.push([id, "Adelanto", adelanto, b.metodo_pago, "", b.fecha_separado]);
    if (YA_COBRADO.indexOf(b.estado) > -1 && total - adelanto > 0) {
      faltan.push([id, adelanto ? "Saldo" : "Venta", total - adelanto, b.metodo_pago, "", b.fecha_pago || b.fecha]);
    }
  });
  return faltan;
}

// Anota los que faltan. Si no falta ninguno, no escribe nada. Devuelve los cobros al día.
function completarCobros(pedidos) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const cobros = leerPestana(libro, "Cobros");
  const faltan = cobrosQueFaltan(pedidos || leerPestana(libro, "Pedidos"), cobros);
  if (!faltan.length) return cobros;
  faltan.forEach((c) => anotarCobro(...c));
  return leerPestana(libro, "Cobros");
}

// Lo que se ha cobrado de un pedido hasta ahora (cobros − devoluciones), en céntimos
function cobradoDe(pedidoId, cobros) {
  return cobros.filter((c) => String(c.pedido_id) === String(pedidoId))
    .reduce((s, c) => s + aCentavos(c.monto), 0);
}

// Todo lo que el panel necesita para dibujar Pedidos y Ventas. Va también en la
// respuesta de cada venta o cambio: así el panel no tiene que volver a preguntar.
function datosPedidos(rol) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const filas = leerPestana(libro, "Pedidos");
  // Al ayudante le llegan los pedidos SIN el costo (así no puede sacar la ganancia)
  if (rol !== "admin") filas.forEach((f) => { delete f.costo; });
  const datos = { pedidos: filas, cobros: leerPestana(libro, "Cobros"), visitas: leerVisitas(), cerrados: leerCerrados() };
  if (rol === "admin") datos.cambios = leerPestana(libro, "Cambios");      // el historial es solo para la dueña
  return datos;
}

// Solo la dueña: anota en el cobro el número de la boleta que hizo en KeyFacil
// (ej. B001-123). Vacío = quitarlo. Un mismo número no puede estar en 2 cobros.
function anotarBoleta(cobroId, numero) {
  const boleta = String(numero || "").trim().toUpperCase();
  if (boleta && !/^[A-Z][A-Z0-9]{3}-\d{1,8}$/.test(boleta)) throw new Error("Escribe la serie y el número, por ejemplo B001-123");
  const hoja = hojaCobros();
  const fila = filaDe(hoja, "cobro_id", cobroId);
  if (fila === -1) throw new Error("No existe ese cobro");
  if (boleta && filasDe(hoja, "boleta", boleta).some((f) => f !== fila)) {
    throw new Error("La boleta " + boleta + " ya está anotada en otro cobro");
  }
  hoja.getRange(fila, columna(hoja, "boleta")).setValue(boleta);
  return boleta;
}

// Manda a la clienta el resumen de su compra, con un PDF. Todo sale de la HOJA, no de lo
// que diga el panel: nadie puede mandar a nombre de la tienda un monto inventado.
// No es la boleta electrónica (esa la emite KeyFacil) y el correo lo dice.
function enviarComprobante(cobroId, correo, rol) {
  const para = String(correo || "").trim();
  if (para.length > 100 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(para)) throw new Error("Revisa el correo");
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const cobros = leerPestana(libro, "Cobros");
  const cobro = cobros.find((c) => String(c.cobro_id) === String(cobroId));
  if (!cobro || !(Number(cobro.monto) > 0)) throw new Error("No existe ese cobro");
  const lineas = leerPestana(libro, "Pedidos").filter((f) => String(f.pedido_id) === String(cobro.pedido_id));
  if (!lineas.length || lineas[0].estado === "Cancelado") throw new Error("Esa venta está anulada");
  if (MailApp.getRemainingDailyQuota() < 10) throw new Error("Por hoy ya no se pueden mandar más correos. Envíalo por WhatsApp");

  const t = (x) => String(x === undefined ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const plata = (cent) => "S/ " + (cent / 100).toFixed(2);
  const tienda = libro.getName().split(" - ").pop();
  const total = lineas.reduce((s, f) => s + aCentavos(f.precio) * (Number(f.cantidad) || 1), 0);
  const saldo = total - cobradoDe(cobro.pedido_id, cobros);
  const fila = (a, b, fuerte) => "<tr" + (fuerte ? ' style="font-weight:bold"' : "") + '><td style="padding:6px 0">' + a + '</td><td align="right">' + b + "</td></tr>";
  const titulo = lineas[0].comprobante === "Nota de venta" && !cobro.boleta ? "Nota de venta" : "Resumen de compra";
  const html = '<div style="font-family:Arial,sans-serif;max-width:480px;color:#3B3638"><h2>' + t(tienda) + "</h2><h3>" + titulo + " " + t(cobro.pedido_id) + "</h3><p>" +
    Utilities.formatDate(new Date(cobro.fecha), "America/Lima", "dd/MM/yyyy HH:mm") + (lineas[0].cliente ? "<br>Clienta: " + t(lineas[0].cliente) : "") +
    (lineas[0].entrega ? "<br>Entrega: " + t(lineas[0].entrega) : "") +
    (cobro.boleta ? "<br>Boleta electrónica: " + t(cobro.boleta) : "") + '</p><table width="100%" style="border-collapse:collapse">' +
    lineas.map((f) => {
      const nombre = String(f.nombre_venta || "").replace(/^'/, "") || f.producto;
      const cantidad = Number(f.cantidad) || 1;
      return fila(t([cantidad + " x " + nombre, f.talla, f.color].filter((x) => x !== "").join(" · ")), plata(aCentavos(f.precio) * cantidad));
    }).join("") + fila("Total", plata(total), true) +
    (aCentavos(cobro.monto) !== total ? fila(t(cobro.tipo), plata(aCentavos(cobro.monto))) : "") +
    (saldo > 0 ? fila("Saldo por pagar", plata(saldo), true) : "") + fila("Pagó con", t(cobro.metodo_pago)) +
    "</table><p>¡Gracias por tu compra!</p><p><small>Este documento no es una boleta electrónica.</small></p></div>";
  MailApp.sendEmail({ to: para, name: tienda, subject: tienda + ": " + titulo.toLowerCase() + " " + cobro.pedido_id, htmlBody: html,
    body: titulo + " " + cobro.pedido_id + ". Total: " + plata(total) + ". Este documento no es una boleta electrónica.",
    attachments: [Utilities.newBlob(html, "text/html", "resumen.html").getAs("application/pdf").setName(tienda + "-" + cobro.pedido_id + ".pdf")] });
  anotarCambio(cobro.pedido_id, "resumen enviado a " + para, rol);
}

// ===================== VENTA EN TIENDA y CAMBIAR PRENDAS =====================
// Precio que paga la clienta según la hoja (el de oferta si hay)
function precioDe(producto) {
  return producto.precio_oferta !== "" && producto.precio_oferta < producto.precio
    ? producto.precio_oferta : producto.precio;
}

// Una prenda del pedido, como la pide la calculadora de promos
// (si está en una promo, su oferta no cuenta: va a precio normal)
function lineaDePromo(i, promos) {
  return { producto_id: i.producto.id, cantidad: i.cantidad, normal: i.producto.precio,
    precio: promoDePrenda(i.producto.id, promos) ? i.producto.precio : precioDe(i.producto) };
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
    return { producto: producto, talla: String(item.talla || ""), color: String(item.color || ""), cantidad: cantidad,
      nombre: nombreEnVenta(item.nombre, producto), descuento: item.descuento, descuento_soles: item.descuento_soles };
  });
}

// El nombre que se escribió para ESA venta ("" = el de siempre). La prenda de verdad
// (producto_id y producto) se guarda igual: cambiar el nombre no esconde qué se vendió
function nombreEnVenta(nombre, producto) {
  const limpio = String(nombre || "").replace(/\s+/g, " ").trim().slice(0, 80);
  return limpio === String(producto.nombre).trim() ? "" : limpio;
}

// Descuento de UNA prenda, en % o en soles por unidad. Revisa el tope y devuelve
// { precio, texto }, o null si no tiene
function rebajaDePrenda(item, precio, tope) {
  const porcentaje = Number(item.descuento) || 0;
  const soles = Number(item.descuento_soles) || 0;
  if (!porcentaje && !soles) return null;
  if (porcentaje && soles) throw new Error("Usa descuento en % o en soles, no los dos");
  if (porcentaje) {
    if (porcentaje < 0 || porcentaje > tope) throw new Error("El descuento máximo por prenda es " + tope + "%");
    return { precio: conDescuento(precio, porcentaje), texto: porcentaje + "% c/u" };
  }
  const cent = Math.round(precio * 100), rebaja = Math.round(soles * 100), maximo = Math.floor(cent * tope / 100);
  if (rebaja < 0 || rebaja > maximo) {
    throw new Error(item.producto.nombre + ": el descuento máximo es S/ " + (maximo / 100).toFixed(2) + " (" + tope + "%)");
  }
  return rebaja ? { precio: (cent - rebaja) / 100, texto: "S/ " + (rebaja / 100).toFixed(2) + " c/u" } : null;
}

// ¿Alcanza el stock? "extra" = lo que se va a devolver antes (al cambiar prendas)
// Manzanita: antes de vender, miras el colgador; si falta, no se vende.
function revisarStock(items, extra) {
  const filasV = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Variantes").getDataRange().getValues();
  const t = filasV[0];
  const llave = (id, talla, color) => [id, talla, color].map(String).join("|");
  const stock = {};
  filasV.slice(1).forEach((f) => {
    const k = llave(f[t.indexOf("producto_id")], f[t.indexOf("talla")], f[t.indexOf("color")]);
    if (!(k in stock)) stock[k] = Number(f[t.indexOf("stock")]) || 0;      // la primera, igual que moverStock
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

// Si se cortó el internet después de anotar la venta y la mandan otra vez, no se
// vende dos veces: devolvemos el código de la que ya está
function ventaRepetida(intento) {
  if (!intento) return "";
  const ya = leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Pedidos").find((f) => String(f.intento) === String(intento));
  return ya ? ya.pedido_id : "";
}

function crearVenta(sobre, rol) {
  const productos = leerProductos();
  const items = limpiarItems(sobre.items, productos);
  // Descuento en %: lo revisa el SERVIDOR (aunque alguien cambie el panel, no pasa del tope)
  const descuento = Number(sobre.descuento) || 0;
  const tope = DESCUENTO_MAX[rol] || 0;
  if (descuento < 0 || descuento > tope) throw new Error("El descuento máximo es " + tope + "%");
  // ...o en SOLES (ej. prenda de S/ 59 a S/ 50 = S/ 9). El tope es el mismo % pero en plata.
  const soles = Number(sobre.descuento_soles) || 0;
  const hoy = diaDe(new Date());
  const promos = leerPromos().filter((p) => promoVigente(p, hoy));
  const lista = items.map((i) => lineaDePromo(i, promos));
  // Cada prenda lleva UN solo descuento: el suyo, o el general de la venta. Así nunca
  // se suman y el tope no se puede pasar juntando los dos
  const propias = items.map((i, n) => rebajaDePrenda(i, lista[n].precio, tope));
  const libres = lista.map((l, n) => n).filter((n) => !propias[n]);
  if ((descuento || soles) && !libres.length) throw new Error("Cada prenda ya tiene su descuento. Deja el descuento general en 0");
  const precios = lista.map((l, n) => (propias[n] ? propias[n].precio : conDescuento(l.precio, descuento)));
  if (soles) {
    if (descuento) throw new Error("Usa descuento en % o en soles, no los dos");
    const subCent = libres.map((n) => lista[n]).reduce((s, l) => s + Math.round(l.precio * 100) * l.cantidad, 0);
    const topeSoles = Math.floor(subCent * tope / 100) / 100;
    if (soles < 0 || soles > topeSoles + 0.001) throw new Error("El descuento máximo es S/ " + topeSoles.toFixed(2) + " (" + tope + "%)");
    repartirDescuento(libres.map((n) => lista[n]), soles * 100).forEach((precio, k) => { precios[libres[k]] = precio; });
  }
  // Si hay alguna prenda en promo, la venta no lleva descuento (aunque no complete las 3)
  const hayPromo = lista.some((l) => promoDePrenda(l.producto_id, promos));
  if (hayPromo && (descuento || soles || propias.some((x) => x))) throw new Error("Hay una prenda en promo: no se junta con el descuento. Deja el descuento en 0");
  const partes = hayPromo ? aplicarPromos(lista, promos).partes
    : lista.map((l, n) => ({ i: n, cantidad: l.cantidad, precio: precios[n], promo_id: "", promo: "" }));
  // El panel manda el total que vio la vendedora. Si ya no coincide (cambió un precio
  // o terminó la promo), avisamos ANTES de anotar: no se cobra una cosa y se guarda otra
  if (sobre.total_esperado !== undefined) {
    const total = partes.reduce((s, x) => s + Math.round(x.precio * 100) * x.cantidad, 0) / 100;
    if (Math.abs(total - Number(sobre.total_esperado)) > 0.009) {
      throw new Error("El total cambió: ahora es S/ " + total.toFixed(2) + ". Revísalo y vuelve a registrar");
    }
  }
  const comprobante = String(sobre.comprobante || "");
  if (comprobante && COMPROBANTES.indexOf(comprobante) === -1) throw new Error("Elige boleta o nota de venta");
  const entrega = String(sobre.entrega || "");
  if (entrega && ENTREGAS.indexOf(entrega) === -1) throw new Error("Elige cómo se entrega");
  const estado = sobre.estado === "Separado" ? "Separado" : "Pagado";
  if (METODOS_PAGO.indexOf(sobre.metodo_pago) === -1) throw new Error("Elige cómo pagó");
  if (estado === "Separado") {
    const totalCent = partes.reduce((s, x) => s + Math.round(x.precio * 100) * x.cantidad, 0);
    const adelantoCent = aCentavos(sobre.adelanto);
    if (adelantoCent < 0 || adelantoCent > totalCent) throw new Error("El adelanto no puede ser mayor que el total");
    if (rol !== "admin") {
      adelantoMinimo(adelantoCent, totalCent);
      plazoSeparado(sobre.fecha_limite);
    }
  }
  revisarStock(items);

  const hoja = hojaPedidos();
  const id = codigoNuevo(hoja, "T");
  const fecha = new Date();
  const texto = (t) => String(t || "").slice(0, 300);
  const separado = estado === "Separado";
  const filas = partes.map((parte) => {
    const i = items[parte.i];
    return {
      pedido_id: id, fecha: fecha, producto_id: i.producto.id, producto: i.producto.nombre,
      talla: i.talla.slice(0, LARGO_TEXTO), color: i.color.slice(0, LARGO_TEXTO), cantidad: parte.cantidad,
      precio: parte.precio, promo_id: parte.promo_id, promo: parte.promo,
      precio_antes: parte.promo_id ? lista[parte.i].precio : "", descuento: soles ? "S/ " + soles.toFixed(2) : (descuento || ""),
      costo: i.producto.costo === undefined ? "" : i.producto.costo,
      estado: estado, metodo_pago: sobre.metodo_pago, origen: "Tienda", intento: String(sobre.intento || "").slice(0, 40),
      cliente: texto(sobre.cliente), celular: texto(sobre.celular), notas: texto(sobre.notas),
      fecha_pago: separado ? "" : fecha, fecha_separado: separado ? fecha : "",
      adelanto: separado ? Number(sobre.adelanto) || 0 : "", fecha_limite: separado ? texto(sobre.fecha_limite) : "",
      comprobante: comprobante, entrega: entrega, descuento_prenda: propias[parte.i] ? propias[parte.i].texto : "",
      nombre_venta: i.nombre ? "'" + i.nombre : "",      // la comilla: que "1/2" no se vuelva fecha
    };
  });
  // La venta nace ya Pagada o Separada: baja el stock, se anota la boleta y el cobro
  const salieron = moverStocks(filas, -1);
  filas.forEach((f, n) => { f.stock_descontado = salieron[n]; });
  agregarFilas(hoja, filas);
  const cobro = separado ? aCentavos(sobre.adelanto)
    : partes.reduce((s, x) => s + Math.round(x.precio * 100) * x.cantidad, 0);
  if (cobro > 0) anotarCobro(id, separado ? "Adelanto" : "Venta", cobro, sobre.metodo_pago, rol, fecha);
  // Si le cambiaron el nombre a una prenda, queda en el historial que ve la administradora
  anotarCambio(id, items.filter((i) => i.nombre).map((i) => "nombre en la venta: " + i.producto.nombre + " → " + i.nombre).join(" · "), rol);
  return id;
}

// Con clave: la clienta cambió de idea. Se reemplazan las prendas del pedido.
// Si el pedido ya había sacado stock (Separado/Pagado), primero se devuelven
// las prendas viejas y luego se sacan las nuevas. Entregado/Cancelado no se tocan.
function editarLineas(sobre, rol) {
  const hoja = hojaPedidos();
  const todas = leerFilas(hoja);
  const viejas = todas.filter((f) => String(f.datos.pedido_id) === String(sobre.pedido_id));
  if (viejas.length === 0) throw new Error("No existe el pedido " + sobre.pedido_id);
  const base = viejas[0].datos;
  if (base.estado === "Entregado" || base.estado === "Cancelado") {
    throw new Error("Un pedido " + base.estado + " ya no se puede cambiar");
  }
  if (rol !== "admin" && base.estado !== "Nuevo") {
    throw new Error("Solo la administradora puede cambiar las prendas de una venta ya registrada");
  }
  const productos = leerProductos();
  const items = limpiarItems(sobre.items, productos);
  const descuenta = ESTADOS_SIN_STOCK.indexOf(base.estado) > -1;
  const promosGuardadas = leerPromos();        // antes de borrar filas: si falla, no se pierde nada
  const cobrado = cobradoDe(sobre.pedido_id, completarCobros(todas.map((f) => f.datos)));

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
  // 2. Armamos las filas nuevas con los mismos datos del pedido (clienta, estado, fechas...)
  const COMPARTIDOS = ["pedido_id", "fecha", "estado", "fecha_pago", "cliente", "celular", "notas",
    "adelanto", "fecha_limite", "fecha_cancelado", "fecha_separado", "metodo_pago", "origen", "descuento", "intento", "comprobante", "entrega"];
  const iguales = items.map((i) => viejas.find((v) => String(v.datos.producto_id) === String(i.producto.id) &&
      String(v.datos.talla) === i.talla && String(v.datos.color) === i.color));
  // Si la prenda ya estaba en el pedido, conserva su precio y costo de ese momento
  // (si estaba en una promo, partimos de lo que costaba suelta y la promo se vuelve a calcular)
  // Valen las promos del DÍA DEL PEDIDO y las que ya tenía (aunque hoy hayan
  // terminado), menos las que esperan aprobación
  const diaPedido = diaDe(base.fecha);
  const yaTenia = viejas.map((v) => String(v.datos.promo_id || ""));
  const promos = promosGuardadas.filter((p) =>
    promoVigente(p, diaPedido) || (!p.pendiente && yaTenia.indexOf(p.promo_id) > -1));
  const lista = items.map((i, n) => {
    const antes = iguales[n] && iguales[n].datos;
    const suelta = antes && antes.promo_id ? antes.precio_antes : antes && antes.precio;
    const nueva = lineaDePromo(i, promos);
    if (antes) nueva.precio = suelta;
    // Una prenda nueva lleva el mismo descuento en % que tenía el pedido, salvo que esté en promo
    // (si fue en soles, "S/ 9.00" no es número: la nueva va a precio normal)
    else if (!promoDePrenda(i.producto.id, promos)) nueva.precio = conDescuento(nueva.precio, base.descuento);
    return nueva;
  });
  // Un pedido que ya se cobró con descuento no arma tríos: no se juntan
  const nuevas = aplicarPromos(lista, base.descuento || viejas.some((v) => v.datos.descuento_prenda) ? [] : promos).partes.map((parte) => {
    const i = items[parte.i], igual = iguales[parte.i];
    const fila = {};
    COMPARTIDOS.forEach((t) => { fila[t] = base[t] === undefined ? "" : base[t]; });
    Object.assign(fila, {
      producto_id: i.producto.id, producto: i.producto.nombre,
      talla: i.talla.slice(0, LARGO_TEXTO), color: i.color.slice(0, LARGO_TEXTO), cantidad: parte.cantidad,
      precio: parte.precio, promo_id: parte.promo_id, promo: parte.promo,
      precio_antes: parte.promo_id ? lista[parte.i].precio : "",
      costo: igual ? igual.datos.costo : (i.producto.costo === undefined ? "" : i.producto.costo),
      nombre_venta: igual && igual.datos.nombre_venta ? "'" + String(igual.datos.nombre_venta).replace(/^'/, "") : "",
      descuento_prenda: igual && igual.datos.descuento_prenda || "",
      stock_descontado: false,
    });
    return fila;
  });
  // 3. Si ya estaba pagado y el total cambia, la diferencia entra (o sale) de la caja hoy
  const total = nuevas.reduce((s, f) => s + aCentavos(f.precio) * f.cantidad, 0);
  const diferencia = base.estado === "Pagado" ? total - cobrado : 0;
  // 4. Las prendas viejas vuelven al colgador y salen las nuevas
  moverStocks(viejas.filter((v) => v.datos.stock_descontado === true).map((v) => v.datos), +1);
  if (descuenta) moverStocks(nuevas, -1).forEach((salio, n) => { nuevas[n].stock_descontado = salio; });
  // 5. Cambiamos las filas (se borran de abajo hacia arriba, para no saltar filas)
  viejas.map((v) => v.fila).sort((x, y) => y - x).forEach((f) => hoja.deleteRow(f));
  agregarFilas(hoja, nuevas);
  if (diferencia) anotarCobro(sobre.pedido_id, "Cambio de prendas", diferencia, base.metodo_pago, rol);
  const enTexto = (fs) => fs.map((f) => f.cantidad + " × " + [f.producto, f.talla, f.color].filter((x) => x !== "").join(" ")).join(", ");
  anotarCambio(sobre.pedido_id, "prendas: " + enTexto(viejas.map((v) => v.datos)) + " → " + enTexto(nuevas), rol);
}

// Suma (+1) o resta (-1) al stock las prendas de la lista, leyendo Variantes una sola vez.
// lista: [{ producto_id, talla, color, cantidad }]. Devuelve, por prenda, true si se movió.
function moverStocks(lista, signo) {
  if (!lista.length) return [];
  const hojaV = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Variantes");
  const datos = hojaV.getDataRange().getValues();
  const [cId, cTalla, cColor, cStock] = ["producto_id", "talla", "color", "stock"].map((t) => datos[0].indexOf(t));
  const tocadas = {}, nuevas = [];
  const seMovio = lista.map((p) => {
    const cantidad = Number(p.cantidad) || 1;
    const igual = (id, talla, color) => String(id) === String(p.producto_id) &&
      String(talla) === String(p.talla) && String(color) === String(p.color);
    const i = datos.findIndex((f, k) => k > 0 && igual(f[cId], f[cTalla], f[cColor]));
    if (i > -1) {
      datos[i][cStock] = Math.max(0, (Number(datos[i][cStock]) || 0) + signo * cantidad);
      tocadas[i] = true;
      return true;
    }
    if (signo < 0) return false;
    // La talla se borró de la tienda mientras estaba vendida o separada: si vuelve, se la crea de nuevo
    const ya = nuevas.find((n) => igual(n.producto_id, n.talla, n.color));
    if (ya) ya.stock += cantidad;
    else nuevas.push({ producto_id: p.producto_id, talla: p.talla, color: p.color, stock: cantidad, precio: "" });
    return true;
  });
  Object.keys(tocadas).forEach((i) => hojaV.getRange(Number(i) + 1, cStock + 1).setValue(datos[i][cStock]));
  agregarFilas(hojaV, nuevas);
  return seMovio;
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
  // La misma baja mandada dos veces (se cortó el internet) se descuenta una sola vez
  if (b.intento && leerPestana(libro, "Bajas").some((x) => String(x.intento) === String(b.intento))) return stock;
  if (cantidad > stock) throw new Error("Solo hay " + stock + " en stock");
  celda.setValue(stock - cantidad);

  // Anotamos la baja con el costo de HOY (queda congelado, como en las ventas)
  const hojaB = libro.getSheetByName("Bajas") || libro.insertSheet("Bajas");
  if (hojaB.getLastRow() === 0) {
    hojaB.appendRow(["fecha", "producto_id", "producto", "talla", "color", "cantidad", "costo", "motivo", "intento"]);
  }
  columna(hojaB, "intento");                   // la crea si la pestaña es de antes
  agregarFila(hojaB, { fecha: new Date(), producto_id: producto.id, producto: producto.nombre,
    talla: String(b.talla), color: String(b.color), cantidad: cantidad,
    costo: producto.costo === "" || producto.costo === undefined ? "" : Number(producto.costo), motivo: b.motivo, intento: b.intento || "" });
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

// ===================== VISITAS A LA TIENDA =====================
// Cada visita agendada es una fila en la pestaña "Visitas" (se crea sola con la primera).
// Es PRIVADA: doGet nunca la entrega. Llega al panel junto con los pedidos.
const TITULOS_VISITAS = ["visita_id", "fecha", "dia", "hora", "nombre", "apellido", "estado"];
const ESTADOS_VISITA = ["Pendiente", "Llegó", "No llegó", "Canceló"];   // Canceló = avisó que ya no viene

// PÚBLICO (sin clave): revisamos todo y cortamos los textos largos
function registrarVisita(v) {
  v = v || {};
  if (v.web || !/^V-[A-Z0-9]{6,20}$/.test(String(v.visita_id))) throw new Error("Visita inválida");   // web = casilla trampa
  const nombre = String(v.nombre || "").trim().slice(0, 40);
  const apellido = String(v.apellido || "").trim().slice(0, 40);
  if (!nombre) throw new Error("Falta tu nombre");
  if (!apellido) throw new Error("Falta tu apellido");
  const dia = String(v.dia), hora = String(v.hora);
  const tope = new Date();
  tope.setDate(tope.getDate() + 60);
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dia) || dia < diaDe(new Date()) || dia > diaDe(tope)) throw new Error("Elige otro día");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new Error("Elige la hora");
  if (leerCerrados().indexOf(dia) > -1) throw new Error("Elige otro día: ese día no abrimos");

  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = libro.getSheetByName("Visitas");
  if (!hoja) {
    hoja = libro.insertSheet("Visitas");
    hoja.appendRow(TITULOS_VISITAS);
    hoja.setFrozenRows(1);
  }
  // El ' de adelante = "esto es texto": la hoja no cambia el día ni la hora, y un "=..." no se vuelve fórmula
  const datos = { dia: "'" + dia, hora: "'" + hora, nombre: "'" + nombre, apellido: "'" + apellido };
  const fila = filaDe(hoja, "visita_id", v.visita_id);
  if (fila !== -1) {                           // reintento: la misma visita, quizá con otra hora
    Object.keys(datos).forEach((t) => hoja.getRange(fila, columna(hoja, t)).setValue(datos[t]));
    return;
  }
  agregarFila(hoja, Object.assign({ visita_id: v.visita_id, fecha: new Date(), estado: "Pendiente" }, datos));
}

// ----- Días que la tienda no abre: pestaña "Cerrados" (se crea sola), una fila por día -----
function leerCerrados() {
  return leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Cerrados")
    .map((f) => (f.dia instanceof Date ? diaDe(f.dia) : String(f.dia).replace(/^'/, "")));
}

// Solo administradora. cerrado = true lo anota, false lo quita
function guardarCerrado(dia, cerrado) {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(dia))) throw new Error("Elige el día");
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = libro.getSheetByName("Cerrados");
  if (!hoja) {
    hoja = libro.insertSheet("Cerrados");
    hoja.appendRow(["dia"]);
    hoja.setFrozenRows(1);
  }
  const i = leerCerrados().indexOf(dia);
  if (cerrado && i === -1) hoja.appendRow(["'" + dia]);
  if (!cerrado && i > -1) {
    // Buscamos la fila mirando la hoja entera (por si quedó una fila vacía en medio)
    const filas = hoja.getRange(1, 1, hoja.getLastRow(), 1).getValues();
    for (let f = filas.length; f > 1; f--) {
      const v = filas[f - 1][0];
      if ((v instanceof Date ? diaDe(v) : String(v).replace(/^'/, "")) === dia) hoja.deleteRow(f);
    }
  }
}

function leerVisitas() {
  const texto = (x) => String(x).replace(/^'/, "");
  return leerPestana(SpreadsheetApp.getActiveSpreadsheet(), "Visitas").map((v) => ({
    visita_id: v.visita_id, dia: v.dia instanceof Date ? diaDe(v.dia) : texto(v.dia), hora: texto(v.hora),
    nombre: texto(v.nombre), apellido: texto(v.apellido), estado: v.estado }));
}

// Con clave (dueña o vendedora): ¿llegó, no llegó o canceló?
function marcarVisita(id, estado) {
  if (ESTADOS_VISITA.indexOf(estado) === -1) throw new Error("Estado inválido");
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Visitas");
  const fila = hoja ? filaDe(hoja, "visita_id", id) : -1;
  if (fila === -1) throw new Error("No encontré esa visita");
  hoja.getRange(fila, columna(hoja, "estado")).setValue(estado);
}

// ===================== LIBRO DE RECLAMACIONES =====================
// Cada reclamo es una fila en la pestaña "Reclamos" (se crea sola con el primero).
// Es PRIVADA: tiene DNI y teléfono de clientas, y doGet nunca la entrega.
// La tienda responde al correo de la clienta en máximo 15 días hábiles y anota
// en la hoja las columnas "respuesta" y "fecha_respuesta". No borrar filas: la numeración es correlativa.
//
// Propiedades del script que usa:
//   CORREO_RECLAMOS = a qué correo avisar cuando entra uno
//   PROVEEDOR       = nombre legal, RUC y dirección (sale en la copia por correo)
const TITULOS_RECLAMOS = ["numero", "fecha", "responder_hasta", "estado", "tipo", "nombre", "documento", "domicilio",
  "telefono", "correo", "apoderado", "bien", "descripcion", "monto", "pedido_codigo", "detalle", "pedido_cliente",
  "respuesta", "fecha_respuesta", "intento"];

// Suma días de lunes a viernes. No conoce los feriados: como esos días no cuentan,
// la fecha que sale es igual o ANTES del límite legal (nunca después).
function sumarHabiles(fecha, dias) {
  const f = new Date(fecha.getTime());
  while (dias > 0) {
    f.setDate(f.getDate() + 1);
    if (f.getDay() !== 0 && f.getDay() !== 6) dias--;
  }
  return f;
}

// PÚBLICO (sin clave): revisamos todo y cortamos los textos largos
function registrarReclamo(r) {
  r = r || {};
  if (r.web) throw new Error("Reclamo inválido");     // casilla trampa: solo la llenan los robots
  const limpio = (campo, largo) => String(r[campo] === undefined || r[campo] === null ? "" : r[campo]).trim().slice(0, largo);
  const d = {
    tipo: limpio("tipo", 10), nombre: limpio("nombre", 120), documento: limpio("documento", 30),
    domicilio: limpio("domicilio", 200), telefono: limpio("telefono", 20), correo: limpio("correo", 120),
    apoderado: limpio("apoderado", 160), bien: limpio("bien", 10), descripcion: limpio("descripcion", 300),
    monto: limpio("monto", 12), pedido_codigo: limpio("pedido_codigo", 20), detalle: limpio("detalle", 3000),
    pedido_cliente: limpio("pedido_cliente", 1500), intento: limpio("intento", 40),
  };
  if (["Reclamo", "Queja"].indexOf(d.tipo) === -1) throw new Error("Elige si es reclamo o queja");
  if (["Producto", "Servicio"].indexOf(d.bien) === -1) throw new Error("Elige producto o servicio");
  ["nombre", "documento", "domicilio", "telefono", "descripcion", "detalle", "pedido_cliente", "intento"].forEach((c) => {
    if (!d[c]) throw new Error("Falta llenar: " + c.replace("_", " "));
  });
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(d.correo)) throw new Error("Revisa el correo");
  if (d.monto && !/^\d+([.,]\d{1,2})?$/.test(d.monto)) throw new Error("Revisa el monto");

  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = libro.getSheetByName("Reclamos");
  if (!hoja) {
    hoja = libro.insertSheet("Reclamos");
    hoja.appendRow(TITULOS_RECLAMOS);
    hoja.setFrozenRows(1);
  }
  TITULOS_RECLAMOS.forEach((t) => columna(hoja, t));
  const anotados = leerPestana(libro, "Reclamos");

  // Si se cortó el internet y mandó dos veces el MISMO, le devolvemos el número que ya tiene
  const igual = anotados.find((x) => String(x.intento).replace(/^'/, "") === d.intento);
  if (igual) return { ok: true, numero: numeroReclamo(igual.numero), fecha: textoFecha(igual.fecha), responder_hasta: textoFecha(igual.responder_hasta), correo_enviado: false };

  const numero = anotados.reduce((mayor, x) => Math.max(mayor, Number(x.numero) || 0), 0) + 1;
  const fecha = new Date();
  const limite = sumarHabiles(fecha, 15);
  // El ' de adelante le dice a la hoja "esto es texto": así un "=..." no se vuelve
  // fórmula y un DNI que empieza con 0 no pierde el cero
  const fila = { numero: numero, fecha: fecha, responder_hasta: limite, estado: "Pendiente" };
  Object.keys(d).forEach((c) => { fila[c] = d[c] ? "'" + d[c] : ""; });
  agregarFila(hoja, fila);

  // El reclamo YA quedó anotado. Si el correo falla, no se pierde nada.
  let enviado = false;
  try { enviado = enviarReclamo(numero, fecha, limite, d); } catch (error) { console.error(error); }
  return { ok: true, numero: numeroReclamo(numero), fecha: textoFecha(fecha), responder_hasta: textoFecha(limite), correo_enviado: enviado };
}

function numeroReclamo(n) { return ("000000" + n).slice(-6); }
function textoFecha(f) { return Utilities.formatDate(new Date(f), "America/Lima", "dd/MM/yyyy"); }

// La copia para la clienta y el aviso para la tienda. Devuelve true si salió la de la clienta.
function enviarReclamo(numero, fecha, limite, d) {
  const propiedades = PropertiesService.getScriptProperties();
  const tienda = propiedades.getProperty("CORREO_RECLAMOS");
  const nombre = SpreadsheetApp.getActiveSpreadsheet().getName().split(" - ").pop();   // "SapeaAltoque - Sileliz" → "Sileliz"
  const hoja = [
    "HOJA DE RECLAMACIÓN N.º " + numeroReclamo(numero),
    "Fecha: " + textoFecha(fecha),
    "Proveedor: " + (propiedades.getProperty("PROVEEDOR") || nombre), "",
    "Tipo: " + d.tipo,
    "Nombre: " + d.nombre,
    "Documento: " + d.documento,
    "Domicilio: " + d.domicilio,
    "Teléfono: " + d.telefono,
    "Correo: " + d.correo,
    d.apoderado ? "Padre, madre o apoderado: " + d.apoderado : null, "",
    d.bien + ": " + d.descripcion,
    d.monto ? "Monto: S/ " + d.monto : null,
    d.pedido_codigo ? "Código de pedido: " + d.pedido_codigo : null, "",
    "Detalle:", d.detalle, "",
    "Pedido del consumidor:", d.pedido_cliente, "",
    "La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI.",
    "El proveedor debe dar respuesta en un plazo no mayor a quince (15) días hábiles, improrrogable.",
  ].filter((x) => x !== null).join("\n");

  // Gmail deja mandar unos 100 correos al día: el aviso a la tienda va primero
  if (tienda && MailApp.getRemainingDailyQuota() > 0) {
    MailApp.sendEmail({ to: tienda, replyTo: d.correo, name: "Libro de Reclamaciones",
      subject: d.tipo + " N.º " + numeroReclamo(numero) + ": responder hasta el " + textoFecha(limite), body: hoja });
  }
  if (MailApp.getRemainingDailyQuota() < 10) return false;
  const copia = { to: d.correo, name: nombre, subject: nombre + ": copia de tu " + d.tipo.toLowerCase() + " N.º " + numeroReclamo(numero), body: hoja };
  if (tienda) copia.replyTo = tienda;
  MailApp.sendEmail(copia);
  return true;
}

// Ejecútala UNA vez desde el editor (botón ▶ Ejecutar): Google pide el permiso para
// mandar correos y te llega uno de prueba.
function probarCorreo() {
  const correo = PropertiesService.getScriptProperties().getProperty("CORREO_RECLAMOS");
  if (!correo) throw new Error("Falta la propiedad CORREO_RECLAMOS");
  MailApp.sendEmail(correo, "Libro de Reclamaciones: prueba", "Si lees esto, los avisos de reclamos ya funcionan.");
}

// Empaqueta cualquier dato como JSON para mandarlo de vuelta
function responder(dato) {
  return ContentService
    .createTextOutput(JSON.stringify(dato))
    .setMimeType(ContentService.MimeType.JSON);
}
