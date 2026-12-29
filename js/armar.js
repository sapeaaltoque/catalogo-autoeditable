// =====================================================================
// ===== ARMA TU PROMO: la ventana para elegir las 3 prendas =====
// La usan los dos: la clienta en el catálogo y la vendedora en "Nueva venta".
// Manzanita: una cajita con 3 huecos. Abajo están todas las prendas de esa
// promo; en cada una se elige color y talla, y cae en el siguiente hueco.
//
// abrirArmador({...}) devuelve una promesa: "te aviso cuando termine".
//   → { promo, items: [{ producto_id, talla, color, cantidad }] }  o  null si cerró
//
//   promos    = las promos para elegir (si hay varias, salen arriba como chips)
//   productos = las prendas que se pueden mostrar
//   yaTiene   = lo que ya está en el carrito o en la venta (cuenta para completar 3)
//   empezarCon = { producto_id, talla, color } que entra de frente al primer hueco (opcional)
//   foto(url) = cómo pedir la foto chica · apartado(item) = stock que ya es de ese pedido
//   boton     = lo que dice el botón final
//
// Va dentro de una función "(() => {...})()" para que sus nombres no choquen
// con los de app.js ni con los de panel.js.
// =====================================================================
const abrirArmador = (() => {
  const t = textoSeguro;                       // de js/promos.js: que un nombre no se vuelva código
  const unicos = (lista) => [...new Set(lista)];
  const esUnica = (talla) => ["única", "unica"].includes(talla.toLowerCase());
  const limpio = (x) => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const plata = (n) => `S/ ${Number(n).toFixed(2)}`;

  const ventana = document.createElement("dialog");
  ventana.id = "armar";
  ventana.className = "detalle armar";
  ventana.innerHTML = `
    <div class="detalle__caja">
      <button type="button" class="detalle__cerrar" data-armar="cerrar" aria-label="Cerrar">&times;</button>
      <div class="armar__cabeza">
        <h2>Arma tu promo</h2>
        <div class="armar__promos chips"></div>
        <p class="armar__regla"></p>
        <div class="armar__huecos"></div>
        <input class="buscador armar__buscar" type="search" placeholder="Buscar prenda…" aria-label="Buscar prenda">
      </div>
      <div class="armar__lista"></div>
      <div class="armar__pie">
        <p class="armar__total" role="status"></p>
        <button type="button" class="btn-agregar" data-armar="listo"></button>
      </div>
    </div>`;
  document.body.append(ventana);
  const caja = (nombre) => ventana.querySelector(`.armar__${nombre}`);

  let o, promo, elegidas, marcas, responder = null;

  // ----- Cuentas -----
  const prenda = (id) => o.productos.find((p) => String(p.id) === String(id));
  const variantesDe = (p) => (p.variantes || []).map((v) => ({ talla: String(v.talla), color: String(v.color || ""), stock: Number(v.stock) || 0 }));
  const cuantasHay = (lista, i) => lista.filter((x) => x.producto_id === i.producto_id && x.talla === i.talla && x.color === i.color)
    .reduce((s, x) => s + (x.cantidad || 1), 0);
  // Lo que queda en el colgador, sin lo que ya eligió
  function libre(p, v) {
    const i = { producto_id: p.id, talla: v.talla, color: v.color };
    return v.stock + (o.apartado ? o.apartado(i) : 0) - cuantasHay(o.yaTiene, i) - cuantasHay(elegidas, i);
  }
  const libresDe = (p) => variantesDe(p).reduce((s, v) => s + Math.max(0, libre(p, v)), 0);
  const deLaPromo = () => o.productos.filter((p) => promo.productos.includes(String(p.id)));
  const antes = () => o.yaTiene.filter((x) => promo.productos.includes(String(x.producto_id)));
  // Si ya tenía 1 en el carrito, solo le faltan 2
  const huecos = () => 3 - (antes().reduce((s, x) => s + x.cantidad, 0) % 3);

  function elegirPromo(nueva) {
    promo = nueva;
    elegidas = [];
    marcas = {};                               // qué color y talla tiene marcados cada prenda
    caja("buscar").value = "";
    caja("lista").scrollTop = 0;
  }

  // ----- Dibujar -----
  function fotoDe(p, color) {
    // La foto lleva su color pegado al final del link (...jpg#Negro)
    const fotos = [p.foto_url, ...String(p.fotos || "").split(",")].map((u) => String(u || "").trim()).filter((u) => u);
    const suya = color && fotos.find((u) => { try { return decodeURIComponent(u.split("#")[1] || "").trim() === color; } catch (e) { return false; } });
    const url = suya || fotos[0];
    return url ? `<img src="${t(o.foto(url))}" alt="" loading="lazy">` : "";
  }
  const nombreVariante = (i) => [esUnica(i.talla) ? "" : i.talla, i.color].filter((x) => x).map(t).join(" · ");

  function dibujar() {
    caja("promos").hidden = o.promos.length < 2;
    caja("promos").innerHTML = o.promos.map((x) =>
      `<button type="button" class="chip ${x === promo ? "chip--activo" : ""}" data-armar-promo="${t(x.promo_id)}">${t(x.nombre)}</button>`).join("");
    const n = huecos(), previas = 3 - n;
    caja("regla").innerHTML = `<b>${t(promo.nombre)}.</b> ` + (previas
      ? `Ya tienes ${previas} de esta promo: elige ${n} más.`
      : "Elige 3 prendas. Puedes combinar modelos, colores y tallas.");
    caja("huecos").innerHTML = Array.from({ length: n }, (_, k) => {
      const e = elegidas[k];
      if (!e) return `<div class="armar__hueco"><span class="armar__numero">${k + 1 + previas}</span></div>`;
      const p = prenda(e.producto_id);
      return `
        <div class="armar__hueco armar__hueco--lleno">
          <span class="armar__foto">${fotoDe(p, e.color)}</span>
          <span class="armar__dato"><b>${t(p.nombre)}</b>${nombreVariante(e)}</span>
          <button type="button" class="armar__quitar" data-armar-quitar="${k}" aria-label="Quitar ${t(p.nombre)}">✕</button>
        </div>`;
    }).join("");
    caja("buscar").hidden = deLaPromo().length <= 8;
    dibujarLista();
    dibujarPie();
  }

  function dibujarLista() {
    const busca = limpio(caja("buscar").value.trim());
    const llena = elegidas.length >= huecos();
    // Las que ya no tienen stock no salen (salvo que la última esté en un hueco)
    const lista = deLaPromo().filter((p) => (libresDe(p) > 0 || elegidas.some((e) => e.producto_id === p.id)) && limpio(`${p.nombre} ${p.id}`).includes(busca));
    caja("lista").innerHTML = lista.map((p) => {
      const vs = variantesDe(p);
      const m = marcas[p.id] || (marcas[p.id] = {});
      const colores = unicos(vs.map((v) => v.color)), tallas = unicos(vs.map((v) => v.talla));
      if (colores.length === 1) m.color = colores[0];
      if (tallas.length === 1) m.talla = tallas[0];
      const hay = (f) => vs.some((v) => f(v) && libre(p, v) > 0);
      // Manda el color: un color se apaga solo si no queda en ninguna talla;
      // una talla se apaga si no queda en el color marcado
      const chips = (campo, valores) => valores.map((x) => {
        const queda = hay((v) => v[campo] === x && (campo === "color" || m.color === undefined || v.color === m.color));
        return `<button type="button" class="chip ${m[campo] === x ? "chip--activo" : ""}" data-armar-${campo}="${t(x)}" ${queda || m[campo] === x ? "" : "disabled"}>${t(x)}</button>`;
      }).join("");
      const conColor = colores.some((c) => c), conTalla = !tallas.every(esUnica);
      const completa = m.color !== undefined && m.talla !== undefined;
      const queda = completa && hay((v) => v.color === m.color && v.talla === m.talla);
      const texto = llena ? "Ya completaste la promo"
        : !completa ? `Elige ${[conColor && m.color === undefined && "color", conTalla && m.talla === undefined && "talla"].filter((x) => x).join(" y ")}`
        : queda ? "Elegir esta" : "No quedan más";
      return `
        <article class="armar__prenda" data-armar-id="${t(p.id)}">
          <span class="armar__foto">${fotoDe(p, m.color)}</span>
          <div class="armar__info">
            <p class="armar__nombre"><b>${t(p.nombre)}</b> <span>${plata(p.precio)}</span></p>
            ${conColor ? `<div class="opciones" role="group" aria-label="Color">${chips("color", colores)}</div>` : ""}
            ${conTalla ? `<div class="opciones" role="group" aria-label="Talla">${chips("talla", tallas)}</div>` : ""}
            <button type="button" class="armar__elegir" data-armar="elegir" ${llena || !queda ? "disabled" : ""}>${texto}</button>
          </div>
        </article>`;
    }).join("") || `<p class="armar__vacio">${busca ? "No hay prendas con ese nombre." : "Por ahora no quedan prendas de esta promo."}</p>`;
  }

  function dibujarPie() {
    const faltan = huecos() - elegidas.length;
    const quedan = deLaPromo().reduce((s, p) => s + libresDe(p), 0);
    const boton = ventana.querySelector('[data-armar="listo"]');
    boton.disabled = faltan > 0;
    boton.textContent = o.boton;
    if (faltan > 0) {
      caja("total").textContent = quedan < faltan
        ? `Solo quedan ${quedan + elegidas.length} de esta promo: por ahora no alcanza para completarla.`
        : `Te falta${faltan === 1 ? "" : "n"} ${faltan} prenda${faltan === 1 ? "" : "s"}.`;
      return;
    }
    // La misma calculadora del carrito: sale el precio exacto de TODAS las de esta promo
    const cuenta = aplicarPromos([...antes(), ...elegidas.map((e) => ({ ...e, cantidad: 1 }))].map((x) => {
      const precio = Number(prenda(x.producto_id)?.precio ?? x.precio);
      return { producto_id: x.producto_id, cantidad: x.cantidad, precio, normal: precio };
    }), [promo]);
    const n = elegidas.length + antes().reduce((s, x) => s + x.cantidad, 0);
    caja("total").innerHTML = `Las ${n} por <b>${plata(cuenta.total)}</b>` +
      (cuenta.ahorro > 0 ? ` <s>${plata(cuenta.total + cuenta.ahorro)}</s>` : ". Con estas prendas la promo no ahorra: se cobra el precio normal.");
  }

  // ----- Tocar -----
  function terminar(resultado) {
    const avisar = responder;
    responder = null;
    if (ventana.open) ventana.close();
    if (avisar) avisar(resultado);
  }
  ventana.addEventListener("close", () => terminar(null));                 // tecla Esc
  caja("buscar").addEventListener("input", dibujarLista);

  ventana.addEventListener("click", (evento) => {
    const boton = evento.target.closest("button");
    if (!boton || boton.disabled) return;
    const d = boton.dataset;
    if (d.armar === "cerrar") return terminar(null);
    if (d.armar === "listo") {
      const items = [];                        // dos iguales → una línea con cantidad 2
      elegidas.forEach((e) => {
        const igual = items.find((x) => x.producto_id === e.producto_id && x.talla === e.talla && x.color === e.color);
        if (igual) igual.cantidad++; else items.push({ ...e, cantidad: 1 });
      });
      return terminar({ promo, items });
    }
    if (d.armarPromo !== undefined) { elegirPromo(o.promos.find((x) => x.promo_id === d.armarPromo)); return dibujar(); }
    if (d.armarQuitar !== undefined) { elegidas.splice(Number(d.armarQuitar), 1); return dibujar(); }

    const tarjeta = boton.closest("[data-armar-id]");
    if (!tarjeta) return;
    const p = prenda(tarjeta.dataset.armarId), m = marcas[p.id];
    if (d.armarColor !== undefined) {
      m.color = d.armarColor;
      // Si la talla marcada no hay en este color, se suelta para que elija otra
      if (!variantesDe(p).some((v) => v.color === m.color && v.talla === m.talla && libre(p, v) > 0)) delete m.talla;
    }
    if (d.armarTalla !== undefined) m.talla = d.armarTalla;
    if (d.armar === "elegir") {
      elegidas.push({ producto_id: p.id, talla: m.talla, color: m.color });
      return dibujar();
    }
    dibujarLista();
  });

  return function (opciones) {
    if (responder) terminar(null);
    o = { yaTiene: [], ...opciones };
    elegirPromo(o.promos[0]);
    const e = o.empezarCon, p = e && prenda(e.producto_id);
    const v = p && promo.productos.includes(String(p.id)) && variantesDe(p).find((x) => x.talla === e.talla && x.color === e.color);
    if (v && libre(p, v) > 0) elegidas.push({ producto_id: p.id, talla: v.talla, color: v.color });
    dibujar();
    ventana.showModal();
    caja("lista").scrollTop = 0;
    return new Promise((ok) => { responder = ok; });
  };
})();
