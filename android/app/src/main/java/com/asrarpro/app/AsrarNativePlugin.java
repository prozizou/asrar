package com.asrarpro.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseApp;
import android.media.MediaScannerConnection;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Infos natives lues par le site (lib/fcmNative.js) avant d'appeler des API
 * qui PLANTENT l'app au lieu de rejeter : PushNotifications.register()
 * appelle FirebaseMessaging.getInstance() sans garde, et Capacitor relance
 * l'exception (Bridge.callPluginMethod) — fermeture immédiate de l'app quand
 * google-services.json n'a pas été intégré au build.
 *
 * versionCode : version native installée — le site s'en sert pour bloquer
 * les APK trop anciens (components/NativeUpdateGate.js). Absent des APK
 * antérieurs à ce champ.
 */
@CapacitorPlugin(name = "AsrarNative")
public class AsrarNativePlugin extends Plugin {

    @PluginMethod
    public void getInfo(PluginCall call) {
        boolean firebaseReady;
        try {
            firebaseReady = !FirebaseApp.getApps(getContext()).isEmpty();
        } catch (Exception e) {
            firebaseReady = false;
        }
        JSObject ret = new JSObject();
        ret.put("firebaseReady", firebaseReady);
        // Bouton « Répondre » dans les notifications de discussion
        // (AsrarMessagingService) : le site l'annonce au serveur à l'enregistrement FCM.
        ret.put("inlineReply", true);
        try {
            PackageInfo pkg = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            ret.put("versionCode", PackageInfoCompat.getLongVersionCode(pkg));
            ret.put("versionName", pkg.versionName);
        } catch (Exception ignored) {
            // Sans version, le site traite l'APK comme ancien.
        }
        call.resolve(ret);
    }

    /**
     * Exports Word/PDF (lib/nativeFiles.js) : la WebView ignore les
     * téléchargements blob:. Le fichier est copié dans Téléchargements/ASRAR PRO
     * (Android 10+) puis la feuille de partage Android s'ouvre (WPS Office,
     * Drive, WhatsApp…). Résout { saved } : true si la copie dans
     * Téléchargements a réussi.
     */
    @PluginMethod
    public void saveFile(PluginCall call) {
        String data = call.getString("data");
        String mime = call.getString("mimeType", "application/octet-stream");
        String name = ExportFiles.safeName(call.getString("fileName"), "document");
        Activity host = getActivity();
        if (data == null || data.isEmpty() || host == null || host.isFinishing()) {
            call.reject("Fichier indisponible", "invalid");
            return;
        }
        byte[] bytes;
        try {
            bytes = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Fichier invalide", "invalid");
            return;
        }
        final Uri shareUri;
        try {
            File dir = new File(getContext().getCacheDir(), "exports");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("cache");
            purgeOldExports(dir);
            File file = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            shareUri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Enregistrement impossible", "unavailable");
            return;
        }
        final boolean saved = saveToDownloads(name, mime, bytes);
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType(mime);
        send.putExtra(Intent.EXTRA_STREAM, shareUri);
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        final Intent chooser = Intent.createChooser(send, name);
        host.runOnUiThread(() -> {
            JSObject ret = new JSObject();
            ret.put("saved", saved);
            try {
                host.startActivity(chooser);
                call.resolve(ret);
            } catch (RuntimeException e) {
                if (saved) call.resolve(ret);
                else call.reject("Aucune application pour ouvrir le fichier", "unavailable");
            }
        });
    }

    /**
     * Impression Android de la page (« Enregistrer au format PDF ») : window.print()
     * ne fait rien dans une WebView. Le PDF « classique » d'Al Qalam prépare une
     * vue dédiée à l'impression (feuille @media print) que ce chemin imprime.
     */
    @PluginMethod
    public void printPage(PluginCall call) {
        String title = ExportFiles.safeName(call.getString("title"), "ASRAR PRO");
        Activity host = getActivity();
        if (host == null || host.isFinishing() || getBridge() == null || getBridge().getWebView() == null) {
            call.reject("Impression indisponible", "unavailable");
            return;
        }
        host.runOnUiThread(() -> {
            try {
                PrintManager manager = (PrintManager) host.getSystemService(Context.PRINT_SERVICE);
                PrintDocumentAdapter adapter = getBridge().getWebView().createPrintDocumentAdapter(title);
                manager.print(title, adapter, null);
                call.resolve();
            } catch (RuntimeException e) {
                call.reject("Impression indisponible", "unavailable");
            }
        });
    }

