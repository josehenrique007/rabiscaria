import React, { useEffect, useState } from 'react';
import type { PlayerProfileDTO } from '../../shared/types.js';
import {
  AVATAR_CATALOG,
  PROFILE_FRAMES,
  UNLOCKABLE_TITLES,
} from '../../shared/constants.js';
import { apiClient, setStoredGuestToken } from '../services/api.js';
import { PlayerAvatar } from './Icons.js';
import styles from './AuthModal.module.css';

interface Props {
  existingProfile: PlayerProfileDTO | null;
  canClose: boolean;
  onClose: () => void;
  onAuthenticated: (profile: PlayerProfileDTO, token?: string) => void;
}

export function AuthModal({
  existingProfile,
  canClose,
  onClose,
  onAuthenticated,
}: Props) {
  const [displayName, setDisplayName] = useState(existingProfile?.displayName ?? '');
  const [tag, setTag] = useState(existingProfile?.tag.replace('#', '') ?? '001');
  const [avatarId, setAvatarId] = useState(existingProfile?.avatarId ?? 'pen-nib');
  const [frameId, setFrameId] = useState(existingProfile?.frameId ?? 'ink-classic');
  const [titleId, setTitleId] = useState(existingProfile?.titleId ?? 'novato-do-traco');

  const [availability, setAvailability] = useState<{
    checking: boolean;
    available?: boolean;
    message?: string;
    suggestedTag?: string;
  }>({ checking: false });

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const cleanName = displayName.trim();
    const cleanTag = tag.replace('#', '').trim();
    if (cleanName.length < 2 || cleanTag.length < 3) {
      setAvailability({ checking: false });
      return;
    }
    setAvailability({ checking: true });
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiClient.checkHandle(cleanName, cleanTag);
        setAvailability({
          checking: false,
          available: res.available,
          message: res.available
            ? `Identificador ${res.formattedHandle} está disponível!`
            : res.error,
          suggestedTag: res.suggestedTag,
        });
      } catch {
        setAvailability({ checking: false });
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [displayName, tag]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await apiClient.registerOrUpdateGuest({
        displayName: displayName.trim(),
        tag: tag.replace('#', '').trim(),
        avatarId,
        frameId,
        titleId,
      });
      if (!res.ok || !res.profile) {
        setSubmitError(res.error || 'Não foi possível salvar sua identificação.');
        if (res.suggestedTag) {
          setAvailability((prev) => ({ ...prev, suggestedTag: res.suggestedTag }));
        }
        return;
      }
      if (res.token) {
        setStoredGuestToken(res.token);
      }
      onAuthenticated(res.profile, res.token);
      onClose();
    } catch {
      setSubmitError('Erro de conexão com o servidor. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const previewHandle = `${displayName.trim() || 'Artista'}#${tag.replace('#', '').padStart(3, '0')}`;
  const currentTitleName =
    UNLOCKABLE_TITLES.find((t) => t.id === titleId)?.name ?? 'Aprendiz do Traço';

  return (
    <div className={styles.backdrop} role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
      <form className={`rbs-card ${styles.modal}`} onSubmit={handleSubmit}>
        <div className={styles.header}>
          <div>
            <h2 id="auth-modal-title">
              {existingProfile ? 'Personalizar Identidade' : 'Escolha sua Assinatura no Ateliê'}
            </h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Sem cadastro de e-mail ou senha. Sua sessão segura fica salva neste navegador.
            </p>
          </div>
          {canClose && (
            <button type="button" className="rbs-btn rbs-btn-sm" onClick={onClose}>
              Fechar
            </button>
          )}
        </div>

        <div className={styles.previewCard}>
          <PlayerAvatar avatarId={avatarId} frameId={frameId} size={56} />
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.1rem' }} className="rbs-mono">
              {previewHandle}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {currentTitleName} • Nível {existingProfile?.level ?? 1}
            </div>
          </div>
        </div>

        <div className={styles.handleRow}>
          <label className={styles.fieldLabel}>
            <span>Seu Nome</span>
            <input
              id="guest-name-input"
              type="text"
              className="rbs-input"
              placeholder="Ex.: José"
              maxLength={18}
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </label>

          <label className={styles.fieldLabel}>
            <span>Número (#001)</span>
            <input
              id="guest-tag-input"
              type="text"
              className="rbs-input rbs-mono"
              placeholder="001"
              maxLength={4}
              required
              value={tag}
              onChange={(e) => setTag(e.target.value.replace(/[^\d]/g, ''))}
            />
          </label>
        </div>

        {availability.message && (
          <div
            className={`${styles.statusLine} ${
              availability.available ? styles.statusOk : styles.statusErr
            }`}
          >
            <span>{availability.message}</span>
            {availability.suggestedTag && (
              <button
                type="button"
                className="rbs-btn rbs-btn-sm"
                style={{ marginLeft: '0.6rem' }}
                onClick={() => setTag(availability.suggestedTag!.replace('#', ''))}
              >
                Usar {availability.suggestedTag}
              </button>
            )}
          </div>
        )}

        <div>
          <div className={styles.fieldLabel} style={{ marginBottom: '0.4rem' }}>
            <span>Escolha seu Avatar</span>
          </div>
          <div className={styles.avatarGrid}>
            {AVATAR_CATALOG.map((av) => (
              <button
                key={av.id}
                type="button"
                className={`${styles.avatarBtn} ${
                  avatarId === av.id ? styles.avatarBtnSelected : ''
                }`}
                onClick={() => setAvatarId(av.id)}
                title={av.name}
              >
                <PlayerAvatar avatarId={av.id} frameId={frameId} size={42} />
              </button>
            ))}
          </div>
        </div>

        {existingProfile && (
          <div className={styles.handleRow}>
            <label className={styles.fieldLabel}>
              <span>Moldura Desbloqueada</span>
              <select
                className="rbs-select"
                value={frameId}
                onChange={(e) => setFrameId(e.target.value)}
              >
                {PROFILE_FRAMES.map((fr) => {
                  const unlocked = existingProfile.unlockedFrames.includes(fr.id);
                  return (
                    <option key={fr.id} value={fr.id} disabled={!unlocked}>
                      {fr.name} {unlocked ? '' : `(Nível ${fr.unlockLevel})`}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className={styles.fieldLabel}>
              <span>Título de Perfil</span>
              <select
                className="rbs-select"
                value={titleId}
                onChange={(e) => setTitleId(e.target.value)}
              >
                {UNLOCKABLE_TITLES.map((tl) => {
                  const unlocked = existingProfile.unlockedTitles.includes(tl.id);
                  return (
                    <option key={tl.id} value={tl.id} disabled={!unlocked}>
                      {tl.name} {unlocked ? '' : `(Nv.${tl.unlockLevel})`}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>
        )}

        {submitError && (
          <div className={`${styles.statusLine} ${styles.statusErr}`} role="alert">
            {submitError}
          </div>
        )}

        <button
          id="guest-submit-btn"
          type="submit"
          className="rbs-btn rbs-btn-primary"
          disabled={submitting || displayName.trim().length < 2}
        >
          {submitting
            ? 'Validando...'
            : existingProfile
            ? 'Salvar Identificação'
            : 'Entrar no Rabiscaria'}
        </button>
      </form>
    </div>
  );
}
