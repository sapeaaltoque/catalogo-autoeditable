// Todo lo de la tienda viene de js/config.js (la "ficha")
const URL_API = CONFIG.urlApi;
const WHATSAPP = CONFIG.whatsapp;
const TIENDA = CONFIG.nombre;

// La cabecera y el pie con los datos de la ficha
document.title = `${CONFIG.nombre} | Catálogo`;
document.querySelector(".logo").src = CONFIG.logo;
document.querySelector(".logo").alt = `Logo de ${CONFIG.nombre}`;
document.querySelector(".marca__nombre").textContent = CONFIG.nombre;
document.querySelector(".eslogan").textContent = CONFIG.eslogan;
document.getElementById("pie-anio").textContent = new Date().getFullYear();
document.querySelector(".pie-tienda").textContent = CONFIG.nombre;
// Mientras llegan los productos, la franja móvil pasa solo el mensaje fijo de la ficha
dibujarFranjaMovil([]);

// Franja de beneficios: íconos dibujados con líneas (SVG), sin imágenes
const ICONOS = {
  pago: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h4"/>',
  envio: '<path d="M2 7h11v9H2zM13 10h4l3 3v3h-7"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  talla: '<path d="M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3a3 3 0 0 1-8 0z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8M8 13h5"/>',
  peru: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M9 5v14M15 5v14"/>',
  corazon: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
};
if (CONFIG.beneficios && CONFIG.beneficios.length) {
  const caja = document.getElementById("beneficios");
  caja.innerHTML = CONFIG.beneficios.map(b => `
    <div class="beneficio">
      <svg class="beneficio__icono" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[b.icono] || ICONOS.corazon}</svg>
      <h3>${b.titulo}</h3>
      <p>${b.texto}</p>
    </div>`).join("");
  caja.hidden = false;
}

