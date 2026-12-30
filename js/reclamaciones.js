// =====================================================================
// ===== LIBRO DE RECLAMACIONES =====
// Manzanita: es el cuaderno de la tienda, pero en la web. La clienta llena la hoja,
// Apps Script la anota en la pestaña "Reclamos" y le devuelve su número.
// Los datos de la tienda salen de js/config.js (CONFIG.libro y CONFIG.direccion).
// =====================================================================
const formulario = document.getElementById("formulario");
const cajaError = document.getElementById("error");
const botonEnviar = document.getElementById("enviar");
const LIBRO = CONFIG.libro || {};

document.title = `Libro de Reclamaciones | ${CONFIG.nombre}`;
document.getElementById("proveedor").textContent =
  [CONFIG.nombre, LIBRO.razonSocial, LIBRO.ruc && `RUC ${LIBRO.ruc}`, CONFIG.direccion].filter((x) => x).join(" · ");

// Un código por hoja: si se corta el internet y toca "Enviar" otra vez, no se anota doble
const intento = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

formulario.addEventListener("submit", async (evento) => {
  evento.preventDefault();                       // que no recargue la página
  const datos = Object.fromEntries(new FormData(formulario));
  cajaError.hidden = true;
  botonEnviar.disabled = true;
  botonEnviar.textContent = "Enviando…";
  try {
    const respuesta = await fetch(CONFIG.urlApi, {
      method: "POST",
      body: JSON.stringify({ accion: "registrarReclamo", reclamo: { ...datos, intento } }),
    });
    const r = await respuesta.json();
    if (!r.ok || !r.numero) throw new Error(String(r.error || "").replace(/^Error: /, ""));
    mostrarConstancia(datos, r);
  } catch (error) {
    // Solo decimos "registrado" cuando la tienda contestó con un número
    cajaError.textContent = `No pudimos registrar tu reclamo. ${/^(Falta|Revisa|Elige)/.test(error.message) ? error.message + "." :
      `Revisa tu internet y toca Enviar otra vez. Si sigue igual, escríbenos por WhatsApp al ${CONFIG.whatsapp.replace(/^51/, "")}.`}`;
    cajaError.hidden = false;
    cajaError.scrollIntoView({ block: "center" });
  } finally {
    botonEnviar.disabled = false;
    botonEnviar.textContent = "Enviar";
  }
});

function mostrarConstancia(d, r) {
  document.getElementById("constancia-titulo").textContent = `Hoja de Reclamación N.º ${r.numero}`;
  document.getElementById("constancia-texto").textContent =
    `Tu ${d.tipo === "Queja" ? "queja quedó registrada" : "reclamo quedó registrado"}. ` +
    `Te responderemos a ${d.correo} en un plazo máximo de 15 días hábiles. ` +
    (r.correo_enviado ? "También te enviamos una copia a ese correo." : "Guarda tu copia con el botón de abajo.");
  const lista = document.getElementById("constancia-datos");
  [
    ["Fecha", r.fecha], ["Tipo", d.tipo], ["Nombre", d.nombre], ["Documento", d.documento], ["Domicilio", d.domicilio],
    ["Teléfono", d.telefono], ["Correo", d.correo], ["Padre, madre o apoderado", d.apoderado], [d.bien, d.descripcion],
    ["Monto", d.monto && `S/ ${d.monto}`], ["Código de pedido", d.pedido_codigo],
    ["Detalle", d.detalle], ["Pedido del consumidor", d.pedido_cliente],
  ].filter(([, valor]) => valor).forEach(([titulo, valor]) => {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = titulo;
    dd.textContent = valor;                      // textContent: lo que escribió nunca se vuelve código
    lista.append(dt, dd);
  });
  formulario.hidden = true;
  const constancia = document.getElementById("constancia");
  constancia.hidden = false;
  window.scrollTo(0, 0);
  constancia.focus({ preventScroll: true });
}

document.getElementById("imprimir").addEventListener("click", () => window.print());
