const URL_API =
  "https://script.google.com/macros/s/AKfycby79s_xxL0QGs5UiMLm-jyk1sxvkCnhnXxY0fYnv4vW1S5jKHCI6-AU10g_dqAti1fq/exec";

fetch(URL_API)
  .then((respuesta) => respuesta.json())
  .then((productos) => {
    console.log("Productos recibidos:", productos);
    mostrarProductos(productos);
  })
  .catch((error) => {
    console.error("No se pudieron cargar los productos:", error);
  });

function mostrarProductos(productos) {
  const catalogo = document.getElementById("catalogo");

  // 1. Colador: solo pasan los que tienen la casilla visible marcada
  const visibles = productos.filter((p) => p.visible === true);

  catalogo.innerHTML = visibles
    .map((p) => {
      // 2. ¿Hay oferta? Debe tener precio_oferta y ser menor al precio normal
      const hayOferta = p.precio_oferta !== "" && p.precio_oferta < p.precio;

      // 3. Etiqueta
      let etiqueta = "";
      if (hayOferta) {
        etiqueta = `<span class="etiqueta etiqueta--oferta">Oferta</span>`;
      } else if (p.destacado === true) {
        etiqueta = `<span class="etiqueta etiqueta--nuevo">Nuevo</span>`;
      }

      // 4. Precio
      const precioHTML = hayOferta
        ? `<p class="precio"><span class="precio-oferta">S/ ${p.precio_oferta.toFixed(2)}</span> <s class="precio-antes">S/ ${p.precio.toFixed(2)}</s></p>`
        : `<p class="precio">S/ ${p.precio.toFixed(2)}</p>`;

      // 5. La tarjeta (con llaves { } hay que escribir return)
      return `
        <article class="tarjeta">
          <div class="foto">${etiqueta}</div>
          <h2>${p.nombre}</h2>
          ${precioHTML}
        </article>`;
    })
    .join("");
}
