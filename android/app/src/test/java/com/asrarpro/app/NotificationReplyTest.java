package com.asrarpro.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

public class NotificationReplyTest {
    @Test
    public void corpsJsonEchappe() {
        assertEquals("{\"token\":\"a.b\",\"text\":\"Salam \\\"ami\\\"\\n\\\\ ok \\u0001\"}",
            NotificationReply.requestBody("a.b", "Salam \"ami\"\n\\ ok \u0001"));
        assertEquals("{\"token\":\"\",\"text\":\"é ✓\"}", NotificationReply.requestBody(null, "é ✓"));
    }

    @Test
    public void lienInterneSeulement() {
        assertEquals("https://www.asrarpro.com/asrar-chat?c=x", NotificationReply.safeUrl("/asrar-chat?c=x"));
        assertEquals("https://www.asrarpro.com/", NotificationReply.safeUrl("https://evil.example/"));
        assertEquals("https://www.asrarpro.com/", NotificationReply.safeUrl("//evil.example/"));
        assertEquals("https://www.asrarpro.com/", NotificationReply.safeUrl(null));
    }

    @Test
    public void messageRepondableAvecJetonEtTitre() {
        Map<String, String> data = new HashMap<>();
        assertFalse(NotificationReply.isReplyable(null));
        assertFalse(NotificationReply.isReplyable(data));
        data.put("title", "Nouveau message");
        assertFalse(NotificationReply.isReplyable(data));
        data.put("replyToken", "x.y");
        assertTrue(NotificationReply.isReplyable(data));
    }

    @Test
    public void memeDiscussionMemeNotification() {
        assertEquals(NotificationReply.notificationId("ac:1"), NotificationReply.notificationId("ac:1"));
        assertFalse(NotificationReply.notificationId("ac:1") == NotificationReply.notificationId("ac:2"));
    }

    @Test
    public void erreursLisibles() {
        assertEquals("Vous n’êtes pas membre.", NotificationReply.extractError("{\"error\":\"Vous n\\u2019êtes pas membre.\"}"));
        assertEquals("a\"b", NotificationReply.extractError("{\"ok\":false, \"error\" : \"a\\\"b\"}"));
        assertNull(NotificationReply.extractError("<html>"));
        assertNull(NotificationReply.extractError(null));
        assertEquals("Expirée", NotificationReply.errorFor(401, "Expirée"));
        assertEquals("Trop de réponses, réessayez dans une minute.", NotificationReply.errorFor(429, null));
        assertEquals("Réponse non envoyée. Réessayez.", NotificationReply.errorFor(500, "boom"));
    }
}
