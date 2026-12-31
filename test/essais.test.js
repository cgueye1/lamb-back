// Demande un MySQL d'essai VIDE : ESSAI_DB_PORT=... ESSAI_DB_USER=root npm test   (jamais la vraie base : les tables sont vidées)
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { SignJWT, generateKeyPair } from 'jose';
import { DEPART, ouvrir } from '../src/base.js';
import { articles, net, prixClient, prixPourNet } from '../src/articles.js';
import { chercheur, connexion } from '../src/connexion.js';
import { digest, intouch } from '../src/intouch.js';
import { serveur, telephone } from '../src/serveur.js';

const acces = { host: '127.0.0.1', port: Number(process.env.ESSAI_DB_PORT), user: process.env.ESSAI_DB_USER, password: process.env.ESSAI_DB_PASSWORD || '', database: 'lamb' };
let base; before(async () => { base = await ouvrir(acces, 'x'.repeat(32)); }); after(() => base.fermer());
const ecouter = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

/** Un faux InTouch, au format vu dans le code de BTP Cloud. */
async function monde() {
  for (const t of ['ventes', 'joueurs', 'prises', 'resiliations', 'reglages']) await base.q(`DELETE FROM ${t}`);
  const it = { recu: [], etat: {}, refuse: false, defi: false, lien: 'https://pay.wave.com/c/x' };
  const faux = http.createServer(async (q, r) => {
    let t = ''; for await (const m of q) t += m;
    const b = JSON.parse(t || '{}'); it.recu.push({ m: q.method, url: q.url, auth: q.headers.authorization, b });
    const rep = (c, o, h = {}) => { r.writeHead(c, { 'Content-Type': 'application/json', ...h }); r.end(JSON.stringify(o)); };
    if (q.url.endsWith('/check_status') && it.accepte && q.headers.authorization !== 'Basic ' + Buffer.from(it.accepte).toString('base64')) return rep(401, {});
    if (q.url.endsWith('/check_status')) return rep(...(it.etat[b.partner_transaction_id] ?? [201, { status: 'PENDING' }]));
    if (it.defi && !q.headers.authorization) return rep(401, {}, { 'WWW-Authenticate': 'Digest realm="gu", nonce="abc", qop="auth"' });
    if (it.refuse) return rep(300, { status: 300, detailMessage: 'Request invalid' });
    rep(200, { status: 'INITIATED', idFromGU: 'GU1', payment_url: it.lien });
  });
  const u = await ecouter(faux); let t = Date.UTC(2026, 11, 25, 10);
  const regler = async (x) => base.regler('intouch', { ...await base.reglage('intouch'), ...x });
  await regler({ partner_id: 'a', agence: 'AG', login_agent: 'l+1', password_agent: 'p&2', secure_code: 'SECRET-S', url_paiement: u + '/v1', url_statut: u + '/sec' });
  const qui = async (j) => { if (!j.startsWith('ok-')) throw new Error(); return { uid: j.slice(3), email: j.slice(3) + '@y.z', verifie: j !== 'ok-fauxchef' }; };
  const s = serveur({ base, intouch: intouch(() => base.reglage('intouch'), base.noter), qui, env: { SITE_URL: 'https://site', ADMIN_EMAILS: 'Chef@y.z, fauxchef@y.z' }, horloge: () => t });
  const moi = await ecouter(s.http);
  const api = async (c, { j, b, m } = {}) => { const r = await fetch(moi + c, { method: m || (b ? 'POST' : 'GET'), headers: j ? { Authorization: 'Bearer ok-' + j } : {}, body: b && (typeof b === 'string' ? b : JSON.stringify(b)) }); return { c: r.status, ...(await r.json()) }; };
  return { it, s, api, moi, regler, avance: (ms) => { t += ms; }, fin: () => { faux.close(); s.http.close(); faux.closeAllConnections(); s.http.closeAllConnections(); } };
}
const rappel = (w) => new URL(w.it.recu.findLast((x) => x.m === 'PUT').b.callback).pathname;
const payer = (w, j, article) => w.api('/api/paiements', { j, b: { article, telephone: '77 123 45 67' } });
const essai = (nom, f) => test(nom, async () => { const w = await monde(); try { await f(w); } finally { w.fin(); } });

