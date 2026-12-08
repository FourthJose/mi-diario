package com.josedavid.midiario;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Programa y dispara notificaciones locales de clases y eventos de Agenda mediante AlarmManager.
 */
public final class AgendaNotificationScheduler {

    public static final String ACTION_FIRE = "com.josedavid.midiario.ACTION_FIRE_AGENDA_NOTIFICATION";
    public static final String EXTRA_NOTIF_ID = "agenda_notif_id";
    public static final String CHANNEL_ID = "mi_diario_agenda_reminders";

    private static final String PREFS_NAME = "mi_diario_agenda_notifs_prefs";
    private static final String KEY_ITEMS_JSON = "items_json";
    private static final String KEY_IDS = "scheduled_ids";

    private AgendaNotificationScheduler() {}

    private static SharedPreferences getPrefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void ensureChannel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Recordatorios de Agenda",
                NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Avisos de clases próximas y eventos programados de Mi diario");
        channel.enableVibration(true);
        nm.createNotificationChannel(channel);
    }

    private static PendingIntent buildAlarmPendingIntent(Context context, int notifId) {
        Intent intent = new Intent(context, AgendaNotificationReceiver.class);
        intent.setAction(ACTION_FIRE);
        intent.putExtra(EXTRA_NOTIF_ID, notifId);
        return PendingIntent.getBroadcast(
                context,
                notifId,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static void cancelStoredAlarms(Context context) {
        if (context == null) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        Set<String> oldIds = getPrefs(context).getStringSet(KEY_IDS, null);
        if (am != null && oldIds != null) {
            for (String rawId : oldIds) {
                try {
                    int id = Integer.parseInt(rawId);
                    am.cancel(buildAlarmPendingIntent(context, id));
                } catch (Exception ignored) {
                    // Ignorar IDs inválidos
                }
            }
        }
    }

    public static int syncFromJson(Context context, String itemsJson) {
        if (context == null) return 0;
        cancelStoredAlarms(context);

        if (itemsJson == null || itemsJson.trim().isEmpty()) {
            getPrefs(context).edit().remove(KEY_ITEMS_JSON).remove(KEY_IDS).apply();
            return 0;
        }

        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        long nowThreshold = System.currentTimeMillis() + 5000L;
        JSONArray validItems = new JSONArray();
        Set<String> scheduledIds = new HashSet<>();

        try {
            JSONArray rawArr = new JSONArray(itemsJson);
            boolean canExact = true;
            if (am != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                try {
                    canExact = am.canScheduleExactAlarms();
                } catch (Exception e) {
                    canExact = false;
                }
            }

            for (int i = 0; i < rawArr.length(); i++) {
                JSONObject obj = rawArr.optJSONObject(i);
                if (obj == null) continue;
                int id = obj.optInt("id", 0);
                long triggerAtMs = obj.optLong("triggerAtMs", 0L);
                String title = obj.optString("title", "").trim();
                if (id <= 0 || triggerAtMs <= nowThreshold || title.isEmpty()) continue;

                validItems.put(obj);
                scheduledIds.add(String.valueOf(id));

                if (am != null) {
                    PendingIntent pi = buildAlarmPendingIntent(context, id);
                    try {
                        if (canExact) {
                            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                        } else {
                            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                        }
                    } catch (SecurityException secEx) {
                        try {
                            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                        } catch (Exception ignored) {
                            // No bloquear si el sistema impide programar
                        }
                    } catch (Exception ignored) {
                        // Ignorar fallo individual de alarma
                    }
                }
            }
        } catch (Exception ignored) {
            getPrefs(context).edit().remove(KEY_ITEMS_JSON).remove(KEY_IDS).apply();
            return 0;
        }

        getPrefs(context)
                .edit()
                .putString(KEY_ITEMS_JSON, validItems.toString())
                .putStringSet(KEY_IDS, scheduledIds)
                .apply();
        return scheduledIds.size();
    }

    public static void rescheduleSaved(Context context) {
        if (context == null) return;
        String stored = getPrefs(context).getString(KEY_ITEMS_JSON, "");
        if (stored != null && !stored.trim().isEmpty()) {
            syncFromJson(context, stored);
        }
    }

    public static void clearAll(Context context) {
        if (context == null) return;
        cancelStoredAlarms(context);
        getPrefs(context).edit().remove(KEY_ITEMS_JSON).remove(KEY_IDS).apply();
    }

    public static void handleFiredAlarm(Context context, int notifId) {
        if (context == null || notifId <= 0) return;

        SharedPreferences prefs = getPrefs(context);
        String stored = prefs.getString(KEY_ITEMS_JSON, "");
        if (stored == null || stored.trim().isEmpty()) return;

        JSONObject matched = null;
        JSONArray remaining = new JSONArray();
        Set<String> remainingIds = new HashSet<>();

        try {
            JSONArray arr = new JSONArray(stored);
            long now = System.currentTimeMillis();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                int id = obj.optInt("id", 0);
                if (id == notifId) {
                    matched = obj;
                } else if (obj.optLong("triggerAtMs", 0L) > now - 60_000L) {
                    remaining.put(obj);
                    remainingIds.add(String.valueOf(id));
                }
            }
        } catch (Exception ignored) {
            return;
        }

        prefs.edit()
                .putString(KEY_ITEMS_JSON, remaining.toString())
                .putStringSet(KEY_IDS, remainingIds)
                .apply();

        if (matched == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            int perm = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS);
            if (perm != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        ensureChannel(context);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String title = matched.optString("title", "Recordatorio de Agenda");
        String body = matched.optString("body", "");

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                context,
                notifId + 500000,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_mi_diario)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(contentIntent);

        nm.notify(notifId, builder.build());
    }
}
