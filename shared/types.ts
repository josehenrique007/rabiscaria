export type Difficulty = 'easy' | 'medium' | 'hard' | 'extreme' | 'random';

export type GameMode =
  | 'classic'
  | 'teams'
  | 'forbidden_word'
  | 'lightning'
  | 'blind'
  | 'all_draw'
  | 'survival'
  | 'telephone'
  | 'interpretation';

export type DrawingTool =
  | 'pencil'
  | 'brush_round'
  | 'brush_marker'
  | 'brush_calligraphy'
  | 'brush_spray'
  | 'eraser'
  | 'area_eraser'
  | 'fill'
  | 'line'
  | 'rect'
  | 'circle'
  | 'eyedropper'
  | 'pan';

export type ForbiddenRestriction =
  | 'no_black'
  | 'no_fill'
  | 'no_shapes'
  | 'three_colors'
  | 'no_lines'
  | 'no_eraser'
  | 'warm_only';

export type RoomRole = 'admin' | 'moderator' | 'player' | 'spectator';
export type TeamId = 'coral' | 'turquesa';

export type RoomStatus =
  | 'lobby'
  | 'choosing_word'
  | 'drawing'
  | 'voting'
  | 'round_end'
  | 'match_end';

export type VoteCategory = 'funny' | 'pretty' | 'creative' | 'hard' | 'best';

export interface WordEntry {
  term: string;
  category: string;
  difficulty: Exclude<Difficulty, 'random'>;
  synonyms?: string[];
  hints?: string[];
  rare?: boolean;
}

export interface WordPackDTO {
  id: string;
  code: string;
  title: string;
  description: string;
  categoryName: string;
  difficulty: string;
  isPublic: boolean;
  status: 'approved' | 'flagged' | 'hidden';
  reportsCount: number;
  upvotes: number;
  words: WordEntry[];
  authorHandle: string;
  createdAt: string;
}

export interface LabMutators {
  enabled: boolean;
  threeColorsOnly: boolean;
  randomBrushSize: boolean;
  tinyTimer: boolean;
  noEraser: boolean;
  randomRestrictionsEachRound: boolean;
  extremeWordsOnly: boolean;
  dualCategoryMix: boolean;
  mirrorHorizontal: boolean;
}

export interface RoomConfig {
  // Gerais
  roomName: string;
  isPublic: boolean;
  minPlayers: number;
  maxPlayers: number;
  totalRounds: number;
  wordChoicesCount: number;
  roundDurationSec: number;
  intermissionSec: number;
  allowJoinInProgress: boolean;
  allowSpectators: boolean;
  requireReadyToStart: boolean;
  autoStartWhenReady: boolean;
  inactivityLimitSec: number;

  // Modos & Equipes & Restrições
  mode: GameMode;
  enableModeRotation: boolean;
  rotationModes: GameMode[];
  allowThemeVoting: boolean;
  allowModeVoting: boolean;
  teamAssignment: 'auto' | 'manual';
  roundsPerTeam: number;
  forbiddenMode: 'random' | 'custom';
  forbiddenRestrictions: ForbiddenRestriction[];

  // Desenho
  drawTimeOverrideSec: number | null;
  allowEraser: boolean;
  allowFill: boolean;
  allowBrushSizes: boolean;
  allowCustomColors: boolean;
  allowUndoRedo: boolean;
  allowClearCanvas: boolean;
  allowShapesAndLines: boolean;
  allowDrawerHints: boolean;

  // Adivinhação
  allowHints: boolean;
  maxHintsPerWord: number;
  hintIntervalSec: number;
  showWordLength: boolean;
  revealLettersGradually: boolean;
  unlimitedAttempts: boolean;
  maxAttemptsPerRound: number;
  wrongGuessPenalty: number;

  // Pontuação
  baseGuessPoints: number;
  speedBonusMax: number;
  drawerPointsPerHit: number;
  streakBonusPoints: number;
  inappropriatePenalty: number;
  scoringRule: 'all_guessers' | 'first_only';

  // Categorias & Pacotes
  categories: string[];
  difficulty: Difficulty;
  customPackCodes: string[];
  inlineCustomWords: WordEntry[];

  // Laboratório de Regras
  lab: LabMutators;
}

export interface Point2D {
  x: number; // Normalized 0..1000
  y: number; // Normalized 0..1000
}

