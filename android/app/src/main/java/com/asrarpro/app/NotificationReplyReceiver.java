package com.asrarpro.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import androidx.core.app.RemoteInput;

/**
 * Texte saisi dans la notification (« Répondre ») : envoyé au serveur en
 * arrière-plan, sans ouvrir l'application, puis la notification affiche
 * « Vous : … » (ou l'erreur, avec à nouveau « Répondre »).
 */
public class NotificationReplyReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Bundle input = RemoteInput.getResultsFromIntent(intent);
        CharSequence typed = input == null ? null : input.getCharSequence(NotificationReply.KEY_TEXT);
        String text = typed == null ? "" : typed.toString().trim();
        String token = intent.getStringExtra(NotificationReply.EXTRA_TOKEN);
        if (text.isEmpty() || token == null) {
            NotificationReply.showResult(context, intent, text, "Message vide : rien n’a été envoyé.");
            return;
        }
        Context app = context.getApplicationContext();
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                String error = NotificationReply.send(token, text);
                NotificationReply.showResult(app, intent, text, error);
            } finally {
                pending.finish();
            }
        }, "asrar-notification-reply").start();
    }
}
