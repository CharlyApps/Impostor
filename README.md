# 🕵️ El Impostor — Juego Familiar Multijugador

Juego web de **El Impostor** diseñado para jugar en familia o con amigos **cada quien desde su propio celular** (con salas, código de 4 letras, código QR y enlace para compartir por WhatsApp), sin cuentas ni inicio de sesión, y con tarjeta secreta cubierta para que nadie vea tu rol de reojo.

Compatible directamente (sin bases de datos externas ni variables de entorno) tanto con **Netlify** como con **Cloudflare Workers**.

---

## 🚀 Cómo publicarlo gratis (elige el que prefieras)

### Opción A: Publicar en Netlify (sin configurar nada)
Usa **Netlify Functions + Netlify Blobs** (incluidos gratis en Netlify sin crear bases de datos ni claves API):

1. Sube esta carpeta a un repositorio en GitHub.
2. En [app.netlify.com](https://app.netlify.com), haz clic en **Add new site → Import an existing project** y selecciona tu repositorio.
3. Netlify detectará `netlify.toml` automáticamente (`npm run build` y `dist`). Haz clic en **Deploy** ¡y listo!

*(O desde terminal con Netlify CLI: `npm run deploy:netlify`)*

---

### Opción B: Publicar en Cloudflare (sin configurar nada)
Usa **Cloudflare Workers + Static Assets + SQLite Durable Objects** (incluidos en el plan **Free** de Cloudflare gracias a `wrangler.jsonc`):

- **Desde terminal (1 comando):**
  ```bash
  npm run deploy:cloudflare
  ```
  *(La primera vez te abrirá el navegador para iniciar sesión en Cloudflare y te dará tu URL `https://impostor-familiar.<tu-subdominio>.workers.dev`).*

- **O conectando GitHub en Cloudflare:**
  En Cloudflare Dashboard → **Workers & Pages → Create → Import a repository**, elige tu repo y Cloudflare leerá `wrangler.jsonc` automáticamente (Build command: `npm run build`).

---

## 🏠 Probar localmente (o en el Wi-Fi de tu casa)

```bash
npm install
npm run dev -- --host
```

Abre `http://localhost:5173` (o la dirección `http://192.168.x.x:5173` que muestra la terminal para que todos en el mismo Wi-Fi entren desde su celular).
# Impostor
