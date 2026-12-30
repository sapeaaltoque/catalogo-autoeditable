// =====================================================================
// ===== AGENDA TU VISITA =====
// Manzanita: es el cuaderno de citas de la tienda. La clienta elige el día y la hora
// aproximada, deja su nombre, y pasan dos cosas: se abre WhatsApp con el mensaje escrito
// (como en los pedidos) y la visita aparece en el panel (pestaña Pedidos).
// Los días y horas salen de js/config.js (CONFIG.visitas). Sin esa ficha, no se muestra.
// Los días sueltos que no abren los elige la administradora en el panel.
// =====================================================================
if (CONFIG.visitas) {
  const ventana = document.getElementById("visita");
  const formulario = document.getElementById("form-visita");
  const { nombre, apellido, dia, hora, web } = formulario.elements;
  const error = document.getElementById("visita-error");
  const boton = document.getElementById("visita-enviar");
  const lista = document.getElementById("visita-lista");
  let codigo = "";                 // uno por visita: si se corta el internet y reintenta, no se anota doble

  let mensajeAbierto = "";         // el último mensaje que ya mandamos a WhatsApp (para no abrirlo dos veces)
  let cerrados = null;             // días que la tienda no abre (null = todavía no llegan)

  function traerCerrados() {
    return fetch(CONFIG.urlApi + "?hoja=cerrados")
      .then((r) => r.json())
      // Solo textos: el Apps Script viejo contesta productos
      .then((dias) => { cerrados = Array.isArray(dias) ? dias.filter((d) => typeof d === "string") : []; })
      .catch(() => { cerrados = cerrados || []; })
      .then(llenarDias);
  }

  // "15:30" ↔ minutos del día, para poder sumar de media en media hora
  const aMinutos = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
  const aHora = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const textoHora = (h) => `${Number(h.slice(0, 2)) % 12 || 12}:${h.slice(3)} ${Number(h.slice(0, 2)) < 12 ? "a. m." : "p. m."}`;
  const textoDia = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  // Las medias horas en que la tienda está abierta ese día (hoy: solo las que faltan)
  function horasDe(d) {
    const abre = CONFIG.visitas.horas[new Date(`${d}T12:00:00Z`).getUTCDay()];
    if (!abre || cerrados.includes(d)) return [];
    const ahora = d === diaPeru() ? aMinutos(new Date().toLocaleTimeString("en-GB", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit" })) : -1;
    const horas = [];
    for (let m = aMinutos(abre[0]); m <= aMinutos(abre[1]) - 30; m += 30) if (m > ahora) horas.push(aHora(m));
    return horas;
  }

  function llenarDias() {
    dia.disabled = !cerrados;
    if (!cerrados) {
      dia.replaceChildren(new Option("Cargando días…", ""));
      return llenarHoras();
    }
    const antes = [dia.value, hora.value];       // si ya había elegido, no se lo borramos
    const hoy = diaPeru();
    const dias = [];
    for (let i = 0; i < (CONFIG.visitas.dias || 14); i++) {
      const f = new Date(`${hoy}T12:00:00Z`);
      f.setUTCDate(f.getUTCDate() + i);
      const d = f.toISOString().slice(0, 10);
      if (horasDe(d).length) dias.push(new Option((i === 0 ? "Hoy, " : i === 1 ? "Mañana, " : "") + textoDia(d), d));
    }
    dia.replaceChildren(new Option("Elige el día", ""), ...dias);
    if (dias.some((o) => o.value === antes[0])) dia.value = antes[0];
    llenarHoras();
    if ([...hora.options].some((o) => o.value === antes[1])) hora.value = antes[1];
  }
  function llenarHoras() {
    hora.replaceChildren(new Option(dia.value ? "Elige la hora" : "Primero elige el día", ""),
      ...(dia.value ? horasDe(dia.value).map((h) => new Option(textoHora(h), h)) : []));
    hora.disabled = !dia.value;
  }
  dia.addEventListener("change", llenarHoras);
  llenarDias();
  traerCerrados();

  document.getElementById("visita-direccion").textContent = CONFIG.direccion || "";
  document.getElementById("visita-franja").hidden = false;
  document.getElementById("abrir-visita").addEventListener("click", () => {
    if (!lista.hidden || !codigo) {              // primera vez, o ya agendó una: hoja en blanco
      codigo = `V-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
      mensajeAbierto = "";
      formulario.reset();
      llenarDias();
      formulario.hidden = false;
      lista.hidden = true;
    }
    error.hidden = true;
    ventana.showModal();
  });
  document.getElementById("visita-cerrar").addEventListener("click", () => ventana.close());
  document.getElementById("visita-listo").addEventListener("click", () => ventana.close());
  ventana.addEventListener("click", (evento) => { if (evento.target === ventana) ventana.close(); });

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();                     // que no recargue la página
    error.hidden = true;
    boton.disabled = true;
    boton.textContent = "Agendando…";
    const visita = { visita_id: codigo, nombre: nombre.value.trim(), apellido: apellido.value.trim(), dia: dia.value, hora: hora.value, web: web.value };
    // WhatsApp se abre AL TOQUE: si esperáramos a la hoja, el celular bloquearía la ventana
    const mensaje = `Hola ${CONFIG.nombre}, soy ${visita.nombre} ${visita.apellido}. Quiero visitar la tienda el ${textoDia(visita.dia)}, a las ${textoHora(visita.hora)} aproximadamente.`;
    const wa = `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(mensaje)}`;
    document.getElementById("visita-wa").href = wa;
    if (mensaje !== mensajeAbierto) window.open(wa, "_blank", "noopener");
    mensajeAbierto = mensaje;
    try {
      // keepalive = termina de anotarla aunque la página se vaya a WhatsApp
      const respuesta = await fetch(CONFIG.urlApi, { method: "POST", keepalive: true, body: JSON.stringify({ accion: "registrarVisita", visita }) });
      const r = await respuesta.json();
      if (!r.ok) throw new Error(String(r.error || "").replace(/^Error: /, ""));
      // Solo decimos "agendada" cuando la hoja contestó que sí
      document.getElementById("visita-resumen").textContent = `${visita.nombre}, te esperamos el ${textoDia(visita.dia)}, a las ${textoHora(visita.hora)} aproximadamente.`;
      formulario.hidden = true;
      lista.hidden = false;
      lista.focus();
    } catch (e) {
      if (/no abrimos/.test(e.message)) traerCerrados();
      error.textContent = /^(Falta|Elige)/.test(e.message) ? `${e.message}.`
        : "Tu visita todavía no quedó anotada en nuestra agenda. Si ya enviaste el mensaje de WhatsApp, te respondemos por ahí. Si no, revisa tu internet y toca el botón otra vez.";
      error.hidden = false;
    } finally {
      boton.disabled = false;
      boton.textContent = "Agendar por WhatsApp";
    }
  });
}
