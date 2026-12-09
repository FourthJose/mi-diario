package com.josedavid.midiario;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Selector nativo de horario para el widget, respetando los permisos del rol actual.
 */
public class ScheduleWidgetPickerActivity extends AppCompatActivity {

    public static final String EXTRA_WIDGET_KIND = "widget_kind";

    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private String widgetKind = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);
        setContentView(R.layout.activity_schedule_widget_picker);

        Intent intent = getIntent();
        if (intent != null) {
            appWidgetId = intent.getIntExtra(
                    AppWidgetManager.EXTRA_APPWIDGET_ID,
                    AppWidgetManager.INVALID_APPWIDGET_ID
            );
            String kind = intent.getStringExtra(EXTRA_WIDGET_KIND);
            if (kind != null) {
                widgetKind = kind;
            }
        }

        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }

        TextView subtitleView = findViewById(R.id.picker_subtitle);
        LinearLayout listContainer = findViewById(R.id.picker_list_container);
        LinearLayout emptyState = findViewById(R.id.picker_empty_state);
        TextView emptyText = findViewById(R.id.picker_empty_text);
        TextView openAppBtn = findViewById(R.id.picker_open_app_button);
        TextView cancelBtn = findViewById(R.id.picker_cancel_button);

        cancelBtn.setOnClickListener(v -> finish());
        openAppBtn.setOnClickListener(v -> {
            Intent launch = new Intent(this, MainActivity.class);
            launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(launch);
            finish();
        });

        ScheduleWidgetStore.WidgetSnapshot snapshot = ScheduleWidgetStore.loadSnapshot(this);
        List<ScheduleWidgetStore.WidgetSchedule> available =
                ScheduleWidgetStore.getAvailableSchedules(snapshot);
        boolean isNextClass = isNextClassTarget(appWidgetId);
        if (isNextClass) {
            List<ScheduleWidgetStore.WidgetSchedule> activeOnly = new ArrayList<>();
            for (ScheduleWidgetStore.WidgetSchedule sch : available) {
                if (isActiveToday(sch)) {
                    activeOnly.add(sch);
                }
            }
            available = activeOnly;
        }
        String currentSelected = ScheduleWidgetStore.getSelectedScheduleId(this, appWidgetId);
        String currentSelectedVariant = ScheduleWidgetStore.getSelectedVariantId(this, appWidgetId);

        if (!snapshot.loggedIn || !snapshot.authorized) {
            boolean isPending = "pending".equals(snapshot.authReason);
            subtitleView.setText("Acceso restringido");
            listContainer.setVisibility(View.GONE);
            emptyState.setVisibility(View.VISIBLE);
            emptyText.setText(
                    isPending
                            ? "Actualmente no tienes permitido ver el diario de Jose.\nTu solicitud está pendiente de autorización por un administrador."
                            : "Actualmente no tienes permitido ver el diario de Jose.\nAbre la app para iniciar sesión o enviar tu solicitud de acceso."
            );
            openAppBtn.setText(isPending ? "Ver solicitud en la app" : "Abrir app y solicitar acceso");
            return;
        }

        if (isNextClass) {
            boolean singleWithVariants = available.size() == 1 && available.get(0).hasVariants();
            subtitleView.setText(
                    singleWithVariants
                            ? "Horario en curso · Elige una variante"
                            : "Horarios en curso disponibles"
            );
        } else {
            subtitleView.setText(
                    snapshot.isPrivileged()
                            ? "Cuenta Admin / Owner · Todos los horarios disponibles"
                            : "Modo vista · Horarios en curso y próximos"
            );
        }

        if (available.isEmpty()) {
            listContainer.setVisibility(View.GONE);
            emptyState.setVisibility(View.VISIBLE);
            emptyText.setText(
                    isNextClass
                            ? "No hay ningún horario en curso en este momento."
                            : snapshot.isPrivileged()
                                    ? "No hay horarios creados todavía. Crea uno desde la pestaña Agenda."
                                    : "No hay ningún horario en curso ni próximo disponible en este momento."
            );
            return;
        }

        listContainer.setVisibility(View.VISIBLE);
        emptyState.setVisibility(View.GONE);
        listContainer.removeAllViews();

        int itemMarginBottom = dpToPx(8);
        int padH = dpToPx(12);
        int padV = dpToPx(10);

        for (ScheduleWidgetStore.WidgetSchedule sch : available) {
            boolean isSelected = sch.id.equals(currentSelected);

            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.VERTICAL);
            row.setBackgroundResource(
                    isSelected ? R.drawable.widget_item_selected_bg : R.drawable.widget_item_bg
            );
            row.setPadding(padH, padV, padH, padV);

            LinearLayout.LayoutParams rowParams = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
            );
            rowParams.bottomMargin = itemMarginBottom;
            row.setLayoutParams(rowParams);

            LinearLayout topLine = new LinearLayout(this);
            topLine.setOrientation(LinearLayout.HORIZONTAL);
            topLine.setGravity(Gravity.CENTER_VERTICAL);

            TextView titleView = new TextView(this);
            titleView.setText(sch.name);
            titleView.setTextColor(0xFF222222);
            titleView.setTypeface(null, Typeface.BOLD);
            titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                    0,
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    1f
            );
            titleView.setLayoutParams(titleParams);
            topLine.addView(titleView);

            TextView badgeView = new TextView(this);
            String badgeLabel = "En curso";
            int badgeColor = 0xFF2F6B21;
            int badgeBgColor = 0xFFEBF7E8;
            if ("upcoming".equals(sch.status)) {
                badgeLabel = sch.daysUntilStart == 1
                        ? "Mañana"
                        : "En " + Math.max(1, sch.daysUntilStart) + " días";
                badgeColor = 0xFF7A5908;
                badgeBgColor = 0xFFFFF4CC;
            } else if ("past".equals(sch.status)) {
                badgeLabel = "Finalizado";
                badgeColor = 0xFF667788;
                badgeBgColor = 0xFFF0F4F7;
            }
            badgeView.setText(badgeLabel);
            badgeView.setTextColor(badgeColor);
            badgeView.setBackgroundColor(badgeBgColor);
            badgeView.setTypeface(null, Typeface.BOLD);
            badgeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
            badgeView.setPadding(dpToPx(6), dpToPx(2), dpToPx(6), dpToPx(2));
            topLine.addView(badgeView);

            row.addView(topLine);

            if (sch.rangeLabel != null && !sch.rangeLabel.isEmpty()) {
                TextView rangeView = new TextView(this);
                rangeView.setText(sch.rangeLabel);
                rangeView.setTextColor(0xFF556677);
                rangeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
                rangeView.setPadding(0, dpToPx(3), 0, 0);
                row.addView(rangeView);
            }

            if (sch.hasVariants()) {
                ScheduleWidgetStore.WidgetVariant effectiveVar = isSelected
                        ? ScheduleWidgetStore.resolveVariant(sch, currentSelectedVariant)
                        : null;
                String selectedVarId = effectiveVar != null ? effectiveVar.id : "";

                TextView varHeader = new TextView(this);
                varHeader.setText("Elige una variante (" + sch.variants.size() + "):");
                varHeader.setTextColor(0xFF1A5878);
                varHeader.setTypeface(null, Typeface.BOLD);
                varHeader.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
                varHeader.setPadding(0, dpToPx(6), 0, dpToPx(4));
                row.addView(varHeader);

                for (ScheduleWidgetStore.WidgetVariant variant : sch.variants) {
                    boolean isVarSelected = isSelected && variant.id.equals(selectedVarId);

                    LinearLayout varRow = new LinearLayout(this);
                    varRow.setOrientation(LinearLayout.HORIZONTAL);
                    varRow.setGravity(Gravity.CENTER_VERTICAL);
                    varRow.setBackgroundResource(
                            isVarSelected ? R.drawable.widget_item_selected_bg : R.drawable.widget_btn_secondary
                    );
                    varRow.setPadding(dpToPx(10), dpToPx(7), dpToPx(10), dpToPx(7));
                    LinearLayout.LayoutParams varParams = new LinearLayout.LayoutParams(
                            LinearLayout.LayoutParams.MATCH_PARENT,
                            LinearLayout.LayoutParams.WRAP_CONTENT
                    );
                    varParams.topMargin = dpToPx(4);
                    varRow.setLayoutParams(varParams);

                    TextView varNameView = new TextView(this);
                    varNameView.setText(variant.name);
                    varNameView.setTextColor(isVarSelected ? 0xFF056DA1 : 0xFF222222);
                    varNameView.setTypeface(null, Typeface.BOLD);
                    varNameView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
                    LinearLayout.LayoutParams vnParams = new LinearLayout.LayoutParams(
                            0,
                            LinearLayout.LayoutParams.WRAP_CONTENT,
                            1f
                    );
                    varNameView.setLayoutParams(vnParams);
                    varRow.addView(varNameView);

                    int varBlocksCount = variant.blocks != null ? variant.blocks.size() : 0;
                    TextView varMetaView = new TextView(this);
                    varMetaView.setText(
                            varBlocksCount + (varBlocksCount == 1 ? " bloque" : " bloques")
                                    + (isVarSelected ? " · Seleccionada" : "")
                    );
                    varMetaView.setTextColor(isVarSelected ? 0xFF056DA1 : 0xFF667788);
                    varMetaView.setTypeface(null, isVarSelected ? Typeface.BOLD : Typeface.NORMAL);
                    varMetaView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
                    varRow.addView(varMetaView);

                    varRow.setOnClickListener(v -> {
                        ScheduleWidgetStore.setSelectedScheduleId(this, appWidgetId, sch.id);
                        ScheduleWidgetStore.setSelectedVariantId(this, appWidgetId, variant.id);
                        updateTargetWidget(appWidgetId);
                        Intent result = new Intent();
                        result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
                        setResult(RESULT_OK, result);
                        finish();
                    });

                    row.addView(varRow);
                }
            } else {
                TextView metaView = new TextView(this);
                int blocksCount = sch.blocks != null ? sch.blocks.size() : 0;
                String metaText = blocksCount + (blocksCount == 1 ? " bloque" : " bloques")
                        + (isSelected ? " · Seleccionado" : "");
                metaView.setText(metaText);
                metaView.setTextColor(isSelected ? 0xFF056DA1 : Color.parseColor("#778899"));
                metaView.setTypeface(null, isSelected ? Typeface.BOLD : Typeface.NORMAL);
                metaView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
                metaView.setPadding(0, dpToPx(2), 0, 0);
                row.addView(metaView);

                row.setOnClickListener(v -> {
                    ScheduleWidgetStore.setSelectedScheduleId(this, appWidgetId, sch.id);
                    ScheduleWidgetStore.setSelectedVariantId(this, appWidgetId, null);
                    updateTargetWidget(appWidgetId);
                    Intent result = new Intent();
                    result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
                    setResult(RESULT_OK, result);
                    finish();
                });
            }

            listContainer.addView(row);
        }
    }

    private boolean isNextClassTarget(int targetId) {
        if ("next_class".equals(widgetKind)) return true;
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        AppWidgetProviderInfo info = manager.getAppWidgetInfo(targetId);
        return info != null && info.provider != null
                && NextClassWidgetProvider.class.getName().equals(info.provider.getClassName());
    }

    private static boolean isActiveToday(ScheduleWidgetStore.WidgetSchedule sch) {
        if (sch == null) return false;
        LocalDate today = LocalDate.now();
        LocalDate start = parseDateSafe(sch.startDate);
        LocalDate end = parseDateSafe(sch.endDate);
        if (start != null && start.isAfter(today)) return false;
        if (end != null && end.isBefore(today)) return false;
        return true;
    }

    private static LocalDate parseDateSafe(String iso) {
        if (iso == null || iso.trim().length() != 10) return null;
        try {
            return LocalDate.parse(iso.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private void updateTargetWidget(int targetId) {
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        if (isNextClassTarget(targetId)) {
            NextClassWidgetProvider.updateWidget(this, manager, targetId);
        } else {
            ScheduleWidgetProvider.updateWidget(this, manager, targetId);
        }
    }

    private int dpToPx(int dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }
}
