import type {
  ForbiddenRestriction,
  GameMode,
  PlayerPreferences,
  RoomConfig,
  VisualThemeId,
} from './types.js';

export const AVATAR_CATALOG = [
  { id: 'pen-nib', name: 'Pena Nanquim', bg: '#FFE6DC', fg: '#E04F33' },
  { id: 'brush-fox', name: 'Raposa Guache', bg: '#FDE8C8', fg: '#D97706' },
  { id: 'ink-cat', name: 'Gato Esboço', bg: '#E0F2FE', fg: '#0369A1' },
  { id: 'crayon-toucan', name: 'Tucano Pastel', bg: '#DCFCE7', fg: '#15803D' },
  { id: 'capy-artist', name: 'Capivara de Boina', bg: '#F3E8D2', fg: '#78350F' },
  { id: 'origami-bird', name: 'Garça Dobradura', bg: '#FCE7F3', fg: '#BE185D' },
  { id: 'pencil-bot', name: 'Autômato Grafite', bg: '#E5E7EB', fg: '#1F2937' },
  { id: 'palette-frog', name: 'Sapo Aquarela', bg: '#D1FAE5', fg: '#047857' },
  { id: 'chalk-owl', name: 'Coruja Carvão', bg: '#FEF3C7', fg: '#92400E' },
  { id: 'stamp-dog', name: 'Vira-Lata Xilogravura', bg: '#FFEDD5', fg: '#C2410C' },
  { id: 'compass-star', name: 'Estrela Compasso', bg: '#FEF9C3', fg: '#A16207' },
  { id: 'spray-dino', name: 'Dino Estêncil', bg: '#CCFBF1', fg: '#0F766E' },
] as const;

export const PROFILE_FRAMES = [
  { id: 'ink-classic', name: 'Traço Nanquim', unlockLevel: 1, border: '2px solid #18181B' },
  { id: 'vermilion-stamp', name: 'Selo Vermelhão', unlockLevel: 2, border: '3px solid #E04F33' },
  { id: 'gouache-teal', name: 'Moldura Guache', unlockLevel: 4, border: '3px dashed #157A6E' },
  { id: 'golden-ochre', name: 'Folha de Ouro', unlockLevel: 6, border: '3px double #D99B26' },
  { id: 'risograph-duo', name: 'Duotone Risografia', unlockLevel: 8, border: '3px solid #1D4ED8' },
  { id: 'master-atelier', name: 'Grão-Mestre do Ateliê', unlockLevel: 12, border: '4px double #B91C1C' },
] as const;

export const UNLOCKABLE_TITLES = [
  { id: 'novato-do-traco', name: 'Aprendiz do Traço', unlockLevel: 1 },
  { id: 'olho-clinico', name: 'Olho Clínico', unlockLevel: 2 },
  { id: 'cronista-veloz', name: 'Palpiteiro Relâmpago', unlockLevel: 3 },
  { id: 'artista-de-oficina', name: 'Artista de Oficina', unlockLevel: 5 },
  { id: 'arquiteto-do-caos', name: 'Alquimista do Laboratório', unlockLevel: 7 },
  { id: 'mestre-dos-rabiscos', name: 'Mestre dos Rabiscos', unlockLevel: 10 },
  { id: 'lenda-do-nanquim', name: 'Lenda do Nanquim', unlockLevel: 15 },
] as const;

export const ACHIEVEMENTS_CATALOG = [
  {
    id: 'first_draw',
    title: 'Primeiro Desenho',
    description: 'Concluiu seu primeiro turno como desenhista.',
    xpReward: 60,
    medal: 'Nanquim Fresco',
  },
  {
    id: 'first_guess',
    title: 'Primeiro Acerto',
    description: 'Descobriu uma palavra secreta pela primeira vez.',
    xpReward: 60,
    medal: 'Olhar Atento',
  },
  {
    id: 'streak_five',
    title: 'Sequência Implacável',
    description: 'Acertou 5 palavras seguidas sem falhar.',
    xpReward: 150,
    medal: 'Fogo no Lápis',
  },
  {
    id: 'streak_ten',
    title: 'Sequência de Dez Acertos',
    description: 'Alcançou uma sequência histórica de 10 acertos.',
    xpReward: 320,
    medal: 'Oráculo Visual',
  },
  {
    id: 'ten_wins',
    title: 'Dez Vitórias',
    description: 'Venceu 10 partidas multiplayer completas.',
    xpReward: 300,
    medal: 'Coroa de Papel',
  },
  {
    id: 'hundred_guesses',
    title: 'Cem Palavras Acertadas',
    description: 'Acumulou 100 acertos validados pelo servidor.',
    xpReward: 450,
    medal: 'Enciclopédia Viva',
  },
  {
    id: 'perfect_drawing',
    title: 'Desenho Perfeito',
    description: 'Todos os jogadores da sala acertaram o seu desenho.',
    xpReward: 180,
    medal: 'Traço Cristalino',
  },
  {
    id: 'master_scribbler',
    title: 'Mestre do Desenho',
    description: 'Realizou 25 desenhos em partidas online.',
    xpReward: 260,
    medal: 'Pincel Dourado',
  },
  {
    id: 'special_event',
    title: 'Participação Especial',
    description: 'Concluiu o Desafio Diário, Torneio ou partida do Laboratório.',
    xpReward: 140,
    medal: 'Selo de Evento',
  },
] as const;

