// =====================================================================
// ===== VENTAS REALIZADAS: una tarjeta por venta y su ventana =====
// Manzanita: cada tarjeta es una boleta (o nota de venta) del talonario. Al
// tocarla se abre con lo que se puede hacer: mandarla, imprimirla o anularla.
// Cada tarjeta es un COBRO (pestaña "Cobros"): un separado tiene dos, el adelanto
// y el saldo, porque cada uno entró un día distinto y lleva su propia boleta.
//
// Lo que sale de aquí es un RESUMEN de la compra, no la boleta electrónica:
// esa la emite KeyFacil. Por eso el papel lo dice.
// Se carga antes que panel.js: aquí arriba no se usa nada de él.
// =====================================================================
const comprador = (c) => (c.p && c.p.cliente) || "Público en general";
function tituloCobro(c) {
  if (c.monto < 0) return [c.tipo, c.pedido_id];
  // El número es el de KeyFacil; mientras no se anote, va el código de la venta
  return [esNota(c) && !c.boleta ? "Nota de venta" : "Boleta de venta", c.boleta || c.pedido_id];
}
const anulada = (c) => Boolean(c.p) && c.p.estado === "Cancelado";

function tarjetaCobro(c) {
  const [titulo, numero] = tituloCobro(c);
  const extra = [c.monto > 0 && (c.tipo === "Adelanto" || c.tipo === "Saldo") ? c.tipo : "", anulada(c) ? "Anulada" : ""].filter((x) => x).join(" · ");
  return `
    <button type="button" class="cobro" data-cobro="${esc(c.cobro_id)}">
      <span class="cobro__texto"><b>${esc(titulo)} » ${esc(numero)}</b>
        <small>${ico("persona")} ${esc(comprador(c))}</small>
        <small>${ico("reloj")} ${c.cuando.toLocaleString("es-PE", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}${c.metodo_pago ? " · " + esc(c.metodo_pago) : ""}</small>
        ${c.p && c.p.entrega ? `<small>${ico("caja")} ${esc(c.p.entrega)}</small>` : ""}</span>
      <span class="cobro__monto ${c.monto < 0 || anulada(c) ? "cobro__monto--baja" : ""}"><b>${c.monto < 0 ? "−" : ""}${soles(Math.abs(c.monto))}</b>${extra ? `<small>${esc(extra)}</small>` : ""}</span>
    </button>`;
}

// ----- La ventana -----
const dialogoCobro = document.getElementById("ver-cobro");
let cobroAbierto = null;

const buscarCobro = (id) => cobrosDe([new Date(0), new Date(8.64e15)]).find((c) => c.cobro_id === id);
function abrirCobro(id) {
  cobroAbierto = buscarCobro(id);
  if (!cobroAbierto) return;
  dibujarCobroAbierto();
  if (!dialogoCobro.open) dialogoCobro.showModal();
  dialogoCobro.scrollTop = 0;
}

