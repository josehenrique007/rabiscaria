import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type {
  DrawingTool,
  ForbiddenRestriction,
  PlayerPreferences,
  Point2D,
  RoomConfig,
  StrokeEvent,
} from '../../shared/types.js';
import {
  DEFAULT_PALETTE,
  FORBIDDEN_RESTRICTIONS_INFO,
} from '../../shared/constants.js';
import {
  clearAndRedrawAll,
  renderStrokeOnContext,
} from '../services/canvasRenderer.js';
import styles from './DrawingCanvas.module.css';

const INTERNAL_W = 1000;
const INTERNAL_H = 750;

const PAPER_HEX: Record<PlayerPreferences['canvasPaperTone'], string> = {
  white: '#ffffff',
  cream: '#fdfaf0',
  craft: '#efe5d1',
  blueprint: '#eff6ff',
};

interface Props {
  socket: Socket;
  canDraw: boolean;
  isBlindDrawer: boolean;
  strokes: StrokeEvent[];
  roomConfig: RoomConfig;
  activeRestrictions: ForbiddenRestriction[];
  allowedThreeColors?: string[];
  prefs: PlayerPreferences;
  onSaveCustomPalette?: (name: string, colors: string[]) => void;
}

export function DrawingCanvas({
  socket,
  canDraw,
  isBlindDrawer,
  strokes,
  roomConfig,
  activeRestrictions,
  allowedThreeColors,
  prefs,
  onSaveCustomPalette,
}: Props) {
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [tool, setTool] = useState<DrawingTool>('pencil');
  const [color, setColor] = useState<string>('#18181B');
  const [brushSize, setBrushSize] = useState<number>(8);
  const [opacity, setOpacity] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [activePaletteId, setActivePaletteId] = useState<string>('default');
  const [newPaletteName, setNewPaletteName] = useState<string>('');

  const [localCursor, setLocalCursor] = useState<{ x: number; y: number } | null>(null);
  const [remoteCursor, setRemoteCursor] = useState<{
    handle: string;
    x: number;
    y: number;
    color: string;
    size: number;
  } | null>(null);

  const drawingRef = useRef<{
    active: boolean;
    strokeId: string;
    points: Point2D[];
    startPanClient?: { x: number; y: number };
    initialPan?: { x: number; y: number };
  }>({ active: false, strokeId: '', points: [] });

  const liveChunksRef = useRef<Map<string, StrokeEvent>>(new Map());
  const lastCursorEmitRef = useRef<number>(0);

  const paperHex = PAPER_HEX[prefs.canvasPaperTone] || '#ffffff';

  const effectiveColors = useMemo(() => {
    if (activeRestrictions.includes('three_colors') && allowedThreeColors?.length) {
      return allowedThreeColors;
    }
    if (activePaletteId !== 'default') {
      const found = prefs.customPalettes.find((p) => p.id === activePaletteId);
      if (found && found.colors.length > 0) return found.colors;
    }
    return DEFAULT_PALETTE;
  }, [activePaletteId, activeRestrictions, allowedThreeColors, prefs.customPalettes]);

  useEffect(() => {
    if (activeRestrictions.includes('three_colors') && allowedThreeColors?.length) {
      setColor(allowedThreeColors[0]);
    } else if (activeRestrictions.includes('no_black') && color.toLowerCase() === '#18181b') {
      setColor('#E04F33');
    } else if (activeRestrictions.includes('warm_only')) {
      setColor('#E04F33');
    }
  }, [activeRestrictions, allowedThreeColors]);

  const redrawFullCanvas = useCallback(
    (extraPreview?: StrokeEvent | null) => {
      const canvas = baseCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      clearAndRedrawAll(ctx, strokes, paperHex);
      for (const chunk of liveChunksRef.current.values()) {
        renderStrokeOnContext(ctx, chunk, paperHex);
      }
      if (extraPreview) {
        renderStrokeOnContext(ctx, extraPreview, paperHex);
      }
    },
    [strokes, paperHex]
  );

  useEffect(() => {
    liveChunksRef.current.clear();
    redrawFullCanvas(null);
  }, [strokes, redrawFullCanvas]);

  // Listen to live remote chunks & remote drawer cursor
  useEffect(() => {
    const onChunk = (data: {
      strokeId: string;
      authorHandle: string;
      point: Point2D;
      tool: Exclude<DrawingTool, 'eyedropper' | 'pan'>;
      color: string;
      size: number;
      opacity: number;
    }) => {
      const existing = liveChunksRef.current.get(data.strokeId);
      if (existing) {
        existing.points.push(data.point);
        existing.endPoint = data.point;
      } else {
        liveChunksRef.current.set(data.strokeId, {
          id: data.strokeId,
          authorHandle: data.authorHandle,
          tool: data.tool,
          color: data.color,
          size: data.size,
          opacity: data.opacity,
          points: [data.point],
          endPoint: data.point,
          timestampOffsetMs: 0,
        });
      }
      redrawFullCanvas(null);
    };

    const onCursor = (data: {
      handle: string;
      x: number;
      y: number;
      color: string;
      size: number;
    }) => {
      setRemoteCursor(data);
    };

    socket.on('canvas:stroke_chunk', onChunk);
    socket.on('canvas:cursor', onCursor);
    return () => {
      socket.off('canvas:stroke_chunk', onChunk);
      socket.off('canvas:cursor', onCursor);
    };
  }, [socket, redrawFullCanvas]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!canDraw) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'z') {
        e.preventDefault();
        socket.emit('canvas:undo');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'y') {
        e.preventDefault();
        socket.emit('canvas:redo');
        return;
      }
      const sc = prefs.shortcuts;
      if (key === sc.pencil) setTool('pencil');
      else if (key === sc.brush) setTool('brush_round');
      else if (key === sc.eraser) setTool('eraser');
      else if (key === sc.fill) setTool('fill');
      else if (key === sc.line) setTool('line');
      else if (key === sc.rect) setTool('rect');
      else if (key === sc.circle) setTool('circle');
      else if (key === sc.eyedropper) setTool('eyedropper');
      else if (key === sc.undo) socket.emit('canvas:undo');
      else if (key === sc.redo) socket.emit('canvas:redo');
      else if (key === sc.center) {
        setZoom(1);
        setPanOffset({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canDraw, prefs.shortcuts, socket]);

  const isToolForbidden = (t: DrawingTool): boolean => {
    if ((t === 'eraser' || t === 'area_eraser') && (!roomConfig.allowEraser || activeRestrictions.includes('no_eraser'))) {
      return true;
    }
    if (t === 'fill' && (!roomConfig.allowFill || activeRestrictions.includes('no_fill'))) {
      return true;
    }
    if ((t === 'rect' || t === 'circle') && (!roomConfig.allowShapesAndLines || activeRestrictions.includes('no_shapes'))) {
      return true;
    }
    if (t === 'line' && (!roomConfig.allowShapesAndLines || activeRestrictions.includes('no_lines'))) {
      return true;
    }
    return false;
  };

  const isColorForbidden = (hex: string): boolean => {
    const lower = hex.toLowerCase();
    if (activeRestrictions.includes('no_black') && (lower === '#18181b' || lower === '#000000')) {
      return true;
    }
    if (
      activeRestrictions.includes('warm_only') &&
      !['#e11d48', '#e04f33', '#f97316', '#f59e0b', '#eab308', '#db2777', '#78350f', '#b45309', '#fde68a', '#ffffff'].includes(
        lower
      )
    ) {
      return true;
    }
    return false;
  };

  const clientToNormalized = (clientX: number, clientY: number): Point2D => {
    const canvas = baseCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 1000;
    const ny = ((clientY - rect.top) / Math.max(1, rect.height)) * 1000;
    return {
      x: Math.max(0, Math.min(1000, nx)),
      y: Math.max(0, Math.min(1000, ny)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool === 'pan') {
      e.currentTarget.setPointerCapture(e.pointerId);
      drawingRef.current = {
        active: true,
        strokeId: 'pan',
        points: [],
        startPanClient: { x: e.clientX, y: e.clientY },
        initialPan: { ...panOffset },
      };
      return;
    }

    if (!canDraw || isToolForbidden(tool)) return;
    const pt = clientToNormalized(e.clientX, e.clientY);

    if (tool === 'eyedropper') {
      const canvas = baseCanvasRef.current;
      const ctx = canvas?.getContext('2d', { willReadFrequently: true });
      if (canvas && ctx) {
        const px = Math.floor((pt.x / 1000) * canvas.width);
        const py = Math.floor((pt.y / 1000) * canvas.height);
        const pixel = ctx.getImageData(px, py, 1, 1).data;
        const picked =
          '#' +
          [pixel[0], pixel[1], pixel[2]]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('');
        if (!isColorForbidden(picked)) {
          setColor(picked);
        }
        setTool('pencil');
      }
      return;
    }

    if (tool === 'fill') {
      const fillStroke: StrokeEvent = {
        id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        authorHandle: 'me',
        tool: 'fill',
        color,
        size: brushSize,
        opacity,
        points: [pt],
        timestampOffsetMs: 0,
      };
      redrawFullCanvas(fillStroke);
      socket.emit('canvas:stroke_commit', { stroke: fillStroke });
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    const strokeId = `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    drawingRef.current = {
      active: true,
      strokeId,
      points: [pt],
    };

    if (
      tool !== 'line' &&
      tool !== 'rect' &&
      tool !== 'circle' &&
      tool !== 'area_eraser'
    ) {
      socket.emit('canvas:stroke_chunk', {
        strokeId,
        point: pt,
        tool,
        color,
        size: brushSize,
        opacity,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientToNormalized(e.clientX, e.clientY);
    if (canDraw && stageRef.current) {
      const stageRect = stageRef.current.getBoundingClientRect();
      setLocalCursor({
        x: e.clientX - stageRect.left,
        y: e.clientY - stageRect.top,
      });
      const now = Date.now();
      if (now - lastCursorEmitRef.current > 45) {
        lastCursorEmitRef.current = now;
        socket.emit('canvas:cursor', { x: pt.x, y: pt.y, color, size: brushSize });
      }
    }

    if (!drawingRef.current.active) return;

    if (tool === 'pan') {
      if (drawingRef.current.startPanClient && drawingRef.current.initialPan) {
        const dx = e.clientX - drawingRef.current.startPanClient.x;
        const dy = e.clientY - drawingRef.current.startPanClient.y;
        setPanOffset({
          x: drawingRef.current.initialPan.x + dx,
          y: drawingRef.current.initialPan.y + dy,
        });
      }
      return;
    }

    if (tool === 'eyedropper' || tool === 'fill') return;

    const isShape =
      tool === 'line' || tool === 'rect' || tool === 'circle' || tool === 'area_eraser';

    if (isShape) {
      const preview: StrokeEvent = {
        id: drawingRef.current.strokeId,
        authorHandle: 'me',
        tool,
        color,
        size: brushSize,
        opacity,
        points: [drawingRef.current.points[0]],
        endPoint: pt,
        timestampOffsetMs: 0,
      };
      redrawFullCanvas(preview);
      return;
    }

    const pts = drawingRef.current.points;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.8) return;
    pts.push(pt);

    const preview: StrokeEvent = {
      id: drawingRef.current.strokeId,
      authorHandle: 'me',
      tool,
      color,
      size: brushSize,
      opacity,
      points: pts,
      timestampOffsetMs: 0,
    };
    redrawFullCanvas(preview);
    socket.emit('canvas:stroke_chunk', {
      strokeId: drawingRef.current.strokeId,
      point: pt,
      tool,
      color,
      size: brushSize,
      opacity,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current.active) return;
    drawingRef.current.active = false;

    if (tool === 'pan' || tool === 'eyedropper' || tool === 'fill') return;
    const pt = clientToNormalized(e.clientX, e.clientY);
    const isShape =
      tool === 'line' || tool === 'rect' || tool === 'circle' || tool === 'area_eraser';

    const finalStroke: StrokeEvent = {
      id: drawingRef.current.strokeId,
      authorHandle: 'me',
      tool,
      color,
      size: brushSize,
      opacity,
      points: isShape ? [drawingRef.current.points[0]] : drawingRef.current.points,
      endPoint: isShape ? pt : undefined,
      timestampOffsetMs: 0,
    };
    socket.emit('canvas:stroke_commit', { stroke: finalStroke });
  };

  return (
    <div className={styles.wrapper}>
      {activeRestrictions.length > 0 && (
        <div className={styles.restrictionsBanner} role="status">
          <span>Restrições ativas nesta rodada:</span>
          {activeRestrictions.map((r) => (
            <span key={r} className="rbs-badge">
              {FORBIDDEN_RESTRICTIONS_INFO[r]?.label || r}
            </span>
          ))}
        </div>
      )}

      <div
        ref={stageRef}
        className={styles.stageFrame}
        onPointerLeave={() => setLocalCursor(null)}
      >
        <div
          className={styles.transformLayer}
          style={{
            transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoom})`,
          }}
        >
          <canvas
            ref={baseCanvasRef}
            id="rabiscaria-drawing-canvas"
            width={INTERNAL_W}
            height={INTERNAL_H}
            className={styles.canvas}
            style={{
              cursor: canDraw ? (tool === 'pan' ? 'grab' : 'crosshair') : 'default',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        </div>

        {isBlindDrawer && canDraw && (
          <div className={styles.blindOverlay}>
            <h3>Modo Desenho às Cegas!</h3>
            <p>
              Seus traços estão ocultos para você, mas aparecem ao vivo para quem está adivinhando!
            </p>
          </div>
        )}

        {canDraw && localCursor && tool !== 'pan' && tool !== 'eyedropper' && (
          <div
            className={styles.localBrushPreview}
            style={{
              left: localCursor.x,
              top: localCursor.y,
              width: Math.max(6, brushSize * zoom),
              height: Math.max(6, brushSize * zoom),
            }}
          />
        )}

        {!canDraw && remoteCursor && (
          <div
            className={styles.remoteCursor}
            style={{
              left: `${remoteCursor.x / 10}%`,
              top: `${remoteCursor.y / 10}%`,
            }}
          >
            <div
              className={styles.remoteCursorRing}
              style={{
                width: Math.max(10, remoteCursor.size),
                height: Math.max(10, remoteCursor.size),
                borderColor: remoteCursor.color,
              }}
            />
            <span className={styles.remoteCursorTag}>{remoteCursor.handle}</span>
          </div>
        )}
      </div>

      {canDraw && (
        <div className={`rbs-card ${styles.toolbarCard}`}>
          <div className={styles.toolsRow}>
            {(
              [
                ['pencil', 'Lápis (P)'],
                ['brush_round', 'Pincel (B)'],
                ['brush_marker', 'Marcador'],
                ['brush_calligraphy', 'Caligrafia'],
                ['brush_spray', 'Spray'],
                ['fill', 'Balde (G)'],
                ['line', 'Linha (L)'],
                ['rect', 'Retângulo (R)'],
                ['circle', 'Círculo (C)'],
                ['eraser', 'Borracha (E)'],
                ['area_eraser', 'Limpar Área'],
                ['eyedropper', 'Conta-gotas (I)'],
                ['pan', 'Mover Quadro'],
              ] as Array<[DrawingTool, string]>
            ).map(([tId, label]) => {
              const forbidden = isToolForbidden(tId);
              return (
                <button
                  key={tId}
                  type="button"
                  disabled={forbidden}
                  className={`${styles.toolBtn} ${tool === tId ? styles.toolBtnActive : ''} ${
                    forbidden ? styles.toolBtnForbidden : ''
                  }`}
                  onClick={() => setTool(tId)}
                >
                  {label}
                </button>
              );
            })}

            {roomConfig.allowUndoRedo && (
              <>
                <button
                  type="button"
                  className={styles.toolBtn}
                  onClick={() => socket.emit('canvas:undo')}
                  title="Desfazer (Ctrl+Z)"
                >
                  ↶ Desfazer
                </button>
                <button
                  type="button"
                  className={styles.toolBtn}
                  onClick={() => socket.emit('canvas:redo')}
                  title="Refazer (Ctrl+Y)"
                >
                  ↷ Refazer
                </button>
              </>
            )}

            {roomConfig.allowClearCanvas && !activeRestrictions.includes('no_eraser') && (
              <button
                type="button"
                className={styles.toolBtn}
                onClick={() => socket.emit('canvas:clear')}
              >
                Limpar Tudo
              </button>
            )}
          </div>

          <div className={styles.paletteRow}>
            {effectiveColors.map((hex) => {
              const forbidden = isColorForbidden(hex);
              return (
                <button
                  key={hex}
                  type="button"
                  disabled={forbidden}
                  aria-label={`Cor ${hex}`}
                  className={`${styles.swatch} ${
                    color.toLowerCase() === hex.toLowerCase() ? styles.swatchActive : ''
                  } ${forbidden ? styles.swatchForbidden : ''}`}
                  style={{ backgroundColor: hex }}
                  onClick={() => {
                    setColor(hex);
                    if (tool === 'eraser' || tool === 'area_eraser' || tool === 'pan') {
                      setTool('pencil');
                    }
                  }}
                />
              );
            })}

            {roomConfig.allowCustomColors && !activeRestrictions.includes('three_colors') && (
              <input
                type="color"
                aria-label="Seletor de cor personalizada"
                value={color}
                onChange={(e) => {
                  if (!isColorForbidden(e.target.value)) setColor(e.target.value);
                }}
                style={{ width: 30, height: 28, padding: 0, border: 'none', background: 'none' }}
              />
            )}

            {!activeRestrictions.includes('three_colors') && (
              <select
                aria-label="Selecionar paleta de cores"
                className="rbs-select"
                style={{ width: 'auto', padding: '0.2rem 0.5rem', fontSize: '0.78rem' }}
                value={activePaletteId}
                onChange={(e) => setActivePaletteId(e.target.value)}
              >
                <option value="default">Paleta Padrão</option>
                {prefs.customPalettes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            {onSaveCustomPalette && !activeRestrictions.includes('three_colors') && (
              <div className={styles.sliderGroup}>
                <input
                  type="text"
                  placeholder="Salvar cor na nova paleta..."
                  value={newPaletteName}
                  onChange={(e) => setNewPaletteName(e.target.value)}
                  className="rbs-input"
                  style={{ width: 165, padding: '0.2rem 0.45rem', fontSize: '0.76rem' }}
                />
                <button
                  type="button"
                  className={styles.toolBtn}
                  onClick={() => {
                    if (!newPaletteName.trim()) return;
                    const base = Array.from(new Set([color, ...effectiveColors.slice(0, 7)]));
                    onSaveCustomPalette(newPaletteName.trim(), base);
                    setNewPaletteName('');
                  }}
                >
                  + Paleta
                </button>
              </div>
            )}
          </div>

          <div className={styles.slidersRow}>
            {roomConfig.allowBrushSizes && (
              <label className={styles.sliderGroup}>
                <span>Espessura ({brushSize}px)</span>
                <input
                  type="range"
                  min={2}
                  max={44}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                />
              </label>
            )}

            <label className={styles.sliderGroup}>
              <span>Opacidade ({Math.round(opacity * 100)}%)</span>
              <input
                type="range"
                min={15}
                max={100}
                value={Math.round(opacity * 100)}
                onChange={(e) => setOpacity(Number(e.target.value) / 100)}
              />
            </label>

            <div className={styles.sliderGroup}>
              <span>Zoom ({Math.round(zoom * 100)}%)</span>
              <button
                type="button"
                className={styles.toolBtn}
                onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
              >
                −
              </button>
              <button
                type="button"
                className={styles.toolBtn}
                onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
              >
                +
              </button>
              <button
                type="button"
                className={styles.toolBtn}
                onClick={() => {
                  setZoom(1);
                  setPanOffset({ x: 0, y: 0 });
                }}
              >
                Centralizar (0)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
