// Background, lettering, middle tone, foreground.
export const palettes = {
  teal: ['#153740', '#ffda94', '#548f80', '#09252d'],
  midnight: ['#102536', '#94ddff', '#449cba', '#061623'],
  linen: ['#f6eddc', '#87410c', '#c68c48', '#502606'],
  clay: ['#bd4827', '#ffefc0', '#8a362a', '#49212a'],
  pine: ['#164639', '#ffe2a2', '#609980', '#092f29'],
  plum: ['#552038', '#ffddaa', '#b85864', '#30152a']
};

function lettering(ctx, text, top, height, maxSize, bold) {
  const words = text.trim().split(/\s+/);
  if (!text.trim()) return;
  for (let size = maxSize; size >= 2; size -= 0.5) {
    ctx.font = (bold ? 'bold ' : '') + size + 'px Georgia, serif';
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > 157) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    if (lines.length * size * 1.04 > height || (size > 2 && lines.some((l) => ctx.measureText(l).width > 157)))
      continue;
    lines.forEach((l, i) => ctx.fillText(l, 92, top + height / 2 + (i - (lines.length - 1) / 2) * size * 1.04, 157));
    return;
  }
}

export function paintCover(book, design) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  ctx.scale(4, 4);
  const [bg, ink, accent] = palettes[design.palette];
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 180, 270);
  ctx.save();
  ctx.translate(0, 98);
  ctx.beginPath();
  ctx.rect(0, 0, 180, 120);
  ctx.clip();
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.65;
  if (design.motif === 'moon') {
    ctx.beginPath();
    ctx.arc(90, 47, 36, 0, Math.PI * 2);
    ctx.fill();
  } else if (design.motif === 'orbits') {
    for (let i = 0; i < 42; i++) {
      ctx.beginPath();
      ctx.ellipse(91, 60, 55, 26, (i * Math.PI) / 42, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (design.motif === 'dots') {
    for (let x = 6; x < 180; x += 8)
      for (let y = 6; y < 120; y += 8) {
        ctx.beginPath();
        ctx.arc(x, y, 1.9 + 1.45 * Math.sin(x / 22 + y / 17), 0, Math.PI * 2);
        ctx.fill();
      }
  } else if (design.motif === 'waves') {
    for (let i = 0; i < 19; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 38 + i * 4);
      ctx.bezierCurveTo(70, -40 + i * 6, 110, 110 + i * 2, 180, 18 + i * 5);
      ctx.stroke();
    }
  }
  for (const layer of design.layers) {
    const path = new Path2D(layer.path);
    ctx.strokeStyle = ctx.fillStyle = palettes[design.palette][layer.color];
    if (layer.stroke) {
      ctx.lineWidth = layer.stroke;
      ctx.stroke(path);
    } else ctx.fill(path);
  }
  ctx.restore();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = ink;
  lettering(ctx, book.title, 9, 83, 37, true);
  lettering(ctx, (book.author || '').toUpperCase(), 226, 31, 13, false);
  ctx.fillStyle = 'rgba(0,0,0,.2)';
  ctx.fillRect(0, 0, 6, 270);
  ctx.fillStyle = accent;
  ctx.fillRect(6, 0, 0.6, 270);
  return canvas.toDataURL('image/webp', 0.91);
}
