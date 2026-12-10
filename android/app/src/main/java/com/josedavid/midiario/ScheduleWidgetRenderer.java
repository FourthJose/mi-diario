package com.josedavid.midiario;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.DashPathEffect;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.text.TextPaint;
import android.text.TextUtils;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Renderiza el horario fijo seleccionado sobre un Bitmap en estilo Twitter 2010
 * respetando que el alto renderizado nunca supere el ancho actual del widget.
 */
public final class ScheduleWidgetRenderer {

    private static final String[] DAYS_SHORT = {"LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"};
    private static final String[] DAYS_FULL = {"LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO", "DOMINGO"};
    private static final String[] MONTHS_ES = {
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
    };
    private static final int MAX_BITMAP_SIDE_PX = 960;

    private ScheduleWidgetRenderer() {}

    private static final class LaidOutBlock {
        ScheduleWidgetStore.WidgetBlock block;
        int startMin;
        int endMin;
        int colIndex;
        int totalCols;
    }

    public static Bitmap render(
            Context context,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            int weekStartDay,
            int widthDp,
            int heightDp
    ) {
        return render(context, schedule, selectedVariant, weekStartDay, widthDp, heightDp, true);
    }

    public static Bitmap render(
            Context context,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            int weekStartDay,
            int widthDp,
            int heightDp,
            boolean showChangeButton
    ) {
        float density = context.getResources().getDisplayMetrics().density;
        int safeWidthDp = Math.max(180, widthDp);
        int rawHeightDp = Math.max(110, heightDp);
        // Regla solicitada: alto máximo igual al ancho actual
        int clampedHeightDp = Math.min(rawHeightDp, safeWidthDp);

        float rawW = safeWidthDp * density;
        float rawH = clampedHeightDp * density;
        float maxSide = Math.max(rawW, rawH);
        float scaleFactor = maxSide > MAX_BITMAP_SIDE_PX ? (MAX_BITMAP_SIDE_PX / maxSide) : 1.0f;

        int bmpW = Math.max(240, Math.round(rawW * scaleFactor));
        int bmpH = Math.max(150, Math.round(rawH * scaleFactor));
        float pxPerDp = density * scaleFactor;

        Bitmap bitmap = Bitmap.createBitmap(bmpW, bmpH, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);

        float w = bmpW;
        float h = bmpH;
        // Radio exterior estándar de 28dp idéntico al widget de próxima clase
        float cornerR = Math.min(28f * pxPerDp, Math.min(w, h) * 0.48f);

        // Marco exterior redondeado de tarjeta
        RectF cardRect = new RectF(0.75f * pxPerDp, 0.75f * pxPerDp, w - 0.75f * pxPerDp, h - 0.75f * pxPerDp);
        Path cardPath = new Path();
        cardPath.addRoundRect(cardRect, cornerR, cornerR, Path.Direction.CW);

        Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        bgPaint.setColor(Color.WHITE);
        canvas.drawPath(cardPath, bgPaint);

        canvas.save();
        canvas.clipPath(cardPath);

        // Cabecera biselada Twitter 2010
        float headerH = Math.max(30f * pxPerDp, Math.min(34f * pxPerDp, h * 0.22f));
        Paint hdrPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        hdrPaint.setShader(new LinearGradient(
                0f, 0f, 0f, headerH,
                new int[]{0xFFFFFFFF, 0xFFF1F8FC, 0xFFE2F0F8, 0xFFD7EAF5},
                new float[]{0f, 0.48f, 0.51f, 1f},
                Shader.TileMode.CLAMP
        ));
        canvas.drawRect(0f, 0f, w, headerH, hdrPaint);

        Paint linePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        linePaint.setColor(0xFFB6CFDD);
        linePaint.setStrokeWidth(Math.max(1f, 1f * pxPerDp));
        canvas.drawLine(0f, headerH, w, headerH, linePaint);

        // Espacio reservado a la derecha para el botón nativo "Cambiar" (18dp alto, 14dp margen)
        float rightReserved = showChangeButton ? 70f * pxPerDp : 16f * pxPerDp;
        float leftPad = 16f * pxPerDp;

        TextPaint titlePaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        titlePaint.setColor(0xFF222222);
        titlePaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD));
        titlePaint.setTextSize(12.5f * pxPerDp);

        float titleY = headerH * 0.5f - (titlePaint.ascent() + titlePaint.descent()) * 0.5f;
        float availTitleW = Math.max(40f * pxPerDp, w - leftPad - rightReserved);

        String baseName = schedule.name != null ? schedule.name : "Horario";
        String fullTitle = (selectedVariant != null && selectedVariant.name != null && !selectedVariant.name.isEmpty())
                ? baseName + " · " + selectedVariant.name
                : baseName;

        CharSequence ellipsizedTitle = TextUtils.ellipsize(
                fullTitle,
                titlePaint,
                availTitleW,
                TextUtils.TruncateAt.END
        );
        canvas.drawText(ellipsizedTitle, 0, ellipsizedTitle.length(), leftPad, titleY, titlePaint);

        // Barrita delgada debajo del título:
        // - Horario próximo (fuera del periodo general) -> aviso de inicio próximo
        // - En periodo general activo + periodo de descanso activo -> aviso de descanso nombrado
        // (Fuera del periodo general nunca se muestra aviso de periodo libre)
        boolean isUpcoming = "upcoming".equals(schedule.status);
        ScheduleWidgetStore.WidgetFreePeriod activeFreePeriod =
                "active".equals(schedule.status) ? findActiveFreePeriod(schedule, LocalDate.now()) : null;
        boolean showNoticeBar = isUpcoming || activeFreePeriod != null;
        float upcomingBarH = showNoticeBar ? 17f * pxPerDp : 0f;
        if (showNoticeBar) {
            float barTop = headerH;
            float barBottom = headerH + upcomingBarH;

            Paint upBg = new Paint();
            upBg.setColor(0xFFFFF8DF);
            canvas.drawRect(0f, barTop, w, barBottom, upBg);

            Paint upLine = new Paint(Paint.ANTI_ALIAS_FLAG);
            upLine.setColor(0xFFE5CE82);
            upLine.setStrokeWidth(Math.max(1f, 0.9f * pxPerDp));
            canvas.drawLine(0f, barBottom, w, barBottom, upLine);

            // Símbolo vectorial de calendario en #B07D12
            float iconSize = 8.5f * pxPerDp;
            float iconX = leftPad;
            float iconY = barTop + (upcomingBarH - iconSize) * 0.5f + 0.4f * pxPerDp;
            Paint iconStroke = new Paint(Paint.ANTI_ALIAS_FLAG);
            iconStroke.setStyle(Paint.Style.STROKE);
            iconStroke.setStrokeWidth(Math.max(1f, 1.0f * pxPerDp));
            iconStroke.setColor(0xFFB07D12);
            RectF calRect = new RectF(iconX, iconY + 1.2f * pxPerDp, iconX + iconSize, iconY + iconSize);
            canvas.drawRoundRect(calRect, 1.4f * pxPerDp, 1.4f * pxPerDp, iconStroke);
            canvas.drawLine(iconX, iconY + 3.6f * pxPerDp, iconX + iconSize, iconY + 3.6f * pxPerDp, iconStroke);
            canvas.drawLine(iconX + iconSize * 0.30f, iconY, iconX + iconSize * 0.30f, iconY + 2.0f * pxPerDp, iconStroke);
            canvas.drawLine(iconX + iconSize * 0.70f, iconY, iconX + iconSize * 0.70f, iconY + 2.0f * pxPerDp, iconStroke);

            String boldPart;
            String normalPart;
            if (isUpcoming) {
                long daysUntil = schedule.daysUntilStart;
                if (daysUntil <= 0) {
                    LocalDate sDate = parseDateSafe(schedule.startDate);
                    LocalDate today = LocalDate.now();
                    if (sDate != null && sDate.isAfter(today)) {
                        daysUntil = ChronoUnit.DAYS.between(today, sDate);
                    }
                }
                if (daysUntil < 1) daysUntil = 1;

                String dayMonthEs = formatDayAndMonthEs(schedule.startDate);
                boldPart = "Horario próximo.";
                normalPart = " Este horario inicia en "
                        + daysUntil + (daysUntil == 1 ? " día" : " días")
                        + (dayMonthEs != null ? " (" + dayMonthEs + ")" : "");
            } else {
                String fpName = activeFreePeriod.name != null ? activeFreePeriod.name.trim() : "Descanso";
                boldPart = "Periodo de descanso:";
                normalPart = " " + fpName;
            }

            TextPaint upBoldPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
            upBoldPaint.setColor(0xFF7A5908);
            upBoldPaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD));
            upBoldPaint.setTextSize(8f * pxPerDp);

            TextPaint upNormalPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
            upNormalPaint.setColor(0xFF7A5908);
            upNormalPaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL));
            upNormalPaint.setTextSize(8f * pxPerDp);

            float textX = iconX + iconSize + 4.5f * pxPerDp;
            float textY = barTop + upcomingBarH * 0.5f - (upBoldPaint.ascent() + upBoldPaint.descent()) * 0.5f;
            float boldW = upBoldPaint.measureText(boldPart);
            float maxTextW = Math.max(20f * pxPerDp, w - textX - leftPad);

            if (boldW >= maxTextW) {
                CharSequence fitBold = TextUtils.ellipsize(boldPart, upBoldPaint, maxTextW, TextUtils.TruncateAt.END);
                canvas.drawText(fitBold, 0, fitBold.length(), textX, textY, upBoldPaint);
            } else {
                canvas.drawText(boldPart, textX, textY, upBoldPaint);
                CharSequence fitNorm = TextUtils.ellipsize(
                        normalPart,
                        upNormalPaint,
                        Math.max(10f * pxPerDp, maxTextW - boldW),
                        TextUtils.TruncateAt.END
                );
                canvas.drawText(fitNorm, 0, fitNorm.length(), textX + boldW, textY, upNormalPaint);
            }
        }
        float topContentY = headerH + upcomingBarH;

        // Evaluar semana alterna (A/B o vacía) y bloques de la variante elegida
        LocalDate todayDate = LocalDate.now();
        String currentCycleWeek = computeAlternatingCycleWeek(schedule, todayDate, weekStartDay);
        boolean isCycleEmpty = schedule.altWeeksEnabled
                && (("A".equals(currentCycleWeek) && schedule.altWeekAEmpty)
                        || ("B".equals(currentCycleWeek) && schedule.altWeekBEmpty));

        List<ScheduleWidgetStore.WidgetBlock> sourceBlocks =
                selectedVariant != null ? selectedVariant.blocks : schedule.blocks;
        List<ScheduleWidgetStore.WidgetBlock> activeBlocks = isCycleEmpty
                ? Collections.emptyList()
                : filterBlocksForCurrentWeek(
                        sourceBlocks,
                        schedule,
                        weekStartDay,
                        currentCycleWeek
                );

        // Agrupar bloques por día canónico (0=Lunes .. 6=Domingo) respetando días operativos
        List<List<ScheduleWidgetStore.WidgetBlock>> rawByDay = new ArrayList<>(7);
        for (int i = 0; i < 7; i++) {
            rawByDay.add(new ArrayList<>());
        }
        for (ScheduleWidgetStore.WidgetBlock blk : activeBlocks) {
            int d = Math.max(0, Math.min(6, blk.dayOfWeek));
            if (schedule.operatingDays != null && !schedule.operatingDays.isEmpty()
                    && !schedule.operatingDays.contains(d)) {
                continue;
            }
            rawByDay.get(d).add(blk);
        }

        int normStart = ((weekStartDay % 7) + 7) % 7;
        List<Integer> activeDays = new ArrayList<>();
        for (int i = 0; i < 7; i++) {
            int dow = (normStart + i) % 7;
            if (!rawByDay.get(dow).isEmpty()) {
                activeDays.add(dow);
            }
        }

        if (activeDays.isEmpty()) {
            TextPaint emptyPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
            emptyPaint.setColor(0xFF667788);
            emptyPaint.setTextSize(11.5f * pxPerDp);
            emptyPaint.setTextAlign(Paint.Align.CENTER);
            String emptyMsg = isCycleEmpty
                    ? ("Semana " + currentCycleWeek + " libre (sin clases esta semana).")
                    : "Este horario aún no tiene bloques.";
            canvas.drawText(
                    emptyMsg,
                    w * 0.5f,
                    topContentY + (h - topContentY) * 0.5f,
                    emptyPaint
            );
            canvas.restore();
            drawCardBorder(canvas, cardPath, pxPerDp);
            return bitmap;
        }

        // Rango horario autoajustado a los bloques activos (±30 min, mínimo 2 horas)
        int minStart = Integer.MAX_VALUE;
        int maxEnd = Integer.MIN_VALUE;
        for (ScheduleWidgetStore.WidgetBlock blk : activeBlocks) {
            int s = Math.max(0, blk.startMin);
            int e = Math.min(1440, Math.max(s + 30, blk.endMin));
            if (s < minStart) minStart = s;
            if (e > maxEnd) maxEnd = e;
        }
        int startMin;
        int endMin;
        if (minStart == Integer.MAX_VALUE || maxEnd == Integer.MIN_VALUE) {
            startMin = Math.max(0, schedule.operatingStartMin);
            endMin = Math.min(1440, Math.max(startMin + 60, schedule.operatingEndMin));
        } else {
            startMin = Math.max(0, (minStart / 30) * 30 - 30);
            endMin = Math.min(1440, ((maxEnd + 29) / 30) * 30 + 30);
            if (endMin - startMin < 120) {
                int deficit = 120 - (endMin - startMin);
                int before = Math.min(startMin, (deficit / 60) * 30);
                startMin -= before;
                endMin = Math.min(1440, startMin + 120);
                if (endMin - startMin < 120) {
                    startMin = Math.max(0, endMin - 120);
                }
            }
        }
        int totalMinutes = Math.max(60, endMin - startMin);
        int totalSlots = Math.max(2, Math.round(totalMinutes / 30f));

        TextPaint axisPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        axisPaint.setColor(0xFF445566);
        axisPaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD));
        axisPaint.setTextSize(8f * pxPerDp);
        axisPaint.setTextAlign(Paint.Align.RIGHT);

        // Fila de días
        float colHeaderH = Math.max(18f * pxPerDp, 22f * pxPerDp);
        float measuredHourW = axisPaint.measureText("12 PM");
        float timeColW = Math.max(measuredHourW + 8f * pxPerDp, Math.min(48f * pxPerDp, w * 0.16f));
        float gridLeft = timeColW;
        float gridRight = w - 6f * pxPerDp;
        float gridW = Math.max(60f * pxPerDp, gridRight - gridLeft);
        float dayColW = gridW / activeDays.size();

        Paint colHdrPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        colHdrPaint.setShader(new LinearGradient(
                0f, topContentY, 0f, topContentY + colHeaderH,
                new int[]{0xFFF4FAFD, 0xFFE5F1F8},
                null,
                Shader.TileMode.CLAMP
        ));
        canvas.drawRect(0f, topContentY, w, topContentY + colHeaderH, colHdrPaint);
        canvas.drawLine(0f, topContentY + colHeaderH, w, topContentY + colHeaderH, linePaint);

        TextPaint colTextPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        colTextPaint.setColor(0xFF222222);
        colTextPaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD));
        colTextPaint.setTextSize(9.5f * pxPerDp);
        colTextPaint.setTextAlign(Paint.Align.CENTER);

        TextPaint timeHdrPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        timeHdrPaint.setColor(0xFF667788);
        timeHdrPaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD));
        timeHdrPaint.setTextSize(8.5f * pxPerDp);
        timeHdrPaint.setTextAlign(Paint.Align.CENTER);

        float colTextY = topContentY + colHeaderH * 0.5f - (colTextPaint.ascent() + colTextPaint.descent()) * 0.5f;
        canvas.drawText("HORA", timeColW * 0.5f, colTextY, timeHdrPaint);

        Paint vSepPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        vSepPaint.setColor(0xFFD5E2E9);
        vSepPaint.setStrokeWidth(Math.max(1f, 0.8f * pxPerDp));

        for (int i = 0; i < activeDays.size(); i++) {
            int dow = activeDays.get(i);
            float cx = gridLeft + i * dayColW;
            canvas.drawLine(cx, topContentY, cx, h, vSepPaint);
            String label = dayColW >= 78f * pxPerDp ? DAYS_FULL[dow] : DAYS_SHORT[dow];
            canvas.drawText(label, cx + dayColW * 0.5f, colTextY, colTextPaint);
        }

        // Cuerpo horario (con margen inferior suave para que las esquinas de 28dp no recorten bloques)
        float bodyTop = topContentY + colHeaderH;
        float bodyH = Math.max(40f * pxPerDp, h - bodyTop - 10f * pxPerDp);
        float slotH = bodyH / totalSlots;

        Paint timeColBg = new Paint();
        timeColBg.setColor(0xFFFAFCFD);
        canvas.drawRect(0f, bodyTop, gridLeft, h, timeColBg);
        canvas.drawLine(gridLeft, bodyTop, gridLeft, h, vSepPaint);

        Paint hourLinePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        hourLinePaint.setColor(0xFFDCE7EE);
        hourLinePaint.setStrokeWidth(Math.max(1f, 0.8f * pxPerDp));

        Paint halfLinePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        halfLinePaint.setColor(0xFFEEF4F8);
        halfLinePaint.setStrokeWidth(Math.max(1f, 0.7f * pxPerDp));
        halfLinePaint.setPathEffect(new DashPathEffect(new float[]{3f * pxPerDp, 3f * pxPerDp}, 0f));

        float hourPx = slotH * 2f;
        int hourStep = hourPx < 13f * pxPerDp ? 3 : (hourPx < 22f * pxPerDp ? 2 : 1);

        for (int s = 0; s < totalSlots; s++) {
            int m = startMin + s * 30;
            float y = bodyTop + s * slotH;
            boolean isHour = (m % 60) == 0;

            if (s > 0) {
                canvas.drawLine(0f, y, w, y, isHour ? hourLinePaint : halfLinePaint);
            }

            if (isHour && ((m / 60) % hourStep == 0)) {
                String lbl = formatCompactHour(m);
                float lblY = y - axisPaint.ascent() + 1.5f * pxPerDp;
                if (lblY < h - 2f * pxPerDp) {
                    canvas.drawText(lbl, gridLeft - 4f * pxPerDp, lblY, axisPaint);
                }
            }
        }

        // Bloques de horario por día activo
        for (int i = 0; i < activeDays.size(); i++) {
            int dow = activeDays.get(i);
            float colX = gridLeft + i * dayColW;
            List<LaidOutBlock> laidOut = computeOverlapLayout(rawByDay.get(dow));

            for (LaidOutBlock entry : laidOut) {
                int cStart = Math.max(startMin, entry.startMin);
                int cEnd = Math.min(endMin, entry.endMin);
                if (cEnd <= cStart) continue;

                float topOff = ((cStart - startMin) / (float) totalMinutes) * bodyH;
                float rawBh = ((cEnd - cStart) / (float) totalMinutes) * bodyH;

                float subW = dayColW / Math.max(1, entry.totalCols);
                float padX = Math.min(2f * pxPerDp, subW * 0.08f);
                float bx = colX + entry.colIndex * subW + padX;
                float bw = Math.max(6f * pxPerDp, subW - padX * 2f);
                float by = bodyTop + topOff + 1f * pxPerDp;
                float bh = Math.max(10f * pxPerDp, rawBh - 2f * pxPerDp);

                int bgColor = parseColorSafe(entry.block.color);
                boolean lightBg = isLightColor(bgColor);
                int textColor = lightBg ? 0xFF1F2428 : 0xFFFFFFFF;

                RectF bRect = new RectF(bx, by, bx + bw, by + bh);
                Path bPath = new Path();
                float br = 4f * pxPerDp;
                bPath.addRoundRect(bRect, br, br, Path.Direction.CW);

                Paint blkFill = new Paint(Paint.ANTI_ALIAS_FLAG);
                blkFill.setColor(bgColor);
                canvas.drawPath(bPath, blkFill);

                canvas.save();
                canvas.clipPath(bPath);

                // Brillo especular retro Web 2.0
                Paint gloss = new Paint(Paint.ANTI_ALIAS_FLAG);
                gloss.setShader(new LinearGradient(
                        0f, by, 0f, by + bh,
                        new int[]{0x44FFFFFF, 0x0FFFFFFF, 0x08000000, 0x24000000},
                        new float[]{0f, 0.49f, 0.5f, 1f},
                        Shader.TileMode.CLAMP
                ));
                canvas.drawRect(bRect, gloss);

                float innerPad = 3.5f * pxPerDp;
                float innerW = Math.max(4f * pxPerDp, bw - innerPad * 2f);

                boolean isVariable = entry.block.altMode != null && !entry.block.altMode.isEmpty();
                boolean isUncertain = "overlap".equals(entry.block.altMode);
                boolean isSpecificWeeks = "specific_weeks".equals(entry.block.altMode);

                TextPaint blkTitlePaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
                blkTitlePaint.setColor(textColor);
                blkTitlePaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD));
                blkTitlePaint.setTextSize(bh < 18f * pxPerDp ? 8f * pxPerDp : 9.2f * pxPerDp);

                float textBaseline = by + 2.5f * pxPerDp - blkTitlePaint.ascent();
                float titleMaxW = innerW;
                if (isVariable && bw >= 26f * pxPerDp) {
                    float titleCenterY = textBaseline + (blkTitlePaint.ascent() + blkTitlePaint.descent()) * 0.5f;
                    if (isSpecificWeeks) {
                        float iconSize = (bh < 18f * pxPerDp ? 7.4f : 8.4f) * pxPerDp;
                        titleMaxW = Math.max(4f * pxPerDp, innerW - iconSize - 2.5f * pxPerDp);
                        drawSpecificWeeksIcon(
                                canvas,
                                bx + bw - innerPad - iconSize,
                                titleCenterY - iconSize * 0.5f,
                                iconSize,
                                pxPerDp,
                                textColor
                        );
                    } else {
                        String symStr = isUncertain ? "?" : "⇄";
                        TextPaint symPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
                        symPaint.setColor(textColor);
                        symPaint.setAlpha(205);
                        symPaint.setTypeface(Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD));
                        symPaint.setTextSize(
                                isUncertain
                                        ? (bh < 18f * pxPerDp ? 10.4f : 12.0f) * pxPerDp
                                        : (bh < 18f * pxPerDp ? 7.8f : 8.8f) * pxPerDp
                        );
                        symPaint.setTextAlign(Paint.Align.RIGHT);
                        float symW = symPaint.measureText(symStr);
                        titleMaxW = Math.max(4f * pxPerDp, innerW - symW - 2.5f * pxPerDp);
                        float symBaseline = titleCenterY - (symPaint.ascent() + symPaint.descent()) * 0.5f;
                        canvas.drawText(symStr, bx + bw - innerPad, symBaseline, symPaint);
                    }
                }

                CharSequence fitTitle = TextUtils.ellipsize(
                        resolveBlockTitle(entry.block, blkTitlePaint, titleMaxW),
                        blkTitlePaint,
                        titleMaxW,
                        TextUtils.TruncateAt.END
                );
                canvas.drawText(fitTitle, 0, fitTitle.length(), bx + innerPad, textBaseline, blkTitlePaint);

                String sub = entry.block.subtitle != null ? entry.block.subtitle.trim() : "";
                if (!sub.isEmpty() && bh >= 24f * pxPerDp) {
                    TextPaint blkSubPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
                    blkSubPaint.setColor(textColor);
                    blkSubPaint.setAlpha(225);
                    blkSubPaint.setTextSize(7.8f * pxPerDp);
                    float subY = textBaseline + blkTitlePaint.descent() - blkSubPaint.ascent() + 1f * pxPerDp;
                    if (subY <= by + bh - 2f * pxPerDp) {
                        CharSequence fitSub = TextUtils.ellipsize(sub, blkSubPaint, innerW, TextUtils.TruncateAt.END);
                        canvas.drawText(fitSub, 0, fitSub.length(), bx + innerPad, subY, blkSubPaint);
                    }
                }

                canvas.restore();

                Paint blkBorder = new Paint(Paint.ANTI_ALIAS_FLAG);
                blkBorder.setStyle(Paint.Style.STROKE);
                blkBorder.setStrokeWidth(Math.max(1f, (isVariable ? 1.0f : 0.8f) * pxPerDp));
                blkBorder.setColor(isVariable ? 0x62000000 : 0x45000000);
                if (isVariable) {
                    blkBorder.setPathEffect(new DashPathEffect(new float[]{3.5f * pxPerDp, 2.5f * pxPerDp}, 0f));
                }
                canvas.drawPath(bPath, blkBorder);
            }
        }

        canvas.restore();
        drawCardBorder(canvas, cardPath, pxPerDp);
        return bitmap;
    }

    private static String resolveBlockTitle(
            ScheduleWidgetStore.WidgetBlock blk,
            TextPaint paint,
            float maxWidth
    ) {
        String full = (blk != null && blk.title != null && !blk.title.trim().isEmpty())
                ? blk.title.trim()
                : "Bloque";
        String shortStr = (blk != null && blk.shortTitle != null) ? blk.shortTitle.trim() : "";
        if (!shortStr.isEmpty() && !shortStr.equals(full) && paint != null && paint.measureText(full) > maxWidth) {
            return shortStr;
        }
        return full;
    }

    private static void drawCardBorder(Canvas canvas, Path cardPath, float pxPerDp) {
        Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        borderPaint.setStyle(Paint.Style.STROKE);
        borderPaint.setStrokeWidth(Math.max(1.2f, 1.5f * pxPerDp));
        borderPaint.setColor(0xFF96BDD4);
        canvas.drawPath(cardPath, borderPaint);
    }

    private static void drawSpecificWeeksIcon(
            Canvas canvas,
            float left,
            float top,
            float size,
            float pxPerDp,
            int color
    ) {
        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeCap(Paint.Cap.ROUND);
        stroke.setStrokeJoin(Paint.Join.ROUND);
        stroke.setStrokeWidth(Math.max(0.85f, 0.9f * pxPerDp));
        stroke.setColor(color);
        stroke.setAlpha(205);

        RectF body = new RectF(left, top + size * 0.16f, left + size, top + size);
        canvas.drawRoundRect(body, 1.3f * pxPerDp, 1.3f * pxPerDp, stroke);
        canvas.drawLine(left, top + size * 0.42f, left + size, top + size * 0.42f, stroke);
        canvas.drawLine(left + size * 0.30f, top, left + size * 0.30f, top + size * 0.24f, stroke);
        canvas.drawLine(left + size * 0.70f, top, left + size * 0.70f, top + size * 0.24f, stroke);
        canvas.drawLine(
                left + size * 0.22f,
                top + size * 0.64f,
                left + size * 0.62f,
                top + size * 0.64f,
                stroke
        );
        canvas.drawLine(
                left + size * 0.40f,
                top + size * 0.82f,
                left + size * 0.78f,
                top + size * 0.82f,
                stroke
        );
    }

    private static String formatCompactHour(int minutes) {
        int clamped = Math.max(0, Math.min(1440, minutes));
        if (clamped == 1440) return "12 AM";
        int h24 = clamped / 60;
        String suffix = h24 >= 12 ? " PM" : " AM";
        int h12 = h24 % 12 == 0 ? 12 : h24 % 12;
        return h12 + suffix;
    }

    private static LocalDate parseDateSafe(String iso) {
        if (iso == null || iso.trim().length() != 10) return null;
        try {
            return LocalDate.parse(iso.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private static String formatDayAndMonthEs(String iso) {
        LocalDate d = parseDateSafe(iso);
        if (d == null) return null;
        int mIdx = d.getMonthValue() - 1;
        if (mIdx < 0 || mIdx >= MONTHS_ES.length) return null;
        return d.getDayOfMonth() + " de " + MONTHS_ES[mIdx];
    }

    private static int computePeriodWeekNumber(
            LocalDate today,
            String startDateIso,
            String endDateIso,
            int weekStartDay
    ) {
        LocalDate start = parseDateSafe(startDateIso);
        LocalDate end = parseDateSafe(endDateIso);
        if (start == null || end == null || start.isAfter(end)) return 1;
        if (today.isBefore(start) || today.isAfter(end)) return 1;
        int normStart = ((weekStartDay % 7) + 7) % 7;
        int startDow = (start.getDayOfWeek().getValue() + 6) % 7;
        int offset = (startDow - normStart + 7) % 7;
        LocalDate firstAnchor = start.minusDays(offset);
        long diffDays = ChronoUnit.DAYS.between(firstAnchor, today);
        return Math.max(1, (int) (diffDays / 7L) + 1);
    }

    private static ScheduleWidgetStore.WidgetFreePeriod findActiveFreePeriod(
            ScheduleWidgetStore.WidgetSchedule schedule,
            LocalDate today
    ) {
        if (schedule == null || today == null || schedule.freePeriods == null || schedule.freePeriods.isEmpty()) {
            return null;
        }
        String todayIso = today.toString();
        for (ScheduleWidgetStore.WidgetFreePeriod fp : schedule.freePeriods) {
            if (fp != null && fp.startDate != null && fp.endDate != null
                    && todayIso.compareTo(fp.startDate) >= 0
                    && todayIso.compareTo(fp.endDate) <= 0) {
                return fp;
            }
        }
        return null;
    }

    private static String computeAlternatingCycleWeek(
            ScheduleWidgetStore.WidgetSchedule schedule,
            LocalDate targetDate,
            int weekStartDay
    ) {
        if (schedule == null || !schedule.altWeeksEnabled || targetDate == null) return "A";
        LocalDate ref = parseDateSafe(schedule.altWeeksRefDate);
        if (ref == null) ref = parseDateSafe(schedule.startDate);
        if (ref == null) return "A";

        int normStart = ((weekStartDay % 7) + 7) % 7;
        int refDow = (ref.getDayOfWeek().getValue() + 6) % 7;
        int targetDow = (targetDate.getDayOfWeek().getValue() + 6) % 7;
        LocalDate refAnchor = ref.minusDays((refDow - normStart + 7) % 7);
        LocalDate targetAnchor = targetDate.minusDays((targetDow - normStart + 7) % 7);
        long weeksDiff = ChronoUnit.DAYS.between(refAnchor, targetAnchor) / 7L;
        return Math.floorMod(weeksDiff, 2L) == 0 ? "A" : "B";
    }

    private static List<ScheduleWidgetStore.WidgetBlock> filterBlocksForCurrentWeek(
            List<ScheduleWidgetStore.WidgetBlock> sourceBlocks,
            ScheduleWidgetStore.WidgetSchedule schedule,
            int weekStartDay,
            String currentCycleWeek
    ) {
        if (sourceBlocks == null || sourceBlocks.isEmpty()) return Collections.emptyList();
        int currentWeek = computePeriodWeekNumber(
                LocalDate.now(),
                schedule.startDate,
                schedule.endDate,
                weekStartDay
        );
        List<ScheduleWidgetStore.WidgetBlock> out = new ArrayList<>();
        for (ScheduleWidgetStore.WidgetBlock blk : sourceBlocks) {
            if (blk == null) continue;
            if (schedule.altWeeksEnabled) {
                String wc = blk.weekCycle != null ? blk.weekCycle : "all";
                if (!"all".equals(wc) && !wc.equals(currentCycleWeek)) {
                    continue;
                }
            }
            String mode = blk.altMode != null ? blk.altMode : "";
            if (mode.isEmpty() || "overlap".equals(mode)) {
                out.add(blk);
            } else if ("interleaved".equals(mode)) {
                boolean wantPrimary = (currentWeek % 2) == 1;
                if ((wantPrimary && "A".equals(blk.altSide)) || (!wantPrimary && "B".equals(blk.altSide))) {
                    out.add(blk);
                }
            } else if ("specific_weeks".equals(mode)) {
                boolean useSecondary = blk.altWeeks != null && blk.altWeeks.contains(currentWeek);
                if ((useSecondary && "B".equals(blk.altSide)) || (!useSecondary && "A".equals(blk.altSide))) {
                    out.add(blk);
                }
            } else {
                out.add(blk);
            }
        }
        return out;
    }

    private static int parseColorSafe(String hex) {
        if (hex == null || hex.trim().isEmpty()) return 0xFF0084B4;
        try {
            return Color.parseColor(hex.trim());
        } catch (Exception e) {
            return 0xFF0084B4;
        }
    }

    private static boolean isLightColor(int color) {
        double r = Color.red(color) / 255.0;
        double g = Color.green(color) / 255.0;
        double b = Color.blue(color) / 255.0;
        double lum = 0.299 * r + 0.587 * g + 0.114 * b;
        return lum > 0.68;
    }

    private static List<LaidOutBlock> computeOverlapLayout(List<ScheduleWidgetStore.WidgetBlock> items) {
        if (items == null || items.isEmpty()) return Collections.emptyList();
        List<LaidOutBlock> normalized = new ArrayList<>();
        for (ScheduleWidgetStore.WidgetBlock b : items) {
            LaidOutBlock entry = new LaidOutBlock();
            entry.block = b;
            entry.startMin = Math.max(0, Math.min(1410, b.startMin));
            entry.endMin = Math.max(entry.startMin + 15, Math.min(1440, b.endMin));
            normalized.add(entry);
        }
        Collections.sort(normalized, (a, b) -> {
            int cmp = Integer.compare(a.startMin, b.startMin);
            return cmp != 0 ? cmp : Integer.compare(b.endMin - b.startMin, a.endMin - a.startMin);
        });

        List<List<LaidOutBlock>> clusters = new ArrayList<>();
        List<LaidOutBlock> current = new ArrayList<>();
        int clusterMaxEnd = -1;
        for (LaidOutBlock item : normalized) {
            if (current.isEmpty() || item.startMin < clusterMaxEnd) {
                current.add(item);
                clusterMaxEnd = Math.max(clusterMaxEnd, item.endMin);
            } else {
                clusters.add(current);
                current = new ArrayList<>();
                current.add(item);
                clusterMaxEnd = item.endMin;
            }
        }
        if (!current.isEmpty()) clusters.add(current);

        List<LaidOutBlock> out = new ArrayList<>();
        for (List<LaidOutBlock> cluster : clusters) {
            List<Integer> colEnds = new ArrayList<>();
            for (LaidOutBlock item : cluster) {
                int colIdx = -1;
                for (int c = 0; c < colEnds.size(); c++) {
                    if (colEnds.get(c) <= item.startMin) {
                        colIdx = c;
                        colEnds.set(c, item.endMin);
                        break;
                    }
                }
                if (colIdx == -1) {
                    colIdx = colEnds.size();
                    colEnds.add(item.endMin);
                }
                item.colIndex = colIdx;
            }
            int totalCols = Math.max(1, colEnds.size());
            for (LaidOutBlock item : cluster) {
                item.totalCols = totalCols;
                out.add(item);
            }
        }
        return out;
    }
}
