// ===== PANEL DE LA DUEÑA (paso 6c, parte 1) =====
// Misma URL que el catálogo: con GET lee, con POST guarda.
// La URL, el nombre y Cloudinary vienen de js/config.js (la "ficha" de la tienda)
const URL_API = CONFIG.urlApi;
document.title = `Panel administrativo | ${CONFIG.nombre}`;
document.querySelector(".panel-tienda").textContent = CONFIG.nombre;

// La clave se guarda en el "bolsillo" del navegador (localStorage)
// para no pedirla cada vez. "Salir del panel" la borra.
const BOLSILLO = `sapeaaltoque-clave-${CONFIG.id}`;   // una por tienda

// Quién entró: "admin" (la dueña, ve todo) o "ayudante" (solo el día a día).
// Lo decide el Apps Script según la clave; el panel solo esconde lo que no le toca.
const BOLSILLO_ROL = `${BOLSILLO}-rol`;
const BOLSILLO_COPIA = `sapeaaltoque-copia-${CONFIG.id}`;   // la misma copia que guarda el catálogo
let ROL = "admin";
const esAdmin = () => ROL === "admin";

let productos = [];   // TODOS, también los ocultos (el panel sí los ve)

// Tablero: qué "atajo" está prendido ("" = ninguno, se ven todos)
let filtroRapido = "";

// Páginas: como un libro, mostramos 10 productos por "hoja"
const POR_PAGINA = 10;
let pagina = 1;

// Si entró por el link del WhatsApp (panel.html?pedido=S-K3J9Q): cuál pedido hay que abrir
let pedidoDelLink = (new URLSearchParams(location.search).get("pedido") || "").trim().toUpperCase();

// ===== 2. La puerta: probar la clave =====
document.getElementById("form-clave").addEventListener("submit", async (evento) => {
  evento.preventDefault();               // que el formulario no recargue la página
  const aviso = document.getElementById("puerta-aviso");
  const boton = evento.target.querySelector("button");
  boton.disabled = true;
  aviso.textContent = "Revisando…";

  const clave = document.getElementById("clave").value;
  const respuesta = await enviar({ accion: "probarClave" }, clave);

  boton.disabled = false;
  if (respuesta.ok) {
    localStorage.setItem(BOLSILLO, clave);
    document.getElementById("puerta").hidden = true;
    abrirPanel(respuesta.rol || "admin");
  } else {
    aviso.textContent = respuesta.error || "No se pudo entrar";
  }
});

// Cerrar sesión: borra la clave del "bolsillo" y vuelve a la puerta
document.getElementById("salir").addEventListener("click", () => {
  if (!puedoSeguir()) return;
  if (!confirm("¿Cerrar sesión? Para volver a entrar tendrás que escribir la clave.")) return;
  localStorage.removeItem(BOLSILLO);
  localStorage.removeItem(BOLSILLO_ROL);
  location.reload();
});

// ===== 3. Mandar un "sobre" al Apps Script =====
// Sin "headers": así el navegador lo manda como texto simple y
// Google lo acepta sin pedir permisos extra (CORS).
async function enviar(datos, clave = localStorage.getItem(BOLSILLO)) {
  try {
    const r = await fetch(URL_API, {
      method: "POST",
      body: JSON.stringify({ ...datos, clave }),
    });
    const respuesta = await r.json();
    if (respuesta.error) respuesta.error = String(respuesta.error).replace(/^Error: /, "");
    return respuesta;
  } catch (error) {
    return { ok: false, error: "Sin conexión. Intenta de nuevo." };
  }
}

