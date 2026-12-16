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

  // Imágenes (van en la carpeta img/)
  logo: "img/logo-sileliz.png",
  favicon: "img/favicon-sileliz.png",

  // Colores de la tienda (los de Figma). Pisan los de estilos.css
  colores: {
    primario: "#E50010",   // ofertas, globitos, avisos
    texto: "#111111",      // letras y botones negros
    gris: "#8A8A8A",
    fondo: "#F5F3EF",      // fondo de la página
    borde: "#E5E5E5",
  },
};

// ----- Esto se hace solo: NO hace falta tocarlo -----
// Pintamos los colores apenas carga (antes de dibujar), así no "parpadea".
Object.entries(CONFIG.colores).forEach(([nombre, valor]) => {
  document.documentElement.style.setProperty(`--color-${nombre}`, valor);
});
const icono = document.createElement("link");
icono.rel = "icon";
icono.href = CONFIG.favicon;
document.head.appendChild(icono);