// ===== PIE: INFORMACIÓN DE CONFIANZA =====
// Manzanita: es el cartelito de la puerta (quiénes somos, dónde, a qué hora y qué pasa
// si no te quedó). Cada bloque sale solo si la ficha trae ese dato.
const ICONOS_REDES = {
  instagram: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><path d="M16.6 7.4h.01"/>',
  facebook: '<path d="M14 21v-8h3l.5-3.5H14V7.6c0-1 .4-1.7 1.8-1.7h1.8V3c-.4 0-1.4-.1-2.5-.1-2.6 0-4.1 1.5-4.1 4.2v2.4H8V13h3v8"/>',
  tiktok: '<path d="M13 4v11.2a3.3 3.3 0 1 1-3.3-3.3M13 4c.3 2.6 2 4.3 4.6 4.5"/>',
};
const bloquesPie = [];
if (CONFIG.nosotros) bloquesPie.push(`<section><h2>Quiénes somos</h2><p>${CONFIG.nosotros}</p></section>`);
if (CONFIG.direccion || (CONFIG.horario || []).length) {
  const mapa = CONFIG.mapa || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(CONFIG.direccion || "")}`;
  bloquesPie.push(`<section><h2>Visítanos</h2>
    ${CONFIG.direccion ? `<p>${CONFIG.direccion}<br><a href="${mapa}" target="_blank" rel="noopener">Ver en el mapa</a></p>` : ""}
    <dl>${(CONFIG.horario || []).map(([dia, hora]) => `<div><dt>${dia}</dt><dd>${hora}</dd></div>`).join("")}</dl></section>`);
}
// El Libro de Reclamaciones va junto a los cambios (y lejos de los botones flotantes)
if ((CONFIG.cambios || []).length || CONFIG.libro) {
  bloquesPie.push(`<section><h2>Cambios y devoluciones</h2>
    <ul>${(CONFIG.cambios || []).map((c) => `<li>${c}</li>`).join("")}</ul>
    ${CONFIG.libro ? `<a class="libro-boton" href="reclamaciones.html">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14"/></svg>
      Libro de Reclamaciones</a>` : ""}</section>`);
}
if ((CONFIG.redes || []).length) {
  bloquesPie.push(`<section><h2>Síguenos</h2><div class="redes">${CONFIG.redes.map((r) =>
    `<a href="${r.link}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS_REDES[r.icono] || ""}</svg>${r.nombre}</a>`).join("")}</div></section>`);
}
if (bloquesPie.length) {
  document.getElementById("confianza").innerHTML = bloquesPie.join("");
  document.getElementById("confianza").hidden = false;
}

// Botón flotante de WhatsApp: consulta general (no es un pedido, no se anota)
if (CONFIG.whatsappFlotante !== false) {
  const wa = document.getElementById("wa-flotante");
  wa.href = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hola ${TIENDA}, tengo una consulta 😊`)}`;
  wa.hidden = false;
}

// ===== 0. LA "MEMORIA" DEL CATÁLOGO =====
// Aquí guardamos lo que llegó de la hoja y lo que la clienta eligió.
// Cada vez que algo cambia, volvemos a "cocinar" la vitrina desde cero.
let todosLosProductos = [];       // los 141, tal cual llegan del /exec
const LIQUIDACION = "Liquidación";       // nombre del chip especial (prendas en remate)
const PREVENTA = "Preventa";             // chip especial: lanzamientos con precio especial por unos días
const PROMOS = "Promos";                 // chip especial: prendas que están en una promo (3x2, 3 x monto)
let promos = [];                  // las promos que corren hoy (pestaña "Promociones" de la hoja)
let grupoElegido = "Todo";        // qué pasillo está prendido (Ropa, Calzado...)
let categoriaElegida = "Todo";    // qué estante dentro del pasillo ("Todo" = todo el pasillo)
let textoBuscado = "";            // lo que se escribió en el buscador

// "Ver más": mostramos de 12 en 12 (12 entra justo en 2, 3 y 4 columnas)
const DE_A = 12;
let cuantos = DE_A;

// Traemos dos cosas a la vez: los productos y los grupos de categorías.
// Si la pestaña "Categorias" no existe o falla, seguimos con los de config.js
//
// COPIA GUARDADA (para que se sienta instantáneo):
// Manzanita: el menú pegado en la puerta. Apps Script tarda ~2 s en responder,
// así que primero mostramos la lista que guardamos la última vez (al toque)
// y por detrás pedimos la nueva. Si cambió algo, la volvemos a dibujar.
const BOLSILLO_COPIA = `sapeaaltoque-copia-${CONFIG.id}`;
let copiaDibujada = "";            // el texto de lo que está en pantalla (para comparar)
let linkCompartidoAbierto = false;

function pintarCatalogo(productos, filasCategorias, filasPromos) {
  // Volvemos a mirar la fecha: la copia guardada puede traer una promo que ya terminó
  promos = limpiarPromos(filasPromos).filter((p) => promoVigente(p, diaPeru()));
  // (y lo mismo con un precio especial que ya venció)
  productos.forEach((p) => {
    if (p.oferta_hasta && String(p.oferta_hasta) < diaPeru()) { p.precio_oferta = ""; p.tipo_oferta = ""; p.oferta_hasta = ""; }
  });
  const filas = Array.isArray(filasCategorias) ? filasCategorias : [];
  const deLaHoja = gruposDesdeHoja(filas.filter(estaActiva));
  GRUPOS = deLaHoja.length ? deLaHoja : (CONFIG.grupos || []).filter((g) => g.nombre);
  // Categorías apagadas desde el panel (ej: Ropa "en pausa" mientras se carga)
  const apagadas = new Set(filas.filter((f) => !estaActiva(f)).map((f) => String(f.categoria).trim()));
  // 1. Colador fijo: solo los visibles (esto no cambia con los filtros)
  //    y que su categoría no esté apagada
  //    y que le quede stock (si se vendió todo, desaparece solo; vuelve cuando le cargan stock)
  todosLosProductos = productos.filter((p) =>
    p.visible === true && !apagadas.has(String(p.categoria).trim()) && stockTotal(p) > 0);
  // Si la clienta ya eligió un pasillo que ahora no existe, volvemos a "Todo"
  const grupoExiste = grupoElegido === LIQUIDACION
    ? todosLosProductos.some(esLiquidacion)
    : grupoElegido === PREVENTA ? todosLosProductos.some(esPreventa)
    : grupoElegido === PROMOS ? todosLosProductos.some(promoDe)
    : GRUPOS.some((g) => g.nombre === grupoElegido);
  if (grupoElegido !== "Todo" && !grupoExiste) { grupoElegido = "Todo"; categoriaElegida = "Todo"; }
  // (igual si estaba mirando una promo que ya terminó)
  if (grupoElegido === PROMOS && !promosConPrendas().some((p) => p.promo_id === categoriaElegida)) categoriaElegida = "Todo";
  dibujarChips();
  actualizarVitrina();
  dibujarFranjaMovil(mensajesFranja());      // el letrero de ofertas (js/franja.js)

  // Link compartido (ej: ...?p=ZA01): abrimos ese producto directo (una sola vez)
  const idCompartido = new URLSearchParams(location.search).get("p");
  if (!linkCompartidoAbierto && idCompartido && todosLosProductos.some((p) => p.id === idCompartido)) {
    linkCompartidoAbierto = true;
    abrirDetalle(idCompartido);
  }
}

// 1) Lo guardado: al toque. queueMicrotask = "apenas termine de leer este archivo"
//    (las variables de más abajo, como GRUPOS, todavía no existen en esta línea)
queueMicrotask(() => {
  try {
    const copia = localStorage.getItem(BOLSILLO_COPIA);
    if (copia && !copiaDibujada) {
      const { productos, categorias, promociones } = JSON.parse(copia);
      pintarCatalogo(productos, categorias, promociones);
      copiaDibujada = copia;
    }
  } catch (error) { console.warn("Copia guardada dañada, la borramos:", error); localStorage.removeItem(BOLSILLO_COPIA); }
});

// 2) Lo nuevo: por detrás
Promise.all([
  fetch(URL_API).then((respuesta) => respuesta.json()),
  fetch(URL_API + "?hoja=categorias").then((r) => r.json()).catch(() => []),
  fetch(URL_API + "?hoja=promociones").then((r) => r.json()).then(limpiarPromos).catch(() => []),
])
  .then(([productos, categorias, promociones]) => {
    if (!Array.isArray(productos)) throw new Error("Respuesta rara de la hoja");
    const nueva = JSON.stringify({ productos, categorias, promociones });
    try { localStorage.setItem(BOLSILLO_COPIA, nueva); } catch (error) { /* celular sin espacio: no pasa nada */ }
    // Si la ventanita de un producto está abierta, no la movemos: se ve con lo nuevo al cerrarla
    if (nueva !== copiaDibujada) {
      const scroll = window.scrollY;
      pintarCatalogo(productos, categorias, promociones);
      window.scrollTo(0, scroll);           // que la clienta no "salte" arriba
      copiaDibujada = nueva;
    }
    revisarCarrito();     // por si algo del carrito se agotó o cambió (siempre con lo NUEVO)
  })
  .catch((error) => {
    console.error("No se pudieron cargar los productos:", error);
  });

// ===== 1. LOS CHIPS DE CATEGORÍA (en 2 niveles) =====
// Manzanita: un mercado. Primero eliges el PASILLO (Ropa, Calzado...) y
// recién ahí ves sus ESTANTES (Vestidos, Jeans...). Los pasillos vienen de
// CONFIG.grupos; los estantes, de la columna categoria de la hoja.
// new Set() es como un "costal que no acepta repetidos".
// Los grupos vienen de la pestaña "Categorias" de la hoja (la dueña los cambia
// desde el panel). Si no hay pestaña, usamos los de config.js como respaldo.
let GRUPOS = (CONFIG.grupos || []).filter((g) => g.nombre);

// ¿La categoría está prendida? (columna "activo"; vacía = sí, como antes)
function estaActiva(fila) {
  return fila.activo !== false && String(fila.activo).toUpperCase() !== "FALSE";
}

// Filas de la hoja [{categoria, grupo}] → [{nombre: "Ropa", categorias: [...]}]
// (el orden de las filas manda: el primer grupo que aparece va primero)
function gruposDesdeHoja(filas) {
  const grupos = [];
  filas.forEach((f) => {
    const nombre = String(f.grupo || "").trim();
    const categoria = String(f.categoria || "").trim();
    if (!nombre || !categoria) return;
    let g = grupos.find((x) => x.nombre === nombre);
    if (!g) grupos.push(g = { nombre, categorias: [] });
    g.categorias.push(categoria);
  });
  return grupos;
}

// ¿En qué pasillo está esta categoría? (si no está en ninguno: el último)
function grupoDe(categoria) {
  if (!GRUPOS.length) return categoria;          // sin grupos: cada categoría es su propio pasillo
  const g = GRUPOS.find((g) => g.categorias.includes(categoria)) || GRUPOS[GRUPOS.length - 1];
  return g.nombre;
}

// Las categorías de un pasillo que SÍ tienen productos visibles, en el orden de config
function categoriasDe(grupo) {
  const hay = [...new Set(todosLosProductos.filter((p) => grupoDe(p.categoria) === grupo).map((p) => p.categoria))];
  const conf = (GRUPOS.find((g) => g.nombre === grupo) || { categorias: [] }).categorias;
  return hay.sort((a, b) => (conf.indexOf(a) + 1 || 999) - (conf.indexOf(b) + 1 || 999));
}

function dibujarChips() {
  // Pasillos que tienen al menos 1 producto (en el orden de config)
  const conProductos = new Set(todosLosProductos.map((p) => grupoDe(p.categoria)));
  const grupos = GRUPOS.length
    ? GRUPOS.map((g) => g.nombre).filter((n) => conProductos.has(n))
    : [...conProductos];

  // Menú desplegable: <optgroup> = el pasillo, <option> = cada estante
  // value "g:Ropa" = todo el pasillo · "c:Vestidos" = solo ese estante
  // Chip especial "Liquidación": solo aparece si hay alguna prenda en liquidación
  const hayLiquidacion = todosLosProductos.some(esLiquidacion);
  const hayPreventa = todosLosProductos.some(esPreventa);
  const hayPromos = promosConPrendas().length > 0;       // igual con las promos
  document.getElementById("selector-categoria").innerHTML =
    `<option value="g:Todo">Todo</option>` +
    (hayPromos ? `<option value="g:${PROMOS}">${PROMOS}</option>` : "") +
    (hayPreventa ? `<option value="g:${PREVENTA}">${PREVENTA}</option>` : "") +
    (hayLiquidacion ? `<option value="g:${LIQUIDACION}">${LIQUIDACION}</option>` : "") +
    grupos.map((g) => {
      const cats = categoriasDe(g);
      return `<optgroup label="${g}"><option value="g:${g}">Todo en ${g}</option>` +
        cats.map((c) => `<option value="c:${c}">${c}</option>`).join("") + `</optgroup>`;
    }).join("");

  document.getElementById("chips").innerHTML = ["Todo", ...(hayPromos ? [PROMOS] : []), ...(hayPreventa ? [PREVENTA] : []), ...(hayLiquidacion ? [LIQUIDACION] : []), ...grupos]
    .map((g) => `<button class="chip ${g === LIQUIDACION ? "chip--liquidacion" : g === PROMOS ? "chip--promo" : g === PREVENTA ? "chip--preventa" : ""}" data-grupo="${g}">${g}</button>`)
    .join("");
}

// Un solo "portero" para las dos filas de chips
document.querySelector(".filtros").addEventListener("click", (evento) => {
  const chip = evento.target.closest(".chip");
  if (!chip) return;                         // hizo clic en el espacio entre chips
  if (chip.dataset.grupo) {                  // tocó un pasillo: se ve todo el pasillo
    grupoElegido = chip.dataset.grupo;
    categoriaElegida = "Todo";
  } else {                                   // tocó un estante dentro del pasillo
    categoriaElegida = chip.dataset.categoria;
  }
  cuantos = DE_A;                            // filtro nuevo → empezamos de nuevo con 12
  actualizarVitrina();
});

// La 2.ª fila: solo si el pasillo tiene más de 1 estante
function dibujarSubchips() {
  const sub = document.getElementById("subchips");
  if (grupoElegido === PROMOS) {               // en Promos, cada "estante" es una promo
    const lista = promosConPrendas();
    sub.hidden = lista.length <= 1;
    sub.innerHTML = [`<button class="chip" data-categoria="Todo">Ver todo</button>`,
      ...lista.map((p) => `<button class="chip" data-categoria="${textoSeguro(p.promo_id)}">${textoSeguro(p.nombre)}</button>`)].join("");
    return;
  }
  const cats = ["Todo", LIQUIDACION, PREVENTA].includes(grupoElegido) ? [] : categoriasDe(grupoElegido);
  sub.hidden = cats.length <= 1;
  if (sub.hidden) return;
  sub.innerHTML = [`<button class="chip" data-categoria="Todo">Ver todo</button>`,
    ...cats.map((c) => `<button class="chip" data-categoria="${c}">${c}</button>`)].join("");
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
  const [tipo, nombre] = [evento.target.value.slice(0, 1), evento.target.value.slice(2)];
  if (tipo === "g") { grupoElegido = nombre; categoriaElegida = "Todo"; }
  else { grupoElegido = grupoDe(nombre); categoriaElegida = nombre; }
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
  // 3a. Primer colador: el pasillo y el estante ("Todo" deja pasar a todos)
  let lista = todosLosProductos
    .filter((p) => grupoElegido === "Todo" ||
      (grupoElegido === LIQUIDACION ? esLiquidacion(p)
        : grupoElegido === PREVENTA ? esPreventa(p)
        : grupoElegido === PROMOS ? Boolean(promoDe(p)) : grupoDe(p.categoria) === grupoElegido))
    .filter((p) => categoriaElegida === "Todo" ||
      (grupoElegido === PROMOS ? promoDe(p).promo_id : p.categoria) === categoriaElegida);

  // 3b. Segundo colador: el texto del buscador (dentro del nombre)
  const buscado = limpiar(textoBuscado.trim());
  lista = lista.filter((p) => limpiar(p.nombre).includes(buscado));

  // 3c. Fila del banco: Ofertas, luego Nuevos, luego el resto
  lista.sort((a, b) => prioridad(a) - prioridad(b));

  // 3c-bis. El menú desplegable muestra la misma categoría que el chip prendido
  document.getElementById("selector-categoria").value =
    categoriaElegida === "Todo" || grupoElegido === PROMOS ? `g:${grupoElegido}` : `c:${categoriaElegida}`;

  // 3d. La 2.ª fila (si toca) y prender los chips elegidos
  dibujarSubchips();
  dibujarFranjas();
  document.querySelectorAll("#chips .chip").forEach((chip) => {
    chip.classList.toggle("chip--activo", chip.dataset.grupo === grupoElegido);
  });
  document.querySelectorAll("#subchips .chip").forEach((chip) => {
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
      const hayOferta = tieneOferta(p);

      // Etiqueta
      let etiqueta = "";
      if (hayOferta && esLiquidacion(p)) {
        etiqueta = `<span class="etiqueta etiqueta--liquidacion">Liquidación</span>`;
      } else if (hayOferta && esPreventa(p)) {
        etiqueta = `<span class="etiqueta etiqueta--preventa">Preventa</span>`;
      } else if (hayOferta) {
        etiqueta = `<span class="etiqueta etiqueta--oferta">Oferta</span>`;
      } else if (p.destacado === true) {
        etiqueta = `<span class="etiqueta etiqueta--nuevo">Nuevo</span>`;
      }

      // Etiqueta de promo (arriba a la derecha; Nuevo va a la izquierda)
      const promo = promoDe(p);
      if (promo) etiqueta += `<span class="etiqueta etiqueta--promo">${etiquetaPromo(promo)}</span>`;

      // Precio
      const precioHTML = hayOferta
        ? `<p class="precio"><span class="precio-oferta ${esLiquidacion(p) ? "precio-oferta--liquidacion" : esPreventa(p) ? "precio-oferta--preventa" : ""}">S/ ${p.precio_oferta.toFixed(2)}</span> <s class="precio-antes">S/ ${p.precio.toFixed(2)}</s></p>`
        : `<p class="precio">S/ ${p.precio.toFixed(2)}</p>`;

      // La tarjeta
      return `
        <article class="tarjeta" data-id="${p.id}">
          <div class="foto">${fotoHTML(p, 400)}${segundaFotoHTML(p)}${etiqueta}</div>
          <h2>${p.nombre}</h2>
          ${precioHTML}
          ${hastaCuandoHTML(p)}
          ${tallasTarjetaHTML(p)}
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
  return cocinar(p.foto_url, ancho);
}