function dibujarCobroAbierto() {
  const c = cobroAbierto, p = c.p || {};
  const [titulo, numero] = tituloCobro(c);
  const vigente = Boolean(c.p) && c.monto > 0 && !anulada(c);
  const parcial = c.p && Math.abs(p.total - c.monto) > 0.001;
  const boton = (accion, icono, texto, clase = "btn-secundario") => `<button type="button" class="${clase}" data-comprobante="${accion}">${ico(icono)} ${texto}</button>`;
  const puedeCompartir = vigente && navigator.canShare && navigator.canShare({ files: [archivoPDF(c)] });
  document.getElementById("ver-cobro-cuerpo").innerHTML = `
    <div class="cobro-cabeza"><b>${esc(titulo)}</b><span>${esc(numero)}</span>
      <strong>${c.monto < 0 ? "−" : ""}${soles(Math.abs(c.monto))}</strong>${anulada(c) ? `<span class="aviso-stock aviso-stock--falta">Venta anulada</span>` : ""}</div>
    <dl class="cobro-datos">
      <div><dt>Clienta</dt><dd>${esc(comprador(c))}${p.celular ? " · Cel. " + esc(p.celular) : ""}</dd></div>
      ${c.p ? `<div><dt>Entrega</dt><dd><b>${esc(p.entrega || "Sin anotar")}</b></dd></div>` : ""}
      <div><dt>Lo registró</dt><dd>${esc(c.registrado_por || "Sin anotar")} · ${c.cuando.toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" })}</dd></div>
      <div><dt>Pago</dt><dd>${esc(c.metodo_pago || "Sin anotar")}${p.estado ? " · " + esc(p.estado) : ""} · ${p.origen === "Tienda" ? "Venta en tienda" : "Pedido web"}</dd></div>
      ${p.notas ? `<div><dt>Notas</dt><dd>${esc(p.notas)}</dd></div>` : ""}
    </dl>
    <ul class="boleta">
      ${lineasDe(c).map((l) => `<li><span>${l.cantidad} × ${esc(nombreLinea(l))}
        <small class="caja__detalle">${soles(Number(l.precio || 0))} cada una${l.promo ? " · " + esc(l.promo) : ""}${notasLinea(l) ? " · " + notasLinea(l) : ""}</small></span><b>${soles(Number(l.precio || 0) * l.cantidad)}</b></li>`).join("")
        || `<li><span class="contador">Este pedido ya no está en la hoja.</span></li>`}
      ${p.descuento ? `<li><span>Descuento (ya restado de los precios)</span><span>${esc(textoDescuento(p.descuento))}</span></li>` : ""}
      ${parcial ? `<li><span>Total de la venta</span><b>${soles(p.total)}</b></li>` : ""}
      <li class="boleta__total"><span>${c.monto < 0 ? "Plata devuelta" : parcial ? esc(c.tipo) + " cobrado" : "Total cobrado"}</span><b>${soles(Math.abs(c.monto))}</b></li>
    </ul>
    ${vigente ? `
    <div class="cobro-acciones">
      ${boton("whatsapp", "chat", "Enviar por WhatsApp")}
      ${boton("correo", "enviar", "Enviar por correo")}
      ${boton("ver", "ojo", "Ver PDF")}
      ${boton("descargar", "descargar", "Descargar PDF")}
      ${boton("imprimir", "imprimir", "Imprimir")}
      ${puedeCompartir ? boton("compartir", "compartir", "Compartir PDF") : ""}
    </div>
    <form class="venta-boleta" id="form-correo" hidden>
      <label class="campo">Correo de la clienta
        <input name="correo" type="email" required maxlength="100" autocomplete="off" placeholder="nombre@correo.com">
      </label>
      <button class="btn-principal" type="submit">Enviar</button>
    </form>` : ""}
    ${esAdmin() && c.monto > 0 && (vigente || c.boleta) ? `
      ${faltaBoleta(c) && p.total > 700 ? `<p class="aviso-costo">${ico("alerta")} Pasa de S/ 700: la boleta debe llevar el nombre y el documento de la clienta.</p>` : ""}
      <form class="venta-boleta" id="form-boleta">
        <label class="campo">N.º de boleta en KeyFacil
          <input name="boleta" type="text" maxlength="13" autocomplete="off" autocapitalize="characters" placeholder="BB01-123" value="${esc(c.boleta)}">
        </label>
        <button class="btn-principal" type="submit">Guardar</button>
        ${boton("copiar", "boleta", "Copiar datos para la boleta")}
      </form>` : ""}
    <p class="guardado" id="cobro-mensaje" role="status"></p>
    ${vigente ? boton("pedido", "carrito", p.estado === "Pagado" ? "Entregar o cambiar el pedido" : "Ver o cambiar el pedido", "btn-secundario btn-ancho") : ""}
    ${esAdmin() && vigente ? `
      ${boton("anular", "prohibido", "Anular venta", "btn-anular")}
      <form id="form-anular" class="anular" hidden>
        <p><b>¿Anular la venta ${esc(c.pedido_id)}?</b> Las prendas vuelven al stock.${parcial ? " Se anula el pedido completo, no solo este pago." : ""}
          ${cobros.some((x) => x.pedido_id === c.pedido_id && x.boleta) ? " Ya tiene boleta: anúlala también en KeyFacil." : ""}</p>
        <label class="campo">¿Qué pasó con la plata?
          <select name="devolver" required>
            <option value="">Elegir…</option>
            <option value="si">Se le devolvió a la clienta</option>
            <option value="no">Se quedó en la tienda</option>
          </select>
        </label>
        <div class="botones">
          <button class="btn-anular btn-anular--si" type="submit">Sí, anular</button>
          ${boton("no-anular", "flecha", "No, dejarla")}
        </div>
      </form>` : ""}`;
}

