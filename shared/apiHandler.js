import {
  HttpError,
  applyRoomAction,
  createNewRoomState,
  generateRoomCode,
  joinRoomState,
  mutateRoom,
  normalizeRoomCode,
  sanitizeRoomForPlayer,
} from "./gameEngine.js";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Player-Token, X-Preselected-Code",
};

function jsonResponse(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS,
    },
  });
}

async function readJsonBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    throw new HttpError(400, "Cuerpo JSON inválido.");
  }
}

/**
 * Handles all /api/* HTTP requests against any RoomStore implementation.
 */
export async function handleApiRequest(request, store) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: CORS_HEADERS,
    });
  }

  try {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "GET" && pathname === "/api/room") {
      const code = normalizeRoomCode(url.searchParams.get("code"));
      const playerId = url.searchParams.get("playerId") || "";
      const playerToken =
        request.headers.get("x-player-token") ||
        url.searchParams.get("playerToken") ||
        "";

      const found = code ? await store.getRoom(code) : null;
      if (!found) {
        return jsonResponse(404, {
          error: "No encontramos esa sala. Verifica el código.",
        });
      }

      if (playerId && found.room.players.every((p) => p.id !== playerId)) {
        return jsonResponse(403, {
          error: "Ya no estás en esta sala.",
          code: "NOT_IN_ROOM",
        });
      }

      return jsonResponse(200, {
        room: sanitizeRoomForPlayer(found.room, playerId, playerToken),
      });
    }

    if (request.method === "POST" && pathname === "/api/room/create") {
      const { name, language } = await readJsonBody(request);
      const forcedCode = normalizeRoomCode(
        request.headers.get("x-preselected-code")
      );

      if (forcedCode) {
        const room = createNewRoomState(forcedCode, name, language);
        const host = room.players[0];
        const created = await store.createRoom(forcedCode, room);
        if (!created.ok) {
          return jsonResponse(409, { error: "Código en uso" });
        }
        return jsonResponse(200, {
          code: forcedCode,
          playerId: host.id,
          playerToken: host.token,
          room: sanitizeRoomForPlayer(room, host.id, host.token),
        });
      }

      for (let attempt = 0; attempt < 10; attempt++) {
        const code = generateRoomCode();
        const room = createNewRoomState(code, name, language);
        const host = room.players[0];
        const created = await store.createRoom(code, room);
        if (created.ok) {
          return jsonResponse(200, {
            code,
            playerId: host.id,
            playerToken: host.token,
            room: sanitizeRoomForPlayer(room, host.id, host.token),
          });
        }
      }

      throw new HttpError(503, "No pudimos crear la sala, intenta de nuevo.");
    }

    if (request.method === "POST" && pathname === "/api/room/join") {
      const { code: rawCode, name, playerId, playerToken } = await readJsonBody(
        request
      );
      const code = normalizeRoomCode(rawCode);
      const { room, result } = await mutateRoom(store, code, (currentRoom) =>
        joinRoomState(currentRoom, { name, playerId, playerToken })
      );

      return jsonResponse(200, {
        code,
        playerId: result.playerId,
        playerToken: result.playerToken,
        room: sanitizeRoomForPlayer(room, result.playerId, result.playerToken),
      });
    }

    if (request.method === "POST" && pathname === "/api/room/action") {
      const { code: rawCode, playerId, playerToken, action, payload } =
        await readJsonBody(request);
      const code = normalizeRoomCode(rawCode);
      const { room } = await mutateRoom(store, code, (currentRoom) =>
        applyRoomAction(currentRoom, { playerId, playerToken, action, payload })
      );

      if (action === "leave_room") {
        return jsonResponse(200, { left: true });
      }

      return jsonResponse(200, {
        room: sanitizeRoomForPlayer(room, playerId, playerToken),
      });
    }

    return jsonResponse(404, { error: "Ruta no encontrada." });
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(err.status, { error: err.message });
    }
    console.error("Unhandled API error:", err);
    return jsonResponse(500, { error: "Ocurrió un error en el servidor." });
  }
}
