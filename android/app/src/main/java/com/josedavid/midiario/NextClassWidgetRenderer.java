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
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * Renderiza el widget de "Clase actual y siguiente" con estética clásica Twitter 2010
 * y radio exterior estándar de 28dp.
 *
 * Solo muestra clases en curso y siguientes cuando el horario está en su periodo activo;
 * fuera de periodo muestra el aviso correspondiente y cuál es el próximo horario en iniciar.
 */
public final class NextClassWidgetRenderer {

    private static final String[] DAYS_SHORT_CAP = {"Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"};
    private static final String[] DAYS_LONG_CAP = {"Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"};
    private static final String[] MONTHS_ES = {
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
    };

    private static final int MAX_BITMAP_SIDE_PX = 1080;
    private static final int MAX_BITMAP_PIXELS = 850_000;

    private NextClassWidgetRenderer() {}

    public static final class ClassOccurrence {
        public ScheduleWidgetStore.WidgetBlock block;
        public LocalDate date;
        public int dayOffset;
    }

    public static final class ResolvedState {
        public String scheduleStatus = "active";
        public long daysUntilStart = 0;
        public ScheduleWidgetStore.WidgetSchedule nextUpcomingSchedule = null;
        public ScheduleWidgetStore.WidgetVariant nextUpcomingVariant = null;
        public long nextUpcomingDaysUntil = 0;
        public boolean hasAnyBlocks = false;
        public boolean inOperation = false;
        public String outOfOperationReason = "";
        public ScheduleWidgetStore.WidgetFreePeriod activeFreePeriod = null;
        public String currentCycleWeek = "A";
        public boolean isEmptyAlternatingWeek = false;
        public String nextClassOutOfOpLabel = "";
        public int weekStartDay = 0;
        public ClassOccurrence current = null;
        public ClassOccurrence next = null;
        public List<ClassOccurrence> later = new ArrayList<>();
        public int remainingTodayCount = 0;
        public int totalTodayCount = 0;
        public int nowMinutes = 0;
        public long nextTransitionEpochMs = 0L;
    }

    public static final class RenderResult {
        public Bitmap bitmap;
        public long nextTransitionEpochMs;
    }

    public static Bitmap render(
            Context context,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            int weekStartDay,
            int widthDp,
            int heightDp
    ) {
        return renderWithMeta(context, schedule, selectedVariant, null, weekStartDay, widthDp, heightDp).bitmap;
    }

    public static RenderResult renderWithMeta(
            Context context,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            int weekStartDay,
            int widthDp,
            int heightDp
    ) {
        return renderWithMeta(context, schedule, selectedVariant, null, weekStartDay, widthDp, heightDp);
    }

    public static RenderResult renderWithMeta(
            Context context,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            ScheduleWidgetStore.WidgetSchedule nextUpcomingSchedule,
            int weekStartDay,
            int widthDp,
            int heightDp
    ) {
        return renderWithMeta(
                context,
                schedule,
                selectedVariant,
                nextUpcomingSchedule,
                weekStartDay,
                widthDp,
                heightDp,
                true
        );
    }

    public static RenderResult renderWithMeta(
            Context context,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            ScheduleWidgetStore.WidgetSchedule nextUpcomingSchedule,
            int weekStartDay,
            int widthDp,
            int heightDp,
            boolean showChangeButton
    ) {
        ResolvedState state = resolveState(schedule, selectedVariant, nextUpcomingSchedule, weekStartDay);

        float density = context.getResources().getDisplayMetrics().density;
        int safeWidthDp = Math.max(110, widthDp);
        int safeHeightDp = Math.max(40, heightDp);

        float rawW = safeWidthDp * density;
        float rawH = safeHeightDp * density;

        float scaleFactor = 1.0f;
        float maxSide = Math.max(rawW, rawH);
        if (maxSide > MAX_BITMAP_SIDE_PX) {
            scaleFactor = Math.min(scaleFactor, MAX_BITMAP_SIDE_PX / maxSide);
        }
        float rawPixels = rawW * rawH;
        if (rawPixels > MAX_BITMAP_PIXELS) {
            scaleFactor = Math.min(scaleFactor, (float) Math.sqrt(MAX_BITMAP_PIXELS / rawPixels));
        }

        int bmpW = Math.max(160, Math.round(rawW * scaleFactor));
        int bmpH = Math.max(60, Math.round(rawH * scaleFactor));
        float px = density * scaleFactor;

        Bitmap bitmap = Bitmap.createBitmap(bmpW, bmpH, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);

        float w = bmpW;
        float h = bmpH;
        // Radio exterior estándar de 28dp idéntico al widget de Horario
        float cornerR = Math.min(28f * px, Math.min(w, h) * 0.48f);

        RectF cardRect = new RectF(0.75f * px, 0.75f * px, w - 0.75f * px, h - 0.75f * px);
        Path cardPath = new Path();
        cardPath.addRoundRect(cardRect, cornerR, cornerR, Path.Direction.CW);

        Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        bgPaint.setColor(Color.WHITE);
        canvas.drawPath(cardPath, bgPaint);

        canvas.save();
        canvas.clipPath(cardPath);

        // Fondo sutil azul hielo Twitter 2010
        Paint washPaint = new Paint();
        washPaint.setShader(new LinearGradient(
                0f, 0f, 0f, h,
                0xFFFFFFFF, 0xFFF5FAFD,
                Shader.TileMode.CLAMP
        ));
        canvas.drawRect(0f, 0f, w, h, washPaint);

        if (!"active".equals(state.scheduleStatus)) {
            drawOutOfPeriodLayout(
                    canvas, w, h, px, safeWidthDp, safeHeightDp,
                    schedule, selectedVariant, state, showChangeButton
            );
        } else if (safeHeightDp < 118) {
            drawCompactStrip(
                    canvas, w, h, px, safeWidthDp, safeHeightDp,
                    schedule, state, showChangeButton
            );
        } else if (safeHeightDp < 188) {
            drawMediumLayout(
                    canvas, w, h, px, safeWidthDp, safeHeightDp,
                    schedule, selectedVariant, state, showChangeButton
            );
        } else {
            drawLargeLayout(
                    canvas, w, h, px, safeWidthDp, safeHeightDp,
                    schedule, selectedVariant, state, showChangeButton
            );
        }

        canvas.restore();

        // Borde exterior estándar #96BDD4 idéntico al widget de Horario
        Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        borderPaint.setStyle(Paint.Style.STROKE);
        borderPaint.setStrokeWidth(Math.max(1.2f, 1.5f * px));
        borderPaint.setColor(0xFF96BDD4);
        canvas.drawPath(cardPath, borderPaint);

        RenderResult result = new RenderResult();
        result.bitmap = bitmap;
        result.nextTransitionEpochMs = state.nextTransitionEpochMs;
        return result;
    }

    public static ResolvedState resolveState(
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            ScheduleWidgetStore.WidgetSchedule nextUpcomingSchedule,
            int weekStartDay
    ) {
        ResolvedState state = new ResolvedState();
        LocalDate today = LocalDate.now();
        LocalTime nowTime = LocalTime.now();
        int nowMin = nowTime.getHour() * 60 + nowTime.getMinute();
        state.nowMinutes = nowMin;

        state.nextUpcomingSchedule = nextUpcomingSchedule;
        if (nextUpcomingSchedule != null) {
            if (schedule != null && nextUpcomingSchedule == schedule && selectedVariant != null) {
                state.nextUpcomingVariant = selectedVariant;
            } else if (nextUpcomingSchedule.hasVariants()) {
                state.nextUpcomingVariant = ScheduleWidgetStore.resolveVariant(nextUpcomingSchedule, null);
            }
            LocalDate upStart = parseDateSafe(nextUpcomingSchedule.startDate);
            if (upStart != null && upStart.isAfter(today)) {
                state.nextUpcomingDaysUntil = Math.max(1L, ChronoUnit.DAYS.between(today, upStart));
            } else if (nextUpcomingSchedule.daysUntilStart > 0) {
                state.nextUpcomingDaysUntil = nextUpcomingSchedule.daysUntilStart;
            }
        }

        if (schedule == null) {
            state.scheduleStatus = "none";
            state.hasAnyBlocks = false;
            state.nextTransitionEpochMs = epochAtNextMidnight(today);
            return state;
        }

        List<ScheduleWidgetStore.WidgetBlock> sourceBlocks =
                selectedVariant != null ? selectedVariant.blocks : schedule.blocks;
        state.hasAnyBlocks = sourceBlocks != null && !sourceBlocks.isEmpty();

        LocalDate startDate = parseDateSafe(schedule.startDate);
        LocalDate endDate = parseDateSafe(schedule.endDate);

        if (startDate != null && startDate.isAfter(today)) {
            state.scheduleStatus = "upcoming";
            state.daysUntilStart = Math.max(1L, ChronoUnit.DAYS.between(today, startDate));
            if (state.nextUpcomingSchedule == null) {
                state.nextUpcomingSchedule = schedule;
                state.nextUpcomingVariant = selectedVariant;
                state.nextUpcomingDaysUntil = state.daysUntilStart;
            }
            state.nextTransitionEpochMs = epochAtNextMidnight(today);
            return state;
        }
        if (endDate != null && endDate.isBefore(today)) {
            state.scheduleStatus = "past";
            state.nextTransitionEpochMs = epochAtNextMidnight(today);
            return state;
        }

        state.scheduleStatus = "active";
        state.weekStartDay = weekStartDay;

        int todayDow = (today.getDayOfWeek().getValue() + 6) % 7;
        int opStart = Math.max(0, schedule.operatingStartMin);
        int opEnd = Math.min(1440, Math.max(opStart + 60, schedule.operatingEndMin));
        boolean isOpDay = schedule.operatingDays == null
                || schedule.operatingDays.isEmpty()
                || schedule.operatingDays.contains(todayDow);
        boolean isOpTime = nowMin >= opStart && nowMin < opEnd;

        state.activeFreePeriod = findActiveFreePeriod(schedule, today);
        state.currentCycleWeek = computeAlternatingCycleWeek(schedule, today, weekStartDay);
        state.isEmptyAlternatingWeek = schedule.altWeeksEnabled
                && (("A".equals(state.currentCycleWeek) && schedule.altWeekAEmpty)
                        || ("B".equals(state.currentCycleWeek) && schedule.altWeekBEmpty));

        state.inOperation = isOpDay
                && isOpTime
                && state.activeFreePeriod == null
                && !state.isEmptyAlternatingWeek;

        if (state.activeFreePeriod != null) {
            state.outOfOperationReason = "free_period";
        } else if (!isOpDay) {
            state.outOfOperationReason = "non_operating_day";
        } else if (state.isEmptyAlternatingWeek) {
            state.outOfOperationReason = "empty_alternating_week";
        } else if (!isOpTime) {
            state.outOfOperationReason = "outside_hours";
        } else {
            state.outOfOperationReason = "";
        }

        if (!state.hasAnyBlocks) {
            state.nextTransitionEpochMs = epochAtNextMidnight(today);
            return state;
        }

        List<ScheduleWidgetStore.WidgetBlock> todayBlocks =
                (isOpDay && state.activeFreePeriod == null && !state.isEmptyAlternatingWeek)
                        ? getSortedBlocksForDate(sourceBlocks, today, schedule, weekStartDay)
                        : Collections.emptyList();
        state.totalTodayCount = todayBlocks.size();

        if (state.inOperation) {
            for (ScheduleWidgetStore.WidgetBlock blk : todayBlocks) {
                if (blk.startMin <= nowMin && nowMin < blk.endMin) {
                    if (state.current == null) {
                        ClassOccurrence cur = new ClassOccurrence();
                        cur.block = blk;
                        cur.date = today;
                        cur.dayOffset = 0;
                        state.current = cur;
                    }
                } else if (blk.startMin > nowMin) {
                    state.remainingTodayCount += 1;
                }
            }
            if (state.current != null) {
                state.remainingTodayCount += 1;
            }
        } else if (isOpDay && state.activeFreePeriod == null && !state.isEmptyAlternatingWeek && nowMin < opStart) {
            state.remainingTodayCount = todayBlocks.size();
        }

        List<ClassOccurrence> futureQueue = new ArrayList<>();
        if (state.inOperation || (isOpDay && state.activeFreePeriod == null && !state.isEmptyAlternatingWeek && nowMin < opStart)) {
            for (ScheduleWidgetStore.WidgetBlock blk : todayBlocks) {
                if (state.current != null && blk == state.current.block) continue;
                if (blk.startMin > nowMin || (state.current != null && blk.endMin > nowMin && blk.startMin >= state.current.block.startMin)) {
                    ClassOccurrence occ = new ClassOccurrence();
                    occ.block = blk;
                    occ.date = today;
                    occ.dayOffset = 0;
                    futureQueue.add(occ);
                }
            }
        }

        LocalDate futureLimit = today.plusDays(180);
        if (endDate != null && endDate.isBefore(futureLimit)) {
            futureLimit = endDate;
        }
        for (LocalDate d = today.plusDays(1); !d.isAfter(futureLimit) && futureQueue.size() < 7; d = d.plusDays(1)) {
            List<ScheduleWidgetStore.WidgetBlock> dayBlocks =
                    getSortedBlocksForDate(sourceBlocks, d, schedule, weekStartDay);
            int offset = (int) ChronoUnit.DAYS.between(today, d);
            for (ScheduleWidgetStore.WidgetBlock blk : dayBlocks) {
                ClassOccurrence occ = new ClassOccurrence();
                occ.block = blk;
                occ.date = d;
                occ.dayOffset = offset;
                futureQueue.add(occ);
                if (futureQueue.size() >= 7) break;
            }
        }

        if (!futureQueue.isEmpty()) {
            state.next = futureQueue.get(0);
            for (int i = 1; i < futureQueue.size(); i++) {
                state.later.add(futureQueue.get(i));
            }
        }

        if (!state.inOperation && state.next != null) {
            String prefix = isUncertainBlock(state.next.block) ? "posible " : "";
            if (state.next.dayOffset == 0) {
                state.nextClassOutOfOpLabel = prefix + "primera clase hoy a las " + formatTime12h(state.next.block.startMin);
            } else {
                state.nextClassOutOfOpLabel = prefix + formatOutOfOperationNextClassLabel(today, state.next.date, weekStartDay);
            }
        }

        long nowMs = System.currentTimeMillis();
        if (state.current != null) {
            long endMs = epochAtDateMinute(today, state.current.block.endMin);
            state.nextTransitionEpochMs = Math.min(endMs, nowMs + 10 * 60_000L);
        } else if (isOpDay && state.activeFreePeriod == null && !state.isEmptyAlternatingWeek && nowMin < opStart) {
            long startOpMs = epochAtDateMinute(today, opStart);
            state.nextTransitionEpochMs = Math.min(startOpMs, nowMs + 15 * 60_000L);
        } else if (state.next != null && state.next.dayOffset == 0) {
            long startMs = epochAtDateMinute(today, state.next.block.startMin);
            state.nextTransitionEpochMs = Math.min(startMs, nowMs + 15 * 60_000L);
        } else {
            state.nextTransitionEpochMs = epochAtNextMidnight(today);
        }

        return state;
    }

