package com.josedavid.midiario;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Persistencia local (SharedPreferences) para el widget de Horario y filtrado por rol.
 */
public final class ScheduleWidgetStore {

    private static final String PREFS_NAME = "mi_diario_schedule_widget_prefs";
    private static final String KEY_PAYLOAD_JSON = "payload_json";
    private static final String KEY_AUTH_REASON = "auth_reason";
    private static final String KEY_SELECTED_PREFIX = "selected_schedule_";

    private ScheduleWidgetStore() {}

    public static final class WidgetBlock {
        public int dayOfWeek;
        public int startMin;
        public int endMin;
        public String title;
        public String subtitle;
        public String room;
        public String group;
        public String color;
    }

    public static final class WidgetSchedule {
        public String id;
        public String name;
        public String rangeLabel;
        public String startDate;
        public String endDate;
        public String status;
        public long daysUntilStart;
        public List<WidgetBlock> blocks = new ArrayList<>();
    }

    public static final class WidgetSnapshot {
        public boolean loggedIn;
        public boolean authorized;
        public String authReason = "unauthenticated";
        public String username = "";
        public String role = "user";
        public int weekStartDay = 0;
        public List<WidgetSchedule> schedules = new ArrayList<>();

        public boolean isPrivileged() {
            return "owner".equals(role) || "admin".equals(role);
        }
    }

    private static SharedPreferences getPrefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void savePayload(Context context, String payloadJson) {
        if (context == null || payloadJson == null) return;
        getPrefs(context)
                .edit()
                .putString(KEY_PAYLOAD_JSON, payloadJson)
                .remove(KEY_AUTH_REASON)
                .apply();
    }

    public static void clearPayload(Context context) {
        clearPayload(context, "unauthenticated");
    }

    public static void clearPayload(Context context, String reason) {
        if (context == null) return;
        SharedPreferences prefs = getPrefs(context);
        SharedPreferences.Editor editor = prefs.edit();
        editor.remove(KEY_PAYLOAD_JSON);
        editor.putString(KEY_AUTH_REASON, reason != null && !reason.isEmpty() ? reason : "unauthenticated");
        for (String key : prefs.getAll().keySet()) {
            if (key.startsWith(KEY_SELECTED_PREFIX)) {
                editor.remove(key);
            }
        }
        editor.apply();
    }

    public static String getSelectedScheduleId(Context context, int appWidgetId) {
        if (context == null) return null;
        return getPrefs(context).getString(KEY_SELECTED_PREFIX + appWidgetId, null);
    }

    public static void setSelectedScheduleId(Context context, int appWidgetId, String scheduleId) {
        if (context == null) return;
        SharedPreferences.Editor editor = getPrefs(context).edit();
        if (scheduleId == null || scheduleId.trim().isEmpty()) {
            editor.remove(KEY_SELECTED_PREFIX + appWidgetId);
        } else {
            editor.putString(KEY_SELECTED_PREFIX + appWidgetId, scheduleId);
        }
        editor.apply();
    }

    public static void removeWidgetSelection(Context context, int appWidgetId) {
        if (context == null) return;
        getPrefs(context).edit().remove(KEY_SELECTED_PREFIX + appWidgetId).apply();
    }

    public static WidgetSnapshot loadSnapshot(Context context) {
        WidgetSnapshot snapshot = new WidgetSnapshot();
        if (context == null) return snapshot;

        SharedPreferences prefs = getPrefs(context);
        snapshot.authReason = prefs.getString(KEY_AUTH_REASON, "unauthenticated");
        String raw = prefs.getString(KEY_PAYLOAD_JSON, "");
        if (raw == null || raw.trim().isEmpty()) {
            return snapshot;
        }

        try {
            JSONObject root = new JSONObject(raw);
            snapshot.loggedIn = root.optBoolean("loggedIn", false);
            snapshot.authorized = root.optBoolean("authorized", snapshot.loggedIn);
            snapshot.username = root.optString("username", "");
            snapshot.role = root.optString("role", "user");
            snapshot.weekStartDay = root.optInt("weekStartDay", 0);

            JSONArray schArr = root.optJSONArray("schedules");
            if (schArr != null) {
                for (int i = 0; i < schArr.length(); i++) {
                    JSONObject sObj = schArr.optJSONObject(i);
                    if (sObj == null) continue;
                    WidgetSchedule sch = new WidgetSchedule();
                    sch.id = sObj.optString("id", "");
                    if (sch.id.isEmpty()) continue;
                    sch.name = sObj.optString("name", "Horario");
                    sch.rangeLabel = sObj.optString("rangeLabel", "");
                    sch.startDate = sObj.optString("startDate", "");
                    sch.endDate = sObj.optString("endDate", "");
                    sch.status = sObj.optString("status", "past");
                    sch.daysUntilStart = sObj.optLong("daysUntilStart", 0);

                    JSONArray blkArr = sObj.optJSONArray("blocks");
                    if (blkArr != null) {
                        for (int j = 0; j < blkArr.length(); j++) {
                            JSONObject bObj = blkArr.optJSONObject(j);
                            if (bObj == null) continue;
                            WidgetBlock blk = new WidgetBlock();
                            blk.dayOfWeek = Math.max(0, Math.min(6, bObj.optInt("dayOfWeek", 0)));
                            blk.startMin = Math.max(0, Math.min(1410, bObj.optInt("startMin", 480)));
                            blk.endMin = Math.max(blk.startMin + 15, Math.min(1440, bObj.optInt("endMin", blk.startMin + 60)));
                            blk.title = bObj.optString("title", "Bloque");
                            blk.subtitle = bObj.optString("subtitle", "");
                            blk.room = bObj.optString("room", "");
                            blk.group = bObj.optString("group", "");
                            blk.color = bObj.optString("color", "#0084B4");
                            sch.blocks.add(blk);
                        }
                    }
                    snapshot.schedules.add(sch);
                }
            }
        } catch (Exception ignored) {
            snapshot.loggedIn = false;
            snapshot.schedules.clear();
        }
        return snapshot;
    }

