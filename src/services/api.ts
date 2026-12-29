import type {
  GalleryDrawingDTO,
  LiveEventDTO,
  PlayerProfileDTO,
  PublicRoomSummary,
  RoomConfig,
  RoomTemplateDTO,
  SocialOverviewDTO,
  VoteCategory,
  WordEntry,
  WordPackDTO,
} from '../../shared/types.js';

const TOKEN_STORAGE_KEY = 'rabiscaria_guest_token_v1';

export function getStoredGuestToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredGuestToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredGuestToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, {
    ...init,
    headers,
  });
  const data = (await res.json()) as T;
  return data;
}

export const apiClient = {
  checkHandle(name: string, tag: string) {
    const qs = new URLSearchParams({ name, tag }).toString();
    return requestJson<{
      available: boolean;
      formattedHandle?: string;
      suggestedTag?: string;
      error?: string;
    }>(`/api/auth/check?${qs}`);
  },

  registerOrUpdateGuest(payload: {
    displayName: string;
    tag: string;
    avatarId?: string;
    frameId?: string;
    titleId?: string;
  }) {
    return requestJson<{
      ok: boolean;
      token?: string;
      profile?: PlayerProfileDTO;
      error?: string;
      suggestedTag?: string;
    }>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMe() {
    return requestJson<{ ok: boolean; profile?: PlayerProfileDTO }>('/api/auth/me');
  },

  getPublicProfile(handle: string) {
    return requestJson<{
      ok: boolean;
      profile?: PlayerProfileDTO;
      isOnline?: boolean;
      currentRoomCode?: string | null;
    }>(`/api/profile/${encodeURIComponent(handle)}`);
  },

  listPublicRooms() {
    return requestJson<{ ok: boolean; rooms: PublicRoomSummary[] }>('/api/rooms');
  },

  getRankings(period: 'weekly' | 'monthly' | 'alltime') {
    return requestJson<{
      ok: boolean;
      rankings: Array<{
        handle: string;
        avatarId: string;
        frameId: string;
        titleId: string;
        level: number;
        score: number;
        wins: number;
        wordsGuessed: number;
      }>;
    }>(`/api/rankings?period=${period}`);
  },

  getEvents() {
    return requestJson<{ ok: boolean; events: LiveEventDTO[] }>('/api/events');
  },

  attemptWordOfTheDay(guess: string) {
    return requestJson<{
      ok: boolean;
      correct: boolean;
      close?: boolean;
      word?: string;
      alreadyClaimed?: boolean;
      xpAwarded?: number;
      message?: string;
      profile?: PlayerProfileDTO;
    }>('/api/events/word-of-the-day', {
      method: 'POST',
      body: JSON.stringify({ guess }),
    });
  },

  getWordPacks() {
    return requestJson<{ ok: boolean; packs: WordPackDTO[] }>('/api/word-packs');
  },

  saveWordPack(payload: {
    id?: string;
    title: string;
    description: string;
    categoryName: string;
    difficulty: string;
    isPublic: boolean;
    words: WordEntry[];
  }) {
    return requestJson<{ ok: boolean; pack?: WordPackDTO; error?: string }>('/api/word-packs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  upvoteWordPack(id: string) {
    return requestJson<{ ok: boolean }>(`/api/word-packs/${id}/upvote`, { method: 'POST' });
  },

  deleteWordPack(id: string) {
    return requestJson<{ ok: boolean }>(`/api/word-packs/${id}`, { method: 'DELETE' });
  },

  getTemplates() {
    return requestJson<{ ok: boolean; templates: RoomTemplateDTO[] }>('/api/templates');
  },

  saveTemplate(payload: {
    name: string;
    description: string;
    isPublic: boolean;
    isLabPreset: boolean;
    config: RoomConfig;
  }) {
    return requestJson<{ ok: boolean; template?: RoomTemplateDTO; error?: string }>(
      '/api/templates',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getGallery() {
    return requestJson<{ ok: boolean; drawings: GalleryDrawingDTO[] }>('/api/gallery');
  },

  voteGallery(id: string, category: VoteCategory) {
    return requestJson<{ ok: boolean; drawing?: GalleryDrawingDTO }>(`/api/gallery/${id}/vote`, {
      method: 'POST',
      body: JSON.stringify({ category }),
    });
  },

  getSocial() {
    return requestJson<{ ok: boolean; social?: SocialOverviewDTO }>('/api/social');
  },

  sendFriendRequest(targetHandle: string) {
    return requestJson<{ ok: boolean; error?: string }>('/api/social/friends/request', {
      method: 'POST',
      body: JSON.stringify({ targetHandle }),
    });
  },

  respondFriendRequest(requestId: string, accept: boolean) {
    return requestJson<{ ok: boolean }>('/api/social/friends/respond', {
      method: 'POST',
      body: JSON.stringify({ requestId, accept }),
    });
  },

  manageGroup(payload: { name?: string; inviteCode?: string }) {
    return requestJson<{ ok: boolean; error?: string }>('/api/social/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  togglePrivacy(targetHandle: string, kind: 'block' | 'mute') {
    return requestJson<{ ok: boolean; blockedHandles: string[]; mutedHandles: string[] }>(
      '/api/social/privacy',
      {
        method: 'POST',
        body: JSON.stringify({ targetHandle, kind }),
      }
    );
  },

  reportModeration(payload: {
    targetType: 'player' | 'message' | 'word_pack' | 'word';
    targetId: string;
    reason: string;
    roomCode?: string;
    details?: string;
  }) {
    return requestJson<{ ok: boolean }>('/api/moderation/report', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
