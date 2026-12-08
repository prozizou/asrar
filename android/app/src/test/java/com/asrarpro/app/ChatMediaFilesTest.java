package com.asrarpro.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.file.Files;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class ChatMediaFilesTest {
    @Rule public TemporaryFolder tmp = new TemporaryFolder();

    @Test
    public void refuseLesDossiersEtNomsDangereux() throws Exception {
        File base = tmp.getRoot();
        assertNull(ChatMediaFiles.target(base, "../../data", "a.webm"));
        assertNull(ChatMediaFiles.target(base, "Asrar Pro Audio", null));
        assertNull(ChatMediaFiles.target(base, "Asrar Pro Audio", "..."));
        File f = ChatMediaFiles.target(base, "Asrar Pro Audio", "../../x/-NQW_ab.webm");
        assertEquals(new File(base, "Asrar Pro/Asrar Pro Audio"), f.getParentFile());
        assertEquals("_.._x_-NQW_ab.webm", f.getName());
    }

    @Test
    public void vocauxCachesDeLaGalerieImagesVisibles() throws Exception {
        File base = tmp.getRoot();
        ChatMediaFiles.target(base, ChatMediaFiles.AUDIO, "a.webm");
        ChatMediaFiles.target(base, ChatMediaFiles.IMAGES, "b.jpg");
        assertTrue(new File(base, "Asrar Pro/Asrar Pro Audio/.nomedia").exists());
        assertFalse(new File(base, "Asrar Pro/Asrar Pro Images/.nomedia").exists());
    }

    @Test
    public void ecritEtRemplaceSansFichierPartiel() throws Exception {
        File f = ChatMediaFiles.target(tmp.getRoot(), ChatMediaFiles.DOCUMENTS, "doc.pdf");
        ChatMediaFiles.write(f, new byte[] { 1, 2, 3 });
        ChatMediaFiles.write(f, new byte[] { 4, 5 });
        assertArrayEquals(new byte[] { 4, 5 }, Files.readAllBytes(f.toPath()));
        assertFalse(new File(f.getParentFile(), "doc.pdf.part").exists());
    }
}
