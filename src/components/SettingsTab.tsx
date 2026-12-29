import React, { useState } from 'react';
import type {
  PlayerPreferences,
  PlayerProfileDTO,
  VisualThemeId,
} from '../../shared/types.js';
import { VISUAL_THEMES_META } from '../../shared/constants.js';
import { soundEngine } from '../services/sound.js';
import { apiClient } from '../services/api.js';
import styles from './SettingsTab.module.css';

interface Props {
  prefs: PlayerPreferences;
  me: PlayerProfileDTO | null;
  onUpdatePrefs: (patch: Partial<PlayerPreferences>) => void;
  onResetPrefs: () => void;
  onRefreshMe: () => void;
}

type SettingsSection = 'aparencia' | 'temas' | 'audio' | 'jogabilidade' | 'acessibilidade';

export function SettingsTab({
  prefs,
  me,
  onUpdatePrefs,
  onResetPrefs,
  onRefreshMe,
}: Props) {
  const [section, setSection] = useState<SettingsSection>('temas');

  return (
    <section className={styles.container} aria-labelledby="settings-heading">
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
        <div>
          <h1 id="settings-heading" style={{ fontSize: '1.65rem' }}>
            Configurações Pessoais do Jogador
          </h1>
          <p style={{ margin: '0.2rem 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Salvas automaticamente no seu navegador e independentes das regras de cada sala.
          </p>
        </div>
        <button type="button" className="rbs-btn rbs-btn-sm" onClick={onResetPrefs}>
          Restaurar Padrões
        </button>
      </div>

      <div className={styles.sectionTabs}>
        {(
          [
            ['temas', 'Temas Visuais (6 Estilos)'],
            ['aparencia', 'Aparência & Quadro'],
            ['audio', 'Áudio & Música'],
            ['jogabilidade', 'Jogabilidade & Atalhos'],
            ['acessibilidade', 'Privacidade & Acessibilidade'],
          ] as Array<[SettingsSection, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`rbs-btn ${section === id ? 'rbs-btn-primary' : ''}`}
            onClick={() => setSection(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={`rbs-card ${styles.panel}`}>
        {section === 'temas' && (
          <>
            <h3>Estilos Completos de Interface</h3>
            <div className={styles.themesGrid}>
              {VISUAL_THEMES_META.map((tm) => {
                const active = prefs.visualTheme === tm.id;
                return (
                  <button
                    key={tm.id}
                    id={`theme-select-${tm.id}`}
                    type="button"
                    className={`${styles.themeCard} ${active ? styles.themeCardActive : ''}`}
                    onClick={() => {
                      const nextAccent = tm.previewColors[2];
                      onUpdatePrefs({
                        visualTheme: tm.id as VisualThemeId,
                        accentColor: nextAccent,
                        colorScheme:
                          tm.id === 'noturno' || tm.id === 'retro' ? 'dark' : 'light',
                      });
                      soundEngine.playClick(prefs);
                    }}
                  >
                    <div className={styles.swatches}>
                      {tm.previewColors.map((hex) => (
                        <span
                          key={hex}
                          className={styles.swatchDot}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <strong style={{ fontSize: '1rem' }}>
                      {tm.name} {active ? '✓' : ''}
                    </strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {tm.tagline}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {section === 'aparencia' && (
          <div className={styles.grid2}>
            <label className={styles.controlRow}>
              <span>Modo de Luminosidade</span>
              <select
                className="rbs-select"
                style={{ width: 'auto' }}
                value={prefs.colorScheme}
                onChange={(e) =>
                  onUpdatePrefs({
                    colorScheme: e.target.value as PlayerPreferences['colorScheme'],
                  })
                }
              >
                <option value="light">Claro</option>
                <option value="dark">Escuro</option>
                <option value="auto">Automático (Sistema)</option>
              </select>
            </label>

            <label className={styles.controlRow}>
              <span>Cor de Destaque da Interface</span>
              <input
                type="color"
                value={prefs.accentColor}
                onChange={(e) => onUpdatePrefs({ accentColor: e.target.value })}
              />
            </label>

            <label className={styles.controlRow}>
              <span>Escala Geral da Interface ({Math.round(prefs.uiScale * 100)}%)</span>
              <input
                type="range"
                min={90}
                max={115}
                value={Math.round(prefs.uiScale * 100)}
                onChange={(e) => onUpdatePrefs({ uiScale: Number(e.target.value) / 100 })}
              />
            </label>

            <label className={styles.controlRow}>
              <span>Tamanho dos Textos ({Math.round(prefs.fontSizeScale * 100)}%)</span>
              <input
                type="range"
                min={90}
                max={120}
                value={Math.round(prefs.fontSizeScale * 100)}
                onChange={(e) =>
                  onUpdatePrefs({ fontSizeScale: Number(e.target.value) / 100 })
                }
              />
            </label>

            <label className={styles.controlRow}>
              <span>Estilo dos Botões</span>
              <select
                className="rbs-select"
                style={{ width: 'auto' }}
                value={prefs.buttonStyle}
                onChange={(e) =>
                  onUpdatePrefs({
                    buttonStyle: e.target.value as PlayerPreferences['buttonStyle'],
                  })
                }
              >
                <option value="tactile">Tátil com Sombra Nanquim</option>
                <option value="flat">Plano Editorial</option>
                <option value="pill">Arredondado Pílula</option>
              </select>
            </label>

            <label className={styles.controlRow}>
              <span>Textura do Fundo da Tela</span>
              <select
                className="rbs-select"
                style={{ width: 'auto' }}
                value={prefs.backgroundPattern}
                onChange={(e) =>
                  onUpdatePrefs({
                    backgroundPattern:
                      e.target.value as PlayerPreferences['backgroundPattern'],
                  })
                }
              >
                <option value="dots">Pontilhado de Ateliê</option>
                <option value="paper">Caderno Pautado</option>
                <option value="diagonal">Hachura Diagonal</option>
                <option value="clean">Fundo Liso</option>
              </select>
            </label>

            <label className={styles.controlRow}>
              <span>Aparência do Papel do Quadro</span>
              <select
                className="rbs-select"
                style={{ width: 'auto' }}
                value={prefs.canvasPaperTone}
                onChange={(e) =>
                  onUpdatePrefs({
                    canvasPaperTone:
                      e.target.value as PlayerPreferences['canvasPaperTone'],
                  })
                }
              >
                <option value="white">Branco Puro</option>
                <option value="cream">Marfim Suave</option>
                <option value="craft">Papel Kraft</option>
                <option value="blueprint">Azul Técnico</option>
              </select>
            </label>

            <label className={styles.controlRow}>
              <span>Animações da Interface</span>
              <input
                type="checkbox"
                checked={prefs.animationsEnabled}
                onChange={(e) => onUpdatePrefs({ animationsEnabled: e.target.checked })}
              />
            </label>
          </div>
        )}

        {section === 'audio' && (
          <div className={styles.grid2}>
            <label className={styles.controlRow}>
              <span>Música Ambiente do Ateliê</span>
              <input
                type="checkbox"
                checked={prefs.musicEnabled}
                onChange={(e) => onUpdatePrefs({ musicEnabled: e.target.checked })}
              />
            </label>

            <label className={styles.controlRow}>
              <span>Efeitos Sonoros Ativados</span>
              <input
                type="checkbox"
                checked={prefs.sfxEnabled}
                onChange={(e) => onUpdatePrefs({ sfxEnabled: e.target.checked })}
              />
            </label>

            <label className={styles.controlRow}>
              <span>Volume Geral ({Math.round(prefs.masterVolume * 100)}%)</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(prefs.masterVolume * 100)}
                onChange={(e) =>
                  onUpdatePrefs({ masterVolume: Number(e.target.value) / 100 })
                }
              />
            </label>

            <label className={styles.controlRow}>
              <span>Volume dos Efeitos ({Math.round(prefs.sfxVolume * 100)}%)</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(prefs.sfxVolume * 100)}
                onChange={(e) => onUpdatePrefs({ sfxVolume: Number(e.target.value) / 100 })}
              />
            </label>

            <label className={styles.controlRow}>
              <span>Som ao Acertar Palavra</span>
              <input
                type="checkbox"
                checked={prefs.hitSoundEnabled}
                onChange={(e) => onUpdatePrefs({ hitSoundEnabled: e.target.checked })}
              />
            </label>

            <label className={styles.controlRow}>
              <span>Sons de Entrada e Saída de Jogadores</span>
              <input
                type="checkbox"
                checked={prefs.joinLeaveSoundEnabled}
                onChange={(e) => onUpdatePrefs({ joinLeaveSoundEnabled: e.target.checked })}
              />
            </label>

            <label className={styles.controlRow}>
              <span>Alerta Sonoro do Cronômetro (&lt; 10s)</span>
              <input
                type="checkbox"
                checked={prefs.timerSoundEnabled}
                onChange={(e) => onUpdatePrefs({ timerSoundEnabled: e.target.checked })}
              />
            </label>

            <div className={styles.controlRow}>
              <span> Silenciar Notificações Sonoras</span>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  type="checkbox"
                  checked={prefs.muteNotifications}
                  onChange={(e) => onUpdatePrefs({ muteNotifications: e.target.checked })}
                />
                <button
                  type="button"
                  className="rbs-btn rbs-btn-sm"
                  onClick={() => soundEngine.playHit(prefs)}
                >
                  Testar Som
                </button>
              </div>
            </div>
          </div>
        )}

        {section === 'jogabilidade' && (
          <>
            <div className={styles.grid2}>
              <label className={styles.controlRow}>
                <span>Exibir Mensagens Automáticas do Sistema</span>
                <input
                  type="checkbox"
                  checked={prefs.showSystemMessages}
                  onChange={(e) => onUpdatePrefs({ showSystemMessages: e.target.checked })}
                />
              </label>

              <label className={styles.controlRow}>
                <span>Densidade do Chat</span>
                <select
                  className="rbs-select"
                  style={{ width: 'auto' }}
                  value={prefs.chatDensity}
                  onChange={(e) =>
                    onUpdatePrefs({
                      chatDensity: e.target.value as PlayerPreferences['chatDensity'],
                    })
                  }
                >
                  <option value="comfortable">Confortável</option>
                  <option value="compact">Compacta</option>
                </select>
              </label>

              <label className={styles.controlRow}>
                <span>Proporção da Área do Quadro</span>
                <select
                  className="rbs-select"
                  style={{ width: 'auto' }}
                  value={prefs.canvasSizePreset}
                  onChange={(e) =>
                    onUpdatePrefs({
                      canvasSizePreset:
                        e.target.value as PlayerPreferences['canvasSizePreset'],
                    })
                  }
                >
                  <option value="balanced">Equilibrado</option>
                  <option value="wide">Quadro Expandido</option>
                  <option value="compact">Compacto</option>
                </select>
              </label>

              <label className={styles.controlRow}>
                <span>Disponibilizar Meus Desenhos na Galeria</span>
                <input
                  type="checkbox"
                  checked={prefs.shareDrawingsByDefault}
                  onChange={(e) =>
                    onUpdatePrefs({ shareDrawingsByDefault: e.target.checked })
                  }
                />
              </label>
            </div>

            <div>
              <h4 style={{ marginBottom: '0.55rem' }}>Atalhos de Teclado do Quadro</h4>
              <div className={styles.grid2}>
                {(
                  [
                    ['pencil', 'Lápis'],
                    ['brush', 'Pincel'],
                    ['eraser', 'Borracha'],
                    ['fill', 'Balde de Tinta'],
                    ['line', 'Linha Reta'],
                    ['rect', 'Retângulo'],
                    ['circle', 'Círculo'],
                    ['eyedropper', 'Conta-gotas'],
                  ] as Array<[keyof PlayerPreferences['shortcuts'], string]>
                ).map(([key, label]) => (
                  <label key={key} className={styles.controlRow}>
                    <span>{label}</span>
                    <input
                      type="text"
                      maxLength={1}
                      className="rbs-input rbs-mono"
                      style={{ width: 52, textAlign: 'center', textTransform: 'uppercase' }}
                      value={prefs.shortcuts[key]}
                      onChange={(e) =>
                        onUpdatePrefs({
                          shortcuts: {
                            ...prefs.shortcuts,
                            [key]: e.target.value.toLowerCase() || prefs.shortcuts[key],
                          },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          </>
        )}

        {section === 'acessibilidade' && (
          <>
            <div className={styles.grid2}>
              <label className={styles.controlRow}>
                <span>Modo de Alto Contraste</span>
                <input
                  type="checkbox"
                  checked={prefs.highContrast}
                  onChange={(e) => onUpdatePrefs({ highContrast: e.target.checked })}
                />
              </label>

              <label className={styles.controlRow}>
                <span>Reduzir Movimentos e Efeitos Visuais</span>
                <input
                  type="checkbox"
                  checked={prefs.reducedEffects}
                  onChange={(e) => onUpdatePrefs({ reducedEffects: e.target.checked })}
                />
              </label>

              <label className={styles.controlRow}>
                <span>Filtro para Daltonismo</span>
                <select
                  className="rbs-select"
                  style={{ width: 'auto' }}
                  value={prefs.colorblindMode}
                  onChange={(e) =>
                    onUpdatePrefs({
                      colorblindMode:
                        e.target.value as PlayerPreferences['colorblindMode'],
                    })
                  }
                >
                  <option value="none">Nenhum</option>
                  <option value="protanopia">Protanopia</option>
                  <option value="deuteranopia">Deuteranopia</option>
                  <option value="tritanopia">Tritanopia</option>
                </select>
              </label>

              <label className={styles.controlRow}>
                <span>Espaçamento de Legibilidade Ampliada</span>
                <input
                  type="checkbox"
                  checked={prefs.dyslexiaFriendlySpacing}
                  onChange={(e) =>
                    onUpdatePrefs({ dyslexiaFriendlySpacing: e.target.checked })
                  }
                />
              </label>
            </div>

            {me && (
              <div className={styles.grid2}>
                <div className="rbs-card" style={{ padding: '0.85rem' }}>
                  <h4>Jogadores Bloqueados ({me.blockedHandles.length})</h4>
                  {me.blockedHandles.length === 0 ? (
                    <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                      Nenhum jogador bloqueado.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.5rem' }}>
                      {me.blockedHandles.map((h) => (
                        <button
                          key={h}
                          type="button"
                          className="rbs-btn rbs-btn-sm"
                          onClick={() =>
                            apiClient.togglePrivacy(h, 'block').then(() => onRefreshMe())
                          }
                        >
                          {h} ✕
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rbs-card" style={{ padding: '0.85rem' }}>
                  <h4>Jogadores Silenciados ({me.mutedHandles.length})</h4>
                  {me.mutedHandles.length === 0 ? (
                    <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)' }}>
                      Nenhum jogador silenciado.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.5rem' }}>
                      {me.mutedHandles.map((h) => (
                        <button
                          key={h}
                          type="button"
                          className="rbs-btn rbs-btn-sm"
                          onClick={() =>
                            apiClient.togglePrivacy(h, 'mute').then(() => onRefreshMe())
                          }
                        >
                          {h} ✕
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
