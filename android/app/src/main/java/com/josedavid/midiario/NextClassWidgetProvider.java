package com.josedavid.midiario;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Widget nativo adaptativo de "Clase actual y siguiente" (mínimo 2x1, tamaño máximo libre, radio 28dp).
 */
public class NextClassWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_TICK = "com.josedavid.midiario.ACTION_NEXT_CLASS_TICK";
    private static final int TICK_REQUEST_CODE = 78241;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_TICK.equals(action)
                    || Intent.ACTION_TIME_CHANGED.equals(action)
                    || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                    || Intent.ACTION_DATE_CHANGED.equals(action)) {
                refreshAllWidgets(context);
            }
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        long earliestTransitionMs = 0L;
        for (int appWidgetId : appWidgetIds) {
            long nextMs = updateWidgetInternal(context, appWidgetManager, appWidgetId);
            if (nextMs > 0L && (earliestTransitionMs == 0L || nextMs < earliestTransitionMs)) {
                earliestTransitionMs = nextMs;
            }
        }
        scheduleOrCancelTick(context, earliestTransitionMs);
    }

    @Override
    public void onAppWidgetOptionsChanged(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId,
            Bundle newOptions
    ) {
        long nextMs = updateWidgetInternal(context, appWidgetManager, appWidgetId);
        if (nextMs > 0L) {
            scheduleOrCancelTick(context, nextMs);
        }
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            ScheduleWidgetStore.removeWidgetSelection(context, appWidgetId);
        }
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] remaining = manager.getAppWidgetIds(new ComponentName(context, NextClassWidgetProvider.class));
        if (remaining == null || remaining.length == 0) {
            cancelTick(context);
        }
    }

    @Override
    public void onDisabled(Context context) {
        cancelTick(context);
    }

    public static void setWidgetEnabled(Context context, boolean enabled) {
        if (context == null) return;
        try {
            PackageManager pm = context.getPackageManager();
            ComponentName component = new ComponentName(context, NextClassWidgetProvider.class);
            int nextState = enabled
                    ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                    : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
            pm.setComponentEnabledSetting(component, nextState, PackageManager.DONT_KILL_APP);
        } catch (Exception ignored) {
            // No bloquear la app si el sistema restringe el cambio de componente
        }
    }

    public static void refreshAllWidgets(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, NextClassWidgetProvider.class));
        if (ids == null || ids.length == 0) {
            cancelTick(context);
            return;
        }
        ScheduleWidgetStore.pruneInvalidSelections(context, ids);
        long earliestTransitionMs = 0L;
        for (int id : ids) {
            long nextMs = updateWidgetInternal(context, manager, id);
            if (nextMs > 0L && (earliestTransitionMs == 0L || nextMs < earliestTransitionMs)) {
                earliestTransitionMs = nextMs;
            }
        }
        scheduleOrCancelTick(context, earliestTransitionMs);
    }

    public static void updateWidget(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId
    ) {
        long nextMs = updateWidgetInternal(context, appWidgetManager, appWidgetId);
        if (nextMs > 0L) {
            scheduleOrCancelTick(context, nextMs);
        }
    }

    private static long updateWidgetInternal(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_next_class);

        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openAppPending = PendingIntent.getActivity(
                context,
                appWidgetId * 10 + 4,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent pickerIntent = new Intent(context, ScheduleWidgetPickerActivity.class);
        pickerIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        pickerIntent.putExtra(ScheduleWidgetPickerActivity.EXTRA_WIDGET_KIND, "next_class");
        pickerIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pickerPending = PendingIntent.getActivity(
                context,
                appWidgetId * 10 + 3,
                pickerIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Bundle opts = appWidgetManager.getAppWidgetOptions(appWidgetId);
        boolean isLandscape = context.getResources().getConfiguration().orientation
                == Configuration.ORIENTATION_LANDSCAPE;
        int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 140);
        int maxW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW);
        int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 64);
        int maxH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH);

        int widthDp = Math.max(110, isLandscape ? (maxW > 0 ? maxW : minW) : (minW > 0 ? minW : 140));
        int heightDp = Math.max(40, isLandscape ? (minH > 0 ? minH : 64) : (maxH > 0 ? maxH : minH));

        ScheduleWidgetStore.WidgetSnapshot snapshot = ScheduleWidgetStore.loadSnapshot(context);
        String selectedId = ScheduleWidgetStore.getSelectedScheduleId(context, appWidgetId);

        long nextTransitionMs = 0L;
        boolean showFullChange = widthDp >= 210 && heightDp >= 118;

        if (!snapshot.loggedIn || !snapshot.authorized) {
            views.setViewVisibility(R.id.next_class_active_container, View.GONE);
            views.setViewVisibility(R.id.next_class_empty_container, View.VISIBLE);
            views.setViewVisibility(
                    R.id.next_class_empty_message,
                    heightDp < 118 ? View.GONE : View.VISIBLE
            );

            boolean isPending = "pending".equals(snapshot.authReason);
            views.setTextViewText(
                    R.id.next_class_empty_message,
                    isPending
                            ? "Tu solicitud está pendiente de autorización."
                            : "Abre la app para iniciar sesión o solicitar acceso."
            );
            views.setTextViewText(
                    R.id.next_class_choose_button,
                    isPending ? "Ver solicitud" : "Iniciar sesión"
            );
            views.setOnClickPendingIntent(R.id.next_class_choose_button, openAppPending);
        } else {
            List<ScheduleWidgetStore.WidgetSchedule> available =
                    ScheduleWidgetStore.getAvailableSchedules(snapshot);
            List<ScheduleWidgetStore.WidgetSchedule> activeSchedules =
                    filterActiveSchedules(available);
            boolean canChoose = activeSchedules.size() > 1
                    || (activeSchedules.size() == 1 && activeSchedules.get(0).hasVariants());

            ScheduleWidgetStore.WidgetSchedule selectedActiveSchedule = null;
            if (selectedId != null && !selectedId.isEmpty()) {
                for (ScheduleWidgetStore.WidgetSchedule sch : activeSchedules) {
                    if (selectedId.equals(sch.id)) {
                        selectedActiveSchedule = sch;
                        break;
                    }
                }
            }

            if (!canChoose) {
                ScheduleWidgetStore.WidgetSchedule effectiveSchedule =
                        activeSchedules.size() == 1 ? activeSchedules.get(0) : null;
                ScheduleWidgetStore.WidgetSchedule nextUpcoming =
                        effectiveSchedule == null ? findNextUpcomingSchedule(available, null) : null;

                NextClassWidgetRenderer.RenderResult result = NextClassWidgetRenderer.renderWithMeta(
                        context,
                        effectiveSchedule,
                        null,
                        nextUpcoming,
                        snapshot.weekStartDay,
                        widthDp,
                        heightDp,
                        false
                );
                nextTransitionMs = result.nextTransitionEpochMs;

                views.setViewVisibility(R.id.next_class_empty_container, View.GONE);
                views.setViewVisibility(R.id.next_class_active_container, View.VISIBLE);
                views.setImageViewBitmap(R.id.next_class_image, result.bitmap);
                views.setOnClickPendingIntent(R.id.next_class_image, openAppPending);
                views.setViewVisibility(R.id.next_class_change_btn_full, View.GONE);
                views.setViewVisibility(R.id.next_class_change_btn_compact, View.GONE);
            } else if (selectedActiveSchedule != null) {
                ScheduleWidgetStore.WidgetVariant selectedVariant = ScheduleWidgetStore.resolveVariant(
                        selectedActiveSchedule,
                        ScheduleWidgetStore.getSelectedVariantId(context, appWidgetId)
                );

                NextClassWidgetRenderer.RenderResult result = NextClassWidgetRenderer.renderWithMeta(
                        context,
                        selectedActiveSchedule,
                        selectedVariant,
                        null,
                        snapshot.weekStartDay,
                        widthDp,
                        heightDp,
                        true
                );
                nextTransitionMs = result.nextTransitionEpochMs;

                views.setViewVisibility(R.id.next_class_empty_container, View.GONE);
                views.setViewVisibility(R.id.next_class_active_container, View.VISIBLE);
                views.setImageViewBitmap(R.id.next_class_image, result.bitmap);
                views.setOnClickPendingIntent(R.id.next_class_image, openAppPending);

                views.setViewVisibility(
                        R.id.next_class_change_btn_full,
                        showFullChange ? View.VISIBLE : View.GONE
                );
                views.setViewVisibility(
                        R.id.next_class_change_btn_compact,
                        showFullChange ? View.GONE : View.VISIBLE
                );
                views.setOnClickPendingIntent(R.id.next_class_change_btn_full, pickerPending);
                views.setOnClickPendingIntent(R.id.next_class_change_btn_compact, pickerPending);
            } else {
                boolean singleWithVariants = activeSchedules.size() == 1
                        && activeSchedules.get(0).hasVariants();
                views.setViewVisibility(R.id.next_class_active_container, View.GONE);
                views.setViewVisibility(R.id.next_class_empty_container, View.VISIBLE);
                views.setViewVisibility(
                        R.id.next_class_empty_message,
                        heightDp < 118 ? View.GONE : View.VISIBLE
                );

                views.setTextViewText(
                        R.id.next_class_empty_message,
                        singleWithVariants
                                ? "Toca abajo para elegir la variante del horario en curso."
                                : "Toca abajo para elegir el horario en curso."
                );
                views.setTextViewText(
                        R.id.next_class_choose_button,
                        singleWithVariants ? "+ Elegir variante" : "+ Elegir horario"
                );
                views.setOnClickPendingIntent(R.id.next_class_choose_button, pickerPending);
            }
        }

        appWidgetManager.updateAppWidget(appWidgetId, views);
        return nextTransitionMs;
    }

    private static List<ScheduleWidgetStore.WidgetSchedule> filterActiveSchedules(
            List<ScheduleWidgetStore.WidgetSchedule> available
    ) {
        List<ScheduleWidgetStore.WidgetSchedule> out = new ArrayList<>();
        if (available == null || available.isEmpty()) return out;
        for (ScheduleWidgetStore.WidgetSchedule sch : available) {
            if ("active".equals(computeScheduleStatus(sch))) {
                out.add(sch);
            }
        }
        return out;
    }

    private static String computeScheduleStatus(ScheduleWidgetStore.WidgetSchedule sch) {
        if (sch == null) return "past";
        LocalDate today = LocalDate.now();
        LocalDate start = parseDateSafe(sch.startDate);
        LocalDate end = parseDateSafe(sch.endDate);
        if (start != null && start.isAfter(today)) return "upcoming";
        if (end != null && end.isBefore(today)) return "past";
        return "active";
    }

    private static ScheduleWidgetStore.WidgetSchedule findNextUpcomingSchedule(
            List<ScheduleWidgetStore.WidgetSchedule> available,
            ScheduleWidgetStore.WidgetSchedule preferred
    ) {
        if (preferred != null && "upcoming".equals(computeScheduleStatus(preferred))) {
            return preferred;
        }
        if (available == null || available.isEmpty()) return null;
        ScheduleWidgetStore.WidgetSchedule best = null;
        LocalDate bestStart = null;
        for (ScheduleWidgetStore.WidgetSchedule sch : available) {
            if (!"upcoming".equals(computeScheduleStatus(sch))) continue;
            LocalDate start = parseDateSafe(sch.startDate);
            if (best == null) {
                best = sch;
                bestStart = start;
            } else if (start != null && (bestStart == null || start.isBefore(bestStart))) {
                best = sch;
                bestStart = start;
            }
        }
        return best;
    }

    private static LocalDate parseDateSafe(String iso) {
        if (iso == null || iso.trim().length() != 10) return null;
        try {
            return LocalDate.parse(iso.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private static PendingIntent getTickPendingIntent(Context context) {
        Intent intent = new Intent(context, NextClassWidgetProvider.class);
        intent.setAction(ACTION_TICK);
        return PendingIntent.getBroadcast(
                context,
                TICK_REQUEST_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static void scheduleOrCancelTick(Context context, long triggerEpochMs) {
        if (context == null) return;
        if (triggerEpochMs <= 0L) {
            cancelTick(context);
            return;
        }
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            long safeTrigger = Math.max(System.currentTimeMillis() + 30_000L, triggerEpochMs);
            am.setAndAllowWhileIdle(AlarmManager.RTC, safeTrigger, getTickPendingIntent(context));
        } catch (Exception ignored) {
            // No interrumpir si el sistema bloquea la alarma
        }
    }

    private static void cancelTick(Context context) {
        if (context == null) return;
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            am.cancel(getTickPendingIntent(context));
        } catch (Exception ignored) {
            // Ignorar si no estaba programada
        }
    }
}
