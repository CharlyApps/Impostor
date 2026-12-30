import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  createRoom,
  fetchRoom,
  joinRoom,
  sendAction,
} from './api.js';
import {
  getTranslations,
  LANGUAGE_OPTIONS,
  normalizeLang,
  readSavedLang,
  saveUiLang,
} from './i18n.js';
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

  const [uiLang, setUiLang] = useState(() => readSavedLang());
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

  const lang = room ? normalizeLang(room.settings?.language) : uiLang;
  const tr = getTranslations(lang);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const langRef = useRef(lang);
  langRef.current = lang;
  const pollInFlightRef = useRef(false);

  const handleChangeUiLang = useCallback((nextLang) => {
    const normalized = normalizeLang(nextLang);
    setUiLang(normalized);
    saveUiLang(normalized);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = tr.pageTitle;
  }, [lang, tr.pageTitle]);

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
    fetchRoom({ ...initialSession, lang: langRef.current })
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
        const currentTr = getTranslations(langRef.current);
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
          saveSession(null);
          if (initialUrlCode) {
            setJoinCode(initialUrlCode);
            setHomeTab('join');
            setInviteBannerCode(initialUrlCode);
          } else {
            syncUrlSala('');
          }
          setErrorMsg(err.message || currentTr.sessionExpiredError);
        } else {
          // Error temporal de red: dejamos los datos listos para entrar manualmente
          setJoinCode(initialSession.code);
          setHomeTab('join');
          setErrorMsg(currentTr.reconnectFailedError);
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
        const data = await fetchRoom({
          ...activeSession,
          lang: langRef.current,
        });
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
          const currentTr = getTranslations(langRef.current);
          exitRoomLocally(err.message || currentTr.roomClosedError);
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
      setErrorMsg(tr.nameRequiredCreate);
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      savePlayerName(trimmedName);
      const data = await createRoom(trimmedName, uiLang);
      enterRoom(
        {
          code: data.code,
          playerId: data.playerId,
          playerToken: data.playerToken,
        },
        data.room
      );
    } catch (err) {
      setErrorMsg(err.message || tr.createFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (e) => {
    e.preventDefault();
    const trimmedName = playerName.trim();
    const cleanCode = joinCode.trim().toUpperCase();

    if (!trimmedName) {
      setErrorMsg(tr.nameRequiredJoin);
      return;
    }
    if (!cleanCode) {
      setErrorMsg(tr.codeRequiredJoin);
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
        lang: uiLang,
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
      setErrorMsg(err.message || tr.joinFailed);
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
        lang: langRef.current,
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
      const currentTr = getTranslations(langRef.current);
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        exitRoomLocally(err.message || currentTr.roomGoneError);
        return;
      }
      setErrorMsg(err.message || currentTr.actionFailed);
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
    if (id === 'skip') return tr.skipVoteLabel;
    return playerMap.get(id)?.name || tr.defaultPlayerName;
  };

  // Pantalla de carga inicial al reconectar
  if (reconnecting) {
    return (
      <div className="app-shell">
        <div className="card center-card">
          <div className="spinner" aria-hidden="true" />
          <h1 className="app-title">{tr.reconnectingTitle}</h1>
          <p className="muted-text">{tr.reconnectingText}</p>
        </div>
      </div>
    );
  }

  // Pantalla de inicio (fuera de sala)
  if (!room || !session) {
    return (
      <div className="app-shell">
        <div className="home-lang-bar">
          <div
            className="lang-toggle-group"
            role="group"
            aria-label={tr.langToggleAria}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`lang-toggle-btn ${uiLang === opt.id ? 'is-active' : ''}`}
                aria-pressed={uiLang === opt.id}
                onClick={() => handleChangeUiLang(opt.id)}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>
        </div>

        <header className="home-header">
          <div className="home-logo" aria-hidden="true">
            🕵️
          </div>
          <h1 className="app-title">{tr.appTitle}</h1>
          <p className="app-tagline">{tr.appTagline}</p>
        </header>

        {inviteBannerCode && (
          <div className="banner banner-info">
            <span>
              {tr.inviteBannerPrefix} <strong>{inviteBannerCode}</strong>.{' '}
              {tr.inviteBannerMiddle} <strong>{tr.inviteBannerCta}</strong>.
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="banner banner-error" role="alert">
            <span>{errorMsg}</span>
            <button
              type="button"
              className="banner-close"
              onClick={() => setErrorMsg('')}
              aria-label={tr.dismissErrorAria}
            >
              ✕
            </button>
          </div>
        )}

        <main className="card home-card">
          <div className="field-group">
            <label htmlFor="player-name" className="field-label">
              {tr.yourNameLabel}
            </label>
            <input
              id="player-name"
              type="text"
              className="text-input"
              placeholder={tr.yourNamePlaceholder}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={24}
              autoComplete="name"
            />
          </div>

          <div
            className="mode-tabs"
            role="tablist"
            aria-label={tr.entryModeAria}
          >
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
              {tr.createTab}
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
              {tr.joinTab}
            </button>
          </div>

          {homeTab === 'create' ? (
            <form onSubmit={handleCreateRoom} className="home-form">
              <div className="field-group">
                <span className="field-label">{tr.roomLanguageLabel}</span>
                <div
                  className="room-lang-selector"
                  role="group"
                  aria-label={tr.roomLanguageLabel}
                >
                  {LANGUAGE_OPTIONS.map((opt) => {
                    const isSelected = uiLang === opt.id;
                    const sub = opt.id === 'es' ? tr.langEsSub : tr.langEnSub;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`lang-pill-btn ${
                          isSelected ? 'is-selected' : ''
                        }`}
                        aria-pressed={isSelected}
                        onClick={() => handleChangeUiLang(opt.id)}
                      >
                        <span className="lang-pill-title">{opt.shortLabel}</span>
                        <span className="lang-pill-sub">{sub}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="helper-text">{tr.createHelper}</p>
              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={submitting}
              >
                {submitting ? tr.creatingRoom : tr.createRoomBtn}
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoinRoom} className="home-form">
              <div className="field-group">
                <label htmlFor="room-code" className="field-label">
                  {tr.roomCodeLabel}
                </label>
                <input
                  id="room-code"
                  type="text"
                  className="text-input code-input"
                  placeholder={tr.roomCodePlaceholder}
                  value={joinCode}
                  onChange={(e) =>
                    setJoinCode(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                    )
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
                {submitting ? tr.joiningRoom : tr.joinRoomBtn}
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
            <span>{tr.howToPlay}</span>
            <span className="chevron">{showRules ? '▲' : '▼'}</span>
          </button>

          {showRules && (
            <ol className="rules-list">
              {tr.rules.map((rule, idx) => (
                <li key={idx}>
                  <strong>{rule.title}</strong> {rule.body}
                  {rule.highlight ? (
                    <>
                      {' '}
                      <strong>{rule.highlight}</strong>
                      {rule.end || ''}
                    </>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    );
  }

  // Datos derivados de la sala
  const { me, players, settings, categories, round, phase } = room;
  const hostPlayer = playerMap.get(room.hostId);
  const hostName = hostPlayer?.name || tr.defaultHostName;
  const hasAnyScore = players.some((p) => p.score > 0);
  const selectedCategoryObj = categories.find((c) => c.id === settings.category);
  const currentCategoryLabel =
    settings.category === 'all'
      ? tr.allCategoriesLabel
      : selectedCategoryObj?.label || settings.category;
  const roomLangOption =
    LANGUAGE_OPTIONS.find((opt) => opt.id === lang) || LANGUAGE_OPTIONS[0];

  const getRevealBannerTitle = () => {
    if (round.result?.reason === 'impostor_left') {
      return tr.bannerImpostorLeft;
    }
    if (round.result?.mode === 'vote') {
      const isPlural = (round.impostorIds || []).length > 1;
      if (round.result.caught) {
        return isPlural ? tr.bannerCaughtPlural : tr.bannerCaughtSingular;
      }
      return isPlural ? tr.bannerEscapedPlural : tr.bannerEscapedSingular;
    }
    return tr.bannerManualReveal;
  };

  return (
    <div className="app-shell">
      {/* Barra superior de la sala */}
      <header className="room-topbar">
        <div className="room-pill">
          <span className="room-lang-flag" aria-hidden="true">
            {roomLangOption.flag}
          </span>
          <span className="room-pill-label">{tr.roomPrefix}</span>
          <strong className="room-pill-code">{room.code}</strong>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => setShareModalOpen(true)}
          >
            {tr.inviteBtn}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => runAction('leave_room')}
            disabled={actionBusy}
          >
            {tr.leaveBtn}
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
            aria-label={tr.dismissErrorAria}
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
                <span className="section-eyebrow">{tr.roomCodeEyebrow}</span>
                <div className="big-room-code">{room.code}</div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setShareModalOpen(true)}
              >
                {tr.inviteQrBtn}
              </button>
            </div>
            <SharePanel code={room.code} compact lang={lang} />
          </section>

          <section className="card">
            <div className="card-header-row">
              <h2 className="section-title">
                {tr.playersHeading(players.length)}
              </h2>
              {me.isHost && hasAnyScore && (
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => runAction('reset_scores')}
                  disabled={actionBusy}
                >
                  {tr.resetScoresBtn}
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
                        <span className="badge badge-host" title={tr.hostBadge}>
                          {tr.hostBadge}
                        </span>
                      )}
                      {isMe && <span className="badge badge-me">{tr.youBadge}</span>}
                    </div>

                    <div className="player-right">
                      {hasAnyScore && (
                        <span className="score-pill">
                          {tr.pointsUnit(p.score)}
                        </span>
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
                              ? tr.confirmKickAria(p.name)
                              : tr.kickAria(p.name)
                          }
                          title={
                            isConfirmingKick
                              ? tr.confirmKickTitle
                              : tr.kickTitle(p.name)
                          }
                        >
                          {isConfirmingKick ? tr.kickConfirmBtn : '✕'}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card">
            <h2 className="section-title">{tr.settingsHeading}</h2>

            {me.isHost ? (
              <div className="settings-stack">
                <div className="setting-block">
                  <span className="field-label">{tr.lobbyLanguageLabel}</span>
                  <div
                    className="room-lang-selector"
                    role="group"
                    aria-label={tr.lobbyLanguageLabel}
                  >
                    {LANGUAGE_OPTIONS.map((opt) => {
                      const isSelected = lang === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`lang-pill-btn is-compact ${
                            isSelected ? 'is-selected' : ''
                          }`}
                          aria-pressed={isSelected}
                          disabled={actionBusy}
                          onClick={() => {
                            if (!isSelected) {
                              runAction('update_settings', {
                                ...settings,
                                language: opt.id,
                              });
                            }
                          }}
                        >
                          <span className="lang-pill-title">{opt.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="setting-block">
                  <span className="field-label">{tr.impostorsLabel}</span>
                  <div className="impostor-options">
                    {[1, 2, 3].map((count) => (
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
                        <span>{tr.impostorHints[count]}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-block">
                  <label htmlFor="category-select" className="field-label">
                    {tr.categoryLabel}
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
                    <option value="all">{tr.allCategoriesLabel}</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="setting-block">
                  <span className="field-label">{tr.showCategoryLabel}</span>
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
                        ? tr.yesRecommended
                        : tr.noHardMode}
                    </span>
                    <span className="toggle-track" aria-hidden="true">
                      <span className="toggle-thumb" />
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="readonly-settings">
                <div className="readonly-pill">{roomLangOption.shortLabel}</div>
                <div className="readonly-pill">
                  {tr.impostorCountReadonly(settings.impostorCount)}
                </div>
                <div className="readonly-pill">{currentCategoryLabel}</div>
                <div className="readonly-pill">
                  {tr.impostorHintReadonlyPrefix}{' '}
                  {settings.showCategoryToImpostor
                    ? tr.yesRecommended
                    : tr.noHardMode}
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
                {tr.startGameBtn}
              </button>
              {players.length < 3 && (
                <p className="cta-hint">
                  {tr.needMorePlayers(3 - players.length)}
                </p>
              )}
            </div>
          ) : (
            <div className="card waiting-card">
              {tr.waitingForHostPrefix} <strong>{hostName}</strong>{' '}
              {tr.waitingForHostSuffix}
            </div>
          )}
        </div>
      )}

      {/* FASE 2: JUGANDO */}
      {phase === 'playing' && round && (
        <div className="stack">
          <div className="round-status-bar">
            <span className="round-chip">{tr.roundChip(round.number)}</span>
            <span className="impostor-count-chip">
              {tr.impostorsAmongYou(round.impostorCountActual)}
            </span>
          </div>

          {!me.inCurrentRound ? (
            <div className="card spectator-card">{tr.spectatorPlaying}</div>
          ) : (
            <RoleCard role={me.role} roundNumber={round.number} lang={lang} />
          )}

          <section className="card">
            <h2 className="section-title">{tr.turnOrderHeading}</h2>
            <div className="starting-banner">
              {tr.startingPlayerLabel}{' '}
              <strong>{getPlayerName(round.startingPlayerId)}</strong>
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
                    {isMe && <span className="turn-me-tag">{tr.youParen}</span>}
                  </li>
                );
              })}
            </ol>

            <p className="helper-text">{tr.turnOrderHelper}</p>
          </section>

          {me.isHost ? (
            <div className="stack-tight">
              <button
                type="button"
                className="btn btn-primary btn-block btn-lg"
                disabled={actionBusy}
                onClick={() => runAction('start_voting')}
              >
                {tr.startVotingBtn}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={actionBusy}
                onClick={() => runAction('reveal_round')}
              >
                {tr.revealNowBtn}
              </button>
              <p className="cta-hint">{tr.revealNowHint}</p>
            </div>
          ) : (
            <div className="card waiting-card">{tr.waitingPlaying}</div>
          )}
        </div>
      )}

      {/* FASE 3: VOTACIÓN */}
      {phase === 'voting' && round && (
        <div className="stack">
          <div className="round-status-bar">
            <span className="round-chip">{tr.roundChip(round.number)}</span>
            <span className="impostor-count-chip">{tr.secretVotingChip}</span>
          </div>

          {me.inCurrentRound && (
            <RoleCard
              role={me.role}
              roundNumber={round.number}
              compact
              lang={lang}
            />
          )}

          <section className="card">
            <div className="voting-progress-header">
              <h2 className="section-title">
                {tr.votingProgress(
                  (round.votedPlayerIds || []).length,
                  (round.activePlayerIds || []).length
                )}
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
              <h2 className="section-title">{tr.whoIsImpostorHeading}</h2>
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
                          {isSelected ? tr.yourVoteCheck : tr.voteBtn}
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
                  <span className="vote-btn-name">{tr.skipVoteLabel}</span>
                  <span className="vote-btn-status">
                    {me.myVote === 'skip' ? tr.yourVoteCheck : tr.skipBtn}
                  </span>
                </button>
              </div>

              <p className="helper-text">{tr.votingHelper}</p>
            </section>
          ) : (
            <div className="card spectator-card">{tr.spectatorVoting}</div>
          )}

          {me.isHost && (
            <button
              type="button"
              className="btn btn-secondary btn-block"
              disabled={actionBusy}
              onClick={() => runAction('reveal_round')}
            >
              {tr.closeVotingBtn}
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
            <div className="reveal-banner-title">{getRevealBannerTitle()}</div>

            <div className="reveal-block">
              <span className="reveal-label">
                {(round.impostorIds || []).length > 1
                  ? tr.impostorsWereLabel
                  : tr.impostorWasLabel}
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
              <span className="reveal-label">{tr.secretWordWasLabel}</span>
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
              <h2 className="section-title">{tr.voteSummaryHeading}</h2>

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
                          <strong>{tr.voteCount(count)}</strong>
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
            <h2 className="section-title">{tr.scoreboardHeading}</h2>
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
                        {isMe && (
                          <span className="badge badge-me">{tr.youBadge}</span>
                        )}
                        {wasImpostor && (
                          <span className="badge badge-impostor-mini">
                            {tr.impostorMiniBadge}
                          </span>
                        )}
                      </div>
                      <strong className="score-pill">
                        {tr.pointsUnit(p.score)}
                      </strong>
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
                {tr.nextRoundBtn}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={actionBusy}
                onClick={() => runAction('back_to_lobby')}
              >
                {tr.backToLobbyBtn}
              </button>
            </div>
          ) : (
            <div className="card waiting-card">{tr.waitingNextRound}</div>
          )}
        </div>
      )}

      <ShareModal
        code={room.code}
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        lang={lang}
      />
    </div>
  );
}