// La misma receta, para cualquier link de Cloudinary
function cocinar(url, ancho) {
  if (!url) return "";
  // ar_ = forma de la foto (CONFIG.formatoFoto: "1:1" cuadrada o "3:4" alta)
  return String(url).trim().replace("/upload/", `/upload/f_auto,q_auto,c_fill,ar_${CONFIG.formatoFoto},w_${ancho}/`);
}

// En PC, al pasar el mouse por la tarjeta se ve la 2.ª foto (si tiene).
// Es como "voltear la prenda" sin abrirla.
function segundaFotoHTML(p) {
  const fotos = todasLasFotos(p);
  if (fotos.length < 2) return "";
  return `<img class="foto__segunda" src="${cocinar(fotos[1], 400)}" alt="" loading="lazy">`;
}

// Todas las fotos del producto: la principal + las extra (columna "fotos",
// separadas por coma). split = "cortar" el texto en cada coma.
function todasLasFotos(p) {
  const extra = String(p.fotos || "").split(",").map((u) => u.trim()).filter((u) => u !== "");
  return [p.foto_url, ...extra].filter((u) => u);
}

// FOTO POR COLOR: el panel le pega a cada foto su color al final del link,
// después de un "#" (ej: ...CA01.jpg#Rojo). Es como un post-it en la foto:
// el navegador ignora lo que va después de "#", así que la foto carga igual.
function colorDeFoto(url) {
  const partes = String(url || "").split("#");
  return partes.length > 1 ? decodeURIComponent(partes[1]).trim() : "";
}