// Código único de cada envío que mueve stock. Si se corta el internet y se manda otra
// vez con el MISMO código, el Apps Script sabe que ya lo anotó y no lo repite
const codigoEnvio = (letra) => `${letra}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();

// ===== 4. Abrir el panel: traer productos y dibujar la lista =====
async function abrirPanel(rol) {
  // ¿Quién es? Si no lo sabemos, le preguntamos al Apps Script con la clave guardada
  if (!rol) {
    const pregunta = enviar({ accion: "probarClave" }).then((yo) => {
      if (!yo.ok && yo.error === "Clave incorrecta") {     // le cambiaron la clave: a la puerta
        localStorage.removeItem(BOLSILLO);
        localStorage.removeItem(BOLSILLO_ROL);
        location.reload();
        return null;
      }
      // Sin internet: usamos el último rol conocido (y si no hay, el más limitado)
      return yo.ok ? (yo.rol || "admin") : (localStorage.getItem(BOLSILLO_ROL) || "ayudante");
    });
    const recordado = localStorage.getItem(BOLSILLO_ROL);
    if (recordado) {
      // Ya sabemos quién es: entramos al toque y la pregunta sigue por detrás.
      // (Igual el Apps Script revisa la clave en CADA acción: esto es solo lo que se ve.)
      rol = recordado;
      pregunta.then((real) => { if (real && real !== ROL) { aplicarRol(real); dibujarLista(); } });
    } else {
      rol = await pregunta;
      if (!rol) return;
    }
  }
  aplicarRol(rol);
  document.getElementById("panel").hidden = false;
  document.getElementById("menu-abajo").hidden = false;
  document.body.classList.add("con-menu");
  if (pedidoDelLink) mostrarVista("pedidos");          // vino por el link: de frente a Pedidos
  document.getElementById("salir").hidden = false;     // ya entró: aparece "Cerrar sesión"
  // COPIA GUARDADA: mostramos al toque la última lista (la misma que guarda el
  // catálogo), pero "con vidrio": no se puede tocar hasta que llegue la nueva,
  // para no editar con un stock viejo.
  const lista = document.getElementById("lista");
  try {
    const copia = JSON.parse(localStorage.getItem(BOLSILLO_COPIA) || "null");
    if (copia && Array.isArray(copia.productos)) {
      productos = copia.productos;
      leerCategorias(copia.categorias);
      lista.classList.add("lista--esperando");
      dibujarLista();
      document.getElementById("estado").textContent = "Actualizando…";
    }
  } catch (error) { localStorage.removeItem(BOLSILLO_COPIA); }

  // Las 3 cosas A LA VEZ (antes iban una tras otra: ~6 s; ahora ~2 s).
  // El costo NO viene en la lista pública: lo pedimos aparte, con la clave
  let nuevos, c, filasCategorias;
  try {
    [nuevos, c, filasCategorias] = await Promise.all([
      fetch(URL_API).then((r) => r.json()),
      enviar({ accion: "listarCostos" }),
      fetch(URL_API + "?hoja=categorias").then((r) => r.json()).catch(() => []),
      cargarPromos(),
    ]);
    if (!Array.isArray(nuevos)) throw new Error("Respuesta rara de la hoja");
  } catch (error) {
    console.error(error);
    document.getElementById("estado").textContent = "Sin conexión con la hoja. Revisa el internet y vuelve a abrir el panel.";
    return;                                   // la lista vieja se queda "con vidrio": solo para mirar
  }
  // Guardamos la copia ANTES de ponerle el costo (el costo nunca se guarda en el equipo)
  try { localStorage.setItem(BOLSILLO_COPIA, JSON.stringify({ productos: nuevos, categorias: filasCategorias, promociones: promosDeHoy() })); } catch (error) { /* sin espacio */ }
  productos = nuevos;
  if (c.ok && c.costos) productos.forEach((p) => { p.costo = c.costos[p.id] ?? ""; });
  leerCategorias(filasCategorias);   // antes de la lista: así "Categoría" sale agrupada al editar
  lista.classList.remove("lista--esperando");
  dibujarLista();
  if (pedidoDelLink) abrirPedidoDelLink();
  else cargarPedidos();     // por detrás: para el globito rojo de "Pedidos nuevos"

  dibujarCategorias();
  dibujarPromos();
  // La lista de categorías del formulario "Agregar", agrupada como en el catálogo
  document.getElementById("categoria-agregar").innerHTML = opcionesCategoria("");
}

// Prende o apaga lo que ve cada rol. La clase "rol-ayudante" en el <body>
// esconde (con CSS) todo lo que tenga la clase "solo-admin".
function aplicarRol(rol) {
  ROL = rol === "ayudante" ? "ayudante" : "admin";
  localStorage.setItem(BOLSILLO_ROL, ROL);
  document.body.classList.toggle("rol-ayudante", !esAdmin());
  document.querySelector(".panel-titulo").textContent = esAdmin() ? "Panel administrativo" : "Panel del vendedor";
  dibujarMenu();
  dibujarInicio();
}

// Los grupos de categorías (pestaña "Categorias"). Si no hay, salen de config.js
async function cargarCategorias() {
  let filas = [];
  try { filas = await fetch(URL_API + "?hoja=categorias").then((r) => r.json()); } catch (error) { filas = []; }
  leerCategorias(filas);
}
function leerCategorias(filas) {
  try {
    categoriasHoja = Array.isArray(filas)
      ? filas.filter((f) => f.categoria && f.grupo).map((f) => ({
          categoria: String(f.categoria), grupo: String(f.grupo),
          activo: f.activo !== false && String(f.activo).toUpperCase() !== "FALSE",   // vacía = se ve
        }))
      : [];
  } catch (error) { categoriasHoja = []; }
  if (!categoriasHoja.length) {                 // primera vez: copiamos los de config.js
    (CONFIG.grupos || []).forEach((g) => g.categorias.forEach((c) => categoriasHoja.push({ categoria: c, grupo: g.nombre, activo: true })));
  }
}

// ===== CATEGORÍAS AGRUPADAS (Ropa, Calzado...) =====
// Manzanita: el mismo mercado del catálogo. CONFIG.grupos dice qué estante
// va en qué pasillo; una categoría que no esté en ninguno va al último.
// <optgroup> = el pasillo (no se puede elegir), <option> = el estante.
function opcionesCategoria(actual) {
  const grupos = gruposActuales();
  const enHoja = [...new Set(productos.map((p) => p.categoria).filter(Boolean))];
  const opcion = (c) => `<option value="${esc(c)}" ${c === actual ? "selected" : ""}>${esc(c)}</option>`;
  let html = `<option value="" ${actual ? "" : "selected"} disabled>Elige una…</option>`;
  if (!grupos.length) {
    html += enHoja.sort().map(opcion).join("");
  } else {
    const usadas = new Set();
    grupos.forEach((g, i) => {
      let cats = [...g.categorias];
      // las que están en la hoja pero no en ningún grupo → al último pasillo
      if (i === grupos.length - 1) cats.push(...enHoja.filter((c) => !grupos.some((x) => x.categorias.includes(c))).sort());
      cats = cats.filter((c) => !usadas.has(c));
      cats.forEach((c) => usadas.add(c));
      html += `<optgroup label="${esc(g.nombre)}">${cats.map(opcion).join("")}</optgroup>`;
    });
  }
  return html + `<option value="__otra">＋ Otra categoría…</option>`;
}

// Botones de foto: al elegir, mostramos qué se eligió (en vez de "Ningún archivo")
document.addEventListener("change", (evento) => {
  const input = evento.target;
  if (input.type !== "file" || !input.closest(".btn-foto")) return;
  const n = input.files.length;
  const texto = input.closest(".btn-foto").querySelector(".btn-foto__elegido");
  texto.textContent = n === 0 ? "Ninguna elegida" : n === 1 ? `✓ ${input.files[0].name}` : `✓ ${n} fotos elegidas`;
  input.closest(".btn-foto").classList.toggle("btn-foto--listo", n > 0);
});

// "Otra categoría…" muestra la cajita para escribirla y a qué grupo va
document.addEventListener("change", (evento) => {
  const select = evento.target;
  if (select.name !== "categoria" || select.tagName !== "SELECT") return;
  const f = select.form.elements;
  const otra = select.value === "__otra";
  f.categoria_nueva.hidden = !otra;
  f.categoria_nueva.required = otra;
  if (f.categoria_grupo) {
    f.categoria_grupo.hidden = !otra;
    const grupos = gruposActuales().map((g) => g.nombre);
    f.categoria_grupo.innerHTML = grupos.map((g, i) =>
      `<option value="${esc(g)}" ${i === grupos.length - 1 ? "selected" : ""}>Va en: ${esc(g)}</option>`).join("");
  }
  if (otra) f.categoria_nueva.focus();
});

// Lo que se guarda: la elegida, o la que escribió en "Otra"
function leerCategoria(f) {
  return f.categoria.value === "__otra" ? f.categoria_nueva.value.trim() : f.categoria.value;
}

// Si escribió una categoría NUEVA, la anotamos en su grupo y guardamos la pestaña
async function anotarCategoriaNueva(f) {
  if (f.categoria.value !== "__otra") return;
  const categoria = f.categoria_nueva.value.trim();
  if (!categoria || categoriasHoja.some((c) => c.categoria === categoria)) return;
  const grupos = gruposActuales();
  const grupo = (f.categoria_grupo && f.categoria_grupo.value) || (grupos.length ? grupos[grupos.length - 1].nombre : "Otros");
  categoriasHoja.push({ categoria, grupo, activo: true });
  // Solo agrega ESA categoría (no reescribe la lista): así también puede el ayudante
  await enviar({ accion: "agregarCategoria", categoria, grupo });
  dibujarCategorias();
}

// =====================================================================
// ===== CATEGORÍAS Y GRUPOS (pestaña "Categorias" de la hoja) =====
// Manzanita: el mercado otra vez. Cada fila dice "este estante va en este
// pasillo". La dueña mueve estantes de pasillo, cambia el orden o abre un
// pasillo nuevo. Un grupo existe mientras tenga al menos 1 categoría.
// =====================================================================
let categoriasHoja = [];   // [{categoria, grupo}] en el orden del catálogo

// [{nombre, categorias}] a partir de las filas (el orden de las filas manda)
function gruposActuales() {
  const grupos = [];
  categoriasHoja.forEach(({ categoria, grupo }) => {
    let g = grupos.find((x) => x.nombre === grupo);
    if (!g) grupos.push(g = { nombre: grupo, categorias: [] });
    g.categorias.push(categoria);
  });
  return grupos;
}

function dibujarCategorias() {
  const grupos = gruposActuales();
  const nombres = grupos.map((g) => g.nombre);
  const cuantosDe = (c) => productos.filter((p) => p.categoria === c).length;
  // Categorías que usan productos pero no están en la lista → aviso para ubicarlas
  const sueltas = [...new Set(productos.map((p) => p.categoria).filter(Boolean))]
    .filter((c) => !categoriasHoja.some((x) => x.categoria === c));

  const fila = (c) => {
    const i = categoriasHoja.findIndex((x) => x.categoria === c);
    const usadas = cuantosDe(c);
    const activa = categoriasHoja[i].activo !== false;
    return `
      <div class="categoria-fila ${activa ? "" : "categoria-fila--apagada"}" data-i="${i}">
        <button type="button" class="ver" data-cat-accion="ver" aria-label="${activa ? "Ocultar" : "Mostrar"} en el catálogo" title="${activa ? "Se ve en el catálogo: toca para ocultar" : "Oculta: toca para mostrar"}">${ico(activa ? "ojo" : "oculto")}</button>
        <span class="categoria-fila__nombre">${esc(c)} <small>(${usadas})</small></span>
        <select data-cat-accion="mover" aria-label="Grupo de ${esc(c)}">
          ${nombres.map((g) => `<option value="${esc(g)}" ${g === categoriasHoja[i].grupo ? "selected" : ""}>${esc(g)}</option>`).join("")}
        </select>
        <button type="button" data-cat-accion="subir" aria-label="Subir">↑</button>
        <button type="button" data-cat-accion="bajar" aria-label="Bajar">↓</button>
        ${usadas ? "" : `<button type="button" data-cat-accion="quitar" aria-label="Quitar">✕</button>`}
      </div>`;
  };

  document.getElementById("lista-categorias").innerHTML =
    grupos.map((g) => {
      // El interruptor del grupo: prendido si AL MENOS una de sus categorías se ve
      const prendido = categoriasHoja.some((c) => c.grupo === g.nombre && c.activo !== false);
      return `
      <div class="grupo-caja ${prendido ? "" : "grupo-caja--apagado"}">
        <div class="grupo-caja__cabeza">
          <input class="grupo-caja__nombre" data-grupo="${esc(g.nombre)}" value="${esc(g.nombre)}" maxlength="40" aria-label="Nombre del grupo">
          <button type="button" class="interruptor ${prendido ? "interruptor--on" : ""}" data-grupo-ver="${esc(g.nombre)}" role="switch" aria-checked="${prendido}">
            <span class="interruptor__bolita"></span><span class="interruptor__texto">${prendido ? "Se ve" : "Oculto"}</span>
          </button>
        </div>
        ${g.categorias.map(fila).join("")}
      </div>`;
    }).join("") +
    (sueltas.length ? `<p class="aviso-costo">${ico("alerta")} Sin grupo (salen en "${esc(nombres[nombres.length - 1] || "")}"): ${sueltas.map(esc).join(", ")}. Agrégalas abajo con el mismo nombre.</p>` : "");

  document.getElementById("nueva-categoria-grupo").innerHTML =
    nombres.map((g) => `<option value="${esc(g)}">Va en: ${esc(g)}</option>`).join("") +
    `<option value="__nuevo">＋ Grupo nuevo…</option>`;
  document.getElementById("nuevo-grupo").hidden = true;
}

function categoriasSucias() {
  const m = document.getElementById("categorias-guardado");
  m.className = "guardado guardado--aviso";
  m.textContent = "● Tienes cambios sin guardar";
}

// ↑ ↓ ✕ y cambiar de grupo
document.getElementById("lista-categorias").addEventListener("click", (evento) => {
  // Interruptor del grupo: prende o apaga TODAS sus categorías de una vez
  const switchGrupo = evento.target.closest("[data-grupo-ver]");
  if (switchGrupo) {
    const grupo = switchGrupo.dataset.grupoVer;
    const prender = switchGrupo.getAttribute("aria-checked") !== "true";
    categoriasHoja.forEach((c) => { if (c.grupo === grupo) c.activo = prender; });
    dibujarCategorias();
    categoriasSucias();
    return;
  }
  const boton = evento.target.closest("button[data-cat-accion]");
  if (!boton) return;
  const i = Number(boton.closest(".categoria-fila").dataset.i);
  const accion = boton.dataset.catAccion;
  // ↑/↓ se mueve dentro de su grupo: busca la vecina del mismo grupo
  const mismoGrupo = (j) => categoriasHoja[j] && categoriasHoja[j].grupo === categoriasHoja[i].grupo;
  if (accion === "quitar") categoriasHoja.splice(i, 1);
  if (accion === "ver") categoriasHoja[i].activo = categoriasHoja[i].activo === false;   // el ojito: prende/apaga
  if (accion === "subir" || accion === "bajar") {
    const paso = accion === "subir" ? -1 : 1;
    let j = i + paso;
    while (categoriasHoja[j] && !mismoGrupo(j)) j += paso;
    if (!categoriasHoja[j]) return;
    [categoriasHoja[i], categoriasHoja[j]] = [categoriasHoja[j], categoriasHoja[i]];
  }
  dibujarCategorias();
  categoriasSucias();
});
document.getElementById("lista-categorias").addEventListener("change", (evento) => {
  const el = evento.target;
  if (el.dataset.catAccion === "mover") {
    const i = Number(el.closest(".categoria-fila").dataset.i);
    const [movida] = categoriasHoja.splice(i, 1);
    movida.grupo = el.value;
    // la ponemos al final de su nuevo grupo
    const ultima = categoriasHoja.map((c) => c.grupo).lastIndexOf(el.value);
    categoriasHoja.splice(ultima + 1, 0, movida);
  }
  if (el.dataset.grupo) {                        // renombrar un grupo
    const nuevo = el.value.trim();
    if (!nuevo) { el.value = el.dataset.grupo; return; }
    categoriasHoja.forEach((c) => { if (c.grupo === el.dataset.grupo) c.grupo = nuevo; });
  }
  dibujarCategorias();
  categoriasSucias();
});

// Agregar categoría (y si eligió "Grupo nuevo…", con su grupo)
document.getElementById("nueva-categoria-grupo").addEventListener("change", (evento) => {
  const nuevo = document.getElementById("nuevo-grupo");
  nuevo.hidden = evento.target.value !== "__nuevo";
  if (!nuevo.hidden) nuevo.focus();
});
document.getElementById("agregar-categoria").addEventListener("click", () => {
  const m = document.getElementById("categorias-guardado");
  const categoria = document.getElementById("nueva-categoria").value.trim();
  const elegido = document.getElementById("nueva-categoria-grupo").value;
  const grupo = elegido === "__nuevo" ? document.getElementById("nuevo-grupo").value.trim() : elegido;
  m.className = "guardado guardado--error";
  if (!categoria) { m.textContent = "Escribe el nombre de la categoría"; return; }
  if (!grupo) { m.textContent = "Escribe el nombre del grupo nuevo"; return; }
  if (categoriasHoja.some((c) => limpiar(c.categoria) === limpiar(categoria))) { m.textContent = `"${categoria}" ya existe`; return; }
  categoriasHoja.push({ categoria, grupo, activo: true });
  document.getElementById("nueva-categoria").value = "";
  document.getElementById("nuevo-grupo").value = "";
  dibujarCategorias();
  categoriasSucias();
});

document.getElementById("guardar-categorias").addEventListener("click", async (evento) => {
  const boton = evento.target;
  const m = document.getElementById("categorias-guardado");
  boton.disabled = true;
  m.className = "guardado";
  m.textContent = "Guardando…";
  const r = await enviar({ accion: "guardarCategorias", categorias: categoriasHoja });
  boton.disabled = false;
  m.className = r.ok ? "guardado guardado--ok" : "guardado guardado--error";
  m.textContent = r.ok ? "✓ Guardado. El catálogo ya muestra los cambios." : (r.error || "No se pudo guardar.");
  if (r.ok) dibujarLista();          // para que se vea "CATEGORÍA OCULTA" en los productos
  document.getElementById("categoria-agregar").innerHTML = opcionesCategoria("");
});

// =====================================================================
// ===== PROMOCIONES (3x2 y 3 x monto) =====
// Manzanita: cada promo es una canasta. Se le pone nombre, tipo y
// fechas, y mete las prendas. Se guarda en la pestaña "Promociones" de la
// hoja. El cálculo está en js/promos.js (y Codigo.gs lo repite al guardar).
// =====================================================================
let promosPanel = [];              // TODAS: también pausadas, futuras, terminadas y eliminadas (los pedidos viejos las usan)
let promosListas = false;          // false = Codigo.gs todavía es el viejo (o no hubo internet)
let promoElegidas = new Set();     // ids marcados en el formulario
const formPromo = document.getElementById("form-promo");
const dialogoPromo = document.getElementById("dialogo-promo");      // la ventana flotante donde vive

async function cargarPromos() {
  const r = await enviar({ accion: "listarPromos" });
  if (r.ok) { promosPanel = limpiarPromos(r.promos); promosListas = true; }
}
const promosDeHoy = () => promosPanel.filter((p) => promoVigente(p, diaPeru()));

// " · 3x2" para la línea gris de una prenda (o nada)
function marcaPromo(id) {
  const promo = promoDePrenda(id, promosDeHoy());
  return promo ? ` · ${etiquetaPromo(promo)}` : "";
}

// Pasa las prendas de una venta o pedido por la calculadora
function conPromos(lineas, promos) {
  return aplicarPromos(lineas.map((l) => {
    const p = productos.find((x) => x.id === l.producto_id);
    return { producto_id: l.producto_id, cantidad: l.cantidad, precio: l.precio, normal: p ? Number(p.precio) : l.precio };
  }), promos);
}

// Al cambiar prendas valen las promos del día del pedido y las que ya tenía
// (la misma regla que editarLineas en Codigo.gs)
function promosDelPedido(p) {
  const dia = diaPeru(p.fecha);
  return promosPanel.filter((x) => promoVigente(x, dia) || (!x.pendiente && p.lineas.some((l) => l.promo_id === x.promo_id)));
}

function estadoPromo(p) {
  const hoy = diaPeru();
  if (p.hasta && p.hasta < hoy) return "Terminada";
  if (!p.activo) return p.pendiente ? "Por aprobar" : "Pausada";
  return p.desde > hoy ? "Programada" : "Activa";
}
// "2026-12-28" → "28 dic"
const diaCorto = (t) => (t ? new Date(`${t}T12:00:00`).toLocaleDateString("es-PE", { day: "numeric", month: "short" }) : "");

// Una promo activa que no llega a 3 prendas en stock no se puede completar
function avisoStockPromo(promo) {
  const quedan = productos.filter((p) => promo.productos.includes(p.id)).reduce((s, p) => s + stockDe(p), 0);
  return quedan >= 3 ? "" : `<small class="promo-fila__ojo">Solo queda${quedan === 1 ? "" : "n"} ${quedan} en stock: no alcanza para 3. Edita la promo y marca más prendas.</small>`;
}

function dibujarPromos() {
  const orden = ["Por aprobar", "Activa", "Programada", "Pausada", "Terminada"];
  const lista = promosPanel.filter((p) => !p.eliminada).sort((a, b) => orden.indexOf(estadoPromo(a)) - orden.indexOf(estadoPromo(b)));
  // Globito en el título: cuántas esperan a la administradora
  const porAprobar = lista.filter((p) => estadoPromo(p) === "Por aprobar").length;
  const globo = document.getElementById("promos-por-aprobar");
  globo.hidden = !porAprobar;
  globo.textContent = `${porAprobar} por aprobar`;
  document.getElementById("lista-promos").innerHTML = !promosListas
    ? `<p class="aviso-costo">${ico("alerta")} No se pudieron leer las promos. Si es la primera vez, falta pegar el Codigo.gs nuevo en Apps Script y publicar una Nueva versión.</p>`
    : lista.map((p) => {
      const estado = estadoPromo(p);
      return `
      <div class="promo-fila promo-fila--${estado.toLowerCase().replace(" ", "-")}">
        <span class="promo-fila__texto">
          <b>${esc(p.nombre)}</b>
          <small>${etiquetaPromo(p)} · ${p.productos.length} prenda${p.productos.length === 1 ? "" : "s"} · ${p.hasta ? `del ${diaCorto(p.desde)} al ${diaCorto(p.hasta)}` : `desde el ${diaCorto(p.desde)}`}</small>
          ${estado === "Activa" ? avisoStockPromo(p) : ""}
        </span>
        <span class="promo-fila__estado">${estado}</span>
        <button type="button" class="btn-texto" data-promo-accion="editar" data-id="${esc(p.promo_id)}">Editar</button>
        ${estado === "Terminada" ? "" : `<button type="button" class="btn-texto" data-promo-accion="pausar" data-id="${esc(p.promo_id)}">${p.activo ? "Pausar" : p.pendiente ? "Aprobar" : "Activar"}</button>`}
        <button type="button" class="btn-texto" data-promo-accion="eliminar" data-id="${esc(p.promo_id)}">Eliminar</button>
      </div>`;
    }).join("") || `<p class="pedido__ayuda">Todavía no hay promos. Toca «Nueva promo» para crear la primera.</p>`;
  document.getElementById("nueva-promo").hidden = !promosListas;
}

// Con la ventana abierta el aviso sale adentro; si ya se cerró, debajo de la lista
function avisoPromo(texto, tipo = "") {
  const m = document.getElementById(dialogoPromo.open ? "promo-error" : "promo-guardado");
  m.className = `guardado ${tipo ? `guardado--${tipo}` : ""}`;
  m.textContent = texto;
}

// Abre el formulario: vacío (nueva) o con los datos de una promo
function abrirPromo(p) {
  const f = formPromo.elements;
  formPromo.reset();
  f.promo_id.value = p ? p.promo_id : "";
  f.activo.value = p && !p.activo ? "no" : "si";
  f.nombre.value = p ? p.nombre : "";
  f.tipo.value = p ? p.tipo : "3x2";
  f.monto.value = p && p.tipo !== "3x2" ? p.monto : "";
  f.desde.value = p ? p.desde : diaPeru();
  f.hasta.value = p ? p.hasta : "";
  promoElegidas = new Set(p ? p.productos : []);
  delete formPromo.dataset.cambios;
  document.getElementById("promo-categoria").innerHTML = `<option value="">Todas las categorías</option>` +
    gruposActuales().map((g) => `<optgroup label="${esc(g.nombre)}">${g.categorias.map((c) => `<option>${esc(c)}</option>`).join("")}</optgroup>`).join("");
  document.getElementById("promo-buscar").value = "";
  document.getElementById("promo-titulo").textContent = p ? "Editar promo" : "Nueva promo";
  avisoPromo("");                              // borra el aviso viejo de la lista...
  dibujarFormPromo();
  dialogoPromo.showModal();
  avisoPromo("");                              // ...y el de la ventana
  dialogoPromo.scrollTop = 0;
}
function cerrarPromo() {
  dialogoPromo.close();
  delete formPromo.dataset.cambios;
  dibujarPromos();
}

// Si la prenda ya está en otra promo activa en esas fechas, no se puede marcar
function otraPromoDe(id) {
  const f = formPromo.elements;
  return promosPanel.find((p) => p.activo && p.promo_id !== f.promo_id.value && p.productos.includes(id) &&
    (!f.hasta.value || p.desde <= f.hasta.value) && (!p.hasta || f.desde.value <= p.hasta));
}
// Las prendas que pasan los dos coladores (buscador y categoría)
function prendasParaPromo() {
  const buscado = limpiar(document.getElementById("promo-buscar").value.trim());
  const categoria = document.getElementById("promo-categoria").value;
  return productos.filter((p) => (promoElegidas.has(p.id) || (p.visible && (verOcultas || !enCategoriaApagada(p)))) &&
    (!categoria || p.categoria === categoria) && limpiar(`${p.nombre} ${p.id}`).includes(buscado));
}

function dibujarFormPromo() {
  const f = formPromo.elements;
  document.getElementById("promo-monto").hidden = f.tipo.value === "3x2";
  document.getElementById("promo-prendas").innerHTML = prendasParaPromo().map((p) => {
    const otra = otraPromoDe(p.id);
    return `
      <label class="promo-prenda ${otra ? "promo-prenda--ocupada" : ""}">
        <input type="checkbox" value="${esc(p.id)}" ${promoElegidas.has(p.id) ? "checked" : ""} ${otra && !promoElegidas.has(p.id) ? "disabled" : ""}>
        <span class="linea-foto__img" ${p.foto_url ? `style="background-image:url('${fotito(p.foto_url, 112)}')"` : ""}>${p.foto_url ? "" : ico("camara")}</span>
        <span class="elegir__texto"><b>${esc(p.nombre)}</b><small>${esc(p.id)} · S/ ${Number(p.precio).toFixed(2)}${p.precio_oferta !== "" && Number(p.precio_oferta) < Number(p.precio) ? ` · su oferta de S/ ${Number(p.precio_oferta).toFixed(2)} no se aplica mientras dure la promo` : ""}${otra ? ` · ya está en «${esc(otra.nombre)}»` : ""}</small></span>
      </label>`;
  }).join("") || `<p class="contador">No hay prendas que coincidan.</p>`;
  dibujarCuentaPromo();
}

// "12 prendas marcadas" + una alerta si el monto no conviene
function dibujarCuentaPromo() {
  const f = formPromo.elements;
  const elegidas = productos.filter((p) => promoElegidas.has(p.id));
  document.getElementById("promo-cuenta").textContent =
    `${elegidas.length} prenda${elegidas.length === 1 ? "" : "s"} marcada${elegidas.length === 1 ? "" : "s"}`;
  const avisos = [];
  const monto = Number(f.monto.value);
  if (f.tipo.value === "3xmonto" && monto > 0 && elegidas.length) {
    // Lo peor que puede pasar: que se lleve 3 unidades de la más barata, o 3 de la que más costó
    const precioMin = Math.min(...elegidas.map((p) => Number(p.precio))) * 3;
    const costos = elegidas.filter((p) => p.costo !== "" && p.costo !== undefined).map((p) => Number(p.costo));
    const costoMax = costos.length ? Math.max(...costos) * 3 : 0;
    if (precioMin <= monto) avisos.push(`Las prendas más baratas cuestan S/ ${precioMin.toFixed(2)} las 3: a esas no se les aplica la promo, porque no ahorran.`);
    if (esAdmin() && costoMax > monto) avisos.push(`Ojo: si se lleva 3 de las que más te costaron (S/ ${costoMax.toFixed(2)}), vendes por debajo del costo.`);
  }
  document.getElementById("promo-avisos").innerHTML = avisos.map((t) => `<p class="aviso-costo">${ico("alerta")} ${t}</p>`).join("");
}

document.getElementById("nueva-promo").addEventListener("click", () => abrirPromo(null));
// Cancelar, ✕, Esc o tocar fuera: si cambió algo, pregunta antes
function salirDePromo() {
  if (formPromo.dataset.cambios && !confirm("¿Descartar los cambios de esta promo?")) return;
  cerrarPromo();
}
document.getElementById("cancelar-promo").addEventListener("click", salirDePromo);
document.getElementById("promo-cerrar").addEventListener("click", salirDePromo);
dialogoPromo.addEventListener("cancel", (evento) => { evento.preventDefault(); salirDePromo(); });
// (tocar fuera no la cierra: así no se pierde lo escrito)
["promo-buscar", "promo-categoria"].forEach((id) => document.getElementById(id).addEventListener("input", dibujarFormPromo));
document.getElementById("promo-marcar").addEventListener("click", () => {
  prendasParaPromo().forEach((p) => { if (!otraPromoDe(p.id)) promoElegidas.add(p.id); });
  formPromo.dataset.cambios = "1";
  dibujarFormPromo();
});
document.getElementById("promo-desmarcar").addEventListener("click", () => {
  prendasParaPromo().forEach((p) => promoElegidas.delete(p.id));
  formPromo.dataset.cambios = "1";
  dibujarFormPromo();
});
formPromo.addEventListener("change", (evento) => {
  const el = evento.target;
  if (el.id === "promo-categoria" || el.id === "promo-buscar") return;      // solo filtran
  formPromo.dataset.cambios = "1";
  if (el.type === "checkbox") {
    if (el.checked) promoElegidas.add(el.value); else promoElegidas.delete(el.value);
    return dibujarCuentaPromo();                   // sin redibujar la lista: que no salte el scroll
  }
  if (["tipo", "desde", "hasta"].includes(el.name)) dibujarFormPromo();
});
formPromo.elements.monto.addEventListener("input", dibujarCuentaPromo);

// ----- La clave de administrador -----
// La vendedora arma la promo; para que corra, la administradora escribe su clave aquí.
// La clave viaja una sola vez al Apps Script y NO se guarda en el equipo.
// Responde: { clave } = activar · { despues: true } = dejarla por aprobar · null = canceló
const dialogoClave = document.getElementById("dialogo-clave");
const formClaveAdmin = document.getElementById("form-clave-admin");
let responderClave = null;
function pedirClaveAdmin(puedeEsperar, queHace = "Activar") {
  formClaveAdmin.reset();
  document.getElementById("clave-titulo").textContent = `${queHace} la promo`;
  document.getElementById("clave-boton").textContent = `${queHace} promo`;
  document.getElementById("clave-despues").hidden = !puedeEsperar;
  document.getElementById("clave-nota").hidden = !puedeEsperar;
  dialogoClave.showModal();
  return new Promise((responder) => { responderClave = responder; });
}
function cerrarClave(respuesta) {
  if (responderClave) responderClave(respuesta);
  responderClave = null;
  formClaveAdmin.reset();                  // que la clave no quede escrita
  if (dialogoClave.open) dialogoClave.close();
}
formClaveAdmin.addEventListener("submit", (evento) => {
  evento.preventDefault();
  cerrarClave({ clave: formClaveAdmin.elements.clave_admin.value });
});
document.getElementById("clave-despues").addEventListener("click", () => cerrarClave({ despues: true }));
document.getElementById("clave-cerrar").addEventListener("click", () => cerrarClave(null));
dialogoClave.addEventListener("close", () => cerrarClave(null));      // tecla Esc

async function mandarPromo(promo, textoOk, claveAdmin) {
  avisoPromo("Guardando…");
  const r = await enviar({ accion: "guardarPromo", promo, clave_admin: claveAdmin });
  if (!r.ok) { avisoPromo(r.error || "No se pudo guardar.", "error"); return false; }
  promosPanel = limpiarPromos(r.promos);
  cerrarPromo();
  avisoPromo(textoOk, "ok");
  if (!haySinGuardar()) dibujarLista();            // para que se vea "3x2" en cada prenda
  return true;
}

formPromo.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const f = formPromo.elements;
  if (f.tipo.value === "3xmonto" && !(Number(f.monto.value) > 0)) return avisoPromo("Escribe cuánto cuestan las 3 prendas.", "error");
  if (!promoElegidas.size) return avisoPromo("Marca al menos una prenda.", "error");
  const boton = formPromo.querySelector("button[type=submit]");
  const antes = promosPanel.find((p) => p.promo_id === f.promo_id.value);
  let activo = f.activo.value === "si", pendiente = Boolean(antes && antes.pendiente), clave;
  if (!esAdmin()) {
    const r = await pedirClaveAdmin(true);
    if (!r) return;                                  // cerró la ventanita: sigue editando
    activo = !r.despues;
    pendiente = Boolean(r.despues);
    clave = r.clave;
  }
  boton.disabled = true;
  await mandarPromo({
    promo_id: f.promo_id.value, nombre: f.nombre.value.trim(), tipo: f.tipo.value, monto: Number(f.monto.value) || "",
    desde: f.desde.value, hasta: f.hasta.value, activo, pendiente, productos: [...promoElegidas],
  }, pendiente ? "✓ Guardada. Empieza cuando la administradora la apruebe." : "✓ Promo guardada.", clave);
  boton.disabled = false;
});

document.getElementById("lista-promos").addEventListener("click", async (evento) => {
  const boton = evento.target.closest("[data-promo-accion]");
  if (!boton) return;
  const p = promosPanel.find((x) => x.promo_id === boton.dataset.id);
  if (boton.dataset.promoAccion === "editar") return abrirPromo(p);
  if (boton.dataset.promoAccion === "eliminar") {
    if (!confirm(`¿Eliminar la promo «${p.nombre}»? Ya no se podrá recuperar. Las ventas que ya la usaron no cambian.`)) return;
    // La vendedora borra sola lo que está por aprobar; lo demás, con la clave
    const permiso = !esAdmin() && !p.pendiente ? await pedirClaveAdmin(false, "Eliminar") : {};
    if (!permiso) return;
    boton.disabled = true;
    avisoPromo("Eliminando…");
    const r = await enviar({ accion: "eliminarPromo", promo_id: p.promo_id, clave_admin: permiso.clave });
    boton.disabled = false;
    if (!r.ok) {
      return avisoPromo(r.error === "Acción desconocida"
        ? "Falta pegar el Codigo.gs nuevo en Apps Script y publicar una Nueva versión."
        : r.error || "No se pudo eliminar.", "error");
    }
    promosPanel = limpiarPromos(r.promos);
    dibujarPromos();
    avisoPromo("✓ Promo eliminada.", "ok");
    if (!haySinGuardar()) dibujarLista();
    return;
  }
  // Pausar no pide clave; activar, sí (a la vendedora)
  const permiso = !p.activo && !esAdmin() ? await pedirClaveAdmin(false) : {};
  if (!permiso) return;
  boton.disabled = true;
  await mandarPromo({ ...p, activo: !p.activo, pendiente: false }, p.activo ? "✓ Promo pausada." : "✓ Promo activada.", permiso.clave);
  boton.disabled = false;
});

// Después de guardar: se ve "✓ Guardado" un ratito y la tarjeta se cierra sola
function guardadoYCerrar(caja, texto) {
  caja.open = true;
  const m = caja.querySelector(".guardado");
  m.className = "guardado guardado--ok";
  m.textContent = texto;
  setTimeout(() => {
    if (!caja.isConnected) return;                                  // ya se volvió a dibujar
    if (caja.querySelector("form")?.dataset.sucio) return;           // empezó a cambiar otra cosa: no la cerramos
    caja.open = false;
  }, 1500);
}

// Al buscar, volvemos a la página 1 (si no, podrías quedar en una página vacía)
let buscadoAntes = "";
document.getElementById("buscador-panel").addEventListener("input", (evento) => {
  if (!puedoSeguir()) {                    // dijo "no": devolvemos lo que había escrito
    evento.target.value = buscadoAntes;
    return;
  }
  buscadoAntes = evento.target.value;
  pagina = 1;
  dibujarLista();
});

// Botones Anterior / Siguiente: un solo "portero" para los dos
document.getElementById("paginas").addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-ir]");
  if (!boton || boton.disabled || !puedoSeguir()) return;
  pagina += Number(boton.dataset.ir);      // -1 = Anterior, +1 = Siguiente
  dibujarLista();
  document.getElementById("buscador-panel").scrollIntoView({ behavior: "smooth" });
});

function limpiar(texto) {
  return String(texto).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// ===== TABLERO: 5 "preguntas" que la dueña se hace cada día =====
// Cada pregunta es una función que dice true/false para un producto.
// Las usamos 2 veces: para CONTAR (tablero) y para FILTRAR (lista).
const stockDe = (p) => (p.variantes || []).reduce((s, v) => s + Number(v.stock || 0), 0);
// ===== PRENDAS DORMIDAS =====
// Manzanita: una prenda "dormida" lleva mucho tiempo en el colgador sin que
// nadie la compre. Contamos los días desde su última venta (o desde que
// entró a la tienda, si nunca se vendió). Pasado el límite, conviene liquidarla.
const DIAS_DORMIDA = CONFIG.diasDormida || 90;

// Última vez que se pagó una prenda de este producto (o null)
function ultimaVenta(id) {
  let ultima = null;
  filasPedidos.forEach((f) => {
    if (f.producto_id !== id || (f.estado !== "Pagado" && f.estado !== "Entregado")) return;
    const cuando = new Date(f.fecha_pago || f.fecha);
    if (!ultima || cuando > ultima) ultima = cuando;
  });
  return ultima;
}
function diasSinVender(p) {
  const desde = ultimaVenta(p.id) || (p.fecha_ingreso ? new Date(p.fecha_ingreso) : null);
  if (!desde || isNaN(desde)) return null;
  return Math.floor((Date.now() - desde) / 86400000);
}
function esDormida(p) {
  const dias = diasSinVender(p);
  return p.visible && stockDe(p) > 0 && dias !== null && dias >= DIAS_DORMIDA;
}

// Productos de categorías apagadas (ej. la Ropa mientras se carga el calzado):
// no estorban en el panel. La dueña puede verlos con "Ver también…".
let verOcultas = false;
const enCategoriaApagada = (p) => categoriasHoja.some((c) => c.categoria === p.categoria && c.activo === false);
const productosDelPanel = () => (verOcultas ? productos : productos.filter((p) => !enCategoriaApagada(p)));

const ATAJOS = {
  sinStock:  { texto: "Sin stock",       icono: "prohibido", cumple: (p) => p.visible && stockDe(p) === 0 },
  pocoStock: { texto: "Poco stock (≤2)", icono: "alerta", cumple: (p) => p.visible && stockDe(p) > 0 && stockDe(p) <= 2 },
  sinFoto:   { texto: "Sin foto",        icono: "camara", cumple: (p) => p.visible && !p.foto_url },
  sinCosto:  { texto: "Sin costo",       icono: "moneda", cumple: (p) => p.visible && (p.costo === "" || p.costo === undefined) },
  enOferta:  { texto: "En oferta",       icono: "etiqueta", cumple: (p) => p.precio_oferta !== "" && p.precio_oferta < p.precio && !p.tipo_oferta },
  preventa:  { texto: "En preventa",     icono: "reloj", cumple: (p) => p.precio_oferta !== "" && p.precio_oferta < p.precio && p.tipo_oferta === "preventa" },
  liquidacion: { texto: "En liquidación", icono: "etiqueta", cumple: (p) => p.precio_oferta !== "" && p.precio_oferta < p.precio && p.tipo_oferta === "liquidacion" },
  ocultos:   { texto: "Ocultos",         icono: "oculto", cumple: (p) => !p.visible },
  dormidas:  { texto: `Dormidas (+${DIAS_DORMIDA} días)`, icono: "reloj", cumple: (p) => esDormida(p) },
};

function dibujarTablero() {
  document.getElementById("tablero").innerHTML = Object.entries(ATAJOS)
    .filter(([clave]) => esAdmin() || !["dormidas", "sinFoto", "sinCosto"].includes(clave))     // esos son tarea de la dueña
    .map(([clave, a]) => {
      const cuantos = productosDelPanel().filter(a.cumple).length;   // filter + length = contar
      const activo = clave === filtroRapido ? "tablero__item--activo" : "";
      return `
        <button class="tablero__item ${activo}" data-atajo="${clave}" type="button">
          <span class="tablero__numero">${icoBurbuja(a.icono)} ${cuantos}</span>
          <span class="tablero__texto">${a.texto}</span>
        </button>`;
    })
    .join("");
  dibujarInicio();      // sus avisos salen de los mismos productos y pedidos
}

document.getElementById("estado").addEventListener("click", (evento) => {
  if (evento.target.id !== "ver-ocultas" || !puedoSeguir()) return;
  verOcultas = !verOcultas;
  pagina = 1;
  dibujarLista();
});

// Tocar un atajo lo prende; tocarlo otra vez lo apaga
document.getElementById("tablero").addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-atajo]");
  if (!boton || !puedoSeguir()) return;
  filtroRapido = filtroRapido === boton.dataset.atajo ? "" : boton.dataset.atajo;
  pagina = 1;
  dibujarLista();
});

function dibujarLista() {
  dibujarTablero();
  const buscado = limpiar(document.getElementById("buscador-panel").value.trim());
  const base = productosDelPanel();
  const escondidos = productos.length - productos.filter((p) => !enCategoriaApagada(p)).length;
  const lista = base.filter(
    (p) =>
      (limpiar(p.nombre).includes(buscado) || limpiar(p.id).includes(buscado)) &&
      (!filtroRapido || ATAJOS[filtroRapido].cumple(p))     // segundo colador: el atajo
  );

  // ¿Cuántas páginas salen? Math.ceil redondea hacia arriba: 142 / 10 = 14.2 → 15
  const totalPaginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  pagina = Math.min(Math.max(pagina, 1), totalPaginas);   // que no se pase de los bordes

  // slice = "cortar un pedazo": de la posición inicio hasta fin (sin incluir fin)
  //   página 1 → slice(0, 10) · página 2 → slice(10, 20) · ...
  const inicio = (pagina - 1) * POR_PAGINA;
  const pedazo = lista.slice(inicio, inicio + POR_PAGINA);

  const estado = document.getElementById("estado");
  estado.textContent = filtroRapido
    ? `${lista.length} con "${ATAJOS[filtroRapido].texto}" · toca el atajo otra vez para ver todos`
    : `${lista.length} de ${base.length} productos · toca uno para ${esAdmin() ? "editarlo" : "ver sus tallas y stock"}`;
  if (!base.length && !buscado && !filtroRapido) {
    estado.textContent = `Todavía no hay productos. ${esAdmin() ? "Toca «Ingreso de mercadería» para empezar." : "La administradora los ingresa."}`;
  }
  // Solo la dueña puede mirar los de categorías ocultas
  if (esAdmin() && escondidos > 0) {
    estado.insertAdjacentHTML("beforeend", ` · <button type="button" id="ver-ocultas" class="enlace-btn">${
      verOcultas ? "Esconder los de categorías ocultas" : `Ver también ${escondidos} de categorías ocultas`}</button>`);
  }

  // map = fotocopiadora: un <details> por producto (solo los de esta página)
  document.getElementById("lista").innerHTML = pedazo.map(itemHTML).join("");

  document.getElementById("paginas").innerHTML = `
    <button class="pagina-btn" data-ir="-1" ${pagina === 1 ? "disabled" : ""}>← Anterior</button>
    <span>Página ${pagina} de ${totalPaginas}</span>
    <button class="pagina-btn" data-ir="1" ${pagina === totalPaginas ? "disabled" : ""}>Siguiente →</button>`;
}

// ===== 5. Cómo se ve cada producto =====
function itemHTML(p) {
  if (!esAdmin()) return itemSoloVerHTML(p);      // la vendedora mira, no edita
  const miniatura = (url, lado) =>
    String(url).trim().replace("/upload/", `/upload/f_auto,q_auto,c_fill,w_${lado},h_${lado}/`);
  const foto = p.foto_url ? `style="background-image:url('${miniatura(p.foto_url, 96)}')"` : "";
  const extras = String(p.fotos || "").split(",").map((u) => u.trim()).filter((u) => u);

  return `
    <details class="item ${p.visible ? "" : "item--oculto"}">
      <summary>
        <span class="item__foto" ${foto}></span>
        <span class="item__texto">
          <p class="item__nombre">${esc(p.nombre)}</p>
          <p class="item__datos">${resumen(p)}</p>
        </span>
      </summary>

      <form class="editar" data-id="${p.id}">
        <div class="campos">
          <label class="campo campo--ancho">Nombre
            <input name="nombre" type="text" value="${esc(p.nombre)}" required>
          </label>
          <label class="campo">Categoría
            <select name="categoria" required>${opcionesCategoria(p.categoria)}</select>
            <input name="categoria_nueva" type="text" placeholder="Nombre de la nueva categoría" hidden>
            <select name="categoria_grupo" hidden aria-label="Grupo de la nueva categoría"></select>
          </label>
          <label class="campo">Precio (S/)
            <input name="precio" type="number" min="0" step="0.01" inputmode="decimal" value="${p.precio}" required>
          </label>
          <label class="campo">Precio especial (vacío = ninguno)
            <input name="precio_oferta" type="number" min="0" step="0.01" inputmode="decimal" value="${p.precio_oferta}">
          </label>
          <!-- Oferta, Preventa o Liquidación: cómo se ve la rebaja en el catálogo (solo la dueña lo cambia) -->
          <fieldset class="campo campo--ancho tipo-oferta">
            <legend>Si tiene precio especial, sale como:</legend>
            <label class="tipo-oferta__opcion"><input type="radio" name="tipo_oferta" value="" ${p.tipo_oferta ? "" : "checked"}> Oferta</label>
            <label class="tipo-oferta__opcion tipo-oferta__opcion--pre"><input type="radio" name="tipo_oferta" value="preventa" ${p.tipo_oferta === "preventa" ? "checked" : ""}> Preventa</label>
            <label class="tipo-oferta__opcion tipo-oferta__opcion--liq"><input type="radio" name="tipo_oferta" value="liquidacion" ${p.tipo_oferta === "liquidacion" ? "checked" : ""}> Liquidación</label>
          </fieldset>
          <!-- Al pasar este día, la prenda vuelve sola a su precio normal -->
          <label class="campo campo--ancho">Hasta qué día (vacío = sin fin; en preventa es obligatorio)
            <input name="oferta_hasta" type="date" value="${esc(p.oferta_hasta || "")}">
          </label>
          ${promoDePrenda(p.id, promosDeHoy()) ? `<p class="pedido__ayuda campo--ancho">Está en la promo «${esc(promoDePrenda(p.id, promosDeHoy()).nombre)}»: mientras dure, no se aplica el precio especial.</p>` : ""}
          <label class="campo">Costo (S/) ${ico("candado")} privado
            <input name="costo" type="number" min="0" step="0.01" inputmode="decimal" value="${p.costo ?? ""}">
          </label>
          <p class="campo ganancia-hint ${gananciaTexto(p).startsWith("⚠️") ? "ganancia-hint--pierde" : ""}">${gananciaTexto(p)}</p>
          <label class="campo campo--ancho">Descripción
            <input name="descripcion" type="text" value="${esc(p.descripcion)}">
          </label>
        </div>

        <div class="interruptores">
          <label><input name="visible" type="checkbox" ${p.visible ? "checked" : ""}> Visible</label>
          <label><input name="destacado" type="checkbox" ${p.destacado ? "checked" : ""}> Nuevo</label>
        </div>

        <!-- Tallas y colores: una fila por cada combinación. ✕ la quita, + agrega otra -->
        <p class="subtitulo">Tallas, colores y stock</p>
        <div class="variantes" data-antes="${esc(JSON.stringify((p.variantes || []).map(({ talla, color, stock }) => ({ talla, color, stock }))))}">
          ${(p.variantes || []).map((v, de) => filaVarianteHTML(v, de)).join("")}
        </div>
        <button class="btn-texto btn-agregar-fila" type="button" data-accion="agregar-fila">+ Agregar talla o color</button>
        <p class="pedido__ayuda">Aquí se corrige un número mal puesto. Si llegó mercadería, usa «Ingreso de mercadería».</p>

        <!-- Dar de baja: prendas que salen sin venderse (dañada, perdida, regalo). Cuenta como pérdida -->
        ${(p.variantes || []).some((v) => Number(v.stock) > 0) ? `
        <details class="baja">
          <summary>➖ Dar de baja (dañada, perdida, regalo…)</summary>
          <div class="baja__caja">
            <select class="baja__variante" aria-label="Talla y color">
              ${(p.variantes || []).filter((v) => Number(v.stock) > 0).map((v) =>
                `<option value="${esc(String(v.talla))}|${esc(String(v.color))}">${esc(String(v.talla))}${v.color ? " · " + esc(String(v.color)) : ""} (hay ${v.stock})</option>`).join("")}
            </select>
            <input class="baja__cantidad" type="number" min="1" value="1" inputmode="numeric" aria-label="Cantidad">
            <select class="baja__motivo" aria-label="Motivo">
              <option>Dañada</option><option>Perdida</option><option>Regalo o muestra</option><option>Otro</option>
            </select>
            <button class="btn-secundario" type="button" data-accion="baja">Confirmar baja</button>
          </div>
          <p class="baja__nota">Sale del stock y su costo se cuenta como pérdida en Ventas.</p>
        </details>` : ""}

        <!-- Fotos: la principal + las extra (se ven deslizando en el catálogo) -->
        <p class="subtitulo subtitulo--centro">Fotos</p>
        <div class="fotos fotos--centro">
          ${p.foto_url ? `
            <span class="foto-celda">
              <span class="foto-mini foto-mini--principal" style="background-image:url('${miniatura(sinColor(p.foto_url), 160)}')" title="Principal"></span>
              <select class="foto-color" data-foto="principal" aria-label="Color de la foto principal">${opcionesColorFoto(coloresDe(p), colorDeFoto(p.foto_url))}</select>
            </span>` : ""}
          ${extras.map((u) => `
            <span class="foto-celda">
              <span class="foto-mini" data-url="${esc(sinColor(u))}" style="background-image:url('${miniatura(sinColor(u), 160)}')">
                <button type="button" class="foto-mini__quitar" data-accion="quitar-foto" aria-label="Quitar foto">✕</button>
              </span>
              <select class="foto-color" aria-label="Color de esta foto">${opcionesColorFoto(coloresDe(p), colorDeFoto(u))}</select>
            </span>`).join("")}
        </div>
        <!-- Botones de foto: el <input type="file"> va escondido y la etiqueta hace de botón bonito -->
        <div class="botones-foto">
          <label class="btn-foto">
            <input name="foto" type="file" accept="image/*" hidden>
            ${ico("camara")} <span>${p.foto_url ? "Cambiar foto principal" : "Seleccionar foto"}</span>
            <small class="btn-foto__elegido">Foto principal</small>
          </label>
          <label class="btn-foto btn-foto--suave">
            <input name="fotos_extra" type="file" accept="image/*" multiple hidden>
            ${ico("mas")} <span>Seleccionar fotos</span>
            <small class="btn-foto__elegido">Fotos extra (puedes elegir varias)</small>
          </label>
        </div>

        <div class="botones">
          <button class="btn-principal" type="submit">Guardar</button>
          <button class="btn-secundario btn-cerrar" type="button" data-accion="cerrar">Cerrar</button>
          <button class="btn-secundario btn-icono" type="button" data-accion="compartir" aria-label="Compartir" title="Compartir el link de esta prenda">${ico("compartir")}</button>
        </div>
        <p class="guardado"></p>
      </form>
    </details>`;
}

// La prenda en el panel de la vendedora: SOLO para mirar (sin formulario no hay
// nada que guardar). El Apps Script tampoco le acepta cambios de productos.
function itemSoloVerHTML(p) {
  const fotos = [p.foto_url, ...String(p.fotos || "").split(",")].map((u) => String(u || "").trim()).filter((u) => u);
  const enPromo = promoDePrenda(p.id, promosDeHoy());
  const especial = !enPromo && p.precio_oferta !== "" && Number(p.precio_oferta) < Number(p.precio);
  const tipo = { preventa: "Preventa", liquidacion: "Liquidación" }[p.tipo_oferta] || "Oferta";
  const seVe = p.visible && !enCategoriaApagada(p);
  return `
    <details class="item ${p.visible ? "" : "item--oculto"}">
      <summary>
        <span class="item__foto" ${fotos.length ? `style="background-image:url('${esc(fotito(sinColor(fotos[0]), 96))}')"` : ""}></span>
        <span class="item__texto">
          <p class="item__nombre">${esc(p.nombre)}</p>
          <p class="item__datos">${resumen(p)}</p>
        </span>
      </summary>
      <div class="editar ver-prenda" data-id="${esc(p.id)}">
        ${fotos.length ? `<div class="ver-prenda__fotos">${fotos.map((u) => `
          <button type="button" class="linea-foto__img linea-foto__img--grande" data-foto-grande="${esc(sinColor(u))}" data-foto-texto="${esc([p.nombre, colorDeFoto(u)].filter((x) => x).join(" · "))}" style="background-image:url('${esc(fotito(sinColor(u), 224))}')" aria-label="Ver grande la foto de ${esc(p.nombre)}"></button>`).join("")}</div>` : ""}
        <p class="ver-prenda__precio"><b>S/ ${Number(especial ? p.precio_oferta : p.precio).toFixed(2)}</b>${especial ? ` <s>S/ ${Number(p.precio).toFixed(2)}</s> ${tipo}${p.oferta_hasta ? ` hasta el ${diaCorto(p.oferta_hasta)}` : ""}` : ""}${enPromo ? ` · Promo «${esc(enPromo.nombre)}»` : ""}</p>
        <p class="pedido__ayuda">${esc(p.categoria)} · ${seVe ? "Se ve en el catálogo" : "No se ve en el catálogo"}</p>
        <p class="subtitulo">Tallas, colores y stock</p>
        <ul class="boleta">
          ${(p.variantes || []).map((v) => {
            const hay = Number(v.stock) || 0;
            return `<li class="${hay > 0 ? "" : "ver-prenda__agotada"}"><span>${esc(String(v.talla))}${v.color ? " · " + esc(String(v.color)) : ""}</span><b>${hay > 0 ? hay : "Agotado"}</b></li>`;
          }).join("") || "<li><span>Sin tallas todavía</span></li>"}
        </ul>
        <div class="botones">
          <button class="btn-secundario btn-cerrar" type="button" data-accion="cerrar">Cerrar</button>
          <button class="btn-secundario btn-icono" type="button" data-accion="compartir" aria-label="Compartir" title="Compartir el link de esta prenda">${ico("compartir")}</button>
        </div>
        <p class="guardado"></p>
      </div>
    </details>`;
}

// Una fila de talla/color/stock (la usamos al dibujar y al tocar "+ Agregar")
// "de" = qué fila era al abrir la tarjeta: así, al guardar, no se pisa una venta reciente
function filaVarianteHTML(v = { talla: "", color: "", stock: 1 }, de) {
  return `
    <div class="variante" ${Number.isInteger(de) ? `data-de="${de}"` : ""}>
      <input class="v-talla" type="text" placeholder="Talla (vacío = Única)" value="${esc(v.talla)}" aria-label="Talla">
      <input class="v-color" type="text" placeholder="Color" value="${esc(v.color)}" aria-label="Color">
      <input class="v-stock" type="number" min="0" step="1" inputmode="numeric" value="${v.stock}" aria-label="Stock">
      <button type="button" class="variante__quitar" data-accion="quitar-fila" aria-label="Quitar">✕</button>
    </div>`;
}

// Quita los repetidos: new Set() es un costal que no acepta dos iguales
function sinRepetir(lista) { return [...new Set(lista)]; }

// ===== FOTO POR COLOR =====
// Manzanita: un post-it pegado en la foto. Al link le agregamos "#Rojo" al final
// (ej: ...CA01.jpg#Rojo). El navegador ignora lo que va después de "#", así que
// la foto carga igual, y el catálogo lee el post-it para saber de qué color es.
const sinColor = (url) => String(url || "").split("#")[0].trim();
const colorDeFoto = (url) => { const p = String(url || "").split("#"); return p.length > 1 ? decodeURIComponent(p[1]).trim() : ""; };
const conColor = (url, color) => (url ? sinColor(url) + (color ? "#" + encodeURIComponent(color) : "") : "");

// Las opciones del <select> de color de una foto: los colores de las filas del formulario
function opcionesColorFoto(colores, elegido) {
  const lista = sinRepetir([...colores, elegido].filter((c) => c));
  return `<option value="">Color: todos</option>` +
    lista.map((c) => `<option value="${esc(c)}" ${c === elegido ? "selected" : ""}>${esc(c)}</option>`).join("");
}
// Vuelve a llenar los <select> de color de las fotos de un formulario (si escribieron un color nuevo)
function refrescarSelectsColor(form) {
  const colores = sinRepetir(leerVariantes(form).map((v) => v.color).filter((c) => c));
  form.querySelectorAll("select.foto-color").forEach((sel) => { sel.innerHTML = opcionesColorFoto(colores, sel.value); });
}

// Lee las filas de un formulario → lista de variantes.
// · Talla vacía = "Única" (carteras, accesorios).
// · "L, XL, 2XL" en una fila = 3 tallas con el mismo color y stock.
// · Una fila sin talla ni color se ignora.
function leerVariantes(form) {
  const lista = [];
  form.querySelectorAll(".variante").forEach((fila) => {
    const textoTalla = fila.querySelector(".v-talla").value.trim();
    const color = fila.querySelector(".v-color").value.trim();
    const stock = Number(fila.querySelector(".v-stock").value || 0);
    if (!textoTalla && !color) return;
    const tallas = textoTalla ? textoTalla.split(",").map((t) => t.trim()).filter((t) => t) : ["Única"];
    tallas.forEach((talla, n) => lista.push({ talla, color, stock, ...(n === 0 && fila.dataset.de ? { de: Number(fila.dataset.de) } : {}) }));
  });
  return lista;
}

const coloresDe = (p) => sinRepetir((p.variantes || []).map((v) => String(v.color || "").trim()).filter((c) => c));

// Si escriben un color nuevo en las filas, aparece en los <select> de las fotos
["lista", "form-agregar"].forEach((donde) => {
  document.getElementById(donde).addEventListener("change", (evento) => {
    if (evento.target.classList.contains("v-color")) refrescarSelectsColor(evento.target.closest("form"));
  });
});

// " · Preventa hasta el 31 dic" (si está en una promo no, porque ahí manda la promo)
function marcaPreventa(p) {
  return p.tipo_oferta === "preventa" && p.precio_oferta !== "" && !promoDePrenda(p.id, promosDeHoy())
    ? ` · Preventa S/ ${Number(p.precio_oferta).toFixed(2)} hasta el ${diaCorto(p.oferta_hasta)}` : "";
}
// La línea gris de cada producto: id · precio · stock · OCULTO
function resumen(p) {
  const apagada = enCategoriaApagada(p);
  return `${p.id} · S/ ${Number(p.precio).toFixed(2)} · ${!esAdmin() && stockDe(p) === 0 ? "AGOTADO" : `${stockDe(p)} en stock`}${p.visible ? "" : " · OCULTO"}${apagada ? " · CATEGORÍA OCULTA" : ""}${marcaPreventa(p)}${marcaPromo(p.id)}`;
}

// ===== 5b. Botoncitos dentro de cada producto (un solo "portero") =====
document.getElementById("lista").addEventListener("click", async (evento) => {
  const boton = evento.target.closest("[data-accion]");
  if (!boton) return;
  const form = boton.closest("form, .ver-prenda");    // .ver-prenda = la tarjeta de solo mirar
  const accion = boton.dataset.accion;
  // Dar de baja: va directo a la hoja (no espera al botón Guardar)
  if (accion === "baja") {
    const caja = boton.closest(".baja");
    const [talla, color] = caja.querySelector(".baja__variante").value.split("|");
    const cantidad = Number(caja.querySelector(".baja__cantidad").value);
    const motivo = caja.querySelector(".baja__motivo").value;
    const id = boton.closest("[data-id]")?.dataset.id || form.dataset.id;
    const mensaje = form.querySelector(".guardado");
    if (!confirm(`¿Dar de baja ${cantidad} prenda(s) ${talla}${color ? " · " + color : ""} por "${motivo}"? Sale del stock.`)) return;
    boton.disabled = true;
    caja.dataset.intento = caja.dataset.intento || codigoEnvio("B");
    const r = await enviar({ accion: "darDeBaja", baja: { intento: caja.dataset.intento, producto_id: id, talla, color, cantidad, motivo } });
    boton.disabled = false;
    if (r.ok) delete caja.dataset.intento;       // la próxima baja es otra
    if (!r.ok) { mensaje.className = "guardado guardado--error"; mensaje.textContent = r.error || "No se pudo dar de baja."; return; }
    const prod = productos.find((x) => x.id === id);
    const v = prod.variantes.find((x) => String(x.talla) === talla && String(x.color) === color);
    if (v) v.stock = r.stock;
    // En pantalla: cambiamos el número de esa fila (sin borrar otros cambios que tenga sin guardar)
    form.querySelectorAll(".variante").forEach((fila) => {
      if (fila.querySelector(".v-talla").value === talla && fila.querySelector(".v-color").value === color) {
        fila.querySelector(".v-stock").value = r.stock;
      }
    });
    const cajaVariantes = form.querySelector(".variantes");      // y también el "como estaba"
    cajaVariantes.dataset.antes = JSON.stringify(JSON.parse(cajaVariantes.dataset.antes).map((x) =>
      String(x.talla) === talla && String(x.color) === color ? { ...x, stock: r.stock } : x));
    const opcion = caja.querySelector(".baja__variante").selectedOptions[0];
    opcion.textContent = opcion.textContent.replace(/\(hay \d+\)/, `(hay ${r.stock})`);
    bajas = null;                          // el reporte de Ventas la volverá a leer
    dibujarTablero();
    mensaje.className = "guardado guardado--ok";
    mensaje.textContent = `✓ Baja anotada: ${cantidad} × ${talla}${color ? " · " + color : ""} (${motivo}). Stock ahora: ${r.stock}.`;
    return;
  }
  // Cerrar: si tocó algo, pregunta; si acepta, se descartan los cambios (se redibuja limpio)
  if (accion === "cerrar") {
    if (!form.dataset.sucio) { boton.closest("details").open = false; return; }
    if (confirm("Tienes cambios sin guardar. ¿Cerrar sin guardarlos?")) dibujarLista();
    return;
  }
  if (accion !== "compartir") marcarSucio(boton);   // + fila, ✕ fila y ✕ foto también son cambios

  if (accion === "agregar-fila") {
    // La nueva fila copia el color de la última (casi siempre es el mismo)
    const filas = form.querySelectorAll(".variante");
    const ultimoColor = filas.length ? filas[filas.length - 1].querySelector(".v-color").value : "";
    form.querySelector(".variantes").insertAdjacentHTML("beforeend", filaVarianteHTML({ talla: "", color: ultimoColor, stock: 1 }));
    form.querySelector(".variante:last-child .v-talla").focus();
  }
  if (accion === "quitar-fila") boton.closest(".variante").remove();
  if (accion === "quitar-foto") boton.closest(".foto-celda").remove();   // se borra de verdad al Guardar

  if (accion === "compartir") {
    // El link directo al producto en el catálogo: ...index.html?p=ZA01
    const link = new URL(`index.html?p=${form.dataset.id}`, location.href).href;
    const nombre = productos.find((x) => x.id === form.dataset.id).nombre;
    if (navigator.share) {
      // En el celular abre el menú de compartir del teléfono (WhatsApp, Instagram…)
      navigator.share({ title: nombre, text: `Mira ${nombre} en ${CONFIG.nombre} 👗`, url: link }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(link);       // en la PC: lo copia
      const msg = form.querySelector(".guardado");
      msg.className = "guardado guardado--ok";
      msg.textContent = "✓ Link copiado. Pégalo donde quieras.";
    }
  }
});

// ===== 6. Guardar: un solo "portero" para todos los formularios =====
document.getElementById("lista").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const form = evento.target;
  const id = form.dataset.id;
  const f = form.elements;
  const mensaje = form.querySelector(".guardado");
  const boton = form.querySelector("button[type=submit]");

  // 6a. Juntamos lo que escribió la dueña (form.elements = las cajitas del formulario, por su "name")
  const oferta = f.precio_oferta.value;
  const cambios = {
    nombre: f.nombre.value.trim(),
    categoria: leerCategoria(f),
    descripcion: f.descripcion.value.trim(),
    precio: Number(f.precio.value),
    precio_oferta: oferta === "" ? "" : Number(oferta),
    // Sin precio oferta no hay rebaja: el tipo vuelve a "Oferta" (vacío)
    tipo_oferta: oferta === "" ? "" : (f.tipo_oferta ? f.tipo_oferta.value : ""),
    oferta_hasta: oferta === "" ? "" : f.oferta_hasta.value,
    visible: f.visible.checked,
    destacado: f.destacado.checked,
  };
  cambios.costo = f.costo.value === "" ? "" : Number(f.costo.value);
  // Las filas de tallas/colores → lista de variantes
  // Si no tocó tallas ni stock, tampoco se mandan: así cambiar una descripción no pisa
  // con un número viejo lo que se vendió mientras el panel estaba abierto.
  const comoTexto = (lista) => JSON.stringify(lista.map((v) => [String(v.talla), String(v.color || ""), Number(v.stock) || 0]));
  const enPantalla = leerVariantes(form);
  const deAntes = JSON.parse(form.querySelector(".variantes").dataset.antes);   // como estaban al abrir la tarjeta
  const variantes = comoTexto(enPantalla) !== comoTexto(deAntes) ? enPantalla : null;
  // Fotos extra que siguen en pantalla (las que no se quitaron con ✕), cada una con su color
  const fotosQueQuedan = [...form.querySelectorAll(".foto-mini[data-url]")]
    .map((el) => conColor(el.dataset.url, el.closest(".foto-celda").querySelector(".foto-color").value));
  // El color de la foto principal (si cambió solo el color, igual se guarda)
  const selPrincipal = form.querySelector('select.foto-color[data-foto="principal"]');
  const colorPrincipal = selPrincipal ? selPrincipal.value : "";
  const anterior = productos.find((x) => x.id === id);
  if (anterior && anterior.foto_url) cambios.foto_url = conColor(anterior.foto_url, colorPrincipal);

  // 6b. Revisión rápida antes de mandar
  const error = (texto) => {
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = texto;
    boton.disabled = false;
  };
  if (cambios.precio_oferta !== "" && cambios.precio_oferta >= cambios.precio) {
    return error("El precio especial debe ser menor que el precio.");
  }
  if (oferta === "" && f.tipo_oferta.value === "preventa") return error("Escribe el precio especial de la preventa.");
  if (cambios.tipo_oferta === "preventa" && !cambios.oferta_hasta) return error("Elige hasta qué día dura la preventa.");
  if (cambios.oferta_hasta && cambios.oferta_hasta < diaPeru()) return error("La fecha de fin del precio especial ya pasó.");

  // 6c. Subimos las fotos nuevas (si eligió alguna)
  boton.disabled = true;
  mensaje.className = "guardado";
  await anotarCategoriaNueva(f);              // si escribió una categoría nueva, va a su grupo
  if (f.foto.files[0]) {
    mensaje.textContent = "Subiendo foto principal…";
    const subida = await subirFoto(f.foto.files[0], id);
    if (!subida.ok) return error(subida.error);
    cambios.foto_url = conColor(subida.url, colorPrincipal);
  }
  const nuevas = [...f.fotos_extra.files];
  for (let i = 0; i < nuevas.length; i++) {
    mensaje.textContent = `Subiendo foto extra ${i + 1} de ${nuevas.length}…`;
    // Nombre único: ZA01-k3j9q (el id + un pedacito al azar)
    const subida = await subirFoto(nuevas[i], `${id}-${Math.random().toString(36).slice(2, 7)}`);
    if (!subida.ok) return error(subida.error);
    fotosQueQuedan.push(subida.url);
  }
  cambios.fotos = fotosQueQuedan.join(", ");   // join = unir con comas (lo contrario de split)

  // 6d. Mandamos el sobre. reemplazarVariantes: la hoja queda IGUAL a la lista de la pantalla
  mensaje.textContent = "Guardando…";
  const r = await enviar({ accion: "guardarProducto", id, producto: cambios, ...(variantes ? { variantes, antes: deAntes, reemplazarVariantes: true } : {}) });
  boton.disabled = false;

  if (r.ok) {
    // Actualizamos nuestra copia y volvemos a dibujar ESTE producto (queda abierto)
    const p = productos.find((x) => x.id === id);
    Object.assign(p, cambios, r.variantes || variantes ? { variantes: r.variantes || variantes } : {});
    const item = form.closest(".item");
    item.outerHTML = itemHTML(p);
    const nuevo = document.querySelector(`form[data-id="${id}"]`);
    guardadoYCerrar(nuevo.closest(".item"), "✓ Guardado. El catálogo ya lo muestra.");
    dibujarTablero();                       // los números del tablero se actualizan al toque
  } else {
    error(r.error || "No se pudo guardar.");
    if (r.error === "Clave incorrecta") localStorage.removeItem(BOLSILLO);
    // Se vendió o ingresó algo mientras editaba: traemos lo nuevo (sin borrarle la pantalla)
    if (/mientras editabas/.test(r.error)) fetch(URL_API).then((x) => x.json()).then((nuevos) => {
      const p = productos.find((x) => x.id === id), n = nuevos.find((x) => x.id === id);
      if (p && n) p.variantes = n.variantes;
    }).catch(() => {});
  }
});

// =====================================================================
// ===== PARTE 2: AGREGAR PRODUCTO CON FOTO =====
// Receta: 1) crear la fila → el script nos da el id (ej. ZA07)
//         2) pedir el "ticket sellado" y subir la foto a Cloudinary como ZA07
//         3) guardar el link de la foto en la fila
// =====================================================================
const CLOUD_NAME = CONFIG.cloudinary.cloud;
const formAgregar = document.getElementById("form-agregar");

// Vista previa: apenas elige la foto, se ve en el cuadro
formAgregar.elements.foto.addEventListener("change", (evento) => {
  const archivo = evento.target.files[0];
  const vista = document.getElementById("vista-previa");
  if (!archivo) return;
  vista.src = URL.createObjectURL(archivo);   // un link temporal a la foto del celular
  vista.hidden = false;
  const botonColor = formAgregar.querySelector('[data-foto="principal"]');
  botonColor.hidden = false;
  if (!formAgregar.elements.color_principal.value) botonColor.innerHTML = textoColorFoto(undefined);
  // Apenas elige la foto: ¿de qué color es y qué tallas hay?
  abrirColorFoto(archivo, formAgregar.elements.color_principal.value).then((r) => { if (r) ponerColorFoto("principal", r.color); });
});
// Fotos extra: las juntamos en una lista NUESTRA (no la del input), así se
// pueden elegir en varias tandas sin que la segunda borre la primera.
let extrasElegidas = [];
let extrasColores = [];      // el color de cada foto extra (mismo orden que extrasElegidas)
formAgregar.elements.fotos_extra.addEventListener("change", (evento) => {
  const desde = extrasElegidas.length;
  extrasElegidas.push(...evento.target.files);
  while (extrasColores.length < extrasElegidas.length) extrasColores.push(undefined);   // undefined = aún sin elegir
  evento.target.value = "";                  // vaciamos el input para poder elegir otra vez
  dibujarExtrasPrevia();
  const tira = document.getElementById("fotos-tira");
  tira.scrollTo({ left: tira.scrollWidth, behavior: "smooth" });   // mostramos las recién agregadas
  // Una ventanita por cada foto nueva, una tras otra (si cierra con ✕, las demás quedan para después)
  (async () => {
    for (let i = desde; i < extrasElegidas.length; i++) {
      const r = await abrirColorFoto(extrasElegidas[i], "");
      if (!r) break;
      ponerColorFoto(String(i), r.color);
    }
  })();
});
function dibujarExtrasPrevia() {
  document.getElementById("extras-previa").innerHTML = extrasElegidas
    .map((a, i) => `
      <span class="foto-celda">
        <span class="foto-extra">
          <img src="${URL.createObjectURL(a)}" alt="Foto extra ${i + 1}">
          <button type="button" class="foto-mini__quitar" data-accion="quitar-extra" data-i="${i}" aria-label="Quitar foto">✕</button>
        </span>
        <button type="button" class="foto-color-btn" data-accion="color-foto" data-foto="${i}">${textoColorFoto(extrasColores[i])}</button>
      </span>`).join("");
}
// Lo que dice el botón debajo de cada foto: su color, o "Elegir color"
function textoColorFoto(color) {
  if (color === undefined || color === null) return "Elegir color";
  return color ? `${esc(color)} ✎` : "Todos los colores ✎";
}

// ===== VENTANITA "COLOR Y TALLAS DE ESTA FOTO" =====
// Manzanita: como etiquetar cada prenda al sacarla de la caja. Eliges la foto,
// sale la ventanita, escribes "Beige" + sus tallas y stock, y listo: las filas
// de abajo se llenan solas. Así con cada foto.
const dialogoColor = document.getElementById("dialogo-color");
const formColor = document.getElementById("form-color");
let resolverColor = null;              // la "promesa" de la ventanita (te aviso cuando termine)
let colorAnterior = "";                // para el botón "Usar las mismas tallas de…"

function filaTallaHTML(talla = "", stock = 1) {
  return `
    <div class="variante variante--talla">
      <input class="c-talla" type="text" placeholder="Talla (ej: L)" value="${esc(talla)}" aria-label="Talla">
      <input class="c-stock" type="number" min="0" step="1" inputmode="numeric" value="${stock}" aria-label="Stock">
      <button type="button" class="variante__quitar" data-accion="quitar-talla" aria-label="Quitar">✕</button>
    </div>`;
}
// Las filas de "Agregar" que ya tienen este color → para volver a editarlas
const filasDelColor = (color) => leerVariantes(formAgregar).filter((v) => v.color.toLowerCase() === color.toLowerCase());
function llenarTallasColor(filas) {
  const unica = filas.length > 0 && filas.every((v) => v.talla === "Única");
  formColor.elements.unica.checked = unica;
  document.getElementById("color-tallas").innerHTML = (filas.length ? filas : [{ talla: "", stock: 1 }])
    .map((v) => filaTallaHTML(unica ? "" : v.talla, v.stock)).join("");
  marcarUnica();
}
function marcarUnica() {
  const unica = formColor.elements.unica.checked;
  formColor.classList.toggle("color--unica", unica);
  if (unica) {                                      // sin talla: una sola fila de stock
    const filas = document.querySelectorAll("#color-tallas .variante");
    filas.forEach((f, i) => { if (i > 0) f.remove(); });
  }
}

// Abre la ventanita para una foto. Devuelve { color } (o null si la cerró sin elegir)
function abrirColorFoto(archivoOUrl, colorActual) {
  const img = document.getElementById("color-foto-img");
  img.src = typeof archivoOUrl === "string" ? archivoOUrl : URL.createObjectURL(archivoOUrl);
  const colores = sinRepetir(leerVariantes(formAgregar).map((v) => v.color).filter((c) => c));
  document.getElementById("lista-colores").innerHTML = colores.map((c) => `<option value="${esc(c)}">`).join("");
  formColor.elements.color.value = colorActual || "";
  llenarTallasColor(colorActual ? filasDelColor(colorActual) : []);
  // "Usar las mismas tallas de Beige": copia las tallas del último color (stock 1 para ajustar)
  const copiar = formColor.querySelector('[data-accion="copiar-tallas"]');
  copiar.hidden = !colorAnterior || colorAnterior === colorActual || filasDelColor(colorAnterior).every((v) => v.talla === "Única");
  copiar.textContent = `↺ Usar las mismas tallas de ${colorAnterior}`;
  formColor.querySelector(".guardado").textContent = "";
  dialogoColor.showModal();
  setTimeout(() => formColor.elements.color.focus(), 50);
  return new Promise((resolver) => { resolverColor = resolver; });
}
function cerrarColorFoto(resultado) {
  dialogoColor.close();
  if (resolverColor) { resolverColor(resultado); resolverColor = null; }
}

// Si escribe un color que ya existe, trae sus tallas para corregirlas
formColor.elements.color.addEventListener("change", () => {
  const filas = filasDelColor(formColor.elements.color.value.trim());
  if (filas.length) llenarTallasColor(filas);
});
formColor.elements.unica.addEventListener("change", marcarUnica);
formColor.addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-accion]");
  if (!boton) return;
  const accion = boton.dataset.accion;
  if (accion === "mas-talla") {
    document.getElementById("color-tallas").insertAdjacentHTML("beforeend", filaTallaHTML());
    document.querySelector("#color-tallas .variante:last-child .c-talla").focus();
  }
  if (accion === "quitar-talla") {
    boton.closest(".variante").remove();
    if (!document.querySelector("#color-tallas .variante")) llenarTallasColor([]);
  }
  if (accion === "copiar-tallas") {
    llenarTallasColor(filasDelColor(colorAnterior).map((v) => ({ talla: v.talla, stock: 1 })));
  }
  if (accion === "todos-colores") cerrarColorFoto({ color: "" });
});
document.getElementById("color-cerrar").addEventListener("click", () => cerrarColorFoto(null));
dialogoColor.addEventListener("cancel", (evento) => { evento.preventDefault(); cerrarColorFoto(null); });   // tecla Esc

// "Listo": revisa, y pasa las tallas de este color a las filas de abajo
formColor.addEventListener("submit", (evento) => {
  evento.preventDefault();
  const mensaje = formColor.querySelector(".guardado");
  const color = formColor.elements.color.value.trim();
  const unica = formColor.elements.unica.checked;
  let tallas = [...document.querySelectorAll("#color-tallas .variante")].map((f) => ({
    talla: unica ? "Única" : f.querySelector(".c-talla").value.trim(),
    stock: Number(f.querySelector(".c-stock").value || 0),
  }));
  // Filas que quedaron sin talla (ej. la primera vacía): se ignoran si hay otras con talla
  if (tallas.some((t) => t.talla)) tallas = tallas.filter((t) => t.talla);
  const error = (texto) => {
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = texto;
    mensaje.scrollIntoView({ block: "nearest" });            // que se vea el aviso
  };
  if (!color) { formColor.elements.color.focus(); return error("Escribe el color (o toca «Es de todos los colores»)."); }
  if (!tallas.some((t) => t.talla)) return error("Escribe al menos una talla (o marca «Sin talla»).");

  // Las filas viejas de este color se reemplazan por las nuevas
  const contenedor = document.getElementById("variantes-agregar");
  contenedor.querySelectorAll(".variante").forEach((fila) => {
    const c = fila.querySelector(".v-color").value.trim().toLowerCase();
    const t = fila.querySelector(".v-talla").value.trim();
    if (c === color.toLowerCase() || (!c && !t)) fila.remove();      // también la fila vacía del inicio
  });
  contenedor.insertAdjacentHTML("beforeend", tallas.map((t) =>
    filaVarianteHTML({ talla: t.talla === "Única" ? "" : t.talla, color, stock: t.stock })).join(""));
  if (!contenedor.querySelector(".variante")) filasAgregarIniciales();
  colorAnterior = color;
  cerrarColorFoto({ color });
});

// Le pone el color a una foto (la principal o una extra) y actualiza su botón
function ponerColorFoto(cual, color) {
  if (cual === "principal") {
    formAgregar.elements.color_principal.value = color;
    const boton = formAgregar.querySelector('[data-foto="principal"]');
    boton.innerHTML = textoColorFoto(color);
    boton.hidden = false;
  } else {
    extrasColores[Number(cual)] = color;
    dibujarExtrasPrevia();
  }
}
// Al quitar una foto, también se van las tallas de su color
// (salvo que otra foto que queda sea del mismo color: ahí las tallas siguen sirviendo)
function quitarTallasDelColor(color) {
  if (!color) return;
  const c = color.trim().toLowerCase();
  const quedan = [formAgregar.elements.color_principal.value, ...extrasColores]
    .some((otro) => (otro || "").trim().toLowerCase() === c);
  if (quedan) return;
  document.querySelectorAll("#variantes-agregar .variante").forEach((fila) => {
    if (fila.querySelector(".v-color").value.trim().toLowerCase() === c) fila.remove();
  });
  if (!document.querySelector("#variantes-agregar .variante")) filasAgregarIniciales();   // siempre queda una
}
// Filas de color/talla del formulario "Agregar": empieza con una vacía
function filasAgregarIniciales() {
  document.getElementById("variantes-agregar").innerHTML = filaVarianteHTML({ talla: "", color: "", stock: 1 });
}
filasAgregarIniciales();
formAgregar.addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-accion]");
  if (!boton) return;
  if (boton.dataset.accion === "color-foto") {
    const cual = boton.dataset.foto;
    const archivo = cual === "principal" ? formAgregar.elements.foto.files[0] : extrasElegidas[Number(cual)];
    const actual = cual === "principal" ? formAgregar.elements.color_principal.value : (extrasColores[Number(cual)] || "");
    if (archivo) abrirColorFoto(archivo, actual).then((r) => { if (r) ponerColorFoto(cual, r.color); });
    return;
  }
  if (boton.dataset.accion === "quitar-principal") {
    evento.preventDefault();                 // que no se abra el cuadro de elegir foto
    const colorQuitado = formAgregar.elements.color_principal.value;
    formAgregar.elements.foto.value = "";
    formAgregar.elements.color_principal.value = "";
    quitarTallasDelColor(colorQuitado);
    formAgregar.querySelector('[data-foto="principal"]').hidden = true;
    const vista = document.getElementById("vista-previa");
    vista.hidden = true;
    vista.removeAttribute("src");
  }
  if (boton.dataset.accion === "quitar-extra") {
    extrasElegidas.splice(Number(boton.dataset.i), 1);
    const [colorQuitado] = extrasColores.splice(Number(boton.dataset.i), 1);
    quitarTallasDelColor(colorQuitado);
    dibujarExtrasPrevia();
  }
  if (boton.dataset.accion === "quitar-fila") {
    boton.closest(".variante").remove();
    if (!formAgregar.querySelector(".variante")) filasAgregarIniciales();   // siempre queda una
  }
});
function limpiarAgregar() {
  delete formAgregar.dataset.intento;        // el próximo producto es otro
  formAgregar.reset();
  document.getElementById("vista-previa").hidden = true;
  extrasElegidas = [];
  extrasColores = [];
  colorAnterior = "";
  formAgregar.elements.color_principal.value = "";
  formAgregar.querySelector('[data-foto="principal"]').hidden = true;
  dibujarExtrasPrevia();
  filasAgregarIniciales();
}

// Cancelar: limpia el formulario y lo cierra (si escribió algo, pregunta antes)
document.getElementById("cancelar-agregar").addEventListener("click", () => {
  const f = formAgregar.elements;
  const escribio = f.nombre.value || f.precio.value || f.foto.files.length || extrasElegidas.length || leerVariantes(formAgregar).length || f.descripcion.value;
  if (escribio && !confirm("¿Descartar este producto nuevo?")) return;
  limpiarAgregar();
  f.categoria_nueva.hidden = true;
  if (f.categoria_grupo) f.categoria_grupo.hidden = true;
  formAgregar.querySelector(".guardado").textContent = "";
  document.getElementById("dialogo-agregar").close();
});
document.getElementById("cerrar-categorias").addEventListener("click", () => {
  const sucio = document.getElementById("categorias-guardado").textContent.includes("sin guardar");
  if (sucio && !confirm("Tienes cambios sin guardar. ¿Cerrar sin guardarlos?")) return;
  if (sucio) { cargarCategorias().then(() => { dibujarCategorias(); document.getElementById("categorias-guardado").textContent = ""; }); }
  document.getElementById("caja-categorias").open = false;
});

formAgregar.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const f = formAgregar.elements;
  const mensaje = formAgregar.querySelector(".guardado");
  const boton = formAgregar.querySelector("button[type=submit]");
  const archivo = f.foto.files[0];

  const producto = {
    nombre: f.nombre.value.trim(),
    categoria: leerCategoria(f),
    precio: Number(f.precio.value),
    descripcion: f.descripcion.value.trim(),
    visible: f.visible.checked,
    destacado: f.destacado.checked,
    costo: f.costo.value === "" ? "" : Number(f.costo.value),
  };
  // Una fila por color (y talla). Ej. cartera: [Única·Beige·3, Única·Negro·2]
  const variantes = leerVariantes(formAgregar);
  const extras = [...extrasElegidas];
  const colorPrincipal = f.color_principal.value;

  if (!archivo) {
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = "Falta la foto principal";
    return;
  }
  if (!variantes.length) {
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = "Escribe al menos un color (y su stock)";
    return;
  }

  boton.disabled = true;
  mensaje.className = "guardado";

  // 1) Crear la fila
  await anotarCategoriaNueva(f);              // si escribió una categoría nueva, va a su grupo
  mensaje.textContent = "Creando producto…";
  formAgregar.dataset.intento = formAgregar.dataset.intento || codigoEnvio("P");
  const creado = await enviar({ accion: "crearProducto", intento: formAgregar.dataset.intento, producto, variantes });
  if (!creado.ok) return fallo(creado.error);

  // 2) Subir la foto con el nombre del id
  mensaje.textContent = `Subiendo foto de ${creado.id}…`;
  const subida = await subirFoto(archivo, creado.id);
  if (!subida.ok) return fallo(`${creado.id} se creó, pero la foto no subió: ${subida.error}. Cierra esta ventana, búscalo en la lista y ponle la foto ahí.`);

  // 2b) Las fotos extra (otros colores / ángulos)
  const urlsExtra = [];
  for (let i = 0; i < extras.length; i++) {
    mensaje.textContent = `Subiendo foto extra ${i + 1} de ${extras.length}…`;
    const otra = await subirFoto(extras[i], `${creado.id}-${Math.random().toString(36).slice(2, 7)}`);
    if (!otra.ok) return fallo(`${creado.id} se creó, pero una foto extra no subió: ${otra.error}. Cierra esta ventana, búscalo en la lista y agrégala ahí.`);
    urlsExtra.push(conColor(otra.url, extrasColores[i] || ""));
  }

  // 3) Guardar los links en la fila
  mensaje.textContent = "Guardando fotos…";
  const fotos = urlsExtra.join(", ");
  const fotoPrincipal = conColor(subida.url, colorPrincipal);
  const guardado = await enviar({ accion: "guardarProducto", id: creado.id, producto: { foto_url: fotoPrincipal, fotos } });
  if (!guardado.ok) return fallo(guardado.error);

  // ¡Listo! Lo sumamos a la lista y limpiamos el formulario
  productos.push({ ...producto, id: creado.id, precio_oferta: "", foto_url: fotoPrincipal, fotos, variantes });
  limpiarAgregar();
  document.getElementById("categoria-agregar").innerHTML = opcionesCategoria("");   // por si era una categoría nueva
  formAgregar.elements.categoria_nueva.hidden = true;
  boton.disabled = false;
  mensaje.className = "guardado guardado--ok";
  mensaje.textContent = `✓ ${creado.id} agregado. Ya está en el catálogo. Puedes seguir con otro o cerrar.`;
  pagina = Math.ceil(productos.length / POR_PAGINA);   // el nuevo quedó al final: vamos a la última página
  dibujarLista();

  function fallo(texto) {
    boton.disabled = false;
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = texto || "Algo falló. Intenta de nuevo.";
    if (creado && creado.ok) abrirPanel();   // recarga la lista por si quedó a medias
  }
});

// =====================================================================
// ===== INGRESO DE MERCADERÍA (solo administradora) =====
// Manzanita: el cuaderno de la puerta del almacén. Se busca la prenda, se anota
// cuántas LLEGARON de cada talla y color, y el Apps Script las suma al stock.
// Cada ingreso queda en la pestaña "Ingresos" de la hoja.
// =====================================================================
const dialogoIngreso = document.getElementById("dialogo-ingreso");
const dialogoAgregar = document.getElementById("dialogo-agregar");
const formIngreso = document.getElementById("form-ingreso");
let ingreso = null;                       // { id, producto } mientras se escribe

function filaIngresoHTML(v) {
  return v
    ? `<label class="ingreso-fila"><span>${esc(String(v.talla))}${v.color ? " · " + esc(String(v.color)) : ""} <small>hay ${Number(v.stock) || 0}</small></span>
        <input class="i-cantidad" data-talla="${esc(String(v.talla))}" data-color="${esc(String(v.color || ""))}" type="number" min="0" max="1000" step="1" inputmode="numeric" placeholder="0"></label>`
    : `<div class="variante ingreso-otra">
        <input class="i-talla" type="text" placeholder="Talla (vacío = Única)" aria-label="Talla">
        <input class="i-color" type="text" placeholder="Color" aria-label="Color">
        <input class="i-cantidad" type="number" min="0" max="1000" step="1" inputmode="numeric" placeholder="0" aria-label="Cuántas llegaron">
        <button type="button" class="variante__quitar" data-ingreso-quitar aria-label="Quitar">✕</button>
      </div>`;
}
function avisoIngreso(donde, texto, tipo = "") {
  const m = document.getElementById(donde);
  m.className = `guardado ${tipo ? `guardado--${tipo}` : ""}`;
  m.textContent = texto;
}
function dibujarListaIngreso() {
  const buscado = limpiar(document.getElementById("ingreso-buscar").value.trim());
  // Aquí salen TODAS, también las agotadas y las ocultas: justo esas se reponen
  const lista = productos.filter((p) => limpiar(`${p.nombre} ${p.id} ${p.categoria}`).includes(buscado)).slice(0, 30);
  document.getElementById("ingreso-lista").innerHTML = lista.map((p) => `
    <button type="button" class="elegir__item" data-ingreso-id="${esc(p.id)}">
      <span class="linea-foto__img" ${p.foto_url ? `style="background-image:url('${fotito(p.foto_url, 112)}')"` : ""}>${p.foto_url ? "" : ico("camara")}</span>
      <span class="elegir__texto"><b>${esc(p.nombre)}</b><small>${esc(p.id)} · ${stockDe(p)} en stock${p.visible ? "" : " · OCULTO"}</small></span>
    </button>`).join("") || `<p class="contador">No hay prendas que coincidan. Si es nueva, toca «Es un producto nuevo».</p>`;
}
function volverAlInicioIngreso() {
  ingreso = null;
  formIngreso.hidden = true;
  document.getElementById("ingreso-inicio").hidden = false;
  document.getElementById("ingreso-historial").open = false;
  document.getElementById("ingreso-buscar").value = "";
  dibujarListaIngreso();
  dialogoIngreso.scrollTop = 0;
}
const ingresoEscrito = () => ingreso && [...formIngreso.querySelectorAll("input")].some((i) => i.value.trim() !== "");
const dejarIngreso = () => !ingresoEscrito() || confirm("¿Descartar este ingreso? No se guardó.");
function cerrarIngreso() {
  if (dejarIngreso()) { ingreso = null; dialogoIngreso.close(); }
}

document.getElementById("abrir-ingreso").addEventListener("click", () => {
  if (!puedoSeguir()) return;              // al registrar se redibuja la lista de atrás
  avisoIngreso("ingreso-guardado", "");
  volverAlInicioIngreso();
  dialogoIngreso.showModal();
});
document.getElementById("ingreso-cerrar").addEventListener("click", cerrarIngreso);
dialogoIngreso.addEventListener("cancel", (evento) => { evento.preventDefault(); cerrarIngreso(); });
// (tocar fuera no la cierra: así no se pierde lo escrito)
document.getElementById("ingreso-buscar").addEventListener("input", dibujarListaIngreso);
document.getElementById("ingreso-volver").addEventListener("click", () => { if (dejarIngreso()) volverAlInicioIngreso(); });

// Producto nuevo: su propia ventana (el formulario de siempre)
document.getElementById("ingreso-nuevo").addEventListener("click", () => {
  dialogoIngreso.close();
  formAgregar.querySelector(".guardado").textContent = "";
  dialogoAgregar.showModal();
  dialogoAgregar.scrollTop = 0;
});
const cancelarAgregar = () => document.getElementById("cancelar-agregar").click();       // pregunta si hay algo escrito
document.getElementById("agregar-cerrar").addEventListener("click", cancelarAgregar);
dialogoAgregar.addEventListener("cancel", (evento) => {
  if (evento.target !== dialogoAgregar) return;         // "cancel" también sale al cerrar el cuadro de elegir foto
  evento.preventDefault();
  cancelarAgregar();
});

// Eligió la prenda → sus tallas y colores
document.getElementById("ingreso-lista").addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-ingreso-id]");
  if (!boton) return;
  const p = productos.find((x) => x.id === boton.dataset.ingresoId);
  // El código evita que se sume dos veces si se corta el internet y se vuelve a mandar
  ingreso = { id: codigoEnvio("I"), producto: p };
  formIngreso.reset();
  document.getElementById("ingreso-prenda").innerHTML = `<b>${esc(p.nombre)}</b> · ${esc(p.id)}`;
  document.getElementById("ingreso-filas").innerHTML = (p.variantes || []).map((v) => filaIngresoHTML(v)).join("") || filaIngresoHTML();
  formIngreso.elements.costo.placeholder = p.costo === "" || p.costo === undefined ? "Sin costo" : Number(p.costo).toFixed(2);
  avisoIngreso("ingreso-error", "");
  document.getElementById("ingreso-inicio").hidden = true;
  formIngreso.hidden = false;
  dialogoIngreso.scrollTop = 0;
});
document.getElementById("ingreso-mas").addEventListener("click", () => {
  document.getElementById("ingreso-filas").insertAdjacentHTML("beforeend", filaIngresoHTML());
  document.querySelector("#ingreso-filas .ingreso-otra:last-child .i-talla").focus();
});
document.getElementById("ingreso-filas").addEventListener("click", (evento) => {
  if (evento.target.closest("[data-ingreso-quitar]")) evento.target.closest(".ingreso-otra").remove();
});

formIngreso.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const error = (texto) => avisoIngreso("ingreso-error", texto, "error");
  const items = [];
  let incompleta = false;
  formIngreso.querySelectorAll(".i-cantidad").forEach((c) => {
    const otra = c.closest(".ingreso-otra");
    const talla = otra ? otra.querySelector(".i-talla").value.trim() : c.dataset.talla;
    const color = otra ? otra.querySelector(".i-color").value.trim() : c.dataset.color;
    const cantidad = Number(c.value || 0);
    if (cantidad > 0 && otra && !talla && !color) incompleta = true;
    if (!cantidad && otra && (talla || color)) incompleta = true;
    if (cantidad > 0) items.push({ talla: talla || "Única", color, cantidad });
  });
  if (incompleta) return error("Completa la talla o color que agregaste (y cuántas llegaron), o quítala con ✕.");
  if (!items.length) return error("Escribe cuántas llegaron en al menos una talla.");

  const boton = formIngreso.querySelector("button[type=submit]");
  const { id, producto } = ingreso;
  const costo = formIngreso.elements.costo.value;
  boton.disabled = true;
  avisoIngreso("ingreso-error", "Registrando…");
  const r = await enviar({ accion: "ingresarMercaderia",
    ingreso: { ingreso_id: id, producto_id: producto.id, items, costo: costo === "" ? "" : Number(costo), nota: formIngreso.elements.nota.value.trim() } });
  boton.disabled = false;
  if (!r.ok) {
    return error(r.error === "Acción desconocida"
      ? "Falta pegar el Codigo.gs nuevo en Apps Script y publicar una Nueva versión."
      : r.error || "No se pudo registrar.");
  }
  const p = productos.find((x) => x.id === producto.id);
  if (p) { p.variantes = r.variantes; if (costo !== "") p.costo = Number(costo); }
  dibujarLista();
  dibujarPromos();
  const total = items.reduce((s, i) => s + i.cantidad, 0);
  volverAlInicioIngreso();
  avisoIngreso("ingreso-guardado", `✓ ${producto.nombre}: ${total === 1 ? "entró 1 prenda" : `entraron ${total} prendas`}. Ahora hay ${stockDe({ variantes: r.variantes })} en stock.`, "ok");
});

// "Últimos ingresos": se pide recién cuando lo abren
document.getElementById("ingreso-historial").addEventListener("toggle", async (evento) => {
  if (!evento.target.open) return;
  const ul = document.getElementById("ingreso-ultimos");
  ul.innerHTML = `<li><span>Cargando…</span></li>`;
  const r = await enviar({ accion: "listarIngresos" });
  ul.innerHTML = !r.ok ? `<li><span>No se pudieron leer.</span></li>`
    : r.ingresos.map((x) => `<li><span>${esc(x.producto)} · ${esc(x.talla)}${x.color ? " · " + esc(x.color) : ""}
        <small class="caja__detalle">${diaCorto(diaPeru(x.fecha))} · ${esc(x.tipo)}${x.nota ? " · " + esc(x.nota) : ""}</small></span><b>+${Number(x.cantidad)}</b></li>`).join("")
      || `<li><span>Todavía no hay ingresos.</span></li>`;
});

// ===== Subir una foto a Cloudinary (la usan "Agregar" y "Cambiar foto") =====
async function subirFoto(archivo, id) {
  // a) Pedimos el ticket sellado al Apps Script (pide la clave)
  const ticket = await enviar({ accion: "firmarSubida", id, carpeta: CONFIG.cloudinary.carpeta });
  if (!ticket.ok) return { ok: false, error: ticket.error };

  // b) Achicamos la foto: las del celular pesan 3-8 MB, con datos móviles demora
  const foto = await achicarFoto(archivo, 1600);

  // c) Armamos el "paquete" y lo mandamos directo a Cloudinary
  const paquete = new FormData();
  paquete.append("file", foto);
  ["api_key", "timestamp", "signature", "folder", "public_id", "invalidate"]
    .forEach((campo) => paquete.append(campo, ticket[campo]));

  try {
    const r = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
      method: "POST",
      body: paquete,
    });
    const datos = await r.json();
    if (datos.error) return { ok: false, error: datos.error.message };
    return { ok: true, url: datos.secure_url };
  } catch (error) {
    return { ok: false, error: "Sin conexión al subir la foto" };
  }
}

// Dibuja la foto en un "lienzo" (canvas) más chico y la guarda como JPG liviano
async function achicarFoto(archivo, ladoMax) {
  try {
    const imagen = await createImageBitmap(archivo);
    const escala = Math.min(1, ladoMax / Math.max(imagen.width, imagen.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(imagen.width * escala);
    lienzo.height = Math.round(imagen.height * escala);
    lienzo.getContext("2d").drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    return await new Promise((listo) => lienzo.toBlob(listo, "image/jpeg", 0.85));
  } catch (error) {
    return archivo;   // si el navegador no puede achicarla, se sube tal cual
  }
}

// =====================================================================
// ===== PARTE 4: INSTALAR EL PANEL COMO APP (PWA) =====
// =====================================================================

// 1. Registrar al "ayudante" (service worker). Si el navegador no lo
//    conoce, no pasa nada: el panel funciona igual en la web.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}

// 2. Botón "Instalar": Chrome avisa con "beforeinstallprompt" cuando se puede.
//    Guardamos ese aviso y lo usamos cuando la dueña toca el botón.
let avisoInstalar = null;
const botonInstalar = document.getElementById("instalar");

window.addEventListener("beforeinstallprompt", (evento) => {
  evento.preventDefault();          // que no salga el cartel automático
  avisoInstalar = evento;
  botonInstalar.hidden = false;
});

botonInstalar.addEventListener("click", async () => {
  if (!avisoInstalar) return;
  avisoInstalar.prompt();           // ahora sí, mostramos la ventanita de instalar
  await avisoInstalar.userChoice;
  avisoInstalar = null;
  botonInstalar.hidden = true;
});

// 3. Ya instalada, escondemos el botón
window.addEventListener("appinstalled", () => {
  botonInstalar.hidden = true;
});

// =====================================================================
// ===== PEDIDOS (mini-CRM) =====
// Cada vez que una clienta toca "Pedir por WhatsApp" en el catálogo,
// el script anota una fila en la pestaña "Pedidos" con estado "Nuevo".
// Aquí la dueña lo sigue: Nuevo → Pagado → Entregado (o Cancelado).
// =====================================================================
const ESTADOS = ["Nuevo", "Separado", "Pagado", "Entregado", "Cancelado"];

// Los estados que puede elegir cada quien. La vendedora solo va hacia adelante:
// cancelar o devolver plata es de la administradora (el Apps Script también lo revisa).
function estadosPara(p) {
  if (esAdmin()) return ESTADOS;
  if (p.estado === "Cancelado") return ["Cancelado"];
  return ESTADOS.slice(ESTADOS.indexOf(p.estado)).filter((e) => e !== "Cancelado");
}

// ===== SEPARADOS: ayudantes de fechas =====
// "2026-12-23" (lo que da <input type="date">) → fecha LOCAL de Lima.
// Ojo: new Date("2026-12-23") la toma como hora de Londres y en Lima sale el 22.
// ¿Es un cancelado de antes de hoy? (los viejos sin fecha_cancelado usan la fecha del pedido)
function canceladoDeOtroDia(p) {
  if (p.estado !== "Cancelado") return false;
  const cuando = new Date(p.fecha_cancelado || p.fecha);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  return cuando < hoy;
}

function aFecha(valor) {
  if (!valor) return null;
  const m = String(valor).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(valor);
}
// fecha → "2026-12-23" (para el value del <input type="date">)
function aTextoFecha(fecha) {
  const dos = (n) => String(n).padStart(2, "0");
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}
// ¿Cuántos días faltan? (negativo = ya venció)
function diasHasta(fecha) {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  return Math.round((fecha - hoy) / 864e5);
}
// Lo que falta pagar y cómo va el plazo de un separado
function infoSeparado(p) {
  const adelanto = Number(p.adelanto) || 0;
  const saldo = Math.max(0, p.total - adelanto);
  const limite = aFecha(p.fecha_limite);
  const dias = limite ? diasHasta(limite) : null;
  const cuando = limite ? limite.toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" }) : "";
  const plazo = dias === null ? "sin fecha límite"
    : dias < 0 ? `⏰ venció hace ${-dias} día${dias === -1 ? "" : "s"}`
    : dias === 0 ? "⏰ vence HOY"
    : `vence ${cuando} (${dias} día${dias === 1 ? "" : "s"})`;
  return { adelanto, saldo, limite, dias, cuando, plazo, vencido: dias !== null && dias < 0 };
}
let pedidos = [];
let filasPedidos = [];
let cobros = [];             // pestaña "Cobros": una fila por cada pago (o devolución)
let cambiosPedidos = [];     // pestaña "Cambios": quién cambió qué (solo le llega a la dueña)
let hayCobros = true;        // false = el Apps Script publicado todavía es el viejo
let estadoElegido = "Todos";

// esc = "ponerle guantes" al texto: los pedidos vienen de internet,
// así que < y > se muestran como letras y no como código.
function esc(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function cargarPedidos() {
  const r = await enviar({ accion: "listarPedidos" });
  if (!r.ok) {
    errorPedidos = r.error || "No se pudieron traer los pedidos.";
    document.getElementById("estado-pedidos").textContent = errorPedidos;
    dibujarInicio();
    return;
  }
  tomarPedidos(r);
}

// Después de guardar, la misma respuesta ya trae los pedidos al día: no hace falta
// ir otra vez a la hoja (cada viaje son ~2 segundos). Si no los trae, se piden.
function ponerAlDia(r) {
  if (!Array.isArray(r.pedidos)) return cargarPedidos();
  tomarPedidos(r);
}

function tomarPedidos(r) {
  // En la hoja hay UNA FILA POR PRENDA. Aquí juntamos las filas que tienen
  // el mismo pedido_id en una sola "boleta" con sus líneas.
  filasPedidos = r.pedidos;                    // las filas sueltas: las usa el reporte de Ventas
  cobros = r.cobros || [];
  hayCobros = Array.isArray(r.cobros);
  cambiosPedidos = r.cambios || [];
  visitas = Array.isArray(r.visitas) ? r.visitas : null;
  cerrados = r.cerrados || [];
  const boletas = {};
  r.pedidos.forEach((fila) => {
    // (adelanto y fecha_limite van iguales en todas las filas: tomamos los de la primera)
  const b = boletas[fila.pedido_id] ||= { ...fila, lineas: [], total: 0 };
    const cantidad = Number(fila.cantidad) || 1;
    b.lineas.push({ ...fila, cantidad });
    b.total += Number(fila.precio || 0) * cantidad;
  });
  // sort: el más nuevo arriba (como los chats de WhatsApp)
  pedidos = Object.values(boletas).sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  dibujarPedidos();
  dibujarVisitas();
  pedidosListos = true;
  dibujarTablero();     // "Dormidas" depende de cuándo se vendió cada prenda
}

// ----- La ventana de cada pedido -----
// Ya cobrado: se abre su comprobante (WhatsApp, PDF, imprimir, anular) y desde ahí se
// puede pasar al pedido. Nuevo, Separado o Cancelado: de frente al pedido, para atenderlo.
let linkAbierto = "";
const ventanaDe = (id) => document.querySelector(`#lista-pedidos form[data-pedido="${id}"]`)?.closest("dialog");
const ultimoCobro = (id) => cobros.filter((c) => c.pedido_id === id && Number(c.monto) > 0)
  .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))[0];
