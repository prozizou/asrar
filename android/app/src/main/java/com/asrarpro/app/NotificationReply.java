package com.asrarpro.app;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * « Répondre » directement depuis la notification d'un message (Asrar-chat,
 * discussion de Zikr collectif). Le serveur envoie ces notifications en
 * message « data » avec un jeton de réponse signé (server/notificationReply.js) ;
 * AsrarMessagingService les affiche ici avec une action de saisie, et
 * NotificationReplyReceiver envoie le texte à /api/notification-reply.
 */
public final class NotificationReply {
    public static final String KEY_TEXT = "asrar_reply_text";
    public static final String EXTRA_TOKEN = "asrar_reply_token";
    public static final String EXTRA_TAG = "asrar_reply_tag";
    public static final String EXTRA_TITLE = "asrar_reply_title";
    public static final String EXTRA_CHANNEL = "asrar_reply_channel";
    public static final String EXTRA_URL = "asrar_reply_url";
    static final String ORIGIN = "https://www.asrarpro.com";
    static final String ENDPOINT = ORIGIN + "/api/notification-reply";
    static final String DEFAULT_CHANNEL = "asrar_chat";

    private NotificationReply() {}

    /** Message « data » porteur d'un jeton de réponse et d'un contenu affichable. */
    public static boolean isReplyable(Map<String, String> data) {
        return data != null && notEmpty(data.get("replyToken")) && notEmpty(data.get("title"));
    }

    /** Identifiant stable par discussion : une nouvelle notification remplace la précédente. */
    public static int notificationId(String tag) {
        return ("asrar:" + (tag == null ? "" : tag)).hashCode();
    }

    /** Lien interne seulement (jamais un autre site). */
    public static String safeUrl(String url) {
        return url != null && url.startsWith("/") && !url.startsWith("//") ? ORIGIN + url : ORIGIN + "/";
    }

    /** Corps JSON de la requête de réponse. */
    public static String requestBody(String token, String text) {
        return "{\"token\":" + quote(token) + ",\"text\":" + quote(text) + "}";
    }