// Tallas disponibles en la tarjeta (ej: "Tallas: L · XL · 2XL"). Las que no tienen
// stock no salen. Carteras y accesorios ("Única") no muestran nada.
function tallasTarjetaHTML(p) {
  const tallas = sinRepetir((p.variantes || []).filter((v) => Number(v.stock) > 0).map((v) => String(v.talla).trim()));
  const reales = tallas.filter((t) => t && !["única", "unica"].includes(t.toLowerCase()));
  if (!reales.length) return "";
  return `<p class="tarjeta__tallas">${reales.length === 1 ? "Talla" : "Tallas"}: ${reales.join(" · ")}</p>`;
}

// Galería del detalle: si hay 1 foto, igual que antes; si hay varias,
// una "tira" que se desliza con el dedo (scroll-snap) + contador 1/3
function galeriaHTML(p) {
  const fotos = todasLasFotos(p);
  if (fotos.length <= 1) return `<div class="foto">${fotoHTML(p, 800)}</div>`;
  return `
    <div class="foto galeria">
      <div class="galeria__tira">
        ${fotos.map((u, i) => `<img src="${cocinar(u, 800)}" alt="${p.nombre} · foto ${i + 1}" loading="lazy">`).join("")}
      </div>
      <button class="galeria__flecha galeria__flecha--izq" data-mover="-1" aria-label="Foto anterior">‹</button>
      <button class="galeria__flecha galeria__flecha--der" data-mover="1" aria-label="Foto siguiente">›</button>
      <span class="galeria__contador">1 / ${fotos.length}</span>
    </div>`;
}

// Si hay foto, devuelve la etiqueta <img>; si no, nada (queda el hueco gris)
function fotoHTML(p, ancho) {
  const url = urlFoto(p, ancho);
  if (!url) return "";
  // loading="lazy": la foto se descarga recién cuando la clienta llega a ella
  return `<img src="${url}" alt="${p.nombre}" loading="lazy">`;
}

// El único link del mensaje (ej: .../panel.html?pedido=S-K3J9Q): es para la TIENDA.
// Abre ese pedido en el panel, con la foto de cada prenda. Si lo toca otra persona,
// solo ve la puerta con la clave.
function linkPedido(codigo) {
  const url = new URL("panel.html", location.href);
  url.searchParams.set("pedido", codigo);
  return url.toString();
}

// Suma el stock de todas sus tallas y colores (reduce = ir sumando en una alcancía)
function stockTotal(p) {
  return (p.variantes || []).reduce((suma, v) => suma + (Number(v.stock) || 0), 0);
}

// ¿Se vende rebajada? Una prenda que está en una promo NO: ahí manda solo la promo
function tieneOferta(p) {
  return p.precio_oferta !== "" && p.precio_oferta < p.precio && !promoDe(p);
}

// Liquidación = una oferta marcada como "remate" desde el panel (columna tipo_oferta)
function esLiquidacion(p) {
  return tieneOferta(p) && p.tipo_oferta === "liquidacion";
}
// Preventa = precio especial de lanzamiento, con fecha de fin
function esPreventa(p) {
  return tieneOferta(p) && p.tipo_oferta === "preventa";
}
// "Precio de preventa hasta el 31 dic" debajo del precio (nada si no tiene fecha de fin)
function hastaCuandoHTML(p) {
  if (!tieneOferta(p) || !p.oferta_hasta) return "";
  const dia = new Date(`${p.oferta_hasta}T12:00:00`).toLocaleDateString("es-PE", { day: "numeric", month: "short" });
  return `<p class="precio-hasta">${esPreventa(p) ? "Precio de preventa" : "Este precio va"} hasta el ${dia}</p>`;
}

