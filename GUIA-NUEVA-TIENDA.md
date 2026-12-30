# Montar una tienda nueva en menos de 2 horas

Receta para pasar de "la dueña dijo que sí" a "su catálogo está en internet".
El catálogo y el panel son la **misma casa** para todas las tiendas. Lo único
que cambia es la **ficha** (`js/config.js`), la hoja de Google y las imágenes.

| Paso | Qué | Tiempo |
| --- | --- | --- |
| 0 | Pedirle los datos a la dueña | antes |
| 1 | Copiar la hoja de Google | 15 min |
| 2 | Apps Script: claves y publicar | 15 min |
| 3 | Copiar el repositorio | 15 min |
| 4 | Llenar la ficha `config.js` | 15 min |
| 5 | Publicar en GitHub Pages | 5 min |
| 6 | Probar todo | 20 min |
| 7 | Entregarle el panel a la dueña | 20 min |

---

## 0. Lo que le pides a la dueña (antes de empezar)

- [ ] Nombre de la tienda y eslogan (si tiene)
- [ ] Número de WhatsApp donde quiere recibir los pedidos
- [ ] Logo en PNG (mejor con fondo transparente)
- [ ] Sus colores (si no tiene, usa los de SapeaAlToque)
- [ ] Lista de productos: nombre, categoría, precio, tallas, colores y stock
  (un Excel del sistema de la tienda sirve, como el de Sileliz)
- [ ] Una o dos líneas de quiénes son, dirección, horario, links de redes y su política de cambios
- [ ] Nombre legal, RUC y el correo donde recibirá los reclamos (Libro de Reclamaciones)
- [ ] Fotos de los productos (las puede subir ella después desde el panel)

## 1. Copiar la hoja de Google (15 min)

1. Abre la hoja **SapeaAltoque - Sileliz** → **Archivo → Hacer una copia**.
   - Nombre: `SapeaAltoque - NombreTienda`.
   - La copia se lleva también el Apps Script. 👍
2. En la copia, **borra las filas de datos** (deja la fila 1 con los títulos) de:
   Productos, Variantes, Pedidos, Equivalencias y Medidas (si existe). Si copió las pestañas
   **Reclamos**, **Visitas** o **Cerrados**, bórralas completas: tienen datos personales de otras clientas.
3. Pega los productos de la tienda nueva en **Productos** y sus tallas en **Variantes**.
   - Cada producto necesita un `id` corto (ej: `VE01`) y `visible` = VERDADERO.
   - Cada talla/color es una fila en Variantes con su `producto_id` y `stock`.

## 2. Apps Script: claves y publicar (15 min)

En la **copia** de la hoja: **Extensiones → Apps Script**.

1. ⚙️ **Configuración del proyecto → Propiedades del script**. Revisa que estén estas 5
   (si no se copiaron, créalas):
   - `CLAVE`: una clave **nueva** para esta dueña (nunca la de otra tienda).
   - `CLOUDINARY_KEY` y `CLOUDINARY_SECRET`: las mismas de la cuenta de SapeaAlToque.
   - `CORREO_RECLAMOS`: el correo de esta tienda. `PROVEEDOR`: nombre legal, RUC y dirección.
     Después elige la función `probarCorreo` y dale ▶ **Ejecutar** para autorizar los correos.
   - 🔒 Estas claves NUNCA van en el código, en GitHub ni en el chat.
2. **Implementar → Nueva implementación** → tipo **App web**:
   - Ejecutar como: **Yo** · Quién tiene acceso: **Cualquier usuario**.
   - Autoriza los permisos (es tu propia cuenta).
3. Copia la **URL que termina en `/exec`**. La vas a pegar en `config.js`.
4. Prueba: abre esa URL en el navegador. Debe salir la lista de productos en JSON.

> Ojo: cada vez que cambies el código del script → **Administrar implementaciones → ✏️ → Nueva versión**.
> Guardar no basta.

## 3. Copiar el repositorio (15 min)

La primera vez (una sola vez): en GitHub, `catalogo-autoeditable` → **Settings** →
marca ✅ **Template repository**.

Para cada tienda:

1. En GitHub: **Use this template → Create a new repository**.
   - Dueño: `sapeaaltoque` · Nombre: el `id` de la tienda (ej: `modatina`) · Público.
2. En Git Bash, en `Documents/SapeaAltoque`:
   ```
   git clone https://github.com/sapeaaltoque/modatina.git
   ```
3. Abre la carpeta nueva en VS Code.