    static String quote(String value) {
        StringBuilder out = new StringBuilder("\"");
        String s = value == null ? "" : value;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': out.append("\\\""); break;
                case '\\': out.append("\\\\"); break;
                case '\n': out.append("\\n"); break;
                case '\r': out.append("\\r"); break;
                case '\t': out.append("\\t"); break;
                default:
                    if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
            }
        }
        return out.append('"').toString();
    }

    /** Affiche (ou remplace) la notification du message, avec l'action « Répondre ». */
    public static void show(Context context, Map<String, String> data) {
        String tag = data.get("tag");
        String title = data.get("title");
        String body = data.get("body") == null ? "" : data.get("body");
        String channel = notEmpty(data.get("channelId")) ? data.get("channelId") : DEFAULT_CHANNEL;
        String url = data.get("url");
        channel = ensureChannel(context, channel);
        NotificationCompat.Builder builder = base(context, channel, title, body, url)
            .addAction(replyAction(context, data.get("replyToken"), tag, title, channel, url))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE);
        notify(context, tag, builder);
    }

    /** Après l'envoi : la notification confirme (ou signale l'échec) sans redemander. */
    public static void showResult(Context context, Intent source, String reply, String error) {
        String tag = source.getStringExtra(EXTRA_TAG);
        String channel = notEmpty(source.getStringExtra(EXTRA_CHANNEL)) ? source.getStringExtra(EXTRA_CHANNEL) : DEFAULT_CHANNEL;
        String title = source.getStringExtra(EXTRA_TITLE);
        String body = error == null ? "Vous : " + reply : error;
        NotificationCompat.Builder builder = base(context, channel, title, body, source.getStringExtra(EXTRA_URL))
            .setOnlyAlertOnce(true)
            .setSilent(true);
        if (error != null) {
            builder.addAction(replyAction(context, source.getStringExtra(EXTRA_TOKEN), tag, title, channel, source.getStringExtra(EXTRA_URL)));
        } else {
            builder.setTimeoutAfter(4000);
        }
        notify(context, tag, builder);
    }

    private static NotificationCompat.Builder base(Context context, String channel, String title, String body, String url) {
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(safeUrl(url)))
            .setPackage(context.getPackageName())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, notificationId(url), open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_stat_asrar)
            .setColor(context.getResources().getColor(R.color.notification_accent, context.getTheme()))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(tap)
            .setAutoCancel(true);
    }

    private static NotificationCompat.Action replyAction(Context context, String token, String tag, String title, String channel, String url) {
        RemoteInput input = new RemoteInput.Builder(KEY_TEXT).setLabel("Votre réponse…").build();
        Intent intent = new Intent(context, NotificationReplyReceiver.class)
            .putExtra(EXTRA_TOKEN, token)
            .putExtra(EXTRA_TAG, tag)
            .putExtra(EXTRA_TITLE, title)
            .putExtra(EXTRA_CHANNEL, channel)
            .putExtra(EXTRA_URL, url);
        // MUTABLE : Android y ajoute le texte saisi (RemoteInput).
        PendingIntent pending = PendingIntent.getBroadcast(context, notificationId(tag), intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
        return new NotificationCompat.Action.Builder(R.drawable.ic_stat_asrar, "Répondre", pending)
            .addRemoteInput(input)
            .setAllowGeneratedReplies(true)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .setShowsUserInterface(false)
            .build();
    }

    private static void notify(Context context, String tag, NotificationCompat.Builder builder) {
        try {
            NotificationManagerCompat.from(context).notify(notificationId(tag), builder.build());
        } catch (SecurityException ignored) {
            // Permission de notification retirée : rien à afficher.
        }
    }

    /** Envoi HTTP (thread de fond). Renvoie null si OK, sinon le message à afficher. */
    public static String send(String token, String text) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(ENDPOINT).openConnection();
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(15000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            byte[] payload = requestBody(token, text).getBytes(StandardCharsets.UTF_8);
            try (OutputStream out = conn.getOutputStream()) { out.write(payload); }
            int status = conn.getResponseCode();
            if (status >= 200 && status < 300) return null;
            return errorFor(status, readError(conn));
        } catch (Exception e) {
            return "Réponse non envoyée (connexion). Réessayez.";
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** Message lisible, d'après le statut (et l'erreur du serveur s'il y en a une). */
    static String errorFor(int status, String serverError) {
        if (notEmpty(serverError) && status >= 400 && status < 500) return serverError;
        if (status == 429) return "Trop de réponses, réessayez dans une minute.";
        return "Réponse non envoyée. Réessayez.";
    }

    private static String readError(HttpURLConnection conn) {
        try (InputStream in = conn.getErrorStream()) {
            if (in == null) return null;
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] chunk = new byte[1024];
            int n;
            while ((n = in.read(chunk)) > 0 && buf.size() < 4096) buf.write(chunk, 0, n);
            return extractError(buf.toString("UTF-8"));
        } catch (Exception e) {
            return null;
        }
    }

    /** Valeur de « error » d'une réponse JSON simple ({ "error": "…" }). */
    static String extractError(String json) {
        if (json == null) return null;
        int key = json.indexOf("\"error\"");
        if (key < 0) return null;
        int start = json.indexOf('"', json.indexOf(':', key) + 1);
        if (start < 0) return null;
        StringBuilder out = new StringBuilder();
        for (int i = start + 1; i < json.length(); i++) {
            char c = json.charAt(i);
            if (c == '\\' && i + 1 < json.length()) {
                char next = json.charAt(++i);
                if (next == 'u' && i + 4 < json.length()) {
                    try { out.append((char) Integer.parseInt(json.substring(i + 1, i + 5), 16)); i += 4; } catch (NumberFormatException e) { return null; }
                } else out.append(next == 'n' ? '\n' : next);
            } else if (c == '"') {
                return out.length() > 200 ? out.substring(0, 200) : out.toString();
            } else out.append(c);
        }
        return null;
    }

    private static boolean notEmpty(String s) {
        return s != null && !s.isEmpty();
    }

    /**
     * Canaux créés par le site (lib/pushChannels.js) ; si celui demandé n'existe
     * pas encore (app jamais ouverte depuis l'installation), repli sur un canal
     * « Asrar-chat » créé ici, pour ne jamais perdre la notification.
     */
    static String ensureChannel(Context context, String channel) {
        if (android.os.Build.VERSION.SDK_INT < 26) return channel;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(channel) != null) return channel;
        if (manager.getNotificationChannel(DEFAULT_CHANNEL) == null) {
            android.app.NotificationChannel fallback = new android.app.NotificationChannel(DEFAULT_CHANNEL, "Asrar-chat", NotificationManager.IMPORTANCE_HIGH);
            fallback.setDescription("Messages de vos discussions, groupes et chaînes.");
            manager.createNotificationChannel(fallback);
        }
        return DEFAULT_CHANNEL;
    }
}
