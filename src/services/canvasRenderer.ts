import type { StrokeEvent } from '../../shared/types.js';

function hexToRgba(hex: string, alpha = 1): [number, number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return [r, g, b, Math.round(Math.max(0, Math.min(1, alpha)) * 255)];
}

export function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string,
  opacity = 1
): void {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return;

  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  const startOffset = (sy * width + sx) * 4;
  const tr = data[startOffset];
  const tg = data[startOffset + 1];
  const tb = data[startOffset + 2];
  const ta = data[startOffset + 3];

  const [fr, fg, fb, fa] = hexToRgba(fillHex, opacity);
  if (
    Math.abs(tr - fr) <= 8 &&
    Math.abs(tg - fg) <= 8 &&
    Math.abs(tb - fb) <= 8 &&
    Math.abs(ta - fa) <= 8
  ) {
    return;
  }

  const tolerance = 32;
  const matchesTarget = (idx: number) =>
    Math.abs(data[idx] - tr) <= tolerance &&
    Math.abs(data[idx + 1] - tg) <= tolerance &&
    Math.abs(data[idx + 2] - tb) <= tolerance &&
    Math.abs(data[idx + 3] - ta) <= tolerance;

  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  let top = 0;
  stack[top++] = sy * width + sx;
  visited[sy * width + sx] = 1;

  while (top > 0) {
    const pos = stack[--top];
    const x = pos % width;
    const y = (pos - x) / width;
    const offset = pos * 4;

    data[offset] = fr;
    data[offset + 1] = fg;
    data[offset + 2] = fb;
    data[offset + 3] = fa;

    if (x > 0) {
      const left = pos - 1;
      if (!visited[left] && matchesTarget(left * 4)) {
        visited[left] = 1;
        stack[top++] = left;
      }
    }
    if (x < width - 1) {
      const right = pos + 1;
      if (!visited[right] && matchesTarget(right * 4)) {
        visited[right] = 1;
        stack[top++] = right;
      }
    }
    if (y > 0) {
      const up = pos - width;
      if (!visited[up] && matchesTarget(up * 4)) {
        visited[up] = 1;
        stack[top++] = up;
      }
    }
    if (y < height - 1) {
      const down = pos + width;
      if (!visited[down] && matchesTarget(down * 4)) {
        visited[down] = 1;
        stack[top++] = down;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
}

export function renderStrokeOnContext(
  ctx: CanvasRenderingContext2D,
  stroke: StrokeEvent,
  paperBgHex = '#ffffff'
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const scaleX = (nx: number) => (nx / 1000) * w;
  const scaleY = (ny: number) => (ny / 1000) * h;
  const pxSize = Math.max(1.5, (stroke.size / 1000) * w * 1.15);

  if (!stroke.points || stroke.points.length === 0) return;

  if (stroke.tool === 'fill') {
    const p0 = stroke.points[0];
    floodFillCanvas(ctx, scaleX(p0.x), scaleY(p0.y), stroke.color, stroke.opacity);
    return;
  }

  ctx.save();
  const isEraser = stroke.tool === 'eraser' || stroke.tool === 'area_eraser';
  ctx.strokeStyle = isEraser ? paperBgHex : stroke.color;
  ctx.fillStyle = isEraser ? paperBgHex : stroke.color;
  ctx.globalAlpha = isEraser ? 1 : stroke.opacity ?? 1;
  ctx.lineWidth = stroke.tool === 'pencil' ? Math.max(1.5, pxSize * 0.65) : pxSize;
  ctx.lineJoin = stroke.tool === 'brush_marker' ? 'bevel' : 'round';
  ctx.lineCap = stroke.tool === 'brush_marker' ? 'square' : 'round';

  const start = stroke.points[0];
  const end = stroke.endPoint ?? stroke.points[stroke.points.length - 1];

  if (stroke.tool === 'area_eraser') {
    const rx = Math.min(scaleX(start.x), scaleX(end.x));
    const ry = Math.min(scaleY(start.y), scaleY(end.y));
    const rw = Math.abs(scaleX(end.x) - scaleX(start.x));
    const rh = Math.abs(scaleY(end.y) - scaleY(start.y));
    ctx.fillRect(rx, ry, rw, rh);
    ctx.restore();
    return;
  }

  if (stroke.tool === 'line') {
    ctx.beginPath();
    ctx.moveTo(scaleX(start.x), scaleY(start.y));
    ctx.lineTo(scaleX(end.x), scaleY(end.y));
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (stroke.tool === 'rect') {
    const rx = Math.min(scaleX(start.x), scaleX(end.x));
    const ry = Math.min(scaleY(start.y), scaleY(end.y));
    const rw = Math.abs(scaleX(end.x) - scaleX(start.x));
    const rh = Math.abs(scaleY(end.y) - scaleY(start.y));
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
    return;
  }

  if (stroke.tool === 'circle') {
    const cx = (scaleX(start.x) + scaleX(end.x)) / 2;
    const cy = (scaleY(start.y) + scaleY(end.y)) / 2;
    const rx = Math.max(1, Math.abs(scaleX(end.x) - scaleX(start.x)) / 2);
    const ry = Math.max(1, Math.abs(scaleY(end.y) - scaleY(start.y)) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (stroke.tool === 'brush_spray') {
    let seed = (stroke.id.charCodeAt(0) || 17) * 9973;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const radius = pxSize * 1.4;
    for (const pt of stroke.points) {
      const cx = scaleX(pt.x);
      const cy = scaleY(pt.y);
      for (let k = 0; k < 10; k++) {
        const angle = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * radius;
        ctx.fillRect(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r, 1.7, 1.7);
      }
    }
    ctx.restore();
    return;
  }

  if (stroke.tool === 'brush_calligraphy') {
    for (let offset = -2; offset <= 2; offset++) {
      ctx.beginPath();
      ctx.lineWidth = Math.max(1.5, pxSize * 0.35);
      stroke.points.forEach((pt, idx) => {
        const x = scaleX(pt.x) + offset * (pxSize * 0.16);
        const y = scaleY(pt.y) - offset * (pxSize * 0.16);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Freehand smooth stroke (pencil, brush_round, brush_marker, eraser)
  ctx.beginPath();
  if (stroke.points.length === 1) {
    ctx.arc(scaleX(start.x), scaleY(start.y), ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(scaleX(start.x), scaleY(start.y));
    for (let i = 1; i < stroke.points.length - 1; i++) {
      const curr = stroke.points[i];
      const next = stroke.points[i + 1];
      const midX = (scaleX(curr.x) + scaleX(next.x)) / 2;
      const midY = (scaleY(curr.y) + scaleY(next.y)) / 2;
      ctx.quadraticCurveTo(scaleX(curr.x), scaleY(curr.y), midX, midY);
    }
    const last = stroke.points[stroke.points.length - 1];
    ctx.lineTo(scaleX(last.x), scaleY(last.y));
    ctx.stroke();
  }

  ctx.restore();
}

export function clearAndRedrawAll(
  ctx: CanvasRenderingContext2D,
  strokes: StrokeEvent[],
  paperBgHex = '#ffffff'
): void {
  ctx.save();
  ctx.fillStyle = paperBgHex;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
  for (const s of strokes) {
    renderStrokeOnContext(ctx, s, paperBgHex);
  }
}
