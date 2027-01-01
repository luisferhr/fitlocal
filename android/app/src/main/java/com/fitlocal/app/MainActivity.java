package com.fitlocal.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KeepAlivePlugin.class);
        super.onCreate(savedInstanceState);
        handleAuthIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAuthIntent(intent);
    }

    private void handleAuthIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        if (!"com.fitlocal.app".equals(data.getScheme()) || !"auth-callback".equals(data.getHost())) {
            return;
        }

        String fragment = data.getFragment();
        String idToken = null;
        String accessToken = null;

        if (fragment != null && !fragment.isEmpty()) {
            String[] pairs = fragment.split("&");
            for (String pair : pairs) {
                int eq = pair.indexOf('=');
                if (eq <= 0) continue;
                String key = pair.substring(0, eq);
                String val = decode(pair.substring(eq + 1));
                if ("id_token".equals(key)) {
                    idToken = val;
                } else if ("access_token".equals(key)) {
                    accessToken = val;
                }
            }
        }

        // Clear URI data so re-opening doesn't replay old tokens
        intent.setData(null);

        if ((idToken != null && !idToken.isEmpty()) || (accessToken != null && !accessToken.isEmpty())) {
            KeepAlivePlugin.deliverAuthCallback(idToken, accessToken);
        }
    }

    private String decode(String value) {
        try {
            return URLDecoder.decode(value, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return value;
        }
    }
}
