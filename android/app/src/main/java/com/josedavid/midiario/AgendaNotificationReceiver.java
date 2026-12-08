package com.josedavid.midiario;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Recibe alarmas programadas y eventos del sistema (reinicio o cambio de hora)
 * para mostrar o reprogramar notificaciones locales de Agenda.
 */
public class AgendaNotificationReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();

        if (AgendaNotificationScheduler.ACTION_FIRE.equals(action)) {
            int notifId = intent.getIntExtra(AgendaNotificationScheduler.EXTRA_NOTIF_ID, 0);
            AgendaNotificationScheduler.handleFiredAlarm(context, notifId);
            return;
        }

        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            AgendaNotificationScheduler.rescheduleSaved(context);
        }
    }
}
