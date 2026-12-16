// ===== PANEL DE LA DUEÑA (paso 6c, parte 1) =====
// Misma URL que el catálogo: con GET lee, con POST guarda.
const URL_API =
  "https://script.google.com/macros/s/AKfycby79s_xxL0QGs5UiMLm-jyk1sxvkCnhnXxY0fYnv4vW1S5jKHCI6-AU10g_dqAti1fq/exec";

// La clave se guarda en el "bolsillo" del navegador (localStorage)
// para no pedirla cada vez. "Salir del panel" la borra.
const BOLSILLO = "sapeaaltoque-clave";

let productos = [];   // TODOS, también los ocultos (el panel sí los ve)

// Páginas: como un libro, mostramos 10 productos por "hoja"
const POR_PAGINA = 10;
let pagina = 1;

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

  // Las categorías que ya existen, como sugerencias del formulario "Agregar"
  const categorias = [...new Set(productos.map((p) => p.categoria))].sort();
  document.getElementById("categorias").innerHTML =
    categorias.map((c) => `<option value="${c}">`).join("");
}

// Al buscar, volvemos a la página 1 (si no, podrías quedar en una página vacía)
document.getElementById("buscador-panel").addEventListener("input", () => {
  pagina = 1;
  dibujarLista();
});

// Botones Anterior / Siguiente: un solo "portero" para los dos
document.getElementById("paginas").addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-ir]");
  if (!boton || boton.disabled) return;
  pagina += Number(boton.dataset.ir);      // -1 = Anterior, +1 = Siguiente
  dibujarLista();
  document.getElementById("buscador-panel").scrollIntoView({ behavior: "smooth" });
});

function limpiar(texto) {
  return String(texto).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function dibujarLista() {
  const buscado = limpiar(document.getElementById("buscador-panel").value.trim());
  const lista = productos.filter(
    (p) => limpiar(p.nombre).includes(buscado) || limpiar(p.id).includes(buscado)
  );

  // ¿Cuántas páginas salen? Math.ceil redondea hacia arriba: 142 / 10 = 14.2 → 15
  const totalPaginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  pagina = Math.min(Math.max(pagina, 1), totalPaginas);   // que no se pase de los bordes

  // slice = "cortar un pedazo": de la posición inicio hasta fin (sin incluir fin)
  //   página 1 → slice(0, 10) · página 2 → slice(10, 20) · ...
  const inicio = (pagina - 1) * POR_PAGINA;
  const pedazo = lista.slice(inicio, inicio + POR_PAGINA);

  document.getElementById("estado").textContent =
    `${lista.length} de ${productos.length} productos · toca uno para editarlo`;

  // map = fotocopiadora: un <details> por producto (solo los de esta página)
  document.getElementById("lista").innerHTML = pedazo.map(itemHTML).join("");

  document.getElementById("paginas").innerHTML = `
    <button class="pagina-btn" data-ir="-1" ${pagina === 1 ? "disabled" : ""}>← Anterior</button>
    <span>Página ${pagina} de ${totalPaginas}</span>
    <button class="pagina-btn" data-ir="1" ${pagina === totalPaginas ? "disabled" : ""}>Siguiente →</button>`;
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

        <label class="cambiar-foto">${p.foto_url ? "Cambiar foto" : "Agregar foto"}
          <input name="foto" type="file" accept="image/*">
        </label>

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

  // 6c. Mandamos el sobre (si eligió foto nueva, primero la subimos)
  boton.disabled = true;
  mensaje.className = "guardado";
  const archivo = form.elements.foto.files[0];
  if (archivo) {
    mensaje.textContent = "Subiendo foto…";
    const subida = await subirFoto(archivo, id);
    if (!subida.ok) {
      boton.disabled = false;
      mensaje.className = "guardado guardado--error";
      mensaje.textContent = subida.error;
      return;
    }
    cambios.foto_url = subida.url;
  }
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

// =====================================================================
// ===== PARTE 2: AGREGAR PRODUCTO CON FOTO =====
// Receta: 1) crear la fila → el script nos da el id (ej. ZA07)
//         2) pedir el "ticket sellado" y subir la foto a Cloudinary como ZA07
//         3) guardar el link de la foto en la fila
// =====================================================================
const CLOUD_NAME = "flgsvzzd";
const formAgregar = document.getElementById("form-agregar");

// Vista previa: apenas elige la foto, se ve en el cuadro
formAgregar.elements.foto.addEventListener("change", (evento) => {
  const archivo = evento.target.files[0];
  const vista = document.getElementById("vista-previa");
  if (!archivo) return;
  vista.src = URL.createObjectURL(archivo);   // un link temporal a la foto del celular
  vista.hidden = false;
});

formAgregar.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const f = formAgregar.elements;
  const mensaje = formAgregar.querySelector(".guardado");
  const boton = formAgregar.querySelector("button");
  const archivo = f.foto.files[0];

  // Las tallas llegan como texto "L, XL, 2XL" → las separamos con split
  const tallas = f.tallas.value.split(",").map((t) => t.trim()).filter((t) => t !== "");
  const producto = {
    nombre: f.nombre.value.trim(),
    categoria: f.categoria.value.trim(),
    precio: Number(f.precio.value),
    descripcion: f.descripcion.value.trim(),
    visible: f.visible.checked,
    destacado: f.destacado.checked,
  };
  const variantes = tallas.map((talla) => ({
    talla,
    color: f.color.value.trim(),
    stock: Number(f.stock.value || 0),
  }));

  if (!archivo) {
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = "Falta la foto 📷";
    return;
  }

  boton.disabled = true;
  mensaje.className = "guardado";

  // 1) Crear la fila
  mensaje.textContent = "Creando producto…";
  const creado = await enviar({ accion: "crearProducto", producto, variantes });
  if (!creado.ok) return fallo(creado.error);

  // 2) Subir la foto con el nombre del id
  mensaje.textContent = `Subiendo foto de ${creado.id}…`;
  const subida = await subirFoto(archivo, creado.id);
  if (!subida.ok) return fallo(`${creado.id} se creó, pero la foto no subió: ${subida.error}. Ábrelo abajo y usa "Agregar foto".`);

  // 3) Guardar el link en la fila
  mensaje.textContent = "Guardando foto…";
  const guardado = await enviar({ accion: "guardarProducto", id: creado.id, producto: { foto_url: subida.url } });
  if (!guardado.ok) return fallo(guardado.error);

  // ¡Listo! Lo sumamos a la lista y limpiamos el formulario
  productos.push({ ...producto, id: creado.id, precio_oferta: "", foto_url: subida.url, variantes });
  formAgregar.reset();
  document.getElementById("vista-previa").hidden = true;
  boton.disabled = false;
  mensaje.className = "guardado guardado--ok";
  mensaje.textContent = `✓ ${creado.id} agregado. Ya está en el catálogo.`;
  pagina = Math.ceil(productos.length / POR_PAGINA);   // el nuevo quedó al final: vamos a la última página
  dibujarLista();

  function fallo(texto) {
    boton.disabled = false;
    mensaje.className = "guardado guardado--error";
    mensaje.textContent = texto || "Algo falló. Intenta de nuevo.";
    if (creado && creado.ok) abrirPanel();   // recarga la lista por si quedó a medias
  }
});

// ===== Subir una foto a Cloudinary (la usan "Agregar" y "Cambiar foto") =====
async function subirFoto(archivo, id) {
  // a) Pedimos el ticket sellado al Apps Script (pide la clave)
  const ticket = await enviar({ accion: "firmarSubida", id });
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
