// Asrar-chat : messagerie, publications payantes, paiement direct au vendeur,
// droits d'accès et modération (pages/api/asrar-chat.js, server/asrarChat/*).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { database, runtime, invoke } from './support/runtime';
import {
  mentionHandles, mentionParts, activeMention, insertMention,
  normalizeHandle, normalizeWaveLink, normalizeSellerInput, normalizePostInput, normalizeAsset, canTransition,
  commissionOf, orderRef, entitlementActive, dmId,
} from '../lib/asrarChat/logic';

// Scénarios complets (nombreux appels) : délai plus large que les 5 s par défaut.
vi.setConfig({ testTimeout: 30000 });
afterEach(() => vi.unstubAllEnvs());

const U = {
  seller: { uid: 'seller1', email: 'seller@example.test', name: 'Vendeur' },
  buyer: { uid: 'buyer1', email: 'buyer@example.test', name: 'Acheteur' },
  other: { uid: 'other1', email: 'other@example.test', name: 'Autre' },
  admin: { uid: 'admin1', email: 'admin@example.test', name: 'Admin' },
};

// Un gestionnaire chargé par base et par compte (le chargement est coûteux).
const handlers = new WeakMap();
function api(db, user) {
  if (!handlers.has(db)) handlers.set(db, new Map());
  const cache = handlers.get(db);
  if (!cache.has(user.uid)) cache.set(user.uid, load(db, user));
  return cache.get(user.uid);
}
function load(db, user) {
  return runtime(db, { user, stubs: { 'server/access.js': {
    verifyUser: async () => ({ ...user, email_verified: true }),
    isAdmin: async (u) => u.uid === U.admin.uid,
  } } })('pages/api/asrar-chat.js').default;
}
const call = async (db, user, action, body = {}) => invoke(api(db, user), { action, ...body });
const ok = async (db, user, action, body) => {
  const r = await call(db, user, action, body);
  if (r.code !== 200) throw new Error(`${action} → ${r.code} ${JSON.stringify(r.body)}`);
  return r.body;
};

const video = (uid, n = 1) => ({ id: `ac/${uid}/private/video_${n}`, rt: 'video', fmt: 'mp4', bytes: 1000, duration: 90 });
const blurred = (uid) => ({ id: `ac/${uid}/public/apercu_flou`, rt: 'image', fmt: 'jpg' });

async function setup() {
  vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'asrarpro');
  vi.stubEnv('CLOUDINARY_API_KEY', 'key');
  vi.stubEnv('CLOUDINARY_API_SECRET', 'secret');
  const db = database({});
  for (const [handle, u] of [['vendeur', U.seller], ['acheteur', U.buyer], ['autre', U.other], ['moderation_team', U.admin]]) {
    await ok(db, u, 'profile.save', { handle, displayName: u.name, bio: '' });
  }
  await ok(db, U.seller, 'seller.save', { waveLink: 'https://pay.wave.com/m/M_sn_TEST123/c/sn/', pispiAlias: 'vendeur@pispi', whatsapp: '221770000000', acceptTerms: true });
  return db;
}

async function publishVideo(db, price = 1500) {
  return (await ok(db, U.seller, 'post.save', {
    kind: 'video', title: 'Vidéo exclusive', description: 'Cours complet', previewText: 'Les 30 premières secondes', price,
    accessDays: 0, category: 'formations', assets: [video(U.seller.uid)], previewImage: blurred(U.seller.uid), contentText: 'Notes privées du cours',
  })).pid;
}