export const GAME_MODES_INFO: Record<
  GameMode,
  { name: string; shortDesc: string; rules: string; badge: string }
> = {
  classic: {
    name: 'Clássico',
    shortDesc: 'Um jogador desenha enquanto os demais disputam quem acerta mais rápido.',
    rules: 'O desenhista escolhe uma palavra secreta. Os palpites no chat são validados no servidor e pontuam por velocidade.',
    badge: 'Padrão',
  },
  teams: {
    name: 'Modo Equipes',
    shortDesc: 'Duas equipes (Coral vs Turquesa) competem com placar individual e coletivo.',
    rules: 'Os desenhistas se revezam entre as equipes. Acertos somam pontos individuais e abastecem o placar da equipe!',
    badge: '2 Equipes',
  },
  forbidden_word: {
    name: 'Palavra Proibida',
    shortDesc: 'Desenhe sob restrições automáticas de ferramentas, formas ou cores.',
    rules: 'O servidor bloqueia automaticamente ferramentas ou cores proibidas na rodada (ex.: sem preto, sem balde, apenas 3 cores).',
    badge: 'Restrição',
  },
  lightning: {
    name: 'Desafio Relâmpago',
    shortDesc: 'Rodadas curtas de alta adrenalina com multiplicador 1.5x de velocidade.',
    rules: 'Tempo reduzido para 35s por rodada e bônus ampliado para quem acertar nos primeiros segundos.',
    badge: 'Veloz',
  },
  blind: {
    name: 'Desenho às Cegas',
    shortDesc: 'O desenhista não vê os próprios traços enquanto desenha!',
    rules: 'Apenas o cursor aparece para o desenhista durante a rodada; os outros jogadores veem tudo em tempo real.',
    badge: 'Hardcore',
  },
  all_draw: {
    name: 'Todos Desenham',
    shortDesc: 'Todos recebem a mesma palavra, desenham juntos e votam na melhor obra.',
    rules: 'Cada jogador desenha simultaneamente em seu quadro. Ao fim do tempo, a sala vota nos melhores desenhos.',
    badge: 'Simultâneo',
  },
  survival: {
    name: 'Sobrevivência',
    shortDesc: 'A dificuldade sobe a cada rodada: Fácil → Médio → Difícil → Extremo.',
    rules: 'A 1ª rodada é aquecimento. A partir da 2ª, quem não acertar é eliminado e só assiste. Se ninguém acertar, ninguém cai. Quando restam dois, cada um desenha uma vez no duelo final e vence quem tiver mais pontos. Precisa de 3 ou mais jogadores para haver eliminação.',
    badge: 'Progressivo',
  },
  telephone: {
    name: 'Telefone sem Fio',
    shortDesc: 'Todos jogam ao mesmo tempo: desenhe, passe adiante e veja a frase se transformar.',
    rules: 'Cada jogador desenha uma palavra secreta e passa adiante. O próximo descreve só o que viu, o seguinte desenha essa descrição, e assim por diante. No fim, as correntes são reveladas e votadas. Melhor com 4 ou mais.',
    badge: 'Criativo',
  },
  interpretation: {
    name: 'Desafio de Interpretação',
    shortDesc: 'Descreva o que o desenho representa e dispute votos da sala.',
    rules: 'Em vez de corrida única, os jogadores enviam interpretações secretas para o desenho e votam na melhor leitura.',
    badge: 'Votação',
  },
};

export const FORBIDDEN_RESTRICTIONS_INFO: Record<
  ForbiddenRestriction,
  { label: string; description: string }
