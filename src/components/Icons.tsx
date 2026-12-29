import React from 'react';
import { AVATAR_CATALOG, PROFILE_FRAMES } from '../../shared/constants.js';

export function RabiscariaLogo({ size = 38 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="14"
        fill="var(--bg-surface)"
        stroke="var(--border-color)"
        strokeWidth="4"
      />
      <path
        d="M14 48C21 44 27 48 35 45C43 42 47 36 51 39"
        stroke="var(--secondary)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M17 44L23 24L43 11L52 20L39 40L17 44Z"
        fill="var(--accent)"
        stroke="var(--border-color)"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path
        d="M17 44L27 34"
        stroke="var(--border-color)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="28" cy="33" r="2.8" fill="var(--bg-surface)" stroke="var(--border-color)" strokeWidth="2" />
    </svg>
  );
}

export function PlayerAvatar({
  avatarId,
  frameId = 'ink-classic',
  size = 42,
}: {
  avatarId: string;
  frameId?: string;
  size?: number;
}) {
  const meta = AVATAR_CATALOG.find((a) => a.id === avatarId) ?? AVATAR_CATALOG[0];
  const frame = PROFILE_FRAMES.find((f) => f.id === frameId) ?? PROFILE_FRAMES[0];

  const renderGlyph = () => {
    switch (meta.id) {
      case 'brush-fox':
        return (
          <>
            <path d="M12 16L20 26L28 20L36 26L44 16L40 42H16L12 16Z" fill={meta.fg} stroke="#18181B" strokeWidth="2.5" />
            <circle cx="23" cy="31" r="2.2" fill="#18181B" />
            <circle cx="33" cy="31" r="2.2" fill="#18181B" />
            <circle cx="28" cy="36" r="2.5" fill="#FFFFFF" />
          </>
        );
      case 'ink-cat':
        return (
          <>
            <path d="M15 15L22 23H34L41 15V40C41 43 37 45 28 45C19 45 15 43 15 40V15Z" fill={meta.fg} stroke="#18181B" strokeWidth="2.5" />
            <circle cx="23" cy="31" r="2.3" fill="#FFFFFF" />
            <circle cx="33" cy="31" r="2.3" fill="#FFFFFF" />
            <path d="M25 37Q28 40 31 37" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          </>
        );
      case 'crayon-toucan':
        return (
          <>
            <circle cx="23" cy="30" r="11" fill="#18181B" />
            <path d="M24 22C36 21 44 25 45 32C37 35 30 35 24 33V22Z" fill="#F59E0B" stroke="#18181B" strokeWidth="2.3" />
            <circle cx="21" cy="27" r="2.5" fill="#FFFFFF" />
          </>
        );
      case 'capy-artist':
        return (
          <>
            <rect x="14" y="22" width="28" height="20" rx="9" fill={meta.fg} stroke="#18181B" strokeWidth="2.5" />
            <path d="M15 22C18 15 36 14 41 21Z" fill="#E04F33" stroke="#18181B" strokeWidth="2.2" />
            <circle cx="23" cy="30" r="2" fill="#18181B" />
            <circle cx="35" cy="30" r="2" fill="#18181B" />
          </>
        );
      case 'origami-bird':
        return (
          <path
            d="M12 34L26 15L35 27L46 21L37 39L19 41L12 34Z"
            fill={meta.fg}
            stroke="#18181B"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        );
      case 'pencil-bot':
        return (
          <>
            <rect x="15" y="18" width="26" height="24" rx="5" fill={meta.fg} stroke="#18181B" strokeWidth="2.5" />
            <line x1="28" y1="11" x2="28" y2="18" stroke="#18181B" strokeWidth="2.5" />
            <circle cx="28" cy="11" r="2.5" fill="#E04F33" />
            <rect x="20" y="25" width="5" height="5" rx="1" fill="#22D3EE" />
            <rect x="31" y="25" width="5" height="5" rx="1" fill="#22D3EE" />
            <line x1="21" y1="36" x2="35" y2="36" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
          </>
        );
      case 'palette-frog':
        return (
          <>
            <circle cx="21" cy="21" r="5" fill={meta.fg} stroke="#18181B" strokeWidth="2.2" />
            <circle cx="35" cy="21" r="5" fill={meta.fg} stroke="#18181B" strokeWidth="2.2" />
            <ellipse cx="28" cy="32" rx="14" ry="10" fill={meta.fg} stroke="#18181B" strokeWidth="2.5" />
            <path d="M21 33Q28 38 35 33" stroke="#18181B" strokeWidth="2.3" strokeLinecap="round" />
          </>
        );
      case 'chalk-owl':
        return (
          <>
            <ellipse cx="28" cy="30" rx="13" ry="14" fill={meta.fg} stroke="#18181B" strokeWidth="2.5" />
            <circle cx="23" cy="27" r="4.5" fill="#FFFFFF" stroke="#18181B" strokeWidth="2" />
            <circle cx="33" cy="27" r="4.5" fill="#FFFFFF" stroke="#18181B" strokeWidth="2" />
            <polygon points="28,31 25,36 31,36" fill="#F59E0B" />
          </>
        );
      case 'stamp-dog':
        return (
          <>
            <rect x="16" y="19" width="24" height="23" rx="8" fill={meta.fg} stroke="#18181B" strokeWidth="2.5" />
            <path d="M16 21L11 31" stroke="#18181B" strokeWidth="4" strokeLinecap="round" />
            <path d="M40 21L45 31" stroke="#18181B" strokeWidth="4" strokeLinecap="round" />
            <circle cx="24" cy="28" r="2.2" fill="#18181B" />
            <circle cx="32" cy="28" r="2.2" fill="#18181B" />
            <ellipse cx="28" cy="34" rx="3.5" ry="2.5" fill="#18181B" />
          </>
        );
      case 'compass-star':
        return (
          <polygon
            points="28,12 32,23 44,24 35,31 38,43 28,36 18,43 21,31 12,24 24,23"
            fill={meta.fg}
            stroke="#18181B"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
        );
      case 'spray-dino':
        return (
          <>
            <path d="M16 41V24C16 18 22 15 30 15H39V26H31V32H37V41H16Z" fill={meta.fg} stroke="#18181B" strokeWidth="2.5" strokeLinejoin="round" />
            <circle cx="32" cy="20" r="2.2" fill="#FFFFFF" />
          </>
        );
      case 'pen-nib':
      default:
        return (
          <>
            <path
              d="M17 41L22 23L37 13L44 20L34 35L17 41Z"
              fill={meta.fg}
              stroke="#18181B"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <circle cx="28" cy="29" r="2.4" fill="#FFFFFF" />
          </>
        );
    }
  };

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '12px',
        background: meta.bg,
        border: frame.border,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        overflow: 'hidden',
      }}
      title={meta.name}
    >
      <svg width={size * 0.9} height={size * 0.9} viewBox="0 0 56 56" fill="none" aria-hidden="true">
        {renderGlyph()}
      </svg>
    </div>
  );
}

export function ColorblindFiltersSVG() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }} aria-hidden="true">
      <defs>
        <filter id="cb-protanopia">
          <feColorMatrix
            type="matrix"
            values="0.567,0.433,0,0,0 0.558,0.442,0,0,0 0,0.242,0.758,0,0 0,0,0,1,0"
          />
        </filter>
        <filter id="cb-deuteranopia">
          <feColorMatrix
            type="matrix"
            values="0.625,0.375,0,0,0 0.7,0.3,0,0,0 0,0.3,0.7,0,0 0,0,0,1,0"
          />
        </filter>
        <filter id="cb-tritanopia">
          <feColorMatrix
            type="matrix"
            values="0.95,0.05,0,0,0 0,0.433,0.567,0,0 0,0.475,0.525,0,0 0,0,0,1,0"
          />
        </filter>
      </defs>
    </svg>
  );
}