describe('Règles pures', () => {
  it('pseudonymes', () => {
    expect(normalizeHandle('@Mon_Nom')).toBe('mon_nom');
    expect(normalizeHandle('ab')).toBe('');
    expect(normalizeHandle('admin')).toBe('');
    expect(normalizeHandle('a b c')).toBe('');
  });
  it('lien Wave marchand uniquement', () => {
    expect(normalizeWaveLink('pay.wave.com/m/M_sn_ABC1/c/sn')).toBe('https://pay.wave.com/m/M_sn_ABC1/c/sn/');
    expect(normalizeWaveLink('https://pay.wave.com.evil.example/m/M_sn_ABC1/')).toBe('');
    expect(normalizeWaveLink('https://evil.example/m/x')).toBe('');
    expect(normalizeSellerInput({ acceptTerms: true }).error).toBe('noMethod');
    expect(normalizeSellerInput({ pispiAlias: 'x@y', acceptTerms: false }).error).toBe('terms');
  });
  it('pièces jointes limitées au dossier du compte', () => {
    expect(normalizeAsset(video('u1'), 'u1', 'private')).toBeTruthy();
    expect(normalizeAsset(video('u2'), 'u1', 'private')).toBeNull();
    expect(normalizeAsset({ ...video('u1'), id: 'ac/u1/private/../u2/x' }, 'u1', 'private')).toBeNull();
    expect(normalizeAsset({ ...video('u1'), fmt: 'exe' }, 'u1', 'private')).toBeNull();
    expect(normalizeAsset(video('u1'), 'u1', 'public')).toBeNull();
  });
  it('publication payante : prix borné, média exigé, aperçu exigé', () => {
    const base = { kind: 'video', title: 'Titre', price: 1500, previewText: 'x', assets: [video('u1')] };
    expect(normalizePostInput(base, 'u1').value.price).toBe(1500);
    expect(normalizePostInput({ ...base, price: 50 }, 'u1').error).toBe('price');
    expect(normalizePostInput({ ...base, assets: [] }, 'u1').error).toBe('media');
    expect(normalizePostInput({ ...base, previewText: '', description: '' }, 'u1').error).toBe('preview');
  });
  it('transitions de commande : l’acheteur ne confirme jamais lui-même', () => {
    expect(canTransition('buyer', 'declared', 'paid')).toBe(false);
    expect(canTransition('buyer', 'pending', 'paid')).toBe(false);
    expect(canTransition('seller', 'declared', 'paid')).toBe(true);
    expect(canTransition('admin', 'disputed', 'refunded')).toBe(true);
  });
  it('commission, référence, accès', () => {
    expect(commissionOf(1500, 10)).toBe(150);
    expect(commissionOf(1500, 99)).toBe(750); // plafonnée à 50 %
    expect(orderRef(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toMatch(/^AC-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(entitlementActive({ expiresAt: 0 }, 5)).toBe(true);
    expect(entitlementActive({ expiresAt: 4 }, 5)).toBe(false);
    expect(entitlementActive({ expiresAt: 0, revoked: true }, 5)).toBe(false);
    expect(dmId('b', 'a')).toBe(dmId('a', 'b'));
  });
});

describe('Scénario : vidéo exclusive à 1 500 FCFA', () => {
  it('reste verrouillée jusqu’à la confirmation du vendeur, puis s’ouvre pour le seul acheteur', async () => {
    const db = await setup();
    await ok(db, U.admin, 'admin.commission', { rate: 10 });
    const ch = (await ok(db, U.seller, 'conv.create', { type: 'channel', title: 'Chaîne du vendeur', visibility: 'public' })).id;
    const pid = await publishVideo(db);
    await ok(db, U.seller, 'msg.send', { cid: ch, postId: pid });
    await ok(db, U.buyer, 'conv.join', { cid: ch });

    // 2. L'abonné voit l'aperçu flouté, la description et le prix — pas le contenu.
    const feed = await ok(db, U.buyer, 'msg.list', { cid: ch });
    const card = feed.messages[0].post;
    expect(card).toMatchObject({ title: 'Vidéo exclusive', price: 1500, unlocked: false });
    expect(card.previewImage).toContain('/ac/seller1/public/');
    const locked = await ok(db, U.buyer, 'post.open', { pid });
    expect(locked.content).toBeUndefined();
    expect(JSON.stringify(locked)).not.toContain('video_1');
    expect(JSON.stringify(locked)).not.toContain('Notes privées');
    expect(locked.paymentMethods).toEqual(['wave', 'pispi', 'whatsapp']);

    // 3-4. Déverrouiller → Wave : lien du vendeur avec le montant prérempli.
    const created = await ok(db, U.buyer, 'order.create', { pid, method: 'wave' });
    expect(created.order).toMatchObject({ status: 'pending', amount: 1500 });
    expect(created.pay.waveUrl).toBe('https://pay.wave.com/m/M_sn_TEST123/c/sn/?amount=1500');
    expect(created.pay.ref).toMatch(/^AC-/);
    // Pas de doublon : la même commande est reprise.
    expect((await ok(db, U.buyer, 'order.create', { pid, method: 'wave' })).order.id).toBe(created.order.id);
    const oid = created.order.id;
    // Le vendeur est prévenu dès la commande (une seule fois), pour vérifier
    // la réception et confirmer lui-même — l'acheteur n'a plus de « J'ai payé ».
    const sellerNotifs = Object.values(db.read('notification_jobs') || {}).map((j) => j.notification || {}).filter((n) => n.title === 'Nouvelle commande');
    expect(sellerNotifs).toHaveLength(1);
    expect(sellerNotifs[0].body).toContain(created.pay.ref);

    // L'acheteur ne peut pas se confirmer lui-même, même après déclaration.
    expect((await call(db, U.buyer, 'order.confirm', { oid, checked: true })).code).toBe(409);
    await ok(db, U.buyer, 'order.declare', { oid, paymentRef: 'TX-123456' });
    expect((await call(db, U.buyer, 'order.confirm', { oid, checked: true })).code).toBe(409);
    expect((await ok(db, U.buyer, 'post.open', { pid })).content).toBeUndefined();
    // Un tiers ne peut ni voir ni confirmer la commande.
    expect((await call(db, U.other, 'order.confirm', { oid, checked: true })).code).toBe(403);
    expect((await call(db, U.other, 'order.get', { oid })).code).toBe(403);

    // 5. Le vendeur vérifie son relevé puis confirme.
    expect((await call(db, U.seller, 'order.confirm', { oid })).code).toBe(400); // case « vérifié » obligatoire
    await ok(db, U.seller, 'order.confirm', { oid, checked: true });
    // Double confirmation : refusée, une seule vente comptée.
    expect((await call(db, U.seller, 'order.confirm', { oid, checked: true })).code).toBe(409);

    // 6. Accessible uniquement à cet acheteur, par lien signé temporaire.
    const opened = await ok(db, U.buyer, 'post.open', { pid });
    expect(opened.content.text).toBe('Notes privées du cours');
    const url = new URL(opened.content.assets[0].url);
    expect(url.hostname).toBe('api.cloudinary.com');
    expect(url.searchParams.get('type')).toBe('private');
    expect(Number(url.searchParams.get('expires_at'))).toBeGreaterThan(Date.now() / 1000);
    expect(url.searchParams.get('signature')).toMatch(/^[0-9a-f]{40}$/);
    expect((await ok(db, U.other, 'post.open', { pid })).content).toBeUndefined();
    expect((await ok(db, U.buyer, 'library')).items.map((x) => x.id)).toEqual([pid]);

    // 7. Vente enregistrée, revenus du vendeur actualisés (commission 10 %).
    const sales = await ok(db, U.seller, 'order.sales');
    expect(sales.summary).toMatchObject({ gross: 1500, salesCount: 1, commissionDue: 150, net: 1350 });
    expect(db.read(`ac_posts/${pid}/stats/sales`)).toBe(1);
    const overview = await ok(db, U.admin, 'admin.overview');
    expect(overview.stats).toMatchObject({ sales: 1, volume: 1500, commission: 150 });

    // Notifications : vendeur (paiement à vérifier) puis acheteur (déverrouillé).
    const jobs = JSON.stringify(db.read('notification_jobs'));
    expect(jobs).toContain('Paiement à vérifier');
    expect(jobs).toContain('Contenu déverrouillé');

    // Remboursement : l'accès est retiré.
    await ok(db, U.seller, 'order.refund', { oid, note: 'Remboursé par Wave' });
    expect((await ok(db, U.buyer, 'post.open', { pid })).content).toBeUndefined();
    expect((await ok(db, U.buyer, 'library')).items).toHaveLength(0);
  });

  it('sans lien Wave Business : redirection WhatsApp par le numéro Wave du vendeur', async () => {
    const db = await setup();
    await ok(db, U.seller, 'seller.save', { wavePhone: '221781234567', acceptTerms: true });
    const pid = await publishVideo(db);
    const opened = await ok(db, U.buyer, 'post.open', { pid });
    expect(opened.paymentMethods).toEqual(['wave', 'whatsapp']);
    expect(opened.paymentInfo).toEqual({ waveDirect: false, whatsapp: true });
    const { pay } = await ok(db, U.buyer, 'order.create', { pid, method: 'wave' });
    expect(pay.waveUrl).toBe('');
    const wa = new URL(pay.whatsappUrl);
    expect(wa.searchParams.get('phone')).toBe('221781234567');
    expect(wa.searchParams.get('text')).toContain('payer par Wave');
    expect(wa.searchParams.get('text')).toContain(pay.ref);
    // Toujours verrouillé tant que le vendeur n'a pas confirmé.
    expect((await ok(db, U.buyer, 'post.open', { pid })).content).toBeUndefined();
  });

  it('avec lien Wave Business : paiement direct et contact WhatsApp proposés', async () => {
    const db = await setup();
    const pid = await publishVideo(db);
    expect((await ok(db, U.buyer, 'post.open', { pid })).paymentInfo).toEqual({ waveDirect: true, whatsapp: true });
    const { pay } = await ok(db, U.buyer, 'order.create', { pid, method: 'pispi' });
    expect(pay.pispiAlias).toBe('vendeur@pispi');
    expect(new URL(pay.whatsappUrl).searchParams.get('text')).toContain('PI-SPI');
  });

  it('signale une référence de transaction déjà utilisée chez ce vendeur', async () => {
    const db = await setup();
    const p1 = await publishVideo(db);
    const p2 = await publishVideo(db, 2000);
    const o1 = (await ok(db, U.buyer, 'order.create', { pid: p1, method: 'pispi' })).order.id;
    await ok(db, U.buyer, 'order.declare', { oid: o1, paymentRef: 'TX-SAME' });
    const o2 = (await ok(db, U.other, 'order.create', { pid: p2, method: 'pispi' })).order.id;
    await ok(db, U.other, 'order.declare', { oid: o2, paymentRef: 'tx-same' });
    const sales = await ok(db, U.seller, 'order.sales');
    expect(sales.orders.find((o) => o.id === o2).refReused).toBe(true);
    expect(sales.orders.find((o) => o.id === o1).refReused).toBe(false);
  });

  it('litige tranché par l’administration', async () => {
    const db = await setup();
    const pid = await publishVideo(db);
    const oid = (await ok(db, U.buyer, 'order.create', { pid, method: 'wave' })).order.id;
    await ok(db, U.buyer, 'order.declare', { oid, paymentRef: 'TX-999999' });
    await ok(db, U.seller, 'order.reject', { oid, note: 'Rien reçu' });
    await ok(db, U.buyer, 'order.dispute', { oid, note: 'J’ai payé, voici le reçu Wave du 12/11.' });
    expect((await ok(db, U.admin, 'admin.orders', { status: 'disputed' })).orders).toHaveLength(1);
    expect((await call(db, U.seller, 'order.resolve', { oid, decision: 'paid' })).code).toBe(403);
    await ok(db, U.admin, 'order.resolve', { oid, decision: 'paid' });
    expect((await ok(db, U.buyer, 'post.open', { pid })).content).toBeTruthy();
    expect(JSON.stringify(db.read('ac_audit'))).toContain('order.paid');
  });

  it('vente réservée aux vendeurs configurés ; publication gratuite ouverte à tous', async () => {
    const db = await setup();
    const paid = await call(db, U.buyer, 'post.save', { kind: 'text', title: 'Article', price: 500, previewText: 'x', contentText: 'y' });
    expect(paid.code).toBe(409);
    const free = await ok(db, U.buyer, 'post.save', { kind: 'text', title: 'Article libre', price: 0, contentText: 'Contenu gratuit' });
    expect((await ok(db, U.other, 'post.open', { pid: free.pid })).content.text).toBe('Contenu gratuit');
    // Fichier d'un autre compte refusé.
    const stolen = await call(db, U.seller, 'post.save', { kind: 'video', title: 'Volé', price: 1000, previewText: 'x', assets: [video(U.buyer.uid)] });
    expect(stolen.code).toBe(400);
  });
});

describe('Messagerie', () => {
  it('discussion privée : lecture réservée aux participants, blocage respecté', async () => {
    const db = await setup();
    const cid = (await ok(db, U.buyer, 'conv.dm', { handle: 'vendeur' })).id;
    await ok(db, U.buyer, 'msg.send', { cid, text: 'Bonjour, une question sur la vidéo' });
    const seen = await ok(db, U.seller, 'msg.list', { cid });
    expect(seen.messages[0].text).toBe('Bonjour, une question sur la vidéo');
    expect((await call(db, U.other, 'msg.list', { cid })).code).toBe(403);
    expect((await call(db, U.other, 'msg.send', { cid, text: 'intrus' })).code).toBe(403);
    const list = await ok(db, U.seller, 'conv.list');
    expect(list.convs[0]).toMatchObject({ id: cid, type: 'dm', unread: 1, title: 'Acheteur' });
    // Notification push au destinataire.
    expect(JSON.stringify(db.read('notification_jobs'))).toContain('Bonjour, une question');
    await ok(db, U.seller, 'block.set', { uid: U.buyer.uid, blocked: true });
    expect((await call(db, U.buyer, 'msg.send', { cid, text: 'encore' })).code).toBe(403);
  });

  it('chaîne : seuls les administrateurs publient ; les abonnés réagissent', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'channel', title: 'Annonces', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    expect((await call(db, U.buyer, 'msg.send', { cid, text: 'spam' })).code).toBe(403);
    const mid = (await ok(db, U.seller, 'msg.send', { cid, text: 'Nouvelle formation' })).id;
    await ok(db, U.buyer, 'msg.react', { cid, mid, emoji: '❤️' });
    expect((await call(db, U.buyer, 'msg.react', { cid, mid, emoji: '<script>' })).code).toBe(400);
    expect((await call(db, U.buyer, 'msg.edit', { cid, mid, text: 'piraté' })).code).toBe(403);
    expect((await call(db, U.buyer, 'conv.members', { cid })).code).toBe(403);
    // Un non-membre peut lire une chaîne publique sans y publier.
    expect((await ok(db, U.other, 'msg.list', { cid })).messages).toHaveLength(1);
  });

  it('groupe privé : accès par lien d’invitation seulement', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Élèves', visibility: 'private' })).id;
    expect((await call(db, U.buyer, 'conv.join', { cid })).code).toBe(403);
    expect((await call(db, U.buyer, 'msg.list', { cid })).code).toBe(403);
    const { conv } = await ok(db, U.seller, 'conv.get', { cid });
    await ok(db, U.buyer, 'conv.join', { inviteCode: conv.inviteCode });
    const mid = (await ok(db, U.buyer, 'msg.send', { cid, text: 'Merci' })).id;
    // Modération : l'admin du groupe supprime, puis retire le membre.
    await ok(db, U.seller, 'msg.delete', { cid, mid });
    expect((await ok(db, U.seller, 'msg.list', { cid })).messages[0].deleted).toBe(true);
    await ok(db, U.seller, 'conv.remove', { cid, uid: U.buyer.uid, ban: true });
    expect((await call(db, U.buyer, 'conv.join', { inviteCode: conv.inviteCode })).code).toBe(403);
  });

  it('groupe privé avec approbation : le lien envoie une demande, un administrateur accepte ou refuse', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Cercle', visibility: 'private', approval: true })).id;
    const { conv } = await ok(db, U.seller, 'conv.get', { cid });
    expect(conv).toMatchObject({ approval: true, pendingRequests: 0 });
    // Demande : pas encore membre, rien de lisible.
    expect(await ok(db, U.buyer, 'conv.join', { inviteCode: conv.inviteCode, ref: 'vendeur' })).toEqual({ id: cid, pending: true });
    expect(await ok(db, U.buyer, 'conv.join', { inviteCode: conv.inviteCode })).toEqual({ id: cid, pending: true });
    expect((await call(db, U.buyer, 'msg.list', { cid })).code).toBe(403);
    await ok(db, U.other, 'conv.join', { inviteCode: conv.inviteCode });
    expect((await ok(db, U.seller, 'conv.get', { cid })).conv.pendingRequests).toBe(2);
    // Liste réservée aux administrateurs ; profils publics, jamais d'e-mail.
    expect((await call(db, U.buyer, 'conv.requests', { cid })).code).toBe(403);
    const { requests } = await ok(db, U.seller, 'conv.requests', { cid });
    expect(requests.map((r) => r.handle).sort()).toEqual(['acheteur', 'autre']);
    expect(JSON.stringify(requests)).not.toMatch(/@/);
    // Accepter : membre, demande effacée.
    await ok(db, U.seller, 'conv.decide', { cid, uid: U.buyer.uid, approve: true });
    await ok(db, U.buyer, 'msg.send', { cid, text: 'Salam' });
    expect((await ok(db, U.seller, 'conv.get', { cid })).conv).toMatchObject({ membersCount: 2, pendingRequests: 1 });
    // Un membre ordinaire ne décide pas.
    expect((await call(db, U.buyer, 'conv.decide', { cid, uid: U.other.uid, approve: true })).code).toBe(403);
    // Refuser : pas membre, demande effacée (peut redemander).
    await ok(db, U.seller, 'conv.decide', { cid, uid: U.other.uid, approve: false });
    expect((await call(db, U.other, 'msg.list', { cid })).code).toBe(403);
    expect((await ok(db, U.seller, 'conv.requests', { cid })).requests).toEqual([]);
    expect((await call(db, U.seller, 'conv.decide', { cid, uid: U.other.uid, approve: true })).code).toBe(404);
    // Approbation désactivée : le lien fait de nouveau entrer directement.
    await ok(db, U.seller, 'conv.update', { cid, title: 'Cercle', about: '', visibility: 'private', approval: false });
    expect(await ok(db, U.other, 'conv.join', { inviteCode: conv.inviteCode })).toEqual({ id: cid });
  });

  it('bandeau de parrainage : groupes partageables, code privé réservé aux administrateurs', async () => {
    const db = await setup();
    const pub = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Public', visibility: 'public' })).id;
    const priv = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Privé', visibility: 'private' })).id;
    const { conv } = await ok(db, U.seller, 'conv.get', { cid: priv });
    await ok(db, U.buyer, 'conv.join', { cid: pub });
    await ok(db, U.buyer, 'conv.join', { inviteCode: conv.inviteCode });
    const owner = await ok(db, U.seller, 'invites.mine');
    expect(owner.ref).toBe('vendeur');
    expect(owner.groups.map((g) => g.title).sort()).toEqual(['Privé', 'Public']);
    expect(owner.reward).toMatchObject({ every: 100, toNext: 100 });
    // Simple membre : seulement le groupe public (le code du privé reste caché).
    const member = await ok(db, U.buyer, 'invites.mine');
    expect(member.groups.map((g) => [g.title, g.inviteCode.length > 0])).toEqual([['Public', true]]);
    expect(JSON.stringify(member)).not.toContain(conv.inviteCode);
    expect((await ok(db, U.other, 'invites.mine')).groups).toEqual([]);
  });

  it('notifications de groupe : chaque message notifié, titre avec le nombre de messages', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Élèves', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    const jobs = () => Object.values(db.read('notification_jobs') || {})
      .filter((j) => j.notification?.type === 'asrar_chat').sort((a, b) => a.createdAt - b.createdAt).map((j) => j.notification);
    await ok(db, U.seller, 'msg.send', { cid, text: 'Premier' });
    // Livraison directe : une tâche par destinataire, prête tout de suite.
    const [job] = Object.values(db.read('notification_jobs') || {});
    expect(job).toMatchObject({ kind: 'delivery', uid: U.buyer.uid, status: 'queued', audienceType: 'users' });
    await ok(db, U.seller, 'msg.send', { cid, text: 'Deuxième' });
    await ok(db, U.seller, 'msg.send', { cid, text: 'Troisième' });
    // Plus de délai entre deux notifications : chaque message part.
    expect(jobs()).toHaveLength(3);
    expect(jobs()[0]).toMatchObject({ title: 'Élèves', body: 'Vendeur : Premier' });
    expect(jobs()[0].inApp).toBeUndefined();
    expect(jobs()[1]).toMatchObject({ title: 'Élèves (2 nouveaux messages)', inApp: false, whatsapp: false });
    expect(jobs()[2]).toMatchObject({ title: 'Élèves (3 nouveaux messages)', body: 'Vendeur : Troisième', inApp: false, whatsapp: false });
    // Groupe coupé : plus de push.
    await ok(db, U.buyer, 'conv.mute', { cid, muted: true });
    await ok(db, U.seller, 'msg.send', { cid, text: 'Quatrième' });
    expect(jobs()).toHaveLength(3);
  });

  it('mentions @pseudo : membres cités enregistrés et notifiés, même en sourdine', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Élèves', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    await ok(db, U.other, 'conv.join', { cid });
    // Liste proposée après « @ » : les autres membres, jamais soi-même.
    const { members } = await ok(db, U.seller, 'conv.mentionables', { cid });
    expect(members.map((p) => p.handle).sort()).toEqual(['acheteur', 'autre']);
    await ok(db, U.buyer, 'conv.mute', { cid, muted: true });
    const jobs = () => Object.values(db.read('notification_jobs') || {}).map((j) => ({ uid: j.uid, ...j.notification })).filter((n) => n.type === 'asrar_chat');
    // @Acheteur (casse libre) membre ; @moderation_team non membre ; @vendeur = l'auteur ; @inconnu.
    const { id: mid } = await ok(db, U.seller, 'msg.send', { cid, text: 'Wlksalam @Acheteur, @moderation_team @vendeur @inconnu et vendeur@mail.com' });
    expect(db.read(`ac_messages/${cid}/${mid}/mentions`)).toEqual({ acheteur: U.buyer.uid });
    const mention = jobs().filter((n) => n.title === 'Vendeur vous a mentionné');
    expect(mention).toHaveLength(1);
    expect(mention[0]).toMatchObject({ uid: U.buyer.uid, body: 'Élèves : Wlksalam @Acheteur, @moderation_team @vendeur @inconnu et vendeur@mail.com' });
    // Les autres membres reçoivent la notification habituelle, pas de doublon pour la personne citée.
    expect(jobs().filter((n) => n.uid === U.other.uid).map((n) => n.title)).toEqual(['Élèves']);
    expect(jobs().filter((n) => n.uid === U.buyer.uid)).toHaveLength(1);
    // Message renvoyé avec ses mentions ; modification : mentions recalculées.
    const list = await ok(db, U.other, 'msg.list', { cid });
    expect(list.messages.find((m) => m.id === mid).mentions).toEqual({ acheteur: U.buyer.uid });
    await ok(db, U.seller, 'msg.edit', { cid, mid, text: 'Merci @autre' });
    expect(db.read(`ac_messages/${cid}/${mid}/mentions`)).toEqual({ autre: U.other.uid });
    await ok(db, U.seller, 'msg.edit', { cid, mid, text: 'Merci à tous' });
    expect(db.read(`ac_messages/${cid}/${mid}/mentions`)).toBeNull();
    // Discussion privée : pas de mentions.
    const dm = (await ok(db, U.seller, 'conv.dm', { handle: 'acheteur' })).id;
    const r = await ok(db, U.seller, 'msg.send', { cid: dm, text: 'Salut @acheteur' });
    expect(db.read(`ac_messages/${dm}/${r.id}/mentions`)).toBeNull();
    expect((await ok(db, U.seller, 'conv.mentionables', { cid: dm })).members).toEqual([]);
  });

  it('bip dans l’application : signal aux destinataires, groupes coupés seulement si mentionné', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Élèves', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    await ok(db, U.other, 'conv.join', { cid });
    await ok(db, U.other, 'conv.mute', { cid, muted: true });
    const ring = (u) => db.read(`ac_inbox_signals/${u.uid}`)?.ring || null;
    const { id: m1 } = await ok(db, U.seller, 'msg.send', { cid, text: 'Bonsoir' });
    expect(ring(U.buyer)).toEqual({ cid, mid: m1 });
    expect(ring(U.other)).toBeNull(); // groupe coupé
    expect(ring(U.seller)).toBeNull(); // jamais l'auteur
    expect(db.read(`ac_inbox_signals/${U.other.uid}`)).toMatchObject({ at: expect.any(Number) }); // la liste se rafraîchit quand même
    const { id: m2 } = await ok(db, U.seller, 'msg.send', { cid, text: 'Une question pour @autre' });
    expect(ring(U.other)).toEqual({ cid, mid: m2, mention: true });
    expect(ring(U.buyer)).toEqual({ cid, mid: m2 });
  });

  it('mentions : repérage, découpage et saisie', () => {
    expect(mentionHandles('@Ali salut @bob_2, mail a@b.com @ab @ali')).toEqual(['ali', 'bob_2']);
    expect(mentionParts('Merci @Ali !', { ali: 'u1' })).toEqual([{ text: 'Merci ' }, { text: '@Ali', uid: 'u1', handle: 'ali' }, { text: ' !' }]);
    expect(mentionParts('Merci @bob', { ali: 'u1' })).toEqual([{ text: 'Merci @bob' }]);
    expect(activeMention('Wlksalam @ama', 13)).toEqual({ start: 9, query: 'ama' });
    expect(activeMention('Wlksalam @', 10)).toEqual({ start: 9, query: '' });
    expect(activeMention('mail a@b', 8)).toBeNull();
    expect(activeMention('@ama fini', 9)).toBeNull();
    expect(insertMention('Wlksalam @ama', 13, 'amadou_sow')).toEqual({ text: 'Wlksalam @amadou_sow ', caret: 21 });
    expect(insertMention('Salut @am et merci', 9, 'amadou')).toEqual({ text: 'Salut @amadou et merci', caret: 14 });
  });

  it('infos du message : lu par / pas encore lu, citation avec son auteur', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Élèves', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    await ok(db, U.other, 'conv.join', { cid });
    const { id: mid } = await ok(db, U.seller, 'msg.send', { cid, text: 'Bonsoir' });
    await ok(db, U.buyer, 'msg.read', { cid });
    const info = await ok(db, U.seller, 'msg.info', { cid, mid });
    expect(info).toMatchObject({ readCount: 1, total: 2 });
    expect(info.read.map((u) => u.uid)).toEqual([U.buyer.uid]);
    expect(info.pending.map((u) => u.uid)).toEqual([U.other.uid]);
    // Réservé à l'auteur du message.
    expect((await call(db, U.buyer, 'msg.info', { cid, mid })).code).toBe(403);
    // La liste porte le nombre de lecteurs, et la citation connaît son auteur.
    const list = await ok(db, U.seller, 'msg.list', { cid });
    expect(list.readCount[mid]).toBe(1);
    await ok(db, U.other, 'msg.send', { cid, text: 'Bien, et vous ?', replyTo: mid });
    const after = await ok(db, U.buyer, 'msg.list', { cid });
    const reply = after.messages.find((m) => m.reply);
    expect(reply.reply).toMatchObject({ id: mid, uid: U.seller.uid, text: 'Bonsoir' });
    expect(after.authors[U.seller.uid].displayName).toBe('Vendeur');
  });

  it('photo du groupe : réservée au propriétaire', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Élèves', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    await ok(db, U.seller, 'conv.role', { cid, uid: U.buyer.uid, role: 'admin' });
    const base = { cid, title: 'Élèves', about: '', visibility: 'public' };
    const adminPhoto = { id: `ac/${U.buyer.uid}/public/groupe1`, rt: 'image', fmt: 'jpg' };
    expect((await call(db, U.buyer, 'conv.update', { ...base, photo: adminPhoto })).code).toBe(403);
    await ok(db, U.buyer, 'conv.update', base);
    await ok(db, U.seller, 'conv.update', { ...base, photo: { id: `ac/${U.seller.uid}/public/groupe1`, rt: 'image', fmt: 'jpg' } });
    const { conv } = await ok(db, U.seller, 'conv.get', { cid });
    expect(conv.photo).toContain(`ac/${U.seller.uid}/public/groupe1`);
  });

  it('pièce jointe privée servie par lien signé aux seuls membres', async () => {
    const db = await setup();
    const cid = (await ok(db, U.buyer, 'conv.dm', { uid: U.seller.uid })).id;
    const photo = { id: `ac/${U.buyer.uid}/private/photo1`, rt: 'image', fmt: 'jpg' };
    await ok(db, U.buyer, 'msg.send', { cid, asset: photo });
    const msg = (await ok(db, U.seller, 'msg.list', { cid })).messages[0];
    expect(msg.media.kind).toBe('image');
    expect(msg.media.url).toContain('api.cloudinary.com/v1_1/asrarpro/image/download');
    expect((await call(db, U.buyer, 'msg.send', { cid, asset: { ...photo, id: `ac/${U.seller.uid}/private/x` } })).code).toBe(400);
  });

  it('signature d’envoi : dossier et type imposés', async () => {
    const db = await setup();
    const s = await ok(db, U.buyer, 'upload.sign', { visibility: 'private', rt: 'raw' });
    expect(s).toMatchObject({ folder: 'ac/buyer1/private', type: 'private', resourceType: 'raw' });
    expect(s.allowed_formats).toContain('pdf');
    expect(JSON.stringify(s)).not.toContain('secret');
    expect((await call(db, U.buyer, 'upload.sign', { visibility: 'public', rt: 'video' })).code).toBe(400);
  });
});