// ===== PROMOS (3x2 y 3 x monto) =====
// La promo de hoy en la que está esta prenda (o undefined)
function promoDe(p) {
  return promoDePrenda(p.id, promos);
}
// Las promos que tienen al menos una prenda a la vista
function promosConPrendas() {
  return promos.filter((x) => todosLosProductos.some((p) => x.productos.includes(String(p.id))));
}
// "Elegir mis 3 prendas": abre la ventana de js/armar.js y lo elegido va al carrito
async function armarPromo(promoId, empezarCon = null) {
  const promo = promosConPrendas().find((x) => x.promo_id === promoId);
  if (!promo) return;
  revisarCarrito();
  const listo = await abrirArmador({
    promos: [promo], productos: todosLosProductos, yaTiene: carrito, empezarCon,
    foto: (url) => cocinar(url, 240), boton: "Agregar al carrito",
  });
  if (!listo) return;
  listo.items.forEach((nuevo) => {
    const yaEsta = carrito.find((i) => i.producto_id === nuevo.producto_id && i.talla === nuevo.talla && i.color === nuevo.color);
    if (yaEsta) yaEsta.cantidad += nuevo.cantidad; else carrito.push(nuevo);
  });
  guardarCarrito();
  if (ventana.open) ventana.close();
  abrirCarrito();                             // que vea su total con la promo ya aplicada
}
// En "Promos", una franja por promo con su botón
function dibujarFranjas() {
  const caja = document.getElementById("promo-franjas");
  const lista = grupoElegido !== PROMOS ? []
    : promosConPrendas().filter((x) => categoriaElegida === "Todo" || x.promo_id === categoriaElegida);
  caja.hidden = !lista.length;
  caja.innerHTML = lista.map((x) => `
    <div class="promo-franja">
      <p><b>${textoSeguro(x.nombre)}</b><br>${explicarPromo(x)}</p>
      <button type="button" class="btn-agregar" data-armar-la="${textoSeguro(x.promo_id)}">Elegir mis 3</button>
    </div>`).join("");
}
document.getElementById("promo-franjas").addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-armar-la]");
  if (boton) armarPromo(boton.dataset.armarLa);
});
// El carrito pasado por la calculadora de promos (js/promos.js)
function carritoConPromos() {
  return aplicarPromos(carrito.map((item) => {
    const p = todosLosProductos.find((x) => x.id === item.producto_id);
    return { producto_id: p.id, cantidad: item.cantidad, precio: precioFinal(p), normal: p.precio };
  }), promos);
}

// Precio que paga la clienta: el de oferta si hay, si no el normal.
function precioFinal(p) {
  const hayOferta = tieneOferta(p);
  return hayOferta ? p.precio_oferta : p.precio;
}

// Le da un "número de turno" a cada producto: el más bajo pasa primero.
function prioridad(p) {
  const hayOferta = tieneOferta(p);
  if (hayOferta || promoDe(p)) return 0;   // Ofertas y promos
  if (p.destacado === true) return 1; // Nuevos
  return 2;                           // Todos los demás
}

// =====================================================================
// ===== PASO 5: VENTANA DE DETALLE + PEDIDO POR WHATSAPP =====
// Misma idea que la vitrina: guardamos lo que eligió la clienta en
// "notitas" y cada vez que toca algo volvemos a dibujar la ventana.
// =====================================================================
let productoAbierto = null;   // el producto de la ventana
let codigoPedido = "";        // ej: S-K3J9Q (se inventa al abrir el detalle)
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

  // Código de pedido para este intento (ej: S-K3J9Q). Va en el mensaje y en
  // la pestaña Pedidos, así la dueña sabe qué mensaje es de qué pedido.
  codigoPedido = CONFIG.prefijoPedido + "-" + Math.random().toString(36).slice(2, 7).toUpperCase();

  document.getElementById("detalle-cuerpo").innerHTML = "";   // que no "herede" la galería del producto anterior
  saltarAlColor = Boolean(colorElegido);                      // si tiene un solo color, a su foto
  dibujarDetalle();
  ventana.showModal();
}

// 5.2 Cerrar: con la ✕, tocando el fondo oscuro, o con Esc (eso ya viene gratis)
document.getElementById("detalle-cerrar").addEventListener("click", () => ventana.close());
ventana.addEventListener("click", (evento) => {
  if (evento.target === ventana && evento.detail < 2) ventana.close();   // tocó el fondo, no la caja
});

// 5.3 Elegir talla o color (otro portero, ahora dentro de la ventana)
document.getElementById("detalle-cuerpo").addEventListener("click", (evento) => {
  const chip = evento.target.closest(".chip");
  // Flechas de la galería (para la PC, donde no se desliza con el dedo)
  const flecha = evento.target.closest("[data-mover]");
  if (flecha) {
    const tira = document.querySelector(".galeria__tira");
    tira.scrollBy({ left: tira.clientWidth * Number(flecha.dataset.mover), behavior: "smooth" });
    return;
  }
  const armarla = evento.target.closest("[data-armar-la]");
  if (armarla) {
    // Si ya marcó talla y color, esta prenda entra de frente al primer hueco
    armarPromo(armarla.dataset.armarLa, { producto_id: productoAbierto.id, talla: tallaElegida, color: colorElegido });
    return;
  }
  if (evento.target.closest("[data-medidas]")) {
    abrirMedidas();
    return;
  }
  if (!chip || chip.disabled) return;
  if (chip.dataset.talla) tallaElegida = chip.dataset.talla;
  if (chip.dataset.color) { colorElegido = chip.dataset.color; saltarAlColor = true; }
  dibujarDetalle();
});

