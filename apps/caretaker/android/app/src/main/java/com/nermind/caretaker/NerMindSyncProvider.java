package com.nermind.caretaker;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.Process;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * Shared local persistence bridge between NER-MIND Caretaker (com.nermind.caretaker)
 * and NER-MIND Patient (com.nermind.patient) when running both APKs on one Android device
 * without external Firebase credentials.
 */
public class NerMindSyncProvider extends ContentProvider {

    public static final String AUTHORITY = "com.nermind.caretaker.syncprovider";
    public static final Uri SYNC_URI = Uri.parse("content://" + AUTHORITY + "/state");
    private static final String STATE_FILE_NAME = "ner_mind_shared_state.json";
    private static final String PREFS_NAME = "ner_mind_sync_meta";
    private static final String KEY_VERSION = "state_version";
    private static final Object FILE_LOCK = new Object();

    private boolean isAuthorizedCaller() {
        if (Binder.getCallingUid() == Process.myUid()) {
            return true;
        }
        String pkg = getCallingPackage();
        return "com.nermind.caretaker".equals(pkg) || "com.nermind.patient".equals(pkg);
    }

    private File getStateFile(@NonNull Context ctx) {
        return new File(ctx.getFilesDir(), STATE_FILE_NAME);
    }

    private long getVersionLocked(@NonNull Context ctx) {
        return ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getLong(KEY_VERSION, 0L);
    }

    private long bumpVersionLocked(@NonNull Context ctx) {
        long next = getVersionLocked(ctx) + 1L;
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putLong(KEY_VERSION, next)
                .apply();
        return next;
    }

    private String readStateFileLocked(@NonNull Context ctx) {
        File f = getStateFile(ctx);
        if (!f.exists()) {
            return "";
        }
        try (FileInputStream fis = new FileInputStream(f);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int len;
            while ((len = fis.read(buf)) != -1) {
                bos.write(buf, 0, len);
            }
            return bos.toString(StandardCharsets.UTF_8.name());
        } catch (IOException ex) {
            return "";
        }
    }

    private void writeStateFileLocked(@NonNull Context ctx, @NonNull String json) throws IOException {
        File target = getStateFile(ctx);
        File tmp = new File(ctx.getFilesDir(), STATE_FILE_NAME + ".tmp");
        try (FileOutputStream fos = new FileOutputStream(tmp)) {
            fos.write(json.getBytes(StandardCharsets.UTF_8));
            fos.getFD().sync();
        }
        if (target.exists() && !target.delete()) {
            // Fall through to rename/overwrite attempt
        }
        if (!tmp.renameTo(target)) {
            try (FileOutputStream fos = new FileOutputStream(target)) {
                fos.write(json.getBytes(StandardCharsets.UTF_8));
            }
            tmp.delete();
        }
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Nullable
    @Override
    public Bundle call(@NonNull String method, @Nullable String arg, @Nullable Bundle extras) {
        if (!isAuthorizedCaller()) {
            throw new SecurityException("Unauthorized caller package: " + getCallingPackage());
        }
        Context ctx = getContext();
        if (ctx == null) return null;

        Bundle res = new Bundle();
        synchronized (FILE_LOCK) {
            if ("getVersion".equals(method)) {
                res.putLong("version", getVersionLocked(ctx));
                return res;
            }
            if ("read".equals(method)) {
                long ver = getVersionLocked(ctx);
                String data = readStateFileLocked(ctx);
                res.putLong("version", ver);
                // Keep Bundle IPC payload comfortably below Binder transaction limit;
                // large states stream over openFile().
                if (data.length() <= 200_000) {
                    res.putString("data", data);
                    res.putBoolean("useStream", false);
                } else {
                    res.putBoolean("useStream", true);
                }
                return res;
            }
            if ("write".equals(method)) {
                String data = extras != null ? extras.getString("data", "") : "";
                try {
                    writeStateFileLocked(ctx, data);
                    long nextVer = bumpVersionLocked(ctx);
                    ctx.getContentResolver().notifyChange(SYNC_URI, null);
                    res.putBoolean("ok", true);
                    res.putLong("version", nextVer);
                } catch (IOException ex) {
                    res.putBoolean("ok", false);
                    res.putString("error", ex.getMessage());
                }
                return res;
            }
            if ("bumpVersion".equals(method)) {
                long nextVer = bumpVersionLocked(ctx);
                ctx.getContentResolver().notifyChange(SYNC_URI, null);
                res.putLong("version", nextVer);
                return res;
            }
        }
        return res;
    }

    @Nullable
    @Override
    public ParcelFileDescriptor openFile(@NonNull Uri uri, @NonNull String mode) throws FileNotFoundException {
        if (!isAuthorizedCaller()) {
            throw new SecurityException("Unauthorized caller package: " + getCallingPackage());
        }
        Context ctx = getContext();
        if (ctx == null) throw new FileNotFoundException("Provider context missing");
        File file = getStateFile(ctx);
        try {
            if (!file.exists()) {
                synchronized (FILE_LOCK) {
                    if (!file.exists()) {
                        writeStateFileLocked(ctx, "");
                    }
                }
            }
        } catch (IOException ex) {
            throw new FileNotFoundException(ex.getMessage());
        }
        int modeBits = ParcelFileDescriptor.parseMode(mode);
        return ParcelFileDescriptor.open(file, modeBits);
    }

    @Nullable
    @Override
    public Cursor query(
        @NonNull Uri uri,
        @Nullable String[] projection,
        @Nullable String selection,
        @Nullable String[] selectionArgs,
        @Nullable String sortOrder
    ) {
        return null;
    }

    @Nullable
    @Override
    public String getType(@NonNull Uri uri) {
        return "application/json";
    }

    @Nullable
    @Override
    public Uri insert(@NonNull Uri uri, @Nullable ContentValues values) {
        return null;
    }

    @Override
    public int delete(@NonNull Uri uri, @Nullable String selection, @Nullable String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(
        @NonNull Uri uri,
        @Nullable ContentValues values,
        @Nullable String selection,
        @Nullable String[] selectionArgs
    ) {
        return 0;
    }
}