describe('Asrar Chat : présence, sondages, commentaires, stickers', () => {
  async function group(db) {
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Élèves', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    await ok(db, U.other, 'conv.join', { cid });
    return cid;
  }

  it('en ligne : nombre et liste des membres vus il y a moins de 2 min 30', async () => {
    const db = await setup();
    const cid = await group(db);
    await ok(db, U.buyer, 'msg.list', { cid });
    await db.ref('ac_presence/' + U.other.uid).set(Date.now() - 10 * 60_000); // vu il y a 10 min
    const online = await ok(db, U.seller, 'conv.online', { cid });
    expect(online.count).toBe(2);
    expect(online.members.map((m) => m.uid).sort()).toEqual([U.buyer.uid, U.seller.uid].sort());
    const { members } = await ok(db, U.seller, 'conv.members', { cid });
    expect(members.find((m) => m.uid === U.other.uid).online).toBe(false);
    expect(members.find((m) => m.uid === U.buyer.uid).online).toBe(true);
    // Chaîne : les abonnés ne voient que le nombre.
    const ch = (await ok(db, U.seller, 'conv.create', { type: 'channel', title: 'Annonces', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid: ch });
    const sub = await ok(db, U.buyer, 'conv.online', { cid: ch });
    expect(sub.count).toBe(2);
    expect(sub.members).toBeUndefined();
  });

  it('liste des discussions : membres en ligne des groupes, présence du correspondant', async () => {
    const db = await setup();
    const cid = await group(db);
    const dm = (await ok(db, U.buyer, 'conv.dm', { handle: 'vendeur' })).id;
    await ok(db, U.buyer, 'msg.send', { cid: dm, text: 'Salam' });
    const now = Date.now();
    await db.ref('ac_presence').update({ [U.buyer.uid]: now - 30_000, [U.other.uid]: now - 10 * 60_000 });
    const { convs } = await ok(db, U.seller, 'conv.list');
    // Groupe : les autres membres en ligne (pas soi-même).
    expect(convs.find((c) => c.id === cid).online).toBe(1);
    const row = convs.find((c) => c.id === dm);
    expect(row.online).toBeUndefined();
    expect(row.peer.lastSeenAt).toBe(now - 30_000);
    // Bloqué par le correspondant : sa présence est cachée.
    await ok(db, U.buyer, 'block.set', { uid: U.seller.uid, blocked: true });
    expect((await ok(db, U.seller, 'conv.list')).convs.find((c) => c.id === dm).peer.lastSeenAt).toBe(0);
  });

  it('sondage : échéance, un vote par membre, choix unique ou multiple, clos à la date', async () => {
    const db = await setup();
    const cid = await group(db);
    const now = Date.now();
    expect((await call(db, U.seller, 'msg.send', { cid, poll: { question: 'Jour du cours ?', options: ['Lundi'], endsAt: now + 3600_000 } })).code).toBe(400);
    expect((await call(db, U.seller, 'msg.send', { cid, poll: { question: 'Jour du cours ?', options: ['Lundi', 'Mardi'], endsAt: now + 60_000 } })).code).toBe(400);
    const mid = (await ok(db, U.seller, 'msg.send', { cid, poll: { question: 'Jour du cours ?', options: ['Lundi', 'Mardi', 'lundi '], endsAt: now + 3600_000 } }).catch(() => null))?.id;
    expect(mid).toBeUndefined(); // réponses identiques refusées
    const pid = (await ok(db, U.seller, 'msg.send', { cid, poll: { question: 'Jour du cours ?', options: ['Lundi', 'Mardi', 'Jeudi'], endsAt: now + 3600_000 } })).id;
    expect((await call(db, U.buyer, 'poll.vote', { cid, mid: pid, choices: [0, 1] })).code).toBe(400);
    await ok(db, U.buyer, 'poll.vote', { cid, mid: pid, choices: [1] });
    const voted = await ok(db, U.other, 'poll.vote', { cid, mid: pid, choices: [1] });
    expect(voted.poll).toMatchObject({ question: 'Jour du cours ?', voters: 2, closed: false, mine: [1] });
    expect(voted.poll.options.map((o) => o.votes)).toEqual([0, 2, 0]);
    // Changer d'avis, puis retirer son vote.
    await ok(db, U.other, 'poll.vote', { cid, mid: pid, choices: [2] });
    await ok(db, U.buyer, 'poll.vote', { cid, mid: pid, choices: [] });
    const list = await ok(db, U.seller, 'msg.list', { cid });
    const poll = list.messages.find((m) => m.id === pid).poll;
    expect(poll.options.map((o) => o.votes)).toEqual([0, 0, 1]);
    expect(poll.voters).toBe(1);
    expect((await ok(db, U.seller, 'conv.list')).convs[0].lastPreview).toBe('📊 Jour du cours ?');
    // Échéance passée : vote refusé, sondage clos.
    await db.ref(`ac_messages/${cid}/${pid}/poll/endsAt`).set(Date.now() - 1000);
    expect((await call(db, U.buyer, 'poll.vote', { cid, mid: pid, choices: [0] })).code).toBe(409);
    expect((await ok(db, U.buyer, 'msg.list', { cid })).messages.find((m) => m.id === pid).poll.closed).toBe(true);
    // Choix multiple.
    const multi = (await ok(db, U.seller, 'msg.send', { cid, poll: { question: 'Matières ?', options: ['Fiqh', 'Tafsir', 'Sira'], multiple: true, endsAt: now + 3600_000 } })).id;
    expect((await ok(db, U.buyer, 'poll.vote', { cid, mid: multi, choices: [0, 2, 2, 9] })).poll.mine).toEqual([0, 2]);
    // Non-membre : pas de vote ; sondage non transférable.
    const outsider = { uid: 'x1', email: 'x@example.test', name: 'X' };
    await ok(db, outsider, 'profile.save', { handle: 'exterieur', displayName: 'X', bio: '' });
    expect((await call(db, outsider, 'poll.vote', { cid, mid: multi, choices: [0] })).code).toBe(403);
    const dm = (await ok(db, U.buyer, 'conv.dm', { handle: 'vendeur' })).id;
    expect((await call(db, U.buyer, 'msg.forward', { cid, mid: multi, to: dm })).code).toBe(400);
  });

  it('commentaires : discussion parallèle sous un message, auteur prévenu', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'channel', title: 'Annonces', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    const mid = (await ok(db, U.seller, 'msg.send', { cid, text: 'Cours de ce soir' })).id;
    // Les abonnés d'une chaîne commentent, sans publier.
    const tid = (await ok(db, U.buyer, 'thread.send', { cid, mid, text: 'À quelle heure ?' })).id;
    await ok(db, U.seller, 'thread.send', { cid, mid, text: '20 h' });
    expect((await call(db, U.buyer, 'thread.send', { cid, mid, text: '   ' })).code).toBe(400);
    expect((await call(db, U.other, 'thread.send', { cid, mid, text: 'intrus' })).code).toBe(403);
    const thread = await ok(db, U.other, 'thread.list', { cid, mid }); // lecture : chaîne publique
    expect(thread.comments.map((c) => c.text)).toEqual(['À quelle heure ?', '20 h']);
    expect(thread.message.text).toBe('Cours de ce soir');
    expect(thread.canComment).toBe(false);
    expect(thread.authors[U.buyer.uid].displayName).toBe('Acheteur');
    expect((await ok(db, U.buyer, 'msg.list', { cid })).messages[0].comments).toBe(2);
    const notes = Object.values(db.read('notification_jobs') || {}).map((j) => j.notification).filter((n) => n?.title?.includes('a commenté'));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: 'Acheteur a commenté votre message · Annonces', body: 'À quelle heure ?', targetUrl: `/asrar-chat?c=${cid}&t=${mid}` });
    // Suppression : auteur du commentaire ou administrateur seulement.
    const sid = (await ok(db, U.seller, 'thread.list', { cid, mid })).comments[1].id;
    expect((await call(db, U.buyer, 'thread.delete', { cid, mid, tid: sid })).code).toBe(403);
    await ok(db, U.buyer, 'thread.delete', { cid, mid, tid });
    expect((await ok(db, U.buyer, 'msg.list', { cid })).messages[0].comments).toBe(1);
    // Message supprimé : commentaires effacés avec lui.
    await ok(db, U.seller, 'msg.delete', { cid, mid });
    expect(db.read(`ac_threads/${cid}/${mid}`)).toBeFalsy();
    expect((await call(db, U.buyer, 'thread.list', { cid, mid })).code).toBe(404);
  });

  it('commentaires : j’aime et réponses, auteur cité prévenu', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'channel', title: 'Annonces', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    await ok(db, U.other, 'conv.join', { cid });
    const mid = (await ok(db, U.seller, 'msg.send', { cid, text: 'Cours de ce soir' })).id;
    const tid = (await ok(db, U.buyer, 'thread.send', { cid, mid, text: 'À quelle heure ?\nEt où ?' })).id;
    // Réponse : rattachée au commentaire cité, son auteur est prévenu.
    await ok(db, U.other, 'thread.send', { cid, mid, text: '20 h, en ligne', replyTo: tid });
    expect((await call(db, U.other, 'thread.send', { cid, mid, text: 'x', replyTo: 'absent' })).code).toBe(404);
    // J'aime : bascule, un par membre.
    expect(await ok(db, U.seller, 'thread.like', { cid, mid, tid })).toEqual({ liked: true, likes: 1 });
    expect(await ok(db, U.other, 'thread.like', { cid, mid, tid })).toEqual({ liked: true, likes: 2 });
    expect(await ok(db, U.other, 'thread.like', { cid, mid, tid })).toEqual({ liked: false, likes: 1 });
    expect((await call(db, U.seller, 'thread.like', { cid, mid, tid: 'absent' })).code).toBe(404);
    const t = await ok(db, U.seller, 'thread.list', { cid, mid });
    expect(t.comments[0]).toMatchObject({ text: 'À quelle heure ?\nEt où ?', likes: 1, liked: true });
    expect(t.comments[1]).toMatchObject({ likes: 0, liked: false, replyTo: { id: tid, uid: U.buyer.uid, text: 'À quelle heure ? Et où ?' } });
    const notes = Object.values(db.read('notification_jobs') || {}).map((j) => j.notification).filter((n) => n?.title?.includes('a répondu'));
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toContain('a répondu à votre commentaire · Annonces');
    // Commentaire cité supprimé : la réponse le signale.
    await ok(db, U.buyer, 'thread.delete', { cid, mid, tid });
    expect((await ok(db, U.seller, 'thread.list', { cid, mid })).comments[0].replyTo).toEqual({ id: tid, deleted: true });
  });

  it('message supprimé : aperçu de la discussion revenu au message précédent', async () => {
    const db = await setup();
    const cid = await group(db);
    await ok(db, U.buyer, 'msg.send', { cid, text: 'Bonjour à tous' });
    const mid = (await ok(db, U.buyer, 'msg.send', { cid, text: 'Message regretté' })).id;
    await ok(db, U.buyer, 'msg.delete', { cid, mid });
    expect((await ok(db, U.seller, 'conv.list')).convs[0].lastPreview).toBe('Bonjour à tous');
  });

  it('stickers : liste fermée, transférables', async () => {
    const db = await setup();
    const cid = await group(db);
    expect((await call(db, U.buyer, 'msg.send', { cid, sticker: '<img>' })).code).toBe(400);
    const mid = (await ok(db, U.buyer, 'msg.send', { cid, sticker: 'mashallah', text: 'ignoré' })).id;
    const m = (await ok(db, U.seller, 'msg.list', { cid })).messages.find((x) => x.id === mid);
    expect(m).toMatchObject({ sticker: 'mashallah', text: '' });
    expect((await ok(db, U.seller, 'conv.list')).convs[0].lastPreview).toBe('Sticker Machallah');
  });

  it('Orange Money : numéro du vendeur et menu #144# proposés', async () => {
    const db = await setup();
    await ok(db, U.seller, 'seller.save', { orangePhone: '221771112233', whatsapp: '221770000000', acceptTerms: true });
    const pid = await publishVideo(db);
    expect((await ok(db, U.buyer, 'post.open', { pid })).paymentMethods).toEqual(['orange', 'whatsapp']);
    const { pay } = await ok(db, U.buyer, 'order.create', { pid, method: 'orange' });
    expect(pay).toMatchObject({ method: 'orange', orangePhone: '221771112233', orangeUssd: '#144#' });
    expect(new URL(pay.whatsappUrl).searchParams.get('text')).toContain('Orange Money');
    expect((await call(db, U.buyer, 'order.create', { pid, method: 'pispi' })).code).toBe(400);
  });
});

