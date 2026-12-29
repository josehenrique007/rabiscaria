import { useEffect, useState } from 'react';
import type { PlayerPreferences } from '../../shared/types.js';
import { DEFAULT_PREFERENCES } from '../../shared/constants.js';

const STORAGE_KEY = 'rabiscaria_preferences_v1';

export function loadPreferences(): PlayerPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<PlayerPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      shortcuts: {
        ...DEFAULT_PREFERENCES.shortcuts,
        ...(parsed.shortcuts ?? {}),
      },
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function applyPreferencesToDOM(prefs: PlayerPreferences): void {
  const root = document.documentElement;
  const body = document.body;

  let resolvedScheme = prefs.colorScheme;
  if (resolvedScheme === 'auto') {
    resolvedScheme = window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  root.dataset.visualTheme = prefs.visualTheme;
  root.dataset.colorScheme = resolvedScheme;
  root.dataset.buttonStyle = prefs.buttonStyle;
  root.dataset.animations = String(prefs.animationsEnabled);
  root.dataset.reducedEffects = String(prefs.reducedEffects);
  root.dataset.highContrast = String(prefs.highContrast);
  root.dataset.dyslexiaSpacing = String(prefs.dyslexiaFriendlySpacing);
  root.dataset.colorblind = prefs.colorblindMode;
  root.dataset.canvasTone = prefs.canvasPaperTone;

  root.style.setProperty('--ui-scale', String(prefs.uiScale));
  root.style.setProperty('--font-scale', String(prefs.fontSizeScale));
  if (prefs.accentColor) {
    root.style.setProperty('--accent', prefs.accentColor);
  }

  if (body) {
    body.dataset.bgPattern = prefs.backgroundPattern;
  }
}

export function usePreferences() {
  const [prefs, setPrefs] = useState<PlayerPreferences>(() => loadPreferences());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore quota errors
    }
    applyPreferencesToDOM(prefs);
  }, [prefs]);

  const updatePrefs = (patch: Partial<PlayerPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  };

  const resetPrefs = () => {
    setPrefs(DEFAULT_PREFERENCES);
  };

  return { prefs, updatePrefs, resetPrefs };
}
