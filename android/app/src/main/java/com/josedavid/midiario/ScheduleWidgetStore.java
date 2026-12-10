package com.josedavid.midiario;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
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
        public String slotId = "";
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

    public static final class SelectionResult {
        /** Ganador por regla de selección automática + desempates (o null si no hay ninguno en curso ni en los próximos 4 meses). */
        public WidgetSchedule autoSelected;
        /** Todos los horarios en curso ordenados por criterios de desempate. */
        public List<WidgetSchedule> activeSchedules = new ArrayList<>();
        /** Horario próximo más cercano dentro de los próximos 4 meses (desempatado), o null si no hay ninguno. */
        public WidgetSchedule nextUpcomingWithin4Months;
        /** Opciones disponibles en "Cambiar" para el Widget de Horario (Caso A o Caso B). */
        public List<WidgetSchedule> switchableOptions = new ArrayList<>();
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
        blk.slotId = bObj.optString("slotId", "").trim();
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

    private static long computeDurationDays(WidgetSchedule sch) {
        if (sch == null) return 0L;
        LocalDate start = parseDateSafe(sch.startDate);
        LocalDate end = parseDateSafe(sch.endDate);
        if (start != null && end != null && !start.isAfter(end)) {
            return ChronoUnit.DAYS.between(start, end) + 1L;
        }
        return 0L;
    }

    private static long computeTotalValidityScore(WidgetSchedule sch) {
        if (sch == null) return 0L;
        int opMinutes = Math.max(0, sch.operatingEndMin - sch.operatingStartMin);
        int opDays = (sch.operatingDays != null && !sch.operatingDays.isEmpty())
                ? sch.operatingDays.size()
                : 5;
        return (long) opMinutes * (long) opDays;
    }

    private static List<WidgetBlock> getPrimaryBlocksForTieBreak(WidgetSchedule sch) {
        if (sch == null) return Collections.emptyList();
        if (sch.hasVariants()) {
            WidgetVariant defVar = resolveVariant(sch, null);
            if (defVar != null && defVar.blocks != null) {
                return defVar.blocks;
            }
        }
        return sch.blocks != null ? sch.blocks : Collections.emptyList();
    }

    private static int countTotalBlocks(WidgetSchedule sch) {
        List<WidgetBlock> blocks = getPrimaryBlocksForTieBreak(sch);
        Set<String> seenSlotIds = new HashSet<>();
        int count = 0;
        WidgetBlock prev = null;
        for (WidgetBlock blk : blocks) {
            if (blk == null) continue;
            boolean isVariable = blk.altMode != null && !blk.altMode.trim().isEmpty();
            if (isVariable && blk.slotId != null && !blk.slotId.isEmpty()) {
                if (seenSlotIds.add(blk.slotId)) {
                    count++;
                }
            } else if (isVariable
                    && "B".equals(blk.altSide)
                    && prev != null
                    && "A".equals(prev.altSide)
                    && String.valueOf(blk.altMode).equals(prev.altMode)
                    && String.valueOf(blk.title).equals(prev.title)) {
                // Compatibilidad con caché previa sin slotId: no contar doble el par A/B
            } else {
                count++;
            }
            prev = blk;
        }
        return count;
    }

    private static int countNonVariableBlocks(WidgetSchedule sch) {
        List<WidgetBlock> blocks = getPrimaryBlocksForTieBreak(sch);
        int count = 0;
        for (WidgetBlock blk : blocks) {
            if (blk != null && (blk.altMode == null || blk.altMode.trim().isEmpty())) {
                count++;
            }
        }
        return count;
    }

    /**
     * Criterios de desempate en orden estricto:
     * 1. Duración (más largo gana)
     * 2. Vigencia total (horas de vigencia * días de vigencia, mayor gana)
     * 3. Cantidad de bloques (más bloques gana)
     * 4. Bloques no variables (más bloques sin horarios variables gana)
     */
    public static int compareByTieBreakers(WidgetSchedule a, WidgetSchedule b) {
        if (a == b) return 0;
        if (a == null) return 1;
        if (b == null) return -1;

        int cmp = Long.compare(computeDurationDays(b), computeDurationDays(a));
        if (cmp != 0) return cmp;

        cmp = Long.compare(computeTotalValidityScore(b), computeTotalValidityScore(a));
        if (cmp != 0) return cmp;

        cmp = Integer.compare(countTotalBlocks(b), countTotalBlocks(a));
        if (cmp != 0) return cmp;

        cmp = Integer.compare(countNonVariableBlocks(b), countNonVariableBlocks(a));
        if (cmp != 0) return cmp;

        cmp = String.valueOf(a.name).compareToIgnoreCase(String.valueOf(b.name));
        if (cmp != 0) return cmp;

        return String.valueOf(a.id).compareTo(String.valueOf(b.id));
    }

    public static SelectionResult resolveWidgetSelection(WidgetSnapshot snapshot) {
        return resolveWidgetSelection(snapshot, LocalDate.now());
    }

    public static SelectionResult resolveWidgetSelection(WidgetSnapshot snapshot, LocalDate today) {
        SelectionResult result = new SelectionResult();
        if (snapshot == null || !snapshot.loggedIn || !snapshot.authorized || snapshot.schedules.isEmpty()) {
            return result;
        }

        LocalDate refToday = today != null ? today : LocalDate.now();
        List<WidgetSchedule> active = new ArrayList<>();
        List<WidgetSchedule> upcoming = new ArrayList<>();

        for (WidgetSchedule sch : snapshot.schedules) {
            if (sch == null) continue;
            LocalDate start = parseDateSafe(sch.startDate);
            LocalDate end = parseDateSafe(sch.endDate);
            if (start != null && end != null && !start.isAfter(end)) {
                if (!refToday.isBefore(start) && !refToday.isAfter(end)) {
                    sch.status = "active";
                    sch.daysUntilStart = 0;
                    active.add(sch);
                } else if (start.isAfter(refToday)) {
                    sch.status = "upcoming";
                    sch.daysUntilStart = ChronoUnit.DAYS.between(refToday, start);
                    upcoming.add(sch);
                } else {
                    sch.status = "past";
                    sch.daysUntilStart = 0;
                }
            } else {
                sch.status = "past";
                sch.daysUntilStart = 0;
            }
        }

        Collections.sort(active, ScheduleWidgetStore::compareByTieBreakers);
        Collections.sort(upcoming, (a, b) -> {
            LocalDate sa = parseDateSafe(a.startDate);
            LocalDate sb = parseDateSafe(b.startDate);
            int cmp;
            if (sa == null && sb == null) cmp = 0;
            else if (sa == null) cmp = 1;
            else if (sb == null) cmp = -1;
            else cmp = sa.compareTo(sb);
            return cmp != 0 ? cmp : compareByTieBreakers(a, b);
        });

        result.activeSchedules.addAll(active);

        LocalDate fourMonthLimit = refToday.plusMonths(4);
        WidgetSchedule closestWithin4Months = null;
        for (WidgetSchedule u : upcoming) {
            LocalDate uStart = parseDateSafe(u.startDate);
            if (uStart != null && !uStart.isAfter(fourMonthLimit)) {
                closestWithin4Months = u;
                break;
            }
        }
        result.nextUpcomingWithin4Months = closestWithin4Months;

        if (!active.isEmpty()) {
            result.autoSelected = active.get(0);
            result.switchableOptions.addAll(active);
            LocalDate oneMonthFromToday = refToday.plusMonths(1);
            for (WidgetSchedule u : upcoming) {
                LocalDate uStart = parseDateSafe(u.startDate);
                if (uStart != null && !uStart.isAfter(oneMonthFromToday)) {
                    result.switchableOptions.add(u);
                }
            }
        } else if (closestWithin4Months != null) {
            result.autoSelected = closestWithin4Months;
            LocalDate closestStart = parseDateSafe(closestWithin4Months.startDate);
            if (closestStart != null) {
                LocalDate oneMonthFromClosest = closestStart.plusMonths(1);
                for (WidgetSchedule u : upcoming) {
                    LocalDate uStart = parseDateSafe(u.startDate);
                    if (uStart != null && !uStart.isBefore(closestStart) && !uStart.isAfter(oneMonthFromClosest)) {
                        result.switchableOptions.add(u);
                    }
                }
            }
        }

        return result;
    }

    /**
     * Devuelve las opciones válidas del Widget de Horario según las reglas de selección vigentes.
     */
    public static List<WidgetSchedule> getAvailableSchedules(WidgetSnapshot snapshot) {
        return resolveWidgetSelection(snapshot).switchableOptions;
    }

    public static WidgetSchedule findScheduleById(
            List<WidgetSchedule> schedules,
            String scheduleId
    ) {
        if (schedules == null || scheduleId == null || scheduleId.isEmpty()) return null;
        for (WidgetSchedule sch : schedules) {
            if (sch != null && scheduleId.equals(sch.id)) return sch;
        }
        return null;
    }

    public static WidgetSchedule findAllowedScheduleById(
            WidgetSnapshot snapshot,
            String scheduleId
    ) {
        return findScheduleById(getAvailableSchedules(snapshot), scheduleId);
    }

    public static void pruneInvalidSelections(Context context, int[] appWidgetIds) {
        pruneInvalidSelections(context, appWidgetIds, false);
    }

    public static void pruneInvalidSelections(
            Context context,
            int[] appWidgetIds,
            boolean isNextClass
    ) {
        if (context == null || appWidgetIds == null) return;
        WidgetSnapshot snapshot = loadSnapshot(context);
        SelectionResult selection = resolveWidgetSelection(snapshot);
        List<WidgetSchedule> validList = isNextClass ? selection.activeSchedules : selection.switchableOptions;
        for (int id : appWidgetIds) {
            String sel = getSelectedScheduleId(context, id);
            WidgetSchedule found = sel != null ? findScheduleById(validList, sel) : null;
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
