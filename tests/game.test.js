import { describe, it, expect } from "vitest";
import {
  CATEGORIES,
  CATEGORIES_EN,
  CATEGORIES_ES,
  getCategories,
  pickRandomWord,
} from "../shared/words.js";
import { InMemoryRoomStore } from "../shared/gameEngine.js";
import { handleApiRequest } from "../shared/apiHandler.js";

async function apiCall(store, method, path, body = null, headers = {}) {
  const init = {
    method,
    headers: {
      ...(body !== null ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  };
  const response = await handleApiRequest(
    new Request(`http://localhost${path}`, init),
    store
  );
  const data = await response.json();
  return { status: response.status, data };
}

async function createRoom(store, name = "Host") {
  const res = await apiCall(store, "POST", "/api/room/create", { name });
  expect(res.status).toBe(200);
  return {
    code: res.data.code,
    id: res.data.playerId,
    token: res.data.playerToken,
    room: res.data.room,
  };
}

async function joinRoom(store, code, name, extra = {}) {
  const res = await apiCall(store, "POST", "/api/room/join", {
    code,
    name,
    ...extra,
  });
  return res;
}

async function getRoom(store, code, player) {
  return apiCall(
    store,
    "GET",
    `/api/room?code=${encodeURIComponent(code)}&playerId=${encodeURIComponent(player.id)}`,
    null,
    { "X-Player-Token": player.token }
  );
}

async function doAction(store, code, player, action, payload = {}) {
  return apiCall(store, "POST", "/api/room/action", {
    code,
    playerId: player.id,
    playerToken: player.token,
    action,
    payload,
  });
}

async function setupRoomWithPlayers(names) {
  const store = new InMemoryRoomStore();
  const host = await createRoom(store, names[0]);
  const players = [{ id: host.id, token: host.token, name: names[0] }];
  for (const name of names.slice(1)) {
    const res = await joinRoom(store, host.code, name);
    expect(res.status).toBe(200);
    players.push({
      id: res.data.playerId,
      token: res.data.playerToken,
      name: res.data.room.me.name,
    });
  }
  return { store, code: host.code, host: players[0], players };
}

async function findRoles(store, code, players) {
  const views = await Promise.all(
    players.map(async (p) => {
      const res = await getRoom(store, code, p);
      expect(res.status).toBe(200);
      return { player: p, room: res.data.room };
    })
  );
  const impostors = views.filter((v) => v.room.me?.role?.isImpostor === true);
  const innocents = views.filter((v) => v.room.me?.role?.isImpostor === false);
  return { views, impostors, innocents };
}

describe("1. Word bank integrity", () => {
  it("contains 12 categories and each has at least 36 unique words", () => {
    expect(CATEGORIES).toHaveLength(12);
    for (const category of CATEGORIES) {
      expect(category.id).toBeTruthy();
      expect(category.label).toBeTruthy();
      const uniqueWords = new Set(
        category.words.map((w) => w.trim().toLowerCase())
      );
      expect(uniqueWords.size).toBeGreaterThanOrEqual(36);
    }
  });

  it("pickRandomWord respects categoryId, avoids usedWords, and resets when exhausted", () => {
    const category = CATEGORIES[0];
    const uniqueWords = Array.from(
      new Set(category.words.map((w) => w.trim()))
    );
    const used = [];

    for (let i = 0; i < uniqueWords.length; i++) {
      const picked = pickRandomWord(category.id, used);
      expect(picked.categoryId).toBe(category.id);
      expect(picked.categoryLabel).toBe(category.label);
      expect(picked.resetUsed).toBe(false);
      expect(
        used.some((w) => w.toLowerCase() === picked.word.toLowerCase())
      ).toBe(false);
      expect(
        uniqueWords.some((w) => w.toLowerCase() === picked.word.toLowerCase())
      ).toBe(true);
      used.push(picked.word);
    }

    const afterExhaustion = pickRandomWord(category.id, used);
    expect(afterExhaustion.categoryId).toBe(category.id);
    expect(afterExhaustion.categoryLabel).toBe(category.label);
    expect(afterExhaustion.resetUsed).toBe(true);
    expect(uniqueWords).toContain(afterExhaustion.word);
  });
});

describe("2. Room creation & joining via HTTP", () => {
  it("POST /api/room/create generates a 4-char unambiguous code and sets creator as host", async () => {
    const store = new InMemoryRoomStore();
    for (let i = 0; i < 20; i++) {
      const created = await createRoom(store, "Sofi");
      expect(created.code).toMatch(/^[A-Z0-9]{4}$/);
      expect(created.code).not.toMatch(/[0O1I]/);
      expect(created.room.hostId).toBe(created.id);
      expect(created.room.phase).toBe("lobby");
      expect(created.room.players).toHaveLength(1);
      expect(created.room.players[0].id).toBe(created.id);
      expect(created.room.players[0].isHost).toBe(true);
      expect(created.room.me.isHost).toBe(true);
    }
  });

  it("POST /api/room/join disambiguates duplicate names and reconnects with valid credentials", async () => {
    const store = new InMemoryRoomStore();
    const host = await createRoom(store, "Sofi");

    const join2 = await joinRoom(store, host.code, "Sofi");
    expect(join2.status).toBe(200);
    expect(join2.data.room.me.name).toBe("Sofi 2");

    const join3 = await joinRoom(store, host.code, "Sofi");
    expect(join3.status).toBe(200);
    expect(join3.data.room.me.name).toBe("Sofi 3");
    expect(join3.data.room.players.map((p) => p.name)).toEqual([
      "Sofi",
      "Sofi 2",
      "Sofi 3",
    ]);

    const reconnect = await joinRoom(store, host.code, "Sofi 2", {
      playerId: join2.data.playerId,
      playerToken: join2.data.playerToken,
    });
    expect(reconnect.status).toBe(200);
    expect(reconnect.data.playerId).toBe(join2.data.playerId);
    expect(reconnect.data.playerToken).toBe(join2.data.playerToken);
    expect(reconnect.data.room.me.name).toBe("Sofi 2");
    expect(reconnect.data.room.players).toHaveLength(3);
  });
});

describe("3. Anti-cheat sanitization during playing and voting", () => {
  it("never exposes playerToken or usedWords, and hides secretWord/impostorIds appropriately", async () => {
    const { store, code, host, players } = await setupRoomWithPlayers([
      "Ana",
      "Luis",
      "Sofi",
      "Mateo",
    ]);

    const startRes = await doAction(store, code, host, "start_round");
    expect(startRes.status).toBe(200);

    const assertSanitized = (responseObj, allPlayers) => {
      const serialized = JSON.stringify(responseObj);
      expect(serialized).not.toContain("usedWords");
      expect(serialized).not.toContain("playerToken");
      for (const p of allPlayers) {
        expect(serialized).not.toContain(p.token);
      }
      for (const listed of responseObj.room.players) {
        expect(listed).not.toHaveProperty("token");
        expect(listed).not.toHaveProperty("playerToken");
      }
    };

    const verifyPhaseViews = async (expectedPhase) => {
      const { views, impostors, innocents } = await findRoles(
        store,
        code,
        players
      );
      expect(impostors).toHaveLength(1);
      expect(innocents).toHaveLength(3);

      for (const v of views) {
        expect(v.room.phase).toBe(expectedPhase);
        assertSanitized({ room: v.room }, players);
        expect(v.room.round.secretWord).toBeNull();
        expect(v.room.round.impostorIds).toBeNull();
        expect(v.room.round.categoryLabel).toBeNull();
        expect(v.room.round.impostorNames).toBeNull();
        expect(v.room.round.votes).toBeNull();
        expect(v.room.round.result).toBeNull();
      }

      for (const inn of innocents) {
        expect(inn.room.me.role.isImpostor).toBe(false);
        expect(typeof inn.room.me.role.secretWord).toBe("string");
        expect(inn.room.me.role.secretWord.length).toBeGreaterThan(0);
        expect(typeof inn.room.me.role.categoryLabel).toBe("string");
        expect(inn.room.me.role.categoryLabel.length).toBeGreaterThan(0);
      }

      const imp = impostors[0];
      expect(imp.room.me.role.isImpostor).toBe(true);
      expect(imp.room.me.role.secretWord).toBeNull();
      expect(imp.room.me.role.categoryLabel).toBe(
        innocents[0].room.me.role.categoryLabel
      );
    };

    await verifyPhaseViews("playing");

    const voteRes = await doAction(store, code, host, "start_voting");
    expect(voteRes.status).toBe(200);
    assertSanitized(voteRes.data, players);

    await verifyPhaseViews("voting");

    // Disable showCategoryToImpostor and start another round to verify impostor gets categoryLabel: null
    await doAction(store, code, host, "reveal_round");
    await doAction(store, code, host, "update_settings", {
      showCategoryToImpostor: false,
    });
    await doAction(store, code, host, "start_round");

    for (const phase of ["playing", "voting"]) {
      if (phase === "voting") {
        await doAction(store, code, host, "start_voting");
      }
      const { impostors, innocents } = await findRoles(store, code, players);
      expect(impostors).toHaveLength(1);
      expect(impostors[0].room.me.role.isImpostor).toBe(true);
      expect(impostors[0].room.me.role.secretWord).toBeNull();
      expect(impostors[0].room.me.role.categoryLabel).toBeNull();
      expect(innocents[0].room.me.role.categoryLabel).toBeTruthy();
      expect(innocents[0].room.me.role.secretWord).toBeTruthy();
    }
  });
});

describe("4. Late joiner during active round", () => {
  it("marks late joiner out of current round, blocks voting, and includes them on next start_round", async () => {
    const { store, code, host } = await setupRoomWithPlayers([
      "Ana",
      "Luis",
      "Sofi",
    ]);

    await doAction(store, code, host, "start_round");

    const lateRes = await joinRoom(store, code, "Diego");
    expect(lateRes.status).toBe(200);
    const latePlayer = {
      id: lateRes.data.playerId,
      token: lateRes.data.playerToken,
      name: lateRes.data.room.me.name,
    };

    expect(lateRes.data.room.me.inCurrentRound).toBe(false);
    expect(lateRes.data.room.me.role).toBeNull();
    const listedLate = lateRes.data.room.players.find(
      (p) => p.id === latePlayer.id
    );
    expect(listedLate.inCurrentRound).toBe(false);

    await doAction(store, code, host, "start_voting");

    const lateVoteRes = await doAction(store, code, latePlayer, "cast_vote", {
      targetId: host.id,
    });
    expect(lateVoteRes.status).toBe(400);

    await doAction(store, code, host, "reveal_round");
    await doAction(store, code, host, "start_round");

    const nextRoundView = await getRoom(store, code, latePlayer);
    expect(nextRoundView.status).toBe(200);
    expect(nextRoundView.data.room.me.inCurrentRound).toBe(true);
    expect(nextRoundView.data.room.me.role).not.toBeNull();
    expect(
      nextRoundView.data.room.players.find((p) => p.id === latePlayer.id)
        .inCurrentRound
    ).toBe(true);
  });
});

describe("5. Voting, score calculation, and reveal", () => {
  it("disallows self-voting and auto-reveals + awards +1 to accurate innocents when impostor is caught", async () => {
    const { store, code, host, players } = await setupRoomWithPlayers([
      "Ana",
      "Luis",
      "Sofi",
      "Mateo",
    ]);

    await doAction(store, code, host, "start_round");
    await doAction(store, code, host, "start_voting");

    const selfVote = await doAction(store, code, host, "cast_vote", {
      targetId: host.id,
    });
    expect(selfVote.status).toBe(400);

    const { impostors, innocents } = await findRoles(store, code, players);
    const imp = impostors[0].player;
    const [inn1, inn2, inn3] = innocents.map((i) => i.player);

    // 2 innocents vote for impostor, 1 innocent votes skip, impostor votes inn1
    await doAction(store, code, inn1, "cast_vote", { targetId: imp.id });
    await doAction(store, code, inn2, "cast_vote", { targetId: imp.id });
    const beforeLast = await doAction(store, code, inn3, "cast_vote", {
      targetId: "skip",
    });
    expect(beforeLast.data.room.phase).toBe("voting");

    const lastVote = await doAction(store, code, imp, "cast_vote", {
      targetId: inn1.id,
    });
    expect(lastVote.status).toBe(200);
    expect(lastVote.data.room.phase).toBe("revealed");
    expect(lastVote.data.room.round.result.caught).toBe(true);
    expect(lastVote.data.room.round.result.mostVotedIds).toEqual([imp.id]);

    const scores = Object.fromEntries(
      lastVote.data.room.players.map((p) => [p.id, p.score])
    );
    expect(scores[inn1.id]).toBe(1);
    expect(scores[inn2.id]).toBe(1);
    expect(scores[inn3.id]).toBe(0);
    expect(scores[imp.id]).toBe(0);
  });

  it("awards +2 to impostor and marks caught: false when innocents tie", async () => {
    const { store, code, host, players } = await setupRoomWithPlayers([
      "Ana",
      "Luis",
      "Sofi",
      "Mateo",
    ]);

    await doAction(store, code, host, "start_round");
    await doAction(store, code, host, "start_voting");

    const { impostors, innocents } = await findRoles(store, code, players);
    const imp = impostors[0].player;
    const [inn1, inn2, inn3] = innocents.map((i) => i.player);

    // 2 votes for impostor, 2 votes for inn1 -> tie
    await doAction(store, code, inn1, "cast_vote", { targetId: imp.id });
    await doAction(store, code, inn2, "cast_vote", { targetId: imp.id });
    await doAction(store, code, inn3, "cast_vote", { targetId: inn1.id });
    const finalRes = await doAction(store, code, imp, "cast_vote", {
      targetId: inn1.id,
    });

    expect(finalRes.data.room.phase).toBe("revealed");
    expect(finalRes.data.room.round.result.caught).toBe(false);
    expect(finalRes.data.room.round.result.mostVotedIds.sort()).toEqual(
      [imp.id, inn1.id].sort()
    );

    const scores = Object.fromEntries(
      finalRes.data.room.players.map((p) => [p.id, p.score])
    );
    expect(scores[imp.id]).toBe(2);
    expect(scores[inn1.id]).toBe(0);
    expect(scores[inn2.id]).toBe(0);
    expect(scores[inn3.id]).toBe(0);
  });

  it("awards +2 to impostor and marks caught: false when majority votes for an innocent", async () => {
    const { store, code, host, players } = await setupRoomWithPlayers([
      "Ana",
      "Luis",
      "Sofi",
      "Mateo",
    ]);

    await doAction(store, code, host, "start_round");
    await doAction(store, code, host, "start_voting");

    const { impostors, innocents } = await findRoles(store, code, players);
    const imp = impostors[0].player;
    const [inn1, inn2, inn3] = innocents.map((i) => i.player);

    await doAction(store, code, inn1, "cast_vote", { targetId: inn2.id });
    await doAction(store, code, inn2, "cast_vote", { targetId: inn1.id });
    await doAction(store, code, inn3, "cast_vote", { targetId: inn1.id });
    const finalRes = await doAction(store, code, imp, "cast_vote", {
      targetId: inn1.id,
    });

    expect(finalRes.data.room.phase).toBe("revealed");
    expect(finalRes.data.room.round.result.caught).toBe(false);
    expect(finalRes.data.room.round.result.mostVotedIds).toEqual([inn1.id]);

    const scores = Object.fromEntries(
      finalRes.data.room.players.map((p) => [p.id, p.score])
    );
    expect(scores[imp.id]).toBe(2);
    expect(scores[inn1.id]).toBe(0);
    expect(scores[inn2.id]).toBe(0);
    expect(scores[inn3.id]).toBe(0);
  });

  it("awards +2 to impostor and marks caught: false when votes favor skip", async () => {
    const { store, code, host, players } = await setupRoomWithPlayers([
      "Ana",
      "Luis",
      "Sofi",
      "Mateo",
    ]);

    await doAction(store, code, host, "start_round");
    await doAction(store, code, host, "start_voting");

    const { impostors, innocents } = await findRoles(store, code, players);
    const imp = impostors[0].player;
    const [inn1, inn2, inn3] = innocents.map((i) => i.player);

    await doAction(store, code, inn1, "cast_vote", { targetId: imp.id });
    await doAction(store, code, inn2, "cast_vote", { targetId: "skip" });
    await doAction(store, code, inn3, "cast_vote", { targetId: "skip" });
    const finalRes = await doAction(store, code, imp, "cast_vote", {
      targetId: inn1.id,
    });

    expect(finalRes.data.room.phase).toBe("revealed");
    expect(finalRes.data.room.round.result.caught).toBe(false);

    const scores = Object.fromEntries(
      finalRes.data.room.players.map((p) => [p.id, p.score])
    );
    expect(scores[imp.id]).toBe(2);
    expect(scores[inn1.id]).toBe(0);
    expect(scores[inn2.id]).toBe(0);
    expect(scores[inn3.id]).toBe(0);
  });
});

describe("6. Host transfer & player removal", () => {
  it("transfers hostId to the next player when the host leaves", async () => {
    const { store, code, host, players } = await setupRoomWithPlayers([
      "Ana",
      "Luis",
      "Sofi",
    ]);

    const leaveRes = await doAction(store, code, host, "leave_room");
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.data.left).toBe(true);

    const nextView = await getRoom(store, code, players[1]);
    expect(nextView.status).toBe(200);
    expect(nextView.data.room.hostId).toBe(players[1].id);
    expect(nextView.data.room.me.isHost).toBe(true);
    expect(nextView.data.room.players).toHaveLength(2);
  });

  it("returns 403 on GET /api/room after a player is kicked", async () => {
    const { store, code, host, players } = await setupRoomWithPlayers([
      "Ana",
      "Luis",
      "Sofi",
    ]);
    const target = players[2];

    const kickRes = await doAction(store, code, host, "kick_player", {
      targetId: target.id,
    });
    expect(kickRes.status).toBe(200);
    expect(kickRes.data.room.players.some((p) => p.id === target.id)).toBe(
      false
    );

    const kickedGet = await getRoom(store, code, target);
    expect(kickedGet.status).toBe(403);
    expect(kickedGet.data.code).toBe("NOT_IN_ROOM");
  });

  it('auto-reveals with reason "impostor_left" when the sole impostor leaves mid-round', async () => {
    const { store, code, host, players } = await setupRoomWithPlayers([
      "Ana",
      "Luis",
      "Sofi",
      "Mateo",
    ]);

    await doAction(store, code, host, "start_round");
    const { impostors, innocents } = await findRoles(store, code, players);
    expect(impostors).toHaveLength(1);
    const imp = impostors[0].player;

    const leaveRes = await doAction(store, code, imp, "leave_room");
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.data.left).toBe(true);

    const observerView = await getRoom(store, code, innocents[0].player);
    expect(observerView.status).toBe(200);
    expect(observerView.data.room.phase).toBe("revealed");
    expect(observerView.data.room.round.result).toEqual({
      mode: "manual",
      reason: "impostor_left",
      caught: true,
      mostVotedIds: [],
      tally: {},
    });
  });
});

