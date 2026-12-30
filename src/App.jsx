import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  createRoom,
  fetchRoom,
  joinRoom,
  sendAction,
} from './api.js';
import RoleCard from './components/RoleCard.jsx';
import ShareModal, { SharePanel } from './components/ShareModal.jsx';

const STORAGE_NAME_KEY = 'impostor_player_name';
const STORAGE_SESSION_KEY = 'impostor_session';

function readSavedName() {
  try {
    return localStorage.getItem(STORAGE_NAME_KEY) || '';
  } catch {
    return '';
  }
}

function savePlayerName(name) {
  try {
    localStorage.setItem(STORAGE_NAME_KEY, name);
  } catch {
    // Ignorar si el almacenamiento está restringido
  }
}

function readSavedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.code === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.playerToken === 'string'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    if (session) {
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(STORAGE_SESSION_KEY);
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
}

function readSalaFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('sala');
    return code ? code.trim().toUpperCase() : '';
  } catch {
    return '';
  }
}

function syncUrlSala(code) {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('sala', code);
    } else {
      url.searchParams.delete('sala');
    }
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignorar si history.replaceState no está disponible
  }
}

export default function App() {
  const initialUrlCode = useMemo(() => readSalaFromUrl(), []);
  const initialSession = useMemo(() => readSavedSession(), []);

  const [playerName, setPlayerName] = useState(() => readSavedName());
  const [homeTab, setHomeTab] = useState(() =>
    initialUrlCode ? 'join' : 'create'
  );
  const [joinCode, setJoinCode] = useState(() => initialUrlCode);
  const [inviteBannerCode, setInviteBannerCode] = useState(() =>
    initialUrlCode && (!initialSession || initialSession.code !== initialUrlCode)
      ? initialUrlCode
      : ''
  );

  const [session, setSession] = useState(null);
  const [room, setRoom] = useState(null);
  const [reconnecting, setReconnecting] = useState(() =>
    Boolean(
      initialSession &&
        (!initialUrlCode || initialUrlCode === initialSession.code)
    )
  );

  const [submitting, setSubmitting] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showRules, setShowRules] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [confirmKickId, setConfirmKickId] = useState(null);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const pollInFlightRef = useRef(false);

  const applyIncomingRoom = useCallback((incoming) => {
    if (!incoming) return;
    setRoom((prev) => {
      if (prev && prev.code === incoming.code && incoming.version < prev.version) {
        return prev;
      }
      return incoming;
    });
  }, []);

  const exitRoomLocally = useCallback((message = '') => {
    saveSession(null);
    sessionRef.current = null;
    setSession(null);
    setRoom(null);
    setShareModalOpen(false);
    setConfirmKickId(null);
    syncUrlSala('');
    if (message) {
      setErrorMsg(message);
    }
  }, []);

  const enterRoom = useCallback(
    (nextSession, nextRoom) => {
      saveSession(nextSession);
      sessionRef.current = nextSession;
      setSession(nextSession);
      applyIncomingRoom(nextRoom);
      syncUrlSala(nextSession.code);
      setInviteBannerCode('');
      setErrorMsg('');
    },
    [applyIncomingRoom]
  );

  // Reconexión automática al cargar la página
  useEffect(() => {
    if (!reconnecting || !initialSession) return;

    let cancelled = false;
    fetchRoom(initialSession)
      .then((data) => {
        if (cancelled) return;
        if (data?.room) {
          enterRoom(initialSession, data.room);
        } else {
          exitRoomLocally();
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
          saveSession(null);
          if (initialUrlCode) {
            setJoinCode(initialUrlCode);
            setHomeTab('join');
            setInviteBannerCode(initialUrlCode);
          } else {
            syncUrlSala('');
          }
          setErrorMsg(
            err.message || 'Tu sesión anterior expiró o fuiste desconectado de la sala.'
          );
        } else {
          // Error temporal de red: dejamos los datos listos para entrar manualmente
          setJoinCode(initialSession.code);
          setHomeTab('join');
          setErrorMsg(
            'No se pudo reconectar automáticamente. Verifica tu conexión e intenta entrar de nuevo.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setReconnecting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reconnecting, initialSession, initialUrlCode, enterRoom, exitRoomLocally]);

  // Polling inteligente + sincronización al volver a enfocar o desbloquear el celular
  const pollRoom = useCallback(
    async ({ ignoreHidden = false } = {}) => {
      const activeSession = sessionRef.current;
      if (!activeSession) return;
      if (!ignoreHidden && document.hidden) return;
      if (pollInFlightRef.current) return;

      pollInFlightRef.current = true;
      try {
        const data = await fetchRoom(activeSession);
        // Asegurarnos de que el usuario no haya salido mientras la petición estaba en vuelo
        if (
          !sessionRef.current ||
          sessionRef.current.code !== activeSession.code
        ) {
          return;
        }
        if (data?.room) {
          applyIncomingRoom(data.room);
        }
      } catch (err) {
        if (
          !sessionRef.current ||
          sessionRef.current.code !== activeSession.code
        ) {
          return;
        }
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
          exitRoomLocally(
            err.message || 'La sala se cerró o ya no estás en la partida.'
          );
        }
      } finally {
        pollInFlightRef.current = false;
      }
    },
    [applyIncomingRoom, exitRoomLocally]
  );

  useEffect(() => {
    if (!session || !room) return;

    const intervalMs =
      room.phase === 'lobby' || room.phase === 'voting' ? 1800 : 3200;

    const timer = window.setInterval(() => {
      pollRoom();
    }, intervalMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        pollRoom({ ignoreHidden: true });
      }
    };

    const handleFocus = () => {
      if (!document.hidden) {
        pollRoom({ ignoreHidden: true });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [session, room?.phase, pollRoom]);

  // Limpiar confirmación de expulsión después de unos segundos
  useEffect(() => {
    if (!confirmKickId) return;
    const t = window.setTimeout(() => setConfirmKickId(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmKickId]);

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    const trimmedName = playerName.trim();
    if (!trimmedName) {
      setErrorMsg('Escribe tu nombre para crear una sala.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      savePlayerName(trimmedName);
      const data = await createRoom(trimmedName);
      enterRoom(
        {
          code: data.code,
          playerId: data.playerId,
          playerToken: data.playerToken,
        },
        data.room
      );
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo crear la sala.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (e) => {
    e.preventDefault();
    const trimmedName = playerName.trim();
    const cleanCode = joinCode.trim().toUpperCase();

    if (!trimmedName) {
      setErrorMsg('Escribe tu nombre para entrar a la sala.');
      return;
    }
    if (!cleanCode) {
      setErrorMsg('Escribe el código de 4 letras de la sala.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      savePlayerName(trimmedName);
      const saved = readSavedSession();
      const reuseSameRoomCredentials =
        saved && saved.code === cleanCode
          ? { playerId: saved.playerId, playerToken: saved.playerToken }
          : {};

      const data = await joinRoom({
        code: cleanCode,
        name: trimmedName,
        ...reuseSameRoomCredentials,
      });
      enterRoom(
        {
          code: data.code,
          playerId: data.playerId,
          playerToken: data.playerToken,
        },
        data.room
      );
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo entrar a la sala.');
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = async (action, payload = {}) => {
    if (!session || actionBusy) return;
    setActionBusy(true);
    setErrorMsg('');
    try {
      const res = await sendAction({
        code: session.code,
        playerId: session.playerId,
        playerToken: session.playerToken,
        action,
        payload,
      });

      if (action === 'leave_room' || res?.left) {
        exitRoomLocally();
        return;
      }
      if (res?.room) {
        applyIncomingRoom(res.room);
      }
    } catch (err) {
      if (action === 'leave_room') {
        exitRoomLocally();
        return;
      }
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        exitRoomLocally(
          err.message || 'La sala ya no existe o fuiste desconectado.'
        );
        return;
      }
      setErrorMsg(err.message || 'No se pudo completar la acción.');
    } finally {
      setActionBusy(false);
    }
  };

  const playerMap = useMemo(() => {
    const map = new Map();
    if (room?.players) {
      for (const p of room.players) {
        map.set(p.id, p);
      }
    }
    return map;
  }, [room?.players]);

  const getPlayerName = (id) => {
    if (id === 'skip') return '🤔 Pasar / Nadie';
    return playerMap.get(id)?.name || 'Jugador';
  };

  // Pantalla de carga inicial al reconectar
  if (reconnecting) {
    return (
      <div className="app-shell">
        <div className="card center-card">
          <div className="spinner" aria-hidden="true" />
          <h1 className="app-title">🕵️ El Impostor</h1>
          <p className="muted-text">Reconectando a tu sala…</p>
        </div>
      </div>
    );
  }

  // Pantalla de inicio (fuera de sala)
  if (!room || !session) {
    return (
      <div className="app-shell">
        <header className="home-header">
          <div className="home-logo" aria-hidden="true">
            🕵️
          </div>
          <h1 className="app-title">El Impostor</h1>
          <p className="app-tagline">
            Cada quien en su celular, sin pasarse el teléfono
          </p>
        </header>

        {inviteBannerCode && (
          <div className="banner banner-info">
            📲 Te invitaron a la sala <strong>{inviteBannerCode}</strong>. Solo
            escribe tu nombre y toca <strong>Entrar a la Sala</strong>.
          </div>
        )}

        {errorMsg && (
          <div className="banner banner-error" role="alert">
            <span>{errorMsg}</span>
            <button
              type="button"
              className="banner-close"
              onClick={() => setErrorMsg('')}
              aria-label="Cerrar aviso"
            >
              ✕
            </button>
          </div>
        )}

        <main className="card home-card">
          <div className="field-group">
            <label htmlFor="player-name" className="field-label">
              Tu nombre
            </label>
            <input
              id="player-name"
              type="text"
              className="text-input"
              placeholder="Ej. Tío Luis, Sofi, Mamá…"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={24}
              autoComplete="name"
            />
          </div>

          <div className="mode-tabs" role="tablist" aria-label="Modo de entrada">
            <button
              type="button"
              role="tab"
              aria-selected={homeTab === 'create'}
              className={`mode-tab ${homeTab === 'create' ? 'is-active' : ''}`}
              onClick={() => {
                setHomeTab('create');
                setErrorMsg('');
              }}
            >
              Crear Sala Nueva
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={homeTab === 'join'}
              className={`mode-tab ${homeTab === 'join' ? 'is-active' : ''}`}
              onClick={() => {
                setHomeTab('join');
                setErrorMsg('');
              }}
            >
              Unirse con Código
            </button>
          </div>

          {homeTab === 'create' ? (
            <form onSubmit={handleCreateRoom} className="home-form">
              <p className="helper-text">
                Crea una sala nueva y comparte el código o QR con tu familia.
              </p>
              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={submitting}
              >
                {submitting ? 'Creando sala…' : '🚀 Crear Sala'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoinRoom} className="home-form">
              <div className="field-group">
                <label htmlFor="room-code" className="field-label">
                  Código de sala
                </label>
                <input
                  id="room-code"
                  type="text"
                  className="text-input code-input"
                  placeholder="Ej. K7M4"
                  value={joinCode}
                  onChange={(e) =>
                    setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                  maxLength={6}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>
              <button
                type="submit"
                className="btn btn-teal btn-block"
                disabled={submitting}
              >
                {submitting ? 'Entrando…' : '🚪 Entrar a la Sala'}
              </button>
            </form>
          )}
        </main>

        <section className="card rules-card">
          <button
            type="button"
            className="rules-toggle"
            onClick={() => setShowRules((prev) => !prev)}
            aria-expanded={showRules}
          >
            <span>❓ ¿Cómo se juega?</span>
            <span className="chevron">{showRules ? '▲' : '▼'}</span>
          </button>

          {showRules && (
            <ol className="rules-list">
              <li>
                <strong>Palabra secreta:</strong> Todos reciben la misma palabra en su
                celular, menos el <strong>Impostor</strong>.
              </li>
              <li>
                <strong>Pistas por turnos:</strong> En voz alta y en orden, cada quien
                dice una pista de 1 palabra (sin ser demasiado obvio).
              </li>
              <li>
                <strong>¡A sospechar!</strong> El Impostor intenta disimular que sí
                sabe de qué hablan usando las pistas de los demás.
              </li>
              <li>
                <strong>Votación:</strong> Cuando terminen de hablar, voten en su
                celular para descubrir quién es el Impostor.
              </li>
            </ol>
          )}
        </section>
      </div>
    );
  }

  // Datos derivados de la sala
  const { me, players, settings, categories, round, phase } = room;
  const hostPlayer = playerMap.get(room.hostId);
  const hostName = hostPlayer?.name || 'el anfitrión';
  const hasAnyScore = players.some((p) => p.score > 0);
  const selectedCategoryObj = categories.find((c) => c.id === settings.category);
  const currentCategoryLabel =
    settings.category === 'all'
      ? '🎲 Todas las categorías (Sorpresa)'
      : selectedCategoryObj?.label || settings.category;

  return (
    <div className="app-shell">
      {/* Barra superior de la sala */}
      <header className="room-topbar">
        <div className="room-pill">
          <span className="room-pill-label">SALA:</span>
          <strong className="room-pill-code">{room.code}</strong>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => setShareModalOpen(true)}
          >
            📲 Invitar
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => runAction('leave_room')}
            disabled={actionBusy}
          >
            Salir
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="banner banner-error" role="alert">
          <span>{errorMsg}</span>
          <button
            type="button"
            className="banner-close"
            onClick={() => setErrorMsg('')}
            aria-label="Cerrar aviso"
          >
            ✕
          </button>
        </div>
      )}

      {/* FASE 1: LOBBY */}
      {phase === 'lobby' && (
        <div className="stack">
          <section className="card lobby-code-card">
            <div className="lobby-code-top">
              <div>
                <span className="section-eyebrow">Código de la sala</span>
                <div className="big-room-code">{room.code}</div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setShareModalOpen(true)}
              >
                📲 Invitar / QR
              </button>
            </div>
            <SharePanel code={room.code} compact />
          </section>

          <section className="card">
            <div className="card-header-row">
              <h2 className="section-title">Jugadores ({players.length})</h2>
              {me.isHost && hasAnyScore && (
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => runAction('reset_scores')}
                  disabled={actionBusy}
                >
                  Reiniciar puntos
                </button>
              )}
            </div>

            <ul className="player-list">
              {players.map((p) => {
                const isMe = p.id === me.id;
                const isConfirmingKick = confirmKickId === p.id;
                return (
                  <li key={p.id} className={`player-row ${isMe ? 'is-me' : ''}`}>
                    <div className="player-info">
                      <span className="player-name">{p.name}</span>
                      {p.isHost && (
                        <span className="badge badge-host" title="Anfitrión">
                          👑 Anfitrión
                        </span>
                      )}
                      {isMe && <span className="badge badge-me">Tú</span>}
                    </div>

                    <div className="player-right">
                      {hasAnyScore && (
                        <span className="score-pill">{p.score} pts</span>
                      )}
                      {me.isHost && !isMe && (
                        <button
                          type="button"
                          className={`kick-btn ${isConfirmingKick ? 'is-confirm' : ''}`}
                          onClick={() => {
                            if (isConfirmingKick) {
                              setConfirmKickId(null);
                              runAction('kick_player', { targetId: p.id });
                            } else {
                              setConfirmKickId(p.id);
                            }
                          }}
                          disabled={actionBusy}
                          aria-label={
                            isConfirmingKick
                              ? `Confirmar sacar a ${p.name}`
                              : `Sacar a ${p.name}`
                          }
                          title={
                            isConfirmingKick
                              ? 'Toca otra vez para sacar'
                              : `Sacar a ${p.name}`
                          }
                        >
                          {isConfirmingKick ? '¿Sacar?' : '✕'}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card">
            <h2 className="section-title">Configuración de la partida</h2>

            {me.isHost ? (
              <div className="settings-stack">
                <div className="setting-block">
                  <span className="field-label">Impostores</span>
                  <div className="impostor-options">
                    {[
                      { count: 1, hint: 'Clásico' },
                      { count: 2, hint: 'Ideal 5+' },
                      { count: 3, hint: 'Ideal 7+' },
                    ].map(({ count, hint }) => (
                      <button
                        key={count}
                        type="button"
                        className={`option-pill ${
                          settings.impostorCount === count ? 'is-selected' : ''
                        }`}
                        disabled={actionBusy}
                        onClick={() =>
                          runAction('update_settings', {
                            ...settings,
                            impostorCount: count,
                          })
                        }
                      >
                        <strong>{count}</strong>
                        <span>{hint}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-block">
                  <label htmlFor="category-select" className="field-label">
                    Categoría
                  </label>
                  <select
                    id="category-select"
                    className="select-input"
                    value={settings.category}
                    disabled={actionBusy}
                    onChange={(e) =>
                      runAction('update_settings', {
                        ...settings,
                        category: e.target.value,
                      })
                    }
                  >
                    <option value="all">🎲 Todas las categorías (Sorpresa)</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="setting-block">
                  <span className="field-label">
                    Dar categoría como pista al Impostor
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.showCategoryToImpostor}
                    className={`toggle-row ${
                      settings.showCategoryToImpostor ? 'is-on' : 'is-off'
                    }`}
                    disabled={actionBusy}
                    onClick={() =>
                      runAction('update_settings', {
                        ...settings,
                        showCategoryToImpostor: !settings.showCategoryToImpostor,
                      })
                    }
                  >
                    <span className="toggle-label">
                      {settings.showCategoryToImpostor
                        ? 'Sí (Recomendado)'
                        : 'No (Modo difícil)'}
                    </span>
                    <span className="toggle-track" aria-hidden="true">
                      <span className="toggle-thumb" />
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="readonly-settings">
                <div className="readonly-pill">
                  🕵️ {settings.impostorCount}{' '}
                  {settings.impostorCount === 1 ? 'Impostor' : 'Impostores'}
                </div>
                <div className="readonly-pill">{currentCategoryLabel}</div>
                <div className="readonly-pill">
                  Pista al Impostor:{' '}
                  {settings.showCategoryToImpostor
                    ? 'Sí (Recomendado)'
                    : 'No (Modo difícil)'}
                </div>
              </div>
            )}
          </section>

          {me.isHost ? (
            <div className="cta-block">
              <button
                type="button"
                className="btn btn-primary btn-block btn-lg"
                disabled={players.length < 3 || actionBusy}
                onClick={() => runAction('start_round')}
              >
                🚀 Iniciar Partida
              </button>
              {players.length < 3 && (
                <p className="cta-hint">
                  Faltan {3 - players.length} jugador(es) (mínimo 3)
                </p>
              )}
            </div>
          ) : (
            <div className="card waiting-card">
              ⏳ Esperando a que <strong>{hostName}</strong> inicie la partida…
            </div>
          )}
        </div>
      )}

      {/* FASE 2: JUGANDO */}
      {phase === 'playing' && round && (
        <div className="stack">
          <div className="round-status-bar">
            <span className="round-chip">Ronda #{round.number}</span>
            <span className="impostor-count-chip">
              Hay {round.impostorCountActual}{' '}
              {round.impostorCountActual === 1 ? 'impostor' : 'impostores'} entre
              ustedes
            </span>
          </div>

          {!me.inCurrentRound ? (
            <div className="card spectator-card">
              ⏳ Entraste cuando esta ronda ya había empezado. ¡En la siguiente
              ronda entras automáticamente!
            </div>
          ) : (
            <RoleCard role={me.role} roundNumber={round.number} />
          )}

          <section className="card">
            <h2 className="section-title">Orden para decir pistas</h2>
            <div className="starting-banner">
              🗣️ Empieza: <strong>{getPlayerName(round.startingPlayerId)}</strong>
            </div>

            <ol className="turn-order-list">
              {(round.turnOrder || []).map((pid, idx) => {
                const isStarter = pid === round.startingPlayerId;
                const isMe = pid === me.id;
                return (
                  <li
                    key={pid}
                    className={`turn-chip ${isStarter ? 'is-starter' : ''} ${
                      isMe ? 'is-me' : ''
                    }`}
                  >
                    <span className="turn-index">{idx + 1}.</span>
                    <span className="turn-name">{getPlayerName(pid)}</span>
                    {isMe && <span className="turn-me-tag">(Tú)</span>}
                  </li>
                );
              })}
            </ol>

            <p className="helper-text">
              Cada quien dice una pista de 1 palabra en voz alta siguiendo el orden.
            </p>
          </section>

          {me.isHost ? (
            <div className="stack-tight">
              <button
                type="button"
                className="btn btn-primary btn-block btn-lg"
                disabled={actionBusy}
                onClick={() => runAction('start_voting')}
              >
                🗳️ Iniciar Votación en celulares
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={actionBusy}
                onClick={() => runAction('reveal_round')}
              >
                👁️ Revelar Impostor directo
              </button>
              <p className="cta-hint">Por si ya votaron hablando en persona</p>
            </div>
          ) : (
            <div className="card waiting-card">
              💬 Den sus pistas en voz alta. El anfitrión abrirá la votación cuando
              terminen.
            </div>
          )}
        </div>
      )}

      {/* FASE 3: VOTACIÓN */}
      {phase === 'voting' && round && (
        <div className="stack">
          <div className="round-status-bar">
            <span className="round-chip">Ronda #{round.number}</span>
            <span className="impostor-count-chip">Votación secreta</span>
          </div>

          {me.inCurrentRound && (
            <RoleCard role={me.role} roundNumber={round.number} compact />
          )}

          <section className="card">
            <div className="voting-progress-header">
              <h2 className="section-title">
                🗳️ Votación secreta: {(round.votedPlayerIds || []).length} de{' '}
                {(round.activePlayerIds || []).length} han votado
              </h2>
            </div>

            <div className="vote-status-chips">
              {(round.activePlayerIds || []).map((pid) => {
                const hasVoted = (round.votedPlayerIds || []).includes(pid);
                return (
                  <span
                    key={pid}
                    className={`vote-status-chip ${hasVoted ? 'has-voted' : ''}`}
                  >
                    <span>{hasVoted ? '✓' : '⏳'}</span>
                    <span>{getPlayerName(pid)}</span>
                  </span>
                );
              })}
            </div>
          </section>

          {me.inCurrentRound ? (
            <section className="card">
              <h2 className="section-title">¿Quién crees que es el Impostor?</h2>
              <div className="vote-list">
                {(round.activePlayerIds || [])
                  .filter((pid) => pid !== me.id)
                  .map((pid) => {
                    const isSelected = me.myVote === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        className={`vote-btn ${isSelected ? 'is-selected' : ''}`}
                        disabled={actionBusy}
                        onClick={() =>
                          runAction('cast_vote', { targetId: pid })
                        }
                      >
                        <span className="vote-btn-name">{getPlayerName(pid)}</span>
                        <span className="vote-btn-status">
                          {isSelected ? 'Tu voto ✓' : 'Votar'}
                        </span>
                      </button>
                    );
                  })}

                <button
                  type="button"
                  className={`vote-btn vote-btn-skip ${
                    me.myVote === 'skip' ? 'is-selected' : ''
                  }`}
                  disabled={actionBusy}
                  onClick={() => runAction('cast_vote', { targetId: 'skip' })}
                >
                  <span className="vote-btn-name">🤔 Pasar / Nadie</span>
                  <span className="vote-btn-status">
                    {me.myVote === 'skip' ? 'Tu voto ✓' : 'Pasar'}
                  </span>
                </button>
              </div>

              <p className="helper-text">
                Tu voto es secreto. Puedes cambiarlo hasta que voten todos.
              </p>
            </section>
          ) : (
            <div className="card spectator-card">
              ⏳ Entraste cuando esta ronda ya había empezado. ¡En la siguiente
              ronda podrás votar!
            </div>
          )}

          {me.isHost && (
            <button
              type="button"
              className="btn btn-secondary btn-block"
              disabled={actionBusy}
              onClick={() => runAction('reveal_round')}
            >
              👁️ Cerrar votación y revelar
            </button>
          )}
        </div>
      )}

      {/* FASE 4: REVELADO */}
      {phase === 'revealed' && round && (
        <div className="stack">
          <section
            className={`card reveal-hero-card ${
              round.result?.mode === 'vote'
                ? round.result.caught
                  ? 'is-caught'
                  : 'is-escaped'
                : 'is-manual'
            }`}
          >
            <div className="reveal-banner-title">
              {round.result?.reason === 'impostor_left'
                ? '🚪 ¡El Impostor salió de la sala!'
                : round.result?.mode === 'vote'
                  ? round.result.caught
                    ? (round.impostorIds || []).length > 1
                      ? '🎉 ¡Atraparon a los Impostores!'
                      : '🎉 ¡Atraparon al Impostor!'
                    : (round.impostorIds || []).length > 1
                      ? '😈 ¡Los Impostores engañaron a todos!'
                      : '😈 ¡El Impostor engañó a todos!'
                  : '🎭 ¡Identidad Revelada!'}
            </div>

            <div className="reveal-block">
              <span className="reveal-label">
                {(round.impostorIds || []).length > 1
                  ? 'Los Impostores eran:'
                  : 'El Impostor era:'}
              </span>
              <div className="impostor-reveal-list">
                {(round.impostorIds || []).map((impId, idx) => (
                  <span key={impId} className="impostor-reveal-pill">
                    🕵️ {round.impostorNames?.[idx] || getPlayerName(impId)}
                  </span>
                ))}
              </div>
            </div>

            <div className="reveal-word-card">
              <span className="reveal-label">La Palabra Secreta era:</span>
              <strong className="reveal-secret-word">
                {(round.secretWord || '').toUpperCase()}
              </strong>
              {round.categoryLabel && (
                <span className="reveal-category">{round.categoryLabel}</span>
              )}
            </div>
          </section>

          {round.votes && Object.keys(round.votes).length > 0 && (
            <section className="card">
              <h2 className="section-title">Resumen de votos</h2>

              {round.result?.tally && (
                <div className="tally-list">
                  {Object.entries(round.result.tally)
                    .sort((a, b) => b[1] - a[1])
                    .map(([targetId, count]) => {
                      const isMostVoted = (
                        round.result.mostVotedIds || []
                      ).includes(targetId);
                      return (
                        <div
                          key={targetId}
                          className={`tally-row ${isMostVoted ? 'is-top' : ''}`}
                        >
                          <span>{getPlayerName(targetId)}</span>
                          <strong>
                            {count} {count === 1 ? 'voto' : 'votos'}
                          </strong>
                        </div>
                      );
                    })}
                </div>
              )}

              <div className="vote-details-list">
                {Object.entries(round.votes).map(([voterId, targetId]) => (
                  <div key={voterId} className="vote-detail-row">
                    <span>{getPlayerName(voterId)}</span>
                    <span className="vote-arrow">→</span>
                    <strong>{getPlayerName(targetId)}</strong>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <h2 className="section-title">🏆 Tabla de Puntos</h2>
            <ul className="leaderboard-list">
              {[...players]
                .sort((a, b) => b.score - a.score)
                .map((p, idx) => {
                  const wasImpostor = (round.impostorIds || []).includes(p.id);
                  const isMe = p.id === me.id;
                  return (
                    <li
                      key={p.id}
                      className={`leaderboard-row ${isMe ? 'is-me' : ''}`}
                    >
                      <div className="leaderboard-left">
                        <span className="rank-num">{idx + 1}.</span>
                        <span className="player-name">{p.name}</span>
                        {isMe && <span className="badge badge-me">Tú</span>}
                        {wasImpostor && (
                          <span className="badge badge-impostor-mini">
                            🕵️ Impostor
                          </span>
                        )}
                      </div>
                      <strong className="score-pill">{p.score} pts</strong>
                    </li>
                  );
                })}
            </ul>
          </section>

          {me.isHost ? (
            <div className="stack-tight">
              <button
                type="button"
                className="btn btn-primary btn-block btn-lg"
                disabled={actionBusy}
                onClick={() => runAction('start_round')}
              >
                🔄 Siguiente Ronda (Nueva palabra)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={actionBusy}
                onClick={() => runAction('back_to_lobby')}
              >
                ⚙️ Ajustes / Volver a la Sala
              </button>
            </div>
          ) : (
            <div className="card waiting-card">
              ⏳ Esperando a que el anfitrión inicie la siguiente ronda…
            </div>
          )}
        </div>
      )}

      <ShareModal
        code={room.code}
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
      />
    </div>
  );
}