    private static LocalDate parseDateSafe(String iso) {
        if (iso == null || iso.trim().length() != 10) return null;
        try {
            return LocalDate.parse(iso.trim());
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Devuelve los horarios autorizados para el widget según el rol y la fecha actual:
     * - Owner / Admin: todos los horarios.
     * - Usuario normal: únicamente los horarios visibles en el Modo Vista actual.
     */
    public static List<WidgetSchedule> getAvailableSchedules(WidgetSnapshot snapshot) {
        if (snapshot == null || !snapshot.loggedIn || !snapshot.authorized || snapshot.schedules.isEmpty()) {
            return Collections.emptyList();
        }

        LocalDate today = LocalDate.now();
        List<WidgetSchedule> active = new ArrayList<>();
        List<WidgetSchedule> upcoming = new ArrayList<>();
        List<WidgetSchedule> allUpdated = new ArrayList<>();

        for (WidgetSchedule sch : snapshot.schedules) {
            LocalDate start = parseDateSafe(sch.startDate);
            LocalDate end = parseDateSafe(sch.endDate);
            if (start != null && end != null && !start.isAfter(end)) {
                if (!today.isBefore(start) && !today.isAfter(end)) {
                    sch.status = "active";
                    sch.daysUntilStart = 0;
                    active.add(sch);
                } else if (start.isAfter(today)) {
                    sch.status = "upcoming";
                    sch.daysUntilStart = ChronoUnit.DAYS.between(today, start);
                    upcoming.add(sch);
                } else {
                    sch.status = "past";
                    sch.daysUntilStart = 0;
                }
            }
            allUpdated.add(sch);
        }

        Comparator<WidgetSchedule> byEndAsc = (a, b) -> {
            String ea = a.endDate != null && !a.endDate.isEmpty() ? a.endDate : "9999-12-31";
            String eb = b.endDate != null && !b.endDate.isEmpty() ? b.endDate : "9999-12-31";
            int cmp = ea.compareTo(eb);
            if (cmp != 0) return cmp;
            String sa = a.startDate != null && !a.startDate.isEmpty() ? a.startDate : "9999-12-31";
            String sb = b.startDate != null && !b.startDate.isEmpty() ? b.startDate : "9999-12-31";
            cmp = sa.compareTo(sb);
            if (cmp != 0) return cmp;
            return String.valueOf(a.name).compareToIgnoreCase(String.valueOf(b.name));
        };

        if (snapshot.isPrivileged()) {
            Collections.sort(allUpdated, byEndAsc);
            return allUpdated;
        }

        List<WidgetSchedule> viewList = new ArrayList<>(active);
        if (!upcoming.isEmpty()) {
            Collections.sort(upcoming, (a, b) -> {
                int cmp = String.valueOf(a.startDate).compareTo(String.valueOf(b.startDate));
                return cmp != 0 ? cmp : byEndAsc.compare(a, b);
            });
            LocalDate anchor = !active.isEmpty()
                    ? today
                    : parseDateSafe(upcoming.get(0).startDate);
            if (anchor != null) {
                LocalDate limit = anchor.plusMonths(1);
                for (WidgetSchedule u : upcoming) {
                    LocalDate uStart = parseDateSafe(u.startDate);
                    if (uStart != null && !uStart.isAfter(limit)) {
                        viewList.add(u);
                    }
                }
            }
        }

        Collections.sort(viewList, byEndAsc);
        return viewList;
    }

    public static WidgetSchedule findAllowedScheduleById(
            WidgetSnapshot snapshot,
            String scheduleId
    ) {
        if (scheduleId == null || scheduleId.isEmpty()) return null;
        for (WidgetSchedule sch : getAvailableSchedules(snapshot)) {
            if (scheduleId.equals(sch.id)) return sch;
        }
        return null;
    }

    public static void pruneInvalidSelections(Context context, int[] appWidgetIds) {
        if (context == null || appWidgetIds == null) return;
        WidgetSnapshot snapshot = loadSnapshot(context);
        for (int id : appWidgetIds) {
            String sel = getSelectedScheduleId(context, id);
            if (sel != null && findAllowedScheduleById(snapshot, sel) == null) {
                setSelectedScheduleId(context, id, null);
            }
        }
    }
}
