import { describe, it, expect } from 'vitest';
import { browserUrl, apexUrl, apkCheckIntent, currentStep, isAndroidUa, playStoreUninstallIntent } from './pwaMigration';

describe('Passage de l’APK à l’application Web', () => {
  it('ouvre la page d’installation dans le navigateur, hors des liens https de l’APK', () => {
    expect(browserUrl()).toBe('http://www.asrarpro.com/decouvrir/installer?depuis=apk');
    expect(apexUrl()).toBe('https://asrarpro.com/decouvrir/installer?depuis=apk');
  });
  it('vérifie la désinstallation par l’intent de l’APK avec repli sur la page', () => {
    expect(apkCheckIntent('https://www.asrarpro.com/decouvrir/installer?apk=supprimee'))
      .toBe('intent://open#Intent;scheme=asrarpro;package=com.Asrar;S.browser_fallback_url=https%3A%2F%2Fwww.asrarpro.com%2Fdecouvrir%2Finstaller%3Fapk%3Dsupprimee;end');
  });
  it('ouvre la fiche Play Store (bouton Désinstaller) dans l’application Play Store', () => {
    expect(playStoreUninstallIntent()).toBe('intent://details?id=com.Asrar#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.Asrar;end');
  });
  it('enchaîne installer → désinstaller → confirmé', () => {
    expect(currentStep({ installed: false, apkRemoved: false, android: true })).toBe(1);
    expect(currentStep({ installed: true, apkRemoved: false, android: true })).toBe(2);
    expect(currentStep({ installed: true, apkRemoved: true, android: true })).toBe(3);
    expect(currentStep({ installed: true, apkRemoved: false, android: false })).toBe(3);
  });
  it('reconnaît Android', () => {
    expect(isAndroidUa('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe(true);
    expect(isAndroidUa('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')).toBe(false);
  });
});