function tocarPedido(id) {
  const p = pedidos.find((x) => x.pedido_id === id), cobro = ultimoCobro(id);
  if (p && cobro && ["Pagado", "Entregado"].includes(p.estado)) abrirCobro(cobro.cobro_id);
  else abrirPedido(id);
}
function abrirPedido(id) {
  if (vistaActual !== "pedidos" || !ventanaDe(id)) {     // viene de otra pantalla, o un filtro lo esconde
    if (!puedoSeguir()) return;
    soltarPedidoDelLink();
    estadoElegido = "Todos";
    document.getElementById("buscador-pedidos").value = "";
    mostrarVista("pedidos");
    dibujarPedidos();
  }
  const ventana = ventanaDe(id);
  if (ventana && !ventana.open) { ventana.showModal(); ventana.scrollTop = 0; }
}
function cerrarPedido(ventana) {
  const form = ventana.querySelector("form");
  const aMedias = form.dataset.sucio || (edicion && edicion.pedido_id === form.dataset.pedido);
  if (aMedias && !confirm("Tienes cambios sin guardar. ¿Cerrar sin guardarlos?")) return;
  ventana.close();
  edicion = null;
  dibujarPedidos();                                      // queda como está en la hoja
}
document.getElementById("lista-pedidos").addEventListener("click", (evento) => {
  const abrir = evento.target.closest("[data-abrir-pedido]");
  if (abrir) return tocarPedido(abrir.dataset.abrirPedido);
  if (evento.target.closest("[data-cerrar-pedido]")) cerrarPedido(evento.target.closest("dialog"));
});
// Tecla Esc ("cancel" no sube solo a los padres: por eso el true)
document.getElementById("lista-pedidos").addEventListener("cancel", (evento) => {
  if (!evento.target.matches(".pedido__ventana")) return;
  evento.preventDefault();
  cerrarPedido(evento.target);
}, true);
// Al guardar, la lista se dibuja de nuevo (y la ventana se cierra): el aviso va arriba de la lista
function avisoPedidos(texto) {
  document.getElementById("estado-pedidos").innerHTML = `<b class="texto-gana">${esc(texto)}</b>`;
}