describe("7. Bilingual support (Spanish & English)", () => {
  it("contains 12 matching English categories with >= 36 unique English words each", () => {
    expect(CATEGORIES_EN).toHaveLength(12);
    expect(CATEGORIES_EN.map((c) => c.id)).toEqual(
      CATEGORIES_ES.map((c) => c.id)
    );
    for (const cat of CATEGORIES_EN) {
      expect(cat.label).toBeTruthy();
      const unique = new Set(cat.words.map((w) => w.trim().toLowerCase()));
      expect(unique.size).toBeGreaterThanOrEqual(36);
    }
  });

  it("creates an English room, deals English words, and allows switching room language", async () => {
    const store = new InMemoryRoomStore();
    const createRes = await apiCall(store, "POST", "/api/room/create", {
      name: "Charlie",
      language: "en",
    });
    expect(createRes.status).toBe(200);
    expect(createRes.data.room.settings.language).toBe("en");
    expect(createRes.data.room.categories[0].label).toBe(
      getCategories("en")[0].label
    );

    const host = {
      id: createRes.data.playerId,
      token: createRes.data.playerToken,
    };
    const code = createRes.data.code;
    await joinRoom(store, code, "Sarah");
    await joinRoom(store, code, "Mike");

    await doAction(store, code, host, "update_settings", {
      category: "animales",
    });
    const startEn = await doAction(store, code, host, "start_round");
    expect(startEn.status).toBe(200);

    const players = [];
    for (const p of startEn.data.room.players) {
      if (p.id === host.id) players.push(host);
    }
    const raw = await store.getRoom(code);
    const enAnimalWords = new Set(
      CATEGORIES_EN.find((c) => c.id === "animales").words.map((w) =>
        w.toLowerCase()
      )
    );
    expect(enAnimalWords.has(raw.room.round.secretWord.toLowerCase())).toBe(
      true
    );
    expect(raw.room.round.categoryLabel).toBe(
      CATEGORIES_EN.find((c) => c.id === "animales").label
    );

    // Switch room back to Spanish in lobby
    await doAction(store, code, host, "back_to_lobby");
    const switchEs = await doAction(store, code, host, "update_settings", {
      language: "es",
    });
    expect(switchEs.status).toBe(200);
    expect(switchEs.data.room.settings.language).toBe("es");
    expect(switchEs.data.room.categories[0].label).toBe(
      getCategories("es")[0].label
    );
  });
});
