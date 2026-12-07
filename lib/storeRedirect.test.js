import { describe, it, expect } from 'vitest';
import { isAndroidBrowser, openAppIntent, PLAY_STORE_URL } from './storeRedirect';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/129.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/129.0 Safari/537.36';

describe('isAndroidBrowser', () => {
  it('navigateur Android : lien facultatif vers l’application', () => {
    expect(isAndroidBrowser({ ua: ANDROID })).toBe(true);
  });
  it('application Android, iPhone et ordinateur : pas de lien', () => {
    expect(isAndroidBrowser({ native: true, ua: ANDROID })).toBe(false);
    expect(isAndroidBrowser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })).toBe(false);
    expect(isAndroidBrowser({ ua: DESKTOP })).toBe(false);
  });
});

describe('openAppIntent', () => {
  it('ouvre l’application ou, à défaut, Google Play', () => {
    expect(openAppIntent()).toContain(encodeURIComponent(PLAY_STORE_URL));
    expect(openAppIntent()).toContain('package=com.Asrar');
  });
});
