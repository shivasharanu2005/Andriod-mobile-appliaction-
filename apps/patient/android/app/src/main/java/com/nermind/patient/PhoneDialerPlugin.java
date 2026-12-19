package com.nermind.patient;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Native Capacitor plugin for launching real phone calls on Android cleanly.
 * Uses Intent.ACTION_DIAL so the user sees the number in the Phone dialer
 * without needing dangerous runtime android.permission.CALL_PHONE.
 * Works 100% offline over cellular voice networks.
 */
@CapacitorPlugin(name = "PhoneDialer")
public class PhoneDialerPlugin extends Plugin {

    @PluginMethod
    public void dial(PluginCall call) {
        String rawUri = call.getString("uri");
        if (rawUri == null || rawUri.trim().isEmpty()) {
            call.reject("Missing phone number URI.", "MISSING_NUMBER");
            return;
        }

        String telUri = rawUri.trim().startsWith("tel:") ? rawUri.trim() : "tel:" + rawUri.trim();

        try {
            Intent dialIntent = new Intent(Intent.ACTION_DIAL, Uri.parse(telUri));
            dialIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            if (dialIntent.resolveActivity(getContext().getPackageManager()) == null) {
                call.reject("No phone dialer app is available on this device.", "NO_DIALER_APP");
                return;
            }

            getContext().startActivity(dialIntent);
            JSObject result = new JSObject();
            result.put("launched", true);
            call.resolve(result);
        } catch (SecurityException secEx) {
            call.reject("Permission denied while opening phone dialer.", "PERMISSION_DENIED", secEx);
        } catch (ActivityNotFoundException notFoundEx) {
            call.reject("No phone dialer app found on this device.", "NO_DIALER_APP", notFoundEx);
        } catch (Exception ex) {
            call.reject("Could not open phone dialer: " + ex.getMessage(), "DIAL_FAILED", ex);
        }
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Missing URL.", "INVALID_URL");
            return;
        }

        try {
            Intent viewIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(url.trim()));
            viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            if (viewIntent.resolveActivity(getContext().getPackageManager()) == null) {
                call.reject("No app available to open this link.", "NO_APP_FOUND");
                return;
            }