describe('Modération', () => {
  it('signalement d’un message privé : copie du seul message, retrait et suspension', async () => {
    const db = await setup();
    const cid = (await ok(db, U.other, 'conv.dm', { uid: U.buyer.uid })).id;
    const mid = (await ok(db, U.other, 'msg.send', { cid, text: 'Envoie-moi ton code Wave' })).id;
    await ok(db, U.buyer, 'report', { target: 'message', cid, mid, reason: 'fraud' });
    expect((await ok(db, U.buyer, 'report', { target: 'message', cid, mid, reason: 'fraud' })).duplicate).toBe(true);
    expect((await call(db, U.buyer, 'admin.reports')).code).toBe(403);
    const { reports } = await ok(db, U.admin, 'admin.reports');
    expect(reports).toHaveLength(1);
    expect(reports[0].snapshot.text).toBe('Envoie-moi ton code Wave');
    await ok(db, U.admin, 'admin.resolveReport', { rid: reports[0].id, decision: 'removeAndSuspend' });
    expect((await ok(db, U.buyer, 'msg.list', { cid })).messages[0].deleted).toBe(true);
    expect((await call(db, U.other, 'msg.send', { cid, text: 'retour' })).code).toBe(403);
    expect((await ok(db, U.other, 'me')).suspended).toBe(true);
  });

  it('profil créé automatiquement depuis le compte Google', async () => {
    const db = database({});
    const google = { uid: 'g1', email: 'Moussa.Diop@gmail.com', name: 'Moussa Diop', picture: 'https://lh3.googleusercontent.com/a/photo=s96' };
    const first = await ok(db, google, 'me');
    expect(first.profile).toMatchObject({ handle: 'moussa_diop', displayName: 'Moussa Diop', photo: google.picture });
    expect(db.read('ac_handles/moussa_diop')).toBe('g1');
    // Même début d'e-mail : pseudonyme rendu unique.
    const twin = await ok(db, { uid: 'g2', email: 'moussa.diop@yahoo.fr', name: 'Autre', picture: 'https://evil.example/x.png' }, 'me');
    expect(twin.profile.handle).toMatch(/^moussa_diop_\d+$/);
    expect(twin.profile.photo).toBe('');
    expect((await ok(db, google, 'me')).profile.handle).toBe('moussa_diop');
  });

  it('l’administration ne voit un contenu payant qu’en vue modération', async () => {
    const db = await setup();
    const pid = await publishVideo(db);
    expect((await ok(db, U.admin, 'post.open', { pid })).content).toBeUndefined();
    const moderated = await ok(db, U.admin, 'post.open', { pid, moderation: true });
    expect(moderated.content.text).toBe('Notes privées du cours');
    expect(moderated.post.moderation).toBe(true);
    // Un compte ordinaire ne peut pas s'attribuer la vue modération.
    expect((await ok(db, U.other, 'post.open', { pid, moderation: true })).content).toBeUndefined();
    // Dans une discussion, la carte reste verrouillée pour l'administration.
    const ch = (await ok(db, U.seller, 'conv.create', { type: 'channel', title: 'Chaîne', visibility: 'public' })).id;
    await ok(db, U.seller, 'msg.send', { cid: ch, postId: pid });
    expect((await ok(db, U.admin, 'msg.list', { cid: ch })).messages[0].post.unlocked).toBe(false);
  });

  it('pseudonyme unique', async () => {
    const db = await setup();
    expect((await call(db, U.other, 'profile.save', { handle: 'vendeur', displayName: 'Copie' })).code).toBe(409);
  });
});

