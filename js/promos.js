// =====================================================================
// ===== PROMOCIONES (3x2 y 3 x monto): lo que comparten catálogo y panel =====
// Manzanita: una promo es una "canasta" con prendas adentro (pestaña
// "Promociones" de la hoja). Al juntar 3 de la misma canasta, se aplica sola.
// El precio que VALE lo calcula Codigo.gs con este mismo bloque; aquí es
// para que la clienta y la vendedora vean el total antes de enviar.
// =====================================================================
// >>> CALCULADORA DE PROMOS (este bloque es IGUAL en js/promos.js y en Codigo.gs)
// Manzanita: juntamos en una mesa las prendas de la misma promo, de la más cara
// a la más barata, y probamos cada una: ¿va suelta o entra en un trío?
// Nos quedamos con la combinación en la que la clienta paga MENOS. Por eso:
//  - si lleva 4, la que queda suelta va a su precio de siempre;
//  - si lleva 6, salen 2 tríos;
//  - si la promo saliera más cara que comprar suelto, no se aplica.
//
// lineas = [{ producto_id, cantidad, precio, normal }]
//   precio = lo que cuesta suelta (el de oferta, si tiene) · normal = precio sin oferta
// Devuelve:
//   partes = las líneas ya con su precio final por unidad (una línea se puede partir en dos)
//   promos = qué promo se usó, cuántas veces, cuánto ahorra y cuántas prendas faltan para otro trío
function aplicarPromos(lineas, promos) {
  const cent = (n) => Math.round(Number(n || 0) * 100);      // en céntimos, para no perder decimales
  const partes = {};
  const anotar = (i, precio, promo) => {
    const k = [i, precio, promo ? promo.promo_id : ""].join("|");
    if (!partes[k]) partes[k] = { i: i, cantidad: 0, precio: precio / 100, promo_id: promo ? promo.promo_id : "", promo: promo ? promo.nombre : "" };
    partes[k].cantidad++;
  };
  const usadas = {};
  const resumen = [];

  promos.forEach((promo) => {
    // 1. A la mesa: una ficha por UNIDAD (si lleva 2 iguales, son 2 fichas)
    const mesa = [];
    lineas.forEach((l, i) => {
      if (usadas[i] || promo.productos.indexOf(String(l.producto_id)) === -1) return;
      usadas[i] = true;
      for (let n = 0; n < l.cantidad; n++) mesa.push({ i: i, suelta: cent(l.precio), normal: cent(l.normal) });
    });
    if (!mesa.length) return;
    mesa.sort((a, b) => b.normal - a.normal || a.i - b.i);

    // 2. Lo que se paga al poner una prenda en el lugar 0, 1 o 2 del trío
    //    3x2: se pagan las dos primeras (las más caras) · 3xmonto: el monto, una vez por trío
    const paga = (u, lugar) => (promo.tipo === "3x2" ? (lugar < 2 ? u.normal : 0) : (lugar === 2 ? cent(promo.monto) : 0));

    // 3. De atrás para adelante: lo mínimo que se paga desde cada prenda
    //    (minimo[k][lugar] = con "lugar" prendas ya puestas en el trío abierto)
    const minimo = [];
    minimo[mesa.length] = [0, Infinity, Infinity];           // no se vale dejar un trío a medias
    for (let k = mesa.length - 1; k >= 0; k--) {
      minimo[k] = [0, 1, 2].map((lugar) => Math.min(
        mesa[k].suelta + minimo[k + 1][lugar],
        paga(mesa[k], lugar) + minimo[k + 1][(lugar + 1) % 3]));
    }

    // 4. Recorremos la mesa siguiendo ese mínimo y armamos los tríos
    let trio = [], veces = 0, ahorro = 0;
    mesa.forEach((u, k) => {
      const lugar = trio.length;
      if (mesa[k].suelta + minimo[k + 1][lugar] === minimo[k][lugar]) { anotar(u.i, u.suelta, null); return; }
      trio.push(u);
      if (trio.length < 3) return;
      // 5. Trío completo: la rebaja se reparte según el precio de cada prenda
      const total = trio.reduce((s, x, lug) => s + paga(x, lug), 0);
      const normal = trio.reduce((s, x) => s + x.normal, 0);
      let queda = total;
      trio.forEach((x, n) => {
        const parte = n === 2 ? queda : Math.floor(total * x.normal / (normal || 1));   // la última se lleva el céntimo suelto
        queda -= parte;
        anotar(x.i, parte, promo);
      });
      veces++;
      ahorro += trio.reduce((s, x) => s + x.suelta, 0) - total;
      trio = [];
    });
    const sueltas = mesa.length - veces * 3;
    resumen.push({ promo_id: promo.promo_id, nombre: promo.nombre, veces: veces, ahorro: ahorro / 100,
      faltan: sueltas === 1 || sueltas === 2 ? 3 - sueltas : 0 });
  });

  // 6. Lo que no está en ninguna promo va a su precio
  lineas.forEach((l, i) => { if (!usadas[i]) for (let n = 0; n < l.cantidad; n++) anotar(i, cent(l.precio), null); });
  const lista = Object.keys(partes).map((k) => partes[k]).sort((a, b) => a.i - b.i);
  return {
    partes: lista, promos: resumen,
    total: lista.reduce((s, p) => s + Math.round(p.precio * 100) * p.cantidad, 0) / 100,
    ahorro: resumen.reduce((s, p) => s + Math.round(p.ahorro * 100), 0) / 100,
  };
}

// ¿La promo corre ese día? Las fechas son textos "2026-12-28": se comparan como en un diccionario
function promoVigente(promo, dia) {
  return promo.activo === true && promo.desde <= dia && (!promo.hasta || dia <= promo.hasta);
}
// La promo en la que está esa prenda (o undefined). Regla de la tienda: una prenda
// que está en una promo NO lleva otro descuento (ni oferta, ni liquidación, ni el
// de la venta), aunque la clienta lleve solo 1 o 2.
function promoDePrenda(id, promos) {
  return promos.find((p) => p.productos.indexOf(String(id)) > -1);
}
// <<< FIN CALCULADORA DE PROMOS

// Hoy en Perú, como texto "2026-12-28" (aunque el celular esté en otra zona horaria)
function diaPeru(fecha = new Date()) {
  return new Date(fecha).toLocaleDateString("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" });
}

// Lo que llega de la hoja → lista limpia. (Si Codigo.gs todavía es el viejo,
// responde productos en vez de promos: esos no tienen promo_id y se descartan)
function limpiarPromos(filas) {
  return (Array.isArray(filas) ? filas : [])
    .filter((f) => f && f.promo_id && Array.isArray(f.productos))
    .map((f) => ({ ...f, promo_id: String(f.promo_id), nombre: String(f.nombre), monto: Number(f.monto) || 0, productos: f.productos.map(String) }));
}

// "3x2" o "3 x S/ 100"
function etiquetaPromo(promo) {
  if (promo.tipo === "3x2") return "3x2";
  return `3 x S/ ${Number.isInteger(promo.monto) ? promo.monto : promo.monto.toFixed(2)}`;
}

// La regla en una frase, para la clienta
function explicarPromo(promo) {
  return promo.tipo === "3x2"
    ? "Lleva 3 prendas de esta promo y la de menor precio te sale gratis."
    : `Lleva 3 prendas de esta promo por S/ ${promo.monto.toFixed(2)}.`;
}

// "Guantes" para mostrar textos escritos por personas sin que se vuelvan código
function textoSeguro(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