function dibujarPedidos() {
  // 1. Cuántos "Nuevo" hay (el globito del menú lo pone js/menu.js)
  const nuevos = pedidos.filter((p) => p.estado === "Nuevo").length;
  const ocultos = pedidos.filter(canceladoDeOtroDia).length;

  // 2. Resumen: nuevos, por entregar y lo vendido este mes (reduce = ir sumando)
  const hoy = new Date();
  const delMes = (p) => {
    const f = new Date(p.fecha);
    return f.getMonth() === hoy.getMonth() && f.getFullYear() === hoy.getFullYear();
  };
  const vendido = pedidos
    .filter((p) => (p.estado === "Pagado" || p.estado === "Entregado") && delMes(p))
    .reduce((suma, p) => suma + p.total, 0);
  // Separados: cuánto falta cobrar y cuántos ya vencieron
  const separados = pedidos.filter((p) => p.estado === "Separado").map(infoSeparado);
  const porCobrar = separados.reduce((s, x) => s + x.saldo, 0);
  const vencidos = separados.filter((x) => x.vencido).length;
  document.getElementById("resumen-pedidos").innerHTML = [
    ["estrella", nuevos, "Nuevos por atender", ""],
    ["reloj", separados.length, "Separados", `S/ ${porCobrar.toFixed(2)} por cobrar${vencidos ? ` · ${vencidos} vencido${vencidos === 1 ? "" : "s"}` : ""}`],
    ["caja", pedidos.filter((p) => p.estado === "Pagado").length, "Pagados por entregar", ""],
    ["moneda", `S/ ${vendido.toFixed(2)}`, "Vendido este mes", ""],
  ].filter(([, , texto]) => esAdmin() || texto !== "Vendido este mes")   // lo del mes: solo la dueña
   .map(([icono, numero, texto, extra]) => `
    <div class="tablero__item tablero__item--fijo">
      <span class="tablero__numero">${icoBurbuja(icono)} ${numero}</span>
      <span class="tablero__texto">${texto}</span>
      ${extra ? `<span class="tablero__extra">${extra}</span>` : ""}
    </div>`).join("");

  // 3. Chips de estado con su contador
  document.getElementById("estados").innerHTML = ["Todos", ...ESTADOS].map((e) => {
    const cuantos = e === "Todos" ? pedidos.length - ocultos : pedidos.filter((p) => p.estado === e).length;
    return `<button class="chip ${e === estadoElegido ? "chip--activo" : ""}" type="button" data-estado="${e}">${e} (${cuantos})</button>`;
  }).join("");

  // 4. La lista: dos coladores (estado y buscador) y la fotocopiadora
  const buscado = limpiar(document.getElementById("buscador-pedidos").value.trim());
  const lista = pedidoDelLink ? pedidos.filter((p) => p.pedido_id === pedidoDelLink) : pedidos
    // En "Todos", un cancelado se ve solo el día que se canceló; al día siguiente
    // se va de la lista (sigue en la hoja y en el chip "Cancelado", como historial)
    .filter((p) => estadoElegido === "Todos" ? !canceladoDeOtroDia(p) : p.estado === estadoElegido)
    .filter((p) => limpiar(`${p.pedido_id} ${p.lineas.map((l) => l.producto + " " + nombreVendido(l)).join(" ")} ${p.cliente} ${p.celular}`).includes(buscado));

  document.getElementById("estado-pedidos").textContent = pedidos.length
    ? `${lista.length} pedido${lista.length === 1 ? "" : "s"} · toca uno para atenderlo`
    : "Todavía no hay pedidos. Aparecen aquí cuando una clienta toca \"Pedir por WhatsApp\".";
  if (pedidoDelLink) {
    document.getElementById("estado-pedidos").innerHTML = `${lista.length ? `Pedido ${esc(pedidoDelLink)}`
      : `No encontramos el pedido ${esc(pedidoDelLink)}. Si lo acaban de enviar, toca «Actualizar pedidos» en un momento`} · <button type="button" id="ver-todos-pedidos" class="enlace-btn">Ver todos los pedidos</button>`;
  }
  // Con un pedido abierto no se toca la lista (se cerraría su ventana): se redibuja al cerrarla
  if (document.querySelector(".pedido__ventana[open]")) return;
  document.getElementById("lista-pedidos").innerHTML = lista.map(pedidoHTML).join("");
  // Vino por el link: su ventana se abre sola, una vez
  if (pedidoDelLink && lista.length && linkAbierto !== pedidoDelLink && vistaActual === "pedidos") {
    linkAbierto = pedidoDelLink;
    tocarPedido(pedidoDelLink);
  }
}

