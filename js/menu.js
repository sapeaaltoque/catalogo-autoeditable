// =====================================================================
// ===== MENÚ POR SECCIONES + INICIO =====
// Manzanita: antes el panel era un cuaderno con 3 pestañas; ahora es una tienda
// con pasillos. SECCIONES es el cartel de la entrada: dice qué pasillos hay,
// con qué dibujo, quién puede entrar y qué pasa al tocarlos.
// Las pantallas son las mismas de siempre (viven en panel.html, cada una con
// data-seccion="..."): el menú solo enseña una y esconde las demás.
// Este archivo se carga ANTES que panel.js: aquí arriba no se usa nada de él.
// =====================================================================
const SECCIONES = {
  inicio:       { texto: "Inicio", icono: "inicio", grupo: "Vender", ayudante: true },
  vender:       { texto: "Realizar venta", corto: "Vender", icono: "carrito", ayudante: true, boton: "abrir-venta" },
  pedidos:      { texto: "Pedidos", icono: "chat", grupo: "Vender", ayudante: true },
  ventas:       { texto: "Ventas realizadas", textoAyudante: "Caja de hoy", icono: "boleta", grupo: "Vender", ayudante: true },
  visitas:      { texto: "Visitas", icono: "calendario", grupo: "Vender", ayudante: true },
  productos:    { texto: "Productos", icono: "vestido", grupo: "Mercadería", ayudante: true },
  ingreso:      { texto: "Ingreso de mercadería", icono: "caja", grupo: "Mercadería", boton: "abrir-ingreso" },
  promos:       { texto: "Promociones", icono: "etiqueta", grupo: "Mercadería" },
  categorias:   { texto: "Categorías", icono: "categorias", grupo: "Mercadería" },
  estadisticas: { texto: "Estadísticas", icono: "grafico", grupo: "Números" },
};
// La barra de abajo del celular. Lo demás está en los cuadros de Inicio
const BARRA_ABAJO = ["inicio", "vender", "pedidos", "productos"];

let vistaActual = "inicio";
const puedeEntrar = (clave) => Boolean(SECCIONES[clave]) && (esAdmin() || SECCIONES[clave].ayudante === true);
const textoSeccion = (clave) => (!esAdmin() && SECCIONES[clave].textoAyudante) || SECCIONES[clave].texto;

// "boton": esa sección abre una ventana encima, no cambia de pantalla
function botonMenu(clave, clase, texto = textoSeccion(clave)) {
  return `<button class="${clase}" type="button" data-vista="${clave}">${ico(SECCIONES[clave].icono)}<span>${texto}</span>${
    clave === "pedidos" ? `<b class="pestana__globo" data-globo-pedidos hidden></b>` : ""}</button>`;
}

// Se dibuja al entrar y si cambia el rol
function dibujarMenu() {
  const claves = Object.keys(SECCIONES).filter(puedeEntrar);
  const grupos = [...new Set(claves.map((c) => SECCIONES[c].grupo).filter(Boolean))];
  document.getElementById("menu-lado").innerHTML = botonMenu("vender", "menu-vender") + grupos.map((g) => `
    <div class="menu-grupo"><p>${g}</p>${claves.filter((c) => SECCIONES[c].grupo === g).map((c) => botonMenu(c, "menu-item")).join("")}</div>`).join("");
  document.getElementById("menu-abajo").innerHTML = BARRA_ABAJO.map((c) => botonMenu(c, "menu-abajo__item", SECCIONES[c].corto || textoSeccion(c))).join("");
  document.getElementById("inicio-cuadros").innerHTML = claves.filter((c) => c !== "inicio").map((c) => botonMenu(c, "cuadro")).join("");
  if (!puedeEntrar(vistaActual)) vistaActual = "inicio";       // la vendedora no se queda en una pantalla de la dueña
  mostrarVista(vistaActual);
}

// Enseña una sección y esconde las demás (hidden = true / false)
function mostrarVista(vista) {
  const cambia = vista !== vistaActual;
  vistaActual = vista;
  document.querySelectorAll("[data-seccion]").forEach((caja) => { caja.hidden = !caja.dataset.seccion.split(" ").includes(vista); });
  document.querySelectorAll("[data-vista]").forEach((b) => {
    if (b.dataset.vista === vista) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  document.getElementById("titulo-seccion").textContent = textoSeccion(vista);
  if (!cambia) return;
  // Promociones, Categorías y Visitas son cajas que se abren: al entrar ya salen abiertas
  document.querySelectorAll("details[data-seccion]:not([hidden])").forEach((caja) => { caja.open = true; });
  window.scrollTo(0, 0);
}

// Trae los pedidos al día, salvo que haya uno a medio editar (se perdería lo escrito)
function traerPedidos() {
  return document.querySelector("#lista-pedidos form[data-sucio]") ? Promise.resolve() : cargarPedidos();
}

function irASeccion(clave) {
  if (!puedeEntrar(clave)) return;
  if (SECCIONES[clave].boton) return document.getElementById(SECCIONES[clave].boton).click();
  mostrarVista(clave);
  if (clave === "ventas" || clave === "estadisticas") {
    dibujarVentas();                       // lo que ya tenemos, al toque; lo nuevo llega por detrás
    // La vendedora no necesita (ni puede pedir) las bajas
    (esAdmin() ? Promise.all([traerPedidos(), cargarBajas()]) : traerPedidos()).then(dibujarVentas);
  } else if (["inicio", "pedidos", "visitas"].includes(clave)) traerPedidos();
}
document.addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-vista]");
  if (boton) irASeccion(boton.dataset.vista);
});

