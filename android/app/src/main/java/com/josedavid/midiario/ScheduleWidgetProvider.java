package com.josedavid.midiario;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

/**
 * Widget nativo de pantalla de inicio para mostrar el horario fijo de Mi diario.
 */
public class ScheduleWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId,
            Bundle newOptions
    ) {
        updateWidget(context, appWidgetManager, appWidgetId);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        if (appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            ScheduleWidgetStore.removeWidgetSelection(context, appWidgetId);
        }
    }

    public static void setWidgetEnabled(Context context, boolean enabled) {
        if (context == null) return;
        try {
            PackageManager pm = context.getPackageManager();
            ComponentName component = new ComponentName(context, ScheduleWidgetProvider.class);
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
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, ScheduleWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        ScheduleWidgetStore.pruneInvalidSelections(context, ids, false);
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    public static void updateWidget(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_schedule);

        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openAppPending = PendingIntent.getActivity(
                context,
                appWidgetId * 10 + 2,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent pickerIntent = new Intent(context, ScheduleWidgetPickerActivity.class);
        pickerIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        pickerIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pickerPending = PendingIntent.getActivity(
                context,
                appWidgetId * 10 + 1,
                pickerIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        ScheduleWidgetStore.WidgetSnapshot snapshot = ScheduleWidgetStore.loadSnapshot(context);

        if (!snapshot.loggedIn || !snapshot.authorized) {
            views.setViewVisibility(R.id.widget_schedule_container, View.GONE);
            views.setViewVisibility(R.id.widget_empty_container, View.VISIBLE);
            views.setViewVisibility(R.id.widget_choose_button, View.VISIBLE);

            boolean isPending = "pending".equals(snapshot.authReason);
            views.setTextViewText(
                    R.id.widget_empty_message,
                    isPending
                            ? "Actualmente no tienes permitido ver el diario de Jose.\nTu solicitud está pendiente de autorización por un administrador."
                            : "Actualmente no tienes permitido ver el diario de Jose.\nAbre la app para iniciar sesión o enviar tu solicitud de acceso."
            );
            views.setTextViewText(
                    R.id.widget_choose_button,
                    isPending ? "Ver solicitud en la app" : "Solicitar acceso en la app"
            );
            views.setOnClickPendingIntent(R.id.widget_choose_button, openAppPending);
            views.setOnClickPendingIntent(R.id.widget_empty_container, null);
        } else {
            ScheduleWidgetStore.SelectionResult selection =
                    ScheduleWidgetStore.resolveWidgetSelection(snapshot);
            String savedId = ScheduleWidgetStore.getSelectedScheduleId(context, appWidgetId);
            ScheduleWidgetStore.WidgetSchedule matchedSaved =
                    ScheduleWidgetStore.findScheduleById(selection.switchableOptions, savedId);
            ScheduleWidgetStore.WidgetSchedule displayedSchedule =
                    matchedSaved != null ? matchedSaved : selection.autoSelected;

            if (displayedSchedule != null) {
                String savedVariantId = matchedSaved != null
                        ? ScheduleWidgetStore.getSelectedVariantId(context, appWidgetId)
                        : null;
                ScheduleWidgetStore.WidgetVariant selectedVariant =
                        ScheduleWidgetStore.resolveVariant(displayedSchedule, savedVariantId);
                boolean showChangeButton = displayedSchedule.hasVariants()
                        || selection.switchableOptions.size() > 1;

                Bundle opts = appWidgetManager.getAppWidgetOptions(appWidgetId);
                boolean isLandscape = context.getResources().getConfiguration().orientation
                        == Configuration.ORIENTATION_LANDSCAPE;
                int minW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 220);
                int maxW = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW);
                int minH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 120);
                int maxH = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH);

                int widthDp = Math.max(180, isLandscape ? (maxW > 0 ? maxW : minW) : (minW > 0 ? minW : 220));
                int heightDp = Math.max(110, isLandscape ? (minH > 0 ? minH : 120) : (maxH > 0 ? maxH : minH));

                Bitmap bmp = ScheduleWidgetRenderer.render(
                        context,
                        displayedSchedule,
                        selectedVariant,
                        snapshot.weekStartDay,
                        widthDp,
                        heightDp,
                        showChangeButton
                );

                views.setViewVisibility(R.id.widget_empty_container, View.GONE);
                views.setViewVisibility(R.id.widget_schedule_container, View.VISIBLE);
                views.setViewVisibility(
                        R.id.widget_change_button,
                        showChangeButton ? View.VISIBLE : View.GONE
                );
                views.setImageViewBitmap(R.id.widget_schedule_image, bmp);
                views.setOnClickPendingIntent(R.id.widget_schedule_image, openAppPending);
                views.setOnClickPendingIntent(
                        R.id.widget_change_button,
                        showChangeButton ? pickerPending : openAppPending
                );
            } else {
                views.setViewVisibility(R.id.widget_schedule_container, View.GONE);
                views.setViewVisibility(R.id.widget_empty_container, View.VISIBLE);
                views.setTextViewText(
                        R.id.widget_empty_message,
                        "No hay ningún horario en curso ni por empezar."
                );
                views.setViewVisibility(R.id.widget_choose_button, View.GONE);
                views.setOnClickPendingIntent(R.id.widget_empty_container, openAppPending);
            }
        }

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
