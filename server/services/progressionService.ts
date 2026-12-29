import {
  ACHIEVEMENTS_CATALOG,
  PROFILE_FRAMES,
  UNLOCKABLE_TITLES,
} from '../../shared/constants.js';

export function calculateLevelFromXp(xp: number): {
  level: number;
  xpForCurrentLevel: number;
  xpForNextLevel: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safeXp / 110)) + 1;
  const xpForCurrentLevel = Math.pow(level - 1, 2) * 110;
  const xpForNextLevel = Math.pow(level, 2) * 110;
  return { level, xpForCurrentLevel, xpForNextLevel };
}

export interface ProgressionInput {
  xp: number;
  matchesPlayed: number;
  wins: number;
  wordsGuessed: number;
  drawingsMade: number;
  bestStreak: number;
  hadPerfectDrawing?: boolean;
  isSpecialEvent?: boolean;
  unlockedFrames: string[];
  unlockedTitles: string[];
  achievements: string[];
  medals: string[];
}

export function evaluateProgression(input: ProgressionInput): {
  xp: number;
  level: number;
  xpForCurrentLevel: number;
  xpForNextLevel: number;
  unlockedFrames: string[];
  unlockedTitles: string[];
  achievements: string[];
  medals: string[];
  newlyUnlockedAchievements: string[];
} {
  let totalXp = input.xp;
  const achievements = new Set(input.achievements);
  const medals = new Set(input.medals);
  const newlyUnlockedAchievements: string[] = [];

  const checks: Record<string, boolean> = {
    first_draw: input.drawingsMade >= 1,
    first_guess: input.wordsGuessed >= 1,
    streak_five: input.bestStreak >= 5,
    streak_ten: input.bestStreak >= 10,
    ten_wins: input.wins >= 10,
    hundred_guesses: input.wordsGuessed >= 100,
    perfect_drawing: Boolean(input.hadPerfectDrawing),
    master_scribbler: input.drawingsMade >= 25,
    special_event: Boolean(input.isSpecialEvent),
  };

  for (const item of ACHIEVEMENTS_CATALOG) {
    if (checks[item.id] && !achievements.has(item.id)) {
      achievements.add(item.id);
      medals.add(item.medal);
      totalXp += item.xpReward;
      newlyUnlockedAchievements.push(item.id);
    }
  }

  const levelData = calculateLevelFromXp(totalXp);
  const frames = new Set(input.unlockedFrames);
  const titles = new Set(input.unlockedTitles);

  for (const frame of PROFILE_FRAMES) {
    if (levelData.level >= frame.unlockLevel) {
      frames.add(frame.id);
    }
  }
  for (const title of UNLOCKABLE_TITLES) {
    if (levelData.level >= title.unlockLevel) {
      titles.add(title.id);
    }
  }

  return {
    xp: totalXp,
    ...levelData,
    unlockedFrames: [...frames],
    unlockedTitles: [...titles],
    achievements: [...achievements],
    medals: [...medals],
    newlyUnlockedAchievements,
  };
}