// =====================================================================
// ===== VISITAS AGENDADAS =====
// La clienta agenda desde el catálogo (js/visitas.js) y llega junto con los pedidos.
// "Canceló" (avisó que ya no viene) se puede marcar siempre; "Llegó" y "No llegó", desde ese día.
// =====================================================================
let cerrados = [];           // días que la tienda no abre ("2027-01-01")
let visitas = [];            // null = el Apps Script publicado todavía es el viejo
const horaVisita = (h) => new Date(`2000-01-01T${h}:00`).toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit", hour12: true });

function visitaHTML(v, hoy) {
  const botones = v.estado !== "Pendiente"
    ? `<span class="visita-fila__estado">${esc(v.estado)}</span><button type="button" class="enlace-btn" data-visita="${esc(v.visita_id)}" data-pone="Pendiente">Cambiar</button>`
    : (v.dia <= hoy ? ["Llegó", "No llegó", "Canceló"] : ["Canceló"]).map((e) => `<button type="button" class="chip" data-visita="${esc(v.visita_id)}" data-pone="${e}">${e}</button>`).join("");
  return `<li class="visita-fila"><span><b>${esc(v.nombre)} ${esc(v.apellido)}</b><small>${v.estado === "Pendiente" ? "" : esc(diaCorto(v.dia)) + " · "}${esc(horaVisita(v.hora))}</small></span>
    <span class="visita-fila__botones">${botones}</span></li>`;
}

const diaLargo = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });

function dibujarCerrados() {
  const dias = cerrados.filter((d) => d >= diaPeru()).sort();       // los que ya pasaron no hacen falta
  document.getElementById("cerrados-cuenta").textContent = dias.length ? `${dias.length} ${dias.length === 1 ? "día" : "días"}` : "";
  document.getElementById("form-cerrado").elements.dia.min = diaPeru();
  document.getElementById("lista-cerrados").innerHTML = dias.map((d) => `
    <li class="visita-fila"><span>${esc(diaLargo(d))}</span><span class="visita-fila__botones"><button type="button" class="enlace-btn" data-abrir-dia="${esc(d)}">Quitar</button></span></li>`).join("");
}

async function guardarCerrado(dia, cerrado) {
  const aviso = document.getElementById("cerrados-guardado");
  const botones = document.querySelectorAll("#caja-cerrados button");
  botones.forEach((b) => { b.disabled = true; });          // un toque a la vez
  aviso.className = "guardado";
  aviso.textContent = "Guardando…";
  const r = await enviar({ accion: "guardarCerrado", dia, cerrado });
  botones.forEach((b) => { b.disabled = false; });
  aviso.className = `guardado guardado--${r.ok ? "ok" : "error"}`;
  if (!r.ok) {
    aviso.textContent = r.error === "Acción desconocida" ? "Falta publicar la versión nueva del Apps Script." : r.error || "No se pudo guardar.";
    return;
  }
  cerrados = r.cerrados;
  dibujarCerrados();
  // Si alguien ya había agendado ese día, hay que avisarle
  const agendadas = cerrado ? (visitas || []).filter((v) => v.dia === dia && v.estado === "Pendiente").length : 0;
  aviso.textContent = agendadas ? `✓ Guardado. Ojo: ya hay ${agendadas} visita${agendadas === 1 ? "" : "s"} agendada${agendadas === 1 ? "" : "s"} ese día. Avísales por WhatsApp.` : "✓ Guardado.";
}
document.getElementById("form-cerrado").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  await guardarCerrado(evento.target.elements.dia.value, true);
  evento.target.reset();
});
document.getElementById("lista-cerrados").addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-abrir-dia]");
  if (boton) guardarCerrado(boton.dataset.abrirDia, false);
});

function dibujarVisitas() {
  dibujarCerrados();
  const caja = document.getElementById("lista-visitas");
  const cuenta = document.getElementById("visitas-cuenta");
  if (!visitas) {
    cuenta.textContent = "";
    caja.innerHTML = `<p class="pedido__ayuda">Falta publicar la versión nueva del Apps Script para ver las visitas.</p>`;
    return;
  }
  const hoy = diaPeru();
  const cuando = (v) => `${v.dia} ${v.hora}`;
  const pendientes = visitas.filter((v) => v.estado === "Pendiente").sort((a, b) => cuando(a).localeCompare(cuando(b)));
  const marcadas = visitas.filter((v) => v.estado !== "Pendiente").sort((a, b) => cuando(b).localeCompare(cuando(a)));
  const deHoy = pendientes.filter((v) => v.dia === hoy).length;
  const sinMarcar = pendientes.filter((v) => v.dia < hoy).length;
  cuenta.textContent = [deHoy && `${deHoy} hoy`, sinMarcar && `${sinMarcar} sin marcar`].filter((x) => x).join(" · ")
    || (pendientes.length ? `${pendientes.length} por venir` : "");

  // Un título por día: "Hoy", "mié, 30 dic"...
  const dias = sinRepetir(pendientes.map((v) => v.dia));
  const historialAbierto = caja.querySelector("details")?.open;
  const resumen = [["Llegó", "llegó", "llegaron"], ["No llegó", "no llegó", "no llegaron"], ["Canceló", "canceló", "cancelaron"]]
    .map(([e, una, varias]) => [marcadas.filter((v) => v.estado === e).length, una, varias])
    .filter(([n]) => n).map(([n, una, varias]) => `${n} ${n === 1 ? una : varias}`).join(", ");
  caja.innerHTML = (dias.map((d) => `
    <p class="subtitulo">${d === hoy ? "Hoy" : esc(diaLargo(d))}${d < hoy ? " · falta marcar" : ""}</p>
    <ul class="visita-lista">${pendientes.filter((v) => v.dia === d).map((v) => visitaHTML(v, hoy)).join("")}</ul>`).join("")
    || `<p class="pedido__ayuda">No hay visitas pendientes. Aparecen aquí cuando una clienta toca "Agenda tu visita" en el catálogo.</p>`)
    + (marcadas.length ? `<details class="baja" ${historialAbierto ? "open" : ""}><summary>Ya marcadas: ${resumen}</summary>
      <ul class="visita-lista">${marcadas.slice(0, 50).map((v) => visitaHTML(v, hoy)).join("")}</ul></details>` : "");
}

document.getElementById("lista-visitas").addEventListener("click", async (evento) => {
  const boton = evento.target.closest("[data-visita]");
  if (!boton) return;
  const aviso = document.getElementById("visitas-guardado");
  const botones = document.querySelectorAll("#lista-visitas button");
  botones.forEach((b) => { b.disabled = true; });          // un toque a la vez
  aviso.className = "guardado";
  aviso.textContent = "Guardando…";
  const r = await enviar({ accion: "marcarVisita", visita_id: boton.dataset.visita, estado: boton.dataset.pone });
  if (r.ok) {
    const v = (visitas || []).find((x) => x.visita_id === boton.dataset.visita);
    if (v) v.estado = boton.dataset.pone;
    dibujarVisitas();
  } else botones.forEach((b) => { b.disabled = false; });
  aviso.className = `guardado guardado--${r.ok ? "ok" : "error"}`;
  aviso.textContent = r.ok ? "✓ Guardado."
    : /Estado inválido/.test(r.error) ? "Falta publicar la versión nueva del Apps Script." : r.error || "No se pudo guardar.";
});

// Miniatura cuadrada de Cloudinary (la misma receta que en la lista de productos)
function fotito(url, lado) {
  return String(url).trim().replace("/upload/", `/upload/f_auto,q_auto,c_fill,w_${lado},h_${lado}/`);
}

// La foto del color que pidió la clienta (el color va pegado al link: ...jpg#Negro).
// Si ese color no tiene foto propia, la principal.
function fotoDelColor(prod, color) {
  const fotos = [prod.foto_url, ...String(prod.fotos || "").split(",")].map((u) => String(u || "").trim()).filter((u) => u);
  return sinColor(fotos.find((u) => color && colorDeFoto(u) === String(color).trim()) || fotos[0] || "");
}

// Foto en grande, sin salir del pedido
const dialogoFoto = document.getElementById("dialogo-foto");
function abrirFotoGrande(evento) {
  const boton = evento.target.closest("[data-foto-grande]");
  if (!boton) return;
  const img = document.getElementById("foto-grande");
  img.src = boton.dataset.fotoGrande.replace("/upload/", "/upload/f_auto,q_auto,c_limit,w_1000,h_1000/");
  img.alt = document.getElementById("foto-texto-grande").textContent = boton.dataset.fotoTexto;
  dialogoFoto.showModal();
}
["lista-pedidos", "lista"].forEach((donde) => document.getElementById(donde).addEventListener("click", abrirFotoGrande));
dialogoFoto.addEventListener("click", () => dialogoFoto.close());       // un toque en cualquier lado la cierra
dialogoFoto.addEventListener("close", () => document.getElementById("foto-grande").removeAttribute("src"));

// ===== LINK DEL WHATSAPP: panel.html?pedido=S-K3J9Q =====
// La vendedora toca el link del mensaje y cae directo en ESE pedido, abierto y con sus fotos.
async function abrirPedidoDelLink() {
  await cargarPedidos();
  // Recién enviado puede tardar unos segundos en anotarse en la hoja: probamos 3 veces más
  for (let n = 0; n < 3 && pedidoDelLink && !pedidos.some((p) => p.pedido_id === pedidoDelLink); n++) {
    document.getElementById("estado-pedidos").textContent = `Buscando el pedido ${pedidoDelLink}…`;
    await new Promise((listo) => setTimeout(listo, 3000));
    if (pedidoDelLink) await cargarPedidos();
  }
}
function soltarPedidoDelLink() {
  if (!pedidoDelLink) return;
  pedidoDelLink = "";
  history.replaceState(null, "", location.pathname);      // si recarga, ya no vuelve a ese pedido
}
document.getElementById("estado-pedidos").addEventListener("click", (evento) => {
  if (evento.target.id !== "ver-todos-pedidos" || !puedoSeguir()) return;
  soltarPedidoDelLink();
  dibujarPedidos();
});

