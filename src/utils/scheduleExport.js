import { isLightColor } from './constants';
import {
  computeAutoFitTimeRange,
  computeOverlapLayout,
  formatMinutesTo12h,
  formatScheduleRangeLabel,
  getOrderedWeekdays
} from './agenda';

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTopRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fitTextWithEllipsis(ctx, text, maxWidth) {
  const str = String(text || '');
  if (!str || maxWidth <= 6) return '';
  if (ctx.measureText(str).width <= maxWidth) return str;
  const ellipsis = '…';
  let lo = 0;
  let hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(str.slice(0, mid) + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? str.slice(0, lo) + ellipsis : '';
}

function wrapLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  if (maxLines <= 1) return [fitTextWithEllipsis(ctx, words.join(' '), maxWidth)];

  const lines = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const candidate = current ? `${current} ${words[i]}` : words[i];
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (!current) {
        lines.push(fitTextWithEllipsis(ctx, words[i], maxWidth));
      } else {
        lines.push(current);
        current = words[i];
      }
      if (lines.length === maxLines - 1) {
        const rest = current
          ? [current, ...words.slice(i + 1)].join(' ')
          : words.slice(i + 1).join(' ');
        if (rest) lines.push(fitTextWithEllipsis(ctx, rest, maxWidth));
        current = '';
        break;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(fitTextWithEllipsis(ctx, current, maxWidth));
  }
  return lines;
}

function slugifyFileName(name) {
  const clean = String(name || 'horario')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'horario';
}

