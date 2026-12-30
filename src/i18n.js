export const STORAGE_LANG_KEY = 'impostor_ui_lang';

export const LANGUAGE_OPTIONS = [
  { id: 'es', flag: '🇲🇽', label: 'Español', shortLabel: '🇲🇽 Español' },
  { id: 'en', flag: '🇺🇸', label: 'English', shortLabel: '🇺🇸 English' },
];

export function normalizeLang(lang) {
  return lang === 'en' ? 'en' : 'es';
}

export function readSavedLang() {
  try {
    return normalizeLang(localStorage.getItem(STORAGE_LANG_KEY));
  } catch {
    return 'es';
  }
}

export function saveUiLang(lang) {
  try {
    localStorage.setItem(STORAGE_LANG_KEY, normalizeLang(lang));
  } catch {
    // Ignore if storage is restricted
  }
}

export const TRANSLATIONS = {
  es: {
    pageTitle: '🕵️ El Impostor — Juego Familiar',
    reconnectingTitle: '🕵️ El Impostor',
    reconnectingText: 'Reconectando a tu sala…',

    // Language selector
    langToggleAria: 'Idioma de la interfaz',
    roomLanguageLabel: 'Idioma de la sala',
    lobbyLanguageLabel: 'Idioma / Language',
    langEsSub: 'Palabras e interfaz en español',
    langEnSub: 'Palabras e interfaz en inglés',

    // Home
    appTitle: 'El Impostor',
    appTagline: 'Cada quien en su celular, sin pasarse el teléfono',
    inviteBannerPrefix: '📲 Te invitaron a la sala',
    inviteBannerMiddle: 'Solo escribe tu nombre y toca',
    inviteBannerCta: 'Entrar a la Sala',
    dismissErrorAria: 'Cerrar aviso',
    yourNameLabel: 'Tu nombre',
    yourNamePlaceholder: 'Ej. Tío Luis, Sofi, Mamá…',
    entryModeAria: 'Modo de entrada',
    createTab: 'Crear Sala Nueva',
    joinTab: 'Unirse con Código',
    createHelper: 'Crea una sala nueva y comparte el código o QR con tu familia.',
    creatingRoom: 'Creando sala…',
    createRoomBtn: '🚀 Crear Sala',
    roomCodeLabel: 'Código de sala',
    roomCodePlaceholder: 'Ej. K7M4',
    joiningRoom: 'Entrando…',
    joinRoomBtn: '🚪 Entrar a la Sala',

    // Rules
    howToPlay: '❓ ¿Cómo se juega?',
    rules: [
      {
        title: 'Palabra secreta:',
        body: 'Todos reciben la misma palabra en su celular, menos el',
        highlight: 'Impostor',
        end: '.',
      },
      {
        title: 'Pistas por turnos:',
        body: 'En voz alta y en orden, cada quien dice una pista de 1 palabra (sin ser demasiado obvio).',
      },
      {
        title: '¡A sospechar!',
        body: 'El Impostor intenta disimular que sí sabe de qué hablan usando las pistas de los demás.',
      },
      {
        title: 'Votación:',
        body: 'Cuando terminen de hablar, voten en su celular para descubrir quién es el Impostor.',
      },
    ],

    // Top bar
    roomPrefix: 'SALA:',
    inviteBtn: '📲 Invitar',
    leaveBtn: 'Salir',

    // Lobby
    roomCodeEyebrow: 'Código de la sala',
    inviteQrBtn: '📲 Invitar / QR',
    playersHeading: (count) => `Jugadores (${count})`,
    resetScoresBtn: 'Reiniciar puntos',
    hostBadge: '👑 Anfitrión',
    youBadge: 'Tú',
    pointsUnit: (score) => `${score} pts`,
    confirmKickAria: (name) => `Confirmar sacar a ${name}`,
    kickAria: (name) => `Sacar a ${name}`,
    confirmKickTitle: 'Toca otra vez para sacar',
    kickTitle: (name) => `Sacar a ${name}`,
    kickConfirmBtn: '¿Sacar?',

    // Settings
    settingsHeading: 'Configuración de la partida',
    impostorsLabel: 'Impostores',
    impostorHints: {
      1: 'Clásico',
      2: 'Ideal 5+',
      3: 'Ideal 7+',
    },
    categoryLabel: 'Categoría',
    allCategoriesLabel: '🎲 Todas las categorías (Sorpresa)',
    showCategoryLabel: 'Dar categoría como pista al Impostor',
    yesRecommended: 'Sí (Recomendado)',
    noHardMode: 'No (Modo difícil)',
    impostorCountReadonly: (count) =>
      `🕵️ ${count} ${count === 1 ? 'Impostor' : 'Impostores'}`,
    impostorHintReadonlyPrefix: 'Pista al Impostor:',
    startGameBtn: '🚀 Iniciar Partida',
    needMorePlayers: (missing) =>
      `Faltan ${missing} ${missing === 1 ? 'jugador' : 'jugadores'} (mínimo 3)`,
    waitingForHostPrefix: '⏳ Esperando a que',
    waitingForHostSuffix: 'inicie la partida…',

    // Playing
    roundChip: (num) => `Ronda #${num}`,
    impostorsAmongYou: (count) =>
      `Hay ${count} ${count === 1 ? 'impostor' : 'impostores'} entre ustedes`,
    spectatorPlaying:
      '⏳ Entraste cuando esta ronda ya había empezado. ¡En la siguiente ronda entras automáticamente!',
    turnOrderHeading: 'Orden para decir pistas',
    startingPlayerLabel: '🗣️ Empieza:',
    youParen: '(Tú)',
    turnOrderHelper:
      'Cada quien dice una pista de 1 palabra en voz alta siguiendo el orden.',
    startVotingBtn: '🗳️ Iniciar Votación en celulares',
    revealNowBtn: '👁️ Revelar Impostor directo',
    revealNowHint: 'Por si ya votaron hablando en persona',
    waitingPlaying:
      '💬 Den sus pistas en voz alta. El anfitrión abrirá la votación cuando terminen.',

    // Voting
    secretVotingChip: 'Votación secreta',
    votingProgress: (voted, total) =>
      `🗳️ Votación secreta: ${voted} de ${total} han votado`,
    whoIsImpostorHeading: '¿Quién crees que es el Impostor?',
    yourVoteCheck: 'Tu voto ✓',
    voteBtn: 'Votar',
    skipVoteLabel: '🤔 Pasar / Nadie',
    skipBtn: 'Pasar',
    votingHelper:
      'Tu voto es secreto. Puedes cambiarlo hasta que voten todos.',
    spectatorVoting:
      '⏳ Entraste cuando esta ronda ya había empezado. ¡En la siguiente ronda podrás votar!',
    closeVotingBtn: '👁️ Cerrar votación y revelar',

    // Revealed
    bannerImpostorLeft: '🚪 ¡El Impostor salió de la sala!',
    bannerCaughtPlural: '🎉 ¡Atraparon a los Impostores!',
    bannerCaughtSingular: '🎉 ¡Atraparon al Impostor!',
    bannerEscapedPlural: '😈 ¡Los Impostores engañaron a todos!',
    bannerEscapedSingular: '😈 ¡El Impostor engañó a todos!',
    bannerManualReveal: '🎭 ¡Identidad Revelada!',
    impostorsWereLabel: 'Los Impostores eran:',
    impostorWasLabel: 'El Impostor era:',
    secretWordWasLabel: 'La Palabra Secreta era:',
    voteSummaryHeading: 'Resumen de votos',
    voteCount: (count) => `${count} ${count === 1 ? 'voto' : 'votos'}`,
    scoreboardHeading: '🏆 Tabla de Puntos',
    impostorMiniBadge: '🕵️ Impostor',
    nextRoundBtn: '🔄 Siguiente Ronda (Nueva palabra)',
    backToLobbyBtn: '⚙️ Ajustes / Volver a la Sala',
    waitingNextRound:
      '⏳ Esperando a que el anfitrión inicie la siguiente ronda…',

    // RoleCard
    roleCardHiddenTitle: (num) => `🔒 Tarjeta Secreta — Ronda #${num}`,
    roleCardHiddenHint:
      '👆 Toca para ver tu palabra (asegúrate de que nadie vea tu pantalla)',
    roleImpostorBadge: '🕵️ ERES EL IMPOSTOR',
    roleImpostorSubtitle:
      'No tienes la palabra secreta. Escucha las pistas y disimula.',
    roleCluePrefix: 'Pista (Categoría):',
    roleNoClue: 'Sin pista de categoría (Modo difícil)',
    roleInnocentBadge: '✅ ERES INOCENTE',
    roleSecretWordLabel: 'Palabra secreta:',
    roleHideHint: '🙈 Toca de nuevo para ocultar',

    // ShareModal & SharePanel
    qrAlt: (code) => `Código QR para entrar a la sala ${code}`,
    qrGenerating: 'Generando QR…',
    shareInstruction:
      'Escanea el QR con la cámara o manda el enlace por WhatsApp:',
    shareTitle: '🕵️ El Impostor — Únete a mi sala',
    shareText: (code) =>
      `¡Entra a jugar El Impostor! Código de sala: ${code}`,
    linkCopied: '✅ ¡Enlace copiado!',
    shareLinkBtn: '📤 Compartir enlace',
    codeCopied: '✅ ¡Código copiado!',
    copyCodeBtn: '📋 Copiar código',
    shareModalTitle: '📲 Invitar a la Sala',
    shareModalRoomPrefix: 'Sala',
    closeModalAria: 'Cerrar ventana',

    // Fallbacks & errors
    defaultPlayerName: 'Jugador',
    defaultHostName: 'el anfitrión',
    networkError: 'Sin conexión. Revisa tu internet e intenta de nuevo.',
    serverError: (status) => `Error del servidor (${status})`,
    sessionExpiredError:
      'Tu sesión anterior expiró o fuiste desconectado de la sala.',
    reconnectFailedError:
      'No se pudo reconectar automáticamente. Verifica tu conexión e intenta entrar de nuevo.',
    roomClosedError: 'La sala se cerró o ya no estás en la partida.',
    roomGoneError: 'La sala ya no existe o fuiste desconectado.',
    nameRequiredCreate: 'Escribe tu nombre para crear una sala.',
    createFailed: 'No se pudo crear la sala.',
    nameRequiredJoin: 'Escribe tu nombre para entrar a la sala.',
    codeRequiredJoin: 'Escribe el código de 4 letras de la sala.',
    joinFailed: 'No se pudo entrar a la sala.',
    actionFailed: 'No se pudo completar la acción.',
  },
  en: {
    pageTitle: '🕵️ The Impostor — Family Party Game',
    reconnectingTitle: '🕵️ The Impostor',
    reconnectingText: 'Reconnecting to your room…',

    // Language selector
    langToggleAria: 'Interface language',
    roomLanguageLabel: 'Room language',
    lobbyLanguageLabel: 'Language / Idioma',
    langEsSub: 'Words & UI in Spanish',
    langEnSub: 'Words & UI in English',

    // Home
    appTitle: 'The Impostor',
    appTagline: 'Everyone on their own phone — no passing the device around',
    inviteBannerPrefix: '📲 You were invited to room',
    inviteBannerMiddle: 'Just enter your name and tap',
    inviteBannerCta: 'Join Room',
    dismissErrorAria: 'Dismiss notice',
    yourNameLabel: 'Your name',
    yourNamePlaceholder: 'e.g. Uncle Leo, Maya, Mom…',
    entryModeAria: 'Entry mode',
    createTab: 'Create New Room',
    joinTab: 'Join with Code',
    createHelper: 'Create a new room and share the code or QR with your family.',
    creatingRoom: 'Creating room…',
    createRoomBtn: '🚀 Create Room',
    roomCodeLabel: 'Room code',
    roomCodePlaceholder: 'e.g. K7M4',
    joiningRoom: 'Joining…',
    joinRoomBtn: '🚪 Join Room',

    // Rules
    howToPlay: '❓ How to play?',
    rules: [
      {
        title: 'Secret word:',
        body: 'Everyone gets the same word on their phone, except the',
        highlight: 'Impostor',
        end: '.',
      },
      {
        title: 'Clues in turns:',
        body: 'Out loud and in order, each player says a 1-word clue (without being too obvious).',
      },
      {
        title: 'Spot the bluff!',
        body: 'The Impostor tries to blend in and pretend they know the word using everyone else’s clues.',
      },
      {
        title: 'Vote:',
        body: 'Once everyone has spoken, vote on your phones to uncover who the Impostor is.',
      },
    ],

    // Top bar
    roomPrefix: 'ROOM:',
    inviteBtn: '📲 Invite',
    leaveBtn: 'Leave',

    // Lobby
    roomCodeEyebrow: 'Room code',
    inviteQrBtn: '📲 Invite / QR',
    playersHeading: (count) => `Players (${count})`,
    resetScoresBtn: 'Reset scores',
    hostBadge: '👑 Host',
    youBadge: 'You',
    pointsUnit: (score) => `${score} pts`,
    confirmKickAria: (name) => `Confirm removing ${name}`,
    kickAria: (name) => `Remove ${name}`,
    confirmKickTitle: 'Tap again to remove',
    kickTitle: (name) => `Remove ${name}`,
    kickConfirmBtn: 'Remove?',

    // Settings
    settingsHeading: 'Game Settings',
    impostorsLabel: 'Impostors',
    impostorHints: {
      1: 'Classic',
      2: 'Best 5+',
      3: 'Best 7+',
    },
    categoryLabel: 'Category',
    allCategoriesLabel: '🎲 All categories (Surprise)',
    showCategoryLabel: 'Give category as a hint to the Impostor',
    yesRecommended: 'Yes (Recommended)',
    noHardMode: 'No (Hard mode)',
    impostorCountReadonly: (count) =>
      `🕵️ ${count} ${count === 1 ? 'Impostor' : 'Impostors'}`,
    impostorHintReadonlyPrefix: 'Impostor hint:',
    startGameBtn: '🚀 Start Game',
    needMorePlayers: (missing) =>
      `Need ${missing} more ${missing === 1 ? 'player' : 'players'} (min 3)`,
    waitingForHostPrefix: '⏳ Waiting for',
    waitingForHostSuffix: 'to start the game…',

    // Playing
    roundChip: (num) => `Round #${num}`,
    impostorsAmongYou: (count) =>
      `There ${count === 1 ? 'is 1 impostor' : `are ${count} impostors`} among you`,
    spectatorPlaying:
      "⏳ You joined after this round started. You'll join automatically in the next round!",
    turnOrderHeading: 'Clue speaking order',
    startingPlayerLabel: '🗣️ Starting player:',
    youParen: '(You)',
    turnOrderHelper:
      'Everyone says a 1-word clue out loud following this order.',
    startVotingBtn: '🗳️ Start Phone Voting',
    revealNowBtn: '👁️ Reveal Impostor Now',
    revealNowHint: 'In case you already voted out loud',
    waitingPlaying:
      "💬 Give your clues out loud. The host will open voting when you're done.",

    // Voting
    secretVotingChip: 'Secret voting',
    votingProgress: (voted, total) =>
      `🗳️ Secret voting: ${voted} of ${total} voted`,
    whoIsImpostorHeading: 'Who do you think is the Impostor?',
    yourVoteCheck: 'Your vote ✓',
    voteBtn: 'Vote',
    skipVoteLabel: '🤔 Skip / Nobody',
    skipBtn: 'Skip',
    votingHelper:
      'Your vote is secret. You can change it until everyone has voted.',
    spectatorVoting:
      "⏳ You joined after this round started. You'll be able to vote next round!",
    closeVotingBtn: '👁️ Close voting & reveal',

    // Revealed
    bannerImpostorLeft: '🚪 The Impostor left the room!',
    bannerCaughtPlural: '🎉 You caught the Impostors!',
    bannerCaughtSingular: '🎉 You caught the Impostor!',
    bannerEscapedPlural: '😈 The Impostors fooled everyone!',
    bannerEscapedSingular: '😈 The Impostor fooled everyone!',
    bannerManualReveal: '🎭 Identity Revealed!',
    impostorsWereLabel: 'The Impostors were:',
    impostorWasLabel: 'The Impostor was:',
    secretWordWasLabel: 'The Secret Word was:',
    voteSummaryHeading: 'Vote Summary',
    voteCount: (count) => `${count} ${count === 1 ? 'vote' : 'votes'}`,
    scoreboardHeading: '🏆 Scoreboard',
    impostorMiniBadge: '🕵️ Impostor',
    nextRoundBtn: '🔄 Next Round (New word)',
    backToLobbyBtn: '⚙️ Settings / Back to Lobby',
    waitingNextRound:
      '⏳ Waiting for the host to start the next round…',

    // RoleCard
    roleCardHiddenTitle: (num) => `🔒 Secret Card — Round #${num}`,
    roleCardHiddenHint:
      '👆 Tap to see your word (make sure nobody sees your screen)',
    roleImpostorBadge: '🕵️ YOU ARE THE IMPOSTOR',
    roleImpostorSubtitle:
      "You don't have the secret word. Listen to the clues and blend in.",
    roleCluePrefix: 'Hint (Category):',
    roleNoClue: 'No category hint (Hard mode)',
    roleInnocentBadge: '✅ YOU ARE INNOCENT',
    roleSecretWordLabel: 'Secret word:',
    roleHideHint: '🙈 Tap again to hide',

    // ShareModal & SharePanel
    qrAlt: (code) => `QR code to join room ${code}`,
    qrGenerating: 'Generating QR…',
    shareInstruction:
      'Scan the QR with your camera or send the link on WhatsApp / Messages:',
    shareTitle: '🕵️ The Impostor — Join my room',
    shareText: (code) =>
      `Come play The Impostor! Room code: ${code}`,
    linkCopied: '✅ Link copied!',
    shareLinkBtn: '📤 Share link',
    codeCopied: '✅ Code copied!',
    copyCodeBtn: '📋 Copy code',
    shareModalTitle: '📲 Invite to Room',
    shareModalRoomPrefix: 'Room',
    closeModalAria: 'Close window',

    // Fallbacks & errors
    defaultPlayerName: 'Player',
    defaultHostName: 'the host',
    networkError: 'No connection. Check your internet and try again.',
    serverError: (status) => `Server error (${status})`,
    sessionExpiredError:
      'Your previous session expired or you were removed from the room.',
    reconnectFailedError:
      'Could not reconnect automatically. Check your connection and try joining again.',
    roomClosedError: 'The room closed or you are no longer in the game.',
    roomGoneError: 'The room no longer exists or you were disconnected.',
    nameRequiredCreate: 'Enter your name to create a room.',
    createFailed: 'Could not create the room.',
    nameRequiredJoin: 'Enter your name to join the room.',
    codeRequiredJoin: 'Enter the 4-letter room code.',
    joinFailed: 'Could not join the room.',
    actionFailed: 'Could not complete the action.',
  },
};

export function getTranslations(lang) {
  return TRANSLATIONS[normalizeLang(lang)];
}