function pedidoHTML(p) {
  const fecha = new Date(p.fecha).toLocaleString("es-PE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  // Link para escribirle a la clienta (si tiene celular de 9 dígitos, le ponemos el +51)
  const numero = String(p.celular || "").replace(/\D/g, "");
  const sep = infoSeparado(p);
  const esSeparado = p.estado === "Separado";
  // Si está separado, el mensaje ya trae el recordatorio del saldo
  const textoWa = esSeparado
    ? `Hola${p.cliente ? " " + p.cliente : ""} 👋 Te escribimos de ${CONFIG.nombre}. Tu separado ${p.pedido_id} te espera` +
      `${sep.limite ? " hasta el " + sep.cuando : ""}. Adelanto: S/ ${sep.adelanto.toFixed(2)} · Saldo por pagar: S/ ${sep.saldo.toFixed(2)}.`
    : `Hola, te escribo de ${CONFIG.nombre} por tu pedido ${p.pedido_id}.`;
  const wa = numero ? `https://wa.me/${numero.length === 9 ? "51" + numero : numero}?text=${encodeURIComponent(textoWa)}` : "";
  // Valores por defecto al separar: la MITAD del total y 7 días de plazo
  const enUnaSemana = new Date(); enUnaSemana.setDate(enUnaSemana.getDate() + 7);
  const adelantoInicial = p.adelanto !== "" && p.adelanto !== undefined ? p.adelanto : (p.total / 2).toFixed(2);
  const limiteInicial = sep.limite ? aTextoFecha(sep.limite) : aTextoFecha(enUnaSemana);
  // Título: si es 1 prenda, su nombre; si son varias, "3 prendas"
  const prendas = p.lineas.reduce((s, l) => s + l.cantidad, 0);
  const l0 = p.lineas[0];
  const titulo = p.lineas.length === 1 && prendas === 1
    ? `${esc(nombreVendido(l0))} · ${esc(l0.talla)}${l0.color ? " · " + esc(l0.color) : ""}`
    : `${ico("carrito")} ${prendas} prendas`;
  // Si entró en una promo, cuánto se ahorró (lo que costaban sueltas − lo que paga)
  const ahorroPromo = p.lineas.filter((l) => l.promo_id)
    .reduce((s, l) => s + (Number(l.precio_antes) - Number(l.precio)) * l.cantidad, 0);
  // La "boleta": una línea por prenda
  //    con la FOTITO de cada prenda: la vendedora la reconoce de un vistazo
  //    (es la del color que pidió; al tocarla se ve grande)
  const boleta = p.lineas.map((l) => {
    const prod = productos.find((x) => x.id === l.producto_id);
    const url = prod ? fotoDelColor(prod, l.color) : "";
    return `
    <li class="linea-foto">
        <button type="button" class="linea-foto__img linea-foto__img--grande" ${url
          ? `data-foto-grande="${esc(url)}" data-foto-texto="${esc([l.producto, l.talla, l.color].filter((x) => x).join(" · "))}" style="background-image:url('${esc(fotito(url, 224))}')" aria-label="Ver grande la foto de ${esc(l.producto)}"`
          : `disabled aria-label="Sin foto"`}>${url ? "" : ico("camara")}</button>
        <span>${l.cantidad} × ${esc(nombreVendido(l))} · ${esc(l.talla)}${l.color ? " · " + esc(l.color) : ""}${l.promo ? `<small class="promo-mini">${esc(l.promo)}</small>` : ""}${notasLinea(l) ? `<small class="caja__detalle">${notasLinea(l)}</small>` : ""}</span>
        <b>S/ ${(Number(l.precio || 0) * l.cantidad).toFixed(2)}</b></li>`;
  }).join("");

  // Sus pagos, uno por uno (adelanto, saldo, devolución...)
  const suyos = cobros.filter((c) => c.pedido_id === p.pedido_id);
  const historia = cambiosPedidos.filter((c) => c.pedido_id === p.pedido_id);
  const cobrado = suyos.reduce((s, c) => s + Number(c.monto || 0), 0);

  return `
    <article class="item pedido pedido--${limpiar(p.estado)} ${esSeparado && sep.vencido ? "pedido--vencido" : ""}">
      <button type="button" class="pedido__abrir" data-abrir-pedido="${esc(p.pedido_id)}">
        <span class="pedido__estado">${esc(p.estado)}</span>
        <span class="item__texto">
          <p class="item__nombre">${titulo}</p>
          <p class="item__datos">${esc(p.pedido_id)} · ${fecha} · S/ ${p.total.toFixed(2)}${p.cliente ? " · " + esc(p.cliente) : ""}${p.origen === "Tienda" ? " · En tienda" : ""}${p.entrega ? " · " + esc(p.entrega) : ""}${p.comprobante ? " · " + esc(p.comprobante) : ""}${p.metodo_pago ? " · " + esc(p.metodo_pago) : ""}</p>
          ${esSeparado ? `<p class="item__datos pedido__saldo">Debe S/ ${sep.saldo.toFixed(2)} · ${sep.plazo}</p>` : ""}
        </span>
      </button>

      <!-- Se abre ENCIMA, en una ventana (antes se desplegaba hacia abajo) -->
      <dialog class="elegir ventana pedido__ventana" aria-label="Pedido ${esc(p.pedido_id)}">
      <div class="elegir__cabeza">
        <h3>Pedido ${esc(p.pedido_id)}</h3>
        <button type="button" class="elegir__cerrar" data-cerrar-pedido aria-label="Cerrar">✕</button>
      </div>
      <form class="editar" data-pedido="${esc(p.pedido_id)}">
        <!-- Editor de prendas: aparece al tocar "Cambiar prendas" (y esconde la boleta) -->
        <div class="prendas-editor" hidden></div>
        <ul class="boleta">${boleta}
          ${ahorroPromo > 0.001 ? `<li class="texto-gana"><span>Ahorro por la promo (ya descontado)</span><b>S/ ${ahorroPromo.toFixed(2)}</b></li>` : ""}
          <li class="boleta__total"><span>Total</span><b>S/ ${p.total.toFixed(2)}</b></li>
          ${esSeparado ? `
          <li><span>Adelanto</span><b>− S/ ${sep.adelanto.toFixed(2)}</b></li>
          <li class="boleta__total"><span>Saldo por pagar</span><b>S/ ${sep.saldo.toFixed(2)}</b></li>` : ""}
        </ul>
        ${suyos.length ? `<ul class="boleta">${suyos.map((c) => `<li><span>${new Date(c.fecha).toLocaleDateString("es-PE", { day: "numeric", month: "short" })} · ${esc(c.tipo)}${c.metodo_pago ? " · " + esc(c.metodo_pago) : ""}</span><b>S/ ${Number(c.monto).toFixed(2)}</b></li>`).join("")}</ul>` : ""}
        ${historia.length ? `<details class="historia"><summary>Historial de cambios (${historia.length})</summary><ul class="boleta">${historia.map((c) => `<li><span>${new Date(c.fecha).toLocaleString("es-PE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · <b>${esc(c.quien)}</b>
          <small class="caja__detalle">${esc(String(c.cambio).replace(/^'/, ""))}</small></span></li>`).join("")}</ul></details>` : ""}
        ${editable(p) ? `<button type="button" class="btn-texto btn-cambiar-prendas" data-ed="abrir">${ico("carrito")} Cambiar prendas</button>` : ""}
        <div class="campos">
          <label class="campo">Cómo pagó
            <select name="metodo_pago">${opcionesPago(p.metodo_pago)}</select>
          </label>
          <label class="campo">Estado
            <select name="estado">
              ${estadosPara(p).map((e) => `<option ${e === p.estado ? "selected" : ""}>${e}</option>`).join("")}
            </select>
          </label>
          <!-- Solo se ve cuando el estado es "Separado" -->
          <div class="campos campo--ancho separado-campos" ${p.estado === "Separado" ? "" : "hidden"}>
            <label class="campo">Adelanto (S/)
              <input name="adelanto" type="number" min="0" step="0.01" inputmode="decimal" value="${adelantoInicial}">
            </label>
            <label class="campo">Paga hasta
              <input name="fecha_limite" type="date" value="${limiteInicial}" ${!esAdmin() && esSeparado ? "readonly" : ""}>
            </label>
          </div>
          <!-- Solo se ve al cancelar un pedido que ya tenía plata cobrada -->
          <label class="campo campo--ancho devolver-campo" hidden>Ya había pagado S/ ${cobrado.toFixed(2)}. ¿Qué pasó con esa plata?
            <select name="devolver" data-cobrado="${cobrado > 0.001 && p.estado !== "Cancelado" ? 1 : ""}">
              <option value="">Elegir…</option>
              <option value="si">Se le devolvió a la clienta</option>
              <option value="no">Se quedó en la tienda</option>
            </select>
          </label>
          <label class="campo">Entrega
            <select name="entrega" ${!esAdmin() && ["Entregado", "Cancelado"].includes(p.estado) ? "disabled" : ""}>${["", "Recojo en tienda", "Delivery", "Envío nacional"].map((x) =>
              `<option value="${x}" ${x === String(p.entrega || "") ? "selected" : ""}>${x || "Sin anotar"}</option>`).join("")}</select>
          </label>
          <!-- La vendedora lo elige al cobrar un pedido web; ya anotado, solo lo cambia la administradora -->
          ${esAdmin() || !p.comprobante ? `
          <label class="campo">Comprobante
            <select name="comprobante">${["", "Boleta", "Nota de venta"].map((x) => `<option value="${x}" ${x === String(p.comprobante || "") ? "selected" : ""}>${x || "Sin anotar"}</option>`).join("")}</select>
          </label>` : ""}
          <label class="campo">Celular
            <input name="celular" type="tel" inputmode="tel" value="${esc(p.celular)}" placeholder="9 dígitos">
          </label>
          <label class="campo campo--ancho">Clienta
            <input name="cliente" type="text" value="${esc(p.cliente)}" placeholder="Nombre de la clienta">
          </label>
          <label class="campo campo--ancho">Notas
            <input name="notas" type="text" value="${esc(p.notas)}" placeholder="Ej: recoge el sábado, pagó por Yape">
          </label>
        </div>
        <p class="pedido__ayuda">Al marcar <b>Separado</b> o <b>Pagado</b> las prendas salen del stock (ya no se ofrecen a otra clienta). ${esAdmin() ? "Si lo <b>Cancelas</b>, vuelven." : "Para cancelar, devolver plata, cambiar prendas ya cobradas o corregir la forma de pago, avisa a la administradora. Un separado pide mínimo la mitad y se guarda hasta 7 días."} Al separar se propone la mitad del total y 7 días de plazo. Si la clienta da otro abono, escribe en Adelanto <b>todo lo que lleva pagado</b> y elige cómo pagó esta vez.</p>
        <div class="botones">
          <button class="btn-principal" type="submit">Guardar</button>
          ${wa ? `<a class="btn-secundario" href="${wa}" target="_blank" rel="noopener">${ico("chat")} ${esSeparado ? "Recordarle" : "Escribirle"}</a>` : ""}
        </div>
        <p class="guardado"></p>
      </form>
      </dialog>
    </article>`;
}

document.getElementById("estados").addEventListener("click", (evento) => {
  const chip = evento.target.closest("[data-estado]");
  if (!chip || !puedoSeguir()) return;
  estadoElegido = chip.dataset.estado;
  soltarPedidoDelLink();
  dibujarPedidos();
});
document.getElementById("buscador-pedidos").addEventListener("input", () => { soltarPedidoDelLink(); dibujarPedidos(); });
document.getElementById("recargar-pedidos").addEventListener("click", () => {
  if (puedoSeguir()) cargarPedidos();
});

// Guardar un pedido: mandamos solo lo que se puede cambiar
document.getElementById("lista-pedidos").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const form = evento.target;
  const f = form.elements;
  const mensaje = form.querySelector(".guardado");
  const boton = form.querySelector("button[type=submit]");
  const cambios = {
    estado: f.estado.value,
    cliente: f.cliente.value.trim(),
    celular: f.celular.value.trim(),
    notas: f.notas.value.trim(),
    metodo_pago: f.metodo_pago.value,
    ...(f.comprobante ? { comprobante: f.comprobante.value } : {}),
    ...(f.entrega.disabled ? {} : { entrega: f.entrega.value }),
  };
  if (cambios.estado === "Separado") {
    cambios.adelanto = Number(f.adelanto.value || 0);
    cambios.fecha_limite = f.fecha_limite.value;          // "2026-12-23"
    const total = pedidos.find((p) => p.pedido_id === form.dataset.pedido).total;
    if (cambios.adelanto > total) {
      mensaje.className = "guardado guardado--error";
      mensaje.textContent = "El adelanto no puede ser mayor que el total.";
      return;
    }
  }

  // Cancelar algo ya cobrado: hay que decir qué pasó con la plata
  const preguntaPlata = cambios.estado === "Cancelado" && f.devolver.dataset.cobrado;
  const cobraAlgo = ["Pagado", "Entregado"].includes(cambios.estado) || (cambios.estado === "Separado" && cambios.adelanto > 0);
  const falta = preguntaPlata && !f.devolver.value ? "Elige qué pasó con la plata que ya había pagado."
    : cobraAlgo && !cambios.metodo_pago ? "Elige cómo pagó." : "";
  if (falta) {
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = falta;
    return;
  }

  boton.disabled = true;
  mensaje.className = "guardado";
  mensaje.textContent = "Guardando…";
  const r = await enviar({ accion: "actualizarPedido", pedido_id: form.dataset.pedido, cambios, devolver: !(preguntaPlata && f.devolver.value === "no") });
  boton.disabled = false;

  if (!r.ok) {
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = r.error || "No se pudo guardar.";
    return;
  }
  form.closest("dialog").close();
  await ponerAlDia(r);
  avisoPedidos(`✓ Pedido ${form.dataset.pedido} guardado.`);
  // Si cambió el stock: refrescamos los productos por detrás (conservando su costo)
  if (cambios.estado !== "Nuevo") refrescarProductos().catch(() => {});
});

// Trae otra vez los productos (para ver el stock nuevo), conservando su costo
function refrescarProductos() {
  return fetch(URL_API).then((x) => x.json()).then((lista) => {
    lista.forEach((n) => { n.costo = (productos.find((v) => v.id === n.id) || {}).costo ?? ""; });
    productos = lista;
    dibujarLista();
    dibujarPromos();                      // el aviso de "no alcanza para 3" depende del stock
  });
}

// Al cambiar el estado a "Separado" aparecen los campos de adelanto y fecha
document.getElementById("lista-pedidos").addEventListener("change", (evento) => {
  if (evento.target.name !== "estado") return;
  const form = evento.target.closest("form");
  const estado = evento.target.value;
  form.querySelector(".separado-campos").hidden = estado !== "Separado";
  // Al cobrar se propone boleta (se puede cambiar a nota de venta)
  const comprobante = form.elements.comprobante;
  if (comprobante && !comprobante.value && ["Separado", "Pagado", "Entregado"].includes(estado)) comprobante.value = "Boleta";
  form.querySelector(".devolver-campo").hidden = !(estado === "Cancelado" && form.elements.devolver.dataset.cobrado);
  // Termina de pagar un separado: el saldo puede venir por otra vía, así que se vuelve a elegir
  const p = pedidos.find((x) => x.pedido_id === form.dataset.pedido);
  if (p.estado === "Separado") form.elements.metodo_pago.value = estado === "Pagado" || estado === "Entregado" ? "" : p.metodo_pago;
});

// =====================================================================
// ===== CAMBIOS SIN GUARDAR =====
// Manzanita: es como escribir en una hoja y no grabar el archivo de Word.
// Apenas la dueña toca algo, le ponemos un "post-it" al formulario
// (data-sucio). Si quiere irse a otra página, filtrar o cerrar el panel
// con un post-it pegado, le preguntamos antes. Al Guardar, el formulario
// se vuelve a dibujar limpio y el post-it desaparece solo.
// =====================================================================
function marcarSucio(elemento) {
  if (elemento.closest(".baja")) return;              // dar de baja se guarda aparte, al toque
  const form = elemento.closest("form.editar");
  if (!form || form.dataset.sucio) return;           // ya estaba marcado
  form.dataset.sucio = "1";
  form.closest(".item").classList.add("item--sucio");
  const mensaje = form.querySelector(".guardado");
  mensaje.className = "guardado guardado--aviso";
  mensaje.textContent = "● Tienes cambios sin guardar";
}

// Cualquier cosa que escriba (input) o elija (change) dentro de las listas
["input", "change"].forEach((tipo) => {
  document.getElementById("lista").addEventListener(tipo, (e) => marcarSucio(e.target));
  document.getElementById("lista-pedidos").addEventListener(tipo, (e) => marcarSucio(e.target));
});

function haySinGuardar() {
  return document.querySelector("#lista form[data-sucio], #lista-pedidos form[data-sucio]") !== null;
}

// true = puede seguir (no hay nada pendiente, o aceptó perder los cambios)
function puedoSeguir() {
  return !haySinGuardar() || confirm("Tienes cambios sin guardar. ¿Seguir sin guardarlos?");
}

// Si cierra la pestaña o la app con cambios pendientes, el navegador pregunta
window.addEventListener("beforeunload", (evento) => {
  if (haySinGuardar()) evento.preventDefault();
});

// "Ganas S/ 24.00 por prenda (49%)" debajo del costo
function gananciaTexto(p) {
  if (p.costo === "" || p.costo === undefined || p.costo === null) return "Pon el costo para ver tu ganancia";
  const oferta = p.precio_oferta === "" || p.precio_oferta === undefined ? NaN : Number(p.precio_oferta);
  const precio = Number(p.precio);
  const venta = oferta < precio ? oferta : precio;
  const gana = venta - Number(p.costo);
  if (!(venta > 0)) return "";
  // Liquidación: vender por debajo del costo es pérdida (a veces conviene, pero que se vea)
  if (gana < 0) return `⚠️ Con este precio pierdes S/ ${Math.abs(gana).toFixed(2)} por prenda, pero recuperas S/ ${venta.toFixed(2)} que estaban guardados en ropa`;
  return `Ganas S/ ${gana.toFixed(2)} por prenda (${Math.round((gana / venta) * 100)}%)`;
}

// Al elegir Preventa se propone una semana (se puede cambiar)
document.getElementById("lista").addEventListener("change", (evento) => {
  if (evento.target.name !== "tipo_oferta" || evento.target.value !== "preventa") return;
  const hasta = evento.target.form.elements.oferta_hasta;
  if (!hasta.value) hasta.value = diaPeru(Date.now() + 7 * 24 * 60 * 60 * 1000);
});

// El aviso de ganancia/pérdida se recalcula mientras escribe precio, oferta o costo
document.getElementById("lista").addEventListener("input", (evento) => {
  if (!["precio", "precio_oferta", "costo"].includes(evento.target.name)) return;
  const f = evento.target.form.elements;
  const hint = evento.target.form.querySelector(".ganancia-hint");
  if (!hint) return;                     // el ayudante no ve la ganancia
  hint.textContent = gananciaTexto({ precio: f.precio.value, precio_oferta: f.precio_oferta.value, costo: f.costo.value });
  hint.classList.toggle("ganancia-hint--pierde", hint.textContent.startsWith("⚠️"));
});

// =====================================================================
// ===== VENTAS: cuánto se vendió y cuánto se ganó =====
// Receta:
//  1. Ingredientes: las filas de Pedidos en estado Pagado o Entregado
//     (una fila = una prenda × cantidad). Su fecha es la del PAGO.
//  2. Un "periodo" es un rango de fechas [desde, hasta): hoy, esta semana, este mes.
//  3. Colador (filter) por periodo → sumar (reduce) venta, costo y ganancia.
//  4. Lo mismo con el periodo anterior, para comparar (↑ o ↓).
// Ganancia = lo que pagaron − lo que te costó (sin gastos como pasajes o alquiler).
// =====================================================================
let periodoElegido = "semana";
let atrasElegido = 0;        // 0 = el actual, 1 = el anterior (ayer, la semana pasada...), 2 = el de antes

// Bajas (pestaña "Bajas"): se leen una vez y se guardan aquí. null = volver a leer
let bajas = null;
async function cargarBajas() {
  if (bajas) return;
  const r = await enviar({ accion: "listarBajas" });
  bajas = r.ok ? r.bajas : [];
}
function bajasDe([desde, hasta]) {
  return (bajas || [])
    .map((b) => ({ ...b, cantidad: Number(b.cantidad) || 1, cuando: new Date(b.fecha),
      perdida: b.costo === "" || b.costo === undefined ? 0 : Number(b.costo) * (Number(b.cantidad) || 1),
      sinCosto: b.costo === "" || b.costo === undefined }))
    .filter((b) => b.cuando >= desde && b.cuando < hasta);
}

// Mercadería en tienda: lo que costó todo lo que queda en los colgadores
function mercaderia() {
  let plata = 0, prendas = 0, sinCosto = 0;
  productos.forEach((p) => {
    const stock = stockDe(p);
    if (!stock) return;
    prendas += stock;
    if (p.costo === "" || p.costo === undefined || p.costo === null) sinCosto += stock;
    else plata += Number(p.costo) * stock;
  });
  return { soles: plata, prendas, sinCosto };
}

function rangoDe(periodo, atras = 0) {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  if (periodo === "hoy") {
    const desde = new Date(hoy); desde.setDate(desde.getDate() - atras);
    const hasta = new Date(desde); hasta.setDate(hasta.getDate() + 1);
    return [desde, hasta];
  }
  if (periodo === "semana") {                       // de lunes a domingo
    const desde = new Date(hoy);
    desde.setDate(desde.getDate() - ((desde.getDay() + 6) % 7) - 7 * atras);
    const hasta = new Date(desde); hasta.setDate(hasta.getDate() + 7);
    return [desde, hasta];
  }
  const desde = new Date(hoy.getFullYear(), hoy.getMonth() - atras, 1);    // mes
  return [desde, new Date(desde.getFullYear(), desde.getMonth() + 1, 1)];
}

const PERIODOS = {
  hoy:    { texto: "Hoy",         antes: "ayer",             previo: "el día anterior" },
  semana: { texto: "Esta semana", antes: "la semana pasada", previo: "la semana anterior" },
  mes:    { texto: "Este mes",    antes: "el mes pasado",    previo: "el mes anterior" },
};

// El nombre del periodo que se está mirando: "Esta semana", "21 dic – 27 dic", "noviembre de 2026"
function nombrePeriodo() {
  if (atrasElegido === 0) return PERIODOS[periodoElegido].texto;
  const [desde, hasta] = rangoDe(periodoElegido, atrasElegido);
  if (periodoElegido === "hoy") return desde.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });
  if (periodoElegido === "mes") return desde.toLocaleDateString("es-PE", { month: "long", year: "numeric" });
  const ultimo = new Date(hasta); ultimo.setDate(ultimo.getDate() - 1);
  const corto = (f) => f.toLocaleDateString("es-PE", { day: "numeric", month: "short" });
  return `${corto(desde)} – ${corto(ultimo)}`;
}

// Las ventas: una ficha por fila pagada, con sus números ya calculados
function ventasDe([desde, hasta]) {
  return filasPedidos
    .filter((f) => f.estado === "Pagado" || f.estado === "Entregado")
    .map((f) => {
      const cantidad = Number(f.cantidad) || 1;
      // Costo: el que quedó anotado en el pedido; si no hay, el de hoy del producto
      const producto = productos.find((p) => p.id === f.producto_id);
      const costoUnidad = f.costo !== "" && f.costo !== undefined ? f.costo : producto ? producto.costo : "";
      const tieneCosto = costoUnidad !== "" && costoUnidad !== undefined;
      const venta = Number(f.precio || 0) * cantidad;
      const costo = tieneCosto ? Number(costoUnidad) * cantidad : 0;
      return { ...f, cantidad, venta, costo, tieneCosto, cuando: new Date(f.fecha_pago || f.fecha) };
    })
    .filter((v) => v.cuando >= desde && v.cuando < hasta);
}

function sumar(ventas) {
  const total = (campo) => ventas.reduce((s, v) => s + v[campo], 0);
  const venta = total("venta");
  const costo = total("costo");
  return {
    venta, costo,
    ganancia: venta - costo,
    prendas: total("cantidad"),
    pedidos: new Set(ventas.map((v) => v.pedido_id)).size,      // Set = sin repetidos
    sinCosto: ventas.filter((v) => !v.tieneCosto).reduce((s, v) => s + v.cantidad, 0),
  };
}

// "↑ 20% vs la semana pasada"
function comparar(ahora, antes) {
  if (antes === 0) return ahora > 0 ? "nuevo" : "—";
  const cambio = Math.round(((ahora - antes) / Math.abs(antes)) * 100);
  return `${cambio >= 0 ? "↑" : "↓"} ${Math.abs(cambio)}%`;
}

const soles = (n) => `S/ ${n.toFixed(2)}`;

function dibujarVentas() {
  // Ayudante: solo la Caja de hoy (sin costo, ganancia ni cuadre)
  if (!esAdmin()) {
    document.getElementById("periodos").innerHTML = "";
    document.getElementById("ventas-resumen").innerHTML = cajaHTML();
    return;
  }
  document.getElementById("periodos").innerHTML = Object.entries(PERIODOS).map(([clave, p]) =>
    `<button class="chip ${clave === periodoElegido ? "chip--activo" : ""}" type="button" data-periodo="${clave}">${p.texto}</button>`
  ).join("");

  const ventas = ventasDe(rangoDe(periodoElegido, atrasElegido));
  const ahora = sumar(ventas);
  const antes = sumar(ventasDe(rangoDe(periodoElegido, atrasElegido + 1)));
  const nombreAntes = atrasElegido ? PERIODOS[periodoElegido].previo : PERIODOS[periodoElegido].antes;
  const gano = ahora.ganancia >= 0;

  // Lo más vendido: juntamos por producto y ordenamos (sort) de más a menos prendas
  const porProducto = {};
  ventas.forEach((v) => {
    const x = porProducto[v.producto_id] ||= { nombre: v.producto, prendas: 0, ganancia: 0 };
    x.prendas += v.cantidad;
    x.ganancia += v.venta - v.costo;
  });
  const top = Object.values(porProducto).sort((a, b) => b.prendas - a.prendas).slice(0, 5);

  // Dos pantallas con los mismos periodos: "Ventas realizadas" (cada cobro y su boleta)
  // y "Estadísticas" (cuánto se ganó, lo más vendido y el cuadre)
  const deVentas = vistaActual !== "estadisticas";
  const vacio = `<p class="contador">No hay ventas pagadas en este periodo. Cuentan los pedidos marcados como Pagado o Entregado.</p>`;
  const resumenVentas = `
    <div class="tablero">
      ${[["moneda", soles(ahora.venta), "Vendido"], ["vestido", ahora.prendas, "Prendas"]].map(([icono, numero, texto]) => `
        <div class="tablero__item tablero__item--fijo">
          <span class="tablero__numero">${icoBurbuja(icono)} ${numero}</span>
          <span class="tablero__texto">${texto}</span>
        </div>`).join("")}
    </div>`;

  document.getElementById("ventas-resumen").innerHTML = `
    <div class="periodo-nav">
      <button type="button" class="chip" data-mover="1" aria-label="Periodo anterior">‹</button>
      <b>${nombrePeriodo()}</b>
      <button type="button" class="chip" data-mover="-1" aria-label="Periodo siguiente" ${atrasElegido ? "" : "disabled"}>›</button>
    </div>
    ${deVentas ? `
      ${periodoElegido === "hoy" ? cajaHTML() : resumenVentas}
      ${detalleHTML(ventas) || vacio}` : `
    <div class="balance ${gano ? "balance--gana" : "balance--pierde"}">
      <span class="balance__titulo">${gano ? "Ganancia" : "Pérdida"} · ${nombrePeriodo().toLowerCase()}</span>
      <span class="balance__numero">${soles(Math.abs(ahora.ganancia))}</span>
      <span class="balance__comparar">${comparar(ahora.ganancia, antes.ganancia)} vs ${nombreAntes} (${soles(antes.ganancia)})</span>
    </div>

    <div class="tablero">
      ${[
        ["moneda", soles(ahora.venta), "Vendido", `${comparar(ahora.venta, antes.venta)} vs ${nombreAntes}`],
        ["boleta", soles(ahora.costo), "Costo de lo vendido", ""],
        ["vestido", ahora.prendas, "Prendas", `${ahora.pedidos} pedido${ahora.pedidos === 1 ? "" : "s"}`],
        ["tendencia", ahora.venta ? Math.round((ahora.ganancia / ahora.venta) * 100) + "%" : "—", "Margen", "de cada S/ 100, lo que te queda"],
      ].map(([icono, numero, texto, extra]) => `
        <div class="tablero__item tablero__item--fijo">
          <span class="tablero__numero">${icoBurbuja(icono)} ${numero}</span>
          <span class="tablero__texto">${texto}</span>
          ${extra ? `<span class="tablero__extra">${extra}</span>` : ""}
        </div>`).join("")}
    </div>

    ${ahora.sinCosto ? `<p class="aviso-costo">${ico("alerta")} ${ahora.sinCosto} prenda${ahora.sinCosto === 1 ? "" : "s"} vendida${ahora.sinCosto === 1 ? "" : "s"} sin costo: la ganancia sale más alta de lo real. Ponle el costo en Productos (atajo «Sin costo»).</p>` : ""}

    ${ventas.length === 0 ? vacio : `
      <p class="subtitulo">${ico("trofeo")} Lo más vendido</p>
      <ul class="boleta">
        ${top.map((t) => `<li><span>${t.prendas} × ${esc(t.nombre)}</span><b>${soles(t.ganancia)}</b></li>`).join("")}
      </ul>
    `}
    ${cuadreHTML(ahora)}
    <p class="pedido__ayuda">Ganancia = lo que pagaron − lo que te costó la prenda. No incluye otros gastos (pasajes, bolsas, alquiler).</p>`}`;
}

