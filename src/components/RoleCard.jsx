import { useEffect, useState } from 'react';

export default function RoleCard({ role, roundNumber, compact = false }) {
  const [revealed, setRevealed] = useState(false);

  // Siempre vuelve a ocultarse al iniciar una nueva ronda
  useEffect(() => {
    setRevealed(false);
  }, [roundNumber]);

  if (!role) return null;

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
            🔒 Tarjeta Secreta — Ronda #{roundNumber}
          </div>
          <p className="role-card-hint">
            👆 Toca para ver tu palabra (asegúrate de que nadie vea tu pantalla)
          </p>
        </div>
      ) : (
        <div className="role-card-revealed-body">
          {role.isImpostor ? (
            <>
              <div className="role-badge role-badge-impostor">
                🕵️ ERES EL IMPOSTOR
              </div>
              <p className="role-subtitle">
                No tienes la palabra secreta. Escucha las pistas y disimula.
              </p>
              <div className="role-clue-box">
                {role.categoryLabel ? (
                  <span>
                    Pista (Categoría): <strong>{role.categoryLabel}</strong>
                  </span>
                ) : (
                  <span className="muted-text">
                    Sin pista de categoría (Modo difícil)
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="role-badge role-badge-innocent">
                ✅ ERES INOCENTE
              </div>
              {role.categoryLabel && (
                <div className="role-category-pill">{role.categoryLabel}</div>
              )}
              <div className="role-secret-word-box">
                <span className="role-secret-label">Palabra secreta:</span>
                <strong className="role-secret-word">
                  {(role.secretWord || '').toUpperCase()}
                </strong>
              </div>
            </>
          )}
          <div className="role-card-hide-hint">🙈 Toca de nuevo para ocultar</div>
        </div>
      )}
    </button>
  );
}
