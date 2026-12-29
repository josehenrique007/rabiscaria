import React, { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type {
  PlayerProfileDTO,
  SocialOverviewDTO,
} from '../../shared/types.js';
import {
  ACHIEVEMENTS_CATALOG,
  GAME_MODES_INFO,
  UNLOCKABLE_TITLES,
} from '../../shared/constants.js';
import { apiClient } from '../services/api.js';
import { PlayerAvatar } from './Icons.js';

interface Props {
  me: PlayerProfileDTO;
  inspectedHandle?: string | null;
  activeRoomCode: string | null;
  socket: Socket;
  onEditIdentity: () => void;
  onJoinRoomCode: (code: string) => void;
  onClearInspected: () => void;
  onRefreshMe: () => void;
  onToast: (text: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function ProfileAndSocial({
  me,
  inspectedHandle,
  activeRoomCode,
  socket,
  onEditIdentity,
  onJoinRoomCode,
  onClearInspected,
  onRefreshMe,
  onToast,
}: Props) {
  const [targetProfile, setTargetProfile] = useState<PlayerProfileDTO>(me);
  const [social, setSocial] = useState<SocialOverviewDTO | null>(null);
  const [friendInput, setFriendInput] = useState('');
  const [groupNameInput, setGroupNameInput] = useState('');
  const [groupCodeInput, setGroupCodeInput] = useState('');

  const isViewingSelf =
    !inspectedHandle || inspectedHandle.toLowerCase() === me.fullHandle.toLowerCase();

  const loadSocial = () => {
    apiClient
      .getSocial()
      .then((res) => {
        if (res.ok && res.social) setSocial(res.social);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (isViewingSelf) {
      setTargetProfile(me);
    } else if (inspectedHandle) {
      apiClient
        .getPublicProfile(inspectedHandle)
        .then((res) => {
          if (res.ok && res.profile) setTargetProfile(res.profile);
        })
        .catch(() => {});
    }
    loadSocial();
  }, [inspectedHandle, isViewingSelf, me]);

  const xpSpan = Math.max(1, targetProfile.xpForNextLevel - targetProfile.xpForCurrentLevel);
  const xpProgress = Math.min(
    100,
    Math.round(((targetProfile.xp - targetProfile.xpForCurrentLevel) / xpSpan) * 100)
  );
  const titleLabel =
    UNLOCKABLE_TITLES.find((t) => t.id === targetProfile.titleId)?.name ?? 'Aprendiz do Traço';

  return (
    <section
      style={{
        maxWidth: 1180,
        margin: '0 auto',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
        gap: '1rem',
      }}
    >
      {/* LEFT: PROFILE, STATS, ACHIEVEMENTS, HISTORY */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div className="rbs-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
              <PlayerAvatar
                avatarId={targetProfile.avatarId}
                frameId={targetProfile.frameId}
                size={68}
              />
              <div>
                <h2 className="rbs-mono" style={{ fontSize: '1.4rem' }}>
                  {targetProfile.fullHandle}
                </h2>
                <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                  {titleLabel} • Nível {targetProfile.level}
                </div>
              </div>
            </div>

            {isViewingSelf ? (
              <button
                type="button"
                className="rbs-btn rbs-btn-sm"
                disabled={Boolean(activeRoomCode)}
                onClick={onEditIdentity}
                title={
                  activeRoomCode
                    ? 'Saia da partida atual para editar seu identificador'
                    : 'Editar nome, tag, avatar, moldura e título'
                }
              >
                Personalizar Perfil
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm rbs-btn-primary"
                  onClick={() =>
                    apiClient.sendFriendRequest(targetProfile.fullHandle).then((r) => {
                      onToast(
                        r.ok ? 'Solicitação de amizade enviada!' : r.error || 'Erro',
                        r.ok ? 'success' : 'warning'
                      );
                      loadSocial();
                    })
                  }
                >
                  + Amigo
                </button>
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={() =>
                    apiClient.togglePrivacy(targetProfile.fullHandle, 'mute').then(() => {
                      onRefreshMe();
                      onToast('Preferência de silenciamento atualizada.', 'info');
                    })
                  }
                >
                  Silenciar
                </button>
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={() =>
                    apiClient.togglePrivacy(targetProfile.fullHandle, 'block').then(() => {
                      onRefreshMe();
                      onToast('Lista de bloqueio atualizada.', 'info');
                    })
                  }
                >
                  Bloquear
                </button>
                <button type="button" className="rbs-btn rbs-btn-sm" onClick={onClearInspected}>
                  Voltar ao Meu Perfil
                </button>
              </div>
            )}
          </div>

          {/* XP Bar */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.25rem' }}>
              <span>Experiência: {targetProfile.xp} XP</span>
              <span>Próximo nível: {targetProfile.xpForNextLevel} XP</span>
            </div>
            <div
              style={{
                height: 12,
                borderRadius: 999,
                background: 'var(--bg-muted)',
                border: '1.5px solid var(--border-color)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${xpProgress}%`,
                  height: '100%',
                  background: 'var(--accent)',
                }}
              />
            </div>
          </div>

          {/* Stats Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: '0.55rem',
            }}
          >
            {[
              ['Partidas', targetProfile.matchesPlayed],
              ['Vitórias', targetProfile.wins],
              ['Derrotas', targetProfile.losses],
              ['Palavras Acertadas', targetProfile.wordsGuessed],
              ['Desenhos Feitos', targetProfile.drawingsMade],
              ['Melhor Sequência', targetProfile.bestStreak],
              ['Pontuação Total', targetProfile.totalScore],
              [
                'Tempo Médio',
                targetProfile.avgGuessTimeMs > 0
                  ? `${(targetProfile.avgGuessTimeMs / 1000).toFixed(1)}s`
                  : '—',
              ],
              ['Medalhas', targetProfile.medals.length],
            ].map(([label, val]) => (
              <div
                key={String(label)}
                style={{
                  padding: '0.6rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  textAlign: 'center',
                }}
              >
                <div className="rbs-mono" style={{ fontWeight: 800, fontSize: '1.1rem' }}>
                  {val}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Achievements */}
        <div className="rbs-card" style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          <h3>Conquistas & Medalhas Cosméticas</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.6rem' }}>
            {ACHIEVEMENTS_CATALOG.map((ach) => {
              const unlocked = targetProfile.achievements.includes(ach.id);
              return (
                <div
                  key={ach.id}
                  style={{
                    padding: '0.65rem 0.75rem',
                    borderRadius: 'var(--radius-sm)',
                    border: '1.5px solid var(--border-color)',
                    background: unlocked ? 'var(--success-soft)' : 'var(--bg-elevated)',
                    color: unlocked ? '#14532d' : undefined,
                    opacity: unlocked ? 1 : 0.65,
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: '0.86rem' }}>
                    {unlocked ? '★ ' : '○ '}
                    {ach.title}
                  </div>
                  <div style={{ fontSize: '0.76rem', marginTop: '0.15rem' }}>{ach.description}</div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, marginTop: '0.25rem' }}>
                    Medalha: {ach.medal} (+{ach.xpReward} XP)
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Match History */}
        <div className="rbs-card" style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <h3>Histórico Recente de Partidas</h3>
          {!targetProfile.matchHistory || targetProfile.matchHistory.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Nenhuma partida concluída ainda. Entre em uma sala para estrear seu histórico!
            </p>
          ) : (
            targetProfile.matchHistory.map((mh) => (
              <div
                key={mh.id}
                style={{
                  padding: '0.6rem 0.75rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.84rem',
                }}
              >
                <div>
                  <strong>{mh.roomName}</strong> • {GAME_MODES_INFO[mh.mode]?.name ?? mh.mode}
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {mh.roundsPlayed} rodadas • Campeão: {mh.winnerHandle || '—'}
                  </div>
                </div>
                <span className="rbs-badge rbs-mono">
                  {mh.myPlacement ? `${mh.myPlacement}º lugar • ` : ''}
                  {mh.myScore ?? 0} pts
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* RIGHT: FRIENDS, REQUESTS, RECENT PLAYERS, PERMANENT GROUPS */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div className="rbs-card" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <h3>Amigos & Atividade Online</h3>
          <form
            style={{ display: 'flex', gap: '0.5rem' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!friendInput.trim()) return;
              apiClient.sendFriendRequest(friendInput.trim()).then((r) => {
                onToast(
                  r.ok ? `Convite enviado para ${friendInput.trim()}!` : r.error || 'Não encontrado',
                  r.ok ? 'success' : 'warning'
                );
                if (r.ok) {
                  setFriendInput('');
                  loadSocial();
                }
              });
            }}
          >
            <input
              type="text"
              className="rbs-input rbs-mono"
              placeholder="Adicionar amigo (ex.: Maria#002)"
              value={friendInput}
              onChange={(e) => setFriendInput(e.target.value)}
            />
            <button type="submit" className="rbs-btn rbs-btn-primary">
              Adicionar
            </button>
          </form>

          {social && social.incomingRequests.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <strong style={{ fontSize: '0.83rem' }}>Solicitações Recebidas</strong>
              {social.incomingRequests.map((req) => (
                <div
                  key={req.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.5rem 0.65rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-elevated)',
                  }}
                >
                  <span className="rbs-mono" style={{ fontWeight: 700 }}>
                    {req.handle}
                  </span>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button
                      type="button"
                      className="rbs-btn rbs-btn-sm rbs-btn-primary"
                      onClick={() =>
                        apiClient.respondFriendRequest(req.id, true).then(() => loadSocial())
                      }
                    >
                      Aceitar
                    </button>
                    <button
                      type="button"
                      className="rbs-btn rbs-btn-sm"
                      onClick={() =>
                        apiClient.respondFriendRequest(req.id, false).then(() => loadSocial())
                      }
                    >
                      Recusar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {!social || social.friends.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Sua lista de amigos está vazia. Adicione amigos pelo identificador completo!
              </p>
            ) : (
              social.friends.map((fr) => (
                <div
                  key={fr.handle}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.55rem 0.7rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-elevated)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <PlayerAvatar avatarId={fr.avatarId} frameId={fr.frameId} size={36} />
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.88rem' }}>{fr.handle}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {fr.isOnline
                          ? fr.currentRoomCode
                            ? `● Jogando na sala #${fr.currentRoomCode}`
                            : '● Online no menu'
                          : '○ Offline'}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    {fr.currentRoomCode && (
                      <button
                        type="button"
                        className="rbs-btn rbs-btn-sm rbs-btn-secondary"
                        onClick={() => onJoinRoomCode(fr.currentRoomCode!)}
                      >
                        Juntar-se
                      </button>
                    )}
                    {activeRoomCode && fr.isOnline && (
                      <button
                        type="button"
                        className="rbs-btn rbs-btn-sm"
                        onClick={() => {
                          socket.emit('social:invite_to_room', { targetHandle: fr.handle });
                          onToast(`Convite enviado para ${fr.handle}!`, 'success');
                        }}
                      >
                        Convidar
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Permanent Friend Groups */}
        <div className="rbs-card" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          <h3>Grupos Permanentes de Amigos</h3>
          <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
            Crie turmas fixas para reunir rapidamente os mesmos jogadores nas partidas.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <form
              style={{ display: 'flex', gap: '0.35rem' }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!groupNameInput.trim()) return;
                apiClient.manageGroup({ name: groupNameInput.trim() }).then((r) => {
                  if (r.ok) {
                    setGroupNameInput('');
                    loadSocial();
                    onToast('Grupo permanente criado!', 'success');
                  }
                });
              }}
            >
              <input
                type="text"
                className="rbs-input"
                placeholder="Nome do novo grupo"
                value={groupNameInput}
                onChange={(e) => setGroupNameInput(e.target.value)}
              />
              <button type="submit" className="rbs-btn rbs-btn-sm rbs-btn-primary">
                Criar
              </button>
            </form>

            <form
              style={{ display: 'flex', gap: '0.35rem' }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!groupCodeInput.trim()) return;
                apiClient.manageGroup({ inviteCode: groupCodeInput.trim() }).then((r) => {
                  onToast(
                    r.ok ? 'Você entrou no grupo!' : r.error || 'Código inválido',
                    r.ok ? 'success' : 'warning'
                  );
                  if (r.ok) {
                    setGroupCodeInput('');
                    loadSocial();
                  }
                });
              }}
            >
              <input
                type="text"
                className="rbs-input rbs-mono"
                placeholder="Código (GP1A2B)"
                value={groupCodeInput}
                onChange={(e) => setGroupCodeInput(e.target.value)}
              />
              <button type="submit" className="rbs-btn rbs-btn-sm">
                Entrar
              </button>
            </form>
          </div>

          {social?.groups.map((g) => (
            <div
              key={g.id}
              style={{
                padding: '0.7rem 0.85rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-elevated)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.35rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{g.name}</strong>
                <span className="rbs-badge rbs-mono">Convite: {g.inviteCode}</span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Integrantes ({g.memberHandles.length}): {g.memberHandles.join(', ')}
              </div>
            </div>
          ))}
        </div>

        {/* Recent Players */}
        {social && social.recentPlayers.length > 0 && (
          <div className="rbs-card" style={{ padding: '1.1rem' }}>
            <h4 style={{ marginBottom: '0.5rem' }}>Jogadores Recentes</h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {social.recentPlayers.map((h) => (
                <button
                  key={h}
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={() =>
                    apiClient
                      .sendFriendRequest(h)
                      .then((r) =>
                        onToast(
                          r.ok ? `Pedido enviado para ${h}!` : r.error || 'Já conectado',
                          'info'
                        )
                      )
                  }
                >
                  + {h}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
