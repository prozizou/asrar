import { describe, it, expect } from 'vitest';
import { canShareOut, shareKind, shareText, shareFileName, shareFileType } from '../lib/asrarChat/shareMessage';

const URL_ = 'https://www.asrarpro.com/asrar-chat?join=CODE&par=moi';

describe('Partage d’un message hors de l’application', () => {
  it('ne laisse sortir ni sondage, ni publication, ni sticker', () => {
    expect(canShareOut({ text: 'Salam' })).toBe(true);
    expect(canShareOut({ media: { kind: 'audio' } })).toBe(true);
    expect(canShareOut({ poll: {} })).toBe(false);
    expect(canShareOut({ post: { id: 'p' }, text: 'x' })).toBe(false);
    expect(canShareOut({ sticker: 'bismillah' })).toBe(false);
    expect(canShareOut({ deleted: true, text: 'x' })).toBe(false);
  });
  it('compose le texte et le lien selon le contenu', () => {
    expect(shareText({ text: 'Leçon du jour' }, URL_, 'Élèves').full)
      .toBe('Leçon du jour\n\n— Partagé depuis ASRAR PRO\n👉 Rejoignez « Élèves » sur ASRAR PRO : ' + URL_);
    const voice = shareText({ media: { kind: 'audio', fmt: 'webm' } }, 'https://x/s?r=AB');
    expect(voice.body).toBe('🎙️ Message vocal partagé depuis ASRAR PRO');
    expect(voice.full.endsWith('👉 Découvrez ASRAR PRO : https://x/s?r=AB')).toBe(true);
    expect(shareText({ text: 'Belle lumière', media: { kind: 'image' } }, URL_).body).toBe('📷 Photo partagée depuis ASRAR PRO\n« Belle lumière »');
    expect(shareText({ media: { kind: 'file', name: 'Cours.pdf' } }, URL_).body).toBe('📄 « Cours.pdf » partagé depuis ASRAR PRO');
    expect(shareKind({ media: { kind: 'video' } })).toBe('video');
    expect(shareText({ text: 'x' }, 'u', 'ASRAR PRO').full.endsWith('👉 Rejoignez le groupe « ASRAR PRO » : u')).toBe(true);
  });
  it('nomme le fichier joint avec une extension reconnue par le téléphone', () => {
    // Vocaux convertis en MP3, photos WebP en JPEG : lisibles sur WhatsApp, Facebook…
    expect(shareFileName({ media: { kind: 'audio', fmt: 'webm' } })).toBe('Vocal ASRAR PRO.mp3');
    expect(shareFileType('Vocal ASRAR PRO.mp3')).toBe('audio/mpeg');
    expect(shareFileName({ media: { kind: 'audio', fmt: 'm4a' } })).toBe('Vocal ASRAR PRO.mp3');
    expect(shareFileName({ media: { kind: 'image', fmt: 'webp' } })).toBe('Photo ASRAR PRO.jpg');
    expect(shareFileName({ media: { kind: 'image', fmt: 'png' } })).toBe('Photo ASRAR PRO.png');
    expect(shareFileName({ media: { kind: 'file', name: 'Livre: tome/1.pdf', fmt: 'pdf' } })).toBe('Livre_ tome_1.pdf');
    expect(shareFileName({ media: { kind: 'file', fmt: 'docx' } })).toBe('Document ASRAR PRO.docx');
    expect(shareFileType('a.docx', 'application/x-doc')).toBe('application/x-doc');
  });
});

describe('Vocal partagé : conversion en MP3', () => {
  it('convertit les échantillons et produit des trames MP3 valides', async () => {
    const { floatTo16, encodeMp3, needsJpeg } = await import('../lib/asrarChat/shareFile');
    expect([...floatTo16(new Float32Array([0, 1, -1, 2, -2]))]).toEqual([0, 32767, -32768, 32767, -32768]);
    // 2 s de « voix » (sinus 440 Hz) à 22 050 Hz.
    const rate = 22050;
    const pcm = new Float32Array(rate * 2).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / rate));
    const steps = [];
    const frames = await encodeMp3(pcm, rate, { onProgress: (f) => steps.push(f) });
    const bytes = Buffer.concat(frames.map((f) => Buffer.from(f)));
    // Synchronisation de trame MPEG (11 bits à 1) dès le début.
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1] & 0xe0).toBe(0xe0);
    // ~64 kbit/s : environ 16 Ko pour 2 s.
    expect(bytes.length).toBeGreaterThan(10_000);
    expect(bytes.length).toBeLessThan(24_000);
    expect(steps.at(-1)).toBe(1);
    expect(needsJpeg('image/webp')).toBe(true);
    expect(needsJpeg('image/jpeg')).toBe(false);
  });
});