// ===== CUADRE: ganancia − pérdidas, mercadería y dormidas =====
// Manzanita: la plata de la tienda está en 2 bolsillos. Uno es el EFECTIVO
// que entra con cada venta; el otro es la ROPA en los colgadores (plata
// "guardada"). Liquidar o dar de baja mueve plata entre bolsillos con pérdida.
function cuadreHTML(ahora) {
  const rango = rangoDe(periodoElegido, atrasElegido);
  const listaBajas = bajasDe(rango);
  const perdidaBajas = listaBajas.reduce((s, b) => s + b.perdida, 0);
  // Liquidaciones: ventas por debajo del costo (ya están dentro de la ganancia; aquí solo se muestran)
  const liquidadas = ventasDe(rango).filter((v) => v.tieneCosto && v.venta < v.costo);
  const perdidaLiquidacion = liquidadas.reduce((s, v) => s + (v.costo - v.venta), 0);
  const resultado = ahora.ganancia - perdidaBajas;
  const m = mercaderia();
  const dormidas = productos.filter(esDormida)
    .map((p) => ({ p, dias: diasSinVender(p), stock: stockDe(p),
      plata: p.costo === "" || p.costo === undefined ? null : Number(p.costo) * stockDe(p) }))
    .sort((a, b) => b.dias - a.dias);
  const plataDormida = dormidas.reduce((s, d) => s + (d.plata || 0), 0);
  const periodo = nombrePeriodo().toLowerCase();

  return `
    <p class="subtitulo">${ico("calendario")} Cuadre · ${periodo}</p>
    <ul class="boleta cuadre">
      <li><span>Ganancia de lo vendido</span><b>${soles(ahora.ganancia)}</b></li>
      ${liquidadas.length ? `<li class="cuadre__nota"><span>· incluye ${liquidadas.reduce((s, v) => s + v.cantidad, 0)} prenda(s) liquidada(s) bajo costo</span><span>−${soles(perdidaLiquidacion)}</span></li>` : ""}
      <li><span>Bajas (dañadas, perdidas, regalos) · ${listaBajas.reduce((s, b) => s + b.cantidad, 0)} prenda(s)</span><b>−${soles(perdidaBajas)}</b></li>
      <li class="cuadre__total"><span>Resultado real</span><b class="${resultado >= 0 ? "texto-gana" : "texto-pierde"}">${resultado < 0 ? "−" : ""}${soles(Math.abs(resultado))}</b></li>
    </ul>
    ${listaBajas.some((b) => b.sinCosto) ? `<p class="aviso-costo">${ico("alerta")} Hay bajas de prendas sin costo: no se cuentan en la pérdida.</p>` : ""}

    <div class="tablero">
      <div class="tablero__item tablero__item--fijo">
        <span class="tablero__numero">${icoBurbuja("caja")} ${soles(m.soles)}</span>
        <span class="tablero__texto">Mercadería en tienda</span>
        <span class="tablero__extra">${m.prendas} prendas al costo${m.sinCosto ? ` · ${m.sinCosto} sin costo (no suman)` : ""}</span>
      </div>
      <div class="tablero__item tablero__item--fijo">
        <span class="tablero__numero">${icoBurbuja("reloj")} ${dormidas.length}</span>
        <span class="tablero__texto">Dormidas (+${DIAS_DORMIDA} días)</span>
        <span class="tablero__extra">${soles(plataDormida)} parados en ropa</span>
      </div>
    </div>
    <p class="pedido__ayuda">La mercadería no es pérdida: es plata guardada en ropa. Cada venta la vuelve efectivo. Las <b>dormidas</b> llevan más de ${DIAS_DORMIDA} días sin venderse: ponerlas en oferta a tiempo evita liquidarlas después a menor precio.</p>
    ${dormidas.length ? `
      <ul class="boleta">
        <li class="boleta__cabecera"><span>Prenda dormida</span><span>Días · stock</span></li>
        ${dormidas.slice(0, 10).map((d) => `<li><span>${esc(d.p.nombre)}</span><span>${d.dias} d · ${d.stock}</span></li>`).join("")}
      </ul>` : ""}`;
}

document.getElementById("periodos").addEventListener("click", (evento) => {
  const chip = evento.target.closest("[data-periodo]");
  if (!chip) return;
  periodoElegido = chip.dataset.periodo;
  atrasElegido = 0;
  dibujarVentas();
});

// =====================================================================
// ===== DETALLE DE VENTAS: cada cobro con sus prendas =====
// Receta:
//  1. Cada ficha es un COBRO (pestaña "Cobros"): una venta, un adelanto o un saldo.
//     Así cada una sale el día que entró la plata y lleva su propia boleta.
//  2. En semana y mes van agrupadas por día.
//  3. Al tocarla se abre su ventana. Al hacer la boleta en KeyFacil se anota ahí su número: así se sabe
//     cuáles faltan y no se hace dos veces la misma.
// =====================================================================
let filtroCobros = "todas";          // todas / faltan (sin boleta) / notas (notas de venta)

// El nombre que se le puso en esa venta; si no se cambió, el de la prenda
const nombreVendido = (l) => String(l.nombre_venta ?? "").replace(/^'/, "") || l.producto;
// Debajo de la prenda: cómo se llama de verdad y cuánto se le rebajó solo a ella
const notasLinea = (l) => [nombreVendido(l) !== l.producto ? `En Productos: ${l.producto}` : "",
  l.descuento_prenda ? `Descuento ${l.descuento_prenda} (ya restado)` : ""].filter((x) => x).map(esc).join(" · ");
const nombreLinea = (l) => `${nombreVendido(l)}${l.talla && l.talla !== "Única" ? " · Talla " + l.talla : ""}${l.color ? " · " + l.color : ""}`;
const textoDescuento = (d) => (typeof d === "number" || /^\d+(\.\d+)?$/.test(d) ? d + "%" : d);
const lineasDe = (c) => (c.p ? c.p.lineas : []);

const esNota = (c) => Boolean(c.p) && c.p.comprobante === "Nota de venta";

// ¿Le falta boleta? Una devolución no lleva; un cobro que se devolvió entero, tampoco
function faltaBoleta(c) {
  if (c.monto <= 0 || c.boleta || esNota(c)) return false;      // nota de venta: no pidieron boleta
  return cobros.filter((x) => x.pedido_id === c.pedido_id).reduce((s, x) => s + Number(x.monto || 0), 0) > 0.001;
}

function detalleHTML(ventas) {
  const rango = rangoDe(periodoElegido, atrasElegido);
  const todos = cobrosDe(rango);
  if (!todos.length) return "";
  const notas = todos.filter((c) => c.monto > 0 && esNota(c));
  const lista = filtroCobros === "faltan" ? todos.filter(faltaBoleta) : filtroCobros === "notas" ? notas : todos;
  // Se devolvió plata de una venta que ya tenía boleta: en KeyFacil sigue viva
  const anular = [...new Set(todos.filter((c) => c.monto < 0).flatMap((c) =>
    cobros.filter((x) => x.pedido_id === c.pedido_id && x.boleta).map((x) => `${x.pedido_id} (${x.boleta})`)))];

  let cuerpo;
  if (periodoElegido === "hoy") cuerpo = `<div class="cobros">${lista.map(tarjetaCobro).join("")}</div>`;
  else {
    const dias = {};
    lista.forEach((c) => (dias[aTextoFecha(c.cuando)] ||= []).push(c));
    cuerpo = Object.entries(dias).map(([dia, cs]) => {
      const sin = cs.filter(faltaBoleta).length;
      return `
      <section class="cobros">
        <h3 class="cobros__dia"><span>${cs[0].cuando.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" })}${sin ? ` <small>${sin} sin número</small>` : ""}</span>
          <span>${soles(cs.reduce((s, c) => s + c.monto, 0))} <small>Ganancia ${soles(ventas.filter((v) => aTextoFecha(v.cuando) === dia).reduce((s, v) => s + v.venta - v.costo, 0))}</small></span></h3>
        ${cs.map(tarjetaCobro).join("")}
      </section>`;
    }).join("");
  }
  return `
    <p class="subtitulo">${ico("boleta")} Detalle de ventas y cobros</p>
    ${anular.length ? `<p class="aviso-costo">${ico("alerta")} Se devolvió plata de ventas que ya tenían boleta: ${esc(anular.join(", "))}. Revísalas en KeyFacil.</p>` : ""}
    <div class="chips">
      <button class="chip ${filtroCobros === "todas" ? "chip--activo" : ""}" type="button" data-boletas="todas">Todos (${todos.length})</button>
      <button class="chip ${filtroCobros === "faltan" ? "chip--activo" : ""}" type="button" data-boletas="faltan">Sin n.º de boleta (${todos.filter(faltaBoleta).length})</button>
      ${notas.length || filtroCobros === "notas" ? `<button class="chip ${filtroCobros === "notas" ? "chip--activo" : ""}" type="button" data-boletas="notas">Notas de venta (${notas.length})</button>` : ""}
    </div>
    ${cuerpo || `<p class="contador">${filtroCobros === "notas" ? "No hay notas de venta en este periodo." : "Todas las boletas de este periodo ya tienen su número de KeyFacil."}</p>`}
    <p class="pedido__ayuda">Aquí cada pago sale el día que entró. «Vendido» y «Ganancia» cuentan la venta completa el día que termina de pagarse; por eso, con separados, los totales pueden no coincidir.</p>`;
}

// Texto simple de un cobro, para tenerlo a la mano al llenar la boleta
function textoCobro(c) {
  const p = c.p || {};
  const parcial = c.p && Math.abs(p.total - c.monto) > 0.001;
  return [
    `Venta ${c.pedido_id} · ${c.cuando.toLocaleDateString("es-PE")}`,
    p.cliente ? `Clienta: ${p.cliente}` : "",
    ...lineasDe(c).map((l) => `${l.cantidad} x ${nombreLinea(l)} · P. unit. ${soles(Number(l.precio || 0))} · ${soles(Number(l.precio || 0) * l.cantidad)}`),
    parcial ? `Total de la venta: ${soles(p.total)}` : "",
    `${parcial ? c.tipo : "Total"}: ${soles(c.monto)}`,
    c.metodo_pago ? `Pago: ${c.metodo_pago}` : "",
  ].filter(Boolean).join("\n");
}

const cajaVentas = document.getElementById("ventas-resumen");
cajaVentas.addEventListener("click", (evento) => {
  const mover = evento.target.closest("[data-mover]");
  if (mover) { atrasElegido = Math.max(0, atrasElegido + Number(mover.dataset.mover)); return dibujarVentas(); }
  const filtro = evento.target.closest("[data-boletas]");
  if (filtro) { filtroCobros = filtro.dataset.boletas; return dibujarVentas(); }
  const tarjeta = evento.target.closest("[data-cobro]");
  if (tarjeta) abrirCobro(tarjeta.dataset.cobro);           // su ventana está en js/comprobante.js
});

// =====================================================================
// ===== CAJA DEL DÍA: para cuadrar la plata al cerrar la tienda =====
// Manzanita: al final del día cuentas los billetes del cajón (y los Yape,
// Plin, tarjeta...). Este número es lo que DEBERÍA haber entrado ese día según
// la pestaña "Cobros": ventas, adelantos y saldos, menos las devoluciones.
// La dueña puede mirar días anteriores; la vendedora, solo hoy.
// No muestra costo ni ganancia: la vendedora también la ve.
// =====================================================================
function cobrosDe([desde, hasta]) {
  return cobros.map((c) => ({ ...c, monto: Number(c.monto) || 0, boleta: String(c.boleta || ""), cuando: new Date(c.fecha),
      p: pedidos.find((p) => p.pedido_id === c.pedido_id) }))
    .filter((c) => c.cuando >= desde && c.cuando < hasta)
    .sort((a, b) => b.cuando - a.cuando);
}

function cajaHTML() {
  const atras = esAdmin() ? atrasElegido : 0;
  const rango = rangoDe("hoy", atras);
  const lista = cobrosDe(rango);
  const [desde, hasta] = rango;
  const prendas = pedidos.filter((p) => (p.estado === "Pagado" || p.estado === "Entregado") &&
      new Date(p.fecha_pago || p.fecha) >= desde && new Date(p.fecha_pago || p.fecha) < hasta)
    .reduce((s, p) => s + p.lineas.reduce((n, l) => n + l.cantidad, 0), 0);
  const total = lista.reduce((s, c) => s + c.monto, 0);
  const dia = desde.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });
  const porMetodo = lista.reduce((m, c) => { const k = c.metodo_pago || "Sin anotar"; m[k] = (m[k] || 0) + c.monto; return m; }, {});

  return `
    <p class="subtitulo">${ico("moneda")} Caja ${atras ? "del" : "de hoy ·"} ${dia}</p>
    ${hayCobros ? "" : `<p class="aviso-costo">${ico("alerta")} Falta publicar el Codigo.gs nuevo en Apps Script: sin él no se ven los cobros.</p>`}
    <div class="tablero">
      <div class="tablero__item tablero__item--fijo">
        <span class="tablero__numero">${icoBurbuja("moneda")} ${soles(total)}</span>
        <span class="tablero__texto">${atras ? "Entró ese día" : "Debe haber en caja"}</span>
        <span class="tablero__extra">${lista.length} movimiento${lista.length === 1 ? "" : "s"}</span>
      </div>
      <div class="tablero__item tablero__item--fijo">
        <span class="tablero__numero">${icoBurbuja("vestido")} ${prendas}</span>
        <span class="tablero__texto">Prendas vendidas</span>
      </div>
    </div>
    ${lista.length ? `
      <p class="subtitulo">Por forma de pago</p>
      <ul class="boleta">
        ${Object.entries(porMetodo).map(([metodo, monto]) => `<li><span>${esc(metodo)}</span><b>${soles(monto)}</b></li>`).join("")}
      </ul>
      ${esAdmin() ? "" : `
      <p class="subtitulo">Detalle</p>
      <div class="cobros">${lista.map(tarjetaCobro).join("")}</div>`}` : `<p class="contador">${atras ? "Ese día no hubo cobros anotados." : "Hoy todavía no hay cobros anotados."}</p>`}
    <p class="pedido__ayuda">Compara cada forma de pago con lo que tienes: el efectivo con la caja, Yape y Plin con el celular, tarjeta con el POS. Incluye los adelantos y resta las devoluciones. Una venta que no se anotó en el panel no sale aquí.</p>`;
}

// =====================================================================
// ===== VENTA EN TIENDA y CAMBIAR PRENDAS =====
// Receta:
//  1. Una "ventanita" (<dialog>) para buscar y elegir UNA prenda: talla, color y cantidad.
//     elegirPrenda() devuelve una promesa: "te aviso cuando la clienta escoja".
//  2. Una lista de prendas editable (− / + / ✕) que usan los dos: la venta nueva
//     y el pedido que la clienta quiere cambiar.
//  3. Al guardar, el Apps Script revisa el stock y lo mueve (nunca el panel).
// =====================================================================
const METODOS_PAGO = ["Efectivo", "Yape", "Plin", "Tarjeta", "Transferencia", "Pago link"];

function opcionesPago(actual = "") {
  return `<option value="">${actual ? "Sin anotar" : "Elegir…"}</option>` +
    METODOS_PAGO.map((m) => `<option ${m === actual ? "selected" : ""}>${m}</option>`).join("");
}
document.querySelector("#form-venta .select-pago").innerHTML = opcionesPago();

// ¿Se pueden cambiar sus prendas? (entregado o cancelado: ya no)
// La vendedora solo cambia un pedido Nuevo; si ya se cobró o separó, lo ve la administradora
const editable = (p) => (esAdmin() ? p.estado !== "Entregado" && p.estado !== "Cancelado" : p.estado === "Nuevo");

// Precio que paga la clienta (el de oferta si hay; en promo, el normal: no se junta con la oferta)
function precioDeVenta(p) {
  // En "Cambiar prendas" valen las promos de ese pedido; en una venta nueva, las de hoy
  const queValen = edicion && !dialogoVenta.open ? edicion.vigentes : promosDeHoy();
  if (promoDePrenda(p.id, queValen)) return Number(p.precio);
  return p.precio_oferta !== "" && p.precio_oferta !== undefined && Number(p.precio_oferta) < Number(p.precio)
    ? Number(p.precio_oferta) : Number(p.precio);
}

// ----- 1. La ventanita para elegir una prenda -----
const ventanita = document.getElementById("elegir-prenda");
let avisarEleccion = null;          // la función que "responde" la promesa
let elegido = null;                 // el producto que tocó

function elegirPrenda() {
  elegido = null;
  document.getElementById("elegir-buscar").value = "";
  document.getElementById("elegir-detalle").hidden = true;
  document.getElementById("elegir-lista").hidden = false;
  dibujarOpcionesPrenda();
  ventanita.showModal();
  setTimeout(() => document.getElementById("elegir-buscar").focus(), 50);
  return new Promise((responder) => { avisarEleccion = responder; });
}
function cerrarVentanita(resultado = null) {
  if (avisarEleccion) avisarEleccion(resultado);
  avisarEleccion = null;
  ventanita.close();
}
ventanita.addEventListener("close", () => { if (avisarEleccion) { avisarEleccion(null); avisarEleccion = null; } });

function dibujarOpcionesPrenda() {
  const buscado = limpiar(document.getElementById("elegir-buscar").value.trim());
  // Solo lo que hay en la tienda (stock > 0), también de categorías ocultas
  const coinciden = productos.filter((p) => limpiar(`${p.nombre} ${p.id} ${p.categoria}`).includes(buscado));
  const lista = coinciden.filter((p) => stockDe(p) > 0).slice(0, 30);
  // Si buscó una que se acabó, se lo decimos (mejor que "no hay nada")
  const agotadas = buscado ? coinciden.filter((p) => stockDe(p) <= 0).slice(0, 10) : [];
  document.getElementById("elegir-lista").innerHTML = (lista.length || agotadas.length
    ? lista.map((p) => `
      <button type="button" class="elegir__item" data-elegir-id="${esc(p.id)}">
        <span class="linea-foto__img" ${p.foto_url ? `style="background-image:url('${fotito(p.foto_url, 112)}')"` : ""}>${p.foto_url ? "" : ico("camara")}</span>
        <span class="elegir__texto"><b>${esc(p.nombre)}</b><small>${esc(p.id)} · S/ ${precioDeVenta(p).toFixed(2)} · ${stockDe(p)} en stock${marcaPromo(p.id)}</small></span>
      </button>`).join("")
    : `<p class="contador">No hay prendas que coincidan.</p>`) + agotadas.map((p) => `
      <button type="button" class="elegir__item" disabled>
        <span class="linea-foto__img" ${p.foto_url ? `style="background-image:url('${fotito(p.foto_url, 112)}')"` : ""}>${p.foto_url ? "" : ico("camara")}</span>
        <span class="elegir__texto"><b>${esc(p.nombre)}</b><small class="aviso-stock aviso-stock--falta">Agotado: no queda ninguna</small></span>
      </button>`).join("");
}
document.getElementById("elegir-buscar").addEventListener("input", () => {
  document.getElementById("elegir-detalle").hidden = true;
  document.getElementById("elegir-lista").hidden = false;
  dibujarOpcionesPrenda();
});

ventanita.addEventListener("click", (evento) => {
  if (evento.target === ventanita) return cerrarVentanita();          // tocó fuera de la caja
  const boton = evento.target.closest("[data-elegir-id], [data-elegir]");
  if (!boton) return;
  if (boton.dataset.elegir === "cerrar") return cerrarVentanita();
  if (boton.dataset.elegir === "volver") {
    document.getElementById("elegir-detalle").hidden = true;
    document.getElementById("elegir-lista").hidden = false;
    return;
  }
  if (boton.dataset.elegirId) {                                         // eligió el producto → sus tallas
    elegido = productos.find((p) => p.id === boton.dataset.elegirId);
    const tallas = (elegido.variantes || []).filter((v) => Number(v.stock) > 0);
    const detalle = document.getElementById("elegir-detalle");
    detalle.innerHTML = `
      <p class="elegir__nombre"><b>${esc(elegido.nombre)}</b> · S/ ${precioDeVenta(elegido).toFixed(2)}</p>
      <button type="button" id="elegir-foto" class="linea-foto__img linea-foto__img--grande"></button>
      <p class="subtitulo">Talla y color</p>
      <div class="chips">
        ${tallas.map((v, i) => `<button type="button" class="chip ${i === 0 ? "chip--activo" : ""}" data-elegir="talla" data-i="${(elegido.variantes || []).indexOf(v)}">
          ${esc(String(v.talla))}${v.color ? " · " + esc(String(v.color)) : ""} (${v.stock})</button>`).join("")}
      </div>
      <label class="campo">Cantidad
        <input id="elegir-cantidad" type="number" min="1" value="1" inputmode="numeric" max="${tallas[0] ? tallas[0].stock : 1}">
      </label>
      <div class="botones">
        <button type="button" class="btn-principal" data-elegir="agregar">Agregar</button>
        <button type="button" class="btn-secundario" data-elegir="volver">← Otra prenda</button>
      </div>`;
    ponerFotoElegida(tallas[0]);
    document.getElementById("elegir-lista").hidden = true;
    detalle.hidden = false;
    return;
  }
  if (boton.dataset.elegir === "talla") {
    ventanita.querySelectorAll("[data-elegir='talla']").forEach((b) => b.classList.toggle("chip--activo", b === boton));
    const v = elegido.variantes[Number(boton.dataset.i)];
    ponerFotoElegida(v);
    const cantidad = document.getElementById("elegir-cantidad");
    cantidad.max = v.stock;
    if (Number(cantidad.value) > Number(v.stock)) cantidad.value = v.stock;
    return;
  }
  if (boton.dataset.elegir === "agregar") {
    const activo = ventanita.querySelector("[data-elegir='talla'].chip--activo");
    if (!activo) return;
    const v = elegido.variantes[Number(activo.dataset.i)];
    const cantidad = Math.min(Math.max(1, Math.floor(Number(document.getElementById("elegir-cantidad").value) || 1)), Number(v.stock));
    cerrarVentanita({
      producto_id: elegido.id, producto: elegido.nombre, talla: String(v.talla), color: String(v.color || ""),
      cantidad, precio: precioDeVenta(elegido),
    });
  }
});

// La foto cambia según el color que se toca (si ese color no tiene la suya, sale la principal)
function ponerFotoElegida(v) {
  const boton = document.getElementById("elegir-foto");
  const foto = fotoDelColor(elegido, v ? String(v.color || "") : "");
  boton.hidden = !foto;
  if (!foto) return;
  boton.style.backgroundImage = `url('${fotito(foto, 224)}')`;
  boton.dataset.fotoGrande = foto;
  boton.dataset.fotoTexto = [elegido.nombre, v && v.color].filter((x) => x).join(" · ");
  boton.setAttribute("aria-label", `Ver grande la foto de ${boton.dataset.fotoTexto}`);
}
ventanita.addEventListener("click", abrirFotoGrande);

// ----- 2. La lista de prendas editable (− / + / ✕) -----
// lineas = [{producto_id, producto, talla, color, cantidad, precio}]
function editorPrendasHTML(lineas, botones, apartadoDe = () => 0, promosQueValen = promosDeHoy()) {
  const enVenta = lineas === ventaLineas;            // solo en una venta nueva se edita cada prenda
  const precios = lineas.map((l) => (enVenta ? precioConRebaja(l) : l.precio));
  const cuenta = conPromos(lineas.map((l, i) => ({ ...l, precio: precios[i] })), promosQueValen);
  return `
    <ul class="boleta">
      ${lineas.map((l, i) => {
        const prod = productos.find((x) => x.id === l.producto_id);
        const foto = prod ? fotoDelColor(prod, l.color) : "";          // la del color elegido, no siempre la principal
        const hay = topeDe(l, apartadoDe(l));
        return `
        <li class="linea-foto" data-i="${i}">
          <button type="button" class="linea-foto__img linea-foto__img--tocar" ${foto
            ? `data-foto-grande="${esc(foto)}" data-foto-texto="${esc([l.producto, l.talla, l.color].filter((x) => x).join(" · "))}" style="background-image:url('${esc(fotito(foto, 112))}')" aria-label="Ver grande la foto de ${esc(l.producto)}"`
            : `disabled aria-label="Sin foto"`}>${foto ? "" : ico("camara")}</button>
          <span class="linea-editor__texto">${enVenta
            ? `<button type="button" class="linea-editor__nombre" data-ed="editar">${esc(nombreVendido(l))}${ico("lapiz")}</button>` : esc(l.producto)}
            <!-- Cambiar talla/color sin quitar la prenda -->
            <select class="linea-editor__talla" data-ed-talla aria-label="Talla y color">${opcionesTalla(l, apartadoDe)}</select>
            <small class="caja__detalle">${precios[i] < l.precio ? `<s>S/ ${Number(l.precio).toFixed(2)}</s> ` : ""}S/ ${Number(precios[i] || 0).toFixed(2)} c/u</small>
            ${avisoStock(l.cantidad, hay)}</span>
          <span class="cantidad-mini">
            <button type="button" data-ed="menos" aria-label="Uno menos">−</button>
            <b>${l.cantidad}</b>
            <button type="button" data-ed="mas" aria-label="Uno más" ${l.cantidad >= hay ? "disabled" : ""}>+</button>
            <button type="button" data-ed="quitar" class="cantidad-mini__quitar" aria-label="Quitar prenda">✕</button>
          </span>
        </li>`;
      }).join("") || `<li><span class="contador">Todavía no hay prendas. Toca "+ Agregar prenda".</span></li>`}
      ${cuenta.promos.filter((x) => x.ahorro > 0).map((x) => `
      <li class="texto-gana"><span>${esc(x.nombre)}${x.veces > 1 ? ` (${x.veces} veces)` : ""}</span><b>− S/ ${x.ahorro.toFixed(2)}</b></li>`).join("")}
      <li class="boleta__total"><span>Total</span><b>S/ ${cuenta.total.toFixed(2)}</b></li>
    </ul>
    ${cuenta.promos.filter((x) => x.faltan).map((x) => `<p class="pedido__ayuda">Con <b>${x.faltan} prenda${x.faltan === 1 ? "" : "s"} más</b> de «${esc(x.nombre)}» se arma ${x.veces ? "otra vez " : ""}la promo.</p>`).join("")}
    <div class="botones-prenda">
      <button type="button" class="btn-secundario btn-agregar-prenda" data-ed="agregar">${ico("mas")} Agregar prenda</button>
      ${promosQueValen.length ? `<button type="button" class="btn-secundario btn-agregar-prenda" data-ed="armar">${ico("etiqueta")} Armar promo</button>` : ""}
    </div>
    ${botones || ""}`;
}

