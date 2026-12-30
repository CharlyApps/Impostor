import { DurableObject } from "cloudflare:workers";
import { handleApiRequest } from "../shared/apiHandler.js";
import { generateRoomCode, normalizeRoomCode } from "../shared/gameEngine.js";

const ROOM_STALE_MS = 24 * 60 * 60 * 1000;

function jsonError(status, error) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * SQLite-backed Durable Object storing state for a single game room.
 */
export class RoomDurableObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS room_kv (code TEXT PRIMARY KEY, data TEXT NOT NULL, etag INTEGER NOT NULL)"
    );

    this.store = {
      getRoom: async (code) => {
        const rows = this.sql
          .exec("SELECT data, etag FROM room_kv WHERE code = ?", code)
          .toArray();
        if (rows.length === 0) return null;
        return { room: JSON.parse(rows[0].data), etag: String(rows[0].etag) };
      },

      createRoom: async (code, room) => {
        const rows = this.sql
          .exec("SELECT data, etag FROM room_kv WHERE code = ?", code)
          .toArray();
        if (rows.length === 0) {
          this.sql.exec(
            "INSERT INTO room_kv (code, data, etag) VALUES (?, ?, 1)",
            code,
            JSON.stringify(room)
          );
          return { ok: true, etag: "1" };
        }

        const existing = JSON.parse(rows[0].data);
        if (Date.now() - (existing.updatedAt || 0) > ROOM_STALE_MS) {
          const nextEtag = Number(rows[0].etag || 0) + 1;
          this.sql.exec(
            "UPDATE room_kv SET data = ?, etag = ? WHERE code = ? AND etag = ?",
            JSON.stringify(room),
            nextEtag,
            code,
            rows[0].etag
          );
          return { ok: true, etag: String(nextEtag) };
        }

        return { ok: false };
      },

      saveRoom: async (code, room, expectedEtag) => {
        const rows = this.sql
          .exec("SELECT etag FROM room_kv WHERE code = ?", code)
          .toArray();
        if (rows.length === 0 || String(rows[0].etag) !== String(expectedEtag)) {
          return { ok: false };
        }
        const nextEtag = Number(rows[0].etag) + 1;
        this.sql.exec(
          "UPDATE room_kv SET data = ?, etag = ? WHERE code = ? AND etag = ?",
          JSON.stringify(room),
          nextEtag,
          code,
          Number(expectedEtag)
        );
        return { ok: true, etag: String(nextEtag) };
      },
    };
  }

  async fetch(request) {
    return handleApiRequest(request, this.store);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    if (pathname.startsWith("/api")) {
      if (request.method === "OPTIONS") {
        return handleApiRequest(request, null);
      }

      if (pathname === "/api/room/create" && request.method === "POST") {
        const bodyText = await request.text();
        for (let attempt = 0; attempt < 8; attempt++) {
          const code = generateRoomCode();
          const headers = new Headers(request.headers);
          headers.set("x-preselected-code", code);
          const subReq = new Request(request.url, {
            method: "POST",
            headers,
            body: bodyText,
          });
          const res = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(subReq);
          if (res.status !== 409) {
            return res;
          }
        }
        return jsonError(503, "No pudimos crear la sala, intenta de nuevo.");
      }

      if (pathname === "/api/room" && request.method === "GET") {
        const code = normalizeRoomCode(url.searchParams.get("code"));
        if (!code) {
          return jsonError(400, "Código inválido.");
        }
        return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
      }

      if (
        (pathname === "/api/room/join" || pathname === "/api/room/action") &&
        request.method === "POST"
      ) {
        const body = await request
          .clone()
          .json()
          .catch(() => ({}));
        const code = normalizeRoomCode(body?.code);
        if (!code) {
          return jsonError(400, "Ingresa el código de la sala.");
        }
        return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
      }

      return jsonError(404, "Ruta no encontrada.");
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
};
