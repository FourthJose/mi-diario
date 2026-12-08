package com.josedavid.midiario;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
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
 * Renderiza el widget de "Clase actual y siguiente" adaptándose dinámicamente
 * a cualquier tamaño desde 2x1 hasta formatos grandes con radio exterior de 28dp.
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
        public boolean hasAnyBlocks = false;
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
        return renderWithMeta(context, schedule, selectedVariant, weekStartDay, widthDp, heightDp).bitmap;
    }

    public static RenderResult renderWithMeta(
            Context context,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            int weekStartDay,
            int widthDp,
            int heightDp
    ) {
        ResolvedState state = resolveState(schedule, selectedVariant, weekStartDay);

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
        // Radio exterior estándar de 28dp (protegido únicamente si el alto físico es menor a ~58dp)
        float cornerR = Math.min(28f * px, Math.min(w, h) * 0.48f);

        RectF cardRect = new RectF(0.75f * px, 0.75f * px, w - 0.75f * px, h - 0.75f * px);
        Path cardPath = new Path();
        cardPath.addRoundRect(cardRect, cornerR, cornerR, Path.Direction.CW);

        Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        bgPaint.setColor(Color.WHITE);
        canvas.drawPath(cardPath, bgPaint);

        canvas.save();
        canvas.clipPath(cardPath);

        if (safeHeightDp < 92) {
            drawCompactStrip(canvas, w, h, px, safeWidthDp, safeHeightDp, schedule, selectedVariant, state);
        } else if (safeHeightDp < 175) {
            drawMediumLayout(canvas, w, h, px, safeWidthDp, safeHeightDp, schedule, selectedVariant, state);
        } else {
            drawLargeLayout(canvas, w, h, px, safeWidthDp, safeHeightDp, schedule, selectedVariant, state);
        }

        canvas.restore();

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
            int weekStartDay
    ) {
        ResolvedState state = new ResolvedState();
        if (schedule == null) return state;

        LocalDate today = LocalDate.now();
        LocalTime nowTime = LocalTime.now();
        int nowMin = nowTime.getHour() * 60 + nowTime.getMinute();
        state.nowMinutes = nowMin;

        List<ScheduleWidgetStore.WidgetBlock> sourceBlocks =
                selectedVariant != null ? selectedVariant.blocks : schedule.blocks;
        state.hasAnyBlocks = sourceBlocks != null && !sourceBlocks.isEmpty();

        LocalDate startDate = parseDateSafe(schedule.startDate);
        LocalDate endDate = parseDateSafe(schedule.endDate);

        if (startDate != null && startDate.isAfter(today)) {
            state.scheduleStatus = "upcoming";
            state.daysUntilStart = Math.max(1L, ChronoUnit.DAYS.between(today, startDate));
        } else if (endDate != null && endDate.isBefore(today)) {
            state.scheduleStatus = "past";
        } else {
            state.scheduleStatus = "active";
        }

        if (!state.hasAnyBlocks) {
            state.nextTransitionEpochMs = epochAtNextMidnight(today);
            return state;
        }

        if ("past".equals(state.scheduleStatus)) {
            state.nextTransitionEpochMs = 0L;
            return state;
        }

        if ("upcoming".equals(state.scheduleStatus) && startDate != null) {
            LocalDate scanLimit = startDate.plusDays(13);
            if (endDate != null && endDate.isBefore(scanLimit)) {
                scanLimit = endDate;
            }
            List<ClassOccurrence> upcomingClasses = new ArrayList<>();
            for (LocalDate d = startDate; !d.isAfter(scanLimit) && upcomingClasses.size() < 7; d = d.plusDays(1)) {
                List<ScheduleWidgetStore.WidgetBlock> dayBlocks = getSortedBlocksForDate(
                        sourceBlocks, d, schedule.startDate, schedule.endDate, weekStartDay
                );
                int offset = (int) ChronoUnit.DAYS.between(today, d);
                for (ScheduleWidgetStore.WidgetBlock blk : dayBlocks) {
                    ClassOccurrence occ = new ClassOccurrence();
                    occ.block = blk;
                    occ.date = d;
                    occ.dayOffset = offset;
                    upcomingClasses.add(occ);
                    if (upcomingClasses.size() >= 7) break;
                }
            }
            if (!upcomingClasses.isEmpty()) {
                state.next = upcomingClasses.get(0);
                for (int i = 1; i < upcomingClasses.size(); i++) {
                    state.later.add(upcomingClasses.get(i));
                }
            }
            state.nextTransitionEpochMs = epochAtNextMidnight(today);
            return state;
        }

        // Horario activo (o sin fechas límite)
        List<ScheduleWidgetStore.WidgetBlock> todayBlocks = getSortedBlocksForDate(
                sourceBlocks, today, schedule.startDate, schedule.endDate, weekStartDay
        );
        state.totalTodayCount = todayBlocks.size();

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

        List<ClassOccurrence> futureQueue = new ArrayList<>();
        for (ScheduleWidgetStore.WidgetBlock blk : todayBlocks) {
            if (state.current != null && blk == state.current.block) continue;
            if (blk.startMin > nowMin || (state.current != null && blk.endMin > nowMin && blk.startMin >= state.current.block.startMin)) {
                if (blk.startMin > nowMin || (state.current != null && blk.startMin == state.current.block.startMin)) {
                    ClassOccurrence occ = new ClassOccurrence();
                    occ.block = blk;
                    occ.date = today;
                    occ.dayOffset = 0;
                    futureQueue.add(occ);
                }
            }
        }

        LocalDate futureLimit = today.plusDays(14);
        if (endDate != null && endDate.isBefore(futureLimit)) {
            futureLimit = endDate;
        }
        for (LocalDate d = today.plusDays(1); !d.isAfter(futureLimit) && futureQueue.size() < 7; d = d.plusDays(1)) {
            List<ScheduleWidgetStore.WidgetBlock> dayBlocks = getSortedBlocksForDate(
                    sourceBlocks, d, schedule.startDate, schedule.endDate, weekStartDay
            );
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

        // Calcular la próxima transición para refrescar el widget automáticamente
        long nowMs = System.currentTimeMillis();
        if (state.current != null) {
            long endMs = epochAtDateMinute(today, state.current.block.endMin);
            state.nextTransitionEpochMs = Math.min(endMs, nowMs + 10 * 60_000L);
        } else if (state.next != null && state.next.dayOffset == 0) {
            long startMs = epochAtDateMinute(today, state.next.block.startMin);
            state.nextTransitionEpochMs = Math.min(startMs, nowMs + 15 * 60_000L);
        } else {
            state.nextTransitionEpochMs = epochAtNextMidnight(today);
        }

        return state;
    }

    // -------------------------------------------------------------------------
    // CASO 1: TIRA COMPACTA (2x1, 3x1, 4x1, 5x1 -> heightDp < 92)
    // -------------------------------------------------------------------------
    private static void drawCompactStrip(
            Canvas canvas,
            float w,
            float h,
            float px,
            int widthDp,
            int heightDp,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            ResolvedState state
    ) {
        if (!state.hasAnyBlocks || "past".equals(state.scheduleStatus) || (state.current == null && state.next == null)) {
            drawCompactEmpty(canvas, w, h, px, schedule, state);
            return;
        }

        boolean wideStrip = widthDp >= 195;
        float padX = Math.max(8f * px, Math.min(12f * px, w * 0.04f));
        float padY = Math.max(6f * px, h * 0.11f);
        float switchReserveRight = 24f * px;

        if (!wideStrip) {
            // 2x1 ultra-compacto: mostrar clase actual (con pista de la siguiente) o siguiente clase
            ClassOccurrence primary = state.current != null ? state.current : state.next;
            boolean inClass = state.current != null;
            int accentColor = parseColorSafe(primary.block.color);

            // Barra de acento vertical a la izquierda adaptada al margen curvo de 28dp
            float barW = 4.5f * px;
            float barLeft = padX + 2f * px;
            float barTop = padY + 2f * px;
            float barBottom = h - padY - (inClass ? 5f * px : 2f * px);
            Paint barPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
            barPaint.setColor(accentColor);
            canvas.drawRoundRect(new RectF(barLeft, barTop, barLeft + barW, barBottom), barW * 0.5f, barW * 0.5f, barPaint);

            float textLeft = barLeft + barW + 7f * px;
            float textRight = w - padX - 4f * px;

            // Línea 1: Estado (respetando el botón ⇄ arriba a la derecha)
            String statusText = buildStatusTag(state, primary, true);
            TextPaint statusPaint = makeTextPaint(8.5f * px, true, inClass ? 0xFF1A7F37 : 0xFF0077A8);
            float statusY = barTop - statusPaint.ascent() * 0.9f;
            CharSequence fitStatus = TextUtils.ellipsize(
                    statusText,
                    statusPaint,
                    Math.max(20f * px, (w - switchReserveRight - 8f * px) - textLeft),
                    TextUtils.TruncateAt.END
            );
            canvas.drawText(fitStatus, 0, fitStatus.length(), textLeft, statusY, statusPaint);

            // Línea 2: Nombre de la materia
            TextPaint titlePaint = makeTextPaint(heightDp >= 64 ? 12.5f * px : 11f * px, true, 0xFF1F2428);
            float centerMidY = (barTop + statusPaint.descent() - statusPaint.ascent() + barBottom) * 0.5f;
            float titleY = centerMidY - (titlePaint.ascent() + titlePaint.descent()) * 0.5f - (heightDp >= 56 ? 4.5f * px : 3f * px);
            CharSequence fitTitle = TextUtils.ellipsize(
                    safeTitle(primary.block),
                    titlePaint,
                    Math.max(30f * px, textRight - textLeft),
                    TextUtils.TruncateAt.END
            );
            canvas.drawText(fitTitle, 0, fitTitle.length(), textLeft, titleY, titlePaint);

            // Línea 3: Si está en clase -> "Sig: ..." o horario; si espera -> horario + salón
            String bottomText;
            if (inClass && state.next != null) {
                bottomText = "Sig: " + safeTitle(state.next.block) + " · " + formatShortDayTime(state.next);
            } else {
                bottomText = formatCompactTimeAndRoom(primary);
            }
            TextPaint subPaint = makeTextPaint(8.8f * px, false, 0xFF556677);
            float subY = barBottom - subPaint.descent() - 1f * px;
            CharSequence fitSub = TextUtils.ellipsize(
                    bottomText,
                    subPaint,
                    Math.max(30f * px, textRight - textLeft),
                    TextUtils.TruncateAt.END
            );
            canvas.drawText(fitSub, 0, fitSub.length(), textLeft, subY, subPaint);

            if (inClass) {
                drawProgressBar(
                        canvas,
                        textLeft,
                        h - padY + 1f * px,
                        textRight - textLeft,
                        2.8f * px,
                        computeProgressRatio(primary.block, state.nowMinutes),
                        accentColor,
                        0xFFDDE8EE
                );
            }
            return;
        }

        // 3x1, 4x1, 5x1: Dos tarjetas lado a lado dentro del contenedor
        float innerLeft = 7f * px;
        float innerTop = 6f * px;
        float innerRight = w - 7f * px;
        float innerBottom = h - 6f * px;
        float gap = 7f * px;
        float availW = innerRight - innerLeft - gap;
        float leftCardW = availW * 0.55f;
        float rightCardW = availW - leftCardW;
        float innerR = cornerRInner(w, h, px);

        ClassOccurrence primary = state.current != null ? state.current : state.next;
        boolean inClass = state.current != null;
        RectF leftRect = new RectF(innerLeft, innerTop, innerLeft + leftCardW, innerBottom);
        drawHeroBlockCard(canvas, leftRect, innerR, px, primary, state, inClass, false);

        RectF rightRect = new RectF(innerLeft + leftCardW + gap, innerTop, innerRight, innerBottom);
        ClassOccurrence secondary = inClass ? state.next : (!state.later.isEmpty() ? state.later.get(0) : null);
        String rightHeader = inClass ? "SIGUIENTE" : "DESPUÉS";
        drawCompactSecondaryCard(canvas, rightRect, innerR, px, rightHeader, secondary, 22f * px, schedule);
    }

    private static void drawCompactEmpty(
            Canvas canvas,
            float w,
            float h,
            float px,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ResolvedState state
    ) {
        float padX = 14f * px;
        float textRight = w - 30f * px;
        String top = schedule.name != null ? schedule.name : "Horario";
        String msg = "past".equals(state.scheduleStatus)
                ? "Horario finalizado"
                : state.hasAnyBlocks
                        ? "¡Sin más clases pendientes!"
                        : "Sin clases registradas";

        TextPaint topPaint = makeTextPaint(9.5f * px, true, 0xFF056DA1);
        TextPaint msgPaint = makeTextPaint(11f * px, true, 0xFF445566);

        float cy = h * 0.5f;
        CharSequence fitTop = TextUtils.ellipsize(top, topPaint, Math.max(20f * px, textRight - padX), TextUtils.TruncateAt.END);
        CharSequence fitMsg = TextUtils.ellipsize(msg, msgPaint, Math.max(20f * px, w - padX * 2f), TextUtils.TruncateAt.END);
        canvas.drawText(fitTop, 0, fitTop.length(), padX, cy - 3f * px, topPaint);
        canvas.drawText(fitMsg, 0, fitMsg.length(), padX, cy + 12f * px, msgPaint);
    }

    // -------------------------------------------------------------------------
    // CASO 2: MEDIANO / CUADRADO (2x2, 3x2, 4x2, 5x2 -> 92 <= heightDp < 175)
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
            ResolvedState state
    ) {
        boolean showFullChangeBtn = widthDp >= 200;
        float headerH = drawRetroHeader(
                canvas, w, px, 28f * px, schedule, selectedVariant,
                showFullChangeBtn ? 70f * px : 32f * px
        );

        float upcomingH = 0f;
        if ("upcoming".equals(state.scheduleStatus) && heightDp >= 122) {
            upcomingH = drawUpcomingStrip(canvas, w, headerH, px, schedule, state);
        }

        float contentTop = headerH + upcomingH + 8f * px;
        float contentBottom = h - 9f * px;
        float contentLeft = 10f * px;
        float contentRight = w - 10f * px;

        if (!state.hasAnyBlocks || "past".equals(state.scheduleStatus) || (state.current == null && state.next == null)) {
            drawBodyEmptyState(canvas, contentLeft, contentTop, contentRight, contentBottom, px, schedule, state);
            return;
        }

        ClassOccurrence primary = state.current != null ? state.current : state.next;
        boolean inClass = state.current != null;
        ClassOccurrence secondary = inClass ? state.next : (!state.later.isEmpty() ? state.later.get(0) : null);

        if (widthDp < 200) {
            // 2x2 cuadrado: Hero arriba, tarjeta compacta Siguiente abajo
            float availH = contentBottom - contentTop;
            float gap = 6f * px;
            float heroH = Math.max(48f * px, (availH - gap) * 0.60f);
            float cardR = 14f * px;

            RectF heroRect = new RectF(contentLeft, contentTop, contentRight, contentTop + heroH);
            drawHeroBlockCard(canvas, heroRect, cardR, px, primary, state, inClass, false);

            RectF secRect = new RectF(contentLeft, contentTop + heroH + gap, contentRight, contentBottom);
            drawCompactSecondaryCard(
                    canvas, secRect, Math.min(18f * px, cornerRInner(w, h, px)), px,
                    inClass ? "SIGUIENTE" : "DESPUÉS", secondary, 0f, schedule
            );
            return;
        }

        // 3x2, 4x2, 5x2 ancho: Dos columnas lado a lado
        float availW = contentRight - contentLeft;
        float gap = 9f * px;
        float leftW = availW * 0.53f;
        RectF heroRect = new RectF(contentLeft, contentTop, contentLeft + leftW, contentBottom);
        drawHeroBlockCard(canvas, heroRect, 15f * px, px, primary, state, inClass, true);

        float rightLeft = contentLeft + leftW + gap;
        String rightHeading = inClass ? "SIGUIENTE" : "A CONTINUACIÓN";
        List<ClassOccurrence> rightItems = new ArrayList<>();
        if (secondary != null) rightItems.add(secondary);
        if (inClass) {
            rightItems.addAll(state.later);
        } else {
            for (int i = 1; i < state.later.size(); i++) {
                rightItems.add(state.later.get(i));
            }
        }
        drawUpcomingListColumn(canvas, rightLeft, contentTop, contentRight, contentBottom, px, rightHeading, rightItems, false);
    }

    // -------------------------------------------------------------------------
    // CASO 3: ALTO / GRANDE (2x3, 2x4, 3x3, 4x4, 5x5 -> heightDp >= 175)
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
            ResolvedState state
    ) {
        boolean showFullChangeBtn = widthDp >= 200;
        float headerH = drawRetroHeader(
                canvas, w, px, 30f * px, schedule, selectedVariant,
                showFullChangeBtn ? 72f * px : 34f * px
        );

        float upcomingH = 0f;
        if ("upcoming".equals(state.scheduleStatus)) {
            upcomingH = drawUpcomingStrip(canvas, w, headerH, px, schedule, state);
        }

        float contentTop = headerH + upcomingH + 10f * px;
        float contentBottom = h - 11f * px;
        float contentLeft = 11f * px;
        float contentRight = w - 11f * px;

        if (!state.hasAnyBlocks || "past".equals(state.scheduleStatus) || (state.current == null && state.next == null)) {
            drawBodyEmptyState(canvas, contentLeft, contentTop, contentRight, contentBottom, px, schedule, state);
            return;
        }

        ClassOccurrence primary = state.current != null ? state.current : state.next;
        boolean inClass = state.current != null;

        List<ClassOccurrence> upcomingList = new ArrayList<>();
        if (inClass) {
            if (state.next != null) upcomingList.add(state.next);
            upcomingList.addAll(state.later);
        } else {
            upcomingList.addAll(state.later);
        }

        if (widthDp < 245) {
            // Vertical alto (2x3, 2x4): Hero arriba + lista vertical de próximas clases abajo
            float availH = contentBottom - contentTop;
            float heroH = Math.min(118f * px, Math.max(88f * px, availH * 0.42f));
            RectF heroRect = new RectF(contentLeft, contentTop, contentRight, contentTop + heroH);
            drawHeroBlockCard(canvas, heroRect, 16f * px, px, primary, state, inClass, true);

            String heading = inClass ? "SIGUIENTE Y PRÓXIMAS" : "MÁS ADELANTE";
            drawUpcomingListColumn(
                    canvas, contentLeft, contentTop + heroH + 10f * px, contentRight, contentBottom,
                    px, heading, upcomingList, true
            );
            return;
        }

        // Dashboard amplio (3x3, 4x3, 4x4, 5x5): Hero + Resumen a la izq, lista completa a la der
        float availW = contentRight - contentLeft;
        float colGap = 11f * px;
        float leftW = availW * 0.47f;
        float availH = contentBottom - contentTop;
        float summaryH = Math.min(82f * px, Math.max(58f * px, availH * 0.30f));
        float rowGap = 9f * px;

        RectF heroRect = new RectF(contentLeft, contentTop, contentLeft + leftW, contentBottom - summaryH - rowGap);
        drawHeroBlockCard(canvas, heroRect, 16f * px, px, primary, state, inClass, true);

        RectF summaryRect = new RectF(contentLeft, heroRect.bottom + rowGap, contentLeft + leftW, contentBottom);
        drawSummaryCard(canvas, summaryRect, 14f * px, px, schedule, selectedVariant, state);

        String rightHeading = inClass ? "SIGUIENTE Y PRÓXIMAS" : "DESPUÉS DE ESTA CLASE";
        drawUpcomingListColumn(
                canvas, contentLeft + leftW + colGap, contentTop, contentRight, contentBottom,
                px, rightHeading, upcomingList, true
        );
    }

    // -------------------------------------------------------------------------
    // COMPONENTES VISUALES REUTILIZABLES DEL CANVAS
    // -------------------------------------------------------------------------
    private static float cornerRInner(float w, float h, float px) {
        return Math.max(8f * px, Math.min(28f * px, Math.min(w, h) * 0.48f) - 8f * px);
    }

    private static float drawRetroHeader(
            Canvas canvas,
            float w,
            float px,
            float headerH,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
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

        float leftPad = 16f * px;
        TextPaint titlePaint = makeTextPaint(11.5f * px, true, 0xFF222222);
        float titleY = headerH * 0.5f - (titlePaint.ascent() + titlePaint.descent()) * 0.5f;
        float availTitleW = Math.max(40f * px, w - leftPad - rightReserved);

        String baseName = schedule.name != null ? schedule.name : "Horario";
        String fullTitle = (selectedVariant != null && selectedVariant.name != null && !selectedVariant.name.isEmpty())
                ? baseName + " · " + selectedVariant.name
                : baseName;

        CharSequence fitTitle = TextUtils.ellipsize(fullTitle, titlePaint, availTitleW, TextUtils.TruncateAt.END);
        canvas.drawText(fitTitle, 0, fitTitle.length(), leftPad, titleY, titlePaint);
        return headerH;
    }

    private static float drawUpcomingStrip(
            Canvas canvas,
            float w,
            float barTop,
            float px,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ResolvedState state
    ) {
        float barH = 17f * px;
        float barBottom = barTop + barH;

        Paint upBg = new Paint();
        upBg.setColor(0xFFFFF8DF);
        canvas.drawRect(0f, barTop, w, barBottom, upBg);

        Paint upLine = new Paint(Paint.ANTI_ALIAS_FLAG);
        upLine.setColor(0xFFE5CE82);
        upLine.setStrokeWidth(Math.max(1f, 0.9f * px));
        canvas.drawLine(0f, barBottom, w, barBottom, upLine);

        float leftPad = 14f * px;
        long dUntil = Math.max(1L, state.daysUntilStart);
        String dayMonthEs = formatDayAndMonthEs(schedule.startDate);
        String text = "Horario próximo · Inicia en "
                + dUntil + (dUntil == 1 ? " día" : " días")
                + (dayMonthEs != null ? " (" + dayMonthEs + ")" : "");

        TextPaint upPaint = makeTextPaint(8.2f * px, true, 0xFF7A5908);
        float textY = barTop + barH * 0.5f - (upPaint.ascent() + upPaint.descent()) * 0.5f;
        CharSequence fit = TextUtils.ellipsize(text, upPaint, Math.max(30f * px, w - leftPad * 2f), TextUtils.TruncateAt.END);
        canvas.drawText(fit, 0, fit.length(), leftPad, textY, upPaint);
        return barH;
    }

    private static void drawHeroBlockCard(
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
        int textSecondary = lightBg ? 0xD91F2428 : 0xEBFFFFFF;
        int pillBg = lightBg ? 0x26000000 : 0x33FFFFFF;
        int trackBg = lightBg ? 0x30000000 : 0x3DFFFFFF;
        int progressFill = lightBg ? 0xCC1F2428 : 0xF5FFFFFF;

        Paint fillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        fillPaint.setColor(cardColor);
        canvas.drawRoundRect(rect, radius, radius, fillPaint);

        Paint strokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        strokePaint.setStyle(Paint.Style.STROKE);
        strokePaint.setStrokeWidth(Math.max(1f, 1f * px));
        strokePaint.setColor(lightBg ? 0x33000000 : 0x29000000);
        canvas.drawRoundRect(rect, radius, radius, strokePaint);

        float padX = generousSpacing ? 11f * px : 9f * px;
        float padY = generousSpacing ? 10f * px : 7.5f * px;
        float innerLeft = rect.left + padX;
        float innerRight = rect.right - padX;
        float innerW = Math.max(30f * px, innerRight - innerLeft);
        float yCursor = rect.top + padY;

        // Píldora superior de estado ("EN CLASE · 28 min" o "SIGUIENTE · En 15 min")
        String pillLabel = buildStatusTag(state, occ, false);
        TextPaint pillPaint = makeTextPaint((generousSpacing ? 8.5f : 7.8f) * px, true, textPrimary);
        float pillTextW = pillPaint.measureText(pillLabel);
        float pillPadH = 6f * px;
        float pillH = generousSpacing ? 16f * px : 14f * px;
        float pillW = Math.min(innerW, pillTextW + pillPadH * 2f);

        Paint pillBgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        pillBgPaint.setColor(pillBg);
        RectF pillRect = new RectF(innerLeft, yCursor, innerLeft + pillW, yCursor + pillH);
        canvas.drawRoundRect(pillRect, pillH * 0.5f, pillH * 0.5f, pillBgPaint);

        CharSequence fitPill = TextUtils.ellipsize(pillLabel, pillPaint, Math.max(10f * px, pillW - pillPadH * 1.4f), TextUtils.TruncateAt.END);
        float pillTextY = pillRect.centerY() - (pillPaint.ascent() + pillPaint.descent()) * 0.5f;
        canvas.drawText(fitPill, 0, fitPill.length(), innerLeft + pillPadH * 0.7f, pillTextY, pillPaint);

        yCursor += pillH + (generousSpacing ? 6f * px : 4f * px);

        // Pie reservado: hora + salón + barra de progreso opcional
        float bottomReserve = inClass ? (generousSpacing ? 34f * px : 26f * px) : (generousSpacing ? 26f * px : 20f * px);
        float titleMaxH = Math.max(14f * px, (rect.bottom - padY - bottomReserve) - yCursor);

        float titleSize = generousSpacing
                ? (rect.height() >= 120f * px ? 15.5f * px : 13.5f * px)
                : (rect.height() >= 76f * px ? 12.2f * px : 10.8f * px);
        TextPaint titlePaint = makeTextPaint(titleSize, true, textPrimary);

        int maxLines = titleMaxH >= titleSize * 2.2f ? 2 : 1;
        StaticLayout titleLayout = StaticLayout.Builder
                .obtain(safeTitle(occ.block), 0, safeTitle(occ.block).length(), titlePaint, Math.max(20, Math.round(innerW)))
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setMaxLines(maxLines)
                .setEllipsize(TextUtils.TruncateAt.END)
                .setIncludePad(false)
                .build();

        canvas.save();
        float titleCenterOffset = Math.max(0f, (titleMaxH - titleLayout.getHeight()) * 0.35f);
        canvas.translate(innerLeft, yCursor + titleCenterOffset);
        titleLayout.draw(canvas);
        canvas.restore();

        // Hora y salón abajo
        float barReserve = inClass ? (generousSpacing ? 8f * px : 6f * px) : 0f;
        float footerBottom = rect.bottom - padY - barReserve;

        String timeLine = formatOccurrenceRange(occ);
        String roomLine = formatRoomAndGroup(occ.block);

        TextPaint subPaint = makeTextPaint((generousSpacing ? 9.5f : 8.5f) * px, false, textSecondary);
        if (roomLine != null && !roomLine.isEmpty() && generousSpacing && rect.height() >= 95f * px) {
            CharSequence fitRoom = TextUtils.ellipsize(roomLine, subPaint, innerW, TextUtils.TruncateAt.END);
            float roomY = footerBottom - subPaint.descent();
            canvas.drawText(fitRoom, 0, fitRoom.length(), innerLeft, roomY, subPaint);

            TextPaint timePaint = makeTextPaint(9.8f * px, true, textPrimary);
            CharSequence fitTime = TextUtils.ellipsize(timeLine, timePaint, innerW, TextUtils.TruncateAt.END);
            float timeY = roomY + subPaint.ascent() - 2.5f * px - timePaint.descent();
            canvas.drawText(fitTime, 0, fitTime.length(), innerLeft, timeY, timePaint);
        } else {
            String combined = roomLine != null && !roomLine.isEmpty() ? timeLine + " · " + roomLine : timeLine;
            CharSequence fitSub = TextUtils.ellipsize(combined, subPaint, innerW, TextUtils.TruncateAt.END);
            canvas.drawText(fitSub, 0, fitSub.length(), innerLeft, footerBottom - subPaint.descent(), subPaint);
        }

        if (inClass) {
            drawProgressBar(
                    canvas,
                    innerLeft,
                    rect.bottom - padY - 3.2f * px,
                    innerW,
                    3.2f * px,
                    computeProgressRatio(occ.block, state.nowMinutes),
                    progressFill,
                    trackBg
            );
        }
    }

    private static void drawCompactSecondaryCard(
            Canvas canvas,
            RectF rect,
            float radius,
            float px,
            String sectionTag,
            ClassOccurrence occ,
            float topRightInset,
            ScheduleWidgetStore.WidgetSchedule schedule
    ) {
        Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        bgPaint.setColor(0xFFF3F8FB);
        canvas.drawRoundRect(rect, radius, radius, bgPaint);

        Paint strokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        strokePaint.setStyle(Paint.Style.STROKE);
        strokePaint.setStrokeWidth(Math.max(1f, 1f * px));
        strokePaint.setColor(0xFFD2E2EC);
        canvas.drawRoundRect(rect, radius, radius, strokePaint);

        float padX = 9f * px;
        float padY = 6.5f * px;
        float innerLeft = rect.left + padX;
        float innerRight = rect.right - padX;
        float innerW = Math.max(20f * px, innerRight - innerLeft);

        TextPaint tagPaint = makeTextPaint(7.6f * px, true, 0xFF0077A8);
        float tagY = rect.top + padY - tagPaint.ascent();
        CharSequence fitTag = TextUtils.ellipsize(
                sectionTag, tagPaint, Math.max(16f * px, innerW - topRightInset), TextUtils.TruncateAt.END
        );
        canvas.drawText(fitTag, 0, fitTag.length(), innerLeft, tagY, tagPaint);

        if (occ == null) {
            TextPaint nonePaint = makeTextPaint(9.2f * px, false, 0xFF667788);
            float midY = (rect.top + padY + 11f * px + rect.bottom - padY) * 0.5f - (nonePaint.ascent() + nonePaint.descent()) * 0.5f;
            String emptyMsg = "active".equals(scheduleStatusOf(schedule)) ? "Sin más clases próximas" : "Inicio del periodo";
            CharSequence fitNone = TextUtils.ellipsize(emptyMsg, nonePaint, innerW, TextUtils.TruncateAt.END);
            canvas.drawText(fitNone, 0, fitNone.length(), innerLeft, midY, nonePaint);
            return;
        }

        int dotColor = parseColorSafe(occ.block.color);
        float dotR = 3.5f * px;
        float titleAreaTop = rect.top + padY + 11f * px;
        float bottomY = rect.bottom - padY;
        float midTitleY = (titleAreaTop + bottomY - 11f * px) * 0.5f;

        Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        dotPaint.setColor(dotColor);
        canvas.drawCircle(innerLeft + dotR, midTitleY, dotR, dotPaint);

        TextPaint titlePaint = makeTextPaint(10.2f * px, true, 0xFF222222);
        float titleBaseline = midTitleY - (titlePaint.ascent() + titlePaint.descent()) * 0.5f;
        float textX = innerLeft + dotR * 2f + 5f * px;
        CharSequence fitTitle = TextUtils.ellipsize(
                safeTitle(occ.block), titlePaint, Math.max(20f * px, innerRight - textX), TextUtils.TruncateAt.END
        );
        canvas.drawText(fitTitle, 0, fitTitle.length(), textX, titleBaseline, titlePaint);

        TextPaint subPaint = makeTextPaint(8.3f * px, false, 0xFF556677);
        String meta = formatOccurrenceRange(occ);
        String room = formatRoomTag(occ.block.room);
        if (!room.isEmpty()) {
            meta = meta + " · " + room;
        }
        CharSequence fitMeta = TextUtils.ellipsize(meta, subPaint, innerW, TextUtils.TruncateAt.END);
        canvas.drawText(fitMeta, 0, fitMeta.length(), innerLeft, bottomY - subPaint.descent(), subPaint);
    }

    private static void drawUpcomingListColumn(
            Canvas canvas,
            float left,
            float top,
            float right,
            float bottom,
            float px,
            String heading,
            List<ClassOccurrence> items,
            boolean showExtended
    ) {
        TextPaint headPaint = makeTextPaint(8.2f * px, true, 0xFF556677);
        float headY = top - headPaint.ascent();
        canvas.drawText(heading, left, headY, headPaint);

        float listTop = top + 14f * px;
        float availH = Math.max(0f, bottom - listTop);
        if (availH < 24f * px) return;

        if (items == null || items.isEmpty()) {
            RectF emptyRect = new RectF(left, listTop, right, Math.min(bottom, listTop + 48f * px));
            Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
            bg.setColor(0xFFF6FAFC);
            canvas.drawRoundRect(emptyRect, 10f * px, 10f * px, bg);
            Paint st = new Paint(Paint.ANTI_ALIAS_FLAG);
            st.setStyle(Paint.Style.STROKE);
            st.setStrokeWidth(Math.max(1f, 0.9f * px));
            st.setColor(0xFFD7E6EE);
            canvas.drawRoundRect(emptyRect, 10f * px, 10f * px, st);

            TextPaint emptyP = makeTextPaint(9.5f * px, false, 0xFF667788);
            emptyP.setTextAlign(Paint.Align.CENTER);
            canvas.drawText(
                    "No hay más clases próximas",
                    emptyRect.centerX(),
                    emptyRect.centerY() - (emptyP.ascent() + emptyP.descent()) * 0.5f,
                    emptyP
            );
            return;
        }

        float rowGap = 5.5f * px;
        float desiredRowH = showExtended ? 40f * px : 36f * px;
        int maxFit = Math.max(1, (int) Math.floor((availH + rowGap) / (desiredRowH + rowGap)));
        int count = Math.min(items.size(), maxFit);
        float rowH = Math.min(48f * px, (availH - (count - 1) * rowGap) / count);

        float curY = listTop;
        for (int i = 0; i < count; i++) {
            ClassOccurrence occ = items.get(i);
            RectF rowRect = new RectF(left, curY, right, curY + rowH);
            boolean highlightFirst = i == 0;

            Paint rowBg = new Paint(Paint.ANTI_ALIAS_FLAG);
            rowBg.setColor(highlightFirst ? 0xFFEEF7FC : 0xFFF7FAFC);
            canvas.drawRoundRect(rowRect, 10f * px, 10f * px, rowBg);

            Paint rowStroke = new Paint(Paint.ANTI_ALIAS_FLAG);
            rowStroke.setStyle(Paint.Style.STROKE);
            rowStroke.setStrokeWidth(Math.max(1f, 0.9f * px));
            rowStroke.setColor(highlightFirst ? 0xFFA6CFE3 : 0xFFD9E6EE);
            canvas.drawRoundRect(rowRect, 10f * px, 10f * px, rowStroke);

            int accent = parseColorSafe(occ.block.color);
            Paint barP = new Paint(Paint.ANTI_ALIAS_FLAG);
            barP.setColor(accent);
            float barW = 3.5f * px;
            RectF barRect = new RectF(rowRect.left + 6f * px, rowRect.top + 6f * px, rowRect.left + 6f * px + barW, rowRect.bottom - 6f * px);
            canvas.drawRoundRect(barRect, barW * 0.5f, barW * 0.5f, barP);

            float txLeft = barRect.right + 7f * px;
            float txRight = rowRect.right - 8f * px;
            float txW = Math.max(20f * px, txRight - txLeft);

            TextPaint tPaint = makeTextPaint(10f * px, true, 0xFF222222);
            TextPaint sPaint = makeTextPaint(8.5f * px, false, 0xFF556677);

            float titleY = rowRect.centerY() - 2.2f * px;
            float subY = rowRect.centerY() + 9.8f * px;

            CharSequence fitT = TextUtils.ellipsize(safeTitle(occ.block), tPaint, txW, TextUtils.TruncateAt.END);
            String subLine = formatOccurrenceRange(occ);
            String room = formatRoomAndGroup(occ.block);
            if (room != null && !room.isEmpty()) {
                subLine = subLine + " · " + room;
            }
            CharSequence fitS = TextUtils.ellipsize(subLine, sPaint, txW, TextUtils.TruncateAt.END);

            canvas.drawText(fitT, 0, fitT.length(), txLeft, titleY, tPaint);
            canvas.drawText(fitS, 0, fitS.length(), txLeft, subY, sPaint);

            curY += rowH + rowGap;
        }
    }

    private static void drawSummaryCard(
            Canvas canvas,
            RectF rect,
            float radius,
            float px,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ScheduleWidgetStore.WidgetVariant selectedVariant,
            ResolvedState state
    ) {
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setColor(0xFFF3F8FB);
        canvas.drawRoundRect(rect, radius, radius, bg);

        Paint st = new Paint(Paint.ANTI_ALIAS_FLAG);
        st.setStyle(Paint.Style.STROKE);
        st.setStrokeWidth(Math.max(1f, 1f * px));
        st.setColor(0xFFCDE0EB);
        canvas.drawRoundRect(rect, radius, radius, st);

        float padX = 10f * px;
        float padY = 8f * px;
        float innerW = Math.max(20f * px, rect.width() - padX * 2f);

        TextPaint headP = makeTextPaint(8.2f * px, true, 0xFF0077A8);
        String headerLabel = "upcoming".equals(state.scheduleStatus) ? "INICIO DEL PERIODO" : "RESUMEN DE HOY";
        canvas.drawText(headerLabel, rect.left + padX, rect.top + padY - headP.ascent(), headP);

        String line1;
        if ("upcoming".equals(state.scheduleStatus)) {
            long d = Math.max(1L, state.daysUntilStart);
            line1 = "Comienza en " + d + (d == 1 ? " día" : " días");
        } else if (state.totalTodayCount == 0) {
            line1 = "Hoy no tienes clases programadas";
        } else if (state.remainingTodayCount == 0) {
            line1 = "Completaste tus " + state.totalTodayCount + (state.totalTodayCount == 1 ? " clase de hoy" : " clases de hoy");
        } else {
            line1 = state.remainingTodayCount + (state.remainingTodayCount == 1 ? " clase restante hoy" : " clases restantes hoy")
                    + " (de " + state.totalTodayCount + ")";
        }

        TextPaint p1 = makeTextPaint(9.8f * px, true, 0xFF222222);
        CharSequence fit1 = TextUtils.ellipsize(line1, p1, innerW, TextUtils.TruncateAt.END);
        canvas.drawText(fit1, 0, fit1.length(), rect.left + padX, rect.centerY() + 2f * px, p1);

        String sub = (selectedVariant != null && selectedVariant.name != null && !selectedVariant.name.isEmpty())
                ? "Variante: " + selectedVariant.name
                : (schedule.rangeLabel != null && !schedule.rangeLabel.isEmpty() ? schedule.rangeLabel : "Horario vigente");
        TextPaint p2 = makeTextPaint(8.2f * px, false, 0xFF556677);
        CharSequence fit2 = TextUtils.ellipsize(sub, p2, innerW, TextUtils.TruncateAt.END);
        canvas.drawText(fit2, 0, fit2.length(), rect.left + padX, rect.bottom - padY - p2.descent(), p2);
    }

    private static void drawBodyEmptyState(
            Canvas canvas,
            float left,
            float top,
            float right,
            float bottom,
            float px,
            ScheduleWidgetStore.WidgetSchedule schedule,
            ResolvedState state
    ) {
        RectF box = new RectF(left, top, right, bottom);
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setColor(0xFFF6FAFC);
        canvas.drawRoundRect(box, 14f * px, 14f * px, bg);

        Paint st = new Paint(Paint.ANTI_ALIAS_FLAG);
        st.setStyle(Paint.Style.STROKE);
        st.setStrokeWidth(Math.max(1f, 1f * px));
        st.setColor(0xFFD5E4EE);
        canvas.drawRoundRect(box, 14f * px, 14f * px, st);

        String title;
        String subtitle;
        if ("past".equals(state.scheduleStatus)) {
            title = "Este horario ya finalizó";
            subtitle = schedule.rangeLabel != null && !schedule.rangeLabel.isEmpty()
                    ? schedule.rangeLabel
                    : "Toca Cambiar para seleccionar otro horario.";
        } else if (!state.hasAnyBlocks) {
            title = "Este horario aún no tiene clases";
            subtitle = "Agrega asignaturas desde la pestaña Agenda.";
        } else {
            title = "¡Sin más clases pendientes!";
            subtitle = "No quedan sesiones dentro de la vigencia actual.";
        }

        TextPaint tP = makeTextPaint(11.5f * px, true, 0xFF334455);
        tP.setTextAlign(Paint.Align.CENTER);
        TextPaint sP = makeTextPaint(9.5f * px, false, 0xFF667788);
        sP.setTextAlign(Paint.Align.CENTER);

        float cx = box.centerX();
        float cy = box.centerY();
        float maxW = Math.max(40f * px, box.width() - 24f * px);
        CharSequence fitT = TextUtils.ellipsize(title, tP, maxW, TextUtils.TruncateAt.END);
        CharSequence fitS = TextUtils.ellipsize(subtitle, sP, maxW, TextUtils.TruncateAt.END);

        canvas.drawText(fitT, 0, fitT.length(), cx, cy - 4f * px, tP);
        canvas.drawText(fitS, 0, fitS.length(), cx, cy + 12f * px, sP);
    }

    private static void drawProgressBar(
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

    // -------------------------------------------------------------------------
    // HELPERS DE FECHA, HORAS Y FORMATO
    // -------------------------------------------------------------------------
    private static String scheduleStatusOf(ScheduleWidgetStore.WidgetSchedule schedule) {
        return schedule != null && schedule.status != null ? schedule.status : "active";
    }

    private static String safeTitle(ScheduleWidgetStore.WidgetBlock blk) {
        return (blk != null && blk.title != null && !blk.title.trim().isEmpty()) ? blk.title.trim() : "Clase";
    }

    private static TextPaint makeTextPaint(float textSizePx, boolean bold, int color) {
        TextPaint tp = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        tp.setTextSize(textSizePx);
        tp.setColor(color);
        tp.setTypeface(Typeface.create(Typeface.SANS_SERIF, bold ? Typeface.BOLD : Typeface.NORMAL));
        return tp;
    }

    private static String buildStatusTag(ResolvedState state, ClassOccurrence primary, boolean shortForm) {
        if (state.current != null) {
            int rem = Math.max(1, state.current.block.endMin - state.nowMinutes);
            return "EN CLASE · Quedan " + formatDurationShort(rem);
        }
        if ("upcoming".equals(state.scheduleStatus)) {
            long d = Math.max(1L, state.daysUntilStart);
            return shortForm
                    ? "PRÓXIMO · En " + d + "d"
                    : "PRÓXIMO · Inicia en " + d + (d == 1 ? " día" : " días");
        }
        if (primary.dayOffset == 0) {
            int until = Math.max(1, primary.block.startMin - state.nowMinutes);
            return "SIGUIENTE · En " + formatDurationShort(until);
        }
        if (primary.dayOffset == 1) {
            return "MAÑANA · " + formatTime12h(primary.block.startMin);
        }
        int dow = (primary.date.getDayOfWeek().getValue() + 6) % 7;
        return (shortForm ? DAYS_SHORT_CAP[dow] : DAYS_LONG_CAP[dow]).toUpperCase()
                + " · " + formatTime12h(primary.block.startMin);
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

    private static List<ScheduleWidgetStore.WidgetBlock> getSortedBlocksForDate(
            List<ScheduleWidgetStore.WidgetBlock> sourceBlocks,
            LocalDate targetDate,
            String startDateIso,
            String endDateIso,
            int weekStartDay
    ) {
        if (sourceBlocks == null || sourceBlocks.isEmpty() || targetDate == null) {
            return Collections.emptyList();
        }
        LocalDate start = parseDateSafe(startDateIso);
        LocalDate end = parseDateSafe(endDateIso);
        if (start != null && targetDate.isBefore(start)) return Collections.emptyList();
        if (end != null && targetDate.isAfter(end)) return Collections.emptyList();

        int dow = (targetDate.getDayOfWeek().getValue() + 6) % 7;
        int periodWeek = computePeriodWeekNumber(targetDate, startDateIso, endDateIso, weekStartDay);

        List<ScheduleWidgetStore.WidgetBlock> out = new ArrayList<>();
        for (ScheduleWidgetStore.WidgetBlock blk : sourceBlocks) {
            if (blk == null || blk.dayOfWeek != dow) continue;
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