// 5.4 Dibuja la ventana según lo que está elegido
let saltarAlColor = false;     // true justo después de tocar un color: la galería va a su foto
function dibujarDetalle() {
  const p = productoAbierto;
  const tiraAntes = document.querySelector(".galeria__tira");
  const fotoAntes = tiraAntes ? Math.round(tiraAntes.scrollLeft / tiraAntes.clientWidth) : 0;
  const variantes = p.variantes || [];
  const hayOferta = tieneOferta(p);

  // ¿Cuántas quedan? suma el stock de las variantes que cumplen la condición
  const stockDe = (condicion) =>
    variantes.filter(condicion).reduce((suma, v) => suma + Number(v.stock || 0), 0);

  // Carteras y accesorios: si la única talla es "Única", no mostramos la fila de Talla
  const soloUnica = sinRepetir(variantes.map((v) => v.talla)).every((t) => t.toLowerCase() === "única" || t.toLowerCase() === "unica");
  // Chips de talla: se apaga la talla sin stock (en el color elegido, si ya eligió uno)
  const tallasHTML = sinRepetir(variantes.map((v) => v.talla))
    .map((t) => {
      const agotada = stockDe((v) => v.talla === t && (!colorElegido || v.color === colorElegido)) === 0;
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
      ? `<p class="stock stock--pocas">Agotado en ${soloUnica ? "este color" : "esta talla y color"}</p>`
      : `<p class="stock ${quedan <= 3 ? "stock--pocas" : ""}">Quedan ${quedan}</p>`;
  }

  const precioHTML = hayOferta
    ? `<p class="precio"><span class="precio-oferta ${esLiquidacion(p) ? "precio-oferta--liquidacion" : esPreventa(p) ? "precio-oferta--preventa" : ""}">S/ ${p.precio_oferta.toFixed(2)}</span> <s class="precio-antes">S/ ${p.precio.toFixed(2)}</s></p>`
    : `<p class="precio">S/ ${p.precio.toFixed(2)}</p>`;

  const promo = promoDe(p);
  const promoHTML = promo ? `
      <div class="promo-aviso">
        <p><b>${etiquetaPromo(promo)}</b> ${explicarPromo(promo)}</p>
        <button type="button" class="btn-agregar" data-armar-la="${textoSeguro(promo.promo_id)}">Elegir mis 3 prendas</button>
      </div>` : "";

  document.getElementById("detalle-cuerpo").innerHTML = `
    ${galeriaHTML(p)}
    <div class="detalle__info">
      <h2>${p.nombre}</h2>
      ${precioHTML}
      ${hastaCuandoHTML(p)}
      ${promoHTML}
      ${p.descripcion ? `<p>${p.descripcion}</p>` : ""}
      ${variantes.length ? `
        ${soloUnica ? "" : `
        <div class="opcion-fila">
          <p class="opcion-titulo">Talla</p>
          ${medidasDe(p.categoria).length ? `<button class="link-medidas" type="button" data-medidas>📏 Ver tabla de medidas</button>` : ""}
        </div>
        <div class="opciones">${tallasHTML}</div>`}
        <p class="opcion-titulo">Color</p>
        <div class="opciones">${coloresHTML}</div>
        ${stockHTML}` : `<p class="stock">Consulta tallas y colores por WhatsApp.</p>`}
    </div>
  `;

  actualizarBotonWhatsApp(elegida, variantes.length > 0);

  // Contador de la galería: al deslizar, calculamos en qué foto vamos
  const tira = document.querySelector(".galeria__tira");
  if (tira) {
    // ¿A qué foto vamos? Si tocó un color con foto propia, a esa; si no, donde estaba
    let ir = fotoAntes;
    if (saltarAlColor) {
      const i = todasLasFotos(p).findIndex((u) => colorDeFoto(u) === colorElegido);
      if (i >= 0) ir = i;
    }
    saltarAlColor = false;
    tira.scrollLeft = ir * tira.clientWidth;
    document.querySelector(".galeria__contador").textContent = `${ir + 1} / ${tira.children.length}`;
    tira.addEventListener("scroll", () => {
      if (!tira.isConnected || !tira.clientWidth) return;   // tira vieja (ya se redibujó): no tocar el contador
      const n = Math.round(tira.scrollLeft / tira.clientWidth) + 1;
      document.querySelector(".galeria__contador").textContent = `${n} / ${tira.children.length}`;
    });
  }
}

// 5.5 El botón verde: se prende solo cuando ya se puede pedir
function actualizarBotonWhatsApp(elegida, tieneVariantes) {
  const boton = document.getElementById("btn-whatsapp");
  const p = productoAbierto;
  const listo = !tieneVariantes || (elegida && Number(elegida.stock) > 0);

  // ¿No queda ninguna unidad en ninguna talla? Entonces está agotado
  const agotadoTodo = tieneVariantes && p.variantes.every((v) => Number(v.stock || 0) === 0);

  // El botón del carrito se prende y apaga igual que el verde
  const agregar = document.getElementById("btn-agregar");
  agregar.disabled = !listo;
  agregar.textContent = "🛒 Agregar al carrito";

  if (!listo) {
    boton.textContent = agotadoTodo ? "Agotado" : "Elige talla y color";
    boton.classList.add("btn-whatsapp--apagado");
    boton.removeAttribute("href");
    return;
  }

  // El mensaje ya escrito. \n = salto de línea
  let mensaje = `Hola ${TIENDA} 👋 Quiero pedir:\n• ${p.nombre}`;
  if (tieneVariantes) mensaje += `\n• Talla: ${tallaElegida}\n• Color: ${colorElegido}`;
  mensaje += `\n• Precio${esPreventa(p) ? " de preventa" : ""}: S/ ${precioFinal(p).toFixed(2)}\n• Pedido: ${codigoPedido}\n¿Está disponible?\n\nPara la tienda, ver pedido: ${linkPedido(codigoPedido)}`;

  // encodeURIComponent "empaqueta" el texto para que viaje dentro del link
  // (los espacios, tildes y saltos de línea no pueden ir sueltos en una URL)
  boton.href = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}`;
  boton.textContent = "Pedir solo este por WhatsApp";
  boton.classList.remove("btn-whatsapp--apagado");
}

// 5.6 Al tocar el botón verde, ANOTAMOS el pedido en la hoja (pestaña Pedidos).
//     No esperamos la respuesta: WhatsApp se abre igual al toque.
//     keepalive = "termina de enviarlo aunque la página se vaya a WhatsApp".
document.getElementById("btn-whatsapp").addEventListener("click", () => {
  const boton = document.getElementById("btn-whatsapp");
  if (!boton.href) return;                     // botón apagado
  fetch(URL_API, {
    method: "POST",
    keepalive: true,
    body: JSON.stringify({
      accion: "registrarPedido",
      pedido: {
        pedido_id: codigoPedido,
        producto_id: productoAbierto.id,
        talla: tallaElegida || "",
        color: colorElegido || "",
      },
    }),
  }).catch(() => {});                          // si falla, el pedido igual llega por WhatsApp
});

// Costal sin repetidos, pero devuelto como lista normal
function sinRepetir(lista) {
  return [...new Set(lista)];
}

// =====================================================================
// ===== CARRITO =====
// Manzanita: el carrito es la canasta de la tienda. Meter algo en la
// canasta NO es comprarlo: por eso aquí NO se toca el stock. El stock
// baja recién cuando la dueña marca el pedido como "Pagado" en el panel.
//
// Receta:
//  1. La canasta es una lista de { producto_id, talla, color, cantidad }
//  2. Se guarda en el "bolsillo" del celular (localStorage): si cierra la
//     página y vuelve, sigue ahí.
//  3. Nombre, foto y precio NO se guardan: se buscan al dibujar, así
//     siempre salen los de hoy (si la dueña cambió el precio, se ve el nuevo).
// =====================================================================
const BOLSILLO_CARRITO = `sapeaaltoque-carrito-${CONFIG.id}`;   // uno por tienda
let carrito = JSON.parse(localStorage.getItem(BOLSILLO_CARRITO) || "[]");
let codigoCarrito = "";

function guardarCarrito() {
  localStorage.setItem(BOLSILLO_CARRITO, JSON.stringify(carrito));
  dibujarBotonCarrito();
}

// ¿Cuántas hay de esa talla y color? (sin variantes = hasta 10)
function stockDeItem(item) {
  const p = todosLosProductos.find((x) => x.id === item.producto_id);
  if (!p) return 0;
  if (!(p.variantes || []).length) return 10;
  const v = p.variantes.find((x) => String(x.talla) === item.talla && String(x.color) === item.color);
  return v ? Number(v.stock || 0) : 0;
}

// Limpia la canasta: saca lo que ya no existe, se ocultó o se agotó,
// y baja la cantidad si ahora hay menos stock
function revisarCarrito() {
  carrito = carrito
    .filter((item) => {
      const p = todosLosProductos.find((x) => x.id === item.producto_id);
      return p && p.visible !== false && stockDeItem(item) > 0;
    })
    .map((item) => ({ ...item, cantidad: Math.min(item.cantidad, stockDeItem(item)) }));
  guardarCarrito();
}

// 1. El botón flotante con el globito (reduce = ir sumando las cantidades)
function dibujarBotonCarrito() {
  const total = carrito.reduce((suma, item) => suma + item.cantidad, 0);
  // El carrito se ve siempre; el globito con el número solo si hay prendas
  document.getElementById("ver-carrito").hidden = false;
  document.getElementById("carrito-cuenta").textContent = total;
  document.getElementById("carrito-cuenta").hidden = total === 0;
}

// 2. Agregar desde el detalle. Si ya estaba esa misma talla y color, suma 1
document.getElementById("btn-agregar").addEventListener("click", () => {
  const nuevo = { producto_id: productoAbierto.id, talla: tallaElegida || "", color: colorElegido || "", cantidad: 1 };
  const yaEsta = carrito.find((i) =>
    i.producto_id === nuevo.producto_id && i.talla === nuevo.talla && i.color === nuevo.color);

  if (yaEsta) {
    if (yaEsta.cantidad >= stockDeItem(yaEsta)) {
      avisar(`Solo hay ${stockDeItem(yaEsta)} en esa talla y color`);
      return;
    }
    yaEsta.cantidad += 1;
  } else {
    carrito.push(nuevo);
  }
  guardarCarrito();
  ventana.close();
  avisar("✓ Agregado al carrito");
});

// 3. La ventana del carrito
const ventanaCarrito = document.getElementById("carrito");
document.getElementById("ver-carrito").addEventListener("click", abrirCarrito);
function abrirCarrito() {
  revisarCarrito();
  // Un código nuevo por cada vez que abre el carrito (ej: S-K3J9Q)
  codigoCarrito = CONFIG.prefijoPedido + "-" + Math.random().toString(36).slice(2, 7).toUpperCase();
  dibujarCarrito();
  if (!ventanaCarrito.open) ventanaCarrito.showModal();
}
document.getElementById("carrito-cerrar").addEventListener("click", () => ventanaCarrito.close());
ventanaCarrito.addEventListener("click", (evento) => {
  if (evento.target === ventanaCarrito && evento.detail < 2) ventanaCarrito.close();
});

function dibujarCarrito() {
  const lista = document.getElementById("carrito-lista");
  const enviar = document.getElementById("btn-enviar-carrito");

  if (carrito.length === 0) {
    lista.innerHTML = `<p class="carrito__vacio">Tu carrito está vacío. Abre una prenda, elige tu talla y toca «Agregar al carrito».</p>`;
    document.getElementById("carrito-promos").innerHTML = "";
    document.getElementById("carrito-total").textContent = "";
    enviar.classList.add("btn-whatsapp--apagado");
    enviar.removeAttribute("href");
    return;
  }

  // map = fotocopiadora: una fila por prenda
  lista.innerHTML = carrito.map((item, i) => {
    const p = todosLosProductos.find((x) => x.id === item.producto_id);
    const detalle = [item.talla, item.color].filter((x) => x).join(" · ");
    return `
      <div class="linea">
        <div class="linea__foto">${fotoHTML(p, 160)}</div>
        <div class="linea__info">
          <p class="linea__nombre">${p.nombre}</p>
          <p class="linea__detalle">${detalle}</p>
          <p class="linea__precio">S/ ${(precioFinal(p) * item.cantidad).toFixed(2)}</p>
        </div>
        <div class="linea__cantidad">
          <button type="button" data-i="${i}" data-cambio="-1" aria-label="Uno menos">−</button>
          <span>${item.cantidad}</span>
          <button type="button" data-i="${i}" data-cambio="1" aria-label="Uno más" ${item.cantidad >= stockDeItem(item) ? "disabled" : ""}>+</button>
        </div>
      </div>`;
  }).join("");

  // El total, con las promos ya aplicadas (la calculadora arma los tríos sola)
  const { total, ahorro, promos: enUso } = carritoConPromos();
  const aplicadas = enUso.filter((x) => x.ahorro > 0);
  const deLaPromo = (x) => promos.find((y) => y.promo_id === x.promo_id);
  document.getElementById("carrito-promos").innerHTML =
    (aplicadas.length ? `<p class="carrito__fila"><span>Subtotal</span><span>S/ ${(total + ahorro).toFixed(2)}</span></p>` : "") +
    aplicadas.map((x) => `
      <p class="carrito__fila carrito__fila--promo"><span>${textoSeguro(x.nombre)}${x.veces > 1 ? ` (${x.veces} veces)` : ""}</span><b>− S/ ${x.ahorro.toFixed(2)}</b></p>`).join("") +
    // "Te falta 1": el empujoncito para completar el trío
    enUso.filter((x) => x.faltan).map((x) => `
      <div class="promo-aviso">
        <p>Agrega <b>${x.faltan} prenda${x.faltan === 1 ? "" : "s"} más</b> y aprovecha el <b>${etiquetaPromo(deLaPromo(x))}</b>${x.veces ? " otra vez" : ""}.</p>
        <button type="button" class="btn-agregar" data-armar-la="${textoSeguro(x.promo_id)}">Completar mi promo</button>
      </div>`).join("");
  document.getElementById("carrito-total").textContent = `Total: S/ ${total.toFixed(2)}`;

  // El mensaje, una línea por prenda
  const lineas = carrito.map((item, i) => {
    const p = todosLosProductos.find((x) => x.id === item.producto_id);
    const partes = [p.nombre, item.talla && `Talla ${item.talla}`, item.color, `x${item.cantidad}`, esPreventa(p) && "Preventa",
      `S/ ${(precioFinal(p) * item.cantidad).toFixed(2)}`].filter((x) => x);
    return `${i + 1}) ${partes.join(" · ")}`;
  });
  const textoPromos = aplicadas.map((x) => `Promo ${x.nombre}: − S/ ${x.ahorro.toFixed(2)}\n`).join("");
  const mensaje = `Hola ${TIENDA} 👋 Quiero pedir:\n${lineas.join("\n")}\n\n${textoPromos}Total: S/ ${total.toFixed(2)}\nPedido: ${codigoCarrito}\n¿Está disponible?\n\nPara la tienda, ver pedido: ${linkPedido(codigoCarrito)}`;
  enviar.href = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}`;
  enviar.classList.remove("btn-whatsapp--apagado");
}

