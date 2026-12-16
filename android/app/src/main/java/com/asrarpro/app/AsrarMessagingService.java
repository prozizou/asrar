package com.asrarpro.app;

import androidx.annotation.NonNull;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;

/**
 * Remplace le service FCM du plugin Capacitor (voir AndroidManifest.xml) en
 * gardant tout son comportement (transmission au site, nouveau jeton). En
 * plus : un message de discussion envoyé en « data » avec un jeton de
 * réponse est affiché ici, avec le bouton « Répondre » (NotificationReply).
 */
public class AsrarMessagingService extends MessagingService {
    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        if (remoteMessage.getNotification() == null && NotificationReply.isReplyable(remoteMessage.getData())) {
            NotificationReply.show(this, remoteMessage.getData());
        }
        super.onMessageReceived(remoteMessage);
    }
}
