import { useEffect, useState } from 'react';
import { getTranslations } from '../i18n.js';

export default function RoleCard({
  role,
  roundNumber,
  compact = false,
  lang = 'es',
}) {
  const [revealed, setRevealed] = useState(false);

  // Siempre vuelve a ocultarse al iniciar una nueva ronda
  useEffect(() => {
    setRevealed(false);
  }, [roundNumber]);

  if (!role) return null;

  const tr = getTranslations(lang);

  const toggleReveal = () => {
    setRevealed((prev) => !prev);
  };

  return (
    <button
      type="button"
      className={`role-card ${revealed ? 'is-revealed' : 'is-hidden'} ${
        compact ? 'is-compact' : ''
      } ${revealed && role.isImpostor ? 'is-impostor' : ''} ${
        revealed && !role.isImpostor ? 'is-innocent' : ''
      }`}
      onClick={toggleReveal}
      aria-pressed={revealed}
    >
      {!revealed ? (
        <div className="role-card-hidden-body">
          <div className="role-card-title">
            {tr.roleCardHiddenTitle(roundNumber)}
          </div>
          <p className="role-card-hint">{tr.roleCardHiddenHint}</p>
        </div>
      ) : (
        <div className="role-card-revealed-body">
          {role.isImpostor ? (
            <>
              <div className="role-badge role-badge-impostor">
                {tr.roleImpostorBadge}
              </div>
              <p className="role-subtitle">{tr.roleImpostorSubtitle}</p>
              <div className="role-clue-box">
                {role.categoryLabel ? (
                  <span>
                    {tr.roleCluePrefix} <strong>{role.categoryLabel}</strong>
                  </span>
                ) : (
                  <span className="muted-text">{tr.roleNoClue}</span>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="role-badge role-badge-innocent">
                {tr.roleInnocentBadge}
              </div>
              {role.categoryLabel && (
                <div className="role-category-pill">{role.categoryLabel}</div>
              )}
              <div className="role-secret-word-box">
                <span className="role-secret-label">
                  {tr.roleSecretWordLabel}
                </span>
                <strong className="role-secret-word">
                  {(role.secretWord || '').toUpperCase()}
                </strong>
              </div>
            </>
          )}
          <div className="role-card-hide-hint">{tr.roleHideHint}</div>
        </div>
      )}
    </button>
  );
}
