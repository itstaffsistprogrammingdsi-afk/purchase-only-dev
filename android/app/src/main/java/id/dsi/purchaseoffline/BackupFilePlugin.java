package id.dsi.purchaseoffline;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Menyimpan file backup JSON ke folder Download/DSI Purchase. Tidak memakai
 * izin tambahan di Android 10+ (MediaStore Downloads); perangkat lama memakai
 * izin penyimpanan yang sama dengan backup foto.
 */
@CapacitorPlugin(
    name = "BackupFile",
    permissions = {
        @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
    }
)
public class BackupFilePlugin extends Plugin {

    private static final String COLLECTION_NAME = "DSI Purchase";
    private static final String FILE_PREFIX = "dsi-purchase-backup-";

    private boolean needsLegacyStoragePermission() {
        return Build.VERSION.SDK_INT <= Build.VERSION_CODES.P;
    }

    @PluginMethod
    public void saveBackup(PluginCall call) {
        if (needsLegacyStoragePermission() && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storagePermissionCallback");
            return;
        }
        performSaveBackup(call);
    }

    @PermissionCallback
    private void storagePermissionCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) {
            performSaveBackup(call);
        } else {
            call.reject("Izin penyimpanan diperlukan untuk menyimpan file backup.", "PERMISSION_DENIED");
        }
    }

    private void performSaveBackup(PluginCall call) {
        String fileName = call.getString("fileName");
        String content = call.getString("content");
        String mimeType = call.getString("mimeType");
        if (mimeType == null || !mimeType.equals("application/json")) {
            mimeType = "application/json";
        }

        if (fileName == null || !fileName.matches("^" + FILE_PREFIX + "[A-Za-z0-9._-]+$")) {
            call.reject("Nama file backup tidak valid.", "INVALID_NAME");
            return;
        }
        if (content == null || content.isEmpty()) {
            call.reject("Isi backup kosong.", "EMPTY_BACKUP");
            return;
        }
        if (mimeType == null || !mimeType.equals("application/json")) {
            mimeType = "application/json";
        }

        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                writeToMediaStore(fileName, mimeType, bytes);
            } else {
                writeLegacyFile(fileName, mimeType, bytes);
            }
            JSObject result = new JSObject();
            result.put("fileName", fileName);
            result.put("collection", "Download/" + COLLECTION_NAME);
            result.put("size", bytes.length);
            call.resolve(result);
        } catch (SecurityException error) {
            call.reject("Izin menulis file backup ditolak.", "PERMISSION_DENIED");
        } catch (IOException error) {
            String message = error.getMessage() != null ? error.getMessage() : "Gagal menulis file backup.";
            call.reject(message, "WRITE_FAILED");
        } catch (RuntimeException error) {
            String message = error.getMessage() != null ? error.getMessage() : "Gagal menulis file backup.";
            call.reject(message, "WRITE_FAILED");
        }
    }

    private void writeToMediaStore(String fileName, String mimeType, byte[] bytes) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
        values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + COLLECTION_NAME + "/");
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("MediaStore menolak membuat file backup.");
        try {
            try (OutputStream output = resolver.openOutputStream(uri, "w")) {
                if (output == null) throw new IOException("MediaStore tidak membuka aliran tulis.");
                output.write(bytes);
                output.flush();
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, done, null, null);
        } catch (IOException | RuntimeException error) {
            try {
                resolver.delete(uri, null, null);
            } catch (RuntimeException ignored) {
                // Baris pending akan dibersihkan sistem bila penghapusan gagal.
            }
            throw error;
        }
    }

    private void writeLegacyFile(String fileName, String mimeType, byte[] bytes) throws IOException {
        File dir = new File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
            COLLECTION_NAME
        );
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Folder Download/" + COLLECTION_NAME + " tidak dapat dibuat.");
        }
        File target = new File(dir, fileName);
        File temp = new File(dir, fileName + ".tmp");
        try (FileOutputStream output = new FileOutputStream(temp)) {
            output.write(bytes);
            output.flush();
        }
        if (target.exists() && !target.delete()) {
            throw new IOException("File backup lama dengan nama sama tidak dapat diganti.");
        }
        if (!temp.renameTo(target)) {
            temp.delete();
            throw new IOException("File backup tidak dapat dipindahkan ke folder Download.");
        }
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
        values.put(MediaStore.MediaColumns.DATA, target.getAbsolutePath());
        ContentResolver resolver = getContext().getContentResolver();
        resolver.insert(MediaStore.Files.getContentUri("external"), values);
    }
}