// =====================================================================
// ===== INICIO: cuánto entró hoy y qué hay que atender =====
// Receta: 1) cada pendiente es una pregunta con su número (¿cuántos pedidos
// nuevos hay?); 2) un colador quita los que están en 0; 3) al tocar uno, te
// lleva a su pantalla ya filtrada.
// =====================================================================
let pedidosListos = false;       // false = todavía no llegan de la hoja
let errorPedidos = "";
let pendientes = [];

function buscarPendientes() {
  const separados = pedidos.filter((p) => p.estado === "Separado").map(infoSeparado).filter((x) => x.dias !== null);
  const hoy = diaPeru();
  const porVenir = (visitas || []).filter((v) => v.estado === "Pendiente");
  const verPedidos = (estado) => () => {
    soltarPedidoDelLink();
    estadoElegido = estado;
    document.getElementById("buscador-pedidos").value = "";
    dibujarPedidos();
    irASeccion("pedidos");
  };
  const verProductos = (atajo) => () => {
    filtroRapido = atajo;
    pagina = 1;
    buscadoAntes = document.getElementById("buscador-panel").value = "";
    dibujarLista();
    irASeccion("productos");
  };
  const cuantosProductos = (atajo) => productosDelPanel().filter(ATAJOS[atajo].cumple).length;
  return [
    [pedidos.filter((p) => p.estado === "Nuevo").length, "pedido nuevo por atender", "pedidos nuevos por atender", verPedidos("Nuevo")],
    [separados.filter((x) => x.vencido).length, "separado ya venció", "separados ya vencieron", verPedidos("Separado")],
    [separados.filter((x) => x.dias === 0 || x.dias === 1).length, "separado vence hoy o mañana", "separados vencen hoy o mañana", verPedidos("Separado")],
    [pedidos.filter((p) => p.estado === "Pagado").length, "pedido pagado por entregar", "pedidos pagados por entregar", verPedidos("Pagado")],
    [porVenir.filter((v) => v.dia === hoy).length, "visita agendada para hoy", "visitas agendadas para hoy", () => irASeccion("visitas")],
    [porVenir.filter((v) => v.dia < hoy).length, "visita pasada sin marcar si llegó", "visitas pasadas sin marcar si llegaron", () => irASeccion("visitas")],
    // Lo que sigue es tarea de la dueña
    ...(esAdmin() ? [
      [cobrosDe(rangoDe("semana")).filter(faltaBoleta).length, "boleta de esta semana sin su número de KeyFacil", "boletas de esta semana sin su número de KeyFacil", () => {
        periodoElegido = "semana"; atrasElegido = 0; filtroCobros = "faltan";
        irASeccion("ventas");
      }],
      [promosPanel.filter((p) => !p.eliminada && estadoPromo(p) === "Por aprobar").length, "promo por aprobar", "promos por aprobar", () => irASeccion("promos")],
      [cuantosProductos("sinStock"), "producto sin stock", "productos sin stock", verProductos("sinStock")],
      [cuantosProductos("dormidas"), `producto con más de ${DIAS_DORMIDA} días sin venderse`, `productos con más de ${DIAS_DORMIDA} días sin venderse`, verProductos("dormidas")],
    ] : []),
  ].filter(([cuantos]) => cuantos > 0);
}

function dibujarInicio() {
  const nuevos = pedidos.filter((p) => p.estado === "Nuevo").length;
  document.querySelectorAll("[data-globo-pedidos]").forEach((g) => { g.hidden = !nuevos; g.textContent = nuevos; });

  const caja = document.getElementById("inicio-hoy");
  const lista = document.getElementById("inicio-pendientes");
  if (!pedidosListos) {
    caja.innerHTML = "";
    lista.innerHTML = errorPedidos
      ? `<p class="aviso-costo">${ico("alerta")} ${esc(errorPedidos)}</p><button type="button" class="btn-secundario" data-vista="inicio">Probar otra vez</button>`
      : `<p class="contador">Cargando lo de hoy…</p>`;
    return;
  }
  const deHoy = cobrosDe(rangoDe("hoy"));
  const entro = deHoy.reduce((s, c) => s + c.monto, 0);
  const vendido = sumar(ventasDe(rangoDe("hoy")));
  caja.innerHTML = `
    <div class="inicio-hoy">
      <span>Entró hoy en caja</span>
      <b>${entro < 0 ? "−" : ""}${soles(Math.abs(entro))}</b>
      <span>${vendido.prendas} prenda${vendido.prendas === 1 ? "" : "s"} vendida${vendido.prendas === 1 ? "" : "s"}${
        esAdmin() ? ` · ${vendido.ganancia < 0 ? "pérdida" : "ganancia"} ${soles(Math.abs(vendido.ganancia))}` : ""}</span>
      <div class="inicio-hoy__botones">
        <button type="button" class="inicio-hoy__vender" data-vista="vender">Realizar venta</button>
        <button type="button" data-vista="${esAdmin() ? "estadisticas" : "ventas"}">${esAdmin() ? "Ver estadísticas" : "Ver caja"}</button>
      </div>
    </div>`;
  pendientes = buscarPendientes();
  lista.innerHTML = pendientes.map(([cuantos, uno, varios], i) => `
    <button type="button" class="pendiente" data-pendiente="${i}"><b>${cuantos}</b><span>${cuantos === 1 ? uno : varios}</span>${ico("flecha")}</button>`).join("")
    || `<p class="pedido__ayuda">Todo al día. Aquí te avisamos cuando haya algo por atender.</p>`;
}
document.getElementById("inicio-pendientes").addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-pendiente]");
  if (!boton || !puedoSeguir()) return;         // filtrar redibuja las listas
  pendientes[Number(boton.dataset.pendiente)][3]();
});