function avisoCobro(texto, bien = true) {
  const mensaje = document.getElementById("cobro-mensaje");
  mensaje.className = `guardado ${bien ? "guardado--ok" : "guardado--error"}`;
  mensaje.textContent = texto;
}

dialogoCobro.addEventListener("click", async (evento) => {
  const boton = evento.target.closest("[data-comprobante]");
  if (!boton) return;
  const c = cobroAbierto;
  const accion = boton.dataset.comprobante;
  const mostrar = (id, si) => { document.getElementById(id).hidden = !si; };
  if (accion === "cerrar") return dialogoCobro.close();
  if (accion === "pedido") { dialogoCobro.close(); return abrirPedido(c.pedido_id); }
  if (accion === "whatsapp") {
    const cel = String(c.p.celular || "").replace(/\D/g, "");
    // Sin celular anotado, WhatsApp pregunta a quién mandarlo
    window.open(`https://wa.me/${cel.length === 9 ? "51" + cel : cel}?text=${encodeURIComponent(textoResumen(c))}`, "_blank", "noopener");
  } else if (accion === "correo") {
    mostrar("form-correo", true);
    document.querySelector("#form-correo [name=correo]").focus();
  } else if (accion === "ver" || accion === "descargar") {
    const url = URL.createObjectURL(archivoPDF(c));
    const a = Object.assign(document.createElement("a"), { href: url, target: "_blank" });
    if (accion === "descargar") a.download = nombrePDF(c);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } else if (accion === "compartir") {
    navigator.share({ files: [archivoPDF(c)], title: nombrePDF(c) }).catch(() => {});       // si cierra el menú, no pasa nada
  } else if (accion === "imprimir") imprimirCobro(c);
  else if (accion === "copiar") {
    navigator.clipboard.writeText(textoCobro(c)).then(() => avisoCobro("✓ Copiado."), () => avisoCobro("No se pudo copiar en este navegador.", false));
  } else if (accion === "anular" || accion === "no-anular") {
    mostrar("form-anular", accion === "anular");
    dialogoCobro.querySelector('[data-comprobante="anular"]').hidden = accion === "anular";
    if (accion === "anular") document.getElementById("form-anular").scrollIntoView({ block: "nearest" });
  }
});

dialogoCobro.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const form = evento.target, c = cobroAbierto;
  const boton = form.querySelector("[type=submit]");
  if (boton.disabled) return;
  const sobre = {
    "form-correo": () => ({ accion: "enviarComprobante", cobro_id: c.cobro_id, correo: form.elements.correo.value.trim() }),
    "form-boleta": () => ({ accion: "anotarBoleta", cobro_id: c.cobro_id, boleta: form.elements.boleta.value }),
    "form-anular": () => ({ accion: "actualizarPedido", pedido_id: c.pedido_id, cambios: { estado: "Cancelado" }, devolver: form.elements.devolver.value !== "no" }),
  }[form.id]();
  boton.disabled = true;
  avisoCobro(form.id === "form-correo" ? "Enviando…" : "Guardando…");
  const r = await enviar(sobre);
  boton.disabled = false;
  const sigue = cobroAbierto === c && dialogoCobro.open;         // ¿no cerró ni abrió otra mientras tanto?
  if (!r.ok) {
    if (sigue) avisoCobro(r.error === "Acción desconocida" ? "Falta publicar el Codigo.gs nuevo en Apps Script." : r.error || "No se pudo guardar.", false);
    return;
  }
  if (form.id === "form-correo") { if (sigue) { form.hidden = true; avisoCobro(`✓ Enviado a ${sobre.correo}.`); } return; }
  if (form.id === "form-boleta") cobros.forEach((x) => { if (x.cobro_id === c.cobro_id) x.boleta = r.boleta; });
  else {
    await ponerAlDia(r);
    refrescarProductos().catch(() => {});                        // las prendas volvieron al stock
  }
  dibujarVentas();
  dibujarInicio();
  if (sigue) {
    abrirCobro(c.cobro_id);
    avisoCobro(form.id === "form-boleta" ? (r.boleta ? "✓ Boleta anotada." : "✓ Se quitó el número.") : "✓ Venta anulada. Las prendas volvieron al stock.");
  }
});

