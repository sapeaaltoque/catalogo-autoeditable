// ===== PANEL DE LA DUEÑA (paso 6c, parte 1) =====
// Misma URL que el catálogo: con GET lee, con POST guarda.
const URL_API =
  "https://script.google.com/macros/s/AKfycby79s_xxL0QGs5UiMLm-jyk1sxvkCnhnXxY0fYnv4vW1S5jKHCI6-AU10g_dqAti1fq/exec";

// La clave se guarda en el "bolsillo" del navegador (localStorage)
// para no pedirla cada vez. "Salir del panel" la borra.
const BOLSILLO = "sapeaaltoque-clave";

let productos = [];   // TODOS, también los ocultos (el panel sí los ve)

// ===== 1. ¿Ya tiene clave guardada? =====
if (localStorage.getItem(BOLSILLO)) {
  abrirPanel();
} else {
  document.getElementById("puerta").hidden = false;
}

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
    abrirPanel();
  } else {
    aviso.textContent = respuesta.error || "No se pudo entrar";
  }
});

document.getElementById("salir").addEventListener("click", () => {
  localStorage.removeItem(BOLSILLO);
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
    return await r.json();
  } catch (error) {
    return { ok: false, error: "Sin conexión. Intenta de nuevo." };
  }
}

// ===== 4. Abrir el panel: traer productos y dibujar la lista =====
async function abrirPanel() {
  document.getElementById("panel").hidden = false;
  const r = await fetch(URL_API);
  productos = await r.json();
  dibujarLista();
}

document.getElementById("buscador-panel").addEventListener("input", dibujarLista);

function limpiar(texto) {
  return String(texto).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function dibujarLista() {
  const buscado = limpiar(document.getElementById("buscador-panel").value.trim());
  const lista = productos.filter(
    (p) => limpiar(p.nombre).includes(buscado) || limpiar(p.id).includes(buscado)
  );

  document.getElementById("estado").textContent =
    `${lista.length} de ${productos.length} productos · toca uno para editarlo`;

  // map = fotocopiadora: un <details> por producto
  document.getElementById("lista").innerHTML = lista.map(itemHTML).join("");
}

// ===== 5. Cómo se ve cada producto =====
function itemHTML(p) {
  const stockTotal = (p.variantes || []).reduce((s, v) => s + Number(v.stock || 0), 0);
  const foto = p.foto_url
    ? `style="background-image:url('${String(p.foto_url).replace("/upload/", "/upload/f_auto,q_auto,c_fill,w_96,h_96/")}')"`
    : "";

  // Una cajita de stock por cada talla + color
  const stocks = (p.variantes || [])
    .map((v) => `
      <label class="campo">${v.talla} · ${v.color}
        <input type="number" min="0" step="1" inputmode="numeric"
               data-talla="${v.talla}" data-color="${v.color}" value="${v.stock}">
      </label>`)
    .join("");

  return `
    <details class="item ${p.visible ? "" : "item--oculto"}">
      <summary>
        <span class="item__foto" ${foto}></span>
        <span class="item__texto">
          <p class="item__nombre">${p.nombre}</p>
          <p class="item__datos">${p.id} · S/ ${Number(p.precio).toFixed(2)} · ${stockTotal} en stock${p.visible ? "" : " · OCULTO"}</p>
        </span>
      </summary>

      <form class="editar" data-id="${p.id}">
        <div class="campos">
          <label class="campo">Precio (S/)
            <input name="precio" type="number" min="0" step="0.01" inputmode="decimal" value="${p.precio}" required>
          </label>
          <label class="campo">Precio oferta (vacío = sin oferta)
            <input name="precio_oferta" type="number" min="0" step="0.01" inputmode="decimal" value="${p.precio_oferta}">
          </label>
        </div>

        <div class="interruptores">
          <label><input name="visible" type="checkbox" ${p.visible ? "checked" : ""}> Visible</label>
          <label><input name="destacado" type="checkbox" ${p.destacado ? "checked" : ""}> Nuevo</label>
        </div>

        ${stocks ? `<p class="subtitulo">Stock por talla</p><div class="stocks">${stocks}</div>` : ""}

        <button class="btn-principal" type="submit">Guardar</button>
        <p class="guardado"></p>
      </form>
    </details>`;
}

// ===== 6. Guardar: un solo "portero" para todos los formularios =====
document.getElementById("lista").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const form = evento.target;
  const id = form.dataset.id;
  const mensaje = form.querySelector(".guardado");
  const boton = form.querySelector("button");

  // 6a. Juntamos lo que escribió la dueña (form.elements = las cajitas del formulario, por su "name")
  const oferta = form.elements.precio_oferta.value;
  const cambios = {
    precio: Number(form.elements.precio.value),
    precio_oferta: oferta === "" ? "" : Number(oferta),
    visible: form.elements.visible.checked,
    destacado: form.elements.destacado.checked,
  };
  const variantes = [...form.querySelectorAll("[data-talla]")].map((input) => ({
    talla: input.dataset.talla,
    color: input.dataset.color,
    stock: Number(input.value || 0),
  }));

  // 6b. Revisión rápida antes de mandar
  if (cambios.precio_oferta !== "" && cambios.precio_oferta >= cambios.precio) {
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = "La oferta debe ser menor que el precio.";
    return;
  }

  // 6c. Mandamos el sobre
  boton.disabled = true;
  mensaje.className = "guardado";
  mensaje.textContent = "Guardando…";
  const r = await enviar({ accion: "guardarProducto", id, producto: cambios, variantes });
  boton.disabled = false;

  if (r.ok) {
    // Actualizamos nuestra copia para que el resumen muestre lo nuevo
    const p = productos.find((x) => x.id === id);
    Object.assign(p, cambios);
    variantes.forEach((v) => {
      const original = p.variantes.find((x) => String(x.talla) === v.talla && String(x.color) === v.color);
      if (original) original.stock = v.stock;
    });
    mensaje.className = "guardado guardado--ok";
    mensaje.textContent = "✓ Guardado. El catálogo ya lo muestra.";
    const datos = form.closest(".item").querySelector(".item__datos");
    const stockTotal = p.variantes.reduce((s, v) => s + Number(v.stock || 0), 0);
    datos.textContent = `${p.id} · S/ ${p.precio.toFixed(2)} · ${stockTotal} en stock${p.visible ? "" : " · OCULTO"}`;
    form.closest(".item").classList.toggle("item--oculto", !p.visible);
  } else {
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = r.error || "No se pudo guardar.";
    if (r.error === "Clave incorrecta") {
      localStorage.removeItem(BOLSILLO);
    }
  }
});
