// =====================================================================
// ===== FRANJA MÓVIL DE OFERTAS (debajo del buscador) =====
// Manzanita: es el letrero de luces de la tienda. Nadie lo escribe a mano:
// mira la vitrina y anuncia lo que hay HOY (promos, preventa, liquidación,
// ofertas). Cuando algo vence o se agota, sale solo del letrero.
// Al final siempre pasa el mensaje fijo de la ficha (CONFIG.anuncio).
// Usa funciones de promos.js y app.js; app.js la llama en pintarCatalogo().
// =====================================================================

// "2027-01-05" → " hasta el 5 ene" (sin fecha → nada)
function franjaHasta(dia) {
  if (!dia) return "";
  return ` hasta el ${new Date(`${dia}T12:00:00`).toLocaleDateString("es-PE", { day: "numeric", month: "short" }).replace(".", "")}`;
}

// Resume un grupo de prendas rebajadas en un solo mensaje.
// 1 prenda: su nombre y precio. Varias: el descuento más alto del grupo.
function franjaRebaja(titulo, prendas, grupo) {
  if (!prendas.length) return [];
  const fechas = [...new Set(prendas.map((p) => p.oferta_hasta || ""))];
  const hasta = fechas.length === 1 ? franjaHasta(fechas[0]) : "";   // solo si todas vencen el mismo día
  if (prendas.length === 1) {
    const p = prendas[0];
    return [{ titulo, texto: `${p.nombre} a S/ ${p.precio_oferta.toFixed(2)}${hasta}`, producto: p.id }];
  }
  // Redondeamos hacia abajo: nunca prometer más descuento del que hay
  const bajas = prendas.map((p) => Math.floor((1 - p.precio_oferta / p.precio) * 100 + 1e-9));
  const [menor, mayor] = [Math.min(...bajas), Math.max(...bajas)];
  const texto = mayor < 1 ? "precios rebajados" : `${menor === mayor ? "" : "hasta "}${mayor}% de descuento`;
  return [{ titulo, texto: texto + hasta, grupo }];
}

// La lista de mensajes de hoy, en orden de importancia
function mensajesFranja() {
  const junto = (t) => limpiar(t).replace(/s\/|\s/g, "");            // para comparar "3 x S/ 99" con "3 x 99"
  const dePromos = promosConPrendas().map((promo) => ({
    // Si el nombre ya dice "3x2" o "3 x 99", no lo repetimos
    titulo: junto(promo.nombre).includes(junto(etiquetaPromo(promo))) ? "Promo" : `Promo ${etiquetaPromo(promo)}`,
    texto: promo.nombre + franjaHasta(promo.hasta),
    grupo: PROMOS, categoria: promo.promo_id,
  }));
  const rebajadas = todosLosProductos.filter(tieneOferta);
  return [
    ...dePromos,
    ...franjaRebaja("Preventa", rebajadas.filter(esPreventa), PREVENTA),
    ...franjaRebaja("Liquidación", rebajadas.filter(esLiquidacion), LIQUIDACION),
    ...franjaRebaja("Ofertas", rebajadas.filter((p) => !esPreventa(p) && !esLiquidacion(p)), "Todo"),
  ];
}

let franjaDibujada = "";     // lo que está en pantalla: si no cambió, no la reiniciamos

function dibujarFranjaMovil(mensajes) {
  const franja = document.getElementById("anuncio");
  const piezas = mensajes.map((m) => `<button type="button" class="anuncio__item"
      data-grupo="${textoSeguro(m.grupo)}" data-categoria="${textoSeguro(m.categoria)}" data-producto="${textoSeguro(m.producto)}"
      ><strong>${textoSeguro(m.titulo)}:</strong> ${textoSeguro(m.texto)} <span aria-hidden="true">›</span></button>`);
  if (CONFIG.anuncio) piezas.push(`<span class="anuncio__item">${textoSeguro(CONFIG.anuncio)}</span>`);
  const html = piezas.join("");
  franja.hidden = !html;
  if (!html || html === franjaDibujada) return;
  franjaDibujada = html;

  // El truco del letrero sin fin: dos vagones IGUALES en fila. Cuando el 1.º termina
  // de salir por la izquierda, el 2.º está justo en su sitio y volvemos a empezar.
  const pista = franja.querySelector(".anuncio__pista");
  pista.innerHTML = `<div class="anuncio__tren"><div class="anuncio__vagon">${html}</div></div>`;
  const tren = pista.firstElementChild;
  const vagon = tren.firstElementChild;
  // Si el mensaje es corto, lo repetimos hasta llenar la pantalla (también si giran el celular)
  const ancho = vagon.offsetWidth || 1;
  const veces = Math.max(1, Math.ceil(Math.max(innerWidth, screen.width, screen.height) / ancho));
  const copiar = (nodo) => {        // las copias no se leen dos veces ni reciben el teclado
    nodo.setAttribute("aria-hidden", "true");
    nodo.querySelectorAll("button").forEach((b) => { b.tabIndex = -1; });
    return nodo;
  };
  for (let i = 1; i < veces; i++) {
    const copia = document.createElement("div");
    copia.className = "anuncio__copia";
    copia.innerHTML = html;
    vagon.append(copiar(copia));
  }
  tren.append(copiar(vagon.cloneNode(true)));
  // Misma velocidad siempre: 45 píxeles por segundo, haya 1 mensaje o 8
  tren.style.animationDuration = `${Math.round((ancho * veces) / 45)}s`;
}

// Tocar un mensaje lleva a esas prendas (o abre la prenda, si es una sola)
document.getElementById("anuncio").addEventListener("click", (evento) => {
  const pausa = evento.target.closest(".anuncio__pausa");
  if (pausa) {
    const quieta = document.getElementById("anuncio").classList.toggle("anuncio--quieta");
    pausa.setAttribute("aria-label", quieta ? "Mover la franja" : "Detener la franja");
    return;
  }
  const item = evento.target.closest("button.anuncio__item");
  if (!item) return;
  if (item.dataset.producto) { abrirDetalle(item.dataset.producto); return; }
  grupoElegido = item.dataset.grupo;
  categoriaElegida = item.dataset.categoria || "Todo";
  textoBuscado = "";
  document.getElementById("buscador").value = "";
  cuantos = DE_A;
  actualizarVitrina();
  const suave = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.querySelector(".filtros").scrollIntoView({ behavior: suave ? "smooth" : "auto", block: "start" });
});
// Al salir con el teclado, la pista vuelve a su sitio
document.querySelector(".anuncio__pista").addEventListener("focusout", (e) => { e.currentTarget.scrollLeft = 0; });