describe('Liens cliquables dans les messages', () => {
  it('repère http(s) et www., sans la ponctuation finale', async () => {
    const { linkParts } = await import('../lib/asrarChat/links');
    expect(linkParts('Rejoignez https://www.asrarpro.com/asrar-chat?join=kyQHiOZebrVc.')).toEqual([
      { text: 'Rejoignez ' },
      { text: 'https://www.asrarpro.com/asrar-chat?join=kyQHiOZebrVc', href: 'https://www.asrarpro.com/asrar-chat?join=kyQHiOZebrVc' },
      { text: '.' },
    ]);
    expect(linkParts('(voir www.exemple.sn)')).toEqual([{ text: '(voir ' }, { text: 'www.exemple.sn', href: 'https://www.exemple.sn/' }, { text: ')' }]);
    expect(linkParts('https://fr.wikipedia.org/wiki/Abjad_(alphabet)')[0].href).toBe('https://fr.wikipedia.org/wiki/Abjad_(alphabet)');
    expect(linkParts('javascript:alert(1) et data:text/html,x')).toEqual([{ text: 'javascript:alert(1) et data:text/html,x' }]);
    expect(linkParts('')).toEqual([{ text: '' }]);
    expect(linkParts('a http://localhost b').some((p) => p.href)).toBe(false);
  });
  it('reconnaît les liens vers l’application', async () => {
    const { internalPath } = await import('../lib/asrarChat/links');
    expect(internalPath('https://www.asrarpro.com/asrar-chat?join=abc&par=moi')).toBe('/asrar-chat?join=abc&par=moi');
    expect(internalPath('http://localhost:3000/geomancie', 'http://localhost:3000')).toBe('/geomancie');
    expect(internalPath('https://asrarpro.com.evil.example/x')).toBeNull();
    expect(internalPath('https://exemple.sn/x', 'http://localhost:3000')).toBeNull();
  });
});