// + y −: si llega a 0, la prenda sale del carrito (splice = sacar de la lista)
document.getElementById("carrito-lista").addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-cambio]");
  if (!boton) return;
  const i = Number(boton.dataset.i);
  carrito[i].cantidad += Number(boton.dataset.cambio);
  if (carrito[i].cantidad <= 0) carrito.splice(i, 1);
  guardarCarrito();
  dibujarCarrito();
});

// "Completar mi promo" desde el carrito
document.getElementById("carrito-promos").addEventListener("click", (evento) => {
  const boton = evento.target.closest("[data-armar-la]");
  if (boton) armarPromo(boton.dataset.armarLa);
});

// 4. Enviar: anotamos el pedido (con todas sus prendas) y vaciamos la canasta.
//    WhatsApp se abre solo porque el botón es un link (<a href>).
document.getElementById("btn-enviar-carrito").addEventListener("click", () => {
  if (!document.getElementById("btn-enviar-carrito").href) return;
  fetch(URL_API, {
    method: "POST",
    keepalive: true,
    body: JSON.stringify({
      accion: "registrarPedido",
      pedido: { pedido_id: codigoCarrito, items: carrito },
    }),
  }).catch(() => {});
  // Un ratito después (para que el link alcance a abrirse) vaciamos todo
  setTimeout(() => {
    carrito = [];
    guardarCarrito();
    ventanaCarrito.close();
    avisar("✓ Pedido enviado. ¡Gracias!");
  }, 300);
});