## 4. Llenar la ficha `js/config.js` (15 min)

Es el ÚNICO archivo de código que se cambia. Cada línea tiene su explicación:

| Campo | Ejemplo | Ojo |
| --- | --- | --- |
| `id` | `"modatina"` | sin espacios ni tildes; separa el carrito y la clave de cada tienda |
| `nombre` | `"Moda Tina"` | cabecera, título y mensajes de WhatsApp |
| `eslogan` | `"Tu estilo"` | `""` si no tiene |
| `whatsapp` | `"51999888777"` | 51 + número, sin espacios ni `+` |
| `urlApi` | `"https://script.google.com/.../exec"` | la del paso 2 |
| `cloudinary.cloud` | `"flgsvzzd"` | la misma cuenta para todas |
| `cloudinary.carpeta` | `"modatina"` | una carpeta por tienda |
| `prefijoPedido` | `"MT"` | 1 a 3 letras: pedidos `MT-K3J9Q` |
| `logo`, `favicon` | `"img/logo-modatina.png"` | pon las imágenes en `img/` |
| `nosotros`, `direccion`, `mapa`, `horario`, `cambios`, `redes` | (mira los de Sileliz) | salen en el pie; `""` o `[]` = no se muestra |
| `visitas` | `{ dias, horas }` | horas en que se puede agendar una visita; `null` = sin agenda. Los feriados se eligen en el panel |
| `libro` | `{ razonSocial, ruc }` | datos legales del Libro de Reclamaciones; `null` = sin libro |
| `colores` | `primario: "#0077FF"` | los de la tienda |

Además, **3 cosas fuera de config.js** (son las que lee WhatsApp/Android antes que el código):

- [ ] `index.html` → el bloque del `<title>` y las líneas `og:` (lo que sale al compartir el link):
  nombre, descripción y el link completo de la imagen, ej:
  `https://sapeaaltoque.github.io/modatina/img/compartir-modatina.jpg?v=1` (JPG de 1200x630, menos de 300 KB)
- [ ] `panel.webmanifest` → `"id"`, `"name"`, `"short_name"` y `"description"` con el nombre nuevo
- [ ] Borra de `img/` el logo, el favicon y `compartir-sileliz.jpg` de Sileliz (no son de esta tienda)

Luego:
```
git add .
git commit -m "Tienda Moda Tina: config, logo y título"
git push
```

## 5. Publicar en GitHub Pages (5 min)

GitHub → el repositorio nuevo → **Settings → Pages** → Branch: `main`, carpeta `/ (root)` → **Save**.
En 1-2 minutos queda en: `https://sapeaaltoque.github.io/modatina/`

## 6. Probar todo (20 min)

- [ ] El catálogo muestra el **logo, nombre, eslogan y colores** de la tienda nueva
- [ ] Salen sus productos (no los de Sileliz 😅)
- [ ] Un producto → talla → **Pedir por WhatsApp** abre el número de la tienda nueva
- [ ] El código del pedido empieza con su prefijo (ej: `MT-`)
- [ ] Carrito con 2 prendas → un solo mensaje con el total
- [ ] `panel.html` → entra con la clave nueva
- [ ] Editar un precio y verlo en el catálogo
- [ ] Subir una foto (debe quedar en la carpeta de la tienda en Cloudinary)
- [ ] El pedido de prueba aparece en **Pedidos** → márcalo Separado (baja stock) → Cancelado (vuelve)
- [ ] Borra en la hoja la fila del pedido de prueba

## 7. Entregarle el panel a la dueña (20 min)

1. En **su** celular: abre `https://sapeaaltoque.github.io/modatina/panel.html` → **📲 Instalar**.
2. Que ella misma escriba la clave (se queda guardada en su celular).
3. Enséñale lo básico: cambiar precio/stock, agregar producto con foto, atender un pedido,
   separar, marcar pagado y mirar **📊 Ventas**.
4. Pásale el link del catálogo para su Instagram, TikTok y estados de WhatsApp
   (y un QR para la tienda física).

---

## Cuando mejores la plantilla

Si arreglas algo en `catalogo-autoeditable`, para pasarlo a una tienda copia **todo menos**
`js/config.js`, `img/`, el bloque del `<title>` y las líneas `og:` de `index.html` y `panel.webmanifest`.
Si cambiaste `apps-script/Codigo.gs`, pégalo también en el Apps Script de **esa** hoja
y publica **Nueva versión**. Sube el número `?v=` en `index.html` y `panel.html`.
