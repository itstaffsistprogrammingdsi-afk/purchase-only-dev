package id.dsi.purchaseoffline;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;

/**
 * Menulis salinan foto ke MediaStore (Pictures/Pembelian Lapangan) lalu
 * membaca ulang byte dan gambar untuk membuktikan salinan benar-benar valid.
 * Tidak pernah menghapus file yang sudah valid saat item dihapus.
 */
@CapacitorPlugin(
    name = "PhotoBackup",
    permissions = {
        @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
    }
)
public class PhotoBackupPlugin extends Plugin {

    private static final String COLLECTION_NAME = "Pembelian Lapangan";
    private static final String FILE_PREFIX = "pembelian-";

    private String relativePath() {
        return Environment.DIRECTORY_PICTURES + "/" + COLLECTION_NAME + "/";
    }

    private String collectionLabel() {
        return Environment.DIRECTORY_PICTURES + "/" + COLLECTION_NAME;
    }

    private boolean needsLegacyStoragePermission() {
        return Build.VERSION.SDK_INT <= Build.VERSION_CODES.P;
    }

    @PluginMethod
    public void savePhoto(PluginCall call) {
        if (needsLegacyStoragePermission() && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "storagePermissionCallback");
            return;
        }
        performSavePhoto(call);
    }

    @PermissionCallback
    private void storagePermissionCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) {
            performSavePhoto(call);
        } else {
            call.reject("Izin penyimpanan diperlukan untuk menyalin foto ke Galeri.", "PERMISSION_DENIED");
        }
    }

    private void performSavePhoto(PluginCall call) {
        String fileName = call.getString("fileName");
        String mimeType = call.getString("mimeType");
        String base64 = call.getString("base64");
        String expectedSha256 = call.getString("expectedSha256");

        if (fileName == null || !fileName.matches("^" + FILE_PREFIX + "[A-Za-z0-9._-]+$")) {
            call.reject("Nama file salinan tidak valid.", "INVALID_NAME");
            return;
        }
        if (mimeType == null || !(mimeType.equals("image/jpeg") || mimeType.equals("image/png") || mimeType.equals("image/webp"))) {
            call.reject("Format foto tidak didukung untuk salinan Galeri.", "INVALID_TYPE");
            return;
        }
        if (base64 == null || base64.isEmpty()) {
            call.reject("Isi foto kosong.", "EMPTY_PHOTO");
            return;
        }

        byte[] bytes;
        try {
            bytes = Base64.decode(base64, Base64.DEFAULT);
        } catch (IllegalArgumentException error) {
            call.reject("Isi foto tidak dapat dibaca.", "INVALID_BASE64");
            return;
        }
        if (bytes.length == 0) {
            call.reject("Isi foto kosong.", "EMPTY_PHOTO");
            return;
        }

        String sha256 = sha256Hex(bytes);
        if (expectedSha256 != null && !expectedSha256.equalsIgnoreCase(sha256)) {
            call.reject("Hash foto sumber tidak cocok.", "HASH_MISMATCH");
            return;
        }

        try {
            // Idempoten: pakai ulang baris valid dengan nama stabil yang sama,
            // dan bersihkan baris setengah jadi/duplikat milik aplikasi.
            List<Uri> existing = findUrisByFileName(fileName);
            Uri matched = null;
            VerifiedFile matchedCheck = null;
            for (Uri uri : existing) {
                VerifiedFile check = verifyUri(uri, true);
                if (matched == null && check.valid && check.sha256.equalsIgnoreCase(sha256) && check.size == bytes.length) {
                    matched = uri;
                    matchedCheck = check;
                    continue;
                }
                deleteOwnedUri(uri);
            }
            if (matched != null && matchedCheck != null) {
                call.resolve(successObject(matched, fileName, matchedCheck));
                return;
            }

            Uri written = writeToMediaStore(fileName, mimeType, bytes);
            VerifiedFile check = verifyUri(written, true);
            if (!check.valid || !check.canDecode || check.size != bytes.length || !check.sha256.equalsIgnoreCase(sha256)) {
                deleteOwnedUri(written);
                call.reject("File galeri gagal diverifikasi setelah ditulis.", "VERIFY_FAILED");
                return;
            }
            call.resolve(successObject(written, fileName, check));
        } catch (SecurityException error) {
            call.reject("Izin menulis file ke Galeri ditolak.", "PERMISSION_DENIED");
        } catch (IOException error) {
            String message = error.getMessage() != null ? error.getMessage() : "Gagal menulis foto ke Galeri.";
            call.reject(message, "WRITE_FAILED");
        } catch (RuntimeException error) {
            String message = error.getMessage() != null ? error.getMessage() : "Gagal menyalin foto ke Galeri.";
            call.reject(message, "WRITE_FAILED");
        }
    }

    private JSObject successObject(Uri uri, String fileName, VerifiedFile check) {
        JSObject result = new JSObject();
        result.put("uri", uri.toString());
        result.put("displayName", fileName);
        result.put("collection", collectionLabel());
        result.put("size", check.size);
        result.put("sha256", check.sha256);
        result.put("canDecode", check.canDecode);
        return result;
    }

    private Uri writeToMediaStore(String fileName, String mimeType, byte[] bytes) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, fileName);
            values.put(MediaStore.Images.Media.MIME_TYPE, mimeType);
            values.put(MediaStore.Images.Media.RELATIVE_PATH, relativePath());
            values.put(MediaStore.Images.Media.IS_PENDING, 1);
            Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IOException("MediaStore menolak membuat entri foto.");
            try {
                try (OutputStream output = resolver.openOutputStream(uri, "w")) {
                    if (output == null) throw new IOException("MediaStore tidak membuka aliran tulis.");
                    output.write(bytes);
                    output.flush();
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.Images.Media.IS_PENDING, 0);
                resolver.update(uri, done, null, null);
                return uri;
            } catch (IOException | RuntimeException error) {
                deleteOwnedUri(uri);
                throw error;
            }
        }

        File dir = new File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
            COLLECTION_NAME
        );
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Folder Pictures/Pembelian Lapangan tidak dapat dibuat.");
        }
        File target = new File(dir, fileName);
        File temp = new File(dir, fileName + ".tmp");
        try (FileOutputStream output = new FileOutputStream(temp)) {
            output.write(bytes);
            output.flush();
        }
        if (target.exists() && !target.delete()) {
            // Existing file with same stable name is replaced by the valid bytes.
            throw new IOException("Salinan lama dengan nama sama tidak dapat diganti.");
        }
        if (!temp.renameTo(target)) {
            temp.delete();
            throw new IOException("File salinan tidak dapat dipindahkan ke folder Pictures.");
        }
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, fileName);
        values.put(MediaStore.Images.Media.MIME_TYPE, mimeType);
        values.put(MediaStore.Images.Media.DATA, target.getAbsolutePath());
        values.put(MediaStore.Images.Media.DATE_ADDED, System.currentTimeMillis() / 1000);
        Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("MediaStore menolak entri foto lama.");
        return uri;
    }

    private List<Uri> findUrisByFileName(String fileName) {
        List<Uri> found = new ArrayList<>();
        ContentResolver resolver = getContext().getContentResolver();
        String[] projection = { MediaStore.Images.Media._ID };
        String selection = MediaStore.Images.Media.DISPLAY_NAME + "=?";
        List<String> args = new ArrayList<>();
        args.add(fileName);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            selection += " AND " + MediaStore.Images.Media.RELATIVE_PATH + " LIKE ?";
            args.add(Environment.DIRECTORY_PICTURES + "/%");
        }
        try (Cursor cursor = resolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            args.toArray(new String[0]),
            null
        )) {
            if (cursor == null) return found;
            int idIndex = cursor.getColumnIndex(MediaStore.Images.Media._ID);
            while (cursor.moveToNext()) {
                if (idIndex >= 0) {
                    long id = cursor.getLong(idIndex);
                    found.add(ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id));
                }
            }
        } catch (SecurityException | IllegalArgumentException error) {
            // Query gagal: pemanggil akan mencoba menulis entri baru.
        }
        return found;
    }

    private void deleteOwnedUri(Uri uri) {
        try {
            getContext().getContentResolver().delete(uri, null, null);
        } catch (SecurityException | IllegalArgumentException error) {
            // Cleanup best-effort untuk entri milik aplikasi.
        }
    }

    @PluginMethod
    public void verifyPhoto(PluginCall call) {
        String rawUri = call.getString("uri");
        if (rawUri == null || rawUri.isEmpty()) {
            call.resolve(missingResult("URI salinan tidak tersedia."));
            return;
        }
        try {
            Uri uri = Uri.parse(rawUri);
            // Verifikasi rutin cukup membaca header gambar; keutuhan byte sudah
            // dibuktikan oleh SHA-256 + ukuran yang dicocokkan dengan blob DB.
            VerifiedFile check = verifyUri(uri, false);
            JSObject result = new JSObject();
            result.put("exists", check.valid);
            result.put("canDecode", check.canDecode);
            if (check.valid) {
                result.put("size", check.size);
                result.put("sha256", check.sha256);
            } else if (check.error != null) {
                result.put("error", check.error);
            }
            call.resolve(result);
        } catch (SecurityException error) {
            call.resolve(missingResult("Akses file galeri ditolak."));
        }
    }

    @PluginMethod
    public void findPhoto(PluginCall call) {
        String fileName = call.getString("fileName");
        String expectedSha256 = call.getString("expectedSha256");
        if (fileName == null || !fileName.matches("^" + FILE_PREFIX + "[A-Za-z0-9._-]+$")) {
            call.resolve(missingResult("Nama file salinan tidak valid."));
            return;
        }
        JSObject fallback = null;
        for (Uri uri : findUrisByFileName(fileName)) {
            VerifiedFile check = verifyUri(uri, false);
            if (!check.valid) continue;
            JSObject result = new JSObject();
            result.put("exists", true);
            result.put("canDecode", check.canDecode);
            result.put("size", check.size);
            result.put("sha256", check.sha256);
            result.put("uri", uri.toString());
            if (expectedSha256 == null || expectedSha256.equalsIgnoreCase(check.sha256)) {
                call.resolve(result);
                return;
            }
            if (fallback == null) fallback = result;
        }
        call.resolve(fallback != null ? fallback : missingResult("Salinan tidak ditemukan."));
    }

    private JSObject missingResult(String reason) {
        JSObject result = new JSObject();
        result.put("exists", false);
        result.put("canDecode", false);
        result.put("error", reason);
        return result;
    }

    private VerifiedFile verifyUri(Uri uri, boolean requireFullDecode) {
        VerifiedFile result = new VerifiedFile();
        ContentResolver resolver = getContext().getContentResolver();
        byte[] bytes;
        try (InputStream input = resolver.openInputStream(uri)) {
            if (input == null) {
                result.error = "Aliran file galeri tidak dapat dibuka.";
                return result;
            }
            bytes = readAllBytes(input);
        } catch (IOException | SecurityException | IllegalArgumentException error) {
            result.error = error.getMessage() != null ? error.getMessage() : "File galeri tidak ditemukan.";
            return result;
        }
        if (bytes.length == 0) {
            result.error = "File galeri kosong.";
            return result;
        }
        result.valid = true;
        result.size = bytes.length;
        result.sha256 = sha256Hex(bytes);
        result.canDecode = requireFullDecode ? canDecodeImage(bytes) : canDecodeImageHeader(bytes);
        if (!result.canDecode) result.error = "File galeri bukan gambar yang dapat dibuka.";
        return result;
    }

    private boolean canDecodeImageHeader(byte[] bytes) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        return bounds.outWidth > 0 && bounds.outHeight > 0;
    }

    private boolean canDecodeImage(byte[] bytes) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return false;
        BitmapFactory.Options options = new BitmapFactory.Options();
        int largest = Math.max(bounds.outWidth, bounds.outHeight);
        int sample = 1;
        while (largest / sample > 1024) sample *= 2;
        options.inSampleSize = sample;
        Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        if (bitmap == null) return false;
        bitmap.recycle();
        return true;
    }

    private static byte[] readAllBytes(InputStream input) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        int read;
        while ((read = input.read(chunk)) != -1) {
            buffer.write(chunk, 0, read);
        }
        return buffer.toByteArray();
    }

    private static String sha256Hex(byte[] bytes) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(bytes);
            StringBuilder builder = new StringBuilder(hash.length * 2);
            for (byte value : hash) {
                builder.append(String.format("%02x", value & 0xff));
            }
            return builder.toString();
        } catch (Exception error) {
            throw new IllegalStateException("SHA-256 tidak tersedia.", error);
        }
    }

    private static class VerifiedFile {
        boolean valid = false;
        boolean canDecode = false;
        int size = 0;
        String sha256 = "";
        String error = null;
    }
}
