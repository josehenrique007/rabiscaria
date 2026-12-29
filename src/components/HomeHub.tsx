import React, { useEffect, useState } from 'react';
import type {
  LiveEventDTO,
  PlayerPreferences,
  PlayerProfileDTO,
  PublicRoomSummary,
} from '../../shared/types.js';
import { GAME_MODES_INFO } from '../../shared/constants.js';
import { apiClient } from '../services/api.js';
import styles from './HomeHub.module.css';

interface Props {
  me: PlayerProfileDTO | null;
  publicRooms: PublicRoomSummary[];
  prefs: PlayerPreferences;
  onQuickPlay: () => void;
  onOpenCreateRoom: () => void;
  onJoinByCode: (code: string, asSpectator?: boolean) => void;
  onOpenSettings: () => void;
  onOpenEvents: () => void;
  onOpenLab: () => void;
  onOpenTutorial: () => void;
  onRequireAuth: () => void;
}

export function HomeHub({
  me,
  publicRooms,
  prefs,
  onQuickPlay,
  onOpenCreateRoom,
  onJoinByCode,
  onOpenSettings,
  onOpenEvents,
  onOpenLab,
  onOpenTutorial,
  onRequireAuth,
}: Props) {
  const [privateCode, setPrivateCode] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [events, setEvents] = useState<LiveEventDTO[]>([]);

  useEffect(() => {
    apiClient.getEvents().then((r) => r.ok && setEvents(r.events.slice(0, 3))).catch(() => {});
  }, []);

  const filteredRooms = publicRooms.filter((rm) => {
    if (onlyFavorites && !prefs.favoriteRoomCodes.includes(rm.code)) return false;
    if (modeFilter !== 'all' && rm.mode !== modeFilter) return false;
    return true;
  });

  return (
    <div className={styles.homeWrap}>
      {/* Striking Editorial Atelier Hero */}
      <section className={`rbs-card ${styles.hero}`}>
        <div className={styles.heroLead}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            <span className="rbs-badge">Multiplayer em Tempo Real</span>
            <span className="rbs-badge">25 Categorias + Pacotes</span>
            <span className="rbs-badge">9 Modos & Laboratório</span>
          </div>

          <h1 className={styles.heroTitle}>
            Traço rápido, olho vivo e palpites na ponta da língua.
          </h1>

          <p className={styles.heroSubtitle}>
            Entre com sua assinatura única como <strong className="rbs-mono">José#001</strong>,
            desenhe ao vivo com ferramentas de ateliê e dispute partidas sincronizadas em modos
            clássicos, equipes, palavra proibida ou experimentos malucos.
          </p>

          <div className={styles.ctaRow}>
            <button
              id="hero-quick-play-btn"
              type="button"
              className="rbs-btn rbs-btn-primary"
              onClick={onQuickPlay}
            >
              ▶ Entrada Rápida Online
            </button>
            <button
              id="hero-create-room-btn"
              type="button"
              className="rbs-btn rbs-btn-secondary"
              onClick={onOpenCreateRoom}
            >
              + Criar Nova Sala
            </button>
            <button type="button" className="rbs-btn" onClick={onOpenLab}>
              ⚗ Laboratório de Regras
            </button>
            <button type="button" className="rbs-btn" onClick={onOpenSettings}>
              ⚙ Configurações & Temas
            </button>
            <button type="button" className="rbs-btn rbs-btn-sm" onClick={onOpenTutorial}>
              ? Como Jogar
            </button>
          </div>
        </div>

        {/* Right Side: Private Room Join & Identity Card */}
        <div className={styles.codeJoinCard}>
          <div className={styles.sketchBanner}>
            <div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 700 }}>
                {me ? 'Assinatura Conectada' : 'Convidado'}
              </div>
              <div className="rbs-mono" style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                {me ? `${me.fullHandle} • Nv.${me.level}` : 'Escolha seu Nome#001'}
              </div>
            </div>
            <button type="button" className="rbs-btn rbs-btn-sm" onClick={onRequireAuth}>
              {me ? 'Trocar' : 'Identificar'}
            </button>
          </div>

          <form
            style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!privateCode.trim()) return;
              onJoinByCode(privateCode.trim().toUpperCase(), false);
            }}
          >
            <label style={{ fontSize: '0.84rem', fontWeight: 800 }} htmlFor="join-code-input">
              Entrar em Sala Privada ou por Código
            </label>
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              <input
                id="join-code-input"
                type="text"
                maxLength={8}
                className="rbs-input rbs-mono"
                placeholder="CÓDIGO (ex.: AB12CD)"
                style={{ textTransform: 'uppercase' }}
                value={privateCode}
                onChange={(e) => setPrivateCode(e.target.value)}
              />
              <button
                id="join-code-submit"
                type="submit"
                className="rbs-btn rbs-btn-primary"
                disabled={privateCode.trim().length < 4}
              >
                Entrar
              </button>
            </div>
            {privateCode.trim().length >= 4 && (
              <button
                type="button"
                className="rbs-btn rbs-btn-sm"
                onClick={() => onJoinByCode(privateCode.trim().toUpperCase(), true)}
              >
                Acompanhar como Espectador
              </button>
            )}
          </form>
        </div>
      </section>

      {/* Live Events & Daily Challenge Spotlight */}
      {events.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div className={styles.sectionHeader}>
            <h2 style={{ fontSize: '1.25rem' }}>Atividades & Eventos em Destaque</h2>
            <button type="button" className="rbs-btn rbs-btn-sm" onClick={onOpenEvents}>
              Ver Todos os Eventos & Rankings →
            </button>
          </div>
          <div className={styles.eventsStrip}>
            {events.map((ev) => (
              <div key={ev.id} className={`rbs-card ${styles.eventMini}`}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <strong style={{ fontSize: '0.96rem' }}>{ev.title}</strong>
                    <span className="rbs-badge">+{ev.rewardXp} XP</span>
                  </div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent)', marginTop: '0.2rem' }}>
                    {ev.subtitle}
                  </div>
                </div>
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={onOpenEvents}
                >
                  Participar Agora
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Public Rooms Directory */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div className={styles.sectionHeader}>
          <div>
            <h2 style={{ fontSize: '1.3rem' }}>
              Salas Públicas Disponíveis ({filteredRooms.length})
            </h2>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Sincronizadas em tempo real. Salas privadas não aparecem nesta listagem.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
            <select
              aria-label="Filtrar por modo de jogo"
              className="rbs-select"
              style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.84rem' }}
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
            >
              <option value="all">Todos os Modos</option>
              {Object.entries(GAME_MODES_INFO).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={`rbs-btn rbs-btn-sm ${onlyFavorites ? 'rbs-btn-primary' : ''}`}
              onClick={() => setOnlyFavorites((f) => !f)}
            >
              ★ Apenas Favoritas
            </button>
          </div>
        </div>

        {filteredRooms.length === 0 ? (
          <div
            className="rbs-card"
            style={{
              padding: '1.6rem',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
            }}
          >
            <div>
              <h3>Nenhuma mesa pública aberta neste filtro agora</h3>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                Abra uma nova sala pública em segundos para receber jogadores online!
              </p>
            </div>
            <button type="button" className="rbs-btn rbs-btn-primary" onClick={onOpenCreateRoom}>
              + Abrir Primeira Mesa Pública
            </button>
          </div>
        ) : (
          <div className={styles.roomsGrid}>
            {filteredRooms.map((rm) => {
              const isFull = rm.playerCount >= rm.maxPlayers;
              const modeInfo = GAME_MODES_INFO[rm.mode] ?? GAME_MODES_INFO.classic;
              return (
                <div key={rm.code} className={`rbs-card ${styles.roomCard}`}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                      <strong style={{ fontSize: '1.02rem' }}>{rm.name}</strong>
                      <span className="rbs-badge rbs-mono">#{rm.code}</span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                      <span className="rbs-badge">{modeInfo.name}</span>
                      <span className="rbs-badge">
                        {rm.playerCount}/{rm.maxPlayers} jogadores
                      </span>
                      <span className="rbs-badge">
                        {rm.status === 'lobby'
                          ? 'No Lobby'
                          : `Rodada ${rm.currentRound}/${rm.totalRounds}`}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                      Anfitrião: {rm.hostHandle} • Temas: {rm.categories.slice(0, 3).join(', ')}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.45rem' }}>
                    <button
                      type="button"
                      className="rbs-btn rbs-btn-sm rbs-btn-primary"
                      style={{ flex: 1 }}
                      disabled={isFull && !rm.allowSpectators}
                      onClick={() => onJoinByCode(rm.code, false)}
                    >
                      {isFull ? 'Lotada' : 'Entrar na Sala'}
                    </button>
                    {rm.allowSpectators && (
                      <button
                        type="button"
                        className="rbs-btn rbs-btn-sm"
                        onClick={() => onJoinByCode(rm.code, true)}
                      >
                        Assistir
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