    // ── Fichiers des discussions (lib/asrarChat/mediaStore.js) ─────────────
    // Dossier « Asrar Pro » de l'application dans Android/media (voir
    // ChatMediaFiles). Méthodes absentes des APK antérieurs : le site retombe
    // alors sur le cache du navigateur.

    private File mediaBase() {
        File[] dirs = getContext().getExternalMediaDirs();
        if (dirs != null) {
            for (File dir : dirs) if (dir != null) return dir;
        }
        return getContext().getExternalFilesDir(null);
    }

    private File mediaTarget(PluginCall call) throws IOException {
        return ChatMediaFiles.target(mediaBase(), call.getString("folder"), call.getString("name"));
    }

    /** { exists, data? (base64) } — data seulement si withData n'est pas false. */
    @PluginMethod
    public void mediaRead(PluginCall call) {
        try {
            File file = mediaTarget(call);
            if (file == null) { call.reject("Fichier invalide", "invalid"); return; }
            JSObject ret = new JSObject();
            boolean exists = file.isFile() && file.length() > 0;
            ret.put("exists", exists);
            if (exists) ret.put("bytes", file.length());
            if (exists && call.getBoolean("withData", true)) {
                try (InputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream((int) file.length())) {
                    byte[] buf = new byte[64 * 1024];
                    for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                    ret.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                }
            }
            call.resolve(ret);
        } catch (IOException | RuntimeException e) {
            call.reject("Lecture impossible", "unavailable");
        }
    }

    @PluginMethod
    public void mediaWrite(PluginCall call) {
        String data = call.getString("data");
        if (data == null || data.isEmpty()) { call.reject("Fichier vide", "invalid"); return; }
        try {
            File file = mediaTarget(call);
            if (file == null) { call.reject("Fichier invalide", "invalid"); return; }
            ChatMediaFiles.write(file, Base64.decode(data, Base64.DEFAULT));
            if (ChatMediaFiles.IMAGES.equals(call.getString("folder"))) {
                // Comme WhatsApp : les images reçues apparaissent dans la galerie.
                MediaScannerConnection.scanFile(getContext(), new String[] { file.getAbsolutePath() }, null, null);
            }
            JSObject ret = new JSObject();
            ret.put("path", file.getAbsolutePath());
            call.resolve(ret);
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Enregistrement impossible", "unavailable");
        }
    }

    @PluginMethod
    public void mediaDelete(PluginCall call) {
        try {
            File file = mediaTarget(call);
            if (file != null && file.exists()) file.delete();
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.resolve();
        }
    }

    /** Ouvre un document enregistré avec l'application adaptée (lecteur PDF…). */
    @PluginMethod
    public void mediaOpen(PluginCall call) {
        Activity host = getActivity();
        String mime = call.getString("mimeType", "application/octet-stream");
        try {
            File file = mediaTarget(call);
            if (file == null || !file.isFile() || host == null || host.isFinishing()) {
                call.reject("Fichier introuvable", "missing");
                return;
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent view = new Intent(Intent.ACTION_VIEW);
            view.setDataAndType(uri, mime);
            view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            final Intent chooser = Intent.createChooser(view, file.getName());
            host.runOnUiThread(() -> {
                try {
                    host.startActivity(chooser);
                    call.resolve();
                } catch (RuntimeException e) {
                    call.reject("Aucune application pour ouvrir ce fichier", "unavailable");
                }
            });
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Ouverture impossible", "unavailable");
        }
    }

    // Android 10+ : écriture dans Téléchargements sans permission (MediaStore).
    private boolean saveToDownloads(String name, String mime, byte[] bytes) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false;
        try {
            ContentResolver resolver = getContext().getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/ASRAR PRO");
            Uri item = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (item == null) return false;
            try (OutputStream out = resolver.openOutputStream(item)) {
                if (out == null) return false;
                out.write(bytes);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    // Les copies de partage restent dans le cache ; on supprime celles de plus d'un jour.
    private static void purgeOldExports(File dir) {
        File[] files = dir.listFiles();
        if (files == null) return;
        long limit = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
        for (File file : files) {
            if (file.isFile() && file.lastModified() < limit) file.delete();
        }
    }
}
