const URL_API =
  "https://script.google.com/macros/s/AKfycby79s_xxL0QGs5UiMLm-jyk1sxvkCnhnXxY0fYnv4vW1S5jKHCI6-AU10g_dqAti1fq/exec";

// ===== 0. LA "MEMORIA" DEL CATÁLOGO =====
// Aquí guardamos lo que llegó de la hoja y lo que la clienta eligió.
// Cada vez que algo cambia, volvemos a "cocinar" la vitrina desde cero.
let todosLosProductos = [];       // los 141, tal cual llegan del /exec
let categoriaElegida = "Todo";    // qué chip está prendido
let textoBuscado = "";            // lo que se escribió en el buscador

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

  const chips = document.getElementById("chips");
  chips.innerHTML = categorias
    .map((c) => `<button class="chip" data-categoria="${c}">${c}</button>`)
    .join("");

  // Un solo "portero" en la fila escucha los clics de todos los chips
  chips.addEventListener("click", (evento) => {
    const chip = evento.target.closest(".chip");
    if (!chip) return;                       // hizo clic en el espacio entre chips
    categoriaElegida = chip.dataset.categoria;
    actualizarVitrina();
  });
}

// ===== 2. EL BUSCADOR =====
// "input" se dispara con CADA letra que se escribe o se borra.
document.getElementById("buscador").addEventListener("input", (evento) => {
  textoBuscado = evento.target.value;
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

  // 3d. Prender el chip elegido y apagar los demás
  document.querySelectorAll(".chip").forEach((chip) => {
    chip.classList.toggle("chip--activo", chip.dataset.categoria === categoriaElegida);
  });

  // 3e. Contador: cuántos quedaron
  document.getElementById("contador").textContent =
    `${lista.length} producto${lista.length === 1 ? "" : "s"}`;

  mostrarProductos(lista);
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
        <article class="tarjeta">
          <div class="foto">${etiqueta}</div>
          <h2>${p.nombre}</h2>
          ${precioHTML}
        </article>`;
    })
    .join("");
}

// Le da un "número de turno" a cada producto: el más bajo pasa primero.
function prioridad(p) {
  const hayOferta = p.precio_oferta !== "" && p.precio_oferta < p.precio;
  if (hayOferta) return 0;            // Ofertas
  if (p.destacado === true) return 1; // Nuevos
  return 2;                           // Todos los demás
}
