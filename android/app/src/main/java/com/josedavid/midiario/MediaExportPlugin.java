package com.josedavid.midiario;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaScannerConnection;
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
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(
    name = "MediaExport",
    permissions = {
        @Permission(
            alias = "storage",
            strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE }
        )
    }
)
public class MediaExportPlugin extends Plugin {

    @PluginMethod
    public void savePng(PluginCall call) {
        String rawBase64 = call.getString("base64", "");
        if (rawBase64 == null || rawBase64.trim().isEmpty()) {
            call.reject("Faltan los datos de la imagen PNG.");
            return;
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            if (getPermissionState("storage") != PermissionState.GRANTED) {
                requestPermissionForAlias("storage", call, "storagePermsCallback");
                return;
            }
        }

        writePngToGallery(call);
    }

    @PluginMethod
    public void savePdf(PluginCall call) {
        String rawBase64 = call.getString("base64", "");
        if (rawBase64 == null || rawBase64.trim().isEmpty()) {
            call.reject("Faltan los datos del archivo PDF.");
            return;
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            if (getPermissionState("storage") != PermissionState.GRANTED) {
                requestPermissionForAlias("storage", call, "storagePdfPermsCallback");
                return;
            }
        }

        writePdfToDownloads(call);
    }

    @PermissionCallback
    private void storagePermsCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) {
            writePngToGallery(call);
        } else {
            call.reject("Se necesita permiso de almacenamiento para guardar la imagen en la galería.");
        }
    }

    @PermissionCallback
    private void storagePdfPermsCallback(PluginCall call) {
        if (getPermissionState("storage") == PermissionState.GRANTED) {
            writePdfToDownloads(call);
        } else {
            call.reject("Se necesita permiso de almacenamiento para guardar el PDF en Descargas.");
        }
    }

    private void writePngToGallery(PluginCall call) {
        writeBase64MediaFile(
            call,
            "horario.png",
            ".png",
            "image/png",
            Environment.DIRECTORY_PICTURES,
            "la imagen PNG",
            "Galería (Pictures/Mi Diario)",
            false
        );
    }

    private void writePdfToDownloads(PluginCall call) {
        writeBase64MediaFile(
            call,
            "mi-diario.pdf",
            ".pdf",
            "application/pdf",
            Environment.DIRECTORY_DOWNLOADS,
            "el archivo PDF",
            "Descargas (Downloads/Mi Diario)",
            true
        );
    }

    private void writeBase64MediaFile(
        PluginCall call,
        String defaultName,
        String requiredExt,
        String mimeType,
        String rootDir,
        String itemLabel,
        String locationLabel,
        boolean useDownloadsStore
    ) {
        String rawBase64 = call.getString("base64", "");
        String rawFileName = call.getString("fileName", defaultName);

        String cleanBase64 = rawBase64.trim();
        int commaIdx = cleanBase64.indexOf(',');
        if (cleanBase64.startsWith("data:") && commaIdx >= 0) {
            cleanBase64 = cleanBase64.substring(commaIdx + 1);
        }

        byte[] bytes;
        try {
            bytes = Base64.decode(cleanBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("No se pudo decodificar " + itemLabel + ".");
            return;
        }

        if (bytes == null || bytes.length == 0) {
            call.reject("El archivo generado está vacío (" + defaultName + ").");
            return;
        }

        String safeName = (rawFileName == null ? defaultName : rawFileName.trim())
            .replaceAll("[^a-zA-Z0-9._-]", "_");
        if (safeName.isEmpty()) {
            safeName = defaultName;
        }
        if (!safeName.toLowerCase().endsWith(requiredExt)) {
            safeName = safeName + requiredExt;
        }

        Context context = getContext();
        if (context == null) {
            call.reject("Contexto de Android no disponible.");
            return;
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = context.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, rootDir + "/Mi Diario");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                Uri collectionUri = useDownloadsStore
                    ? MediaStore.Downloads.EXTERNAL_CONTENT_URI
                    : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                Uri uri = resolver.insert(collectionUri, values);
                if (uri == null) {
                    call.reject("No se pudo crear " + itemLabel + " en " + locationLabel + ".");
                    return;
                }

                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) {
                        throw new Exception("No se pudo abrir el flujo de salida.");
                    }
                    out.write(bytes);
                    out.flush();
                } catch (Exception writeErr) {
                    resolver.delete(uri, null, null);
                    throw writeErr;
                }

                ContentValues done = new ContentValues();
                done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, done, null, null);
            } else {
                File publicDir = Environment.getExternalStoragePublicDirectory(rootDir);
                File appDir = new File(publicDir, "Mi Diario");
                if (!appDir.exists() && !appDir.mkdirs()) {
                    call.reject("No se pudo crear la carpeta " + rootDir + "/Mi Diario.");
                    return;
                }
                File outFile = new File(appDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                MediaScannerConnection.scanFile(
                    context,
                    new String[] { outFile.getAbsolutePath() },
                    new String[] { mimeType },
                    null
                );
            }

            JSObject res = new JSObject();
            res.put("saved", true);
            res.put("fileName", safeName);
            res.put("location", locationLabel);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Error al guardar " + itemLabel + ": " + e.getMessage(), e);
        }
    }
}