// Avisito que aparece 2 segundos y se va
let relojAviso = null;
function avisar(texto) {
  const aviso = document.getElementById("aviso");
  aviso.textContent = texto;
  aviso.classList.add("aviso-flotante--visible");
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => aviso.classList.remove("aviso-flotante--visible"), 2000);
}

dibujarBotonCarrito();

// =====================================================================
// ===== TABLA DE MEDIDAS =====
// Vive en la pestaña "Medidas" de la hoja, una fila por categoría y talla:
//   categoria | talla | busto | cintura | cadera | largo   (en cm)
// Las columnas después de "talla" son libres: la tabla se arma con las que haya.
// categoria "Todas" = la tabla que se usa si esa categoría no tiene la suya.
// Si la pestaña no existe, el botón simplemente no aparece.
// =====================================================================
let medidas = [];
fetch(URL_API + "?hoja=medidas")
  .then((r) => r.json())
  // Solo filas que tengan "talla" (por si el Apps Script todavía es el viejo
  // y nos devuelve productos en vez de medidas)
  .then((lista) => { medidas = Array.isArray(lista) ? lista.filter((m) => "talla" in m && !("id" in m)) : []; })
  .catch(() => {});

function medidasDe(categoria) {
  const propias = medidas.filter((m) => m.categoria === categoria);
  return propias.length ? propias : medidas.filter((m) => m.categoria === "Todas");
}

const ventanaMedidas = document.getElementById("medidas");
document.getElementById("medidas-cerrar").addEventListener("click", () => ventanaMedidas.close());
ventanaMedidas.addEventListener("click", (evento) => {
  if (evento.target === ventanaMedidas) ventanaMedidas.close();
});

function abrirMedidas() {
  const filas = medidasDe(productoAbierto.categoria);
  // Las columnas: todos los títulos menos categoria y talla
  const columnas = Object.keys(filas[0]).filter((c) => c !== "categoria" && c !== "talla");
  const titulo = (c) => c.charAt(0).toUpperCase() + c.slice(1).replace(/_/g, " ");

  document.getElementById("medidas-cuerpo").innerHTML = `
    <h2>Tabla de medidas</h2>
    <p class="carrito__nota">${productoAbierto.categoria} · medidas en cm${tallaElegida ? " · tu talla está marcada" : ""}</p>
    <div class="tabla-medidas__caja">
      <table class="tabla-medidas">
        <thead><tr><th>Talla</th>${columnas.map((c) => `<th>${titulo(c)}</th>`).join("")}</tr></thead>
        <tbody>
          ${filas.map((f) => `
            <tr class="${String(f.talla) === tallaElegida ? "tabla-medidas__elegida" : ""}">
              <th>${f.talla}</th>${columnas.map((c) => `<td>${f[c]}</td>`).join("")}
            </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
  ventanaMedidas.showModal();
}