describe('Parrainages : partages du lien et personnes amenées', () => {
  it('partage d’un message hors de l’application : lien personnel compté, sinon lien général', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Élèves', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    const { id: mid } = await ok(db, U.seller, 'msg.send', { cid, text: 'Leçon du jour' });
    const r = await ok(db, U.buyer, 'msg.share', { cid, mid });
    expect(r.invite).toMatchObject({ ref: 'acheteur', title: 'Élèves' });
    expect((await ok(db, U.buyer, 'conv.invites', { cid })).mine.shares).toBe(1);
    // Non-membre ou sondage : refusés.
    expect((await call(db, U.other, 'msg.share', { cid, mid })).code).toBe(403);
    const { id: poll } = await ok(db, U.seller, 'msg.send', { cid, poll: { question: 'Jour ?', options: ['Jeudi', 'Vendredi'], endsAt: Date.now() + 86_400_000 } });
    expect((await call(db, U.buyer, 'msg.share', { cid, mid: poll })).code).toBe(400);
    // Discussion privée : pas de lien d'invitation, l'application joint le lien général.
    const dm = (await ok(db, U.buyer, 'conv.dm', { handle: 'vendeur' })).id;
    const { id: dmMid } = await ok(db, U.buyer, 'msg.send', { cid: dm, text: 'Salam' });
    expect(await ok(db, U.seller, 'msg.share', { cid: dm, mid: dmMid })).toEqual({ invite: null });
  });

  it('compte les partages et attribue chaque arrivée au membre qui a partagé', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Élèves', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid });
    // Un membre d'un groupe public a son lien personnel (code + pseudonyme).
    const link = await ok(db, U.buyer, 'conv.shared', { cid });
    expect(link).toMatchObject({ ref: 'acheteur' });
    expect(link.inviteCode.length).toBeGreaterThanOrEqual(8);
    await ok(db, U.buyer, 'conv.shared', { cid });
    await ok(db, U.other, 'conv.join', { inviteCode: link.inviteCode, ref: 'acheteur' });
    // Se parrainer soi-même ou un pseudonyme qui n'a rien partagé : ignoré.
    await ok(db, U.admin, 'conv.join', { inviteCode: link.inviteCode, ref: 'vendeur' });
    // Départ puis retour par un autre lien : le premier parrain reste.
    await ok(db, U.seller, 'conv.shared', { cid });
    await ok(db, U.other, 'conv.leave', { cid });
    await ok(db, U.other, 'conv.join', { inviteCode: link.inviteCode, ref: 'vendeur' });
    await ok(db, U.other, 'conv.leave', { cid });

    const mine = await ok(db, U.buyer, 'conv.invites', { cid });
    expect(mine).toMatchObject({ canInvite: true, canSeeAll: false, ref: 'acheteur', mine: { shares: 2, joins: 1, stillMembers: 0 } });
    expect(mine.list).toBeUndefined();

    const all = await ok(db, U.seller, 'conv.invites', { cid });
    expect(all).toMatchObject({ canSeeAll: true, totalShares: 3, totalJoins: 1 });
    expect(all.list.map((x) => [x.handle, x.shares, x.joins])).toEqual([['acheteur', 2, 1], ['vendeur', 1, 0]]);
    expect(all.list[0].people).toEqual([expect.objectContaining({ handle: 'autre', member: false })]);
  });

  it('groupe privé : seuls les administrateurs partagent le lien', async () => {
    const db = await setup();
    const cid = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Privé', visibility: 'private' })).id;
    const link = await ok(db, U.seller, 'conv.shared', { cid });
    await ok(db, U.buyer, 'conv.join', { inviteCode: link.inviteCode, ref: link.ref });
    expect((await call(db, U.buyer, 'conv.shared', { cid })).code).toBe(403);
    const mine = await ok(db, U.buyer, 'conv.invites', { cid });
    expect(mine.canInvite).toBe(false);
    expect(mine.inviteCode).toBeUndefined();
    expect((await ok(db, U.seller, 'conv.invites', { cid })).list[0]).toMatchObject({ handle: 'vendeur', joins: 1, stillMembers: 1 });
    expect((await call(db, U.other, 'conv.invites', { cid })).code).toBe(403);
  });
});

