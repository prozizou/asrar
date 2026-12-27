const PASSWORD = 'Local-emulator-only-2026!';
// « nophone » : compte sans numéro WhatsApp (écran obligatoire, whatsapp-phone-gate.spec.ts).
// « sharer » : seul compte qui voit la fenêtre « Partagez ASRAR PRO » (referral-nudge.spec.ts).
const roles = ['free', 'basic', 'premium', 'seller', 'admin', 'expired', 'unverified', 'nophone', 'sharer'];
const accounts = Object.fromEntries(roles.map((role) => [role, {
  uid: 'fixture-' + role, email: role + '@asrar.test', password: PASSWORD,
}]));
module.exports = { accounts };
