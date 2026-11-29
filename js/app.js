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

  catalogo.innerHTML = productos
    .map(
      (p) => `
    <article class="tarjeta">
      <div class="foto"></div>
      <h2>${p.nombre}</h2>                               
      <p class="precio">S/ ${p.precio.toFixed(2)}</p>
    </article>
  `,
    )
    .join("");
}
