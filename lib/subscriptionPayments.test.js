import { describe, it, expect } from 'vitest';
import { subscriptionWaveUrl } from './subscriptionPayments';

describe('Liens Wave des abonnements sans publicités', () => {
  it.each([['sub_3m', '15150'], ['sub_6m', '25250'], ['sub_1y', '45450'], ['boutique_1m', '5050']])('ouvre le lien marchand exact pour %s', (plan, amount) => {
    expect(subscriptionWaveUrl(plan)).toBe('https://pay.wave.com/m/M_sn_6W-tuxFYYkZa/c/sn/?amount=' + amount);
  });
  it.each(['sub_fake', 'boutique_3m', '', null, undefined, '__proto__'])('refuse une formule inconnue : %s', (id) => {
    expect(() => subscriptionWaveUrl(id)).toThrow('Formule');
  });
});

describe('Lien Wave de contribution libre', () => {
  it('ouvre le lien marchand sans montant imposé', async () => {
    const { supportWaveUrl } = await import('./subscriptionPayments');
    expect(supportWaveUrl()).toBe('https://pay.wave.com/m/M_sn_6W-tuxFYYkZa/c/sn/');
    expect(new URL(supportWaveUrl()).searchParams.has('amount')).toBe(false);
  });
});
