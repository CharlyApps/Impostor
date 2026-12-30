/**
 * Custom error carrying HTTP status code from the room API.
 */
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function requestJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError('Sin conexión. Revisa tu internet e intenta de nuevo.', 0);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Error del servidor (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return data;
}

export function createRoom(name) {
  return requestJson('/api/room/create', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export function joinRoom({ code, name, playerId, playerToken }) {
  const body = { code, name };
  if (playerId) body.playerId = playerId;
  if (playerToken) body.playerToken = playerToken;

  return requestJson('/api/room/join', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function fetchRoom({ code, playerId, playerToken }) {
  const params = new URLSearchParams({
    code,
    playerId,
  });

  return requestJson(`/api/room?${params.toString()}`, {
    method: 'GET',
    headers: {
      'x-player-token': playerToken,
    },
  });
}

export function sendAction({ code, playerId, playerToken, action, payload = {} }) {
  return requestJson('/api/room/action', {
    method: 'POST',
    body: JSON.stringify({
      code,
      playerId,
      playerToken,
      action,
      payload,
    }),
  });
}