describe('Parrainages : 3 mois de Premium toutes les 100 personnes amenées', () => {
  it('accorde la récompense à la 100e personne distincte, une seule fois', async () => {
    const db = await setup();
    const { effectiveAccess } = await import('../lib/accessStatus');
    const a = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Groupe A', visibility: 'public' })).id;
    const b = (await ok(db, U.seller, 'conv.create', { type: 'group', title: 'Groupe B', visibility: 'public' })).id;
    await ok(db, U.buyer, 'conv.join', { cid: a });
    await ok(db, U.buyer, 'conv.join', { cid: b });
    const link = await ok(db, U.buyer, 'conv.shared', { cid: a });
    await ok(db, U.buyer, 'conv.shared', { cid: b });
    // 99 personnes déjà amenées auparavant.
    const people = Object.fromEntries(Array.from({ length: 99 }, (_, i) => [`ancien${i}`, 1]));
    await db.ref('ac_referrals/buyer1').update({ count: 99, people });
    const before = await ok(db, U.buyer, 'conv.invites', { cid: a });
    expect(before.reward).toEqual({ every: 100, days: 90, people: 99, rewards: 0, toNext: 1 });

    const t0 = Date.now();
    await ok(db, U.other, 'conv.join', { inviteCode: link.inviteCode, ref: 'acheteur' });
    const purchase = db.read('purchased_user/buyer@example,test');
    expect(purchase.referralAccess).toMatchObject({ level: 45000, plan: 'sub_3m', source: 'asrar-chat-referral' });
    expect(purchase.referralAccess.expiresAt).toBeGreaterThanOrEqual(t0 + 90 * 86400000);
    expect(effectiveAccess(purchase, null)).toMatchObject({ allowed: true, level: 45000 });
    expect(db.read('purchases/buyer1/ACREF-buyer1-1')).toMatchObject({ people: 100, source: 'asrar-chat-referral' });
    expect(JSON.stringify(db.read('notification_jobs'))).toContain('3 mois de Premium offerts');
    const after = await ok(db, U.buyer, 'conv.invites', { cid: a });
    expect(after.reward).toMatchObject({ people: 100, rewards: 1, toNext: 100 });

    // La même personne dans un autre groupe ne compte pas deux fois ; une
    // nouvelle personne compte, sans seconde récompense avant 200.
    await ok(db, U.other, 'conv.join', { inviteCode: (await ok(db, U.buyer, 'conv.shared', { cid: b })).inviteCode, ref: 'acheteur' });
    await ok(db, U.admin, 'conv.join', { inviteCode: link.inviteCode, ref: 'acheteur' });
    const last = await ok(db, U.buyer, 'conv.invites', { cid: a });
    expect(last.reward).toMatchObject({ people: 101, rewards: 1, toNext: 99 });
    expect(Object.keys(db.read('purchased_user/buyer@example,test').chatReferralRewards)).toEqual(['1']);
  });
});