test('prix : la commission retirée, il reste au moins le prix de l’iPhone', () => {
  assert.equal(prixClient(0.99, 2), 665); assert.equal(prixClient(3.99, 2), 2675); assert.equal(prixClient(0, 2), 0); assert.equal(net(665, 2), 652);
  for (let e = 0.29; e < 60; e += 0.1) for (const c of [0, 1, 2, 2.5, 3]) { const p = prixClient(e, c); assert.ok(p * (1 - c / 100) >= e * 655.957 - 1e-6 && p % 5 === 0); }
  assert.deepEqual(articles(DEPART.boutique).map((a) => a.id), ['magal_2', 'sac_petit', 'sac_grand']); assert.equal(articles({ ...DEPART.boutique, ouverte: false }).length, 0);
});
test('téléphone', () => { for (const t of ['771234567', '+221 77 123 45 67', '00221771234567', '77.123.45.67']) assert.equal(telephone(t), '771234567'); for (const t of ['', '331234567', '77123456', null]) assert.equal(telephone(t), null); });
test('digest : exemple de la norme RFC 2617', () => assert.match(digest('Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"', 'GET', '/dir/index.html', 'Mufasa', 'Circle Of Life', '0a4f113b'), /response="6629fae49393a05397450978507c4ef1"/));
test('connexion Google : faux jetons refusés', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256'), autre = await generateKeyPair('RS256');
  const qui = connexion('p1', async () => publicKey);
  const jeton = (x = {}, { cle = privateKey, aud = 'p1', fin = '1h', par = 'google.com' } = {}) => new SignJWT({ email: 'a@b.c', email_verified: true, firebase: { sign_in_provider: par }, ...x }).setProtectedHeader({ alg: 'RS256' }).setSubject('u1').setIssuer('https://securetoken.google.com/' + aud).setAudience(aud).setIssuedAt().setExpirationTime(fin).sign(cle);
  assert.deepEqual(await qui(await jeton()), { uid: 'u1', email: 'a@b.c', verifie: true });
  assert.equal((await qui(await jeton({ email_verified: false }))).verifie, false); assert.equal((await qui(await jeton({}, { par: 'apple.com' }))).verifie, true); assert.equal((await qui(await jeton({}, { par: 'password' }))).verifie, false);
  for (const o of [{ cle: autre.privateKey }, { aud: 'p2' }, { fin: Math.floor(Date.now() / 1000) - 60 }, { par: 'anonymous' }]) await assert.rejects(qui(await jeton({}, o)));
});
test('e-mail absent de la preuve : demandé à Firebase, jamais pour devenir administrateur', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256'); let n = 0, ok = true; const rep = { users: [{ localId: 'u1', providerUserInfo: [{ providerId: 'google.com', email: 'g@h.i' }] }] };
  const c = chercheur('k', async () => { n++; if (!ok) throw new Error('coupé'); return { ok: true, json: async () => rep }; }), qui = connexion('p1', async () => publicKey, c);
  const jeton = (uid, x = {}) => new SignJWT({ firebase: { sign_in_provider: 'google.com' }, ...x }).setProtectedHeader({ alg: 'RS256' }).setSubject(uid).setIssuer('https://securetoken.google.com/p1').setAudience('p1').setIssuedAt().setExpirationTime('1h').sign(privateKey);
  assert.deepEqual(await qui(await jeton('u1')), { uid: 'u1', email: 'g@h.i', verifie: false }); assert.equal((await qui(await jeton('u1', { email_verified: true }))).verifie, false); assert.equal(n, 1);
  assert.equal((await qui(await jeton('u1', { email: 'a@b.c', email_verified: true }))).email, 'a@b.c'); assert.equal(n, 1);
  assert.equal((await qui(await jeton('u2'))).email, ''); ok = false; assert.equal((await qui(await jeton('u3'))).email, '');      // un autre compte, ou Firebase coupé
});
essai('un vieil achat sans e-mail prend celui du joueur dès qu’il est connu', async () => {
  await base.creer({ id: '77', uid: 'sans', email: '', article: 'acces_rp', gain: '{"rp":7}', montant: 400, net: 392, cree: Date.UTC(2026, 11, 25, 9), jeton: '' });
  assert.ok(!(await base.ventes('2026-12-25', '2026-12-25'))[0].email); await base.vu('sans', 'v@w.x', 'iPhone', 5); assert.equal((await base.ventes('2026-12-25', '2026-12-25'))[0].email, 'v@w.x');
});
essai('la raison d’un échec est montrée, jamais la preuve ni le journal', async () => {
  const t = Date.UTC(2026, 11, 25, 9), n = { uid: 'r', email: 'r@y.z', article: 'acces_rp', gain: '{"rp":7}', montant: 400, net: 392, cree: t, jeton: 'secret' };
  for (const id of ['81', '82', '83', '84']) await base.creer({ id, ...n });
  await base.noter('81', '2026-12-25 09:00:01 | CRÉATION | HTTP 200 {"status":"INITIATED"}'); await base.noter('81', '2026-12-25 09:31:00 | CALLBACK | POST  {"status":"FAILED","message":"FAILED - Message du dernier paiement non défini"}'); await base.echec('81');
  await base.noter('82', '2026-12-25 09:01:00 | RETOUR (annulé) | ?x'); await base.noter('83', '2026-12-25 09:02:00 | RETOUR (payé) | ?x'); await base.noter('84', '2026-12-25 09:02:00 | CALLBACK | {"status":"SUCCESSFUL"}'); await base.crediter('84', t);
  for (const l of [await base.ventes('2026-12-25', '2026-12-25'), (await base.dossier('r')).achats].map((x) => Object.fromEntries(x.map((v) => [v.id, v])))) {
    assert.match(l[81].motif, /pas revenu.*non défini, 31 min après/); assert.match(l[82].motif, /annulé dans Wave/); assert.equal(l[82].alerte, false); assert.equal(l[83].alerte, true); assert.equal(l[84].motif, undefined);
    for (const v of Object.values(l)) for (const k of ['journal', 'jeton', 'rappel']) assert.ok(!(k in v), k);
  }
});
essai('achat complet, callbacks en même temps, statistiques', async (w) => {
  const p = await payer(w, 'awa', 'magal_2');
  assert.equal(p.lien, 'https://pay.wave.com/c/x');
  const q = w.it.recu[0]; assert.equal(q.b.amount, 665); assert.match(q.b.idFromClient, /^lambji_\d{16}$/); assert.equal(q.b.idFromClient, p.commande); assert.ok(q.b.callback.includes(p.commande)); assert.equal(q.b.serviceCode, 'SNPAIEMENTWAVE'); assert.ok(q.url.includes('loginAgent=l%2B1&passwordAgent=p%262'));
  await w.api(rappel(w), { b: { status: 'PENDING' } }); assert.equal((await w.api('/api/moi', { j: 'awa' })).magal, 0);      // InTouch n'a pas confirmé
  w.it.etat[p.commande] = [200, { status: 'SUCCESSFUL' }];
  await Promise.all([1, 2, 3, 4].map(() => w.api(rappel(w), { b: {} })));
  assert.deepEqual((await Promise.all([1, 2, 3, 4, 5].map(() => base.crediter(p.commande, 1)))).filter(Boolean), []);
  assert.equal((await w.api('/api/moi', { j: 'awa' })).magal, 2); assert.equal((await w.api('/api/moi', { j: 'AWA' })).magal, 0);
  assert.equal((await w.api('/api/paiements/' + p.commande, { j: 'awa' })).statut, 'PAYE'); assert.equal((await w.api('/api/paiements/' + p.commande, { j: 'autre' })).c, 404);
  assert.equal((await w.api('/api/admin/ventes?du=2026-12-25&au=2026-12-25', { j: 'chef' })).ventes[0].telephone, '771234567');
  const v = await w.api('/api/admin/stats?du=2026-12-25&au=2026-12-25', { j: 'chef' });
  assert.deepEqual([v.total, v.net, v.nombre, v.joueurs, v.jours[0].jour, v.articles[0].article], [665, 652, 1, 1, '2026-12-25', 'magal_2']);
  assert.equal((await w.api('/api/admin/stats?du=2026-12-26&au=2026-12-27', { j: 'chef' })).total, 0);
});
essai('dix crédits exactement en même temps : un seul compte, et plusieurs achats du même joueur s’ajoutent', async (w) => {
  const l = []; for (let k = 0; k < 4; k++) { l.push((await payer(w, 'awa', 'magal_2')).commande); w.avance(1000); }
  const r = await Promise.all(l.flatMap((id) => [1, 2, 3].map(() => base.crediter(id, 5)))); assert.equal(r.filter(Boolean).length, 4);
  assert.equal((await base.joueur('awa')).magal, 8);
});
essai('faux callback, article inventé, demandes mal faites', async (w) => {
  const p = await payer(w, 'awa', 'sac_grand');
  assert.equal((await w.api(`/api/callback/${p.commande}/${'0'.repeat(32)}`, { b: { status: 'SUCCESSFUL' } })).c, 404);
  assert.equal((await payer(w, 'awa', 'sans_pub_30')).c, 400); assert.equal((await w.api('/api/moi')).c, 401);
  for (const [b, c] of [['{x', 400], ['[]', 400], ['null', 400], ['x'.repeat(20000), 413]]) assert.equal((await w.api('/api/paiements', { j: 'awa', b })).c, c);
  assert.equal((await w.api('/api/inconnu')).c, 404); assert.equal((await fetch(w.moi + '/../src/index.js')).status, 404);
});
essai('callback perdu : le serveur retrouve le paiement seul ; un montant trop bas ne crédite pas', async (w) => {
  const p = await payer(w, 'awa', 'sac_petit');
  w.it.etat[p.commande] = [200, { status: 'SUCCESSFUL', amount: 100 }]; w.avance(30000); await w.s.balayer(); assert.equal((await base.joueur('awa')).argent, 0);
  w.it.etat[p.commande] = [200, { status: 'SUCCESSFUL', amount: 665 }]; w.avance(30000); await w.s.balayer(); assert.equal((await base.joueur('awa')).argent, 50000);
  assert.equal((await base.enAttente()).length, 0);
});
essai('échec : attend 5 minutes ; un paiement arrivé après reste crédité', async (w) => {
  const p = await payer(w, 'awa', 'magal_2'), r = rappel(w);
  w.it.etat[p.commande] = [400, { status: 'FAILED' }]; w.avance(30000); await w.s.balayer(); assert.equal((await base.vente(p.commande)).statut, 'ATTENTE');
  w.avance(6 * 60000); await w.s.balayer(); assert.equal((await base.vente(p.commande)).statut, 'ECHEC');
  w.it.etat[p.commande] = [200, {}]; await w.api(r, { b: {} }); assert.equal((await base.joueur('awa')).magal, 2);
});
essai('InTouch refuse ; Digest ; trop d’essais', async (w) => {
  w.it.refuse = true; assert.equal((await payer(w, 'awa', 'magal_2')).c, 502); assert.equal((await base.enAttente()).length, 0);
  w.it.refuse = false; w.it.defi = true; await w.regler({ api_username: 'u', api_password: 'p' });
  assert.equal((await payer(w, 'awa', 'magal_2')).c, 200); assert.match(w.it.recu.at(-1).auth, /^Digest username="u"/);
  for (let k = 0; k < 6; k++) await payer(w, 'awa', 'magal_2');
  assert.equal((await payer(w, 'awa', 'magal_2')).c, 429); assert.equal((await payer(w, 'autre', 'magal_2')).c, 200);
});
essai('admin : fermé aux autres, secrets jamais rendus, prix et boutons changés tout de suite', async (w) => {
  for (const c of ['stats?du=2026-01-01&au=2026-12-31', 'ventes?du=2026-01-01&au=2026-12-31', 'boutique', 'jeu', 'intouch', 'infos', 'sauvegarde', 'openapi']) { assert.equal((await w.api('/api/admin/' + c)).c, 401); for (const j of ['awa', 'fauxchef']) assert.equal((await w.api('/api/admin/' + c, { j })).c, 403, c); assert.equal((await w.api('/api/admin/' + c, { j: 'chef' })).c, 200, c); }
  assert.equal((await w.api('/api/admin/boutique', { j: 'awa', m: 'PUT', b: { commission: 0 } })).c, 403);
  const put = (c, b) => w.api('/api/admin/' + c, { j: 'chef', m: 'PUT', b });
  assert.equal((await put('boutique', { commission: 3, euros_sans_pub_30: 2.99 })).articles.length, 4); assert.equal((await w.api('/api/boutique')).articles[0].prix, 670);
  for (const b of [{ commission: 90 }, { commission: '2' }, { euros_magal_2: -1 }, { arrondi: 0 }, { inconnu: 1 }, { arrondi: 2.5 }]) assert.equal((await put('boutique', b)).c, 400);
  await put('jeu', { pubs_actives: false }); assert.equal((await w.api('/api/reglages')).pubs_actives, false);
  assert.equal((await w.api('/api/reglages')).magal_web, true); await put('boutique', { ouverte: false }); await put('jeu', { tout_gratuit: true });
  { const r = await w.api('/api/reglages'); assert.deepEqual([r.magal_web, r.tout_gratuit], [false, true]); } await put('boutique', { ouverte: true });
  const i = await put('intouch', { login_agent: 'nouveau', secure_code: '' }); assert.ok(!JSON.stringify(i).includes('SECRET-S') && !JSON.stringify(i).includes('nouveau')); assert.ok(i.remplis.includes('secure_code'));
  const c = await base.reglage('intouch'); assert.deepEqual([c.login_agent, c.secure_code], ['nouveau', 'SECRET-S']);
  assert.equal((await put('intouch', { url_statut: 'https://pirate.example/gutouch.net/' })).c, 400);
  assert.ok(!JSON.stringify(await w.api('/api/admin/sauvegarde', { j: 'chef' })).includes('SECRET-S'));
  assert.equal((await w.api('/api/admin/intouch/essai', { j: 'chef', m: 'POST' })).repond, true);
  const autre = await ouvrir(acces, 'y'.repeat(32)); await assert.rejects(autre.reglage('intouch'), /CLE_SECRETE/); await autre.fermer();
});
essai('le jeu prend ses achats une seule fois, même en double ; le mois sans pub s’ajoute', async (w) => {
  await base.q("INSERT INTO joueurs (uid, magal, argent) VALUES ('awa', 2, 50000)");
  const u = (quoi, cle) => w.api('/api/moi/utiliser', { j: 'awa', b: { quoi, cle } });
  assert.deepEqual((await Promise.all([1, 2, 3].map(() => u('argent', 'cle-00001')))).map((x) => x.pris), [50000, 50000, 50000]); assert.equal((await u('argent', 'cle-00002')).pris, 0);
  assert.equal((await u('magal', 'cle-00003')).pris, 1); assert.equal((await u('magal', 'cle-00003')).magal, 1); await u('magal', 'cle-00004'); assert.equal((await u('magal', 'cle-00005')).pris, 0);
  assert.equal((await u('pub', 'cle-00006')).c, 400);
  const t = Date.UTC(2026, 0, 1);
  for (const id of ['1', '2']) { await base.creer({ id, uid: 'x', email: '', article: 'sans_pub_30', gain: '{"jours":30}', montant: 1, net: 1, cree: t, jeton: '' }); await base.crediter(id, t); }
  assert.equal((await base.joueur('x')).sansPubJusqua, t + 60 * 86400000);
});
essai('mode test : accepté sans InTouch, pour l’administrateur seulement, hors du chiffre d’affaires', async (w) => {
  await base.regler('boutique', { ...await base.reglage('boutique'), ouverte: false });
  assert.equal((await payer(w, 'chef', 'magal_2')).c, 400);
  assert.equal((await w.api('/api/admin/intouch', { j: 'chef', m: 'PUT', b: { mode_test: true } })).mode_test, true);
  const avant = w.it.recu.length, p = await payer(w, 'chef', 'magal_2'); assert.equal(p.lien, 'https://site/?commande=' + p.commande);
  await payer(w, 'chef', 'sans_pub_30'); assert.equal(w.it.recu.length, avant);
  const m = await w.api('/api/moi', { j: 'chef' }); assert.deepEqual([m.magal, m.essai, m.sansPubJusqua > 0], [2, true, true]);
  assert.equal((await payer(w, 'awa', 'magal_2')).c, 400); assert.equal((await payer(w, 'fauxchef', 'magal_2')).c, 400); assert.equal((await w.api('/api/moi', { j: 'awa' })).essai, false);
  assert.equal((await w.api('/api/boutique')).articles.length, 0); assert.equal((await w.api('/api/boutique', { j: 'chef' })).articles.length, 5); assert.equal((await w.api('/api/boutique', { j: 'awa' })).articles.length, 0);
  assert.equal((await w.api('/api/admin/stats?du=2026-12-25&au=2026-12-25', { j: 'chef' })).nombre, 0);
});
essai('lien profond wave:// accepté, un autre lien refusé', async (w) => {
  w.it.lien = 'wave://capture/https://pay.wave.com/c/x'; assert.equal((await payer(w, 'awa', 'magal_2')).lien, w.it.lien);
  w.it.lien = 'javascript:alert(1)'; assert.equal((await payer(w, 'awa', 'magal_2')).c, 502);
});
essai('vérification : identifiants refusés, les suivants sont essayés puis gardés', async (w) => {
  await w.regler({ api_username: 'U', api_password: 'P' }); const p = await payer(w, 'awa', 'magal_2'); w.it.etat[p.commande] = [200, { status: 'SUCCESSFUL' }];
  w.it.accepte = 'personne:rien'; await w.api(rappel(w), { b: {} }); assert.equal((await w.api('/api/moi', { j: 'awa' })).magal, 0);
  w.it.accepte = 'U:P'; await w.api(rappel(w), { b: {} }); assert.equal((await w.api('/api/moi', { j: 'awa' })).magal, 2);
  const l = w.it.recu.filter((x) => x.url.endsWith('/check_status')).at(-1).b; assert.deepEqual([l.login_api, l.password_api], ['l+1', 'p&2']);
  const n = w.it.recu.length; assert.equal((await w.api('/api/admin/intouch/essai', { j: 'chef', m: 'POST' })).repond, true); assert.equal(w.it.recu.length, n + 1);
});
essai('comptes de test : vrai paiement à 1 F, ajout et suppression, prix normal pour les autres', async (w) => {
  const t = (m, b, j = 'chef') => w.api('/api/admin/testeurs', { j, m, b });
  assert.equal((await t('POST', { email: 'a@b.c' }, 'awa')).c, 403); assert.equal((await t('POST', { email: 'pas une adresse' })).c, 400); assert.equal((await t('PUT', { prix: 0 })).c, 400);
  assert.deepEqual((await t('POST', { email: ' Test@Y.zz ' })).emails, ['test@y.zz']);
  await base.regler('testeurs', { emails: ['test@y.z', 'fauxchef@y.z'], prix: 1 }); await base.regler('boutique', { ...await base.reglage('boutique'), ouverte: false });
  assert.deepEqual((await w.api('/api/boutique', { j: 'test' })).articles.map((a) => a.prix), [1, 1, 1, 1, 1]); assert.equal((await payer(w, 'awa', 'magal_2')).c, 400); assert.equal((await payer(w, 'fauxchef', 'magal_2')).c, 400);
  const p = await payer(w, 'test', 'sac_grand'); assert.equal(w.it.recu.at(-1).b.amount, 1); assert.equal((await w.api('/api/moi', { j: 'test' })).argent, 0);
  w.it.etat[p.commande] = [200, { status: 'SUCCESSFUL', amount: 1 }]; await w.api(rappel(w), { b: {} });
  const m = await w.api('/api/moi', { j: 'test' }); assert.deepEqual([m.argent, m.essai], [300000, true]);
  assert.deepEqual((await t('DELETE', { email: 'test@y.z' })).emails, ['fauxchef@y.z']); assert.equal((await payer(w, 'test', 'magal_2')).c, 400);
  await base.regler('boutique', { ...await base.reglage('boutique'), ouverte: true }); await payer(w, 'test', 'magal_2'); assert.equal(w.it.recu.at(-1).b.amount, 665);
});
essai('compte Apple sans adresse : paiement possible, un Magal pris à la fois', async (w) => {
  const qui = w.it; await w.api('/api/moi', { j: 'pomme' }); await base.q("UPDATE joueurs SET magal = 2, argent = 50000 WHERE uid = 'pomme'");
  const u = (cle, quoi = 'magal') => w.api('/api/moi/utiliser', { j: 'pomme', b: { quoi, cle } });
  assert.equal((await u('M-AAAAAAAA')).pris, 1); assert.equal((await u('M-AAAAAAAA')).magal, 1); assert.equal((await u('M-BBBBBBBB')).magal, 0); assert.equal((await u('M-CCCCCCCC')).pris, 0); assert.equal((await u('DDDDDDDD', 'argent')).pris, 50000); assert.ok(qui);
});
essai('payé depuis le jeu : la page de retour ramène dans le jeu', async (w) => {
  await w.api('/api/paiements', { j: 'awa', b: { article: 'magal_2', telephone: '771234567', jeu: true } });
  const i = w.it.recu.at(-1).b.additionnalInfos; assert.ok(i.return_url.endsWith('&jeu=1') && i.cancel_url.endsWith('&annule=1&jeu=1'));
});
essai('monde RP : 100 F nets, un mois, prix et durée réglables, fermé seulement si on peut acheter', async (w) => {
  const put = (c, b) => w.api('/api/admin/' + c, { j: 'chef', m: 'PUT', b }), moi = (j = 'awa') => w.api('/api/moi', { j }), J = 86400000, t0 = Date.UTC(2026, 11, 25, 10);
  const v = await w.api('/api/admin/rp', { j: 'chef' }); assert.deepEqual([v.payant, v.prix_net, v.jours, v.prix, v.actifs], [true, 100, 7, 105, 0]); assert.ok(v.net >= 100);
  let m = await moi(); assert.deepEqual([m.rpRequis, m.rpJusqua], [true, 0]);
  const p = await payer(w, 'awa', 'acces_rp'); assert.equal(w.it.recu.at(-1).b.amount, 105); assert.equal((await moi()).rpJusqua, 0);
  w.it.etat[p.commande] = [200, { status: 'SUCCESSFUL', amount: 105 }]; await Promise.all([1, 2, 3].map(() => w.api(rappel(w), { b: {} })));
  m = await moi(); assert.deepEqual([m.rpJusqua, m.sansPubJusqua, m.magal], [t0 + 7 * J, 0, 0]); assert.equal((await w.api('/api/admin/rp', { j: 'chef' })).actifs, 1);
  const n = await put('rp', { prix_net: 500, jours: 7 }); assert.ok(n.net >= 500); assert.equal(n.prix, 515);
  const q = await payer(w, 'awa', 'acces_rp'); w.it.etat[q.commande] = [200, {}]; await w.api(rappel(w), { b: {} }); assert.equal((await moi()).rpJusqua, t0 + 14 * J);      // les jours s'ajoutent
  for (const b of [{ prix_net: 0 }, { jours: 0 }, { jours: 1.5 }, { payant: 'non' }, { autre: 1 }]) assert.equal((await put('rp', b)).c, 400);
  assert.equal((await w.api('/api/admin/rp', { j: 'awa' })).c, 403);
  await put('boutique', { ouverte: false }); assert.equal((await moi('autre')).rpRequis, false); await base.regler('testeurs', { emails: ['autre@y.z'], prix: 1 }); assert.equal((await moi('autre')).rpRequis, true);
  await put('boutique', { ouverte: true }); await put('jeu', { tout_gratuit: true }); assert.equal((await moi()).rpRequis, false); await put('jeu', { tout_gratuit: false });
  await put('rp', { payant: false }); assert.equal((await moi()).rpRequis, false); assert.equal((await payer(w, 'awa', 'acces_rp')).c, 400); assert.equal((await moi()).rpJusqua, t0 + 14 * J);
  for (const c of [0, 1, 2, 3.5]) for (const x of [1, 99, 100, 1000, 2500]) assert.ok(prixPourNet(x, c) * (1 - c / 100) >= x - 1e-6);
});
essai('Magal offert : une seule fois par compte, nombre réglable', async (w) => {
  const c = (j) => w.api('/api/moi/cadeau', { j, m: 'POST' }), regle = (b) => w.api('/api/admin/rp', { j: 'chef', m: 'PUT', b });
  assert.equal((await c()).c, 401); assert.deepEqual([(await w.api('/api/moi', { j: 'awa' })).cadeau, (await w.api('/api/moi', { j: 'awa' })).magal], [1, 0]);      // rien sans que le jeu le demande
  assert.deepEqual((await Promise.all([1, 2, 3, 4].map(() => c('awa')))).map((x) => [x.magal, x.cadeau]), Array(4).fill([1, 0]));
  assert.equal((await w.api('/api/moi/utiliser', { j: 'awa', b: { quoi: 'magal', cle: 'cle-00001' } })).pris, 1); assert.equal((await c('awa')).magal, 0);      // fait : pas redonné
  const p = await payer(w, 'awa', 'magal_2'); w.it.etat[p.commande] = [200, {}]; await w.api(rappel(w), { b: {} }); assert.deepEqual([(await c('awa')).magal, (await w.api('/api/moi', { j: 'awa' })).cadeau], [2, 0]);
  assert.equal((await regle({ magal_offerts: 11 })).c, 400); await regle({ magal_offerts: 0 }); assert.equal((await c('modou')).magal, 0); await regle({ magal_offerts: 3 }); assert.equal((await c('modou')).magal, 3); assert.equal((await c('awa')).magal, 2);
});
essai('callback : cru avec le secret, le bon numéro et le bon montant ; échec tout de suite au retour du joueur', async (w) => {
  const moi = async (j) => (await w.api('/api/moi', { j })).magal, dit = (r, status, x = {}) => w.api(r, { b: { status, ...x } });
  let p = await payer(w, 'awa', 'magal_2'), r = rappel(w);
  w.it.etat[p.commande] = [201, { status: 'PENDING' }]; await dit(r, 'SUCCESSFUL'); assert.equal(await moi('awa'), 2);      // InTouch annonce le paiement : il suffit
  p = await payer(w, 'binta', 'magal_2'); r = rappel(w);
  w.it.etat[p.commande] = [401, {}]; await dit(r, 'SUCCESSFUL', { amount: 5 }); assert.equal(await moi('binta'), 0);
  assert.equal((await dit(r.slice(0, -4) + '0000', 'SUCCESSFUL')).c, 404); assert.equal(await moi('binta'), 0);
  await Promise.all([1, 2, 3].map(() => dit(r, 'SUCCESSFUL', { partner_transaction_id: p.commande }))); assert.equal(await moi('binta'), 2);
  p = await payer(w, 'modou', 'magal_2'); w.it.etat[p.commande] = [200, { status: 'SUCCESSFUL', amount: 652 }]; await dit(rappel(w), 'SUCCESSFUL'); assert.equal(await moi('modou'), 2);      // montant sans la commission
  p = await payer(w, 'khady', 'magal_2'); w.it.etat[p.commande] = [401, {}]; assert.equal((await dit(rappel(w), 'SUCCESSFUL', { amount: 5 })).c, 200); assert.equal(await moi('khady'), 0);
  assert.equal((await dit(rappel(w), 'SUCCESSFUL', { amount: 652 })).c, 200); assert.equal(await moi('khady'), 2);
  p = await payer(w, 'fatou', 'magal_2'); w.it.etat[p.commande] = [400, { status: 'FAILED' }]; w.avance(5000);
  assert.equal((await w.api('/api/paiements/' + p.commande, { j: 'fatou' })).statut, 'ATTENTE'); w.avance(5000);
  assert.equal((await w.api('/api/paiements/' + p.commande + '?retour=1', { j: 'fatou' })).statut, 'ECHEC');
  p = await payer(w, 'issa', 'magal_2'); w.it.etat[p.commande] = [401, {}];
  const v = await w.api(`/api/admin/ventes/${p.commande}/verifier`, { j: 'chef', m: 'POST' }); assert.equal(v.statut, 'INJOIGNABLE'); assert.match(v.detail, /HTTP 401/);
});
essai('montant annoncé sans la commission, aussi pour 1 F', async () => {
  const { assez } = await import('../src/intouch.js');
  for (const [r, m, ok] of [[0.98, 1, true], [0, 1, true], [103, 105, true], [90, 105, false], [5, 665, false], ['x', 105, false]]) assert.equal(assez(r, m), ok, `${r}/${m}`);
});
essai('un « 400 » sans le mot échec ne ferme pas un paiement ; le propriétaire peut le valider à la main', async (w) => {
  const p = await payer(w, 'awa', 'magal_2'); w.it.etat[p.commande] = [400, { message: 'Bad request' }]; w.avance(6 * 60000);
  assert.equal((await w.api('/api/paiements/' + p.commande + '?retour=1', { j: 'awa' })).statut, 'ATTENTE');
  const v = await w.api(`/api/admin/ventes/${p.commande}/verifier`, { j: 'chef', m: 'POST' }); assert.equal(v.statut, 'INJOIGNABLE'); assert.match(v.detail, /Bad request/);
  assert.notEqual((await w.api(`/api/admin/ventes/${p.commande}/valider`, { j: 'awa', m: 'POST' })).c, 200); assert.equal((await w.api('/api/moi', { j: 'awa' })).magal, 0);
  for (const k of [1, 2]) await w.api(`/api/admin/ventes/${p.commande}/valider`, { j: 'chef', m: 'POST' });
  assert.equal((await w.api('/api/moi', { j: 'awa' })).magal, 2);
});
test('journal des essais : réponse entière à 1 F, une fois, sans les clés ; rien pour un vrai prix', async () => {
  const dits = [], vrai = console.log; console.log = (x) => dits.push(x);
  try {
    const it = intouch(async () => ({ secure_code: 'SECRET99', agence: 'AGENCE77' }));
    const t = `{"status":"FAILED","message":"solde","k":"SECRET99","call_back_url":"https://x/api/callback/lambji_1798200245761291/${'a'.repeat(32)}"}`;
    await it.noter('c1', 1, 'CRÉATION', t); await it.noter('c1', 1, 'CRÉATION', t); await it.noter('c2', 105, 'CRÉATION', t); await it.noter('c1', 1, 'VÉRIFICATION', t);
  } finally { console.log = vrai; }
  assert.equal(dits.length, 1); assert.match(dits[0], /"status":"FAILED","message":"solde"/); assert.ok(!/SECRET99|a{32}/.test(dits[0]));
});
essai('le retour entier d’InTouch est gardé avec la commande ; le joueur est crédité sans que son téléphone demande rien', async (w) => {
  const p = await payer(w, 'awa', 'magal_2'); w.it.etat[p.commande] = [400, { status: 'BAD_REQUEST', message: 'xyz' }];
  await w.api(rappel(w), { b: { service_id: 'SN', status: 'SUCCESSFUL', partner_transaction_id: p.commande, gu_transaction_id: 'GU9' } });
  assert.equal((await base.vente(p.commande)).statut, 'PAYE');
  const q = await payer(w, 'awa', 'magal_2'); w.it.etat[q.commande] = [400, { status: 'BAD_REQUEST', message: 'xyz' }]; await w.api(`/api/admin/ventes/${q.commande}/verifier`, { j: 'chef', m: 'POST' });
  const l = (id, j) => w.api(`/api/admin/ventes/${id}/journal`, { j });
  assert.match((await l(p.commande, 'chef')).journal, /CRÉATION[^]*CALLBACK[^]*GU9/); assert.match((await l(q.commande, 'chef')).journal, /VÉRIFICATION[^]*xyz/);
  assert.notEqual((await l(p.commande, 'awa')).c, 200);
});
test('vérification : le bon code partenaire est trouvé, ou celui de la page admin', async () => {
  const vrai = globalThis.fetch, vus = [];
  const c = { agence: 'AG123', secure_code: 'SC123', login_agent: 'LA123', password_agent: 'PA123', api_username: 'AU123', api_password: 'AP123', partenaire: 'Lamb', url_statut: 'https://x' };
  let bon = 'LA123';
  globalThis.fetch = async (u, o) => { const b = JSON.parse(o.body), api = o.headers.Authorization === 'Basic ' + Buffer.from('AU123:AP123').toString('base64'); vus.push(b.partner_id);
    const [n, d] = !api ? [401, {}] : b.login_api !== 'LA123' ? [400, { status: 'BAD_REQUEST', description: 'No agent' }] : b.partner_id !== bon ? [400, { status: 'BAD_REQUEST', description: 'No partner id found' }] : [200, { status: 'SUCCESSFUL' }];
    return new Response(JSON.stringify(d), { status: n }); };
  try {
    const it = intouch(async () => c); assert.equal(await it.statut('a', 105), 'PAYE'); vus.length = 0; assert.equal(await it.statut('b', 105), 'PAYE'); assert.deepEqual(vus, ['LA123']);
    bon = 'PP999'; const i2 = intouch(async () => c); assert.equal(await i2.statut('c', 105), 'INJOIGNABLE'); assert.equal(i2.refuse, true); assert.ok(!/AG123|LA123|AP123/.test(i2.detailStatut));
    c.partner_id = 'PP999'; assert.equal(await i2.statut('c', 105), 'PAYE'); assert.equal(i2.refuse, false);
  } finally { globalThis.fetch = vrai; }
});
essai('sans code partenaire : le retour d’InTouch décide seul, il est écrit en entier, et aucune vérification ne part', async (w) => {
  await base.regler('intouch', { ...await base.reglage('intouch'), partner_id: '' });
  const p = await payer(w, 'awa', 'magal_2'), dits = [], vrai = console.log, combien = () => w.it.recu.filter((x) => x.m === 'POST').length, avant = combien(); console.log = (x) => dits.push(x);
  try {
    w.avance(30000); await w.s.balayer(); assert.equal((await w.api('/api/paiements/' + p.commande + '?retour=1', { j: 'awa' })).statut, 'ATTENTE');
    await w.api(rappel(w), { b: { service_id: 'SN', status: 'SUCCESSFUL', partner_transaction_id: 'lambji', gu_transaction_id: 'GU9', call_back_url: 'https://x' } });      // le vrai retour du 25-12-2026
    const q = await payer(w, 'awa', 'magal_2'); await w.api(rappel(w), { b: { status: 'FAILED', partner_transaction_id: q.commande } });
    assert.equal((await w.api('/api/paiements/' + q.commande, { j: 'awa' })).statut, 'ECHEC');
  } finally { console.log = vrai; }
  assert.equal((await base.vente(p.commande)).statut, 'PAYE'); assert.equal(combien(), avant);
  assert.ok(dits.some((x) => /retour InTouch.*SUCCESSFUL.*GU9/.test(x))); assert.ok(dits.some((x) => /retour InTouch.*FAILED/.test(x))); assert.ok(!dits.some((x) => /VÉRIF/.test(x)));
});
essai('back office : durée de chaque achat, fin exacte quand ils s’ajoutent, filtre par type', async (w) => {
  const J = 86400000, o = async (a) => { const p = await payer(w, 'awa', a); await w.api(rappel(w), { b: { status: 'SUCCESSFUL' } }); return p.commande; };
  const a = await o('acces_rp'), b = await o('acces_rp'), s = await o('sac_petit'), v = async (x = '') => w.api('/api/admin/ventes?du=2026-12-25&au=2026-12-25' + x, { j: 'chef' }), st = (x = '') => w.api('/api/admin/stats?du=2026-12-25&au=2026-12-25' + x, { j: 'chef' });
  const l = (await v()).ventes, de = (id) => l.find((x) => x.id === id); assert.equal(l.length, 3);
  assert.deepEqual([de(a).jours, de(a).fin - de(a).paye, de(b).fin - de(a).fin], [7, 7 * J, 7 * J]); assert.deepEqual([de(s).jours, de(s).fin], [0, null]);
  assert.deepEqual((await v('&article=sac_petit')).ventes.map((x) => x.id), [s]);
  assert.deepEqual([(await st()).nombre, (await st('&article=acces_rp')).nombre, (await st('&article=sac_petit')).total, (await st()).enCours.acces_rp], [3, 2, 665, 1]);
  assert.equal((await v('&article=x%27')).c, 400);
});
essai('back office : chercher un joueur, résilier son accès sans toucher à l’historique, rétablir une erreur', async (w) => {
  const J = 86400000, P = '/api/admin/joueurs/', o = async (j, a) => { const p = await payer(w, j, a); await w.api(rappel(w), { b: { status: 'SUCCESSFUL' } }); return p.commande; };
  const a = await o('awa', 'acces_rp'); await o('bou_b', 'acces_rp'); const chef = (c, b) => w.api(P + c, { j: 'chef', b }), noms = async (texte) => (await chef('chercher', { texte })).joueurs.map((x) => x.uid).sort();
  for (const t of ['awa@y.z', 'AWA@', a, 'awa']) assert.deepEqual(await noms(t), ['awa'], t);
  for (const t of ['77 123 45 67', '+221771234567', '4567']) assert.deepEqual(await noms(t), ['awa', 'bou_b'], t);
  assert.deepEqual(await noms('u_b@'), ['bou_b']); for (const t of ['%%%', '___', "' OR 1=1", 'é%é', '799999999']) assert.deepEqual(await noms(t), [], t);
  assert.equal((await chef('chercher', { texte: 'a' })).c, 400);
  for (const c of ['chercher', 'resilier', 'retablir']) for (const j of ['awa', 'fauxchef', undefined]) assert.ok([401, 403].includes((await w.api(P + c, { j, b: { texte: 'awa', uid: 'awa', quoi: 'rp', id: 1 } })).c));
  const st = () => w.api('/api/admin/stats?du=2026-12-25&au=2027-01-25', { j: 'chef' }), avant = await st(), fin = (await w.api('/api/moi', { j: 'awa' })).rpJusqua;
  w.avance(2 * J);
  const r = await Promise.all([1, 2, 3].map(() => chef('resilier', { uid: 'awa', quoi: 'rp' }))); assert.deepEqual(r.map((x) => x.c).sort(), [200, 409, 409]);
  const f = r.find((x) => x.c === 200); assert.equal(f.achats.length, 1); assert.equal(f.achats[0].statut, 'PAYE'); assert.ok(f.achats[0].resilie); assert.equal(f.resiliations[0].avant, fin);
  const s2 = await st(); assert.deepEqual([s2.total, s2.net, s2.nombre, avant.enCours.acces_rp, s2.enCours.acces_rp], [avant.total, avant.net, avant.nombre, 2, 1]);
  w.avance(1000); const moi = await w.api('/api/moi', { j: 'awa' }); assert.ok(moi.rpJusqua < fin - 4 * J); assert.equal(moi.rpRequis, true);
  await w.api('/api/callback/' + a + '/' + (await base.vente(a)).jeton, { b: { status: 'SUCCESSFUL' } }); assert.equal((await w.api('/api/moi', { j: 'awa' })).rpJusqua, moi.rpJusqua);      // un vieux retour ne rend pas l'accès
  assert.equal((await chef('retablir', { uid: 'bou_b', id: f.resiliations[0].id })).c, 409);
  const b = await chef('retablir', { uid: 'awa', id: f.resiliations[0].id }); assert.equal(b.rpJusqua, fin + 1000); assert.deepEqual([b.achats[0].resilie, b.achats[0].fin], [null, fin + 1000]); assert.equal((await chef('retablir', { uid: 'awa', id: f.resiliations[0].id })).c, 409);
  await chef('resilier', { uid: 'awa', quoi: 'rp' }); await o('awa', 'acces_rp'); const n = (await chef('chercher', { texte: 'awa' })).joueurs[0]; assert.ok(n.rpJusqua > fin); assert.deepEqual(n.achats.map((x) => !!x.resilie), [false, true]);
  assert.equal((await chef('resilier', { uid: 'awa', quoi: 'magal' })).c, 400); assert.equal((await chef('resilier', { uid: 'awa', quoi: 'sans_pub' })).c, 409);
});
essai('foule : 300 paiements dans la même milliseconde, puis un joueur qui achète et dépense en même temps', async (w) => {
  const p = await Promise.all(Array.from({ length: 300 }, (_, i) => payer(w, 'j' + i, 'acces_rp'))); assert.deepEqual([...new Set(p.map((x) => x.c))], [200]); assert.equal(new Set(p.map((x) => x.commande)).size, 300);
  const l = w.it.recu.filter((x) => x.m === 'PUT').map((x) => new URL(x.b.callback).pathname), r = await Promise.all(l.flatMap((c) => [1, 2, 3].map(() => w.api(c, { b: { status: 'SUCCESSFUL' } })))); assert.ok(r.every((x) => x.c === 200));
  const j = await base.q('SELECT COUNT(*) n, COUNT(DISTINCT rpJusqua) d FROM joueurs WHERE rpJusqua > 0'); assert.deepEqual([j[0].n, j[0].d], [300, 1]);
  const m = []; for (let k = 0; k < 6; k++) { await payer(w, 'solo', 'magal_2'); m.push(rappel(w)); }
  const z = await Promise.all([...m.flatMap((c) => [1, 2, 3, 4, 5].map(() => w.api(c, { b: { status: 'SUCCESSFUL' } }))), ...Array.from({ length: 40 }, (_, i) => w.api('/api/moi/utiliser', { j: 'solo', b: { quoi: 'magal', cle: 'cle-foule-' + (i >> 1) } }))]);
  assert.ok(z.every((x) => x.c === 200)); assert.equal((await base.joueur('solo')).magal + (await base.q("SELECT COUNT(*) n FROM prises WHERE uid = 'solo'"))[0].n, 12);
});
essai('logs du jeu : appareil, compte, réponse et raison du refus ; ni preuve, ni numéro, ni e-mail', async (w) => {
  const dits = [], vrai = console.log; console.log = (x) => dits.push(String(x)); const tel = { 'User-Agent': 'OusmaneSonko/1.55 IOS/26.1', 'X-Lamb-Etat': 'v1.55 connecte=1 session=0' };
  try {
    await fetch(w.moi + '/api/reglages', { headers: tel }); await fetch(w.moi + '/api/moi', { headers: tel }); await fetch(w.moi + '/api/moi', { headers: { ...tel, Authorization: 'Bearer secret-faux' } });
    const p = await payer(w, 'awa', 'acces_rp'); for (let k = 0; k < 3; k++) await w.api('/api/paiements/' + p.commande, { j: 'awa' });
    await w.api(rappel(w), { b: { status: 'SUCCESSFUL' } }); await w.api('/api/paiements/' + p.commande, { j: 'awa' }); await fetch(w.moi + '/api/moi', { headers: { ...tel, Authorization: 'Bearer ok-awa' } }); await w.api('/api/admin/infos', { j: 'chef' });
  } finally { console.log = vrai; }
  const l = dits.filter((x) => x.startsWith('[jeu]')); assert.equal(l.length, 7, l.join('\n'));
  assert.match(l[0], /iPhone GET \/api\/reglages -> 200 .*pubs oui, tout gratuit non.*état v1\.55 connecte=1 session=0/); assert.match(l[1], /-> 401 .*non connecté.*aucune preuve/); assert.match(l[2], /-> 401 .*preuve de compte refusée/);
  assert.match(l[3], /commande lambji_/); assert.match(l[4], /statut ATTENTE/); assert.match(l[5], /statut PAYE/); assert.match(l[6], /compte awa \| accès RP jusqu'au 2027-01-01 10:00, RP à payer oui, sans pub non/);
  assert.ok(!/secret-faux|ok-awa|771234567|@y\.z/.test(l.join()));
});
essai('un joueur Apple sans e-mail et sans achat est retrouvé par son code joueur ; une adresse connue ne s’efface pas', async (w) => {
  const h = { 'User-Agent': 'OusmaneSonko/1.55 IOS/26.1', Authorization: 'Bearer ok-Ei4IYilcGccng' }, ch = async (texte) => (await w.api('/api/admin/joueurs/chercher', { j: 'chef', b: { texte } })).joueurs;
  assert.equal((await ch('Ei4IYilc')).length, 0); assert.equal((await (await fetch(w.moi + '/api/moi', { headers: h })).json()).code, 'EI4IYILC');
  for (const t of ['EI4IYILC', 'ei4iyi', 'Ei4I Yilc', 'Ei4IYilcGccng']) { const [j, autre] = await ch(t); assert.equal(j?.uid, 'Ei4IYilcGccng', t); assert.equal(autre, undefined); assert.deepEqual([j.appareil, j.achats.length], ['iPhone', 0]); }
  await base.vu('Ei4IYilcGccng', '', 'iPhone', 5); assert.deepEqual((await ch('Ei4IYilc'))[0].emails, ['Ei4IYilcGccng@y.z']); assert.equal((await ch('Ei4I%%')).length, 0);
});
essai('nouveau compte : les achats passent de l’ancien au nouveau, une seule fois, historique compris', async (w) => {
  const J = 86400000, chef = (b, j = 'chef') => w.api('/api/admin/joueurs/deplacer', { j, b }), o = async (j, a) => { const p = await payer(w, j, a); await w.api(rappel(w), { b: { status: 'SUCCESSFUL' } }); return p.commande; };
  const a = await o('awa', 'acces_rp'); await o('awa', 'magal_2'); const fin = (await w.api('/api/moi', { j: 'awa' })).rpJusqua;
  assert.equal((await chef({ uid: 'awa', vers: 'neuf' })).c, 409); assert.equal((await w.api('/api/moi', { j: 'neuf' })).rpJusqua, 0);
  assert.equal((await chef({ uid: 'awa', vers: 'neuf' }, 'awa')).c, 403); assert.equal((await chef({ uid: 'awa', vers: 'awa' })).c, 400); assert.equal((await chef({ uid: 'awa', vers: ['neuf'] })).c, 400);
  const st = () => w.api('/api/admin/stats?du=2026-12-25&au=2027-01-25', { j: 'chef' }), avant = await st(); w.avance(2 * J);
  const r = await Promise.all([1, 2, 3].map(() => chef({ uid: 'awa', vers: 'neuf' }))); assert.deepEqual(r.map((x) => x.c).sort(), [200, 409, 409]);
  const n = await w.api('/api/moi', { j: 'neuf' }), v = await w.api('/api/moi', { j: 'awa' }); assert.deepEqual([n.rpJusqua, n.magal, v.magal], [fin, 2, 0]); assert.ok(v.rpJusqua < fin - 4 * J);
  const d = await base.dossier('neuf'); assert.equal(d.achats.length, 2); assert.equal(d.achats.find((x) => x.id === a).fin, fin); assert.equal((await base.dossier('awa')).achats.length, 0); assert.match((await base.vente(a)).journal, /déplacé du compte awa/);
  const s2 = await st(); assert.deepEqual([s2.total, s2.nombre, s2.enCours.acces_rp], [avant.total, avant.nombre, 1]);
  await o('awa', 'acces_rp'); await Promise.all([chef({ uid: 'awa', vers: 'neuf' }), chef({ uid: 'neuf', vers: 'awa' })]);
  const x = await w.api('/api/moi', { j: 'neuf' }), y = await w.api('/api/moi', { j: 'awa' }), t = fin - 5 * J; assert.equal(Math.max(0, x.rpJusqua - t) + Math.max(0, y.rpJusqua - t), 12 * J); assert.equal(x.magal + y.magal, 2);
});
essai('sans publicité : la durée se règle dans la page admin, les achats déjà faits gardent la leur', async (w) => {
  const J = 864e5, put = (b) => w.api('/api/admin/boutique', { j: 'chef', m: 'PUT', b });
  const art = async () => (await w.api('/api/boutique')).articles.find((a) => a.id === 'sans_pub_30');
  const acheter = async () => { const q = await payer(w, 'awa', 'sans_pub_30'); w.it.etat[q.commande] = [200, {}]; await w.api(rappel(w), { b: {} }); return base.vente(q.commande); };
  assert.equal((await w.api('/api/admin/boutique', { j: 'chef' })).jours_sans_pub, 30);      // rien n'est réglé : comme avant
  await put({ euros_sans_pub_30: 2.99 }); assert.equal((await art()).jours, 30); assert.match((await art()).texte, /^30 jours,/);
  const a = await acheter(); assert.equal(Number(a.fin) - Number(a.paye), 30 * J);
  assert.equal((await put({ jours_sans_pub: 1 })).jours_sans_pub, 1); assert.equal((await art()).jours, 1); assert.match((await art()).texte, /^1 jour,/);
  assert.equal((await base.joueur('awa')).sansPubJusqua, Number(a.fin));      // le premier achat n'a pas bougé
  const b = await acheter(); assert.equal(Number(b.fin) - Number(a.fin), J); assert.equal(JSON.parse(b.gain).jours, 1);      // un jour de plus, ajouté au reste
  for (const x of [0, 1.5, 367, '1']) assert.equal((await put({ jours_sans_pub: x })).c, 400);
  assert.equal((await w.api('/api/admin/boutique', { j: 'awa', m: 'PUT', b: { jours_sans_pub: 1 } })).c, 403);
});