// =====================================================================
// ===== EL RESUMEN: los mismos renglones para WhatsApp, PDF e impresora =====
// =====================================================================
function renglones(c) {
  const p = c.p, pagado = cobros.filter((x) => x.pedido_id === c.pedido_id).reduce((s, x) => s + Number(x.monto || 0), 0);
  const saldo = Math.round((p.total - pagado) * 100) / 100;
  const nota = esNota(c) && !c.boleta;
  return [
    { centro: CONFIG.nombre, letra: "tienda" },
    { centro: CONFIG.direccion || "", letra: "chica" },
    { centro: "WhatsApp " + CONFIG.whatsapp.replace(/^51/, ""), letra: "chica" },
    { raya: true },
    { centro: nota ? "NOTA DE VENTA" : "RESUMEN DE COMPRA", letra: "fuerte" },
    { izq: "Código", der: c.pedido_id },
    c.boleta ? { izq: "Boleta electrónica", der: c.boleta } : null,
    { izq: "Fecha", der: c.cuando.toLocaleString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) },
    { izq: "Clienta", der: comprador(c) },
    p.entrega ? { izq: "Entrega", der: p.entrega } : null,
    { raya: true },
    ...p.lineas.flatMap((l) => [
      { izq: nombreLinea(l), letra: "fuerte" },
      { izq: `${l.cantidad} x ${soles(Number(l.precio || 0))}`, der: soles(Number(l.precio || 0) * l.cantidad) },
    ]),
    { raya: true },
    { izq: "TOTAL", der: soles(p.total), letra: "total" },
    Math.abs(c.monto - p.total) > 0.001 ? { izq: c.tipo, der: soles(c.monto) } : null,
    saldo > 0.001 ? { izq: "Saldo por pagar", der: soles(saldo), letra: "fuerte" } : null,
    c.metodo_pago ? { izq: "Pagó con", der: c.metodo_pago } : null,
    { raya: true },
    { centro: "¡Gracias por tu compra!", letra: "fuerte" },
    { centro: "Este documento no es una boleta electrónica.", letra: "chica" },
  ].filter((r) => r && (r.raya || r.izq || r.centro));
}
const nombrePDF = (c) => `${CONFIG.id}-${c.boleta || c.pedido_id}.pdf`;

function textoResumen(c) {
  const sin = ["tienda", "total"];
  return renglones(c).filter((r) => r.centro !== CONFIG.direccion && !/^WhatsApp /.test(r.centro || ""))
    .map((r) => (r.raya ? "" : r.centro ? (r.letra === "chica" ? `_${r.centro}_` : `*${r.centro}*`)
      : sin.includes(r.letra) ? `*${r.izq}: ${r.der}*` : r.der ? `${r.izq}: ${r.der}` : r.izq)).join("\n");
}

function imprimirCobro(c) {
  const papel = document.getElementById("papel");
  papel.innerHTML = renglones(c).map((r) => (r.raya ? "<hr>" : r.centro
    ? `<p class="papel__centro papel__${r.letra || ""}">${esc(r.centro)}</p>`
    : `<p class="papel__${r.letra || ""}"><span>${esc(r.izq)}</span>${r.der ? `<span>${esc(r.der)}</span>` : ""}</p>`)).join("");
  document.body.classList.add("imprimiendo");               // css/menu.css: al imprimir solo sale el papel
  window.addEventListener("afterprint", () => document.body.classList.remove("imprimiendo"), { once: true });
  window.print();
}