export interface StrokeEvent {
  id: string;
  authorHandle: string;
  tool: Exclude<DrawingTool, 'eyedropper' | 'pan'>;
  color: string;
  size: number;
  opacity: number;
  points: Point2D[];
  endPoint?: Point2D;
  timestampOffsetMs: number;
  randomSeed?: number;
}

export interface PlayerProfileDTO {
  id: string;
  displayName: string;
  tag: string;
  fullHandle: string;
  avatarId: string;
  frameId: string;
  titleId: string;
  xp: number;
  level: number;
  xpForCurrentLevel: number;
  xpForNextLevel: number;
  totalScore: number;
  weeklyScore: number;
  monthlyScore: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  wordsGuessed: number;
  drawingsMade: number;
  bestStreak: number;
  avgGuessTimeMs: number;
  unlockedFrames: string[];
  unlockedTitles: string[];
  achievements: string[];
  medals: string[];
  recentPlayers: string[];
  blockedHandles: string[];
  mutedHandles: string[];
  dailyCompletions: string[];
  warningsCount: number;
  matchHistory?: MatchSummaryDTO[];
}

export interface MatchSummaryDTO {
  id: string;
  roomCode: string;
  roomName: string;
  mode: GameMode;
  roundsPlayed: number;
  winnerHandle?: string | null;
  teamWinner?: TeamId | null;
  createdAt: string;
  myScore?: number;
  myPlacement?: number;
}

export interface RoomParticipant {
  handle: string;
  displayName: string;
  tag: string;
  avatarId: string;
  frameId: string;
  titleId: string;
  level: number;
  role: RoomRole;
  team?: TeamId;
  isReady: boolean;
  isConnected: boolean;
  score: number;
  roundScore: number;
  wordsGuessedInMatch: number;
  drawingsMadeInMatch: number;
  currentStreak: number;
  bestMatchStreak: number;
  hasGuessedCurrentRound: boolean;
  attemptsThisRound: number;
  isMutedInRoom: boolean;
  eliminatedInSurvival?: boolean;
  /** Rodada em que caiu na Sobrevivência (0 = entrou com a disputa em andamento). */
  eliminatedAtRound?: number;
}

export interface ChatMessage {
  id: string;
  type: 'chat' | 'guess_correct' | 'close_guess' | 'system' | 'moderation' | 'event';
  senderHandle?: string;
  senderAvatar?: string;
  text: string;
  pointsAwarded?: number;
  timestamp: number;
}

export interface RoundDrawingSubmission {
  id: string;
  authorHandle: string;
  authorAvatar: string;
  word: string;
  category: string;
  strokes: StrokeEvent[];
  interpretationText?: string;
  votes: Record<VoteCategory, number>;
}

export type TelephoneStepKind = 'drawing' | 'guess';

/** Tarefa privada enviada só ao jogador da vez em cada corrente. */
export interface TelephoneTaskDTO {
  stepIndex: number;
  totalSteps: number;
  kind: TelephoneStepKind;
  /** Texto a desenhar (só em etapas de desenho). */
  promptText?: string;
  /** Desenho a descrever (só em etapas de texto). */
  strokes?: StrokeEvent[];
  submitted: boolean;
}

/** Corrente revelada ao fim da rodada; as etapas apontam para submissionsForVoting. */
export interface TelephoneChainDTO {
  id: string;
  ownerHandle: string;
  originalWord: string;
  steps: Array<{
    submissionId: string | null;
    authorHandle: string;
    kind: TelephoneStepKind;
    skipped: boolean;
  }>;
}

export interface PublicRoomSummary {
  code: string;
  name: string;
  hostHandle: string;
  mode: GameMode;
  status: RoomStatus;
  playerCount: number;
  spectatorCount: number;
  maxPlayers: number;
  currentRound: number;
  totalRounds: number;
  categories: string[];
  difficulty: Difficulty;
  isPublic: boolean;
  allowJoinInProgress: boolean;
  allowSpectators: boolean;
  isEventRoom?: boolean;
  eventTitle?: string;
}

