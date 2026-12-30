import React, { useEffect, useState } from 'react';
import type {
  Difficulty,
  ForbiddenRestriction,
  GameMode,
  RoomConfig,
  RoomTemplateDTO,
  WordPackDTO,
} from '../../shared/types.js';
import {
  DEFAULT_ROOM_CONFIG,
  FORBIDDEN_RESTRICTIONS_INFO,
  GAME_MODES_INFO,
} from '../../shared/constants.js';
import { OFFICIAL_CATEGORIES } from '../../shared/wordBank.js';
import { apiClient } from '../services/api.js';
import styles from './CreateRoomModal.module.css';

interface Props {
  initialConfig?: RoomConfig;
  isEditingExisting?: boolean;
  onClose: () => void;
  onSubmit: (config: RoomConfig) => void;
}

type SectionTab = 'geral' | 'desenho' | 'pontuacao' | 'palavras' | 'modelos';

export function CreateRoomModal({
  initialConfig,
  isEditingExisting = false,
  onClose,
  onSubmit,
}: Props) {
  const [tab, setTab] = useState<SectionTab>('geral');
  const [cfg, setCfg] = useState<RoomConfig>(() => initialConfig ?? DEFAULT_ROOM_CONFIG);
  const [packs, setPacks] = useState<WordPackDTO[]>([]);
  const [templates, setTemplates] = useState<RoomTemplateDTO[]>([]);
  const [customInlineRaw, setCustomInlineRaw] = useState<string>('');
  const [templateName, setTemplateName] = useState<string>('');
  const [templatePublic, setTemplatePublic] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    apiClient.getWordPacks().then((r) => r.ok && setPacks(r.packs)).catch(() => {});
    apiClient.getTemplates().then((r) => r.ok && setTemplates(r.templates)).catch(() => {});
  }, []);

  const patch = (p: Partial<RoomConfig>) => setCfg((prev) => ({ ...prev, ...p }));

  const toggleCategory = (cat: string) => {
    setCfg((prev) => {
      if (cat === 'Misturado') return { ...prev, categories: ['Misturado'] };
      const withoutMix = prev.categories.filter((c) => c !== 'Misturado');
      const has = withoutMix.includes(cat);
      const next = has ? withoutMix.filter((c) => c !== cat) : [...withoutMix, cat];
      return { ...prev, categories: next.length ? next : ['Misturado'] };
    });
  };

  const toggleRestriction = (r: ForbiddenRestriction) => {
    setCfg((prev) => {
      const has = prev.forbiddenRestrictions.includes(r);
      const next = has
        ? prev.forbiddenRestrictions.filter((x) => x !== r)
        : [...prev.forbiddenRestrictions, r];
      return { ...prev, forbiddenRestrictions: next };
    });
  };

  const toggleRotationMode = (m: GameMode) => {
    setCfg((prev) => {
      const has = prev.rotationModes.includes(m);
      const next = has
        ? prev.rotationModes.filter((x) => x !== m)
        : [...prev.rotationModes, m];
      return { ...prev, rotationModes: next.length ? next : ['classic'] };
    });
  };

  const handleSaveTemplate = async () => {
    if (!templateName.trim()) return;
    const res = await apiClient.saveTemplate({
      name: templateName.trim(),
      description: `Modo ${GAME_MODES_INFO[cfg.mode].name} • ${cfg.totalRounds} rodadas`,
      isPublic: templatePublic,
      isLabPreset: cfg.lab.enabled,
      config: cfg,
    });
    if (res.ok && res.template) {
      setTemplates((prev) => [res.template!, ...prev]);
      setTemplateName('');
      setSavedNotice(`Modelo "${res.template.name}" salvo (Código: ${res.template.code})!`);
    }
  };

  const handleFinalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const extraWords = customInlineRaw
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .map((term) => ({
        term,
        category: 'Personalizado da Sala',
        difficulty: 'medium' as const,
      }));
    onSubmit({
      ...cfg,
      inlineCustomWords: [...cfg.inlineCustomWords, ...extraWords],
    });
  };

  return (
    <div className={styles.backdrop} role="dialog" aria-modal="true">
      <form className={`rbs-card ${styles.modal}`} onSubmit={handleFinalSubmit}>
        <div className={styles.topRow}>
          <div>
            <h2>{isEditingExisting ? 'Configurações da Sala' : 'Criar Nova Sala Multiplayer'}</h2>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Todas as regras são executadas e validadas diretamente pelo servidor.
            </p>
          </div>
          <button type="button" className="rbs-btn rbs-btn-sm" onClick={onClose}>
            Fechar
          </button>
        </div>

        <div className={styles.tabs}>
          {(
            [
              ['geral', '1. Gerais & Modos'],
              ['desenho', '2. Desenho & Dicas'],
              ['pontuacao', '3. Pontuação'],
              ['palavras', '4. Temas & Pacotes'],
              ['modelos', '5. Modelos Salvos'],
            ] as Array<[SectionTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`rbs-btn rbs-btn-sm ${tab === id ? 'rbs-btn-primary' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={styles.body}>
          {tab === 'geral' && (
            <>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>Nome da Sala</span>
                  <input
                    id="create-room-name-input"
                    type="text"
                    className="rbs-input"
                    maxLength={42}
                    value={cfg.roomName}
                    onChange={(e) => patch({ roomName: e.target.value })}
                  />
                </label>

                <label className={styles.field}>
                  <span>Visibilidade da Sala</span>
                  <select
                    id="create-room-visibility-select"
                    className="rbs-select"
                    value={cfg.isPublic ? 'public' : 'private'}
                    onChange={(e) => patch({ isPublic: e.target.value === 'public' })}
                  >
                    <option value="public">Sala Pública (aparece na lista global)</option>
                    <option value="private">Sala Privada (acesso por código ou link)</option>
                  </select>
                </label>
              </div>

              <div className={styles.grid3}>
                <label className={styles.field}>
                  <span>Modo de Jogo Principal</span>
                  <select
                    className="rbs-select"
                    value={cfg.mode}
                    onChange={(e) => patch({ mode: e.target.value as GameMode })}
                  >
                    {(Object.keys(GAME_MODES_INFO) as GameMode[]).map((m) => (
                      <option key={m} value={m}>
                        {GAME_MODES_INFO[m].name} ({GAME_MODES_INFO[m].badge})
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.field}>
                  <span>Mín. / Máx. Jogadores</span>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      type="number"
                      min={2}
                      max={12}
                      className="rbs-input"
                      value={cfg.minPlayers}
                      onChange={(e) => patch({ minPlayers: Number(e.target.value) })}
                    />
                    <input
                      type="number"
                      min={2}
                      max={16}
                      className="rbs-input"
                      value={cfg.maxPlayers}
                      onChange={(e) => patch({ maxPlayers: Number(e.target.value) })}
                    />
                  </div>
                </label>

                <label className={styles.field}>
                  <span>Quantidade de Rodadas</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className="rbs-input"
                    value={cfg.totalRounds}
                    onChange={(e) => patch({ totalRounds: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div
                style={{
                  padding: '0.6rem 0.8rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-elevated)',
                  fontSize: '0.83rem',
                }}
              >
                <strong>{GAME_MODES_INFO[cfg.mode].name}:</strong> {GAME_MODES_INFO[cfg.mode].rules}
              </div>

              {cfg.mode === 'teams' && (
                <div className={styles.grid2}>
                  <label className={styles.field}>
                    <span>Distribuição das Equipes (Coral vs Turquesa)</span>
                    <select
                      className="rbs-select"
                      value={cfg.teamAssignment}
                      onChange={(e) =>
                        patch({ teamAssignment: e.target.value as 'auto' | 'manual' })
                      }
                    >
                      <option value="auto">Automática equilibrada</option>
                      <option value="manual">Manual no lobby</option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    <span>Rodadas por Equipe</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      className="rbs-input"
                      value={cfg.roundsPerTeam}
                      onChange={(e) => patch({ roundsPerTeam: Number(e.target.value) })}
                    />
                  </label>
                </div>
              )}

              {cfg.mode === 'forbidden_word' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <label className={styles.field}>
                    <span>Seleção de Restrições da Palavra Proibida</span>
                    <select
                      className="rbs-select"
                      value={cfg.forbiddenMode}
                      onChange={(e) =>
                        patch({ forbiddenMode: e.target.value as 'random' | 'custom' })
                      }
                    >
                      <option value="random">Restrições Aleatórias a Cada Rodada</option>
                      <option value="custom">Restrições Personalizadas pelo Administrador</option>
                    </select>
                  </label>
                  {cfg.forbiddenMode === 'custom' && (
                    <div className={styles.chipsWrap}>
                      {(Object.keys(FORBIDDEN_RESTRICTIONS_INFO) as ForbiddenRestriction[]).map(
                        (r) => (
                          <button
                            key={r}
                            type="button"
                            className={`${styles.chip} ${
                              cfg.forbiddenRestrictions.includes(r) ? styles.chipSelected : ''
                            }`}
                            onClick={() => toggleRestriction(r)}
                          >
                            {FORBIDDEN_RESTRICTIONS_INFO[r].label}
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className={styles.grid3}>
                <label className={styles.field}>
                  <span>Tempo por Rodada (seg)</span>
                  <input
                    type="number"
                    min={15}
                    max={180}
                    className="rbs-input"
                    value={cfg.roundDurationSec}
                    onChange={(e) => patch({ roundDurationSec: Number(e.target.value) })}
                  />
                </label>

                <label className={styles.field}>
                  <span>Espera entre Rodadas (seg)</span>
                  <input
                    type="number"
                    min={3}
                    max={25}
                    className="rbs-input"
                    value={cfg.intermissionSec}
                    onChange={(e) => patch({ intermissionSec: Number(e.target.value) })}
                  />
                </label>

                <label className={styles.field}>
                  <span>Opções para o Desenhista</span>
                  <input
                    type="number"
                    min={2}
                    max={5}
                    className="rbs-input"
                    value={cfg.wordChoicesCount}
                    onChange={(e) => patch({ wordChoicesCount: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className={styles.grid2}>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowJoinInProgress}
                    onChange={(e) => patch({ allowJoinInProgress: e.target.checked })}
                  />
                  <span>Permitir entrada durante partida em andamento</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowSpectators}
                    onChange={(e) => patch({ allowSpectators: e.target.checked })}
                  />
                  <span>Permitir espectadores na sala</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.requireReadyToStart}
                    onChange={(e) => patch({ requireReadyToStart: e.target.checked })}
                  />
                  <span>Exigir confirmação de "Pronto" antes de iniciar</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.autoStartWhenReady}
                    onChange={(e) => patch({ autoStartWhenReady: e.target.checked })}
                  />
                  <span>Iniciar automaticamente quando todos estiverem prontos</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.enableModeRotation}
                    onChange={(e) => patch({ enableModeRotation: e.target.checked })}
                  />
                  <span>Rotação automática de modos entre rodadas</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowThemeVoting}
                    onChange={(e) => patch({ allowThemeVoting: e.target.checked })}
                  />
                  <span>Permitir votação do próximo tema ao fim da rodada</span>
                </label>
              </div>

              {cfg.enableModeRotation && (
                <div>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                    Modos incluídos na rotação automática:
                  </span>
                  <div className={styles.chipsWrap} style={{ marginTop: '0.35rem' }}>
                    {(Object.keys(GAME_MODES_INFO) as GameMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`${styles.chip} ${
                          cfg.rotationModes.includes(m) ? styles.chipSelected : ''
                        }`}
                        onClick={() => toggleRotationMode(m)}
                      >
                        {GAME_MODES_INFO[m].name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'desenho' && (
            <>
              <div className={styles.grid2}>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowEraser}
                    onChange={(e) => patch({ allowEraser: e.target.checked })}
                  />
                  <span>Permitir borracha</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowFill}
                    onChange={(e) => patch({ allowFill: e.target.checked })}
                  />
                  <span>Permitir balde de preenchimento</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowBrushSizes}
                    onChange={(e) => patch({ allowBrushSizes: e.target.checked })}
                  />
                  <span>Permitir diferentes espessuras de pincel</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowCustomColors}
                    onChange={(e) => patch({ allowCustomColors: e.target.checked })}
                  />
                  <span>Permitir cores personalizadas</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowUndoRedo}
                    onChange={(e) => patch({ allowUndoRedo: e.target.checked })}
                  />
                  <span>Permitir Desfazer e Refazer</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowClearCanvas}
                    onChange={(e) => patch({ allowClearCanvas: e.target.checked })}
                  />
                  <span>Permitir limpar o quadro inteiro</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowShapesAndLines}
                    onChange={(e) => patch({ allowShapesAndLines: e.target.checked })}
                  />
                  <span>Liberar linha reta, retângulo e círculo</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowDrawerHints}
                    onChange={(e) => patch({ allowDrawerHints: e.target.checked })}
                  />
                  <span>Permitir que o desenhista revele letras</span>
                </label>
              </div>

              <hr style={{ width: '100%', border: 'none', borderTop: '1px solid var(--border-subtle)' }} />

              <div className={styles.grid2}>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.allowHints}
                    onChange={(e) => patch({ allowHints: e.target.checked })}
                  />
                  <span>Ativar revelação de letras na rodada</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.showWordLength}
                    onChange={(e) => patch({ showWordLength: e.target.checked })}
                  />
                  <span>Exibir quantidade de letras da palavra</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.revealLettersGradually}
                    onChange={(e) => patch({ revealLettersGradually: e.target.checked })}
                  />
                  <span>Revelar letras gradualmente pelo tempo</span>
                </label>
                <label className={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={cfg.unlimitedAttempts}
                    onChange={(e) => patch({ unlimitedAttempts: e.target.checked })}
                  />
                  <span>Permitir tentativas ilimitadas</span>
                </label>
              </div>

              <div className={styles.grid3}>
                <label className={styles.field}>
                  <span>Máximo de Letras Reveladas</span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    className="rbs-input"
                    value={cfg.maxHintsPerWord}
                    onChange={(e) => patch({ maxHintsPerWord: Number(e.target.value) })}
                  />
                </label>
                <label className={styles.field}>
                  <span>Intervalo entre Letras (seg)</span>
                  <input
                    type="number"
                    min={8}
                    max={60}
                    className="rbs-input"
                    value={cfg.hintIntervalSec}
                    onChange={(e) => patch({ hintIntervalSec: Number(e.target.value) })}
                  />
                </label>
                <label className={styles.field}>
                  <span>Penalidade por Palpite Errado (pts)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="rbs-input"
                    value={cfg.wrongGuessPenalty}
                    onChange={(e) => patch({ wrongGuessPenalty: Number(e.target.value) })}
                  />
                </label>
              </div>

              {!cfg.unlimitedAttempts && (
                <label className={styles.field}>
                  <span>Limite de Tentativas por Jogador na Rodada</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    className="rbs-input"
                    value={cfg.maxAttemptsPerRound}
                    onChange={(e) => patch({ maxAttemptsPerRound: Number(e.target.value) })}
                  />
                </label>
              )}
            </>
          )}

          {tab === 'pontuacao' && (
            <div className={styles.grid2}>
              <label className={styles.field}>
                <span>Pontos Base por Acertar a Palavra</span>
                <input
                  type="number"
                  min={20}
                  max={500}
                  className="rbs-input"
                  value={cfg.baseGuessPoints}
                  onChange={(e) => patch({ baseGuessPoints: Number(e.target.value) })}
                />
              </label>
              <label className={styles.field}>
                <span>Bônus Máximo por Velocidade</span>
                <input
                  type="number"
                  min={0}
                  max={300}
                  className="rbs-input"
                  value={cfg.speedBonusMax}
                  onChange={(e) => patch({ speedBonusMax: Number(e.target.value) })}
                />
              </label>
              <label className={styles.field}>
                <span>Pontos para o Desenhista por Acerto</span>
                <input
                  type="number"
                  min={5}
                  max={200}
                  className="rbs-input"
                  value={cfg.drawerPointsPerHit}
                  onChange={(e) => patch({ drawerPointsPerHit: Number(e.target.value) })}
                />
              </label>
              <label className={styles.field}>
                <span>Bônus por Sequência de Acertos (Streak)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  className="rbs-input"
                  value={cfg.streakBonusPoints}
                  onChange={(e) => patch({ streakBonusPoints: Number(e.target.value) })}
                />
              </label>
              <label className={styles.field}>
                <span>Penalidade por Mensagem Inadequada</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  className="rbs-input"
                  value={cfg.inappropriatePenalty}
                  onChange={(e) => patch({ inappropriatePenalty: Number(e.target.value) })}
                />
              </label>
              <label className={styles.field}>
                <span>Regra de Distribuição de Pontos</span>
                <select
                  className="rbs-select"
                  value={cfg.scoringRule}
                  onChange={(e) =>
                    patch({ scoringRule: e.target.value as 'all_guessers' | 'first_only' })
                  }
                >
                  <option value="all_guessers">Todos que acertarem pontuam</option>
                  <option value="first_only">Somente o primeiro a acertar pontua e encerra</option>
                </select>
              </label>
            </div>
          )}

          {tab === 'palavras' && (
            <>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>Dificuldade das Palavras</span>
                  <select
                    className="rbs-select"
                    value={cfg.difficulty}
                    onChange={(e) => patch({ difficulty: e.target.value as Difficulty })}
                  >
                    <option value="random">Aleatória (Todas as dificuldades)</option>
                    <option value="easy">Fácil</option>
                    <option value="medium">Médio</option>
                    <option value="hard">Difícil</option>
                    <option value="extreme">Extremo</option>
                  </select>
                </label>

                <label className={styles.field}>
                  <span>Palavras Extras Exclusivas desta Sala (separadas por vírgula)</span>
                  <input
                    type="text"
                    className="rbs-input"
                    placeholder="Ex.: Pão na chapa, Capivara voadora"
                    value={customInlineRaw}
                    onChange={(e) => setCustomInlineRaw(e.target.value)}
                  />
                </label>
              </div>

              <div>
                <div className={styles.field} style={{ marginBottom: '0.4rem' }}>
                  <span>Categorias Oficiais ({cfg.categories.join(', ')})</span>
                </div>
                <div className={styles.chipsWrap}>
                  {OFFICIAL_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`${styles.chip} ${
                        cfg.categories.includes(cat) ? styles.chipSelected : ''
                      }`}
                      onClick={() => toggleCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {packs.length > 0 && (
                <div>
                  <div className={styles.field} style={{ marginBottom: '0.4rem' }}>
                    <span>Incluir Pacotes Personalizados da Comunidade</span>
                  </div>
                  <div className={styles.chipsWrap}>
                    {packs.map((pk) => {
                      const active = cfg.customPackCodes.includes(pk.code);
                      return (
                        <button
                          key={pk.id}
                          type="button"
                          className={`${styles.chip} ${active ? styles.chipSelected : ''}`}
                          onClick={() =>
                            patch({
                              customPackCodes: active
                                ? cfg.customPackCodes.filter((c) => c !== pk.code)
                                : [...cfg.customPackCodes, pk.code],
                            })
                          }
                        >
                          {pk.title} ({pk.words.length} palavras • {pk.code})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'modelos' && (
            <>
              <div className={styles.grid2}>
                <label className={styles.field}>
                  <span>Salvar Configuração Atual como Modelo</span>
                  <input
                    type="text"
                    className="rbs-input"
                    placeholder="Ex.: Sexta de Equipes Rápidas"
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                  />
                </label>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.6rem' }}>
                  <label className={styles.checkRow}>
                    <input
                      type="checkbox"
                      checked={templatePublic}
                      onChange={(e) => setTemplatePublic(e.target.checked)}
                    />
                    <span>Compartilhar publicamente</span>
                  </label>
                  <button
                    type="button"
                    className="rbs-btn rbs-btn-secondary"
                    onClick={handleSaveTemplate}
                  >
                    Salvar Modelo
                  </button>
                </div>
              </div>

              {savedNotice && (
                <div
                  style={{
                    padding: '0.5rem 0.75rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--success-soft)',
                    color: '#166534',
                    fontWeight: 700,
                    fontSize: '0.84rem',
                  }}
                >
                  {savedNotice}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rbs-card"
                    style={{
                      padding: '0.7rem 0.9rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800 }}>
                        {tpl.name}{' '}
                        <span className="rbs-badge rbs-mono">{tpl.code}</span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {tpl.description} • por {tpl.authorHandle}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="rbs-btn rbs-btn-sm rbs-btn-primary"
                      onClick={() => {
                        setCfg(tpl.config);
                        setSavedNotice(`Modelo "${tpl.name}" carregado!`);
                      }}
                    >
                      Carregar
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className={styles.footer}>
          <button
            type="button"
            className="rbs-btn rbs-btn-sm"
            onClick={() => setCfg(DEFAULT_ROOM_CONFIG)}
          >
            Restaurar Padrão
          </button>
          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <button type="button" className="rbs-btn" onClick={onClose}>
              Cancelar
            </button>
            <button id="confirm-create-room-btn" type="submit" className="rbs-btn rbs-btn-primary">
              {isEditingExisting ? 'Aplicar Configurações' : 'Abrir Sala Agora'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