// ----- PDF hecho a mano (un ticket de 80 mm), sin librerías -----
// Receta: un PDF es un texto con "objetos" numerados. Aquí van: la página, las 2 letras
// y una lista de órdenes ("pon este texto en x,y"). Al final, un índice dice dónde empieza cada objeto.
const ANCHO_LETRA = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
function anchoTexto(texto, tam, gruesa) {
  const letras = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return [...letras].reduce((s, x) => s + (ANCHO_LETRA[x.charCodeAt(0) - 32] || 556), 0) * tam / 1000 * (gruesa ? 1.06 : 1);
}
function archivoPDF(c) {
  const ANCHO = 227, LADO = 14, util = ANCHO - LADO * 2;    // 80 mm = 227 puntos
  const LETRAS = { tienda: [17, 1], fuerte: [9.5, 1], total: [13, 1], chica: [7.5, 0] };
  // Solo letras que el PDF conoce (español); un emoji se quita
  const limpio = (t) => String(t).replace(/[\u00a0\u202f]/g, " ").replace(/[–—−]/g, "-").replace(/[^\x20-\x7e\u00a1-\u00ff]/gu, "").trim();
  const partir = (texto, tam, gruesa, maximo) => {
    const filas = [""];
    limpio(texto).split(/\s+/).forEach((palabra) => {
      while (anchoTexto(palabra, tam, gruesa) > maximo) {    // una palabra larguísima se corta
        let n = palabra.length; while (n > 1 && anchoTexto(palabra.slice(0, n), tam, gruesa) > maximo) n--;
        filas.push(palabra.slice(0, n)); palabra = palabra.slice(n);
      }
      const junta = (filas[filas.length - 1] + " " + palabra).trim();
      if (anchoTexto(junta, tam, gruesa) <= maximo) filas[filas.length - 1] = junta; else filas.push(palabra);
    });
    return filas.filter((f) => f);
  };
  let y = 16;
  const ordenes = [];                                        // y se mide desde arriba; al final se voltea
  const escribir = (texto, x, tam, gruesa, yy) => ordenes.push((alto) =>
    `BT /F${gruesa ? 2 : 1} ${tam} Tf ${x.toFixed(2)} ${(alto - yy).toFixed(2)} Td (${texto.replace(/[\\()]/g, "\\$&")}) Tj ET`);
  renglones(c).forEach((r) => {
    if (r.raya) { const yy = y + 5; ordenes.push((alto) => `${LADO} ${alto - yy} m ${ANCHO - LADO} ${alto - yy} l S`); y += 11; return; }
    const [tam, gruesa] = LETRAS[r.letra] || [9, 0], salto = tam * 1.35;
    if (r.centro) {
      partir(r.centro, tam, gruesa, util).forEach((f) => { y += salto; escribir(f, (ANCHO - anchoTexto(f, tam, gruesa)) / 2, tam, gruesa, y - tam * 0.3); });
      return;
    }
    // El dato de la derecha toma lo que necesita (hasta 65%); lo de la izquierda, el resto
    const der = r.der ? partir(r.der, tam, gruesa, util * 0.65) : [];
    const libre = util - (der.length ? Math.max(...der.map((f) => anchoTexto(f, tam, gruesa))) + 8 : 0);
    const izq = partir(r.izq, tam, gruesa, libre);
    for (let i = 0; i < Math.max(izq.length, der.length); i++) {
      y += salto;
      if (izq[i]) escribir(izq[i], LADO, tam, gruesa, y - tam * 0.3);
      if (der[i]) escribir(der[i], ANCHO - LADO - anchoTexto(der[i], tam, 0), tam, gruesa, y - tam * 0.3);
    }
  });
  const alto = Math.ceil(y + 18);
  const dibujo = `0.5 w 0.7 G\n${ordenes.map((f) => f(alto)).join("\n")}`;
  const objetos = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${ANCHO} ${alto}]/Resources<</Font<</F1 4 0 R/F2 5 0 R>>>>/Contents 6 0 R>>`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>",
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>",
    `<</Length ${dibujo.length}>>\nstream\n${dibujo}\nendstream`];
  let pdf = "%PDF-1.4\n";
  const inicios = objetos.map((o, i) => { const en = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return en; });
  const indice = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${inicios.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<</Size ${objetos.length + 1}/Root 1 0 R>>\nstartxref\n${indice}\n%%EOF`;
  return new File([Uint8Array.from(pdf, (x) => x.charCodeAt(0))], nombrePDF(c), { type: "application/pdf" });
}
