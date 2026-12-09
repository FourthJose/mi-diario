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
    private static final String KEY_SELECTED_VARIANT_PREFIX = "selected_variant_";

    private ScheduleWidgetStore() {}

    public static final class WidgetFreePeriod {
        public String id;
        public String name;
        public String startDate;
        public String endDate;
    }

    public static final class WidgetBlock {
        public int dayOfWeek;
        public int startMin;
        public int endMin;
        public String title;
        public String shortTitle = "";
        public String subtitle;
        public String room;
        public String group;
        public String color;
        public String weekCycle = "all";
        public String altMode = "";
        public String altSide = "";
        public List<Integer> altWeeks = new ArrayList<>();
    }

    public static final class WidgetVariant {
        public String id;
        public String name;
        public List<WidgetBlock> blocks = new ArrayList<>();
    }

    public static final class WidgetSchedule {
        public String id;
        public String name;
        public String rangeLabel;
        public String startDate;
        public String endDate;
        public String status;
        public long daysUntilStart;
        public int operatingStartMin = 360;
        public int operatingEndMin = 1080;
        public List<Integer> operatingDays = new ArrayList<>();
        public List<WidgetFreePeriod> freePeriods = new ArrayList<>();
        public boolean altWeeksEnabled = false;
        public String altWeeksRefDate = "";
        public boolean altWeekAEmpty = false;
        public boolean altWeekBEmpty = false;
        public String activeVariantId = "";
        public List<WidgetVariant> variants = new ArrayList<>();
        public List<WidgetBlock> blocks = new ArrayList<>();

        public boolean hasVariants() {
            return variants != null && variants.size() > 1;
        }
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
            if (key.startsWith(KEY_SELECTED_PREFIX) || key.startsWith(KEY_SELECTED_VARIANT_PREFIX)) {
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

    public static String getSelectedVariantId(Context context, int appWidgetId) {
        if (context == null) return null;
        return getPrefs(context).getString(KEY_SELECTED_VARIANT_PREFIX + appWidgetId, null);
    }

    public static void setSelectedVariantId(Context context, int appWidgetId, String variantId) {
        if (context == null) return;
        SharedPreferences.Editor editor = getPrefs(context).edit();
        if (variantId == null || variantId.trim().isEmpty()) {
            editor.remove(KEY_SELECTED_VARIANT_PREFIX + appWidgetId);
        } else {
            editor.putString(KEY_SELECTED_VARIANT_PREFIX + appWidgetId, variantId);
        }
        editor.apply();
    }

    public static void removeWidgetSelection(Context context, int appWidgetId) {
        if (context == null) return;
        getPrefs(context)
                .edit()
                .remove(KEY_SELECTED_PREFIX + appWidgetId)
                .remove(KEY_SELECTED_VARIANT_PREFIX + appWidgetId)
                .apply();
    }

    private static WidgetBlock parseWidgetBlock(JSONObject bObj) {
        WidgetBlock blk = new WidgetBlock();
        blk.dayOfWeek = Math.max(0, Math.min(6, bObj.optInt("dayOfWeek", 0)));
        blk.startMin = Math.max(0, Math.min(1410, bObj.optInt("startMin", 480)));
        blk.endMin = Math.max(blk.startMin + 15, Math.min(1440, bObj.optInt("endMin", blk.startMin + 60)));
        blk.title = bObj.optString("title", "Bloque");
        blk.shortTitle = bObj.optString("shortTitle", "").trim();
        blk.subtitle = bObj.optString("subtitle", "");
        blk.room = bObj.optString("room", "");
        blk.group = bObj.optString("group", "");
        blk.color = bObj.optString("color", "#0084B4");
        String wc = bObj.optString("weekCycle", "all");
        blk.weekCycle = ("A".equals(wc) || "B".equals(wc)) ? wc : "all";
        blk.altMode = bObj.optString("altMode", "");
        blk.altSide = bObj.optString("altSide", "");
        JSONArray weeksArr = bObj.optJSONArray("altWeeks");
        if (weeksArr != null) {
            for (int k = 0; k < weeksArr.length(); k++) {
                int wNum = weeksArr.optInt(k, 0);
                if (wNum >= 1) {
                    blk.altWeeks.add(wNum);
                }
            }
        }
        return blk;
    }

    public static WidgetVariant resolveVariant(WidgetSchedule schedule, String variantId) {
        if (schedule == null || !schedule.hasVariants()) return null;
        if (variantId != null && !variantId.isEmpty()) {
            for (WidgetVariant v : schedule.variants) {
                if (variantId.equals(v.id)) return v;
            }
        }
        if (schedule.activeVariantId != null && !schedule.activeVariantId.isEmpty()) {
            for (WidgetVariant v : schedule.variants) {
                if (schedule.activeVariantId.equals(v.id)) return v;
            }
        }
        return schedule.variants.get(0);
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
                    sch.operatingStartMin = Math.max(0, Math.min(1380, sObj.optInt("operatingStartMin", 360)));
                    sch.operatingEndMin = Math.max(
                            sch.operatingStartMin + 60,
                            Math.min(1440, sObj.optInt("operatingEndMin", 1080))
                    );

                    JSONArray opDaysArr = sObj.optJSONArray("operatingDays");
                    if (opDaysArr != null) {
                        for (int dIdx = 0; dIdx < opDaysArr.length(); dIdx++) {
                            int dVal = opDaysArr.optInt(dIdx, -1);
                            if (dVal >= 0 && dVal <= 6 && !sch.operatingDays.contains(dVal)) {
                                sch.operatingDays.add(dVal);
                            }
                        }
                    }
                    if (sch.operatingDays.isEmpty()) {
                        for (int dVal = 0; dVal <= 4; dVal++) {
                            sch.operatingDays.add(dVal);
                        }
                    }

                    JSONArray fpArr = sObj.optJSONArray("freePeriods");
                    if (fpArr != null) {
                        for (int fpIdx = 0; fpIdx < fpArr.length(); fpIdx++) {
                            JSONObject fpObj = fpArr.optJSONObject(fpIdx);
                            if (fpObj == null) continue;
                            String fpStart = fpObj.optString("startDate", "").trim();
                            String fpEnd = fpObj.optString("endDate", "").trim();
                            if (fpStart.length() != 10 || fpEnd.length() != 10) continue;
                            WidgetFreePeriod fp = new WidgetFreePeriod();
                            fp.id = fpObj.optString("id", "fp-" + fpIdx);
                            fp.name = fpObj.optString("name", "Periodo libre");
                            if (fpStart.compareTo(fpEnd) <= 0) {
                                fp.startDate = fpStart;
                                fp.endDate = fpEnd;
                            } else {
                                fp.startDate = fpEnd;
                                fp.endDate = fpStart;
                            }
                            sch.freePeriods.add(fp);
                        }
                    }

                    JSONObject altWObj = sObj.optJSONObject("alternatingWeeks");
                    if (altWObj != null) {
                        sch.altWeeksEnabled = altWObj.optBoolean("enabled", false);
                        sch.altWeeksRefDate = altWObj.optString("referenceDate", "");
                        sch.altWeekAEmpty = altWObj.optBoolean("weekAEmpty", false);
                        sch.altWeekBEmpty = altWObj.optBoolean("weekBEmpty", false);
                    }

                    sch.activeVariantId = sObj.optString("activeVariantId", "");

                    JSONArray blkArr = sObj.optJSONArray("blocks");
                    if (blkArr != null) {
                        for (int j = 0; j < blkArr.length(); j++) {
                            JSONObject bObj = blkArr.optJSONObject(j);
                            if (bObj != null) {
                                sch.blocks.add(parseWidgetBlock(bObj));
                            }
                        }
                    }

                    JSONArray varArr = sObj.optJSONArray("variants");
                    if (varArr != null) {
                        for (int vIdx = 0; vIdx < varArr.length(); vIdx++) {
                            JSONObject vObj = varArr.optJSONObject(vIdx);
                            if (vObj == null) continue;
                            String varId = vObj.optString("id", "");
                            if (varId.isEmpty()) continue;
                            WidgetVariant variant = new WidgetVariant();
                            variant.id = varId;
                            variant.name = vObj.optString("name", "Variante");
                            JSONArray vBlkArr = vObj.optJSONArray("blocks");
                            if (vBlkArr != null) {
                                for (int bIdx = 0; bIdx < vBlkArr.length(); bIdx++) {
                                    JSONObject vbObj = vBlkArr.optJSONObject(bIdx);
                                    if (vbObj != null) {
                                        variant.blocks.add(parseWidgetBlock(vbObj));
                                    }
                                }
                            }
                            sch.variants.add(variant);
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
            WidgetSchedule found = sel != null ? findAllowedScheduleById(snapshot, sel) : null;
            if (sel != null && found == null) {
                setSelectedScheduleId(context, id, null);
                setSelectedVariantId(context, id, null);
            } else if (found != null) {
                String selVar = getSelectedVariantId(context, id);
                if (selVar != null) {
                    boolean matchesVariant = false;
                    if (found.hasVariants()) {
                        for (WidgetVariant v : found.variants) {
                            if (selVar.equals(v.id)) {
                                matchesVariant = true;
                                break;
                            }
                        }
                    }
                    if (!matchesVariant) {
                        setSelectedVariantId(context, id, null);
                    }
                }
            }
        }
    }
}
