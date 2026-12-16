const PASSWORD = 'Local-emulator-only-2026!';
// « nophone » : compte sans numéro WhatsApp (écran obligatoire, whatsapp-phone-gate.spec.ts).
const roles = ['free', 'basic', 'premium', 'seller', 'admin', 'expired', 'unverified', 'nophone'];
const accounts = Object.fromEntries(roles.map((role) => [role, {
  uid: 'fixture-' + role, email: role + '@asrar.test', password: PASSWORD,
}]));
module.exports = { accounts };
