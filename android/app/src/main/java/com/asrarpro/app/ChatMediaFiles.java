package com.asrarpro.app;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;

/**
 * Fichiers des discussions Asrar Chat enregistrés sur le téléphone, comme
 * WhatsApp : Android/media/com.Asrar/Asrar Pro/{Asrar Pro Audio, Asrar Pro
 * Images, Asrar Pro Documents}. Dossier propre à l'application : aucune
 * permission de stockage, visible dans le gestionnaire de fichiers ; les images
 * apparaissent dans la galerie, les vocaux non (.nomedia). Supprimé par Android
 * à la désinstallation.
 *
 * Logique pure (sans Context) pour être testée en JVM — AsrarNativePlugin
 * fournit le dossier racine et fait les appels Android.
 */
final class ChatMediaFiles {
    static final String ROOT = "Asrar Pro";
    static final String AUDIO = "Asrar Pro Audio";
    static final String IMAGES = "Asrar Pro Images";
    static final String DOCUMENTS = "Asrar Pro Documents";
    static final List<String> FOLDERS = Arrays.asList(AUDIO, IMAGES, DOCUMENTS);
    private static final int MAX_NAME = 120;

    private ChatMediaFiles() {}

    /** Dossier autorisé, sinon null (jamais de chemin fourni librement par le site). */
    static String folder(String raw) {
        return raw != null && FOLDERS.contains(raw) ? raw : null;
    }

    /** Nom de fichier sûr : lettres, chiffres, « . », « - », « _ » ; jamais caché ni remontant. */
    static String fileName(String raw) {
        if (raw == null) return null;
        String name = raw.replaceAll("[^A-Za-z0-9._-]+", "_").replaceAll("^\\.+", "");
        if (name.isEmpty() || name.length() > MAX_NAME) return null;
        return name;
    }

    /** Fichier ciblé (dossier créé au besoin), ou null si la demande est invalide. */
    static File target(File base, String rawFolder, String rawName) throws IOException {
        String folder = folder(rawFolder);
        String name = fileName(rawName);
        if (base == null || folder == null || name == null) return null;
        File dir = new File(new File(base, ROOT), folder);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("dossier");
        if (AUDIO.equals(folder)) {
            // Les vocaux ne doivent pas encombrer les lecteurs de musique / la galerie.
            File marker = new File(dir, ".nomedia");
            if (!marker.exists()) marker.createNewFile();
        }
        return new File(dir, name);
    }

    /** Écriture atomique : un fichier interrompu n'est jamais pris pour complet. */
    static void write(File file, byte[] bytes) throws IOException {
        File tmp = new File(file.getParentFile(), file.getName() + ".part");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(bytes);
            out.getFD().sync();
        }
        if (file.exists() && !file.delete()) {
            tmp.delete();
            throw new IOException("remplacement");
        }
        if (!tmp.renameTo(file)) {
            tmp.delete();
            throw new IOException("renommage");
        }
    }
}