export interface ActiveRoundPublicState {
  roundNumber: number;
  totalRounds: number;
  mode: GameMode;
  drawerHandle: string | null;
  activeTeam?: TeamId;
  category: string;
  difficulty: Exclude<Difficulty, 'random'>;
  maskedWord: string; // e.g., "_ _ _   _ _"
  wordLengths: number[]; // e.g., [3, 2]
  hints: string[];
  activeRestrictions: ForbiddenRestriction[];
  allowedThreeColors?: string[];
  startedAt: number;
  endsAt: number;
  serverNow: number;
  submissionsForVoting: RoundDrawingSubmission[];
  telephoneStepIndex?: number;
  telephoneTotalSteps?: number;
  telephoneStepKind?: TelephoneStepKind;
  telephoneChains?: TelephoneChainDTO[];
  nextThemeOptions?: string[];
  nextModeOptions?: GameMode[];
  themeVotes?: Record<string, number>;
  modeVotes?: Record<string, number>;
  revealedWordAtEnd?: string;
}

export interface RoomStateDTO {
  code: string;
  config: RoomConfig;
  status: RoomStatus;
  hostHandle: string;
  participants: RoomParticipant[];
  teamScores: Record<TeamId, number>;
  messages: ChatMessage[];
  round: ActiveRoundPublicState | null;
  strokes: StrokeEvent[];
  voteKick?: {
    targetHandle: string;
    votesYes: string[];
    needed: number;
  } | null;
  adminLogs: string[];
}

export interface RoomTemplateDTO {
  id: string;
  code: string;
  name: string;
  description: string;
  isPublic: boolean;
  isLabPreset: boolean;
  upvotes: number;
  config: RoomConfig;
  authorHandle: string;
  createdAt: string;
}

export interface LiveEventDTO {
  id: string;
  kind: 'daily_challenge' | 'word_of_the_day' | 'weekly_tournament' | 'seasonal_event' | 'team_clash';
  title: string;
  subtitle: string;
  description: string;
  rewardXp: number;
  rewardCosmetic?: string;
  startsAt: string;
  endsAt: string;
  presetConfig?: Partial<RoomConfig>;
  wordOfTheDayHint?: string;
  wordOfTheDayLength?: number;
}

export interface SocialOverviewDTO {
  friends: Array<{
    handle: string;
    avatarId: string;
    frameId: string;
    level: number;
    isOnline: boolean;
    currentRoomCode?: string | null;
  }>;
  incomingRequests: Array<{ id: string; handle: string; avatarId: string; createdAt: string }>;
  outgoingRequests: Array<{ id: string; handle: string; createdAt: string }>;
  groups: Array<{
    id: string;
    name: string;
    ownerHandle: string;
    memberHandles: string[];
    inviteCode: string;
  }>;
  recentPlayers: string[];
  blockedHandles: string[];
  mutedHandles: string[];
}

export type VisualThemeId =
  | 'classico'
  | 'retro'
  | 'minimalista'
  | 'colorido'
  | 'noturno'
  | 'papel';

export interface PlayerPreferences {
  // Aparência & Temas
  colorScheme: 'light' | 'dark' | 'auto';
  visualTheme: VisualThemeId;
  accentColor: string;
  uiScale: number; // 0.9 .. 1.15
  fontSizeScale: number; // 0.9 .. 1.2
  buttonStyle: 'tactile' | 'flat' | 'pill';
  animationsEnabled: boolean;
  reducedEffects: boolean;
  backgroundPattern: 'dots' | 'clean' | 'paper' | 'diagonal';
  canvasPaperTone: 'white' | 'cream' | 'craft' | 'blueprint';

  // Áudio
  musicEnabled: boolean;
  sfxEnabled: boolean;
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muteNotifications: boolean;
  hitSoundEnabled: boolean;
  joinLeaveSoundEnabled: boolean;
  timerSoundEnabled: boolean;

  // Jogabilidade
  showSystemMessages: boolean;
  chatDensity: 'comfortable' | 'compact';
  canvasSizePreset: 'balanced' | 'wide' | 'compact';
  customPalettes: Array<{ id: string; name: string; colors: string[] }>;
  favoriteRoomCodes: string[];
  favoritePackCodes: string[];
  tutorialCompleted: boolean;
  shortcuts: {
    pencil: string;
    brush: string;
    eraser: string;
    fill: string;
    line: string;
    rect: string;
    circle: string;
    eyedropper: string;
    undo: string;
    redo: string;
    center: string;
  };

  // Privacidade & Acessibilidade
  highContrast: boolean;
  colorblindMode: 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';
  keyboardNavigationHints: boolean;
  dyslexiaFriendlySpacing: boolean;
}
