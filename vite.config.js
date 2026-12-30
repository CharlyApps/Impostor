import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function localImpostorApiPlugin() {
  let storePromise = null;
  let handlerPromise = null;

  async function attachMiddleware(server) {
    server.middlewares.use(async (req, res, next) => {
      if (!req.url || !req.url.startsWith('/api')) {
        return next();
      }

      try {
        if (!storePromise) {
          storePromise = import('./shared/gameEngine.js').then(
            (m) => new m.InMemoryRoomStore()
          );
        }
        if (!handlerPromise) {
          handlerPromise = import('./shared/apiHandler.js').then(
            (m) => m.handleApiRequest
          );
        }

        const [store, handleApiRequest] = await Promise.all([
          storePromise,
          handlerPromise,
        ]);

        const protocol = req.headers['x-forwarded-proto'] || 'http';
        const host = req.headers.host || 'localhost:5173';
        const fullUrl = `${protocol}://${host}${req.url}`;

        const chunks = [];
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          for await (const chunk of req) {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
          }
        }
        const bodyBuffer = chunks.length > 0 ? Buffer.concat(chunks) : undefined;

        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) {
          if (Array.isArray(value)) {
            for (const v of value) headers.append(key, v);
          } else if (typeof value === 'string') {
            headers.set(key, value);
          }
        }

        const webRequest = new Request(fullUrl, {
          method: req.method,
          headers,
          body: bodyBuffer && bodyBuffer.length > 0 ? bodyBuffer : undefined,
        });

        const webResponse = await handleApiRequest(webRequest, store);

        res.statusCode = webResponse.status;
        webResponse.headers.forEach((val, key) => {
          res.setHeader(key, val);
        });

        const responseBody = Buffer.from(await webResponse.arrayBuffer());
        res.end(responseBody);
      } catch (err) {
        console.error('[local-api-error]', err);
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Error interno en el servidor local.' }));
      }
    });
  }

  return {
    name: 'local-impostor-api',
    configureServer(server) {
      attachMiddleware(server);
    },
    configurePreviewServer(server) {
      attachMiddleware(server);
    },
  };
}

export default defineConfig({
  plugins: [react(), localImpostorApiPlugin()],
  test: {
    environment: 'node',
  },
});
