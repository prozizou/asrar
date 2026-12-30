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
  });
  it('nomme le fichier joint avec une extension reconnue par le téléphone', () => {
    expect(shareFileName({ media: { kind: 'audio', fmt: 'webm' } })).toBe('Vocal ASRAR PRO.weba');
    expect(shareFileType('Vocal ASRAR PRO.weba')).toBe('audio/webm');
    expect(shareFileName({ media: { kind: 'audio', fmt: 'm4a' } })).toBe('Vocal ASRAR PRO.m4a');
    expect(shareFileName({ media: { kind: 'image', fmt: 'webp' } })).toBe('Photo ASRAR PRO.webp');
    expect(shareFileName({ media: { kind: 'file', name: 'Livre: tome/1.pdf', fmt: 'pdf' } })).toBe('Livre_ tome_1.pdf');
    expect(shareFileName({ media: { kind: 'file', fmt: 'docx' } })).toBe('Document ASRAR PRO.docx');
    expect(shareFileType('a.docx', 'application/x-doc')).toBe('application/x-doc');
  });
});