    // -------------------------------------------------------------------------
    // ESTADO FUERA DE PERIODO ACTIVO (Twitter 2010 + próximo horario)
    // -------------------------------------------------------------------------
    private static void drawOutOfPeriodLayout(
            Canvas canvas,
            float w,
            float h,
            float px,
            int widthDp,
            int heightDp,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            ResolvedState state,
            boolean showChangeButton
    ) {
        String nextTitle = buildUpcomingScheduleTitle(state);
        String nextStartLine = buildUpcomingStartLine(state);
        boolean hasUpcoming = state.nextUpcomingSchedule != null;

        if (heightDp < 118) {
            // Tira compacta (2x1, 3x1, 4x1) sin cabecera superior
            float padX = 12f * px;
            float padY = Math.max(6f * px, h * 0.10f);
            float rightReserve = showChangeButton ? 28f * px : 0f;

            String headline = widthDp >= 210
                    ? "Actualmente no estás cumpliendo con ningún horario"
                    : "Sin horario activo";
            TextPaint headPaint = makeTextPaint(widthDp >= 210 ? 9.5f * px : 9.2f * px, true, 0xFF334455);
            float headW = Math.max(20f * px, (w - padX - rightReserve) - padX);
            CharSequence fitHead = TextUtils.ellipsize(headline, headPaint, headW, TextUtils.TruncateAt.END);
            float headY = padY + 2f * px - headPaint.ascent();
            canvas.drawText(fitHead, 0, fitHead.length(), padX, headY, headPaint);

            float boxTop = headY + headPaint.descent() + 5f * px;
            float boxBottom = h - padY;
            if (boxBottom - boxTop >= 22f * px) {
                RectF box = new RectF(padX, boxTop, w - padX, boxBottom);
                drawOutOfPeriodBox(canvas, box, px, hasUpcoming, nextTitle, nextStartLine, null, true);
            }
            return;
        }

        boolean showFullChangeBtn = widthDp >= 210;
        String headerTitle = schedule != null
                ? buildScheduleDisplayName(schedule, "upcoming".equals(state.scheduleStatus) ? selectedVariant : null)
                : "Mi diario · Clases";
        float headerRightReserve = !showChangeButton ? 15f * px : (showFullChangeBtn ? 70f * px : 32f * px);
        float headerH = drawRetroHeaderText(
                canvas, w, px, 29f * px, headerTitle,
                headerRightReserve
        );

        float padX = 12f * px;
        float padTop = headerH + 9f * px;
        float padBottom = 11f * px;
        float availW = Math.max(40f * px, w - padX * 2f);

        String notice = "Actualmente no estás cumpliendo con ningún horario.";
        TextPaint noticePaint = makeTextPaint(widthDp >= 215 ? 10.6f * px : 9.6f * px, true, 0xFF2B3E4D);
        int noticeMaxLines = (heightDp >= 150 || widthDp < 220) ? 2 : 1;
        StaticLayout noticeLayout = StaticLayout.Builder
                .obtain(notice, 0, notice.length(), noticePaint, Math.max(20, Math.round(availW)))
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setMaxLines(noticeMaxLines)
                .setEllipsize(TextUtils.TruncateAt.END)
                .setIncludePad(false)
                .build();

        canvas.save();
        canvas.translate(padX, padTop);
        noticeLayout.draw(canvas);
        canvas.restore();

        float boxTop = padTop + noticeLayout.getHeight() + 7f * px;
        float remH = (h - padBottom) - boxTop;
        if (remH < 30f * px) return;

        float boxH = heightDp >= 195 ? Math.min(remH, 92f * px) : remH;
        RectF box = new RectF(padX, boxTop, w - padX, boxTop + boxH);
        String rangeHint = hasUpcoming && state.nextUpcomingSchedule.rangeLabel != null
                ? state.nextUpcomingSchedule.rangeLabel.trim()
                : null;
        drawOutOfPeriodBox(canvas, box, px, hasUpcoming, nextTitle, nextStartLine, rangeHint, false);

        // En widgets grandes, rellenamos con nota retro discreta si queda espacio libre debajo
        float afterBoxTop = box.bottom + 8f * px;
        float footerSpace = (h - padBottom) - afterBoxTop;
        if (footerSpace >= 28f * px) {
            RectF noteBox = new RectF(padX, afterBoxTop, w - padX, Math.min(h - padBottom, afterBoxTop + 44f * px));
            Paint noteBg = new Paint(Paint.ANTI_ALIAS_FLAG);
            noteBg.setColor(0xFFF6FAFD);
            canvas.drawRoundRect(noteBox, 5f * px, 5f * px, noteBg);

            Paint noteStroke = new Paint(Paint.ANTI_ALIAS_FLAG);
            noteStroke.setStyle(Paint.Style.STROKE);
            noteStroke.setStrokeWidth(Math.max(1f, 0.9f * px));
            noteStroke.setColor(0xFFD2E2EC);
            canvas.drawRoundRect(noteBox, 5f * px, 5f * px, noteStroke);

            String noteStr = hasUpcoming
                    ? "Las clases en vivo aparecerán aquí cuando comience este periodo."
                    : "Abre Agenda en Mi diario para crear o activar un horario.";
            TextPaint notePaint = makeTextPaint(8.8f * px, false, 0xFF5C7080);
            StaticLayout noteLayout = StaticLayout.Builder
                    .obtain(noteStr, 0, noteStr.length(), notePaint, Math.max(20, Math.round(noteBox.width() - 18f * px)))
                    .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                    .setMaxLines(2)
                    .setEllipsize(TextUtils.TruncateAt.END)
                    .setIncludePad(false)
                    .build();
            canvas.save();
            canvas.translate(noteBox.left + 9f * px, noteBox.centerY() - noteLayout.getHeight() * 0.5f);
            noteLayout.draw(canvas);
            canvas.restore();
        }
    }

