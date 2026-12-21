// =====================================================================
// ===== CONFIGURACIÓN DE LA TIENDA (el ÚNICO archivo que se cambia) =====
// Manzanita: es la "ficha" de la tienda. El catálogo y el panel son la
// misma casa para todas; esta ficha decide el nombre en la puerta, el
// color de las paredes y a qué WhatsApp llegan los pedidos.
// Para una tienda nueva: copia el proyecto y cambia SOLO lo de abajo.
// =====================================================================
const CONFIG = {
  // Nombre corto, sin espacios ni tildes. Separa el carrito y la clave de
  // cada tienda (todas viven en sapeaaltoque.github.io y comparten "bolsillo").
  id: "sileliz",

  nombre: "Sileliz.mas",                 // se ve en la cabecera, el título y los mensajes
  eslogan: "Más que una talla",          // debajo del nombre ("" = sin eslogan)

  // WhatsApp de la tienda: 51 (Perú) + número, sin espacios ni "+"
  whatsapp: "51953137318",

  // La URL /exec del Apps Script de la hoja de ESTA tienda
  urlApi: "https://script.google.com/macros/s/AKfycby79s_xxL0QGs5UiMLm-jyk1sxvkCnhnXxY0fYnv4vW1S5jKHCI6-AU10g_dqAti1fq/exec",

  // Cloudinary: la cuenta (cloud name) y la carpeta donde van las fotos de esta tienda
  cloudinary: { cloud: "flgsvzzd", carpeta: "sileliz" },

  // Letra(s) del código de pedido: "S" → S-K3J9Q (1 a 3 letras mayúsculas)
  prefijoPedido: "S",

  // ----- Look del catálogo -----
  // "clasico" = tarjetas redondeadas con sombra (el de siempre)
  // "boutique" = estilo tienda de moda: fotos altas, sin bordes, letras finas,
  //              franja de anuncio arriba y barra de color (colores.barra)
  estilo: "boutique",
  // Franja de arriba ("" = sin franja). Corto: se lee en el celular
  anuncio: "Separa con el 50% · Envíos a todo el Perú",
  // Letra de títulos (de Google Fonts). "" = la misma Inter de siempre
  fuenteTitulos: "Cormorant Garamond",
  // Forma de las fotos: "1:1" cuadrada o "3:4" alta (la de las tiendas de ropa)
  formatoFoto: "3:4",

  // Categorías en 2 niveles: al tocar un GRUPO se despliegan sus categorías.
  // Los nombres de "categorias" deben ser IGUALES a la columna categoria de la hoja.
  // Una categoría que no esté en ningún grupo cae en el ÚLTIMO grupo.
  // grupos: [] = sin grupos (un chip por categoría, como antes).
  grupos: [
    { nombre: "Ropa", categorias: ["Vestidos", "Blusas y tops", "Abrigos y blazers", "Conjuntos", "Enterizos",
      "Pantalones", "Jeans", "Shorts y faldas", "Polos", "Chompas", "Capas y kimonos", "Bodies",
      "Lencería", "Bragas", "Pantis", "Pijamas", "Ropa de baño"] },
    { nombre: "Calzado", categorias: ["Zapatos", "Sandalias", "Flats"] },
    { nombre: "Carteras", categorias: ["Carteras"] },
    { nombre: "Accesorios y más", categorias: ["Correas", "Accesorios"] },
  ],

  // Franja de beneficios sobre el pie ([] = sin franja). Hasta 4.
  // icono: "pago", "envio", "talla", "chat", "peru" o "corazon"
  beneficios: [
    { icono: "pago",  titulo: "Paga fácil",            texto: "Yape, Plin, transferencia o link de pago. En Trujillo, también tarjeta y efectivo." },
    { icono: "envio", titulo: "Envíos a todo el Perú", texto: "Recibe tu pedido sin salir de casa." },
    { icono: "talla", titulo: "Tallas L a 3XL",        texto: "Más que una talla: moda pensada para ti." },
    { icono: "chat",  titulo: "Te asesoramos",         texto: "Escríbenos por WhatsApp y te ayudamos a elegir tu talla." },
  ],

  // Días sin venderse para que una prenda cuente como "dormida" en el panel
  diasDormida: 90,

  // Botón redondo de WhatsApp abajo a la derecha (false = sin botón)
  whatsappFlotante: true,

  // Imágenes (van en la carpeta img/)
  logo: "img/logo-sileliz.png",
  favicon: "img/favicon-sileliz.png",

  // Colores de la tienda (los de Figma). Pisan los de estilos.css
  // Paleta "gris fantasma + rosados mate" (gusto de la dueña, 16 dic)
  colores: {
    primario: "#A85C72",   // rosa viejo mate: ofertas, precios rebajados, globitos
    liquidacion: "#7A5470", // ciruela mate: etiqueta y precio de Liquidación
    acento: "#EAD3D8",     // palo rosa mate: franja de anuncio
    barra: "#D9D7DA",      // gris fantasma mate: barra del buscador y pie
    texto: "#3B3638",      // carbón suave (no negro puro): letras y botones
    gris: "#756D70",       // textos secundarios
    fondo: "#FAF8F8",      // fondo de la página (blanco apenas rosado)
    borde: "#E7E1E3",
  },
};

// ----- Esto se hace solo: NO hace falta tocarlo -----
// Pintamos los colores apenas carga (antes de dibujar), así no "parpadea".
Object.entries(CONFIG.colores).forEach(([nombre, valor]) => {
  document.documentElement.style.setProperty(`--color-${nombre}`, valor);
});
// Valores por defecto si la ficha no los trae
CONFIG.estilo = CONFIG.estilo || "clasico";
CONFIG.formatoFoto = CONFIG.formatoFoto || "1:1";

// La forma de las fotos y la letra de títulos
document.documentElement.style.setProperty("--formato-foto", CONFIG.formatoFoto.replace(":", " / "));
document.documentElement.classList.add(`estilo-${CONFIG.estilo}`);
if (CONFIG.fuenteTitulos) {
  const letra = document.createElement("link");
  letra.rel = "stylesheet";
  letra.href = `https://fonts.googleapis.com/css2?family=${CONFIG.fuenteTitulos.replace(/ /g, "+")}:wght@500;600;700&display=swap`;
  document.head.appendChild(letra);
  document.documentElement.style.setProperty("--fuente-titulos", `"${CONFIG.fuenteTitulos}", serif`);
}

const icono = document.createElement("link");
icono.rel = "icon";
icono.href = CONFIG.favicon;
document.head.appendChild(icono);
