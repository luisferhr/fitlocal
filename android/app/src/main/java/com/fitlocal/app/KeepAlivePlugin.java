package com.fitlocal.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsIntent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "KeepAlive")
public class KeepAlivePlugin extends Plugin {
    private static KeepAlivePlugin activeInstance = null;
    private static String pendingIdToken = null;
    private static String pendingAccessToken = null;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    public static synchronized void deliverAuthCallback(String idToken, String accessToken) {
        pendingIdToken = idToken;
        pendingAccessToken = accessToken;
        if (activeInstance != null) {
            JSObject payload = new JSObject();
            payload.put("idToken", idToken != null ? idToken : "");
            payload.put("accessToken", accessToken != null ? accessToken : "");
            activeInstance.notifyListeners("authCallback", payload, true);
        }
    }

    @PluginMethod
    public void openExternalAuth(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.isEmpty()) {
            call.reject("Missing auth url");
            return;
        }
        try {
            CustomTabColorSchemeParams colors = new CustomTabColorSchemeParams.Builder()
                .setToolbarColor(Color.parseColor("#09090b"))
                .build();
            CustomTabsIntent customTabsIntent = new CustomTabsIntent.Builder()
                .setDefaultColorSchemeParams(colors)
                .setShowTitle(true)
                .build();
            customTabsIntent.launchUrl(getActivity(), Uri.parse(url));
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("No se pudo abrir Chrome para iniciar sesión: " + ex.getMessage());
            }
        }
    }

    @PluginMethod
    public synchronized void consumePendingAuth(PluginCall call) {
        JSObject ret = new JSObject();
        boolean hasAuth = (pendingIdToken != null && !pendingIdToken.isEmpty())
            || (pendingAccessToken != null && !pendingAccessToken.isEmpty());
        ret.put("hasAuth", hasAuth);
        if (hasAuth) {
            ret.put("idToken", pendingIdToken != null ? pendingIdToken : "");
            ret.put("accessToken", pendingAccessToken != null ? pendingAccessToken : "");
            pendingIdToken = null;
            pendingAccessToken = null;
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void startService(PluginCall call) {
        FitLocalKeepAliveService.start(getContext());
        JSObject ret = new JSObject();
        ret.put("running", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        FitLocalKeepAliveService.stop(getContext());
        JSObject ret = new JSObject();
        ret.put("running", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        Context ctx = getContext();
        boolean ignoringBattery = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                ignoringBattery = pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
            }
        }
        JSObject ret = new JSObject();
        ret.put("running", FitLocalKeepAliveService.isRunning);
        ret.put("ignoringBatteryOptimizations", ignoringBattery);
        call.resolve(ret);
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
        }
        JSObject ret = new JSObject();
        ret.put("requested", true);
        call.resolve(ret);
    }
}
