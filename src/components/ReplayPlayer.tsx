import React, { useEffect, useRef, useState } from 'react';
import type { StrokeEvent } from '../../shared/types.js';
import { clearAndRedrawAll } from '../services/canvasRenderer.js';
import styles from './ReplayPlayer.module.css';

interface Props {
  strokes: StrokeEvent[];
  title?: string;
  autoPlayFast?: boolean;
  allowDownload?: boolean;
}

export function ReplayPlayer({
  strokes,
  title = 'rabisco',
  autoPlayFast = false,
  allowDownload = true,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [step, setStep] = useState<number>(autoPlayFast ? 0 : strokes.length);
  const [playing, setPlaying] = useState<boolean>(autoPlayFast && strokes.length > 0);
  const [speed, setSpeed] = useState<number>(autoPlayFast ? 4 : 2);

  useEffect(() => {
    setStep(autoPlayFast ? 0 : strokes.length);
    setPlaying(autoPlayFast && strokes.length > 0);
  }, [strokes, autoPlayFast]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    clearAndRedrawAll(ctx, strokes.slice(0, step), '#ffffff');
  }, [strokes, step]);

  useEffect(() => {
    if (!playing) return;
    if (step >= strokes.length) {
      setPlaying(false);
      return;
    }
    const intervalMs = Math.max(18, Math.round(140 / speed));
    const timer = window.setTimeout(() => {
      setStep((prev) => Math.min(strokes.length, prev + 1));
    }, intervalMs);
    return () => window.clearTimeout(timer);
  }, [playing, step, speed, strokes.length]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `rabiscaria-${title.toLowerCase().replace(/\s+/g, '-')}.png`;
    a.click();
  };

  return (
    <div className={`rbs-card ${styles.card}`}>
      <div className={styles.canvasBox}>
        <canvas ref={canvasRef} width={640} height={480} className={styles.canvas} />
      </div>

      <input
        type="range"
        className={styles.timeline}
        aria-label="Progresso do replay"
        min={0}
        max={Math.max(1, strokes.length)}
        value={step}
        onChange={(e) => {
          setPlaying(false);
          setStep(Number(e.target.value));
        }}
      />

      <div className={styles.controls}>
        <div className={styles.btnGroup}>
          <button
            type="button"
            className="rbs-btn rbs-btn-sm"
            onClick={() => {
              if (step >= strokes.length) setStep(0);
              setPlaying((p) => !p);
            }}
          >
            {playing ? 'Pausar' : step >= strokes.length ? 'Reproduzir' : 'Continuar'}
          </button>
          <button
            type="button"
            className="rbs-btn rbs-btn-sm"
            onClick={() => {
              setStep(0);
              setPlaying(true);
            }}
          >
            Reiniciar
          </button>
          {[1, 2, 4, 8].map((sp) => (
            <button
              key={sp}
              type="button"
              className={`rbs-btn rbs-btn-sm ${speed === sp ? 'rbs-btn-primary' : ''}`}
              onClick={() => setSpeed(sp)}
            >
              {sp}x
            </button>
          ))}
        </div>

        {allowDownload && (
          <button type="button" className="rbs-btn rbs-btn-sm" onClick={handleDownloadPng}>
            Salvar PNG
          </button>
        )}
      </div>
    </div>
  );
}
