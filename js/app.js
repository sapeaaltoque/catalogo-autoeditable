const URL_API =
  "https://script.google.com/macros/s/AKfycby79s_xxL0QGs5UiMLm-jyk1sxvkCnhnXxY0fYnv4vW1S5jKHCI6-AU10g_dqAti1fq/exec";

// WhatsApp de la tienda: 51 (Perú) + el número, sin espacios ni "+"
const WHATSAPP = "51953137318";
const TIENDA = "Sileliz.mas";

// ===== 0. LA "MEMORIA" DEL CATÁLOGO =====
// Aquí guardamos lo que llegó de la hoja y lo que la clienta eligió.
// Cada vez que algo cambia, volvemos a "cocinar" la vitrina desde cero.
let todosLosProductos = [];       // los 141, tal cual llegan del /exec
let categoriaElegida = "Todo";    // qué chip está prendido
let textoBuscado = "";            // lo que se escribió en el buscador

// "Ver más": mostramos de 12 en 12 (12 entra justo en 2, 3 y 4 columnas)
const DE_A = 12;
let cuantos = DE_A;

fetch(URL_API)
  .then((respuesta) => respuesta.json())
  .then((productos) => {
    console.log("Productos recibidos:", productos);
    // 1. Colador fijo: solo los visibles (esto no cambia con los filtros)
    todosLosProductos = productos.filter((p) => p.visible === true);
    dibujarChips();
    actualizarVitrina();
  })
  .catch((error) => {
    console.error("No se pudieron cargar los productos:", error);
  });

// ===== 1. LOS CHIPS DE CATEGORÍA =====
// map saca la categoría de cada producto (141 fotocopias, con repetidas)
// y new Set() es como un "costal que no acepta repetidos".
function dibujarChips() {
  const categorias = ["Todo", ...new Set(todosLosProductos.map((p) => p.categoria))];

  // El menú desplegable usa la MISMA lista de categorías que los chips
  document.getElementById("selector-categoria").innerHTML = categorias
    .map((c) => `<option value="${c}">${c}</option>`)
    .join("");

  const chips = document.getElementById("chips");
  chips.innerHTML = categorias
    .map((c) => `<button class="chip" data-categoria="${c}">${c}</button>`)
    .join("");

  // Un solo "portero" en la fila escucha los clics de todos los chips
  chips.addEventListener("click", (evento) => {
    const chip = evento.target.closest(".chip");
    if (!chip) return;                       // hizo clic en el espacio entre chips
    categoriaElegida = chip.dataset.categoria;
    cuantos = DE_A;                          // filtro nuevo → empezamos de nuevo con 12
    actualizarVitrina();
  });
}

// ===== 2. EL BUSCADOR =====
// "input" se dispara con CADA letra que se escribe o se borra.
document.getElementById("buscador").addEventListener("input", (evento) => {
  textoBuscado = evento.target.value;
  cuantos = DE_A;
  actualizarVitrina();
});

// Menú desplegable: "change" se dispara cuando eligen otra opción.
// Hace lo mismo que tocar un chip (chips y menú siempre van sincronizados).
document.getElementById("selector-categoria").addEventListener("change", (evento) => {
  categoriaElegida = evento.target.value;
  cuantos = DE_A;
  actualizarVitrina();
  // que vea los resultados desde el primero
  document.getElementById("catalogo").scrollIntoView({ behavior: "smooth", block: "start" });
});

// Botón "Ver más": suma 12 más y vuelve a dibujar
document.getElementById("ver-mas").addEventListener("click", () => {
  cuantos += DE_A;
  actualizarVitrina();
});