    private static void drawOutOfPeriodBox(
            Canvas canvas,
            RectF box,
            float px,
            boolean hasUpcoming,
            String upcomingTitle,
            String upcomingStartLine,
            String rangeHint,
            boolean ultraCompact
    ) {
        float radius = 5.5f * px;
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        if (hasUpcoming) {
            fill.setShader(new LinearGradient(
                    0f, box.top, 0f, box.bottom,
                    0xFFFFFBF0, 0xFFFFF4D2,
                    Shader.TileMode.CLAMP
            ));
        } else {
            fill.setShader(new LinearGradient(
                    0f, box.top, 0f, box.bottom,
                    0xFFFFFFFF, 0xFFF2F7FA,
                    Shader.TileMode.CLAMP
            ));
        }
        canvas.drawRoundRect(box, radius, radius, fill);

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1f, 1f * px));
        stroke.setColor(hasUpcoming ? 0xFFE5CE82 : 0xFFC2D6E2);
        canvas.drawRoundRect(box, radius, radius, stroke);

        float padX = ultraCompact ? 8f * px : 10f * px;
        float padY = ultraCompact ? 4.5f * px : 8f * px;
        float innerLeft = box.left + padX;
        float innerW = Math.max(20f * px, box.width() - padX * 2f);
        float availH = box.height() - padY * 2f;

        if (!hasUpcoming) {
            TextPaint p = makeTextPaint(ultraCompact ? 8.8f * px : 9.8f * px, false, 0xFF556677);
            CharSequence fit = TextUtils.ellipsize("No hay horarios próximos programados.", p, innerW, TextUtils.TruncateAt.END);
            canvas.drawText(fit, 0, fit.length(), innerLeft, box.centerY() - (p.ascent() + p.descent()) * 0.5f, p);
            return;
        }

        if (ultraCompact) {
            TextPaint titlePaint = makeTextPaint(9.4f * px, true, 0xFF5C4305);
            TextPaint subPaint = makeTextPaint(8.1f * px, false, 0xFF7A5908);
            float titleH = titlePaint.descent() - titlePaint.ascent();
            float subH = subPaint.descent() - subPaint.ascent();
            float y = box.top + padY;

            drawCalendarMiniIcon(canvas, innerLeft, y + (titleH - 8f * px) * 0.5f, 8f * px, px, 0xFFB07D12);
            String line1 = "Próximo: " + upcomingTitle;
            CharSequence fit1 = TextUtils.ellipsize(line1, titlePaint, Math.max(16f * px, innerW - 12f * px), TextUtils.TruncateAt.END);
            canvas.drawText(fit1, 0, fit1.length(), innerLeft + 12f * px, y - titlePaint.ascent(), titlePaint);

            float nextY = y + titleH + 2f * px;
            if (nextY + subH <= box.bottom - padY + 1f * px && upcomingStartLine != null) {
                CharSequence fit2 = TextUtils.ellipsize(upcomingStartLine, subPaint, innerW, TextUtils.TruncateAt.END);
                canvas.drawText(fit2, 0, fit2.length(), innerLeft, nextY - subPaint.ascent(), subPaint);
            }
            return;
        }

        TextPaint tagPaint = makeTextPaint(7.6f * px, true, 0xFFB07D12);
        TextPaint titlePaint = makeTextPaint(availH >= 64f * px ? 12.2f * px : 11f * px, true, 0xFF4A3504);
        TextPaint startPaint = makeTextPaint(availH >= 64f * px ? 9.8f * px : 9.0f * px, true, 0xFF7A5908);

        float tagH = tagPaint.descent() - tagPaint.ascent();
        float titleLineH = titlePaint.descent() - titlePaint.ascent();
        float startH = startPaint.descent() - startPaint.ascent();

        float yCursor = box.top + padY;
        float yBottom = box.bottom - padY;

        // Eyebrow: icono calendario + PRÓXIMO HORARIO
        if (availH >= tagH + titleLineH + 6f * px) {
            drawCalendarMiniIcon(canvas, innerLeft, yCursor + (tagH - 8.5f * px) * 0.5f, 8.5f * px, px, 0xFFB07D12);
            canvas.drawText("PRÓXIMO HORARIO", innerLeft + 12f * px, yCursor - tagPaint.ascent(), tagPaint);
            yCursor += tagH + 3.5f * px;
        }

        // Reservamos espacio garantizado abajo para startPaint antes de dibujar título
        boolean canDrawStart = upcomingStartLine != null && ((yBottom - yCursor) >= titleLineH + startH + 3f * px);
        float maxTitleH = canDrawStart ? (yBottom - yCursor - startH - 3f * px) : (yBottom - yCursor);
        int maxTitleLines = maxTitleH >= titleLineH * 2.15f ? 2 : 1;

        StaticLayout titleLayout = StaticLayout.Builder
                .obtain(upcomingTitle, 0, upcomingTitle.length(), titlePaint, Math.max(20, Math.round(innerW)))
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setMaxLines(maxTitleLines)
                .setEllipsize(TextUtils.TruncateAt.END)
                .setIncludePad(false)
                .build();

        canvas.save();
        canvas.translate(innerLeft, yCursor);
        titleLayout.draw(canvas);
        canvas.restore();

        if (canDrawStart) {
            float startTop = yCursor + titleLayout.getHeight() + 3f * px;
            String bottomText = upcomingStartLine;
            if (rangeHint != null && !rangeHint.isEmpty() && (yBottom - startTop) >= startH * 2f + 2f * px) {
                CharSequence fitStart = TextUtils.ellipsize(bottomText, startPaint, innerW, TextUtils.TruncateAt.END);
                canvas.drawText(fitStart, 0, fitStart.length(), innerLeft, startTop - startPaint.ascent(), startPaint);

                TextPaint rangePaint = makeTextPaint(8.4f * px, false, 0xFF8C6812);
                CharSequence fitRange = TextUtils.ellipsize(rangeHint, rangePaint, innerW, TextUtils.TruncateAt.END);
                canvas.drawText(fitRange, 0, fitRange.length(), innerLeft, startTop + startH + 1.5f * px - rangePaint.ascent(), rangePaint);
            } else {
                CharSequence fitStart = TextUtils.ellipsize(bottomText, startPaint, innerW, TextUtils.TruncateAt.END);
                canvas.drawText(fitStart, 0, fitStart.length(), innerLeft, startTop - startPaint.ascent(), startPaint);
            }
        }
    }

    // -------------------------------------------------------------------------
    // CASO 1: TIRA COMPACTA ACTIVA (2x1, 3x1, 4x1, 5x1 -> heightDp < 118)
    // -------------------------------------------------------------------------
    private static void drawCompactStrip(
            Canvas canvas,
            float w,
            float h,
            float px,
            int widthDp,
            int heightDp,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ResolvedState state,
            boolean showChangeButton
    ) {
        if (!state.inOperation) {
            drawCompactOutOfOperation(canvas, w, h, px, widthDp, state, showChangeButton);
            return;
        }
        if (!state.hasAnyBlocks || (state.current == null && state.next == null)) {
            drawActiveCompactEmpty(canvas, w, h, px, schedule, state, showChangeButton);
            return;
        }

        boolean wideStrip = widthDp >= 210;
        ClassOccurrence primary = state.current != null ? state.current : state.next;
        boolean inClass = state.current != null;

        if (!wideStrip) {
            // 2x1: Tarjeta retro Twitter 2010 directa con barra glossy de acento a la izquierda
            float padX = 11f * px;
            float padY = Math.max(6f * px, h * 0.11f);
            float rightReserve = showChangeButton ? 26f * px : 0f;

            int accentColor = parseColorSafe(primary.block.color);
            float barW = 4f * px;
            float barLeft = padX;
            float barTop = padY + 1f * px;
            float barBottom = h - padY - 1f * px;
            drawGlossyAccentBar(canvas, barLeft, barTop, barW, barBottom - barTop, accentColor, px);

            float textLeft = barLeft + barW + 7f * px;
            float textRight = w - padX;
            float topRight = showChangeButton ? (w - rightReserve - 6f * px) : textRight;

            TextPaint statusPaint = makeTextPaint(8.0f * px, true, inClass ? 0xFF1A7F37 : 0xFF0077A8);
            TextPaint titlePaint = makeTextPaint(heightDp >= 78 ? 11.8f * px : 10.6f * px, true, 0xFF1F2428);
            TextPaint subPaint = makeTextPaint(8.2f * px, false, 0xFF5C7080);

            float statusH = statusPaint.descent() - statusPaint.ascent();
            float titleH = titlePaint.descent() - titlePaint.ascent();
            float subH = subPaint.descent() - subPaint.ascent();
            float progH = inClass ? 5f * px : 0f;

            float y = padY;
            float yEnd = h - padY;

            // Línea 1: Estado (respetando botón ⇄)
            String statusText = buildStatusTag(state, primary, true);
            CharSequence fitStatus = TextUtils.ellipsize(statusText, statusPaint, Math.max(20f * px, topRight - textLeft), TextUtils.TruncateAt.END);
            canvas.drawText(fitStatus, 0, fitStatus.length(), textLeft, y - statusPaint.ascent(), statusPaint);
            y += statusH + 2.5f * px;

            // Reservamos barra de progreso + subtexto solo si el título conserva su altura íntegra
            float avail = yEnd - y;
            boolean showProg = inClass && (avail - progH >= titleH + 2f * px);
            float afterProg = avail - (showProg ? progH + 2f * px : 0f);
            boolean showSub = (afterProg - subH >= titleH + 2f * px);

            float subReserve = (showSub ? subH + 2f * px : 0f) + (showProg ? progH + 2f * px : 0f);
            float titleBoxH = Math.max(titleH, (yEnd - y) - subReserve);
            float titleBase = y + (titleBoxH - titleH) * 0.45f - titlePaint.ascent();
            float compactTitleW = Math.max(24f * px, textRight - textLeft);
            String compactTitle = resolveSingleLineTitle(primary.block, titlePaint, compactTitleW);
            CharSequence fitTitle = TextUtils.ellipsize(compactTitle, titlePaint, compactTitleW, TextUtils.TruncateAt.END);
            canvas.drawText(fitTitle, 0, fitTitle.length(), textLeft, titleBase, titlePaint);

            if (showSub) {
                float metaMaxW = Math.max(24f * px, textRight - textLeft);
                String subText = buildCompactMetaLine(primary, state, subPaint, metaMaxW);
                float subBase = yEnd - (showProg ? progH + 2.5f * px : 0f) - subPaint.descent();
                CharSequence fitSub = TextUtils.ellipsize(subText, subPaint, metaMaxW, TextUtils.TruncateAt.END);
                canvas.drawText(fitSub, 0, fitSub.length(), textLeft, subBase, subPaint);
            }

            if (showProg) {
                drawRetroProgressBar(
                        canvas, textLeft, yEnd - 3.2f * px, textRight - textLeft, 3.2f * px,
                        computeProgressRatio(primary.block, state.nowMinutes), accentColor, 0xFFDDE8EE
                );
            }
            return;
        }

        // 3x1, 4x1, 5x1: Izquierda tarjeta glossy Twitter 2010 + derecha tarjeta "SIGUIENTE"
        float innerLeft = 9f * px;
        float innerTop = 7f * px;
        float innerRight = w - 9f * px;
        float innerBottom = h - 7f * px;
        float gap = 7f * px;
        float availW = innerRight - innerLeft - gap;
        float leftW = availW * 0.56f;
        float innerR = 6f * px;

        RectF leftRect = new RectF(innerLeft, innerTop, innerLeft + leftW, innerBottom);
        drawRetroClassCard(canvas, leftRect, innerR, px, primary, state, inClass, false);

        RectF rightRect = new RectF(innerLeft + leftW + gap, innerTop, innerRight, innerBottom);
        ClassOccurrence secondary = inClass ? state.next : (!state.later.isEmpty() ? state.later.get(0) : null);
        boolean secUncertain = secondary != null && isUncertainBlock(secondary.block);
        String rightHeader = secUncertain
                ? (inClass ? "POSIBLE SIGUIENTE" : "POSIBLE DESPUÉS")
                : (inClass ? "SIGUIENTE" : "DESPUÉS");
        drawCompactRetroSecondaryCard(canvas, rightRect, innerR, px, rightHeader, secondary, showChangeButton ? 24f * px : 0f);
    }

    private static void drawActiveCompactEmpty(
            Canvas canvas,
            float w,
            float h,
            float px,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ResolvedState state,
            boolean showChangeButton
    ) {
        float padX = 14f * px;
        float textRight = showChangeButton ? (w - 30f * px) : (w - padX);
        String top = schedule != null && schedule.name != null ? schedule.name : "Horario activo";
        String msg = state.hasAnyBlocks
                ? "¡Sin más clases pendientes!"
                : "Este horario aún no tiene clases";

        TextPaint topPaint = makeTextPaint(9.2f * px, true, 0xFF0077A8);
        TextPaint msgPaint = makeTextPaint(10.8f * px, true, 0xFF334455);

        float cy = h * 0.5f;
        CharSequence fitTop = TextUtils.ellipsize(top, topPaint, Math.max(20f * px, textRight - padX), TextUtils.TruncateAt.END);
        CharSequence fitMsg = TextUtils.ellipsize(msg, msgPaint, Math.max(20f * px, w - padX * 2f), TextUtils.TruncateAt.END);
        canvas.drawText(fitTop, 0, fitTop.length(), padX, cy - 3f * px, topPaint);
        canvas.drawText(fitMsg, 0, fitMsg.length(), padX, cy + 12f * px, msgPaint);
    }

    // -------------------------------------------------------------------------
    // CASO 2: MEDIANO ACTIVO (2x2, 3x2, 4x2, 5x2 -> 118 <= heightDp < 188)
    // -------------------------------------------------------------------------
    private static void drawMediumLayout(
            Canvas canvas,
            float w,
            float h,
            float px,
            int widthDp,
            int heightDp,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            ResolvedState state,
            boolean showChangeButton
    ) {
        boolean showFullChangeBtn = widthDp >= 210;
        String headerTitle = buildScheduleDisplayName(schedule, selectedVariant);
        float headerRightReserve = !showChangeButton ? 15f * px : (showFullChangeBtn ? 70f * px : 32f * px);
        float headerH = drawRetroHeaderText(
                canvas, w, px, 29f * px, headerTitle,
                headerRightReserve
        );

        float padX = 11f * px;
        float padTop = 8f * px;
        float padBottom = 10f * px;
        RectF contentBox = new RectF(padX, headerH + padTop, w - padX, h - padBottom);

        if (!state.inOperation) {
            drawOutOfOperationActiveBody(canvas, contentBox, px, widthDp, heightDp, state, false);
            return;
        }
        if (!state.hasAnyBlocks || (state.current == null && state.next == null)) {
            drawActiveEmptyMessage(canvas, contentBox, px, state);
            return;
        }

        ClassOccurrence primary = state.current != null ? state.current : state.next;
        boolean inClass = state.current != null;
        ClassOccurrence secondary = inClass ? state.next : (!state.later.isEmpty() ? state.later.get(0) : null);
        float innerR = 6f * px;

        if (widthDp < 235) {
            // Formato compacto vertical (ej. 2x2): solo añadimos fila secundaria si el bloque principal
            // conserva >= 64dp limpios y queda >= 30dp abajo. De lo contrario, 100% para el bloque principal.
            float availH = contentBox.height();
            float secH = 32f * px;
            boolean canShowSec = secondary != null && (availH - secH - 6f * px >= 64f * px);
            if (canShowSec) {
                RectF heroBox = new RectF(contentBox.left, contentBox.top, contentBox.right, contentBox.bottom - secH - 6f * px);
                drawRetroClassCard(canvas, heroBox, innerR, px, primary, state, inClass, false);

                RectF secBox = new RectF(contentBox.left, heroBox.bottom + 6f * px, contentBox.right, contentBox.bottom);
                boolean secUncertain = isUncertainBlock(secondary.block);
                drawRetroNextSingleRow(
                        canvas,
                        secBox,
                        innerR,
                        px,
                        secUncertain ? (inClass ? "Posible sig." : "Posible") : (inClass ? "SIGUIENTE" : "DESPUÉS"),
                        secondary
                );
            } else {
                drawRetroClassCard(canvas, contentBox, innerR, px, primary, state, inClass, availH >= 88f * px);
            }
            return;
        }

        // Formato ancho 3x2 / 4x2 / 5x2: dos columnas Twitter 2010
        float gap = 8f * px;
        float leftW = (contentBox.width() - gap) * 0.54f;
        RectF leftBox = new RectF(contentBox.left, contentBox.top, contentBox.left + leftW, contentBox.bottom);
        drawRetroClassCard(canvas, leftBox, innerR, px, primary, state, inClass, leftBox.height() >= 96f * px);

        RectF rightBox = new RectF(leftBox.right + gap, contentBox.top, contentBox.right, contentBox.bottom);
        List<ClassOccurrence> queue = buildSecondaryQueue(state, inClass);
        String listHeader = inClass ? "DESPUÉS DE ESTA CLASE" : "PRÓXIMAS CLASES";
        drawRetroQueueBox(canvas, rightBox, innerR, px, listHeader, queue, false);
    }

    // -------------------------------------------------------------------------
    // CASO 3: GRANDE ACTIVO (2x3+, 3x3+, 4x3+, 5x4+ -> heightDp >= 188)
    // -------------------------------------------------------------------------
    private static void drawLargeLayout(
            Canvas canvas,
            float w,
            float h,
            float px,
            int widthDp,
            int heightDp,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            ResolvedState state,
            boolean showChangeButton
    ) {
        boolean showFullChangeBtn = widthDp >= 210;
        String headerTitle = buildScheduleDisplayName(schedule, selectedVariant);
        float headerRightReserve = !showChangeButton ? 15f * px : (showFullChangeBtn ? 70f * px : 32f * px);
        float headerH = drawRetroHeaderText(
                canvas, w, px, 29f * px, headerTitle,
                headerRightReserve
        );

        float padX = 11f * px;
        float padTop = 9f * px;
        float padBottom = 11f * px;
        RectF contentBox = new RectF(padX, headerH + padTop, w - padX, h - padBottom);

        if (!state.inOperation) {
            drawOutOfOperationActiveBody(canvas, contentBox, px, widthDp, heightDp, state, true);
            return;
        }
        if (!state.hasAnyBlocks || (state.current == null && state.next == null)) {
            drawActiveEmptyMessage(canvas, contentBox, px, state);
            return;
        }

        ClassOccurrence primary = state.current != null ? state.current : state.next;
        boolean inClass = state.current != null;
        List<ClassOccurrence> queue = buildSecondaryQueue(state, inClass);
        float innerR = 6f * px;
        String listHeader = inClass ? "DESPUÉS DE ESTA CLASE" : "PRÓXIMAS CLASES";

        if (widthDp < 235) {
            // Estrecho y alto (2x3, 2x4): tarjeta principal con alto máximo razonable + caja retro de próximas
            float gap = 8f * px;
            float heroH = Math.max(76f * px, Math.min(112f * px, contentBox.height() * 0.44f));
            RectF heroBox = new RectF(contentBox.left, contentBox.top, contentBox.right, contentBox.top + heroH);
            drawRetroClassCard(canvas, heroBox, innerR, px, primary, state, inClass, true);

            RectF queueBox = new RectF(contentBox.left, heroBox.bottom + gap, contentBox.right, contentBox.bottom);
            if (queueBox.height() >= 48f * px) {
                drawRetroQueueBox(canvas, queueBox, innerR, px, listHeader, queue, false);
            }
            return;
        }

        // Ancho y alto (3x3, 4x3, 4x4, 5x4): 2 columnas proporcionadas estilo Twitter 2010
        float gap = 9f * px;
        float leftW = (contentBox.width() - gap) * 0.47f;
        float leftAvailH = contentBox.height();

        // Limitamos la tarjeta de color para que nunca parezca un rectángulo enorme vacío
        float maxHeroH = heightDp >= 260 ? 132f * px : 118f * px;
        boolean showSummaryCard = leftAvailH >= 150f * px;
        float summaryH = showSummaryCard ? Math.min(70f * px, Math.max(54f * px, leftAvailH * 0.34f)) : 0f;
        float heroH = showSummaryCard
                ? Math.min(maxHeroH, leftAvailH - summaryH - gap)
                : Math.min(maxHeroH, leftAvailH);

        RectF heroBox = new RectF(contentBox.left, contentBox.top, contentBox.left + leftW, contentBox.top + heroH);
        drawRetroClassCard(canvas, heroBox, innerR, px, primary, state, inClass, true);

        if (showSummaryCard) {
            RectF sumBox = new RectF(heroBox.left, heroBox.bottom + gap, heroBox.right, heroBox.bottom + gap + summaryH);
            drawDaySummaryCard(canvas, sumBox, innerR, px, schedule, selectedVariant, state);
        }

        RectF rightBox = new RectF(heroBox.right + gap, contentBox.top, contentBox.right, contentBox.bottom);
        drawRetroQueueBox(canvas, rightBox, innerR, px, listHeader, queue, true);
    }

    // -------------------------------------------------------------------------
    // COMPONENTES VISUALES TWITTER 2010
    // -------------------------------------------------------------------------
    private static float drawRetroHeaderText(
            Canvas canvas,
            float w,
            float px,
            float headerH,
            String title,
            float rightReserved
    ) {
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
        linePaint.setStrokeWidth(Math.max(1f, 1f * px));
        canvas.drawLine(0f, headerH, w, headerH, linePaint);

        float leftPad = 15f * px;
        TextPaint titlePaint = makeTextPaint(12.0f * px, true, 0xFF222222);
        float titleY = headerH * 0.5f - (titlePaint.ascent() + titlePaint.descent()) * 0.5f;
        float availW = Math.max(40f * px, w - leftPad - rightReserved);
        CharSequence fit = TextUtils.ellipsize(title != null ? title : "Mi diario", titlePaint, availW, TextUtils.TruncateAt.END);
        canvas.drawText(fit, 0, fit.length(), leftPad, titleY, titlePaint);
        return headerH;
    }

    private static void drawRetroClassCard(
            Canvas canvas,
            RectF rect,
            float radius,
            float px,
            ClassOccurrence occ,
            ResolvedState state,
            boolean inClass,
            boolean generousSpacing
    ) {
        int cardColor = parseColorSafe(occ.block.color);
        boolean lightBg = isLightColor(cardColor);
        int textPrimary = lightBg ? 0xFF1F2428 : 0xFFFFFFFF;
        int textSecondary = lightBg ? 0xDD1F2428 : 0xEBFFFFFF;
        int eyebrowBg = lightBg ? 0x16000000 : 0x26000000;
        int eyebrowLine = lightBg ? 0x26000000 : 0x2EFFFFFF;
        int trackBg = lightBg ? 0x2E000000 : 0x3DFFFFFF;
        int progressFill = lightBg ? 0xCC1F2428 : 0xF5FFFFFF;

        Path boxPath = new Path();
        boxPath.addRoundRect(rect, radius, radius, Path.Direction.CW);

        // Gradiente brillante estilo bloque Web 2.0 / Twitter 2010
        int topTint = blendColor(cardColor, 0xFFFFFFFF, 0.22f);
        int midTopTint = blendColor(cardColor, 0xFFFFFFFF, 0.06f);
        int botShade = blendColor(cardColor, 0xFF000000, 0.10f);

        Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        fillPaint.setShader(new LinearGradient(
                0f, rect.top, 0f, rect.bottom,
                new int[]{topTint, midTopTint, cardColor, botShade},
                new float[]{0f, 0.48f, 0.50f, 1f},
                Shader.TileMode.CLAMP
        ));
        canvas.drawPath(boxPath, fillPaint);

        // Cabecera interna sutil y línea superior de brillo
        canvas.save();
        canvas.clipPath(boxPath);

        float stripH = Math.max(15f * px, Math.min(20f * px, rect.height() * 0.22f));
        Paint stripBgPaint = new Paint();
        stripBgPaint.setColor(eyebrowBg);
        canvas.drawRect(rect.left, rect.top, rect.right, rect.top + stripH, stripBgPaint);

        Paint stripDivPaint = new Paint();
        stripDivPaint.setColor(eyebrowLine);
        stripDivPaint.setStrokeWidth(Math.max(1f, 0.8f * px));
        canvas.drawLine(rect.left, rect.top + stripH, rect.right, rect.top + stripH, stripDivPaint);

        Paint topHighlight = new Paint();
        topHighlight.setColor(0x45FFFFFF);
        topHighlight.setStrokeWidth(Math.max(1f, 1f * px));
        canvas.drawLine(rect.left, rect.top + 0.6f * px, rect.right, rect.top + 0.6f * px, topHighlight);

        float padX = generousSpacing ? 10f * px : 8.5f * px;
        float padBottom = generousSpacing ? 8f * px : 6.5f * px;
        float innerLeft = rect.left + padX;
        float innerRight = rect.right - padX;
        float innerW = Math.max(24f * px, innerRight - innerLeft);

        // Texto dentro de la franja superior
        boolean uncertainOcc = isUncertainBlock(occ.block);
        String tagLabel = buildStatusTag(state, occ, rect.width() < 155f * px);
        TextPaint tagPaint = makeTextPaint((generousSpacing ? 8.0f : 7.4f) * px, true, textPrimary);
        float tagY = rect.top + stripH * 0.5f - (tagPaint.ascent() + tagPaint.descent()) * 0.5f;
        float tagMaxW = innerW;
        if (uncertainOcc) {
            TextPaint qPaint = makeTextPaint((generousSpacing ? 10.6f : 9.6f) * px, true, textPrimary);
            qPaint.setTextAlign(Paint.Align.RIGHT);
            float qW = qPaint.measureText("?");
            tagMaxW = Math.max(16f * px, innerW - qW - 4f * px);
            float qY = rect.top + stripH * 0.5f - (qPaint.ascent() + qPaint.descent()) * 0.5f;
            canvas.drawText("?", innerRight, qY, qPaint);
        }
        CharSequence fitTag = TextUtils.ellipsize(tagLabel, tagPaint, tagMaxW, TextUtils.TruncateAt.END);
        canvas.drawText(fitTag, 0, fitTag.length(), innerLeft, tagY, tagPaint);

        // Presupuesto vertical estricto entre la franja superior y el borde inferior (CERO solapamientos)
        float bodyTop = rect.top + stripH + (generousSpacing ? 6f * px : 4.5f * px);
        float bodyBottom = rect.bottom - padBottom;
        float totalBodyH = Math.max(0f, bodyBottom - bodyTop);

        float titleSize = generousSpacing
                ? (rect.height() >= 112f * px ? 14.5f * px : 13.0f * px)
                : (rect.height() >= 76f * px ? 11.8f * px : 10.6f * px);
        TextPaint titlePaint = makeTextPaint(titleSize, true, textPrimary);
        float titleLineH = titlePaint.descent() - titlePaint.ascent();

        TextPaint timePaint = makeTextPaint((generousSpacing ? 9.4f : 8.4f) * px, true, textSecondary);
        float timeLineH = timePaint.descent() - timePaint.ascent();

        String roomLine = formatRoomAndGroup(occ.block);
        TextPaint roomPaint = makeTextPaint((generousSpacing ? 8.8f : 8.0f) * px, false, textSecondary);
        float roomLineH = roomPaint.descent() - roomPaint.ascent();

        float progBarH = 3.2f * px;
        float minTitleH = titleLineH + 2f * px;

        boolean showTime = false;
        boolean showRoom = false;
        boolean showProg = false;
        float footerUsed = 0f;

        if (totalBodyH - (timeLineH + 3f * px) >= minTitleH) {
            showTime = true;
            footerUsed += timeLineH + 3f * px;
        }
        if (inClass && (totalBodyH - footerUsed - (progBarH + 4f * px) >= minTitleH)) {
            showProg = true;
            footerUsed += progBarH + 4f * px;
        }
        if (!roomLine.isEmpty() && (totalBodyH - footerUsed - (roomLineH + 2f * px) >= minTitleH)) {
            showRoom = true;
            footerUsed += roomLineH + 2f * px;
        }

        float titleAreaH = Math.max(titleLineH, totalBodyH - footerUsed);
        int maxTitleLines = titleAreaH >= titleLineH * 2.15f ? 2 : 1;
        int heroTitleW = Math.max(20, Math.round(innerW));
        String heroTitle = resolveMultiLineTitle(occ.block, titlePaint, heroTitleW, maxTitleLines);

        StaticLayout titleLayout = StaticLayout.Builder
                .obtain(heroTitle, 0, heroTitle.length(), titlePaint, heroTitleW)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setMaxLines(maxTitleLines)
                .setEllipsize(TextUtils.TruncateAt.END)
                .setIncludePad(false)
                .build();

        float titleOffset = Math.max(0f, (titleAreaH - titleLayout.getHeight()) * 0.40f);
        canvas.save();
        canvas.clipRect(innerLeft, bodyTop, innerRight, bodyTop + titleAreaH);
        canvas.translate(innerLeft, bodyTop + titleOffset);
        titleLayout.draw(canvas);
        canvas.restore();

        // Dibujo de pie estrictamente desde abajo hacia arriba sin tocar titleArea
        float yFooter = bodyBottom;
        if (showProg) {
            float barTop = yFooter - progBarH;
            drawRetroProgressBar(
                    canvas, innerLeft, barTop, innerW, progBarH,
                    computeProgressRatio(occ.block, state.nowMinutes), progressFill, trackBg
            );
            yFooter = barTop - 4f * px;
        }
        if (showRoom) {
            float roomBase = yFooter - roomPaint.descent();
            CharSequence fitRoom = TextUtils.ellipsize(roomLine, roomPaint, innerW, TextUtils.TruncateAt.END);
            canvas.drawText(fitRoom, 0, fitRoom.length(), innerLeft, roomBase, roomPaint);
            yFooter = roomBase + roomPaint.ascent() - 2f * px;
        }
        if (showTime) {
            String timeStr = showRoom ? formatOccurrenceRange(occ) : formatCompactTimeAndRoom(occ);
            float timeBase = yFooter - timePaint.descent();
            CharSequence fitTime = TextUtils.ellipsize(timeStr, timePaint, innerW, TextUtils.TruncateAt.END);
            canvas.drawText(fitTime, 0, fitTime.length(), innerLeft, timeBase, timePaint);
        }

        canvas.restore();

        Paint strokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        strokePaint.setStyle(Paint.Style.STROKE);
        strokePaint.setStrokeWidth(Math.max(1f, 1f * px));
        strokePaint.setColor(lightBg ? 0x45000000 : 0x58000000);
        if (uncertainOcc) {
            strokePaint.setPathEffect(new DashPathEffect(new float[]{4f * px, 2.5f * px}, 0f));
        }
        canvas.drawPath(boxPath, strokePaint);
    }

    private static void drawCompactRetroSecondaryCard(
            Canvas canvas,
            RectF rect,
            float radius,
            float px,
            String sectionTag,
            ClassOccurrence occ,
            float topRightInset
    ) {
        Path path = new Path();
        path.addRoundRect(rect, radius, radius, Path.Direction.CW);

        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setColor(Color.WHITE);
        canvas.drawPath(path, bg);

        canvas.save();
        canvas.clipPath(path);

        float stripH = 16f * px;
        Paint hdrBg = new Paint();
        hdrBg.setShader(new LinearGradient(
                0f, rect.top, 0f, rect.top + stripH,
                0xFFF5FAFD, 0xFFE8F3F9,
                Shader.TileMode.CLAMP
        ));
        canvas.drawRect(rect.left, rect.top, rect.right, rect.top + stripH, hdrBg);

        Paint hdrLine = new Paint();
        hdrLine.setColor(0xFFD5E4ED);
        hdrLine.setStrokeWidth(Math.max(1f, 0.9f * px));
        canvas.drawLine(rect.left, rect.top + stripH, rect.right, rect.top + stripH, hdrLine);

        float padX = 8.5f * px;
        float innerLeft = rect.left + padX;
        float innerRight = rect.right - padX;
        float innerW = Math.max(20f * px, innerRight - innerLeft);

        TextPaint tagPaint = makeTextPaint(7.4f * px, true, 0xFF445566);
        float tagY = rect.top + stripH * 0.5f - (tagPaint.ascent() + tagPaint.descent()) * 0.5f;
        CharSequence fitTag = TextUtils.ellipsize(sectionTag, tagPaint, Math.max(16f * px, innerW - topRightInset), TextUtils.TruncateAt.END);
        canvas.drawText(fitTag, 0, fitTag.length(), innerLeft, tagY, tagPaint);

        float bodyTop = rect.top + stripH + 4.5f * px;
        float bodyBottom = rect.bottom - 5.5f * px;
        float bodyH = Math.max(12f * px, bodyBottom - bodyTop);

        if (occ == null) {
            TextPaint nonePaint = makeTextPaint(8.8f * px, false, 0xFF667788);
            CharSequence fitNone = TextUtils.ellipsize("Sin más clases próximas", nonePaint, innerW, TextUtils.TruncateAt.END);
            canvas.drawText(fitNone, 0, fitNone.length(), innerLeft, bodyTop + bodyH * 0.5f - (nonePaint.ascent() + nonePaint.descent()) * 0.5f, nonePaint);
        } else {
            int barColor = parseColorSafe(occ.block.color);
            float barW = 3.5f * px;
            drawGlossyAccentBar(canvas, innerLeft, bodyTop + 1f * px, barW, Math.max(10f * px, bodyH - 2f * px), barColor, px);

            float tx = innerLeft + barW + 6f * px;
            float tw = Math.max(20f * px, innerRight - tx);

            TextPaint titlePaint = makeTextPaint(9.8f * px, true, 0xFF222222);
            TextPaint subPaint = makeTextPaint(8.1f * px, false, 0xFF5C7080);
            float titleH = titlePaint.descent() - titlePaint.ascent();
            float subH = subPaint.descent() - subPaint.ascent();

            boolean showSub = bodyH >= titleH + subH + 2f * px;
            float titleAreaH = showSub ? bodyH - subH - 2f * px : bodyH;
            float titleBase = bodyTop + (titleAreaH - titleH) * 0.5f - titlePaint.ascent();

            CharSequence fitTitle = TextUtils.ellipsize(
                    resolveSingleLineTitle(occ.block, titlePaint, tw),
                    titlePaint,
                    tw,
                    TextUtils.TruncateAt.END
            );
            canvas.drawText(fitTitle, 0, fitTitle.length(), tx, titleBase, titlePaint);

            if (showSub) {
                String subStr = buildCompactQueueSub(occ);
                CharSequence fitSub = TextUtils.ellipsize(subStr, subPaint, tw, TextUtils.TruncateAt.END);
                canvas.drawText(fitSub, 0, fitSub.length(), tx, bodyBottom - subPaint.descent(), subPaint);
            }
        }

        canvas.restore();

        Paint border = new Paint(Paint.ANTI_ALIAS_FLAG);
        border.setStyle(Paint.Style.STROKE);
        border.setStrokeWidth(Math.max(1f, 1f * px));
        border.setColor(0xFFC2D6E2);
        canvas.drawPath(path, border);
    }

    private static void drawRetroNextSingleRow(
            Canvas canvas,
            RectF box,
            float radius,
            float px,
            String tag,
            ClassOccurrence occ
    ) {
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setShader(new LinearGradient(
                0f, box.top, 0f, box.bottom,
                0xFFFFFFFF, 0xFFF3F8FB,
                Shader.TileMode.CLAMP
        ));
        canvas.drawRoundRect(box, radius, radius, bg);

        Paint border = new Paint(Paint.ANTI_ALIAS_FLAG);
        border.setStyle(Paint.Style.STROKE);
        border.setStrokeWidth(Math.max(1f, 1f * px));
        border.setColor(0xFFC2D6E2);
        canvas.drawRoundRect(box, radius, radius, border);

        float padX = 8f * px;
        float barW = 3.5f * px;
        drawGlossyAccentBar(canvas, box.left + padX, box.top + 5f * px, barW, box.height() - 10f * px, parseColorSafe(occ.block.color), px);

        float tx = box.left + padX + barW + 6f * px;
        float tw = Math.max(24f * px, box.right - padX - tx);

        TextPaint tagPaint = makeTextPaint(7.2f * px, true, 0xFF0077A8);
        TextPaint titlePaint = makeTextPaint(9.4f * px, true, 0xFF222222);

        String fullLabel = resolveSingleLineWithAffixes(tag + ": ", occ.block, "", titlePaint, tw);
        CharSequence fitTitle = TextUtils.ellipsize(fullLabel, titlePaint, tw, TextUtils.TruncateAt.END);
        canvas.drawText(fitTitle, 0, fitTitle.length(), tx, box.top + 4.5f * px - titlePaint.ascent(), titlePaint);

        String timeStr = formatShortDayTime(occ);
        CharSequence fitSub = TextUtils.ellipsize(timeStr, tagPaint, tw, TextUtils.TruncateAt.END);
        canvas.drawText(fitSub, 0, fitSub.length(), tx, box.bottom - 4.5f * px - tagPaint.descent(), tagPaint);
    }

    private static void drawRetroQueueBox(
            Canvas canvas,
            RectF box,
            float radius,
            float px,
            String headerText,
            List<ClassOccurrence> items,
            boolean showRoomWhenFits
    ) {
        Path path = new Path();
        path.addRoundRect(box, radius, radius, Path.Direction.CW);

        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setColor(Color.WHITE);
        canvas.drawPath(path, bg);

        canvas.save();
        canvas.clipPath(path);

        float hdrH = 19f * px;
        Paint hdrBg = new Paint();
        hdrBg.setShader(new LinearGradient(
                0f, box.top, 0f, box.top + hdrH,
                0xFFF5FAFD, 0xFFE8F3F9,
                Shader.TileMode.CLAMP
        ));
        canvas.drawRect(box.left, box.top, box.right, box.top + hdrH, hdrBg);

        Paint hdrLine = new Paint();
        hdrLine.setColor(0xFFD5E4ED);
        hdrLine.setStrokeWidth(Math.max(1f, 0.9f * px));
        canvas.drawLine(box.left, box.top + hdrH, box.right, box.top + hdrH, hdrLine);

        TextPaint hdrPaint = makeTextPaint(7.4f * px, true, 0xFF445566);
        float hdrTextY = box.top + hdrH * 0.5f - (hdrPaint.ascent() + hdrPaint.descent()) * 0.5f;
        CharSequence fitHdr = TextUtils.ellipsize(headerText, hdrPaint, Math.max(20f * px, box.width() - 16f * px), TextUtils.TruncateAt.END);
        canvas.drawText(fitHdr, 0, fitHdr.length(), box.left + 8.5f * px, hdrTextY, hdrPaint);

        float listTop = box.top + hdrH;
        float listH = Math.max(0f, box.bottom - listTop);

        if (items == null || items.isEmpty()) {
            TextPaint emptyP = makeTextPaint(9.0f * px, false, 0xFF667788);
            CharSequence fitE = TextUtils.ellipsize("Sin más clases próximas", emptyP, Math.max(20f * px, box.width() - 16f * px), TextUtils.TruncateAt.END);
            canvas.drawText(fitE, 0, fitE.length(), box.left + 8.5f * px, listTop + listH * 0.5f - (emptyP.ascent() + emptyP.descent()) * 0.5f, emptyP);
            canvas.restore();
            drawThinBorder(canvas, path, 0xFFC2D6E2, px);
            return;
        }

        float minRowH = 29f * px;
        int maxRows = Math.min(items.size(), Math.max(1, (int) Math.floor(listH / minRowH)));
        float rowH = Math.min(40f * px, listH / maxRows);

        Paint dividerPaint = new Paint();
        dividerPaint.setColor(0xFFDCE7EE);
        dividerPaint.setStrokeWidth(Math.max(1f, 0.9f * px));

        TextPaint titlePaint = makeTextPaint(9.7f * px, true, 0xFF222222);
        TextPaint subPaint = makeTextPaint(8.0f * px, false, 0xFF5C7080);

        for (int i = 0; i < maxRows; i++) {
            float ry = listTop + i * rowH;
            if (i > 0) {
                canvas.drawLine(box.left, ry, box.right, ry, dividerPaint);
            }

            ClassOccurrence occ = items.get(i);
            int barColor = parseColorSafe(occ.block.color);

            float padX = 8f * px;
            float barW = 3.5f * px;
            float barTop = ry + 4.5f * px;
            float barBottom = ry + rowH - 4.5f * px;
            drawGlossyAccentBar(canvas, box.left + padX, barTop, barW, Math.max(8f * px, barBottom - barTop), barColor, px);

            float tx = box.left + padX + barW + 6.5f * px;
            float tw = Math.max(20f * px, box.right - padX - tx);

            float titleH = titlePaint.descent() - titlePaint.ascent();
            float subH = subPaint.descent() - subPaint.ascent();
            float gapText = 1.5f * px;
            float totalTextH = titleH + gapText + subH;
            float startTextY = ry + Math.max(3f * px, (rowH - totalTextH) * 0.5f);

            CharSequence fitT = TextUtils.ellipsize(
                    resolveSingleLineTitle(occ.block, titlePaint, tw),
                    titlePaint,
                    tw,
                    TextUtils.TruncateAt.END
            );
            canvas.drawText(fitT, 0, fitT.length(), tx, startTextY - titlePaint.ascent(), titlePaint);

            String metaStr = showRoomWhenFits ? formatCompactTimeAndRoom(occ) : buildCompactQueueSub(occ);
            if (isUncertainBlock(occ.block)) {
                metaStr = (showRoomWhenFits ? "Puede que tengas · " : "Posible · ") + metaStr;
            }
            CharSequence fitM = TextUtils.ellipsize(metaStr, subPaint, tw, TextUtils.TruncateAt.END);
            canvas.drawText(fitM, 0, fitM.length(), tx, startTextY + titleH + gapText - subPaint.ascent(), subPaint);
        }

        canvas.restore();
        drawThinBorder(canvas, path, 0xFFC2D6E2, px);
    }

    private static void drawDaySummaryCard(
            Canvas canvas,
            RectF box,
            float radius,
            float px,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            ResolvedState state
    ) {
        Path path = new Path();
        path.addRoundRect(box, radius, radius, Path.Direction.CW);

        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setShader(new LinearGradient(
                0f, box.top, 0f, box.bottom,
                0xFFFFFFFF, 0xFFF2F7FA,
                Shader.TileMode.CLAMP
        ));
        canvas.drawPath(path, bg);

        canvas.save();
        canvas.clipPath(path);

        float padX = 9.5f * px;
        float padY = 6.5f * px;
        float innerLeft = box.left + padX;
        float innerW = Math.max(20f * px, box.width() - padX * 2f);

        TextPaint hdrPaint = makeTextPaint(7.4f * px, true, 0xFF0077A8);
        TextPaint valPaint = makeTextPaint(10.0f * px, true, 0xFF222222);
        TextPaint notePaint = makeTextPaint(8.1f * px, false, 0xFF5C7080);

        String valStr;
        if (state.totalTodayCount == 0) {
            valStr = "Día libre hoy";
        } else if (state.remainingTodayCount == 0) {
            valStr = "Jornada de hoy completa";
        } else {
            valStr = state.remainingTodayCount + (state.remainingTodayCount == 1 ? " clase pendiente hoy" : " clases pendientes hoy");
        }

        String varLine = selectedVariant != null && selectedVariant.name != null && !selectedVariant.name.isEmpty()
                ? "Variante: " + selectedVariant.name
                : (schedule != null && schedule.rangeLabel != null ? schedule.rangeLabel : "");

        float y = box.top + padY;
        canvas.drawText("RESUMEN DE HOY", innerLeft, y - hdrPaint.ascent(), hdrPaint);
        y += (hdrPaint.descent() - hdrPaint.ascent()) + 2.5f * px;

        CharSequence fitVal = TextUtils.ellipsize(valStr, valPaint, innerW, TextUtils.TruncateAt.END);
        canvas.drawText(fitVal, 0, fitVal.length(), innerLeft, y - valPaint.ascent(), valPaint);

        if (!varLine.isEmpty()) {
            float yNoteTop = y + (valPaint.descent() - valPaint.ascent()) + 2f * px;
            if (yNoteTop + (notePaint.descent() - notePaint.ascent()) <= box.bottom - padY + 1f * px) {
                CharSequence fitNote = TextUtils.ellipsize(varLine, notePaint, innerW, TextUtils.TruncateAt.END);
                canvas.drawText(fitNote, 0, fitNote.length(), innerLeft, yNoteTop - notePaint.ascent(), notePaint);
            }
        }

        canvas.restore();
        drawThinBorder(canvas, path, 0xFFC2D6E2, px);
    }

    private static void drawActiveEmptyMessage(
            Canvas canvas,
            RectF box,
            float px,
            ResolvedState state
    ) {
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setShader(new LinearGradient(
                0f, box.top, 0f, box.bottom,
                0xFFFFFFFF, 0xFFF2F7FA,
                Shader.TileMode.CLAMP
        ));
        canvas.drawRoundRect(box, 6f * px, 6f * px, bg);

        Paint border = new Paint(Paint.ANTI_ALIAS_FLAG);
        border.setStyle(Paint.Style.STROKE);
        border.setStrokeWidth(Math.max(1f, 1f * px));
        border.setColor(0xFFC2D6E2);
        canvas.drawRoundRect(box, 6f * px, 6f * px, border);

        String title = state.hasAnyBlocks
                ? "¡Sin más clases pendientes!"
                : "Horario sin clases registradas";
        String subtitle = state.hasAnyBlocks
                ? "No quedan sesiones dentro de la vigencia actual."
                : "Agrega bloques en la Agenda para verlos aquí.";

        TextPaint tP = makeTextPaint(11.2f * px, true, 0xFF334455);
        tP.setTextAlign(Paint.Align.CENTER);
        TextPaint sP = makeTextPaint(9.0f * px, false, 0xFF667788);
        sP.setTextAlign(Paint.Align.CENTER);

        float cx = box.centerX();
        float cy = box.centerY();
        float maxW = Math.max(40f * px, box.width() - 20f * px);
        CharSequence fitT = TextUtils.ellipsize(title, tP, maxW, TextUtils.TruncateAt.END);
        CharSequence fitS = TextUtils.ellipsize(subtitle, sP, maxW, TextUtils.TruncateAt.END);

        canvas.drawText(fitT, 0, fitT.length(), cx, cy - 3f * px, tP);
        canvas.drawText(fitS, 0, fitS.length(), cx, cy + 12f * px, sP);
    }

    // -------------------------------------------------------------------------
    // FUERA DE OPERACIÓN DENTRO DE PERIODO ACTIVO (DESCANSO / FIN DE SEMANA / HORA / SEM VACÍA)
    // -------------------------------------------------------------------------
    private static String buildOutOfOperationTitle(ResolvedState state) {
        if (state.activeFreePeriod != null) {
            String name = state.activeFreePeriod.name != null ? state.activeFreePeriod.name.trim() : "Descanso";
            return "Descanso: " + name;
        }
        if ("empty_alternating_week".equals(state.outOfOperationReason)) {
            return "Semana " + state.currentCycleWeek + " libre (sin clases)";
        }
        if ("non_operating_day".equals(state.outOfOperationReason)) {
            return "Día sin operación";
        }
        return "Fuera de horario operativo";
    }

    private static void drawCompactOutOfOperation(
            Canvas canvas,
            float w,
            float h,
            float px,
            int widthDp,
            ResolvedState state,
            boolean showChangeButton
    ) {
        float padX = 10f * px;
        float padY = Math.max(6f * px, h * 0.11f);
        RectF box = new RectF(padX, padY, w - padX, h - padY);
        boolean isBreak = state.activeFreePeriod != null;

        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(
                0f, box.top, 0f, box.bottom,
                isBreak ? 0xFFFFFBF0 : 0xFFFFFFFF,
                isBreak ? 0xFFFFF4D2 : 0xFFF2F7FA,
                Shader.TileMode.CLAMP
        ));
        canvas.drawRoundRect(box, 6f * px, 6f * px, fill);

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1f, 1f * px));
        stroke.setColor(isBreak ? 0xFFE5CE82 : 0xFFC2D6E2);
        canvas.drawRoundRect(box, 6f * px, 6f * px, stroke);

        float innerLeft = box.left + 9f * px;
        float rightInset = showChangeButton ? 24f * px : 0f;
        float innerTop = box.top + 6f * px;
        float innerBottom = box.bottom - 6f * px;

        TextPaint hdrPaint = makeTextPaint(8.6f * px, true, isBreak ? 0xFF7A5908 : 0xFF0077A8);
        TextPaint msgPaint = makeTextPaint(widthDp >= 210 ? 10.6f * px : 9.8f * px, true, 0xFF223344);
        TextPaint clsPaint = makeTextPaint(8.2f * px, false, 0xFF5C7080);

        float hdrH = hdrPaint.descent() - hdrPaint.ascent();
        float msgH = msgPaint.descent() - msgPaint.ascent();
        float clsH = clsPaint.descent() - clsPaint.ascent();

        String title = buildOutOfOperationTitle(state);
        float hdrW = Math.max(20f * px, (box.right - 9f * px - rightInset) - innerLeft);
        if (isBreak) {
            drawCalendarMiniIcon(canvas, innerLeft, innerTop + (hdrH - 8f * px) * 0.5f, 8f * px, px, 0xFFB07D12);
            CharSequence fitHdr = TextUtils.ellipsize(title, hdrPaint, Math.max(14f * px, hdrW - 11f * px), TextUtils.TruncateAt.END);
            canvas.drawText(fitHdr, 0, fitHdr.length(), innerLeft + 11f * px, innerTop - hdrPaint.ascent(), hdrPaint);
        } else {
            CharSequence fitHdr = TextUtils.ellipsize(title, hdrPaint, hdrW, TextUtils.TruncateAt.END);
            canvas.drawText(fitHdr, 0, fitHdr.length(), innerLeft, innerTop - hdrPaint.ascent(), hdrPaint);
        }

        String mainLine = (state.nextClassOutOfOpLabel != null && !state.nextClassOutOfOpLabel.isEmpty())
                ? state.nextClassOutOfOpLabel
                : "Sin más clases en este periodo";
        float fullW = Math.max(20f * px, box.width() - 18f * px);
        float yMsgTop = innerTop + hdrH + 3.5f * px;
        boolean canDrawCls = state.next != null && (innerBottom - (yMsgTop + msgH + 2f * px) >= clsH);

        float msgBase = yMsgTop - msgPaint.ascent();
        CharSequence fitMsg = TextUtils.ellipsize(mainLine, msgPaint, fullW, TextUtils.TruncateAt.END);
        canvas.drawText(fitMsg, 0, fitMsg.length(), innerLeft, msgBase, msgPaint);

        if (canDrawCls) {
            String nextDetail = safeTitle(state.next.block) + " · " + formatTime12h(state.next.block.startMin);
            CharSequence fitCls = TextUtils.ellipsize(nextDetail, clsPaint, fullW, TextUtils.TruncateAt.END);
            canvas.drawText(fitCls, 0, fitCls.length(), innerLeft, innerBottom - clsPaint.descent(), clsPaint);
        }
    }

    private static void drawOutOfOperationActiveBody(
            Canvas canvas,
            RectF contentBox,
            float px,
            int widthDp,
            int heightDp,
            ResolvedState state,
            boolean isLarge
    ) {
        boolean isBreak = state.activeFreePeriod != null;
        String statusHeadline = buildOutOfOperationTitle(state);
        String nextLabel = (state.nextClassOutOfOpLabel != null && !state.nextClassOutOfOpLabel.isEmpty())
                ? state.nextClassOutOfOpLabel
                : "Sin más clases programadas en este periodo.";

        boolean twoCols = widthDp >= 235 && state.next != null;
        float radius = 6f * px;

        RectF infoBox;
        RectF nextBox = null;
        if (twoCols) {
            float gap = 8f * px;
            float leftW = (contentBox.width() - gap) * 0.56f;
            infoBox = new RectF(contentBox.left, contentBox.top, contentBox.left + leftW, contentBox.bottom);
            nextBox = new RectF(infoBox.right + gap, contentBox.top, contentBox.right, contentBox.bottom);
        } else if (isLarge && state.next != null && contentBox.height() >= 145f * px) {
            float gap = 8f * px;
            float infoH = Math.min(92f * px, contentBox.height() * 0.48f);
            infoBox = new RectF(contentBox.left, contentBox.top, contentBox.right, contentBox.top + infoH);
            nextBox = new RectF(contentBox.left, infoBox.bottom + gap, contentBox.right, contentBox.bottom);
        } else {
            infoBox = contentBox;
        }

        // Tarjeta retro de descanso o fuera de operación
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setShader(new LinearGradient(
                0f, infoBox.top, 0f, infoBox.bottom,
                isBreak ? 0xFFFFFBF0 : 0xFFFFFFFF,
                isBreak ? 0xFFFFF4D2 : 0xFFF2F7FA,
                Shader.TileMode.CLAMP
        ));
        canvas.drawRoundRect(infoBox, radius, radius, fill);

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1f, 1f * px));
        stroke.setColor(isBreak ? 0xFFE5CE82 : 0xFFC2D6E2);
        canvas.drawRoundRect(infoBox, radius, radius, stroke);

        float padX = 10f * px;
        float padY = 8f * px;
        float innerLeft = infoBox.left + padX;
        float innerW = Math.max(24f * px, infoBox.width() - padX * 2f);
        float y = infoBox.top + padY;
        float yBot = infoBox.bottom - padY;

        TextPaint tagPaint = makeTextPaint(8.0f * px, true, isBreak ? 0xFFB07D12 : 0xFF0077A8);
        TextPaint msgPaint = makeTextPaint(isLarge ? 12.2f * px : 11.2f * px, true, isBreak ? 0xFF4A3504 : 0xFF223344);
        TextPaint hintPaint = makeTextPaint(8.6f * px, false, isBreak ? 0xFF7A5908 : 0xFF5C7080);

        float tagH = tagPaint.descent() - tagPaint.ascent();
        float msgLineH = msgPaint.descent() - msgPaint.ascent();
        float hintH = hintPaint.descent() - hintPaint.ascent();

        if (isBreak) {
            drawCalendarMiniIcon(canvas, innerLeft, y + (tagH - 8.5f * px) * 0.5f, 8.5f * px, px, 0xFFB07D12);
            CharSequence fitTag = TextUtils.ellipsize(statusHeadline.toUpperCase(), tagPaint, Math.max(16f * px, innerW - 12f * px), TextUtils.TruncateAt.END);
            canvas.drawText(fitTag, 0, fitTag.length(), innerLeft + 12f * px, y - tagPaint.ascent(), tagPaint);
        } else {
            CharSequence fitTag = TextUtils.ellipsize(statusHeadline.toUpperCase(), tagPaint, innerW, TextUtils.TruncateAt.END);
            canvas.drawText(fitTag, 0, fitTag.length(), innerLeft, y - tagPaint.ascent(), tagPaint);
        }
        y += tagH + 5f * px;

        String subHint = "";
        if (isBreak && state.activeFreePeriod != null) {
            String fpStart = formatDayAndMonthEs(state.activeFreePeriod.startDate);
            String fpEnd = formatDayAndMonthEs(state.activeFreePeriod.endDate);
            if (fpStart != null && fpEnd != null) {
                subHint = fpStart.equals(fpEnd) ? fpStart : ("Del " + fpStart + " al " + fpEnd);
            }
        } else if (state.next != null && nextBox == null) {
            String hintPrefix = isUncertainBlock(state.next.block) ? "Puede que tengas " : "";
            String hintSuffix = " · " + formatTime12h(state.next.block.startMin);
            subHint = resolveSingleLineWithAffixes(hintPrefix, state.next.block, hintSuffix, hintPaint, innerW);
        }

        boolean canShowHint = !subHint.isEmpty() && (yBot - y >= msgLineH + hintH + 6f * px);
        float availForMsg = canShowHint ? (yBot - y - hintH - 4f * px) : (yBot - y);
        int maxLines = availForMsg >= msgLineH * 2.15f ? 2 : 1;

        StaticLayout msgLayout = StaticLayout.Builder
                .obtain(nextLabel, 0, nextLabel.length(), msgPaint, Math.max(20, Math.round(innerW)))
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setMaxLines(maxLines)
                .setEllipsize(TextUtils.TruncateAt.END)
                .setIncludePad(false)
                .build();

        canvas.save();
        canvas.translate(innerLeft, y);
        msgLayout.draw(canvas);
        canvas.restore();

        if (canShowHint) {
            CharSequence fitHint = TextUtils.ellipsize(subHint, hintPaint, innerW, TextUtils.TruncateAt.END);
            canvas.drawText(fitHint, 0, fitHint.length(), innerLeft, yBot - hintPaint.descent(), hintPaint);
        }

        if (nextBox != null && state.next != null) {
            List<ClassOccurrence> queue = new ArrayList<>();
            queue.add(state.next);
            queue.addAll(state.later);
            drawRetroQueueBox(canvas, nextBox, radius, px, "PRÓXIMAS CLASES REALES", queue, true);
        }
    }

    // -------------------------------------------------------------------------
    // HELPERS DE DIBUJO RETRO
    // -------------------------------------------------------------------------
    private static void drawThinBorder(Canvas canvas, Path path, int color, float px) {
        Paint border = new Paint(Paint.ANTI_ALIAS_FLAG);
        border.setStyle(Paint.Style.STROKE);
        border.setStrokeWidth(Math.max(1f, 1f * px));
        border.setColor(color);
        canvas.drawPath(path, border);
    }

    private static void drawGlossyAccentBar(
            Canvas canvas,
            float left,
            float top,
            float width,
            float height,
            int baseColor,
            float px
    ) {
        if (width <= 0f || height <= 0f) return;
        RectF barRect = new RectF(left, top, left + width, top + height);
        float r = Math.min(2f * px, width * 0.5f);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new LinearGradient(
                0f, top, 0f, top + height,
                blendColor(baseColor, 0xFFFFFFFF, 0.22f),
                blendColor(baseColor, 0xFF000000, 0.12f),
                Shader.TileMode.CLAMP
        ));
        canvas.drawRoundRect(barRect, r, r, p);
    }

    private static void drawRetroProgressBar(
            Canvas canvas,
            float left,
            float top,
            float width,
            float height,
            float ratio,
            int fillColor,
            int trackColor
    ) {
        if (width <= 0f || height <= 0f) return;
        float clamped = Math.max(0f, Math.min(1f, ratio));
        float r = height * 0.5f;

        Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        trackPaint.setColor(trackColor);
        canvas.drawRoundRect(new RectF(left, top, left + width, top + height), r, r, trackPaint);

        if (clamped > 0f) {
            float fillW = Math.max(height, width * clamped);
            Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            fillPaint.setColor(fillColor);
            canvas.drawRoundRect(new RectF(left, top, left + fillW, top + height), r, r, fillPaint);
        }
    }

    private static void drawCalendarMiniIcon(
            Canvas canvas,
            float x,
            float y,
            float size,
            float px,
            int color
    ) {
        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(Math.max(1f, 1.0f * px));
        stroke.setColor(color);
        RectF r = new RectF(x, y + 1.2f * px, x + size, y + size);
        canvas.drawRoundRect(r, 1.2f * px, 1.2f * px, stroke);
        canvas.drawLine(x, y + 3.4f * px, x + size, y + 3.4f * px, stroke);
        canvas.drawLine(x + size * 0.30f, y, x + size * 0.30f, y + 2.0f * px, stroke);
        canvas.drawLine(x + size * 0.70f, y, x + size * 0.70f, y + 2.0f * px, stroke);
    }

    // -------------------------------------------------------------------------
    // HELPERS DE FECHA, HORAS Y FORMATO
    // -------------------------------------------------------------------------
    private static List<ClassOccurrence> buildSecondaryQueue(ResolvedState state, boolean inClass) {
        List<ClassOccurrence> queue = new ArrayList<>();
        if (inClass && state.next != null) {
            queue.add(state.next);
        }
        queue.addAll(state.later);
        return queue;
    }

    private static String buildScheduleDisplayName(
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant variant
    ) {
        String baseName = schedule != null && schedule.name != null && !schedule.name.trim().isEmpty()
                ? schedule.name.trim()
                : "Horario";
        if (variant != null && variant.name != null && !variant.name.trim().isEmpty()) {
            return baseName + " · " + variant.name.trim();
        }
        return baseName;
    }

    private static String buildUpcomingScheduleTitle(ResolvedState state) {
        if (state.nextUpcomingSchedule == null) return "";
        return buildScheduleDisplayName(state.nextUpcomingSchedule, state.nextUpcomingVariant);
    }

    private static String buildUpcomingStartLine(ResolvedState state) {
        if (state.nextUpcomingSchedule == null) return null;
        long d = state.nextUpcomingDaysUntil;
        String dayMonthEs = formatDayAndMonthEs(state.nextUpcomingSchedule.startDate);
        String prefix;
        if (d <= 0) {
            prefix = "Inicia pronto";
        } else if (d == 1) {
            prefix = "Inicia mañana";
        } else {
            prefix = "Inicia en " + d + " días";
        }
        return dayMonthEs != null ? (prefix + " (" + dayMonthEs + ")") : prefix;
    }

    private static boolean isUncertainBlock(ScheduleWidgetStore.WidgetBlock blk) {
        return blk != null && "overlap".equals(blk.altMode);
    }

    private static String safeTitle(ScheduleWidgetStore.WidgetBlock blk) {
        return (blk != null && blk.title != null && !blk.title.trim().isEmpty()) ? blk.title.trim() : "Clase";
    }

    private static String safeShortTitle(ScheduleWidgetStore.WidgetBlock blk) {
        return (blk != null && blk.shortTitle != null) ? blk.shortTitle.trim() : "";
    }

    private static String resolveSingleLineTitle(
            ScheduleWidgetStore.WidgetBlock blk,
            TextPaint paint,
            float maxWidth
    ) {
        String full = safeTitle(blk);
        String shortStr = safeShortTitle(blk);
        if (!shortStr.isEmpty() && !shortStr.equals(full) && paint != null && paint.measureText(full) > maxWidth) {
            return shortStr;
        }
        return full;
    }

    private static String resolveSingleLineWithAffixes(
            String prefix,
            ScheduleWidgetStore.WidgetBlock blk,
            String suffix,
            TextPaint paint,
            float maxWidth
    ) {
        String p = prefix != null ? prefix : "";
        String s = suffix != null ? suffix : "";
        String full = safeTitle(blk);
        String shortStr = safeShortTitle(blk);
        String combinedFull = p + full + s;
        if (!shortStr.isEmpty() && !shortStr.equals(full) && paint != null && paint.measureText(combinedFull) > maxWidth) {
            return p + shortStr + s;
        }
        return combinedFull;
    }

    private static String resolveMultiLineTitle(
            ScheduleWidgetStore.WidgetBlock blk,
            TextPaint paint,
            int widthPx,
            int maxLines
    ) {
        String full = safeTitle(blk);
        String shortStr = safeShortTitle(blk);
        if (shortStr.isEmpty() || shortStr.equals(full) || paint == null) {
            return full;
        }
        if (maxLines <= 1) {
            return paint.measureText(full) > widthPx ? shortStr : full;
        }
        StaticLayout probe = StaticLayout.Builder
                .obtain(full, 0, full.length(), paint, Math.max(10, widthPx))
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setIncludePad(false)
                .build();
        return probe.getLineCount() > maxLines ? shortStr : full;
    }

    private static TextPaint makeTextPaint(float textSizePx, boolean bold, int color) {
        TextPaint tp = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        tp.setTextSize(textSizePx);
        tp.setColor(color);
        tp.setTypeface(Typeface.create(Typeface.SANS_SERIF, bold ? Typeface.BOLD : Typeface.NORMAL));
        return tp;
    }

    private static String buildStatusTag(ResolvedState state, ClassOccurrence primary, boolean shortForm) {
        boolean uncertain = primary != null && isUncertainBlock(primary.block);
        if (state.current != null) {
            boolean curUncertain = isUncertainBlock(state.current.block);
            int rem = Math.max(1, state.current.block.endMin - state.nowMinutes);
            if (curUncertain) {
                return shortForm
                        ? ("POSIBLE CLASE · " + formatDurationShort(rem))
                        : ("PUEDE QUE ESTÉS EN CLASE · Quedan " + formatDurationShort(rem));
            }
            return "EN CLASE · Quedan " + formatDurationShort(rem);
        }
        if (primary.dayOffset == 0) {
            int until = Math.max(1, primary.block.startMin - state.nowMinutes);
            if (uncertain) {
                return shortForm
                        ? ("POSIBLE · En " + formatDurationShort(until))
                        : ("PUEDE QUE TENGAS · En " + formatDurationShort(until));
            }
            return "SIGUIENTE · En " + formatDurationShort(until);
        }
        if (primary.dayOffset == 1) {
            return (uncertain ? "POSIBLE MAÑANA · " : "MAÑANA · ") + formatTime12h(primary.block.startMin);
        }
        int dow = (primary.date.getDayOfWeek().getValue() + 6) % 7;
        return (uncertain ? "POSIBLE " : "")
                + (shortForm ? DAYS_SHORT_CAP[dow] : DAYS_LONG_CAP[dow]).toUpperCase()
                + " · " + formatTime12h(primary.block.startMin);
    }

    private static String buildCompactMetaLine(
            ClassOccurrence primary,
            ResolvedState state,
            TextPaint paint,
            float maxWidth
    ) {
        String room = formatRoomTag(primary.block.room);
        if (state.current != null && state.next != null) {
            String nextPrefix = (!room.isEmpty() ? room + " · " : "")
                    + (isUncertainBlock(state.next.block) ? "Quizá: " : "Sig: ");
            String nextSuffix = " (" + formatShortDayTime(state.next) + ")";
            return resolveSingleLineWithAffixes(nextPrefix, state.next.block, nextSuffix, paint, maxWidth);
        }
        String range = formatOccurrenceRange(primary);
        return !room.isEmpty() ? range + " · " + room : range;
    }

    private static String buildCompactQueueSub(ClassOccurrence occ) {
        String timeStr = formatShortDayTime(occ);
        String room = formatRoomTag(occ.block.room);
        String base = !room.isEmpty() ? timeStr + " · " + room : timeStr;
        return isUncertainBlock(occ.block) ? ("Posible · " + base) : base;
    }

    private static String formatDurationShort(int totalMinutes) {
        int m = Math.max(1, totalMinutes);
        int h = m / 60;
        int rem = m % 60;
        if (h == 0) return rem + " min";
        if (rem == 0) return h + " h";
        return h + " h " + rem + " m";
    }

    private static String formatShortDayTime(ClassOccurrence occ) {
        if (occ == null || occ.block == null) return "";
        String t = formatTime12h(occ.block.startMin);
        if (occ.dayOffset == 0) return t;
        if (occ.dayOffset == 1) return "Mañana " + t;
        int dow = (occ.date.getDayOfWeek().getValue() + 6) % 7;
        return DAYS_SHORT_CAP[dow] + " " + t;
    }

    private static String formatOccurrenceRange(ClassOccurrence occ) {
        if (occ == null || occ.block == null) return "";
        String range = formatTime12h(occ.block.startMin) + " – " + formatTime12h(occ.block.endMin);
        if (occ.dayOffset == 0) return "Hoy · " + range;
        if (occ.dayOffset == 1) return "Mañana · " + range;
        int dow = (occ.date.getDayOfWeek().getValue() + 6) % 7;
        return DAYS_LONG_CAP[dow] + " · " + range;
    }

    private static String formatCompactTimeAndRoom(ClassOccurrence occ) {
        String time = formatOccurrenceRange(occ);
        String room = formatRoomTag(occ.block.room);
        return room.isEmpty() ? time : (time + " · " + room);
    }

    private static String formatRoomAndGroup(ScheduleWidgetStore.WidgetBlock blk) {
        if (blk == null) return "";
        String room = formatRoomTag(blk.room);
        String group = blk.group != null ? blk.group.trim() : "";
        if (!room.isEmpty() && !group.isEmpty()) return room + " · " + group;
        return !room.isEmpty() ? room : group;
    }

    private static String formatRoomTag(String room) {
        if (room == null) return "";
        String trimmed = room.trim();
        if (trimmed.isEmpty()) return "";
        if (trimmed.toLowerCase().startsWith("salón") || trimmed.toLowerCase().startsWith("salon")) {
            return trimmed;
        }
        return "Salón " + trimmed;
    }

    private static String formatTime12h(int totalMinutes) {
        int clamped = Math.max(0, Math.min(1440, totalMinutes));
        if (clamped == 1440) return "12:00 AM";
        int h24 = clamped / 60;
        int m = clamped % 60;
        String suffix = h24 >= 12 ? " PM" : " AM";
        int h12 = h24 % 12 == 0 ? 12 : h24 % 12;
        return h12 + ":" + (m < 10 ? "0" + m : String.valueOf(m)) + suffix;
    }

    private static float computeProgressRatio(ScheduleWidgetStore.WidgetBlock blk, int nowMinutes) {
        if (blk == null) return 0f;
        int span = Math.max(1, blk.endMin - blk.startMin);
        return Math.max(0.03f, Math.min(1f, (nowMinutes - blk.startMin) / (float) span));
    }

    private static int blendColor(int baseColor, int targetColor, float ratio) {
        float inv = 1f - ratio;
        int r = Math.round(Color.red(baseColor) * inv + Color.red(targetColor) * ratio);
        int g = Math.round(Color.green(baseColor) * inv + Color.green(targetColor) * ratio);
        int b = Math.round(Color.blue(baseColor) * inv + Color.blue(targetColor) * ratio);
        return Color.rgb(
                Math.max(0, Math.min(255, r)),
                Math.max(0, Math.min(255, g)),
                Math.max(0, Math.min(255, b))
        );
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

    private static String formatOutOfOperationNextClassLabel(
            LocalDate today,
            LocalDate target,
            int weekStartDay
    ) {
        if (today == null || target == null) return "";
        long diffDays = ChronoUnit.DAYS.between(today, target);
        if (diffDays <= 0) return "";
        if (diffDays == 1) return "primera clase mañana";

        int normStart = ((weekStartDay % 7) + 7) % 7;
        int todayDow = (today.getDayOfWeek().getValue() + 6) % 7;
        int targetDow = (target.getDayOfWeek().getValue() + 6) % 7;
        LocalDate todayWeekStart = today.minusDays((todayDow - normStart + 7) % 7);
        LocalDate targetWeekStart = target.minusDays((targetDow - normStart + 7) % 7);
        long weekDiff = ChronoUnit.DAYS.between(todayWeekStart, targetWeekStart) / 7L;

        if (weekDiff == 0) {
            return "primera clase en " + diffDays + " días";
        }

        String dayName = DAYS_LONG_CAP[targetDow].toLowerCase();
        String monthName = MONTHS_ES[target.getMonthValue() - 1];

        if (weekDiff == 1) {
            return "primera clase el " + dayName + " de la próxima semana";
        }
        if (target.getYear() == today.getYear()) {
            return "primera clase el " + dayName + " " + target.getDayOfMonth() + " de " + monthName;
        }
        return "primera clase el " + dayName + " " + target.getDayOfMonth() + " de " + monthName + " de " + target.getYear();
    }

    private static List<ScheduleWidgetStore.WidgetBlock> getSortedBlocksForDate(
            List<ScheduleWidgetStore.WidgetBlock> sourceBlocks,
            LocalDate targetDate,
            ScheduleWidgetStore.WidgetSchedule schedule,
            int weekStartDay
    ) {
        if (sourceBlocks == null || sourceBlocks.isEmpty() || targetDate == null || schedule == null) {
            return Collections.emptyList();
        }
        LocalDate start = parseDateSafe(schedule.startDate);
        LocalDate end = parseDateSafe(schedule.endDate);
        if (start != null && targetDate.isBefore(start)) return Collections.emptyList();
        if (end != null && targetDate.isAfter(end)) return Collections.emptyList();
        if (findActiveFreePeriod(schedule, targetDate) != null) return Collections.emptyList();

        int dow = (targetDate.getDayOfWeek().getValue() + 6) % 7;
        if (schedule.operatingDays != null && !schedule.operatingDays.isEmpty()
                && !schedule.operatingDays.contains(dow)) {
            return Collections.emptyList();
        }

        String cycleWeek = computeAlternatingCycleWeek(schedule, targetDate, weekStartDay);
        if (schedule.altWeeksEnabled) {
            if (("A".equals(cycleWeek) && schedule.altWeekAEmpty)
                    || ("B".equals(cycleWeek) && schedule.altWeekBEmpty)) {
                return Collections.emptyList();
            }
        }

        int opStart = Math.max(0, schedule.operatingStartMin);
        int opEnd = Math.min(1440, Math.max(opStart + 60, schedule.operatingEndMin));
        int periodWeek = computePeriodWeekNumber(targetDate, schedule.startDate, schedule.endDate, weekStartDay);

        List<ScheduleWidgetStore.WidgetBlock> out = new ArrayList<>();
        for (ScheduleWidgetStore.WidgetBlock blk : sourceBlocks) {
            if (blk == null || blk.dayOfWeek != dow) continue;
            if (blk.endMin <= opStart || blk.startMin >= opEnd) continue;
            if (schedule.altWeeksEnabled) {
                String wc = blk.weekCycle != null ? blk.weekCycle : "all";
                if (!"all".equals(wc) && !wc.equals(cycleWeek)) {
                    continue;
                }
            }
            String mode = blk.altMode != null ? blk.altMode : "";
            if (mode.isEmpty() || "overlap".equals(mode)) {
                out.add(blk);
            } else if ("interleaved".equals(mode)) {
                boolean wantPrimary = (periodWeek % 2) == 1;
                if ((wantPrimary && "A".equals(blk.altSide)) || (!wantPrimary && "B".equals(blk.altSide))) {
                    out.add(blk);
                }
            } else if ("specific_weeks".equals(mode)) {
                boolean useSecondary = blk.altWeeks != null && blk.altWeeks.contains(periodWeek);
                if ((useSecondary && "B".equals(blk.altSide)) || (!useSecondary && "A".equals(blk.altSide))) {
                    out.add(blk);
                }
            } else {
                out.add(blk);
            }
        }

        Collections.sort(out, new Comparator<ScheduleWidgetStore.WidgetBlock>() {
            @Override
            public int compare(ScheduleWidgetStore.WidgetBlock a, ScheduleWidgetStore.WidgetBlock b) {
                int cmp = Integer.compare(a.startMin, b.startMin);
                return cmp != 0 ? cmp : Integer.compare(a.endMin, b.endMin);
            }
        });
        return out;
    }

    private static int computePeriodWeekNumber(
            LocalDate targetDate,
            String startDateIso,
            String endDateIso,
            int weekStartDay
    ) {
        LocalDate start = parseDateSafe(startDateIso);
        LocalDate end = parseDateSafe(endDateIso);
        if (start == null || end == null || start.isAfter(end)) return 1;
        if (targetDate.isBefore(start) || targetDate.isAfter(end)) return 1;
        int normStart = ((weekStartDay % 7) + 7) % 7;
        int startDow = (start.getDayOfWeek().getValue() + 6) % 7;
        int offset = (startDow - normStart + 7) % 7;
        LocalDate firstAnchor = start.minusDays(offset);
        long diffDays = ChronoUnit.DAYS.between(firstAnchor, targetDate);
        return Math.max(1, (int) (diffDays / 7L) + 1);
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

    private static long epochAtDateMinute(LocalDate date, int totalMinutes) {
        int clamped = Math.max(0, Math.min(1440, totalMinutes));
        LocalDateTime dt = date.atStartOfDay().plusMinutes(clamped);
        return dt.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }

    private static long epochAtNextMidnight(LocalDate today) {
        LocalDateTime dt = today.plusDays(1).atStartOfDay().plusMinutes(1);
        return dt.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }
}
