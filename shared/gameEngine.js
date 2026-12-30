import { getCategories, normalizeLanguage, pickRandomWord } from "./words.js";

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_STALE_MS = 24 * 60 * 60 * 1000;
const MAX_PLAYERS = 25;

/**
 * User-facing error with HTTP status code.
 */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

/**
 * Returns an unbiased random integer in [0, max) using crypto.getRandomValues.
 */
function randomInt(max) {
  if (max <= 1) return 0;
  const range = 0x100000000;
  const limit = Math.floor(range / max) * max;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % max;
    }
  }
}

function randomHex(byteLength) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

/**
 * Generates a 24-character hex authentication token.
 */
export function generateToken() {
  return randomHex(12);
}

/**
 * Generates a player ID ("p_" + 12-character hex).
 */
export function generatePlayerId() {
  return `p_${randomHex(6)}`;
}

/**
 * Returns a new Fisher-Yates shuffled copy of an array.
 */
export function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Generates a 4-character room code without ambiguous 0/O/1/I characters.
 */
export function generateRoomCode() {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Normalizes a user-supplied room code to uppercase alphanumeric characters.
 */
export function normalizeRoomCode(code) {
  return String(code || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Sanitizes and validates a player's display name.
 */
export function sanitizePlayerName(name, lang = "es") {
  const clean = String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 20)
    .trim();
  if (!clean) {
    throw new HttpError(
      400,
      normalizeLanguage(lang) === "en"
        ? "Please enter your name to continue."
        : "Escribe tu nombre para continuar."
    );
  }
  return clean;
}

function disambiguateName(baseName, players, excludePlayerId = null) {
  const isTaken = (candidate) =>
    players.some(
      (p) => p.id !== excludePlayerId && p.name.toLowerCase() === candidate.toLowerCase()
    );
  if (!isTaken(baseName)) return baseName;
  let suffix = 2;
  while (isTaken(`${baseName} ${suffix}`)) {
    suffix++;
  }
  return `${baseName} ${suffix}`;
}

/**
 * Optimistic-concurrency in-memory room store for tests and local runs.
 */
export class InMemoryRoomStore {
  constructor() {
    this.rooms = new Map();
  }

  async getRoom(code) {
    const entry = this.rooms.get(code);
    if (!entry) return null;
    return { room: JSON.parse(entry.json), etag: String(entry.etag) };
  }

  async createRoom(code, room) {
    const existingEntry = this.rooms.get(code);
    if (!existingEntry) {
      const etag = 1;
      this.rooms.set(code, { json: JSON.stringify(room), etag });
      return { ok: true, etag: String(etag) };
    }
    const existing = JSON.parse(existingEntry.json);
    if (Date.now() - (existing.updatedAt || 0) > ROOM_STALE_MS) {
      const etag = (existingEntry.etag || 0) + 1;
      this.rooms.set(code, { json: JSON.stringify(room), etag });
      return { ok: true, etag: String(etag) };
    }
    return { ok: false };
  }

  async saveRoom(code, room, expectedEtag) {
    const entry = this.rooms.get(code);
    if (!entry || String(entry.etag) !== String(expectedEtag)) {
      return { ok: false };
    }
    const nextEtag = entry.etag + 1;
    this.rooms.set(code, { json: JSON.stringify(room), etag: nextEtag });
    return { ok: true, etag: String(nextEtag) };
  }
}

/**
 * Applies an atomic read-modify-write mutation with optimistic ETag retries.
 */
export async function mutateRoom(store, code, mutatorFn, maxRetries = 6) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const current = await store.getRoom(code);
    if (!current) {
      throw new HttpError(404, "No encontramos esa sala. Verifica el código.");
    }

    const rawResult = await mutatorFn(current.room);
    const hasEnvelope =
      rawResult &&
      typeof rawResult === "object" &&
      ("skipSave" in rawResult || ("room" in rawResult && "responseData" in rawResult));

    const roomToSave = hasEnvelope && rawResult.room ? rawResult.room : current.room;
    const responseResult = hasEnvelope ? rawResult.responseData : rawResult;

    if (hasEnvelope && rawResult.skipSave) {
      return { room: roomToSave, result: responseResult };
    }

    roomToSave.version = (roomToSave.version || 0) + 1;
    roomToSave.updatedAt = Date.now();

    const saved = await store.saveRoom(code, roomToSave, current.etag);
    if (saved.ok) {
      return { room: roomToSave, result: responseResult };
    }

    if (attempt < maxRetries - 1) {
      const backoffMs = 20 + randomInt(51);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  throw new HttpError(409, "La sala está ocupada, intenta de nuevo.");
}

/**
 * Builds the initial state for a newly created room.
 */
export function createNewRoomState(code, hostName, language = "es") {
  const lang = normalizeLanguage(language);
  const cleanName = sanitizePlayerName(hostName, lang);
  const now = Date.now();
  const hostPlayer = {
    id: generatePlayerId(),
    token: generateToken(),
    name: cleanName,
    score: 0,
    joinedAt: now,
  };

  return {
    code,
    createdAt: now,
    updatedAt: now,
    version: 1,
    hostId: hostPlayer.id,
    phase: "lobby",
    settings: {
      language: lang,
      impostorCount: 1,
      category: "all",
      showCategoryToImpostor: true,
    },
    players: [hostPlayer],
    usedWords: [],
    round: null,
  };
}

/**
 * Adds a new player or reconnects an existing player in any phase.
 */
export function joinRoomState(room, { name, playerId, playerToken }) {
  const lang = normalizeLanguage(room.settings?.language);
  if (playerId && playerToken) {
    const existing = room.players.find(
      (p) => p.id === playerId && p.token === playerToken
    );
    if (existing) {
      if (name && String(name).trim()) {
        const cleanName = sanitizePlayerName(name, lang);
        existing.name = disambiguateName(cleanName, room.players, existing.id);
      }
      return {
        playerId: existing.id,
        playerToken: existing.token,
        reconnected: true,
      };
    }
  }

  const cleanName = sanitizePlayerName(name, lang);
  if (room.players.length >= MAX_PLAYERS) {
    throw new HttpError(
      400,
      lang === "en"
        ? "This room is full (maximum 25 players)."
        : "La sala está llena (máximo 25 jugadores)."
    );
  }

  const uniqueName = disambiguateName(cleanName, room.players);
  const newPlayer = {
    id: generatePlayerId(),
    token: generateToken(),
    name: uniqueName,
    score: 0,
    joinedAt: Date.now(),
  };
  room.players.push(newPlayer);

  return {
    playerId: newPlayer.id,
    playerToken: newPlayer.token,
    reconnected: false,
  };
}

/**
 * Tallies votes, awards scores once, and transitions the room to "revealed".
 */
export function finalizeVoting(room, mode = "vote") {
  const votes = room.round?.votes || {};
  const tally = {};
  for (const targetId of Object.values(votes)) {
    tally[targetId] = (tally[targetId] || 0) + 1;
  }

  let maxVotes = 0;
  for (const [targetId, count] of Object.entries(tally)) {
    if (targetId === "skip") continue;
    if (count > maxVotes) maxVotes = count;
  }

  const mostVotedIds =
    maxVotes > 0
      ? Object.keys(tally).filter((id) => id !== "skip" && tally[id] === maxVotes)
      : [];
  const skipVotes = tally.skip || 0;
  const caught =
    maxVotes > 0 &&
    maxVotes > skipVotes &&
    mostVotedIds.length === 1 &&
    room.round.impostorIds.includes(mostVotedIds[0]);

  if (!room.round.scored) {
    room.round.scored = true;
    if (mode === "vote") {
      if (caught) {
        for (const player of room.players) {
          if (room.round.impostorIds.includes(player.id)) continue;
          const votedFor = votes[player.id];
          if (votedFor && room.round.impostorIds.includes(votedFor)) {
            player.score = (player.score || 0) + 1;
          }
        }
      } else {
        for (const player of room.players) {
          if (room.round.impostorIds.includes(player.id)) {
            player.score = (player.score || 0) + 2;
          }
        }
      }
    }
  }

  room.phase = "revealed";
  room.round.result = {
    mode,
    caught: mode === "vote" ? caught : null,
    mostVotedIds,
    tally,
  };
}

function cleanupRemovedPlayerFromRound(room, removedId) {
  if (room.round) {
    if (room.round.votes) {
      delete room.round.votes[removedId];
      for (const [voterId, targetId] of Object.entries(room.round.votes)) {
        if (targetId === removedId) {
          delete room.round.votes[voterId];
        }
      }
    }
    room.round.activePlayerIds = (room.round.activePlayerIds || []).filter(
      (id) => id !== removedId
    );
    room.round.turnOrder = (room.round.turnOrder || []).filter(
      (id) => id !== removedId
    );
    if (room.round.startingPlayerId === removedId) {
      room.round.startingPlayerId = room.round.turnOrder[0] || null;
    }

    if (room.phase === "playing" || room.phase === "voting") {
      const anyImpostorRemaining = (room.round.impostorIds || []).some((id) =>
        room.players.some((p) => p.id === id)
      );
      if (!anyImpostorRemaining) {
        room.phase = "revealed";
        room.round.result = {
          mode: "manual",
          reason: "impostor_left",
          caught: true,
          mostVotedIds: [],
          tally: {},
        };
        return;
      }
    }

    if (room.phase === "voting") {
      const activePresent = room.round.activePlayerIds.filter((id) =>
        room.players.some((p) => p.id === id)
      );
      if (
        activePresent.length > 0 &&
        Object.keys(room.round.votes || {}).length >= 1 &&
        activePresent.every((id) => Boolean(room.round.votes[id]))
      ) {
        finalizeVoting(room, "vote");
      }
    }
  }

  if ((room.phase === "playing" || room.phase === "voting") && room.players.length < 3) {
    room.phase = "lobby";
  }
}

/**
 * Validates player authorization and applies a game action to the room state.
 */
export function applyRoomAction(room, { playerId, playerToken, action, payload }) {
  const lang = normalizeLanguage(room.settings?.language);
  const msg = (es, en) => (lang === "en" ? en : es);

  const actor = room.players.find(
    (p) => p.id === playerId && p.token === playerToken
  );
  if (!actor) {
    throw new HttpError(
      403,
      msg(
        "Tu sesión en esta sala terminó o fuiste removido.",
        "Your session in this room ended or you were removed."
      )
    );
  }

  const isHost = room.hostId === actor.id;
  const requireHost = () => {
    if (!isHost) {
      throw new HttpError(
        403,
        msg(
          "Solo el anfitrión puede hacer esto.",
          "Only the host can do this."
        )
      );
    }
  };

  switch (action) {
    case "update_settings": {
      requireHost();
      if (payload?.language !== undefined) {
        room.settings.language = normalizeLanguage(payload.language);
      }
      const activeCategories = getCategories(room.settings.language);
      if (payload?.impostorCount !== undefined) {
        const parsed = Number(payload.impostorCount);
        const count = Number.isFinite(parsed) ? Math.trunc(parsed) : 1;
        room.settings.impostorCount = Math.max(1, Math.min(3, count));
      }
      if (payload?.category !== undefined) {
        const validCategory =
          payload.category === "all" ||
          activeCategories.some((c) => c.id === payload.category);
        room.settings.category = validCategory ? payload.category : "all";
      }
      if (payload?.showCategoryToImpostor !== undefined) {
        room.settings.showCategoryToImpostor = Boolean(
          payload.showCategoryToImpostor
        );
      }
      break;
    }

    case "start_round": {
      requireHost();
      if (room.players.length < 3) {
        throw new HttpError(
          400,
          msg(
            "Se necesitan al menos 3 jugadores para iniciar.",
            "At least 3 players are needed to start."
          )
        );
      }

      const roundLang = normalizeLanguage(room.settings?.language);
      const picked = pickRandomWord(
        room.settings.category,
        room.usedWords || [],
        roundLang
      );
      if (picked.resetUsed) {
        room.usedWords = [picked.word];
      } else {
        room.usedWords = [...(room.usedWords || []), picked.word];
      }

      const activeIds = room.players.map((p) => p.id);
      const maxAllowedImpostors = Math.max(1, Math.min(3, activeIds.length - 2));
      const actualImpostorCount = Math.min(
        room.settings.impostorCount || 1,
        maxAllowedImpostors
      );
      const impostorIds = shuffle(activeIds).slice(0, actualImpostorCount);
      // Separate shuffle so impostor assignment never correlates with turn position.
      const turnOrder = shuffle(activeIds);

      const playerNamesById = Object.fromEntries(
        room.players.map((p) => [p.id, p.name])
      );

      room.round = {
        number: (room.round?.number || 0) + 1,
        activePlayerIds: activeIds,
        playerNamesById,
        categoryId: picked.categoryId,
        categoryLabel: picked.categoryLabel,
        secretWord: picked.word,
        impostorIds,
        impostorCountActual: actualImpostorCount,
        startingPlayerId: turnOrder[0],
        turnOrder,
        votes: {},
        scored: false,
        result: null,
      };
      room.phase = "playing";
      break;
    }

    case "start_voting": {
      requireHost();
      if (room.phase !== "playing" || !room.round) {
        throw new HttpError(
          400,
          "La ronda debe estar en juego para iniciar la votación."
        );
      }
      room.phase = "voting";
      room.round.votes = {};
      break;
    }

    case "cast_vote": {
      if (room.phase !== "voting" || !room.round) {
        throw new HttpError(
          400,
          msg("La votación no está activa.", "Voting is not active.")
        );
      }
      if (!room.round.activePlayerIds.includes(actor.id)) {
        throw new HttpError(
          400,
          msg(
            "Entraste con la ronda empezada; podrás votar en la siguiente ronda.",
            "You joined after this round started; you can vote in the next round."
          )
        );
      }

      const targetId = payload?.targetId;
      if (targetId === actor.id) {
        throw new HttpError(
          400,
          msg("No puedes votar por ti mismo.", "You cannot vote for yourself.")
        );
      }
      if (
        targetId !== "skip" &&
        !room.round.activePlayerIds.includes(targetId)
      ) {
        throw new HttpError(
          400,
          msg("Jugador inválido para votar.", "Invalid player to vote for.")
        );
      }

      room.round.votes[actor.id] = targetId;

      const activePresent = room.round.activePlayerIds.filter((id) =>
        room.players.some((p) => p.id === id)
      );
      if (
        activePresent.length > 0 &&
        activePresent.every((id) => Boolean(room.round.votes[id]))
      ) {
        finalizeVoting(room, "vote");
      }
      break;
    }

    case "reveal_round": {
      requireHost();
      if (room.phase !== "playing" && room.phase !== "voting") {
        throw new HttpError(400, "No hay una ronda activa para revelar.");
      }
      if (
        room.phase === "voting" &&
        Object.keys(room.round?.votes || {}).length > 0
      ) {
        finalizeVoting(room, "vote");
      } else {
        room.phase = "revealed";
        room.round.result = {
          mode: "manual",
          caught: null,
          mostVotedIds: [],
          tally: {},
        };
      }
      break;
    }

    case "back_to_lobby": {
      requireHost();
      room.phase = "lobby";
      break;
    }

    case "reset_scores": {
      requireHost();
      for (const p of room.players) {
        p.score = 0;
      }
      break;
    }

    case "kick_player": {
      requireHost();
      const targetId = payload?.targetId;
      if (!targetId || targetId === actor.id) {
        throw new HttpError(400, "No puedes expulsarte a ti mismo.");
      }
      const idx = room.players.findIndex((p) => p.id === targetId);
      if (idx === -1) {
        throw new HttpError(404, "El jugador ya no está en la sala.");
      }
      room.players.splice(idx, 1);
      cleanupRemovedPlayerFromRound(room, targetId);
      break;
    }

    case "leave_room": {
      const idx = room.players.findIndex((p) => p.id === actor.id);
      if (idx !== -1) {
        room.players.splice(idx, 1);
      }
      if (room.players.length > 0 && room.hostId === actor.id) {
        room.hostId = room.players[0].id;
      }
      cleanupRemovedPlayerFromRound(room, actor.id);
      break;
    }

    default:
      throw new HttpError(400, "Acción no reconocida.");
  }

  return { ok: true };
}

/**
 * Produces a player-safe projection of the room, stripping tokens, usedWords, and hidden secrets.
 */
export function sanitizeRoomForPlayer(room, playerId, playerToken) {
  const meRaw =
    room.players.find((p) => p.id === playerId && p.token === playerToken) ||
    null;
  const isRevealed = room.phase === "revealed";
  const inRoundSet = new Set(room.round?.activePlayerIds || []);

  const players = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    score: p.score || 0,
    isHost: p.id === room.hostId,
    inCurrentRound: room.phase === "lobby" ? true : inRoundSet.has(p.id),
  }));

  let me = null;
  if (meRaw) {
    let role = null;
    if (room.round && room.phase !== "lobby" && inRoundSet.has(meRaw.id)) {
      const isImpostor = room.round.impostorIds.includes(meRaw.id);
      role = {
        isImpostor,
        secretWord: isImpostor && !isRevealed ? null : room.round.secretWord,
        categoryLabel:
          !isImpostor || room.settings.showCategoryToImpostor || isRevealed
            ? room.round.categoryLabel
            : null,
      };
    }

    me = {
      id: meRaw.id,
      name: meRaw.name,
      isHost: meRaw.id === room.hostId,
      inCurrentRound: room.phase === "lobby" ? true : inRoundSet.has(meRaw.id),
      role,
      myVote: room.round?.votes?.[meRaw.id] || null,
    };
  }

  const round = room.round
    ? {
        number: room.round.number,
        activePlayerIds: room.round.activePlayerIds,
        startingPlayerId: room.round.startingPlayerId,
        turnOrder: room.round.turnOrder,
        impostorCountActual: room.round.impostorCountActual,
        votedPlayerIds: Object.keys(room.round.votes || {}),
        categoryLabel: isRevealed ? room.round.categoryLabel : null,
        secretWord: isRevealed ? room.round.secretWord : null,
        impostorIds: isRevealed ? room.round.impostorIds : null,
        impostorNames: isRevealed
          ? (room.round.impostorIds || []).map(
              (id) =>
                room.players.find((p) => p.id === id)?.name ||
                room.round.playerNamesById?.[id] ||
                "Jugador"
            )
          : null,
        votes: isRevealed ? room.round.votes : null,
        result: isRevealed ? room.round.result : null,
      }
    : null;

  const roomLang = normalizeLanguage(room.settings?.language);
  const normalizedSettings = {
    language: roomLang,
    ...room.settings,
  };
  normalizedSettings.language = roomLang;

  return {
    code: room.code,
    version: room.version,
    hostId: room.hostId,
    phase: room.phase,
    settings: normalizedSettings,
    categories: getCategories(roomLang).map((c) => ({
      id: c.id,
      label: c.label,
    })),
    players,
    me,
    round,
  };
}
