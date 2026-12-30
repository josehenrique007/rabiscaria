import React, { useEffect, useState } from 'react';
import type {
  Difficulty,
  GalleryDrawingDTO,
  LiveEventDTO,
  PlayerProfileDTO,
  RoomConfig,
  VoteCategory,
  WordEntry,
  WordPackDTO,
} from '../../shared/types.js';
import {
  DEFAULT_ROOM_CONFIG,
  GAME_MODES_INFO,
  LAB_COMMUNITY_PRESETS,
} from '../../shared/constants.js';
import { apiClient } from '../services/api.js';
import { ReplayPlayer } from './ReplayPlayer.js';
import { PlayerAvatar } from './Icons.js';

/* ============================================================================
 * 1. ESTÚDIO DE PACOTES DE PALAVRAS & CATEGORIAS DA COMUNIDADE
 * ==========================================================================*/
export function WordPacksStudio({
  me,
  onLaunchRoomWithPack,
  onToast,
}: {
  me: PlayerProfileDTO | null;
  onLaunchRoomWithPack: (packCode: string, packTitle: string) => void;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}) {
  const [packs, setPacks] = useState<WordPackDTO[]>([]);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [words, setWords] = useState<WordEntry[]>([
    { term: '', category: 'Personalizado', difficulty: 'medium', synonyms: [], hints: [] },
  ]);
  const [bulkImportText, setBulkImportText] = useState('');

  const reloadPacks = () => {
    apiClient.getWordPacks().then((r) => r.ok && setPacks(r.packs)).catch(() => {});
  };

  useEffect(() => {
    reloadPacks();
  }, []);

  const handleImportBulk = () => {
    if (!bulkImportText.trim()) return;
    try {
      // Support JSON array or line-by-line "Termo | sinônimo1, sinônimo2 | dica | dificuldade"
      if (bulkImportText.trim().startsWith('[')) {
        const parsed = JSON.parse(bulkImportText) as WordEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setWords(parsed);
          setBulkImportText('');
          onToast(`${parsed.length} palavras importadas do JSON!`, 'success');
          return;
        }
      }
      const lines = bulkImportText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const imported: WordEntry[] = lines.map((line) => {
        const [termPart, synPart, hintPart, diffPart] = line.split('|').map((s) => s?.trim() ?? '');
        const diff = (['easy', 'medium', 'hard', 'extreme'].includes(diffPart)
          ? diffPart
          : 'medium') as Exclude<Difficulty, 'random'>;
        return {
          term: termPart,
          category: categoryName || 'Personalizado',
          difficulty: diff,
          synonyms: synPart ? synPart.split(',').map((s) => s.trim()).filter(Boolean) : [],
          hints: hintPart ? [hintPart] : [],
        };
      });
      setWords((prev) => [...prev.filter((w) => w.term.trim()), ...imported]);
      setBulkImportText('');
      onToast(`${imported.length} palavras importadas!`, 'success');
    } catch {
      onToast('Formato de importação inválido.', 'error');
    }
  };

  const handleExportPack = (pk: WordPackDTO) => {
    const blob = new Blob([JSON.stringify(pk.words, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pacote-${pk.code.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validWords = words.filter((w) => w.term.trim().length >= 2);
    if (!title.trim() || validWords.length === 0) {
      onToast('Informe um título e pelo menos uma palavra válida.', 'warning');
      return;
    }
    const res = await apiClient.saveWordPack({
      id: editingId,
      title,
      description,
      categoryName: categoryName || title,
      difficulty: 'mixed',
      isPublic,
      words: validWords,
    });
    if (res.ok && res.pack) {
      onToast(`Pacote "${res.pack.title}" salvo (Código ${res.pack.code})!`, 'success');
      setEditingId(undefined);
      setTitle('');
      setDescription('');
      setCategoryName('');
      setWords([
        { term: '', category: 'Personalizado', difficulty: 'medium', synonyms: [], hints: [] },
      ]);
      reloadPacks();
    } else {
      onToast(res.error || 'Identifique-se para salvar pacotes.', 'error');
    }
  };

  return (
    <section style={{ maxWidth: 1180, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div>
        <h1>Estúdio de Pacotes de Palavras & Comunidade</h1>
        <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)' }}>
          Crie categorias próprias com validação exata da palavra (ignorando apenas acentos e maiúsculas/minúsculas), importe/exporte listas e jogue com pacotes da comunidade.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
        {/* Editor Form */}
        <form className="rbs-card" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }} onSubmit={handleSave}>
          <h3>{editingId ? 'Editar Pacote' : 'Criar Novo Pacote Personalizado'}</h3>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
            <input
              type="text"
              className="rbs-input"
              placeholder="Título do pacote (ex.: Culinária Mineira)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              type="text"
              className="rbs-input"
              placeholder="Nome da categoria"
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
            />
          </div>

          <input
            type="text"
            className="rbs-input"
            placeholder="Descrição breve para outros jogadores"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', fontWeight: 700 }}>
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
            />
            <span>Disponibilizar na vitrine pública da comunidade</span>
          </label>

          {/* Word Rows */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: 260, overflowY: 'auto' }}>
            {words.map((w, idx) => (
              <div
                key={idx}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.1fr 1fr 100px auto',
                  gap: '0.4rem',
                  alignItems: 'center',
                }}
              >
                <input
                  type="text"
                  className="rbs-input"
                  placeholder="Palavra exata"
                  value={w.term}
                  onChange={(e) => {
                    const copy = [...words];
                    copy[idx] = { ...copy[idx], term: e.target.value };
                    setWords(copy);
                  }}
                />
                <input
                  type="text"
                  className="rbs-input"
                  placeholder="Dica opcional"
                  value={(w.hints ?? [])[0] ?? ''}
                  onChange={(e) => {
                    const copy = [...words];
                    copy[idx] = {
                      ...copy[idx],
                      hints: e.target.value.trim() ? [e.target.value] : [],
                    };
                    setWords(copy);
                  }}
                />
                <select
                  className="rbs-select"
                  value={w.difficulty}
                  onChange={(e) => {
                    const copy = [...words];
                    copy[idx] = {
                      ...copy[idx],
                      difficulty: e.target.value as Exclude<Difficulty, 'random'>,
                    };
                    setWords(copy);
                  }}
                >
                  <option value="easy">Fácil</option>
                  <option value="medium">Médio</option>
                  <option value="hard">Difícil</option>
                  <option value="extreme">Extremo</option>
                </select>
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={() => setWords(words.filter((_, i) => i !== idx))}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="rbs-btn rbs-btn-sm"
            onClick={() =>
              setWords([
                ...words,
                {
                  term: '',
                  category: categoryName || 'Personalizado',
                  difficulty: 'medium',
                  synonyms: [],
                  hints: [],
                },
              ])
            }
          >
            + Adicionar Palavra
          </button>

          {/* Bulk Import */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <textarea
              rows={3}
              className="rbs-input"
              placeholder="Importar lista (1 por linha: Palavra | sinônimo1, sinônimo2 | dica | medium — ou cole JSON)"
              value={bulkImportText}
              onChange={(e) => setBulkImportText(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
              <button type="button" className="rbs-btn rbs-btn-sm" onClick={handleImportBulk}>
                Importar Lista
              </button>
              <button type="submit" className="rbs-btn rbs-btn-primary">
                {editingId ? 'Atualizar Pacote' : 'Publicar Pacote'}
              </button>
            </div>
          </div>
        </form>

        {/* Community Packs List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {packs.map((pk) => (
            <div
              key={pk.id}
              className="rbs-card"
              style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <div>
                  <strong>{pk.title}</strong>{' '}
                  <span className="rbs-badge rbs-mono">{pk.code}</span>
                </div>
                <span className="rbs-badge">{pk.words.length} palavras</span>
              </div>
              <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                {pk.description || `Categoria: ${pk.categoryName}`} • Autor: {pk.authorHandle}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm rbs-btn-primary"
                  onClick={() => onLaunchRoomWithPack(pk.code, pk.title)}
                >
                  Criar Sala com Este Pacote
                </button>
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={() =>
                    apiClient.upvoteWordPack(pk.id).then(() => reloadPacks())
                  }
                >
                  ▲ Curtir ({pk.upvotes})
                </button>
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={() => handleExportPack(pk)}
                >
                  Exportar JSON
                </button>
                {me && pk.authorHandle === me.fullHandle && (
                  <>
                    <button
                      type="button"
                      className="rbs-btn rbs-btn-sm"
                      onClick={() => {
                        setEditingId(pk.id);
                        setTitle(pk.title);
                        setCategoryName(pk.categoryName);
                        setDescription(pk.description);
                        setIsPublic(pk.isPublic);
                        setWords(pk.words);
                      }}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="rbs-btn rbs-btn-sm rbs-btn-danger"
                      onClick={() =>
                        apiClient.deleteWordPack(pk.id).then(() => reloadPacks())
                      }
                    >
                      Excluir
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={() =>
                    apiClient
                      .reportModeration({
                        targetType: 'word_pack',
                        targetId: pk.id,
                        reason: 'Pacote com termos inadequados',
                      })
                      .then(() => onToast('Pacote enviado para análise da moderação.', 'info'))
                  }
                >
                  Denunciar
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * 2. GALERIA DE DESENHOS & VOTAÇÃO COM REPLAY
 * ==========================================================================*/
export function GalleryView({
  onToast,
}: {
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}) {
  const [drawings, setDrawings] = useState<GalleryDrawingDTO[]>([]);

  const loadGallery = () => {
    apiClient.getGallery().then((r) => r.ok && setDrawings(r.drawings)).catch(() => {});
  };

  useEffect(() => {
    loadGallery();
  }, []);

  const vote = async (id: string, cat: VoteCategory) => {
    const res = await apiClient.voteGallery(id, cat);
    if (res.ok) {
      loadGallery();
      onToast('Voto registrado na galeria!', 'success');
    }
  };

  return (
    <section style={{ maxWidth: 1220, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div>
        <h1>Galeria de Desenhos & Replays</h1>
        <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)' }}>
          Assista a cada obra traço por traço, salve como imagem PNG e vote nos seus favoritos.
        </p>
      </div>

      {drawings.length === 0 ? (
        <div className="rbs-card" style={{ padding: '1.6rem', textAlign: 'center' }}>
          <h3>A galeria está aguardando as primeiras obras desta sessão!</h3>
          <p style={{ color: 'var(--text-secondary)' }}>
            Ao concluir rodadas com o compartilhamento ativado, os replays dos desenhos aparecem automaticamente aqui.
          </p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
            gap: '1rem',
          }}
        >
          {drawings.map((d) => (
            <div
              key={d.id}
              className="rbs-card"
              style={{ padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>“{d.word}”</strong>
                <span className="rbs-badge">{d.authorHandle}</span>
              </div>
              <ReplayPlayer strokes={d.strokes} title={d.word} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                <button type="button" className="rbs-btn rbs-btn-sm" onClick={() => vote(d.id, 'funny')}>
                  Engraçado ({d.votesFunny})
                </button>
                <button type="button" className="rbs-btn rbs-btn-sm" onClick={() => vote(d.id, 'pretty')}>
                  Bonito ({d.votesPretty})
                </button>
                <button type="button" className="rbs-btn rbs-btn-sm" onClick={() => vote(d.id, 'creative')}>
                  Criativo ({d.votesCreative})
                </button>
                <button type="button" className="rbs-btn rbs-btn-sm" onClick={() => vote(d.id, 'hard')}>
                  Difícil ({d.votesHard})
                </button>
                <button type="button" className="rbs-btn rbs-btn-sm" onClick={() => vote(d.id, 'best')}>
                  Interpretação ({d.votesBest})
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* ============================================================================
 * 3. EVENTOS, PALAVRA DO DIA, TORNEIOS & RANKINGS
 * ==========================================================================*/
export function EventsAndRankingsView({
  onLaunchEventRoom,
  onProfileUpdated,
  onViewProfile,
  onToast,
}: {
  onLaunchEventRoom: (config: RoomConfig, eventTitle: string) => void;
  onProfileUpdated: (p: PlayerProfileDTO) => void;
  onViewProfile: (handle: string) => void;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}) {
  const [events, setEvents] = useState<LiveEventDTO[]>([]);
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'alltime'>('weekly');
  const [rankings, setRankings] = useState<
    Array<{
      handle: string;
      avatarId: string;
      frameId: string;
      titleId: string;
      level: number;
      score: number;
      wins: number;
      wordsGuessed: number;
    }>
  >([]);
  const [dailyGuess, setDailyGuess] = useState('');
  const [dailyFeedback, setDailyFeedback] = useState<string | null>(null);

  useEffect(() => {
    apiClient.getEvents().then((r) => r.ok && setEvents(r.events)).catch(() => {});
  }, []);

  useEffect(() => {
    apiClient.getRankings(period).then((r) => r.ok && setRankings(r.rankings)).catch(() => {});
  }, [period]);

  const submitWordOfTheDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dailyGuess.trim()) return;
    const res = await apiClient.attemptWordOfTheDay(dailyGuess.trim());
    if (res.correct) {
      setDailyFeedback(
        res.alreadyClaimed
          ? `Correto! A Palavra do Dia é "${res.word}" (recompensa já resgatada hoje).`
          : `Parabéns! A Palavra do Dia é "${res.word}"! Você ganhou +${res.xpAwarded} XP!`
      );
      if (res.profile) onProfileUpdated(res.profile);
      apiClient.getRankings(period).then((r) => r.ok && setRankings(r.rankings)).catch(() => {});
    } else {
      setDailyFeedback(res.message || 'Tente novamente!');
      onToast(res.message || 'Ainda não é essa palavra.', 'info');
    }
  };

  return (
    <section
      style={{
        maxWidth: 1200,
        margin: '0 auto',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))',
        gap: '1.1rem',
      }}
    >
      {/* Events & Daily Challenge */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <h2>Eventos, Desafios & Torneios</h2>
        {events.map((ev) => (
          <div
            key={ev.id}
            className="rbs-card"
            style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <strong>{ev.title}</strong>
              <span className="rbs-badge">+{ev.rewardXp} XP</span>
            </div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--accent)' }}>
              {ev.subtitle}
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              {ev.description}
            </p>

            {ev.kind === 'word_of_the_day' && (
              <form style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }} onSubmit={submitWordOfTheDay}>
                <div className="rbs-badge">
                  Pista: {ev.wordOfTheDayHint} ({ev.wordOfTheDayLength} letras)
                </div>
                <div style={{ display: 'flex', gap: '0.45rem' }}>
                  <input
                    type="text"
                    className="rbs-input"
                    placeholder="Seu palpite para a Palavra do Dia..."
                    value={dailyGuess}
                    onChange={(e) => setDailyGuess(e.target.value)}
                  />
                  <button type="submit" className="rbs-btn rbs-btn-primary">
                    Validar
                  </button>
                </div>
                {dailyFeedback && (
                  <div style={{ fontSize: '0.83rem', fontWeight: 700, color: 'var(--secondary)' }}>
                    {dailyFeedback}
                  </div>
                )}
              </form>
            )}

            {ev.presetConfig && (
              <button
                type="button"
                className="rbs-btn rbs-btn-secondary"
                onClick={() =>
                  onLaunchEventRoom(
                    { ...DEFAULT_ROOM_CONFIG, ...ev.presetConfig },
                    ev.title
                  )
                }
              >
                Abrir Sala Especial deste Evento
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Rankings Table */}
      <div className="rbs-card" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2>Classificação Global</h2>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            {(
              [
                ['weekly', 'Semanal'],
                ['monthly', 'Mensal'],
                ['alltime', 'Geral'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`rbs-btn rbs-btn-sm ${period === id ? 'rbs-btn-primary' : ''}`}
                onClick={() => setPeriod(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {rankings.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)' }}>
            Ainda não há pontuações registradas neste período. Jogue uma partida ou resolva a Palavra do Dia para liderar o ranking!
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.48rem' }}>
            {rankings.map((row, idx) => (
              <div
                key={row.handle}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.55rem 0.75rem',
                  borderRadius: 'var(--radius-sm)',
                  background: idx < 3 ? 'var(--bg-elevated)' : 'transparent',
                  border: '1px solid var(--border-subtle)',
                  cursor: 'pointer',
                }}
                onClick={() => onViewProfile(row.handle)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <strong className="rbs-mono" style={{ width: 26 }}>
                    #{idx + 1}
                  </strong>
                  <PlayerAvatar avatarId={row.avatarId} frameId={row.frameId} size={36} />
                  <div>
                    <div style={{ fontWeight: 800 }}>{row.handle}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      Nv.{row.level} • {row.wins} vitórias • {row.wordsGuessed} acertos
                    </div>
                  </div>
                </div>
                <strong className="rbs-mono" style={{ color: 'var(--accent)' }}>
                  {row.score} pts
                </strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/* ============================================================================
 * 4. LABORATÓRIO DE REGRAS (MUTADORES MALUCOS)
 * ==========================================================================*/
export function RulesLabView({
  onLaunchLabRoom,
  onToast,
}: {
  onLaunchLabRoom: (config: RoomConfig) => void;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}) {
  const [labCfg, setLabCfg] = useState<RoomConfig>({
    ...DEFAULT_ROOM_CONFIG,
    roomName: 'Laboratório Experimental',
    lab: {
      enabled: true,
      threeColorsOnly: true,
      randomBrushSize: false,
      tinyTimer: false,
      noEraser: true,
      randomRestrictionsEachRound: true,
      extremeWordsOnly: false,
      dualCategoryMix: false,
      mirrorHorizontal: false,
    },
  });
  const [presetTitle, setPresetTitle] = useState('');

  const toggleLab = (key: keyof RoomConfig['lab']) => {
    setLabCfg((prev) => ({
      ...prev,
      lab: {
        ...prev.lab,
        enabled: true,
        [key]: !prev.lab[key],
      },
    }));
  };

  return (
    <section style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div>
        <h1>Laboratório de Regras</h1>
        <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)' }}>
          Combine mutadores inusitados validados pelo servidor, salve experimentos malucos para a comunidade e abra salas instantaneamente.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
        <div className="rbs-card" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <h3>Monte sua Combinação Experimental</h3>

          {(
            [
              ['threeColorsOnly', 'Apenas 3 cores sorteadas na paleta'],
              ['tinyTimer', 'Tempo extremamente reduzido (25 segundos)'],
              ['randomBrushSize', 'Pincel rebelde com espessura aleatória a cada traço'],
              ['noEraser', 'Sem borracha e sem limpar o quadro'],
              ['randomRestrictionsEachRound', 'Sortear restrição surpresa a cada rodada'],
              ['extremeWordsOnly', 'Somente palavras de dificuldade Extrema'],
              ['dualCategoryMix', 'Fusão automática de duas categorias diferentes'],
              ['mirrorHorizontal', 'Quadro espelhado horizontalmente para todos'],
            ] as Array<[keyof RoomConfig['lab'], string]>
          ).map(([k, label]) => (
            <label
              key={k}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                padding: '0.5rem 0.7rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-elevated)',
                fontWeight: 600,
                fontSize: '0.87rem',
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(labCfg.lab[k])}
                onChange={() => toggleLab(k)}
              />
              <span>{label}</span>
            </label>
          ))}

          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.4rem' }}>
            <input
              type="text"
              className="rbs-input"
              placeholder="Compartilhar combinação na comunidade..."
              value={presetTitle}
              onChange={(e) => setPresetTitle(e.target.value)}
            />
            <button
              type="button"
              className="rbs-btn"
              onClick={() => {
                if (!presetTitle.trim()) return;
                apiClient
                  .saveTemplate({
                    name: presetTitle.trim(),
                    description: 'Experimento do Laboratório de Regras',
                    isPublic: true,
                    isLabPreset: true,
                    config: labCfg,
                  })
                  .then((r) => {
                    if (r.ok) {
                      setPresetTitle('');
                      onToast('Experimento publicado para a comunidade!', 'success');
                    }
                  });
              }}
            >
              Compartilhar
            </button>
          </div>

          <button
            type="button"
            className="rbs-btn rbs-btn-primary"
            onClick={() => onLaunchLabRoom(labCfg)}
          >
            Testar Experimento em uma Sala Ao Vivo
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <h3>Experimentos Famosos da Comunidade</h3>
          {LAB_COMMUNITY_PRESETS.map((pr) => (
            <div
              key={pr.id}
              className="rbs-card"
              style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{pr.name}</strong>
                <span className="rbs-badge">{pr.authorHandle}</span>
              </div>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                {pr.tagline}
              </p>
              <button
                type="button"
                className="rbs-btn rbs-btn-sm rbs-btn-secondary"
                onClick={() =>
                  onLaunchLabRoom({
                    ...DEFAULT_ROOM_CONFIG,
                    roomName: pr.name,
                    ...pr.configPatch,
                    lab: {
                      ...DEFAULT_ROOM_CONFIG.lab,
                      ...(pr.configPatch.lab ?? {}),
                    },
                  })
                }
              >
                Abrir Sala com Esta Regra
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * 5. TUTORIAL INTERATIVO (PULÁVEL) & CENTRAL DE AJUDA
 * ==========================================================================*/
export function TutorialModal({
  onClose,
}: {
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  const steps = [
    {
      title: '1. Sua Assinatura Simples (Nome#001)',
      body: 'No Rabiscaria você não perde tempo com senhas ou cadastros longos. Escolha seu nome e número único (como José#001), personalize seu avatar ilustrado e acumule XP, níveis, títulos e conquistas.',
    },
    {
      title: '2. Salas Públicas, Privadas e 9 Modos de Jogo',
      body: 'Entre em uma mesa pública com 1 clique, crie salas privadas com link de convite ou explore modos como Clássico, Equipes (Coral vs Turquesa), Palavra Proibida, Desenho às Cegas, Todos Desenham, Sobrevivência e Telefone sem Fio.',
    },
    {
      title: '3. Quadro de Desenho Profissional',
      body: 'Use lápis, pincéis caligráficos/spray, balde de tinta, formas geométricas, conta-gotas, zoom e paletas personalizadas. Seus traços são transmitidos em tempo real com precisão para computadores, tablets e celulares.',
    },
    {
      title: '4. Validação Exata no Servidor, Replay e Personalização Total',
      body: 'Você deve escrever a palavra exata (ignorando apenas acentos e maiúsculas/minúsculas — ex.: "Pokémon" aceita "pokemon", mas não "pukemon", "pokemons" ou "pikachu"). Ao fim da rodada, assista ao replay acelerado e personalize 6 temas visuais na aba Configurações!',
    },
  ];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 17, 21, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        zIndex: 70,
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="rbs-card"
        style={{
          maxWidth: 600,
          width: '100%',
          padding: '1.4rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="rbs-badge">
            Guia Rápido • Passo {step + 1} de {steps.length}
          </span>
          <button type="button" className="rbs-btn rbs-btn-sm" onClick={onClose}>
            Pular Tutorial
          </button>
        </div>

        <h2>{steps[step].title}</h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          {steps[step].body}
        </p>

        <div
          style={{
            padding: '0.75rem',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-elevated)',
            fontSize: '0.8rem',
          }}
        >
          <strong>Modos disponíveis:</strong>{' '}
          {Object.values(GAME_MODES_INFO)
            .map((m) => m.name)
            .join(' • ')}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
          <button
            type="button"
            className="rbs-btn"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            Anterior
          </button>
          {step < steps.length - 1 ? (
            <button
              type="button"
              className="rbs-btn rbs-btn-primary"
              onClick={() => setStep((s) => s + 1)}
            >
              Próximo
            </button>
          ) : (
            <button type="button" className="rbs-btn rbs-btn-primary" onClick={onClose}>
              Começar a Jogar!
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
