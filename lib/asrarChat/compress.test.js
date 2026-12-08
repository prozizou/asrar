import { describe, it, expect } from 'vitest';
import { fitSize, renamed, compressible, compressImage, IMAGE_MAX_SIDE, VOICE_BITRATE } from './compress';

describe('compression avant envoi', () => {
  it('réduit le plus grand côté en gardant les proportions', () => {
    expect(fitSize(4000, 3000)).toEqual({ w: IMAGE_MAX_SIDE, h: 1536 });
    expect(fitSize(1000, 3000, 1500)).toEqual({ w: 500, h: 1500 });
    expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 });
    expect(fitSize(0, 600)).toBeNull();
  });
  it('renomme avec la nouvelle extension', () => {
    expect(renamed('IMG_2024.HEIC', 'webp')).toBe('IMG_2024.webp');
    expect(renamed('photo', 'jpg')).toBe('photo.jpg');
    expect(renamed('', 'webp')).toBe('image.webp');
  });
  it('ne touche ni aux GIF animés, ni aux SVG, ni aux autres fichiers', async () => {
    expect(compressible({ type: 'image/jpeg' })).toBe(true);
    expect(compressible({ type: 'image/png' })).toBe(true);
    expect(compressible({ type: 'image/gif' })).toBe(false);
    expect(compressible({ type: 'image/svg+xml' })).toBe(false);
    expect(compressible({ type: 'application/pdf' })).toBe(false);
    const gif = new Blob(['GIF89a'], { type: 'image/gif' });
    expect((await compressImage(gif)).file).toBe(gif);
  });
  it('vocaux à débit voix', () => {
    expect(VOICE_BITRATE).toBeLessThanOrEqual(32_000);
  });
});