> = {
  no_black: { label: 'Sem Cor Preta', description: 'Tons escuros/pretos ficam bloqueados na paleta.' },
  no_fill: { label: 'Sem Preenchimento', description: 'O balde de tinta fica desativado nesta rodada.' },
  no_shapes: { label: 'Sem Formas Geométricas', description: 'Retângulos e círculos não podem ser usados.' },
  three_colors: { label: 'Apenas 3 Cores', description: 'Somente um trio sorteado de cores fica liberado.' },
  no_lines: { label: 'Sem Linhas Retas', description: 'A régua de linha reta fica bloqueada.' },
  no_eraser: { label: 'Sem Borracha', description: 'Cada traço é definitivo: borracha e limpar desativados.' },
  warm_only: { label: 'Somente Cores Quentes', description: 'Apenas vermelhos, laranjas, amarelos e marrons.' },
};

export const DEFAULT_PALETTE = [
  '#18181B',
  '#52525B',
  '#A1A1AA',
  '#FFFFFF',
  '#E11D48',
  '#E04F33',
  '#F97316',
  '#F59E0B',
  '#EAB308',
  '#65A30D',
  '#16A34A',
  '#157A6E',
  '#0891B2',
  '#2563EB',
  '#1D4ED8',
  '#9333EA',
  '#DB2777',
  '#78350F',
  '#B45309',
  '#FDE68A',
];

export const VISUAL_THEMES_META: Array<{
  id: VisualThemeId;
  name: string;
  tagline: string;
  previewColors: [string, string, string];
}> = [
  {
    id: 'classico',
    name: 'Clássico Ateliê',
    tagline: 'Papel velino quente, bordas nanquim 2px e selos vermelhão.',
    previewColors: ['#F7F3EA', '#18181B', '#E04F33'],
  },
  {
    id: 'retro',
    name: 'Retrô 90s',
    tagline: 'Teclas chanfradas, tipografia monoespaçada e contraste âmbar/ciano.',
    previewColors: ['#1E222A', '#F59E0B', '#22D3EE'],
  },
  {
    id: 'minimalista',
    name: 'Minimalista Suíço',
    tagline: 'Grade editorial limpa, linhas finas de 1px e zero sombras.',
    previewColors: ['#FAFAFA', '#111111', '#FF3B00'],
  },
  {
    id: 'colorido',
    name: 'Colorido Risografia',
    tagline: 'Impressão vibrante em azul cobalto, manga, melancia e menta.',
    previewColors: ['#FFFDF6', '#1D4ED8', '#E11D48'],
  },
  {
    id: 'noturno',
    name: 'Noturno Nanquim',
    tagline: 'Ardósia escura confortável aos olhos com luz âmbar de prancheta.',
    previewColors: ['#121417', '#F3EFE6', '#F59E0B'],
  },
  {
    id: 'papel',
    name: 'Papel & Lápis',
    tagline: 'Caderno kraft texturizado, margem vermelha e traço grafite.',
    previewColors: ['#EFE8D8', '#2C2A28', '#C83E37'],
  },
];

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  roomName: 'Mesa de Rabiscos',
  isPublic: true,
  minPlayers: 2,
  maxPlayers: 10,
  totalRounds: 4,
  wordChoicesCount: 3,
  roundDurationSec: 75,
  intermissionSec: 6,
  allowJoinInProgress: true,
  allowSpectators: true,
  requireReadyToStart: false,
  autoStartWhenReady: false,
  inactivityLimitSec: 240,

  mode: 'classic',
  enableModeRotation: false,
  rotationModes: ['classic', 'forbidden_word', 'lightning'],
  allowThemeVoting: true,
  allowModeVoting: false,
  teamAssignment: 'auto',
  roundsPerTeam: 2,
  forbiddenMode: 'random',
  forbiddenRestrictions: ['no_black', 'no_fill'],

  drawTimeOverrideSec: null,
  allowEraser: true,
  allowFill: true,
  allowBrushSizes: true,
  allowCustomColors: true,
  allowUndoRedo: true,
  allowClearCanvas: true,
  allowShapesAndLines: true,
  allowDrawerHints: true,

  allowHints: true,
  maxHintsPerWord: 2,
  hintIntervalSec: 22,
  showWordLength: true,
  revealLettersGradually: true,
  unlimitedAttempts: true,
  maxAttemptsPerRound: 8,
  wrongGuessPenalty: 0,

  baseGuessPoints: 100,
  speedBonusMax: 60,
  drawerPointsPerHit: 35,
  streakBonusPoints: 15,
  inappropriatePenalty: 20,
  scoringRule: 'all_guessers',

  categories: ['Misturado'],
  difficulty: 'random',
  customPackCodes: [],
  inlineCustomWords: [],

  lab: {
    enabled: false,
    threeColorsOnly: false,
    randomBrushSize: false,
    tinyTimer: false,
    noEraser: false,
    randomRestrictionsEachRound: false,
    extremeWordsOnly: false,
    dualCategoryMix: false,
    mirrorHorizontal: false,
  },
};