// Aviso de stock debajo de cada prenda de la venta
function avisoStock(cantidad, hay) {
  if (cantidad > hay) return `<small class="aviso-stock aviso-stock--falta">${hay > 0 ? `Solo hay ${hay}: baja la cantidad` : "Ya no hay stock: quítala o elige otra"}</small>`;
  if (cantidad === hay) return `<small class="aviso-stock">${hay === 1 ? "Es la última que queda" : `Son las ${hay} que quedan`}</small>`;
  return "";
}

// Las tallas/colores de esa prenda que se pueden elegir (con stock, o la que ya tiene)
function opcionesTalla(l, apartadoDe) {
  const prod = productos.find((x) => x.id === l.producto_id);
  const variantes = prod ? prod.variantes || [] : [];
  return variantes
    .map((v) => {
      const talla = String(v.talla), color = String(v.color || "");
      const hay = Number(v.stock) + apartadoDe({ producto_id: l.producto_id, talla, color });
      const actual = talla === l.talla && color === l.color;
      if (hay <= 0 && !actual) return "";
      return `<option value="${esc(talla)}|${esc(color)}" ${actual ? "selected" : ""}>${esc(talla)}${color ? " · " + esc(color) : ""} (${hay})</option>`;
    }).join("") || `<option>${esc(l.talla)}</option>`;
}

// Tope de una línea: el stock de esa talla (+ lo que ya tenía apartado este pedido)
function topeDe(l, apartado = 0) {
  const prod = productos.find((x) => x.id === l.producto_id);
  const v = prod && (prod.variantes || []).find((x) => String(x.talla) === l.talla && String(x.color || "") === l.color);
  return (v ? Number(v.stock) : 0) + apartado;
}

// Junta prendas iguales (misma prenda, talla y color) en una sola línea
function sumarLinea(lineas, nueva) {
  const igual = lineas.find((l) => l.producto_id === nueva.producto_id && l.talla === nueva.talla && l.color === nueva.color);
  if (igual) igual.cantidad += nueva.cantidad; else lineas.push(nueva);
}

// ----- 3a. NUEVA VENTA EN TIENDA -----
let ventaLineas = [];
const formVenta = document.getElementById("form-venta");
function dibujarVenta() {
  document.getElementById("venta-lineas").innerHTML = editorPrendasHTML(ventaLineas);
  dibujarCobro();
}

// ----- Descuento: la vendedora hasta 10%, la dueña lo que quiera -----
const topeDescuento = () => (esAdmin() ? 100 : 10);
const enSoles = () => formVenta.elements.tipo_descuento.value === "soles";

// Descuento en SOLES: se reparte entre las prendas según su precio (igual que el Apps Script).
// Devuelve el precio final por unidad de cada línea.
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

// ----- Descuento de UNA prenda: l.rebaja = { tipo: "soles" | "porcentaje", valor } -----
// Regla: cada prenda lleva un solo descuento, el suyo o el general. Así no se suman
// y nadie pasa del tope juntando los dos. Con una prenda en promo no hay descuentos.
const ventaConPromo = () => ventaLineas.some((l) => promoDePrenda(l.producto_id, promosDeHoy()));
function rebajaValida(l, rebaja = l.rebaja) {          // la recorta al tope de quien vende
  if (!rebaja || !(rebaja.valor > 0) || ventaConPromo()) return null;
  const maximo = rebaja.tipo === "soles" ? Math.floor(Math.round(l.precio * 100) * topeDescuento() / 100) / 100 : topeDescuento();
  const valor = Math.min(Math.round(rebaja.valor * 100) / 100, maximo);
  return valor > 0 ? { tipo: rebaja.tipo, valor } : null;
}
function precioConRebaja(l, rebaja = l.rebaja) {       // el mismo redondeo que Codigo.gs
  const r = rebajaValida(l, rebaja);
  if (!r) return Number(l.precio);
  return r.tipo === "soles" ? (Math.round(l.precio * 100) - Math.round(r.valor * 100)) / 100
    : Math.round(l.precio * (100 - r.valor)) / 100;
}

function totalesVenta() {
  const sumarCent = (lineas, precio) => lineas.reduce((s, l, i) => s + Math.round(precio(l, i) * 100) * l.cantidad, 0);
  const subtotal = sumarCent(ventaLineas, (l) => precioConRebaja(l)) / 100;
  // Con una prenda en promo no hay descuento (aunque todavía no complete las 3)
  if (ventaConPromo()) return { subtotal, porcentaje: 0, soles: 0, total: conPromos(ventaLineas, promosDeHoy()).total, ahorro: 0, topeSoles: 0, hayPromo: true };
  // El descuento general va solo a las prendas que no tienen el suyo
  const libres = ventaLineas.filter((l) => !rebajaValida(l));
  const subCent = sumarCent(libres, (l) => l.precio);
  const topeSoles = Math.floor(subCent * topeDescuento() / 100) / 100;
  const valor = libres.length ? Math.max(Number(formVenta.elements.descuento.value) || 0, 0) : 0;
  let porcentaje = 0, soles = 0, precios;
  if (enSoles()) {
    soles = Math.min(valor, topeSoles);
    precios = repartirDescuento(libres, soles * 100);
  } else {
    porcentaje = Math.min(valor, topeDescuento());
    // el % se aplica a cada prenda y se redondea a céntimos
    precios = libres.map((l) => Math.round(l.precio * (100 - porcentaje)) / 100);
  }
  const ahorro = (subCent - sumarCent(libres, (l, i) => precios[i])) / 100;
  return { subtotal, porcentaje, soles, total: subtotal - ahorro, ahorro, topeSoles, base: subCent / 100,
    conPropio: ventaLineas.length - libres.length, todasPropio: ventaLineas.length > 0 && !libres.length };
}
function dibujarCobro() {
  const t = totalesVenta();
  const campo = formVenta.elements.descuento;
  // Con promo se apaga el descuento (y se dice por qué)
  campo.disabled = formVenta.elements.tipo_descuento.disabled = Boolean(t.hayPromo || t.todasPropio);
  if (t.hayPromo || t.todasPropio) {
    campo.value = 0;
    document.getElementById("venta-tope").textContent = t.hayPromo ? "· no se junta con prendas en promo" : "· cada prenda ya tiene el suyo";
    document.getElementById("venta-cobro").innerHTML = "";
    return;
  }
  if (enSoles()) {
    document.getElementById("venta-tope").textContent = ventaLineas.length ? `· máximo S/ ${t.topeSoles.toFixed(2)} (${topeDescuento()}%)` : `· máximo ${topeDescuento()}%`;
    campo.max = t.topeSoles; campo.step = "0.1";
  } else {
    document.getElementById("venta-tope").textContent = `· máximo ${topeDescuento()}%`;
    campo.max = topeDescuento(); campo.step = "1";
  }
  if (t.conPropio) document.getElementById("venta-tope").textContent += ", sin contar las que ya tienen el suyo";
  const nombre = t.soles > 0 ? `Descuento (${(t.ahorro / t.base * 100).toFixed(1)}%)` : `Descuento ${t.porcentaje}%`;
  document.getElementById("venta-cobro").innerHTML = t.ahorro > 0.001 ? `
    <li><span>${t.conPropio ? "Subtotal" : "Precio normal"}</span><b>S/ ${t.subtotal.toFixed(2)}</b></li>
    <li><span>${nombre}</span><b>− S/ ${t.ahorro.toFixed(2)}</b></li>
    <li class="boleta__total"><span>Total a cobrar</span><b>S/ ${t.total.toFixed(2)}</b></li>` : "";
}

// La ventana de venta: se abre ENCIMA, como el detalle del catálogo
const dialogoVenta = document.getElementById("dialogo-venta");
document.getElementById("abrir-venta").addEventListener("click", () => {
  if (!puedoSeguir()) return;              // al registrar se redibujan las listas de atrás
  dibujarVenta();
  dialogoVenta.showModal();
  // Por si la dueña creó o pausó una promo hace un rato. Solo redibujamos si algo cambió:
  // si no, la lista "parpadea" y se puede perder un toque en "Agregar prenda"
  const antes = JSON.stringify(promosPanel);
  cargarPromos().then(() => { if (JSON.stringify(promosPanel) !== antes) ponerPreciosVenta(); });
});
function cerrarVenta() {
  if (ventaLineas.length && !confirm("¿Cerrar esta venta? Se borra lo que elegiste.")) return;
  limpiarVenta();
  dialogoVenta.close();
}
document.getElementById("venta-cerrar").addEventListener("click", cerrarVenta);
dialogoVenta.addEventListener("cancel", (evento) => { evento.preventDefault(); cerrarVenta(); });   // tecla Esc
// Tocar fuera NO la cierra: un doble clic, o soltar el mouse afuera al marcar un texto, borraba la venta
dibujarVenta();

async function accionEditor(evento, lineas, redibujar, apartadoDe = () => 0, promosQueValen = promosDeHoy()) {
  const boton = evento.target.closest("[data-ed]");
  if (!boton) return false;
  const accion = boton.dataset.ed;
  if (accion === "agregar") {
    const nueva = await elegirPrenda();
    if (nueva) {
      sumarLinea(lineas, nueva);
      // Si ya estaba en la lista, entre las dos no pueden pasar de lo que hay
      const l = lineas.find((x) => x.producto_id === nueva.producto_id && x.talla === nueva.talla && x.color === nueva.color);
      l.cantidad = Math.max(1, Math.min(l.cantidad, topeDe(l, apartadoDe(l))));
    }
  } else if (accion === "armar") {
    // La misma ventana del catálogo: 3 huecos y todas las prendas de la promo
    const lista = await abrirArmador({
      promos: promosQueValen, productos, yaTiene: lineas, apartado: apartadoDe,
      foto: (url) => fotito(url, 240), boton: "Agregar a la venta",
    });
    if (!lista) return true;
    lista.items.forEach((i) => {
      const p = productos.find((x) => x.id === i.producto_id);
      sumarLinea(lineas, { ...i, producto: p.nombre, precio: Number(p.precio) });
    });
  } else if (accion === "editar") {
    abrirEditorPrenda(lineas[Number(boton.closest("[data-i]").dataset.i)]);
    return true;
  } else if (["menos", "mas", "quitar"].includes(accion)) {
    const i = Number(boton.closest("[data-i]").dataset.i);
    const l = lineas[i];
    if (accion === "quitar") lineas.splice(i, 1);
    if (accion === "menos") { l.cantidad--; if (l.cantidad <= 0) lineas.splice(i, 1); }
    if (accion === "mas") {
      if (l.cantidad >= topeDe(l, apartadoDe(l))) return true;            // no hay más en el colgador
      l.cantidad++;
    }
  } else return false;
  redibujar();
  return true;
}

document.getElementById("venta-lineas").addEventListener("click", abrirFotoGrande);
document.getElementById("venta-lineas").addEventListener("click", (evento) => accionEditor(evento, ventaLineas, dibujarVenta));

formVenta.addEventListener("input", (evento) => {
  if (evento.target.name === "tipo_descuento") { formVenta.elements.descuento.value = 0; return dibujarCobro(); }
  if (evento.target.name !== "descuento") return;
  // Si escribe más del tope, lo bajamos al tope (y se ve por qué)
  const tope = enSoles() ? totalesVenta().topeSoles : topeDescuento();
  if (Number(evento.target.value) > tope) evento.target.value = tope;
  dibujarCobro();
});
formVenta.addEventListener("change", (evento) => {
  if (evento.target.name !== "estado") return;
  const separado = evento.target.value === "Separado";
  formVenta.querySelector(".separado-campos").hidden = !separado;
  if (separado) {
    const total = totalesVenta().total;
    const enUnaSemana = new Date(); enUnaSemana.setDate(enUnaSemana.getDate() + 7);
    if (!formVenta.elements.adelanto.value) formVenta.elements.adelanto.value = (total / 2).toFixed(2);
    if (!formVenta.elements.fecha_limite.value) formVenta.elements.fecha_limite.value = aTextoFecha(enUnaSemana);
  }
});

// ----- EDITAR UNA PRENDA DE LA VENTA -----
// Receta: se trabaja en una copia ("borrador"). Guardar la pasa a la venta; Cancelar la bota.
const dialogoPrenda = document.getElementById("editar-prenda");
const formPrenda = document.getElementById("form-prenda");
let prendaEditada = null, borrador = null;

function abrirEditorPrenda(l) {
  prendaEditada = l;
  const r = rebajaValida(l);
  borrador = { cantidad: l.cantidad };
  formPrenda.elements.nombre.value = nombreVendido(l);
  formPrenda.elements.tipo.value = r ? r.tipo : "soles";
  formPrenda.elements.valor.value = r ? r.valor : "";
  dibujarEditorPrenda();
  dialogoPrenda.showModal();
}
const rebajaEscrita = () => ({ tipo: formPrenda.elements.tipo.value, valor: Number(formPrenda.elements.valor.value) || 0 });
function dibujarEditorPrenda() {
  const l = prendaEditada, f = formPrenda.elements;
  const hay = topeDe(l), promo = ventaConPromo();
  const maximo = f.tipo.value === "soles" ? Math.floor(Math.round(l.precio * 100) * topeDescuento() / 100) / 100 : topeDescuento();
  f.tipo.disabled = f.valor.disabled = promo;
  f.valor.max = maximo;
  if (Number(f.valor.value) > maximo) f.valor.value = maximo;          // no deja pasar del tope
  document.getElementById("prenda-tope").textContent = promo ? "· no se junta con prendas en promo"
    : `· máximo ${f.tipo.value === "soles" ? `S/ ${maximo.toFixed(2)} (${topeDescuento()}%)` : `${maximo}%`}`;
  document.getElementById("prenda-precio").textContent = `S/ ${Number(l.precio).toFixed(2)}`;
  document.getElementById("prenda-cantidad").textContent = borrador.cantidad;
  document.getElementById("prenda-hay").textContent = `· hay ${hay}`;
  formPrenda.querySelector('[data-prenda="menos"]').disabled = borrador.cantidad <= 1;
  formPrenda.querySelector('[data-prenda="mas"]').disabled = borrador.cantidad >= hay;
  document.getElementById("prenda-total").textContent = `S/ ${(precioConRebaja(l, rebajaEscrita()) * borrador.cantidad).toFixed(2)}`;
}
formPrenda.addEventListener("input", (evento) => {
  if (evento.target.name === "tipo") formPrenda.elements.valor.value = "";
  if (evento.target.name !== "nombre") dibujarEditorPrenda();
});
formPrenda.addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-prenda]");
  if (!boton) return;
  if (boton.dataset.prenda === "cancelar") return dialogoPrenda.close();
  borrador.cantidad += boton.dataset.prenda === "mas" ? 1 : -1;
  dibujarEditorPrenda();
});
formPrenda.addEventListener("submit", (evento) => {
  evento.preventDefault();
  const l = prendaEditada, nombre = formPrenda.elements.nombre.value.replace(/\s+/g, " ").trim();
  l.nombre_venta = nombre === String(l.producto).trim() ? "" : nombre;      // vacío = el nombre de siempre
  l.cantidad = borrador.cantidad;
  if (!ventaConPromo()) l.rebaja = rebajaValida(l, rebajaEscrita());
  dialogoPrenda.close();
  dibujarVenta();
});

function limpiarVenta() {
  delete formVenta.dataset.intento;          // la próxima venta es otra
  ventaLineas = [];
  formVenta.reset();
  formVenta.querySelector(".guardado").textContent = "";      // que no quede el "Registrando…" de la anterior
  formVenta.querySelector(".separado-campos").hidden = true;
  dibujarVenta();
}
document.getElementById("venta-cancelar").addEventListener("click", cerrarVenta);

formVenta.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const f = formVenta.elements;
  const mensaje = formVenta.querySelector(".guardado");
  const boton = formVenta.querySelector("button[type=submit]");
  const { total, porcentaje, soles } = totalesVenta();
  const error = (texto) => { mensaje.className = "guardado guardado--error"; mensaje.textContent = texto; };
  if (!ventaLineas.length) return error("Agrega al menos una prenda.");
  if (!f.metodo_pago.value) return error("Elige cómo pagó.");
  if (f.estado.value === "Separado" && Number(f.adelanto.value || 0) > total) return error("El adelanto no puede ser mayor que el total.");

  boton.disabled = true;
  mensaje.className = "guardado";
  mensaje.textContent = "Registrando…";
  formVenta.dataset.intento = formVenta.dataset.intento || codigoEnvio("V");
  const r = await enviar({
    accion: "crearVenta", intento: formVenta.dataset.intento,
    comprobante: f.comprobante.value, entrega: f.entrega.value,
    items: ventaLineas.map((l) => {
      const r = rebajaValida(l);
      return { producto_id: l.producto_id, talla: l.talla, color: l.color, cantidad: l.cantidad, nombre: l.nombre_venta || "",
        descuento: r && r.tipo === "porcentaje" ? r.valor : 0, descuento_soles: r && r.tipo === "soles" ? r.valor : 0 };
    }),
    metodo_pago: f.metodo_pago.value, estado: f.estado.value, descuento: porcentaje, descuento_soles: soles,
    total_esperado: Number(total.toFixed(2)),      // si la hoja calcula otro total, no se registra
    adelanto: Number(f.adelanto.value || 0), fecha_limite: f.fecha_limite.value,
    cliente: f.cliente.value.trim(), celular: f.celular.value.trim(), notas: f.notas.value.trim(),
  });
  boton.disabled = false;
  if (!r.ok) {
    // Cambió un precio o alguien vendió esa prenda recién: traemos lo nuevo para que se vea en la lista
    if (/El total cambió|solo hay|no existe la talla/.test(r.error)) await ponerAlDiaVenta();
    return error(r.error || "No se pudo registrar.");
  }
  limpiarVenta();
  dialogoVenta.close();
  soltarPedidoDelLink();
  mostrarVista("pedidos");                 // si vendió desde Productos, que vea su venta anotada
  refrescarProductos().catch(() => {});    // el stock nuevo llega por detrás, sin hacer esperar
  await ponerAlDia(r);
  // El aviso va en la lista de pedidos, que es lo que queda a la vista
  const aviso = document.getElementById("estado-pedidos");
  aviso.innerHTML = r.repetida
    ? `<b class="texto-gana">La venta ${esc(r.pedido_id)} ya estaba registrada y no se repitió. Si después le cambiaste algo, corrígela aquí.</b>`
    : `<b class="texto-gana">✓ Venta ${esc(r.pedido_id)} registrada (S/ ${total.toFixed(2)}). El stock ya bajó.</b>`;
  // Y se abre su comprobante, listo para mandarlo o imprimirlo
  const cobro = ultimoCobro(r.pedido_id);
  if (cobro) { abrirCobro(cobro.cobro_id); avisoCobro(r.repetida ? "Esta venta ya estaba registrada y no se repitió." : "✓ Venta registrada. El stock ya bajó."); }
});

// Alguien cambió un precio o una promo mientras se armaba la venta: traemos lo
// nuevo y volvemos a poner el precio de cada prenda
async function ponerAlDiaVenta() {
  await Promise.all([refrescarProductos(), cargarPromos()]).catch(() => {});
  ponerPreciosVenta();
}
function ponerPreciosVenta() {
  ventaLineas.forEach((l) => {
    const p = productos.find((x) => x.id === l.producto_id);
    if (p) l.precio = precioDeVenta(p);
  });
  dibujarVenta();
}

// ----- 3b. CAMBIAR PRENDAS DE UN PEDIDO -----
let edicion = null;    // { pedido_id, lineas, apartadas, vigentes, promos }

function dibujarEdicion(form) {
  const apartadoDe = (l) => edicion.apartadas[`${l.producto_id}|${l.talla}|${l.color}`] || 0;
  form.querySelector(".prendas-editor").innerHTML = editorPrendasHTML(edicion.lineas, `
    <div class="botones">
      <button type="button" class="btn-principal" data-ed="guardar">Guardar prendas</button>
      <button type="button" class="btn-secundario" data-ed="cancelar">Cancelar</button>
    </div>
    <p class="pedido__ayuda">Si el pedido ya estaba Separado o Pagado, las prendas que quites vuelven al stock y las nuevas salen.</p>`, apartadoDe, edicion.promos);
}

// Cambió la talla/color de una línea: la cantidad no puede pasar del stock de la nueva talla
function cambiarTalla(evento, lineas, redibujar, apartadoDe = () => 0) {
  const select = evento.target.closest("[data-ed-talla]");
  if (!select) return;
  const i = Number(select.closest("[data-i]").dataset.i);
  const [talla, color] = select.value.split("|");
  const l = lineas[i];
  l.talla = talla;
  l.color = color || "";
  l.cantidad = Math.max(1, Math.min(l.cantidad, topeDe(l, apartadoDe(l))));
  // Si ya había otra línea con esa misma talla, las juntamos
  const otra = lineas.findIndex((x, j) => j !== i && x.producto_id === l.producto_id && x.talla === l.talla && x.color === l.color);
  if (otra > -1) { lineas[otra].cantidad += l.cantidad; lineas.splice(i, 1); }
  redibujar();
}
document.getElementById("venta-lineas").addEventListener("change", (evento) => cambiarTalla(evento, ventaLineas, dibujarVenta));
document.getElementById("lista-pedidos").addEventListener("change", (evento) => {
  if (!edicion || !evento.target.closest("[data-ed-talla]")) return;
  const form = evento.target.closest("form");
  const apartadoDe = (l) => edicion.apartadas[`${l.producto_id}|${l.talla}|${l.color}`] || 0;
  cambiarTalla(evento, edicion.lineas, () => dibujarEdicion(form), apartadoDe);
});

document.getElementById("lista-pedidos").addEventListener("click", async (evento) => {
  const boton = evento.target.closest("[data-ed]");
  if (!boton) return;
  const form = boton.closest("form");
  const p = pedidos.find((x) => x.pedido_id === form.dataset.pedido);
  const editor = form.querySelector(".prendas-editor");
  const accion = boton.dataset.ed;

  if (accion === "abrir") {
    if (edicion && edicion.pedido_id !== p.pedido_id) return alert("Termina primero de cambiar el otro pedido.");
    // Si el pedido ya sacó stock, sus prendas están "apartadas": cuentan para el tope
    const apartadas = {};
    p.lineas.forEach((l) => {
      if (l.stock_descontado === true || l.stock_descontado === "TRUE") {
        const k = `${l.producto_id}|${l.talla}|${l.color}`;
        apartadas[k] = (apartadas[k] || 0) + l.cantidad;
      }
    });
    edicion = { pedido_id: p.pedido_id, apartadas, lineas: [], vigentes: promosDelPedido(p) };
    edicion.promos = p.descuento || p.lineas.some((l) => l.descuento_prenda) ? [] : edicion.vigentes;      // con descuento no se arman tríos
    // Con una promo, la misma prenda puede venir en 2 filas (distinto céntimo): sumarLinea las junta.
    // El precio que usamos es el de la prenda suelta; la promo se vuelve a calcular.
    p.lineas.forEach((l) => sumarLinea(edicion.lineas, { producto_id: l.producto_id, producto: l.producto, talla: String(l.talla),
      color: String(l.color || ""), cantidad: l.cantidad, precio: Number((l.promo_id ? l.precio_antes : l.precio) || 0) }));
    editor.hidden = false;
    form.querySelector(":scope > .boleta").hidden = true;
    boton.hidden = true;
    dibujarEdicion(form);
    return;
  }
  if (!edicion || edicion.pedido_id !== p.pedido_id) return;

  const cerrarEdicion = () => {
    edicion = null;
    editor.hidden = true;
    editor.innerHTML = "";
    form.querySelector(":scope > .boleta").hidden = false;
    form.querySelector(".btn-cambiar-prendas").hidden = false;
  };
  if (accion === "cancelar") return cerrarEdicion();
  if (accion === "guardar") {
    const mensaje = form.querySelector(".guardado");
    if (!edicion.lineas.length) {
      mensaje.className = "guardado guardado--error";
      mensaje.textContent = esAdmin() ? "El pedido debe tener al menos una prenda. Si ya no quiere nada, márcalo como Cancelado."
        : "El pedido debe tener al menos una prenda. Si ya no quiere nada, la administradora debe cancelarlo.";
      return;
    }
    boton.disabled = true;
    mensaje.className = "guardado";
    mensaje.textContent = "Guardando prendas…";
    const r = await enviar({
      accion: "editarLineas", pedido_id: p.pedido_id,
      items: edicion.lineas.map(({ producto_id, talla, color, cantidad }) => ({ producto_id, talla, color, cantidad })),
    });
    boton.disabled = false;
    if (!r.ok) {
      mensaje.className = "guardado guardado--error";
      mensaje.textContent = r.error || "No se pudo guardar.";
      return;
    }
    const id = p.pedido_id;
    edicion = null;
    refrescarProductos().catch(() => {});
    form.closest("dialog").close();
    await ponerAlDia(r);
    avisoPedidos(`✓ Prendas del pedido ${id} cambiadas. El stock ya se acomodó.`);
    return;
  }
  // − / + / ✕ / agregar
  const apartadoDe = (l) => edicion.apartadas[`${l.producto_id}|${l.talla}|${l.color}`] || 0;
  await accionEditor(evento, edicion.lineas, () => dibujarEdicion(form), apartadoDe, edicion.promos);
});

// ===== ARRANCAR: ¿ya tiene clave guardada? =====
// Va al FINAL a propósito: abrirPanel usa cosas que se crean a lo largo de este archivo
// (como los atajos). Arriba todavía no existían, y por eso la copia guardada no llegaba a verse.
if (localStorage.getItem(BOLSILLO)) {
  abrirPanel();
} else {
  document.getElementById("puerta").hidden = false;
}
