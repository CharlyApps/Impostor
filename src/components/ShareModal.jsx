import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { getTranslations } from '../i18n.js';

export function getInviteUrl(code) {
  if (typeof window === 'undefined' || !code) return '';
  return `${window.location.origin}${window.location.pathname}?sala=${encodeURIComponent(
    code
  )}`;
}

async function copyText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

export function SharePanel({ code, compact = false, lang = 'es' }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  const tr = getTranslations(lang);
  const inviteUrl = getInviteUrl(code);

  useEffect(() => {
    let active = true;
    if (!inviteUrl) return;

    QRCode.toDataURL(inviteUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: '#0f111a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [inviteUrl]);

  const handleShareLink = async () => {
    if (!inviteUrl) return;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: tr.shareTitle,
          text: tr.shareText(code),
          url: inviteUrl,
        });
        return;
      } catch (err) {
        // Si el usuario cancela el menú nativo no copiamos; si falla otra cosa, copiamos al portapapeles
        if (err && err.name === 'AbortError') return;
      }
    }

    try {
      await copyText(inviteUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // No-op si el navegador bloquea el portapapeles
    }
  };

  const handleCopyCode = async () => {
    if (!code) return;
    try {
      await copyText(code);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      // No-op
    }
  };

  return (
    <div className={`share-panel ${compact ? 'is-compact' : ''}`}>
      <div className="qr-wrapper">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={tr.qrAlt(code)}
            className="qr-image"
            width={220}
            height={220}
          />
        ) : (
          <div className="qr-placeholder">{tr.qrGenerating}</div>
        )}
      </div>

      <p className="share-instruction">{tr.shareInstruction}</p>

      <div className="share-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleShareLink}
        >
          {linkCopied ? tr.linkCopied : tr.shareLinkBtn}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleCopyCode}
        >
          {codeCopied ? tr.codeCopied : tr.copyCodeBtn}
        </button>
      </div>
    </div>
  );
}

export default function ShareModal({ code, isOpen, onClose, lang = 'es' }) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !code) return null;

  const tr = getTranslations(lang);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="share-modal-title" className="modal-title">
              {tr.shareModalTitle}
            </h2>
            <p className="modal-subtitle">
              {tr.shareModalRoomPrefix}{' '}
              <strong className="code-highlight">{code}</strong>
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={tr.closeModalAria}
          >
            ✕
          </button>
        </div>

        <SharePanel code={code} lang={lang} />
      </div>
    </div>
  );
}