// Quita tildes y mayúsculas: "Blúsa" y "blusa" se vuelven iguales.
function limpiar(texto) {
  return String(texto)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

// ===== 3. LA RECETA: colador → colador → fila → fotocopiadora =====
function actualizarVitrina() {
  // 3a. Primer colador: la categoría ("Todo" deja pasar a todos)
  let lista = todosLosProductos.filter(
    (p) => categoriaElegida === "Todo" || p.categoria === categoriaElegida
  );

  // 3b. Segundo colador: el texto del buscador (dentro del nombre)
  const buscado = limpiar(textoBuscado.trim());
  lista = lista.filter((p) => limpiar(p.nombre).includes(buscado));

  // 3c. Fila del banco: Ofertas, luego Nuevos, luego el resto
  lista.sort((a, b) => prioridad(a) - prioridad(b));

  // 3c-bis. El menú desplegable muestra la misma categoría que el chip prendido
  document.getElementById("selector-categoria").value = categoriaElegida;

  // 3d. Prender el chip elegido y apagar los demás
  document.querySelectorAll(".chip").forEach((chip) => {
    chip.classList.toggle("chip--activo", chip.dataset.categoria === categoriaElegida);
  });

  // 3e. Contador: cuántos quedaron
  document.getElementById("contador").textContent =
    `${lista.length} producto${lista.length === 1 ? "" : "s"}`;

  // 3f. slice = cortar un pedazo: solo los primeros "cuantos"
  mostrarProductos(lista.slice(0, cuantos));

  // 3g. ¿Quedan más? Entonces mostramos el botón con cuántos faltan
  const boton = document.getElementById("ver-mas");
  const quedan = lista.length - cuantos;
  boton.hidden = quedan <= 0;
  boton.textContent = `Ver más (${quedan} más)`;
}

// ===== 4. LA FOTOCOPIADORA (igual que antes, ya no filtra ni ordena) =====
function mostrarProductos(lista) {
  const catalogo = document.getElementById("catalogo");

  // Si los coladores no dejaron pasar nada, avisamos en vez de dejar vacío
  if (lista.length === 0) {
    catalogo.innerHTML = `<p class="sin-resultados">No encontramos productos con "${textoBuscado}". Prueba con otra palabra o elige "Todo".</p>`;
    return;
  }

  catalogo.innerHTML = lista
    .map((p) => {
      // ¿Hay oferta? Debe tener precio_oferta y ser menor al precio normal
      const hayOferta = p.precio_oferta !== "" && p.precio_oferta < p.precio;

      // Etiqueta
      let etiqueta = "";
      if (hayOferta) {
        etiqueta = `<span class="etiqueta etiqueta--oferta">Oferta</span>`;
      } else if (p.destacado === true) {
        etiqueta = `<span class="etiqueta etiqueta--nuevo">Nuevo</span>`;
      }

      // Precio
      const precioHTML = hayOferta
        ? `<p class="precio"><span class="precio-oferta">S/ ${p.precio_oferta.toFixed(2)}</span> <s class="precio-antes">S/ ${p.precio.toFixed(2)}</s></p>`
        : `<p class="precio">S/ ${p.precio.toFixed(2)}</p>`;

      // La tarjeta
      return `
        <article class="tarjeta" data-id="${p.id}">
          <div class="foto">${fotoHTML(p, 400)}${etiqueta}</div>
          <h2>${p.nombre}</h2>
          ${precioHTML}
        </article>`;
    })
    .join("");
}

// ===== FOTOS (paso 6b) =====
// En la hoja, foto_url guarda el link que copias de Cloudinary, por ejemplo:
//   https://res.cloudinary.com/TU_CLOUD/image/upload/v123/sileliz/ZA01.jpg
// Antes de "/upload/" metemos una "receta" para que Cloudinary la cocine:
//   f_auto  → el mejor formato para ese celular (WebP/AVIF, más liviano)
//   q_auto  → baja la calidad lo justo, sin que se note
//   c_fill,ar_1:1 → la recorta cuadrada, como el hueco de la tarjeta
//   w_400   → 400 px de ancho (la tarjeta es chica; el detalle pide 800)
function urlFoto(p, ancho) {
  if (!p.foto_url) return "";
  return String(p.foto_url).replace(
    "/upload/",
    `/upload/f_auto,q_auto,c_fill,ar_1:1,w_${ancho}/`
  );
}

// Si hay foto, devuelve la etiqueta <img>; si no, nada (queda el hueco gris)
function fotoHTML(p, ancho) {
  const url = urlFoto(p, ancho);
  if (!url) return "";
  // loading="lazy": la foto se descarga recién cuando la clienta llega a ella
  return `<img src="${url}" alt="${p.nombre}" loading="lazy">`;
}

// Precio que paga la clienta: el de oferta si hay, si no el normal.
function precioFinal(p) {
  const hayOferta = p.precio_oferta !== "" && p.precio_oferta < p.precio;
  return hayOferta ? p.precio_oferta : p.precio;
}

// Le da un "número de turno" a cada producto: el más bajo pasa primero.
function prioridad(p) {
  const hayOferta = p.precio_oferta !== "" && p.precio_oferta < p.precio;
  if (hayOferta) return 0;            // Ofertas
  if (p.destacado === true) return 1; // Nuevos
  return 2;                           // Todos los demás
}

// =====================================================================
// ===== PASO 5: VENTANA DE DETALLE + PEDIDO POR WHATSAPP =====
// Misma idea que la vitrina: guardamos lo que eligió la clienta en
// "notitas" y cada vez que toca algo volvemos a dibujar la ventana.
// =====================================================================
let productoAbierto = null;   // el producto de la ventana
let tallaElegida = null;
let colorElegido = null;

const ventana = document.getElementById("detalle");

// 5.1 Un solo "portero" en la grilla: ¿tocaron una tarjeta? → abrir su detalle
document.getElementById("catalogo").addEventListener("click", (evento) => {
  const tarjeta = evento.target.closest(".tarjeta");
  if (!tarjeta) return;
  abrirDetalle(tarjeta.dataset.id);
});

function abrirDetalle(id) {
  // find = como filter, pero se detiene en el PRIMERO que encuentra
  productoAbierto = todosLosProductos.find((p) => p.id === id);

  // Las tallas de zapatos llegan como número (35) y las de los chips como texto ("35").
  // String() las vuelve texto a todas para que se puedan comparar con ===
  productoAbierto.variantes = (productoAbierto.variantes || []).map((v) => ({
    ...v,
    talla: String(v.talla),
    color: String(v.color),
  }));
  const variantes = productoAbierto.variantes;

  // Si solo hay una talla (ej. "Única") o un color, lo elegimos de una vez
  const tallas = sinRepetir(variantes.map((v) => v.talla));
  const colores = sinRepetir(variantes.map((v) => v.color));
  tallaElegida = tallas.length === 1 ? tallas[0] : null;
  colorElegido = colores.length === 1 ? colores[0] : null;

  dibujarDetalle();
  ventana.showModal();
}

// 5.2 Cerrar: con la ✕, tocando el fondo oscuro, o con Esc (eso ya viene gratis)
document.getElementById("detalle-cerrar").addEventListener("click", () => ventana.close());
ventana.addEventListener("click", (evento) => {
  if (evento.target === ventana) ventana.close();   // tocó el fondo, no la caja
});

// 5.3 Elegir talla o color (otro portero, ahora dentro de la ventana)
document.getElementById("detalle-cuerpo").addEventListener("click", (evento) => {
  const chip = evento.target.closest(".chip");
  if (!chip || chip.disabled) return;
  if (chip.dataset.talla) tallaElegida = chip.dataset.talla;
  if (chip.dataset.color) colorElegido = chip.dataset.color;
  dibujarDetalle();
});

// 5.4 Dibuja la ventana según lo que está elegido
function dibujarDetalle() {
  const p = productoAbierto;
  const variantes = p.variantes || [];
  const hayOferta = p.precio_oferta !== "" && p.precio_oferta < p.precio;

  // ¿Cuántas quedan? suma el stock de las variantes que cumplen la condición
  const stockDe = (condicion) =>
    variantes.filter(condicion).reduce((suma, v) => suma + Number(v.stock || 0), 0);

  // Chips de talla: se apaga la talla que no tiene stock en ningún color
  const tallasHTML = sinRepetir(variantes.map((v) => v.talla))
    .map((t) => {
      const agotada = stockDe((v) => v.talla === t) === 0;
      const activa = t === tallaElegida ? "chip--activo" : "";
      return `<button class="chip ${activa}" data-talla="${t}" ${agotada ? "disabled" : ""}>${t}</button>`;
    })
    .join("");

  // Chips de color: se apaga el color sin stock en la talla elegida
  const coloresHTML = sinRepetir(variantes.map((v) => v.color))
    .map((c) => {
      const agotado = stockDe((v) => v.color === c && (!tallaElegida || v.talla === tallaElegida)) === 0;
      const activo = c === colorElegido ? "chip--activo" : "";
      return `<button class="chip ${activo}" data-color="${c}" ${agotado ? "disabled" : ""}>${c}</button>`;
    })
    .join("");

  // La variante exacta (talla + color) para saber su stock
  const elegida = variantes.find((v) => v.talla === tallaElegida && v.color === colorElegido);
  let stockHTML = "";
  if (elegida) {
    const quedan = Number(elegida.stock || 0);
    stockHTML = quedan === 0
      ? `<p class="stock stock--pocas">Agotado en esta talla y color</p>`
      : `<p class="stock ${quedan <= 3 ? "stock--pocas" : ""}">Quedan ${quedan}</p>`;
  }

  const precioHTML = hayOferta
    ? `<p class="precio"><span class="precio-oferta">S/ ${p.precio_oferta.toFixed(2)}</span> <s class="precio-antes">S/ ${p.precio.toFixed(2)}</s></p>`
    : `<p class="precio">S/ ${p.precio.toFixed(2)}</p>`;

  document.getElementById("detalle-cuerpo").innerHTML = `
    <div class="foto">${fotoHTML(p, 800)}</div>
    <div class="detalle__info">
      <h2>${p.nombre}</h2>
      ${precioHTML}
      ${p.descripcion ? `<p>${p.descripcion}</p>` : ""}
      ${variantes.length ? `
        <p class="opcion-titulo">Talla</p>
        <div class="opciones">${tallasHTML}</div>
        <p class="opcion-titulo">Color</p>
        <div class="opciones">${coloresHTML}</div>
        ${stockHTML}` : `<p class="stock">Consulta tallas y colores por WhatsApp.</p>`}
    </div>
  `;

  actualizarBotonWhatsApp(elegida, variantes.length > 0);
}

// 5.5 El botón verde: se prende solo cuando ya se puede pedir
function actualizarBotonWhatsApp(elegida, tieneVariantes) {
  const boton = document.getElementById("btn-whatsapp");
  const p = productoAbierto;
  const listo = !tieneVariantes || (elegida && Number(elegida.stock) > 0);

  // ¿No queda ninguna unidad en ninguna talla? Entonces está agotado
  const agotadoTodo = tieneVariantes && p.variantes.every((v) => Number(v.stock || 0) === 0);

  if (!listo) {
    boton.textContent = agotadoTodo ? "Agotado" : "Elige talla y color";
    boton.classList.add("btn-whatsapp--apagado");
    boton.removeAttribute("href");
    return;
  }

  // El mensaje ya escrito. \n = salto de línea
  let mensaje = `Hola ${TIENDA} 👋 Quiero pedir:\n• ${p.nombre}`;
  if (tieneVariantes) mensaje += `\n• Talla: ${tallaElegida}\n• Color: ${colorElegido}`;
  mensaje += `\n• Precio: S/ ${precioFinal(p).toFixed(2)}\n¿Está disponible?`;

  // encodeURIComponent "empaqueta" el texto para que viaje dentro del link
  // (los espacios, tildes y saltos de línea no pueden ir sueltos en una URL)
  boton.href = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}`;
  boton.textContent = "Pedir por WhatsApp";
  boton.classList.remove("btn-whatsapp--apagado");
}

// Costal sin repetidos, pero devuelto como lista normal
function sinRepetir(lista) {
  return [...new Set(lista)];
}