describe('Répondre / marquer comme lu depuis la notification', () => {
  it('jeton signé limité au membre et à la discussion ; lu et réponse sans ouvrir l’app', async () => {
    vi.stubEnv('CHAT_NOTIF_SECRET', 'secret-test');
    const db = await setup();
    const cid = (await ok(db, U.buyer, 'conv.dm', { handle: 'vendeur' })).id;
    const mid = (await ok(db, U.buyer, 'msg.send', { cid, text: 'Salam enleïkoum' })).id;
    // La notification porte la discussion et le message à citer.
    const job = Object.values(db.read('notification_jobs') || {}).find((j) => j.uid === U.seller.uid && j.notification?.type === 'asrar_chat');
    expect(job.notification.meta.chat).toEqual({ cid, mid });
    // Photo de l'expéditeur affichée dans la notification.
    await db.ref('ac_profiles/' + U.buyer.uid + '/photo').set('https://res.cloudinary.com/asrarpro/image/upload/p.jpg');
    const mid2 = (await ok(db, U.buyer, 'msg.send', { cid, text: 'Avec photo' })).id;
    const job2 = Object.values(db.read('notification_jobs') || {}).find((j) => j.notification?.meta?.chat?.mid === mid2);
    expect(job2.notification.meta.chat.icon).toBe('https://res.cloudinary.com/asrarpro/image/upload/p.jpg');

    const load = runtime(db);
    const { makeNotifToken, readNotifToken } = load('server/asrarChat/notifToken.js');
    const handler = load('pages/api/asrar-chat-notify.js').default;
    const token = makeNotifToken(U.seller.uid, cid);
    expect(readNotifToken(token)).toEqual({ uid: U.seller.uid, cid });
    // Falsifié, expiré, ou autre discussion : refusé.
    expect(readNotifToken(token.replace(U.seller.uid, U.other.uid))).toBeNull();
    expect(readNotifToken(makeNotifToken(U.seller.uid, cid, Date.now() - 8 * 86400000))).toBeNull();
    expect((await invoke(handler, { token: 'x.y.z.w', op: 'read' })).code).toBe(401);
    expect((await invoke(handler, { token: makeNotifToken(U.other.uid, cid), op: 'read' })).code).toBe(403);

    expect((await ok(db, U.seller, 'conv.list')).convs[0].unread).toBe(2);
    expect((await invoke(handler, { token, op: 'read' })).code).toBe(200);
    expect((await ok(db, U.seller, 'conv.list')).convs[0].unread).toBe(0);

    const r = await invoke(handler, { token, op: 'reply', text: 'Malikoum salam', replyTo: mid });
    expect(r.code).toBe(200);
    const msgs = (await ok(db, U.buyer, 'msg.list', { cid })).messages;
    expect(msgs.at(-1)).toMatchObject({ uid: U.seller.uid, text: 'Malikoum salam' });
    expect(msgs.at(-1).reply).toMatchObject({ id: mid, text: 'Salam enleïkoum' });
    expect((await invoke(handler, { token, op: 'reply', text: '' })).code).toBe(400);
  });
});
