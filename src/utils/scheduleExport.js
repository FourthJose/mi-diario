import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNativeAndroidApp } from './androidApp';
import { isLightColor } from './constants';

const ScheduleExport = registerPlugin('ScheduleExport');
import {
  computeAutoFitTimeRange,
  computeOverlapLayout,
  expandScheduleBlocks,
  formatBlockSubtitle,
  formatMinutesTo12h,
  formatScheduleRangeLabel,
  getOrderedWeekdays,
  getScheduleOperatingConfig,
  resolveScheduleVariant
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

function doesTextFitInLines(ctx, text, maxWidth, maxLines = 1) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  if (maxLines <= 1) {
    return ctx.measureText(words.join(' ')).width <= maxWidth;
  }
  const lines = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const candidate = current ? `${current} ${words[i]}` : words[i];
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (!current) {
        return false;
      }
      lines.push(current);
      if (lines.length >= maxLines) {
        return false;
      }
      current = words[i];
      if (ctx.measureText(current).width > maxWidth) {
        return false;
      }
    }
  }
  return true;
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
export async function exportScheduleToPng(
  schedule,
  { weekStartDay = 0, variantId = null, weekNumber = null } = {}
) {
  const variantInfo = resolveScheduleVariant(schedule, variantId);
  const opConfig = getScheduleOperatingConfig(schedule);
  const blocks = expandScheduleBlocks(schedule, {
    variantId: variantInfo.variantId || null,
    weekNumber,
    weekStartDay,
    respectOperatingWindow: true
  });
  if (!schedule || blocks.length === 0) {
    return { exported: false, reason: 'empty' };
  }

  const rawByDay = Array.from({ length: 7 }, () => []);
  for (const blk of blocks) {
    const dow = Math.max(0, Math.min(6, Number(blk.dayOfWeek) || 0));
    rawByDay[dow].push(blk);
  }
  const laidOutByDay = rawByDay.map((list) => computeOverlapLayout(list));

  const orderedDays = getOrderedWeekdays(weekStartDay).filter((d) =>
    opConfig.days.includes(d.dayOfWeek)
  );
  const activeDays = orderedDays.filter((d) => laidOutByDay[d.dayOfWeek].length > 0);
  if (activeDays.length === 0) {
    return { exported: false, reason: 'empty' };
  }

  const range = computeAutoFitTimeRange(blocks, { minSpan: 120 });
  const totalMinutes = Math.max(60, range.endMin - range.startMin);
  const totalSlots = Math.max(2, Math.round(totalMinutes / 30));

  const scale = 2;
  const pad = 22;
  const shellPad = 9;
  const cardHeaderH = 68;
  const colHeaderH = 38;
  const timeColW = 92;

  const logicalW =
    activeDays.length >= 5
      ? 1280
      : Math.max(580, (pad + shellPad) * 2 + timeColW + activeDays.length * 220);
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

  // Cielo azul clásico Twitter 2010 + nubes vectoriales suaves
  const skyGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
  skyGrad.addColorStop(0, '#8EC1DA');
  skyGrad.addColorStop(0.32, '#B4D8EA');
  skyGrad.addColorStop(0.62, '#C0DEED');
  skyGrad.addColorStop(1, '#C0DEED');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, logicalW, logicalH);

  // Capa trasera de nubes azul pálido (#D8EEF8)
  ctx.save();
  ctx.fillStyle = '#D8EEF8';
  ctx.globalAlpha = 0.65;
  const drawEllipse = (cx, cy, rx, ry) => {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawEllipse(150, 96, 130, 34);
  drawEllipse(logicalW * 0.5, 84, 155, 38);
  drawEllipse(logicalW - 160, 102, 130, 32);

  // Nubes blancas suaves en la franja superior del cielo
  ctx.fillStyle = '#FFFFFF';
  ctx.globalAlpha = 0.85;
  const drawCloudCluster = (baseX, baseY, s = 1) => {
    const puffs = [
      [0, 16, 26],
      [34, 4, 34],
      [74, 10, 29],
      [106, 20, 22]
    ];
    puffs.forEach(([dx, dy, r]) => {
      ctx.beginPath();
      ctx.arc(baseX + dx * s, baseY + dy * s, r * s, 0, Math.PI * 2);
      ctx.fill();
    });
    drawRoundedRectPath(
      ctx,
      baseX - 18 * s,
      baseY + 12 * s,
      140 * s,
      26 * s,
      13 * s
    );
    ctx.fill();
  };
  drawCloudCluster(42, 42, 0.95);
  drawCloudCluster(logicalW * 0.42, 28, 1.05);
  drawCloudCluster(logicalW - 195, 48, 0.9);
  ctx.restore();

  // Contenedor translúcido .tw-shell alrededor de la tarjeta
  const shellX = pad;
  const shellY = pad;
  const shellW = logicalW - pad * 2;
  const shellH = logicalH - pad * 2;
  const shellR = 9;

  ctx.save();
  ctx.shadowColor = 'rgba(24, 75, 105, 0.18)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 2;
  drawRoundedRectPath(ctx, shellX, shellY, shellW, shellH, shellR);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, shellX + 0.5, shellY + 0.5, shellW - 1, shellH - 1, shellR);
  ctx.strokeStyle = 'rgba(93, 155, 189, 0.48)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fillRect(shellX, shellY, shellW, 1);
  ctx.restore();

  const cardX = shellX + shellPad;
  const cardY = shellY + shellPad;
  const cardW = shellW - shellPad * 2;
  const cardH = shellH - shellPad * 2;
  const cardR = 6;

  // Sombra + tarjeta blanca principal
  ctx.save();
  ctx.shadowColor = 'rgba(0, 32, 54, 0.14)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Cabecera superior biselada estilo Web 2.0 (4 paradas + brillo blanco superior)
  ctx.save();
  drawTopRoundedRectPath(ctx, cardX, cardY, cardW, cardHeaderH, cardR);
  const hdrGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardHeaderH);
  hdrGrad.addColorStop(0, '#FFFFFF');
  hdrGrad.addColorStop(0.48, '#F1F8FC');
  hdrGrad.addColorStop(0.51, '#E2F0F8');
  hdrGrad.addColorStop(1, '#D7EAF5');
  ctx.fillStyle = hdrGrad;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(cardX, cardY, cardW, 1);
  ctx.restore();

  ctx.strokeStyle = '#B6CFDD';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX, cardY + cardHeaderH + 0.5);
  ctx.lineTo(cardX + cardW, cardY + cardHeaderH + 0.5);
  ctx.stroke();

  // Insignia retro dividida estilo 2010: [ n días ] | [ n bloques ]
  const daysText = `${activeDays.length} ${activeDays.length === 1 ? 'día' : 'días'}`;
  const blocksText = `${blocks.length} ${blocks.length === 1 ? 'bloque' : 'bloques'}`;
  ctx.font = `700 11.5px ${fontFamily}`;
  const leftSegW = Math.ceil(ctx.measureText(daysText).width) + 22;
  const rightSegW = Math.ceil(ctx.measureText(blocksText).width) + 22;
  const badgeW = leftSegW + rightSegW;
  const badgeH = 26;
  const badgeX = cardX + cardW - 18 - badgeW;
  const badgeY = cardY + Math.round((cardHeaderH - badgeH) / 2);

  // Sombra exterior de la insignia retro dividida
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
  ctx.shadowBlur = 2;
  ctx.shadowOffsetY = 1;
  drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 4);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Ambos segmentos con estilo plateado biselado (.tw-btn-secondary)
  ctx.save();
  drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 4);
  ctx.clip();

  const silverGrad = ctx.createLinearGradient(0, badgeY, 0, badgeY + badgeH);
  silverGrad.addColorStop(0, '#FFFFFF');
  silverGrad.addColorStop(0.5, '#F4F4F4');
  silverGrad.addColorStop(0.51, '#E7E7E7');
  silverGrad.addColorStop(1, '#DCDCDC');
  ctx.fillStyle = silverGrad;
  ctx.fillRect(badgeX, badgeY, badgeW, badgeH);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(badgeX, badgeY + 1, badgeW, 1);
  ctx.restore();

  // Borde exterior gris y línea divisoria vertical entre ambos segmentos
  ctx.save();
  drawRoundedRectPath(ctx, badgeX + 0.5, badgeY + 0.5, badgeW - 1, badgeH - 1, 4);
  ctx.strokeStyle = '#B4C4CE';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(badgeX + leftSegW + 0.5, badgeY + 1);
  ctx.lineTo(badgeX + leftSegW + 0.5, badgeY + badgeH - 1);
  ctx.stroke();
  ctx.restore();

  // Texto grabado de ambos segmentos con el mismo estilo
  ctx.save();
  ctx.font = `700 11.5px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(daysText, badgeX + leftSegW / 2, badgeY + badgeH / 2 + 1.5);
  ctx.fillStyle = '#333333';
  ctx.fillText(daysText, badgeX + leftSegW / 2, badgeY + badgeH / 2 + 0.5);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(blocksText, badgeX + leftSegW + rightSegW / 2, badgeY + badgeH / 2 + 1.5);
  ctx.fillStyle = '#333333';
  ctx.fillText(blocksText, badgeX + leftSegW + rightSegW / 2, badgeY + badgeH / 2 + 0.5);
  ctx.restore();

  // Título en relieve (.tw-emboss, sin cursiva ni asteriscos) y subtítulo de vigencia
  const titleMaxW = Math.max(180, badgeX - (cardX + 20) - 14);
  const fullHeaderName = variantInfo.hasVariants
    ? `${schedule.name || 'Horario'} · ${variantInfo.variantName}`
    : schedule.name || 'Horario';
  const titleText = fitTextWithEllipsis(ctx, fullHeaderName, titleMaxW);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 18px ${fontFamily}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillText(titleText, cardX + 20, cardY + 30);
  ctx.fillStyle = '#222222';
  ctx.fillText(titleText, cardX + 20, cardY + 29);

  ctx.font = `500 12px ${fontFamily}`;
  ctx.fillStyle = '#556677';
  ctx.fillText(
    fitTextWithEllipsis(ctx, formatScheduleRangeLabel(schedule), titleMaxW),
    cardX + 20,
    cardY + 49
  );

  // Fila de cabecera de columnas biselada (Hora + solo días con bloques)
  const colHdrY = cardY + cardHeaderH;
  const colHdrGrad = ctx.createLinearGradient(0, colHdrY, 0, colHdrY + colHeaderH);
  colHdrGrad.addColorStop(0, '#FFFFFF');
  colHdrGrad.addColorStop(0.5, '#F1F7FA');
  colHdrGrad.addColorStop(0.51, '#E2EEF5');
  colHdrGrad.addColorStop(1, '#D8E8F2');
  ctx.fillStyle = colHdrGrad;
  ctx.fillRect(cardX, colHdrY, cardW, colHeaderH);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillRect(cardX, colHdrY, cardW, 1);

  ctx.strokeStyle = '#B6CFDD';
  ctx.beginPath();
  ctx.moveTo(cardX, colHdrY + colHeaderH + 0.5);
  ctx.lineTo(cardX + cardW, colHdrY + colHeaderH + 0.5);
  ctx.stroke();

  const gridLeft = cardX + timeColW;
  const gridW = cardW - timeColW;
  const dayColW = gridW / activeDays.length;

  ctx.font = `700 11px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('HORA', cardX + timeColW / 2, colHdrY + colHeaderH / 2 + 1);
  ctx.fillStyle = '#667788';
  ctx.fillText('HORA', cardX + timeColW / 2, colHdrY + colHeaderH / 2);

  activeDays.forEach((day, idx) => {
    const colX = gridLeft + idx * dayColW;
    ctx.strokeStyle = '#C8DCE7';
    ctx.beginPath();
    ctx.moveTo(colX + 0.5, colHdrY);
    ctx.lineTo(colX + 0.5, colHdrY + colHeaderH);
    ctx.stroke();

    const dayLabel = day.longLabel.toUpperCase();
    ctx.font = `700 12px ${fontFamily}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(dayLabel, colX + dayColW / 2, colHdrY + colHeaderH / 2 + 1);
    ctx.fillStyle = '#222222';
    ctx.fillText(dayLabel, colX + dayColW / 2, colHdrY + colHeaderH / 2);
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

      // Sombra exterior sutil del bloque
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1;
      drawRoundedRectPath(ctx, bx, by, bw, bh, 5);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.restore();

      // Gradiente especular Web 2.0 + brillo interior blanco superior + texto
      ctx.save();
      drawRoundedRectPath(ctx, bx, by, bw, bh, 5);
      ctx.clip();

      const glossGrad = ctx.createLinearGradient(0, by, 0, by + bh);
      glossGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
      glossGrad.addColorStop(0.49, 'rgba(255, 255, 255, 0.06)');
      glossGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0.03)');
      glossGrad.addColorStop(1, 'rgba(0, 0, 0, 0.15)');
      ctx.fillStyle = glossGrad;
      ctx.fillRect(bx, by, bw, bh);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(bx, by, bw, Math.min(1.5, bh));

      // Contenido de texto recortado dentro del bloque
      const padX = 7;
      const padY = 5;
      const innerW = Math.max(8, bw - padX * 2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      let cursorY = by + padY;
      ctx.font = `700 12px ${fontFamily}`;
      const maxTitleLines = bh >= 64 ? 2 : 1;
      const titleMaxW = blk.alternation && bw >= 44 ? Math.max(8, innerW - 12) : innerW;
      const displayTitle =
        blk.shortTitle && !doesTextFitInLines(ctx, blk.title, titleMaxW, maxTitleLines)
          ? blk.shortTitle
          : blk.title;
      const titleLines = wrapLines(ctx, displayTitle, titleMaxW, maxTitleLines);
      const embossShadow = light ? 'rgba(255, 255, 255, 0.55)' : 'rgba(0, 0, 0, 0.34)';
      const embossDy = light ? 1 : -1;
      for (const line of titleLines) {
        if (cursorY + 13 > by + bh - 3) break;
        ctx.fillStyle = embossShadow;
        ctx.fillText(line, bx + padX, cursorY + embossDy);
        ctx.fillStyle = textColor;
        ctx.fillText(line, bx + padX, cursorY);
        cursorY += 14;
      }

      const subtitle = formatBlockSubtitle(blk);
      if (bh >= 36 && subtitle && cursorY + 12 <= by + bh - (bh >= 52 ? 15 : 4)) {
        ctx.save();
        ctx.globalAlpha = 0.92;
        ctx.font = `600 10.5px ${fontFamily}`;
        ctx.fillStyle = textColor;
        ctx.fillText(fitTextWithEllipsis(ctx, subtitle, innerW), bx + padX, cursorY + 1);
        ctx.restore();
        cursorY += 13;
      }

      if (bh >= 66 && blk.details && cursorY + 12 <= by + bh - 16) {
        ctx.save();
        ctx.globalAlpha = 0.86;
        ctx.font = `500 10px ${fontFamily}`;
        ctx.fillStyle = textColor;
        ctx.fillText(fitTextWithEllipsis(ctx, blk.details, innerW), bx + padX, cursorY + 1);
        ctx.restore();
      }

      if (bh >= 52) {
        ctx.save();
        ctx.globalAlpha = 0.84;
        ctx.font = `600 9.5px ${fontFamily}`;
        ctx.fillStyle = textColor;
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

      if (blk.alternation && bw >= 44) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.font = `700 ${blk.alternation.mode === 'overlap' ? '12.5px' : '9.5px'} ${fontFamily}`;
        ctx.fillStyle = textColor;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText(
          blk.alternation.mode === 'overlap' ? '?' : '⇄',
          bx + bw - 5,
          by + padY
        );
        ctx.restore();
      }

      ctx.restore();

      // Borde nítido del bloque (discontinuo sutil si es alternante)
      ctx.save();
      if (blk.alternation) {
        ctx.setLineDash([4, 3]);
      }
      drawRoundedRectPath(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 5);
      ctx.strokeStyle = blk.alternation ? 'rgba(0, 0, 0, 0.36)' : 'rgba(0, 0, 0, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  });

  ctx.restore(); // Fin clip interno tarjeta

  // Borde exterior de la tarjeta
  drawRoundedRectPath(ctx, cardX + 0.5, cardY + 0.5, cardW - 1, cardH - 1, cardR);
  ctx.strokeStyle = '#B6CFDD';
  ctx.lineWidth = 1;
  ctx.stroke();

  const fileName = variantInfo.hasVariants
    ? `horario-${slugifyFileName(schedule.name)}-${slugifyFileName(variantInfo.variantName)}.png`
    : `horario-${slugifyFileName(schedule.name)}.png`;

  if (isNativeAndroidApp() || Capacitor.isNativePlatform()) {
    const dataUrl = canvas.toDataURL('image/png');
    let saved = null;
    try {
      saved = await ScheduleExport.savePng({
        base64: dataUrl,
        fileName
      });
    } catch {
      saved = null;
    }

    try {
      const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const cached = await Filesystem.writeFile({
        path: fileName,
        data: base64Data,
        directory: Directory.Cache
      });
      await Share.share({
        title: schedule.name || 'Horario',
        text: `Horario: ${schedule.name || 'Mi diario'}`,
        files: [cached.uri],
        dialogTitle: 'Compartir horario PNG'
      });
    } catch {
      // No bloquear si el usuario cancela el panel de compartir
    }

    return {
      exported: true,
      fileName: saved?.fileName || fileName,
      daysCount: activeDays.length,
      savedLocation: saved?.location || 'Galería y compartido'
    };
  }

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