export const DEFAULT_PREFERENCES: PlayerPreferences = {
  colorScheme: 'light',
  visualTheme: 'classico',
  accentColor: '#E04F33',
  uiScale: 1,
  fontSizeScale: 1,
  buttonStyle: 'tactile',
  animationsEnabled: true,
  reducedEffects: false,
  backgroundPattern: 'dots',
  canvasPaperTone: 'white',

  musicEnabled: false,
  sfxEnabled: true,
  masterVolume: 0.75,
  sfxVolume: 0.8,
  muteNotifications: false,
  hitSoundEnabled: true,
  joinLeaveSoundEnabled: true,
  timerSoundEnabled: true,

  showSystemMessages: true,
  chatDensity: 'comfortable',
  canvasSizePreset: 'balanced',
  customPalettes: [
    {
      id: 'risografia-tropical',
      name: 'Risografia Tropical',
      colors: ['#18181B', '#E04F33', '#157A6E', '#F59E0B', '#1D4ED8', '#FFFDF7'],
    },
  ],
  favoriteRoomCodes: [],
  favoritePackCodes: [],
  tutorialCompleted: false,
  shortcuts: {
    pencil: 'p',
    brush: 'b',
    eraser: 'e',
    fill: 'g',
    line: 'l',
    rect: 'r',
    circle: 'c',
    eyedropper: 'i',
    undo: 'z',
    redo: 'y',
    center: '0',
  },

  highContrast: false,
  colorblindMode: 'none',
  keyboardNavigationHints: false,
  dyslexiaFriendlySpacing: false,
};

export const LAB_COMMUNITY_PRESETS: Array<{
  id: string;
  name: string;
  tagline: string;
  authorHandle: string;
  configPatch: Partial<RoomConfig>;
}> = [
  {
    id: 'caos-3-cores-25s',
    name: 'Tripla Tinta em 25 Segundos',
    tagline: 'Apenas 3 cores sorteadas, sem borracha e cronômetro frenético de 25s.',
    authorHandle: 'Oficina#001',
    configPatch: {
      mode: 'forbidden_word',
      roundDurationSec: 25,
      allowEraser: false,
      lab: {
        ...DEFAULT_ROOM_CONFIG.lab,
        enabled: true,
        threeColorsOnly: true,
        tinyTimer: true,
        noEraser: true,
      },
    },
  },
  {
    id: 'pincel-instavel-extremo',
    name: 'Pincel Rebelde Extremo',
    tagline: 'A espessura do traço oscila sozinha e só caem palavras extremas.',
    authorHandle: 'Alquimista#042',
    configPatch: {
      difficulty: 'extreme',
      lab: {
        ...DEFAULT_ROOM_CONFIG.lab,
        enabled: true,
        randomBrushSize: true,
        extremeWordsOnly: true,
      },
    },
  },
  {
    id: 'espelho-as-cegas',
    name: 'Espelho às Cegas',
    tagline: 'Modo Desenho às Cegas combinado com inversão horizontal dos traços.',
    authorHandle: 'Nanquim#007',
    configPatch: {
      mode: 'blind',
      roundDurationSec: 55,
      lab: {
        ...DEFAULT_ROOM_CONFIG.lab,
        enabled: true,
        mirrorHorizontal: true,
      },
    },
  },
  {
    id: 'fusao-dupla-roleta',
    name: 'Roleta Dupla de Temas',
    tagline: 'Mistura duas categorias aleatórias e sorteia novas proibições a cada turno.',
    authorHandle: 'Curadoria#010',
    configPatch: {
      enableModeRotation: true,
      rotationModes: ['classic', 'forbidden_word', 'lightning', 'blind'],
      lab: {
        ...DEFAULT_ROOM_CONFIG.lab,
        enabled: true,
        randomRestrictionsEachRound: true,
        dualCategoryMix: true,
      },
    },
  },
];
