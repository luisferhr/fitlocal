package com.fitlocal.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (
            Intent.ACTION_BOOT_COMPLETED.equals(action) ||
            Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
        ) {
            if (FitLocalKeepAliveService.isEnabled(context)) {
                try {
                    FitLocalKeepAliveService.start(context);
                } catch (Exception ignored) {
                    // Android 15+ may restrict boot FGS if not exempt; will start when app opens
                }
            }
        }
    }
}
