package com.josedavid.midiario;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ScheduleWidget")
public class ScheduleWidgetPlugin extends Plugin {

    @PluginMethod
    public void syncData(PluginCall call) {
        String payloadJson = call.getString("payloadJson", "");
        ScheduleWidgetStore.savePayload(getContext(), payloadJson);
        ScheduleWidgetStore.WidgetSnapshot snapshot = ScheduleWidgetStore.loadSnapshot(getContext());
        boolean isAllowed = snapshot.loggedIn && snapshot.authorized;

        if (isAllowed) {
            ScheduleWidgetProvider.setWidgetEnabled(getContext(), true);
            NextClassWidgetProvider.setWidgetEnabled(getContext(), true);
            ScheduleWidgetProvider.refreshAllWidgets(getContext());
            NextClassWidgetProvider.refreshAllWidgets(getContext());
        } else {
            ScheduleWidgetStore.clearPayload(getContext(), "pending");
            ScheduleWidgetProvider.refreshAllWidgets(getContext());
            NextClassWidgetProvider.refreshAllWidgets(getContext());
            ScheduleWidgetProvider.setWidgetEnabled(getContext(), false);
            NextClassWidgetProvider.setWidgetEnabled(getContext(), false);
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearData(PluginCall call) {
        String reason = call.getString("reason", "unauthenticated");
        ScheduleWidgetStore.clearPayload(getContext(), reason);
        ScheduleWidgetProvider.refreshAllWidgets(getContext());
        NextClassWidgetProvider.refreshAllWidgets(getContext());
        ScheduleWidgetProvider.setWidgetEnabled(getContext(), false);
        NextClassWidgetProvider.setWidgetEnabled(getContext(), false);
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}