            getContext().startActivity(viewIntent);
            JSObject result = new JSObject();
            result.put("launched", true);
            call.resolve(result);
        } catch (SecurityException secEx) {
            call.reject("Permission denied while opening link.", "PERMISSION_DENIED", secEx);
        } catch (ActivityNotFoundException notFoundEx) {
            call.reject("No app available to open this link.", "NO_APP_FOUND", notFoundEx);
        } catch (Exception ex) {
            call.reject("Failed to open external link: " + ex.getMessage(), "OPEN_URL_FAILED", ex);
        }
    }

    /**
     * Checks via reflection whether google-services.json initialized FirebaseApp natively.
     * Prevents calling FirebaseMessaging.getInstance() when unconfigured.
     */
    @PluginMethod
    public void isNativeFirebaseReady(PluginCall call) {
        boolean ready = false;
        try {
            Class<?> fbClass = Class.forName("com.google.firebase.FirebaseApp");
            java.lang.reflect.Method getApps = fbClass.getMethod("getApps", Context.class);
            Object appsObj = getApps.invoke(null, getContext());
            if (appsObj instanceof java.util.List<?>) {
                ready = !((java.util.List<?>) appsObj).isEmpty();
            }
        } catch (Throwable ignored) {
            ready = false;
        }
        JSObject result = new JSObject();
        result.put("ready", ready);
        call.resolve(result);
    }

    @PluginMethod
    public void saveSecureKey(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || key.trim().isEmpty()) {
            call.reject("Missing key", "INVALID_KEY");
            return;
        }
        try {
            SharedPreferences prefs = getContext().getSharedPreferences("ner_mind_device_state", Context.MODE_PRIVATE);
            prefs.edit().putString(key.trim(), value == null ? "" : value).apply();
            JSObject result = new JSObject();
            result.put("saved", true);
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("Failed saving preference: " + ex.getMessage(), "PREFS_ERROR", ex);
        }
    }

    @PluginMethod
    public void getSecureKey(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.trim().isEmpty()) {
            call.reject("Missing key", "INVALID_KEY");
            return;
        }
        try {
            SharedPreferences prefs = getContext().getSharedPreferences("ner_mind_device_state", Context.MODE_PRIVATE);
            String value = prefs.getString(key.trim(), null);
            JSObject result = new JSObject();
            result.put("value", value);
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("Failed reading preference: " + ex.getMessage(), "PREFS_ERROR", ex);
        }
    }

    @PluginMethod
    public void removeSecureKey(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.trim().isEmpty()) {
            call.reject("Missing key", "INVALID_KEY");
            return;
        }
        try {
            SharedPreferences prefs = getContext().getSharedPreferences("ner_mind_device_state", Context.MODE_PRIVATE);
            prefs.edit().remove(key.trim()).apply();
            JSObject result = new JSObject();
            result.put("removed", true);
            call.resolve(result);
        } catch (Exception ex) {
            call.reject("Failed removing preference: " + ex.getMessage(), "PREFS_ERROR", ex);
        }
    }

    private static final Uri SYNC_PROVIDER_URI = Uri.parse("content://com.nermind.caretaker.syncprovider/state");

    @PluginMethod
    public void getSharedBridgeVersion(PluginCall call) {
        JSObject result = new JSObject();
        try {
            Bundle out = getContext().getContentResolver().call(SYNC_PROVIDER_URI, "getVersion", null, null);
            if (out != null) {
                result.put("available", true);
                result.put("version", out.getLong("version", 0L));
            } else {
                result.put("available", false);
                result.put("version", -1);
            }
        } catch (Throwable ignored) {
            result.put("available", false);
            result.put("version", -1);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void readSharedBridgeState(PluginCall call) {
        JSObject result = new JSObject();
        try {
            Bundle out = getContext().getContentResolver().call(SYNC_PROVIDER_URI, "read", null, null);
            if (out == null) {
                result.put("available", false);
                result.put("version", -1);
                result.put("data", "");
                call.resolve(result);
                return;
            }
            long version = out.getLong("version", 0L);
            String data = out.getString("data", "");
            if (out.getBoolean("useStream", false)) {
                try (InputStream is = getContext().getContentResolver().openInputStream(SYNC_PROVIDER_URI);
                     ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                    if (is != null) {
                        byte[] buf = new byte[8192];
                        int len;
                        while ((len = is.read(buf)) != -1) {
                            bos.write(buf, 0, len);
                        }
                        data = bos.toString(StandardCharsets.UTF_8.name());
                    }
                }
            }
            result.put("available", true);
            result.put("version", version);
            result.put("data", data);
        } catch (Throwable ex) {
            result.put("available", false);
            result.put("version", -1);
            result.put("data", "");
        }
        call.resolve(result);
    }

    @PluginMethod
    public void writeSharedBridgeState(PluginCall call) {
        String data = call.getString("data");
        if (data == null) data = "";
        JSObject result = new JSObject();
        try {
            if (data.length() <= 200_000) {
                Bundle extras = new Bundle();
                extras.putString("data", data);
                Bundle out = getContext().getContentResolver().call(SYNC_PROVIDER_URI, "write", null, extras);
                result.put("ok", out != null && out.getBoolean("ok", false));
                result.put("version", out != null ? out.getLong("version", 0L) : 0L);
            } else {
                try (OutputStream os = getContext().getContentResolver().openOutputStream(SYNC_PROVIDER_URI, "wt")) {
                    if (os != null) {
                        os.write(data.getBytes(StandardCharsets.UTF_8));
                        os.flush();
                    }
                }
                Bundle bumped = getContext().getContentResolver().call(SYNC_PROVIDER_URI, "bumpVersion", null, null);
                result.put("ok", true);
                result.put("version", bumped != null ? bumped.getLong("version", 0L) : 0L);
            }
        } catch (Throwable ex) {
            result.put("ok", false);
            result.put("version", -1);
        }
        call.resolve(result);
    }
}