function triggerDownload(url, fileName) {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Exporta un horario fijo a PNG (estética Twitter 2010) incluyendo únicamente
 * los días de la semana que tienen al menos un bloque asignado.
 */
export async function exportScheduleToPng(schedule, { weekStartDay = 0 } = {}) {
  const blocks = Array.isArray(schedule?.blocks) ? schedule.blocks : [];
  if (!schedule || blocks.length === 0) {
    return { exported: false, reason: 'empty' };
  }

  const rawByDay = Array.from({ length: 7 }, () => []);
  for (const blk of blocks) {
    const dow = Math.max(0, Math.min(6, Number(blk.dayOfWeek) || 0));
    rawByDay[dow].push(blk);
  }
  const laidOutByDay = rawByDay.map((list) => computeOverlapLayout(list));

  const orderedDays = getOrderedWeekdays(weekStartDay);
  const activeDays = orderedDays.filter((d) => laidOutByDay[d.dayOfWeek].length > 0);
  if (activeDays.length === 0) {
    return { exported: false, reason: 'empty' };
  }

  const range = computeAutoFitTimeRange(blocks);
  const totalMinutes = Math.max(60, range.endMin - range.startMin);
  const totalSlots = Math.max(2, Math.round(totalMinutes / 30));

  const scale = 2;
  const pad = 24;
  const cardHeaderH = 66;
  const colHeaderH = 38;
  const timeColW = 92;

  const logicalW =
    activeDays.length >= 5
      ? 1280
      : Math.max(540, pad * 2 + timeColW + activeDays.length * 220);
  const logicalH = 720;

  const canvas = document.createElement('canvas');
  canvas.width = logicalW * scale;
  canvas.height = logicalH * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de exportación.');
  }
  ctx.scale(scale, scale);

  const fontFamily = '"Helvetica Neue", Helvetica, Arial, sans-serif';

  // Fondo clásico Twitter 2010
  ctx.fillStyle = '#C0DEED';
  ctx.fillRect(0, 0, logicalW, logicalH);

  const cardX = pad;
  const cardY = pad;
  const cardW = logicalW - pad * 2;
  const cardH = logicalH - pad * 2;
  const cardR = 8;

  // Sombra + tarjeta blanca principal
  ctx.save();
  ctx.shadowColor = 'rgba(0, 42, 68, 0.16)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Cabecera superior de la tarjeta
  ctx.save();
  drawTopRoundedRectPath(ctx, cardX, cardY, cardW, cardHeaderH, cardR);
  const hdrGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardHeaderH);
  hdrGrad.addColorStop(0, '#F8FBFD');
  hdrGrad.addColorStop(1, '#E6F2F8');
  ctx.fillStyle = hdrGrad;
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#C6D9E3';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX, cardY + cardHeaderH + 0.5);
  ctx.lineTo(cardX + cardW, cardY + cardHeaderH + 0.5);
  ctx.stroke();

  // Píldora derecha con conteo de días y bloques
  const countText = `${activeDays.length} ${activeDays.length === 1 ? 'día' : 'días'} · ${blocks.length} ${blocks.length === 1 ? 'bloque' : 'bloques'}`;
  ctx.font = `700 12px ${fontFamily}`;
  const pillW = Math.ceil(ctx.measureText(countText).width) + 22;
  const pillH = 26;
  const pillX = cardX + cardW - 18 - pillW;
  const pillY = cardY + Math.round((cardHeaderH - pillH) / 2);

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 4);
  ctx.fillStyle = '#E8F4FA';
  ctx.fill();
  ctx.strokeStyle = '#9EC8DE';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#056DA1';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(countText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);

  // Título (sin cursiva ni asteriscos) y subtítulo de vigencia
  const titleMaxW = Math.max(180, pillX - (cardX + 20) - 14);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 18px ${fontFamily}`;
  ctx.fillStyle = '#222222';
  ctx.fillText(fitTextWithEllipsis(ctx, schedule.name || 'Horario', titleMaxW), cardX + 20, cardY + 29);

  ctx.font = `500 12px ${fontFamily}`;
  ctx.fillStyle = '#556677';
  ctx.fillText(
    fitTextWithEllipsis(ctx, formatScheduleRangeLabel(schedule), titleMaxW),
    cardX + 20,
    cardY + 49
  );

  // Fila de cabecera de columnas (Hora + solo días con bloques)
  const colHdrY = cardY + cardHeaderH;
  const colHdrGrad = ctx.createLinearGradient(0, colHdrY, 0, colHdrY + colHeaderH);
  colHdrGrad.addColorStop(0, '#F4FAFD');
  colHdrGrad.addColorStop(1, '#E6F2F8');
  ctx.fillStyle = colHdrGrad;
  ctx.fillRect(cardX, colHdrY, cardW, colHeaderH);

  ctx.strokeStyle = '#C6D9E3';
  ctx.beginPath();
  ctx.moveTo(cardX, colHdrY + colHeaderH + 0.5);
  ctx.lineTo(cardX + cardW, colHdrY + colHeaderH + 0.5);
  ctx.stroke();

  const gridLeft = cardX + timeColW;
  const gridW = cardW - timeColW;
  const dayColW = gridW / activeDays.length;

  ctx.font = `700 11px ${fontFamily}`;
  ctx.fillStyle = '#667788';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HORA', cardX + timeColW / 2, colHdrY + colHeaderH / 2);

  activeDays.forEach((day, idx) => {
    const colX = gridLeft + idx * dayColW;
    ctx.strokeStyle = '#D5E2E9';
    ctx.beginPath();
    ctx.moveTo(colX + 0.5, colHdrY);
    ctx.lineTo(colX + 0.5, colHdrY + colHeaderH);
    ctx.stroke();

    ctx.font = `700 12px ${fontFamily}`;
    ctx.fillStyle = '#222222';
    ctx.fillText(day.longLabel.toUpperCase(), colX + dayColW / 2, colHdrY + colHeaderH / 2);
  });

  // Cuerpo horario
  const bodyTop = colHdrY + colHeaderH;
  const cardBottom = cardY + cardH;
  const bodyH = cardBottom - bodyTop;
  const slotH = bodyH / totalSlots;

  // Clip interno a las esquinas inferiores de la tarjeta
  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.clip();

  // Fondo columna de horas
  ctx.fillStyle = '#FAFCFD';
  ctx.fillRect(cardX, bodyTop, timeColW, bodyH);

  // Líneas guía horizontales + etiquetas de hora cada 30 min
  for (let sIdx = 0; sIdx < totalSlots; sIdx++) {
    const slotMin = range.startMin + sIdx * 30;
    const y = bodyTop + sIdx * slotH;
    const isHour = slotMin % 60 === 0;
    const isTwoHour = slotMin % 120 === 0;

    // Línea divisoria inferior del slot
    if (sIdx > 0) {
      ctx.save();
      ctx.strokeStyle = isHour ? '#DCE7EE' : '#EEF4F8';
      ctx.lineWidth = 1;
      if (!isHour) {
        ctx.setLineDash([4, 3]);
      }
      ctx.beginPath();
      ctx.moveTo(cardX, Math.round(y) + 0.5);
      ctx.lineTo(cardX + cardW, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.restore();
    }

    const showLabel = (isHour && (slotH >= 10 || isTwoHour)) || (!isHour && slotH >= 18);
    if (showLabel) {
      ctx.font = `${isHour ? '700' : '500'} 10px ${fontFamily}`;
      ctx.fillStyle = isHour ? '#445566' : '#99AAB5';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(formatMinutesTo12h(slotMin), cardX + timeColW - 10, y + 4);
    }
  }

  // Separadores verticales de columnas
  for (let idx = 0; idx < activeDays.length; idx++) {
    const x = Math.round(gridLeft + idx * dayColW) + 0.5;
    ctx.strokeStyle = idx === 0 ? '#D5E2E9' : '#DCE7EE';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, bodyTop);
    ctx.lineTo(x, cardBottom);
    ctx.stroke();
  }

  // Bloques por día activo
  activeDays.forEach((day, colIdx) => {
    const colX = gridLeft + colIdx * dayColW;
    const dayBlocks = laidOutByDay[day.dayOfWeek] || [];

    for (const blk of dayBlocks) {
      const clampedStart = Math.max(range.startMin, blk.startMin);
      const clampedEnd = Math.min(range.endMin, blk.endMin);
      if (clampedEnd <= clampedStart) continue;

      const topOffset = ((clampedStart - range.startMin) / totalMinutes) * bodyH;
      const rawHeight = ((clampedEnd - clampedStart) / totalMinutes) * bodyH;

      const totalCols = Math.max(1, blk.totalCols || 1);
      const subColW = dayColW / totalCols;
      const bx = colX + blk.colIndex * subColW + 3;
      const bw = Math.max(12, subColW - 6);
      const by = bodyTop + topOffset + 1.5;
      const bh = Math.max(16, rawHeight - 3);

      const bg = blk.color || '#0084B4';
      const light = isLightColor(bg);
      const textColor = light ? '#1F2428' : '#FFFFFF';

      // Fondo sólido + brillo superior retro
      ctx.save();
      drawRoundedRectPath(ctx, bx, by, bw, bh, 5);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.clip();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(bx, by, bw, Math.min(2, bh));

      // Contenido de texto recortado dentro del bloque
      const padX = 7;
      const padY = 5;
      const innerW = Math.max(8, bw - padX * 2);
      ctx.fillStyle = textColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      let cursorY = by + padY;
      ctx.font = `700 12px ${fontFamily}`;
      const maxTitleLines = bh >= 64 ? 2 : 1;
      const titleLines = wrapLines(ctx, blk.title, innerW, maxTitleLines);
      for (const line of titleLines) {
        if (cursorY + 13 > by + bh - 3) break;
        ctx.fillText(line, bx + padX, cursorY);
        cursorY += 14;
      }

      if (bh >= 38 && blk.details && cursorY + 12 <= by + bh - (bh >= 52 ? 15 : 4)) {
        ctx.save();
        ctx.globalAlpha = 0.88;
        ctx.font = `500 10.5px ${fontFamily}`;
        ctx.fillText(fitTextWithEllipsis(ctx, blk.details, innerW), bx + padX, cursorY + 1);
        ctx.restore();
      }

      if (bh >= 52) {
        ctx.save();
        ctx.globalAlpha = 0.82;
        ctx.font = `600 9.5px ${fontFamily}`;
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          fitTextWithEllipsis(
            ctx,
            `${formatMinutesTo12h(blk.startMin)} – ${formatMinutesTo12h(blk.endMin)}`,
            innerW
          ),
          bx + padX,
          by + bh - 4
        );
        ctx.restore();
      }

      ctx.restore();

      // Borde nítido del bloque
      ctx.save();
      drawRoundedRectPath(ctx, bx, by, bw, bh, 5);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  });

  ctx.restore(); // Fin clip interno tarjeta

  // Borde exterior de la tarjeta
  drawRoundedRectPath(ctx, cardX + 0.5, cardY + 0.5, cardW - 1, cardH - 1, cardR);
  ctx.strokeStyle = '#B4C8D4';
  ctx.lineWidth = 1;
  ctx.stroke();

  const fileName = `horario-${slugifyFileName(schedule.name)}.png`;
  await new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (blob) {
          const url = URL.createObjectURL(blob);
          triggerDownload(url, fileName);
          setTimeout(() => URL.revokeObjectURL(url), 1500);
        } else {
          triggerDownload(canvas.toDataURL('image/png'), fileName);
        }
        resolve();
      }, 'image/png');
    } else {
      triggerDownload(canvas.toDataURL('image/png'), fileName);
      resolve();
    }
  });

  return { exported: true, fileName, daysCount: activeDays.length };
}
