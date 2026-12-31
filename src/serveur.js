import { assez } from './intouch.js';
import http from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { articles, net, prixPourNet } from './articles.js';
import { ACCES, DEPART, JOUR, SECRETS, jourDe } from './base.js';
import { openapi } from './openapi.js';

class Refus extends Error { constructor(code, message) { super(message); this.code = code; } }

/** 77 123 45 67, +221771234567... -> 771234567 */
export function telephone(t) {
  const n = String(t ?? '').replace(/[\s.()-]/g, '').replace(/^(\+|00)?221(?=\d{9}$)/, '');
  return /^7\d{8}$/.test(n) ? n : null;
}

const BORNES = { commission: [0, 30], arrondi: [1, 100], pubs_combats: [1, 20], prix_net: [1, 100000], jours: [1, 366], jours_sans_pub: [1, 366], magal_offerts: [0, 10] };
/** Ne garde que les réglages connus, du bon type et dans des bornes raisonnables. */
function controler(nom, d, avant) {
  const v = { ...avant };
  for (const [k, x] of Object.entries(d)) {
    const t = typeof DEPART[nom][k];
    if (!(k in DEPART[nom])) throw new Refus(400, `Réglage inconnu : ${k}`);
    if (typeof x !== t) throw new Refus(400, `Valeur invalide : ${k}`);
    if (t === 'number') { const [a, b] = BORNES[k] || [0, 200]; if (!(x >= a && x <= b)) throw new Refus(400, `${k} : entre ${a} et ${b}`); }
    if (['arrondi', 'pubs_combats', 'prix_net', 'jours', 'jours_sans_pub', 'magal_offerts'].includes(k) && !Number.isInteger(x)) throw new Refus(400, `${k} : nombre entier`);
    if (t === 'string') {
      const s = x.trim();
      if (SECRETS.includes(k) && !s) continue;                     // vide = inchangé
      if (k.startsWith('url_') && !/^https:\/\/([a-z0-9-]+\.)*gutouch\.(com|net)\//i.test(s)) throw new Refus(400, `${k} : adresse https de gutouch.com ou gutouch.net`);
      v[k] = k.startsWith('url_') ? s.replace(/\/+$/, '') : s;
    } else v[k] = x;
  }
  return v;
}

const STATIQUE = new URL('../public/', import.meta.url);
const SWAGGER = dirname(createRequire(import.meta.url).resolve('swagger-ui-dist/package.json'));
const HTML = 'text/html; charset=utf-8', JS = 'text/javascript; charset=utf-8', CSS = 'text/css; charset=utf-8';
const PAGES = {
  '/': [new URL('index.html', STATIQUE), HTML], '/boutique.js': [new URL('boutique.js', STATIQUE), JS], '/commun.js': [new URL('commun.js', STATIQUE), JS],
  '/admin': [new URL('admin.html', STATIQUE), HTML], '/admin.js': [new URL('admin.js', STATIQUE), JS],
  '/confidentialite': [new URL('confidentialite.html', STATIQUE), HTML],
  '/docs': [new URL('docs.html', STATIQUE), HTML], '/docs.js': [new URL('docs.js', STATIQUE), JS],
  '/docs/swagger-ui.css': [join(SWAGGER, 'swagger-ui.css'), CSS], '/docs/swagger-ui-bundle.js': [join(SWAGGER, 'swagger-ui-bundle.js'), JS],
};
const CSP = "default-src 'self'; script-src 'self' https://www.gstatic.com https://apis.google.com; connect-src 'self' https://*.googleapis.com https://www.gstatic.com; frame-src https://*.firebaseapp.com https://accounts.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

/** base, intouch et qui(jeton) sont donnés de l'extérieur : les essais mettent des faux à la place. */
export function serveur({ base, intouch, qui, env = process.env, horloge = Date.now }) {
  const site = (env.SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
  const admins = (env.ADMIN_EMAILS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  /** L'adresse de contact de la page de confidentialité (CONTACT_EMAIL) ; sinon l'assistance de l'App Store. */
  const contact = (t) => {
    const m = /^[^\s<>"'&@]+@[^\s<>"'&@]+$/.test(env.CONTACT_EMAIL || '') ? env.CONTACT_EMAIL : '';
    return t.replace('%CONTACT_FR%', () => (m ? `E-mail : <a href="mailto:${m}">${m}</a>` : "Utilise le lien « Assistance » de la page de Lamb Ji sur l'App Store."))
      .replace('%CONTACT_EN%', () => (m ? `Contact: <a href="mailto:${m}">${m}</a>` : 'Contact: use the "App Support" link on the App Store page of Lamb Ji.'));
  };
  const vus = new Map();           // commande en attente -> heure de la dernière vérification
  const essais = new Map();        // uid -> heures des derniers paiements demandés
  const enCours = new Map();       // une seule vérification à la fois par commande

  const revenus = new Set();       // le joueur est revenu de Wave : un échec est alors définitif
  const details = new Map();       // commande -> dernière réponse d'InTouch, pour la page admin

  /** à la main : le bouton « Revérifier ». Sinon c'est le retour d'InTouch qui décide, et rien n'est demandé sans code partenaire. */
  async function verifier(v, main = false) {
    if (main || await intouch.verifie()) return demander(v);
    vus.set(v.id, horloge());
    if (horloge() - v.cree > 2 * JOUR) { await base.echec(v.id); return 'ECHEC'; }
    return 'INJOIGNABLE';
  }

  function demander(v) {
    if (enCours.has(v.id)) return enCours.get(v.id);
    vus.set(v.id, horloge());
    const p = (async () => {
      const s = await intouch.statut(v.id, v.montant); details.set(v.id, intouch.detailStatut || ''); const age = horloge() - v.cree;
      if (s === 'PAYE') {
        if (await base.crediter(v.id, horloge())) console.log(`[vente] ${v.id} payée : ${v.article}, ${v.montant} FCFA`);
        return 'PAYE';
      }
      // « échec » dans les premières minutes : le joueur est peut-être encore dans Wave
      if ((s === 'ECHEC' && (age > 5 * 60000 || revenus.has(v.id))) || age > 2 * JOUR) { await base.echec(v.id); return 'ECHEC'; }
      return s === 'INJOIGNABLE' ? 'INJOIGNABLE' : 'ATTENTE';
    })().finally(() => enCours.delete(v.id));
    enCours.set(v.id, p);
    return p;
  }

  /** Si le callback se perd, le serveur demande lui-même : souvent au début, puis de moins en moins. */
  async function balayer() {
    const l = await base.enAttente(), t = horloge();
    for (const id of vus.keys()) if (!l.some((v) => v.id === id)) { vus.delete(id); revenus.delete(id); details.delete(id); }
    for (const v of l) {
      const age = t - v.cree, pause = intouch.refuse ? 600000 : age < 10 * 60000 ? 20000 : age < 3600000 ? 120000 : 900000;
      if (t - (vus.get(v.id) || 0) < pause) continue;
      try { await verifier(v); } catch (e) { console.error(`[vente] ${v.id} : ${e.message}`); }
    }
  }

  async function corps(req) {
    let t = '';
    for await (const m of req) { t += m; if (t.length > 10000) throw new Refus(413, 'Trop long'); }
    let j; try { j = JSON.parse(t || '{}'); } catch { throw new Refus(400, 'JSON illisible'); }
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Refus(400, 'JSON illisible');
    return j;
  }
  async function joueur(req) {
    const j = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    if (!j) { req.motif = 'aucune preuve de compte envoyée'; throw new Refus(401, 'Connecte-toi'); }
    try { const u = await qui(j); req.compte = u; return u; } catch (e) { req.motif = `preuve de compte refusée (${e.code || e.message || 'inconnue'})`; throw new Refus(401, 'Reconnecte-toi'); }
  }
  async function admin(req) {
    const u = await joueur(req);
    if (!u.verifie || !admins.includes(u.email.toLowerCase())) throw new Refus(403, 'Ce compte n’est pas administrateur');
    return u;
  }
  /** Mode test : seulement pour un compte administrateur, sinon tout le monde aurait des achats gratuits. */
  const testeur = async (u) => u.verifie && admins.includes(u.email.toLowerCase()) && (await base.reglage('intouch')).mode_test === true;
  /** Compte de test (liste de la page admin) : vrai paiement Wave, mais à 1 F. Rend ce prix, ou 0 pour un joueur normal. */
  const petitPrix = async (u) => { if (!u.verifie) return 0; const c = await base.reglage('testeurs'); return c.emails.includes(u.email.toLowerCase()) ? c.prix : 0; };
  /** Un testeur voit tous les articles, même boutique fermée. */
  const enVente = async (essai) => { const c = await base.reglage('boutique'); return essai ? { ...c, ouverte: true, euros_sans_pub_30: c.euros_sans_pub_30 || 2.99 } : c; };
  const enRayon = async (essai) => { const c = await enVente(essai); return { c, l: articles(c, await base.reglage('rp')) }; };
  /** Le jeu ferme le monde RP seulement si ce joueur peut vraiment en acheter l'accès. */
  const rpRequis = async (essai) => (await enRayon(essai)).l.some((a) => a.id === 'acces_rp') && !(await base.reglage('jeu')).tout_gratuit;
  const fichejeu = async (u, j) => { const essai = await testeur(u) || await petitPrix(u) > 0; return { ...j, cadeau: j.cadeau ? 0 : (await base.reglage('rp')).magal_offerts, essai, code: u.uid.slice(0, 8).toUpperCase(), rpRequis: await rpRequis(essai) }; };
  function periode(url) {
    const [du, au] = ['du', 'au'].map((k) => url.searchParams.get(k)), D = /^\d{4}-\d\d-\d\d$/;
    if (!D.test(du) || !D.test(au) || Number.isNaN(Date.parse(du)) || Number.isNaN(Date.parse(au)) || du > au) throw new Refus(400, 'Dates : du=AAAA-MM-JJ et au=AAAA-MM-JJ');
    return [du, au];
  }
  const type = (url) => { const a = url.searchParams.get('article') || ''; if (!/^[a-z0-9_]{0,40}$/.test(a)) throw new Refus(400, 'Article inconnu'); return a; };
  const vueIntouch = async () => { let c; try { c = await base.reglage('intouch'); } catch { c = { ...DEPART.intouch }; } return { ...c, ...Object.fromEntries(SECRETS.map((k) => [k, ''])), remplis: SECRETS.filter((k) => c[k]) }; };
  const vueBoutique = async () => { const c = await base.reglage('boutique'); return { ...c, articles: articles(c).map(({ id, nom, prix }) => ({ id, nom, prix, net: net(prix, c.commission) })) }; };

  const vueRp = async () => { const r = await base.reglage('rp'), c = await base.reglage('boutique'), prix = prixPourNet(r.prix_net, c.commission, c.arrondi); return { ...r, prix, net: net(prix, c.commission), commission: c.commission, ouverte: c.ouverte, actifs: await base.accesRp(horloge()) }; };

  async function espaceAdmin(req, res, url, ch, m) {
    const u = await admin(req);
    let x;
    if (m === 'GET' && ch === 'stats') return base.stats(...periode(url), type(url), horloge());
    if (m === 'GET' && (x = /^ventes\/((?:lambji_)?\d{10,20})\/journal$/.exec(ch))) {
      const v = await base.vente(x[1]);
      if (!v) throw new Refus(404, 'Commande inconnue');
      return { journal: v.journal || '' };
    }
    if (m === 'GET' && ch === 'ventes') return { ventes: await base.ventes(...periode(url), type(url)) };
    if (m === 'POST' && (x = /^ventes\/((?:lambji_)?\d{10,20})\/valider$/.exec(ch))) {      // l'argent est arrivé, InTouch ne le confirme pas
      if (!await base.vente(x[1])) throw new Refus(404, 'Commande inconnue');
      if (await base.crediter(x[1], horloge())) console.log(`[vente] ${x[1]} validée à la main par ${u.email}`);
      return { statut: 'PAYE' };
    }
    if (m === 'POST' && (x = /^ventes\/((?:lambji_)?\d{10,20})\/verifier$/.exec(ch))) {
      const v = await base.vente(x[1]);
      if (!v) throw new Refus(404, 'Commande inconnue');
      const statut = v.statut === 'PAYE' ? 'PAYE' : await verifier(v, true);
      return { statut, detail: details.get(v.id) || '' };
    }
    // la recherche est dans le corps : un e-mail ou un numéro n'a rien à faire dans les journaux d'adresses
    if (m === 'POST' && ch === 'joueurs/chercher') {
      const d = await corps(req), t = typeof d.texte === 'string' ? d.texte.trim() : '';
      if (t.length < 3 || t.length > 254) throw new Refus(400, 'Écris au moins 3 lettres ou chiffres');
      return base.chercher(t);
    }
    if (m === 'POST' && (ch === 'joueurs/resilier' || ch === 'joueurs/retablir')) {
      const d = await corps(req), couper = ch.endsWith('resilier');
      if (typeof d.uid !== 'string' || !/^[\x21-\x7e]{1,128}$/.test(d.uid) || (couper ? !Object.hasOwn(ACCES, d.quoi) : !Number.isSafeInteger(d.id))) throw new Refus(400, 'Demande invalide');
      if (!await (couper ? base.resilier(d.uid, d.quoi, u.email, horloge()) : base.retablir(d.uid, d.id, horloge()))) throw new Refus(409, couper ? 'Ce joueur n’a pas d’accès en cours' : 'Déjà rétabli');
      console.log(`[admin] ${couper ? `accès ${d.quoi} résilié` : `résiliation ${d.id} annulée`} par ${u.uid}, joueur ${d.uid}`);
      return base.dossier(d.uid);
    }
    if (m === 'POST' && ch === 'joueurs/deplacer') {
      const d = await corps(req), bon = (x) => typeof x === 'string' && /^[\x21-\x7e]{1,128}$/.test(x);
      if (!bon(d.uid) || !bon(d.vers) || d.uid === d.vers) throw new Refus(400, 'Demande invalide');
      if (!await base.deplacer(d.uid, d.vers, u.email, horloge())) throw new Refus(409, 'Rien à déplacer, ou compte inconnu');
      console.log(`[admin] achats déplacés par ${u.uid}, de ${d.uid} vers ${d.vers}`);
      return base.dossier(d.vers);
    }
    if (ch === 'boutique' || ch === 'jeu' || ch === 'intouch' || ch === 'rp') {
      if (m === 'PUT') {
        const d = await corps(req);
        let avant; try { avant = await base.reglage(ch); } catch { avant = { ...DEPART[ch] }; }
        await base.regler(ch, controler(ch, d, avant));
        console.log(`[admin] ${ch} changé par ${u.uid} : ${Object.keys(d).join(', ')}`);
      } else if (m !== 'GET') throw new Refus(405, 'Méthode refusée');
      return ch === 'intouch' ? vueIntouch() : ch === 'boutique' ? vueBoutique() : ch === 'rp' ? vueRp() : base.reglage('jeu');
    }
    if (ch === 'testeurs') {
      const c = await base.reglage('testeurs');
      if (m === 'GET') return c;
      const d = await corps(req), mail = typeof d.email === 'string' ? d.email.trim().toLowerCase() : '';
      if (m === 'POST') {
        if (!/^[^\s<>"'&@,]+@[^\s<>"'&@,]+\.[a-z]{2,}$/.test(mail) || mail.length > 254) throw new Refus(400, 'Adresse invalide');
        if (c.emails.length >= 50) throw new Refus(400, '50 comptes de test au plus');
        c.emails = [...new Set([...c.emails, mail])];
      } else if (m === 'DELETE') c.emails = c.emails.filter((x) => x !== mail);
      else if (m === 'PUT') { if (!Number.isInteger(d.prix) || d.prix < 1 || d.prix > 500) throw new Refus(400, 'Prix de test : entre 1 et 500 FCFA'); c.prix = d.prix; }
      else throw new Refus(405, 'Méthode refusée');
      await base.regler('testeurs', c);
      console.log(`[admin] comptes de test changés par ${u.uid} : ${c.emails.length}, ${c.prix} F`);
      return c;
    }
    if (m === 'POST' && ch === 'intouch/essai') {
      try { const s = await intouch.statut(`lambji_${horloge()}000`, 0); return { repond: s !== 'INJOIGNABLE', code: intouch.codeStatut || 0 }; } catch (e) { throw new Refus(400, e.message); }
    }
    if (m === 'GET' && ch === 'infos') return { enAttente: (await base.enAttente()).length };
    if (m === 'GET' && ch === 'sauvegarde') {
      res.setHeader('Content-Disposition', `attachment; filename="lamb-${jourDe(horloge())}.json"`);
      return base.copie();
    }
    if (m === 'GET' && ch === 'openapi') return openapi;
    throw new Refus(404, 'Introuvable');
  }

  async function route(req, res, url) {
    const ch = url.pathname, m = req.method;
    let x;
    if (ch.startsWith('/api/admin/')) return espaceAdmin(req, res, url, ch.slice(11), m);
    if (m === 'GET' && ch === '/sante') { await base.vivante(); return { ok: true }; }
    // magal_web : les Magal sont-ils en vente sur le site ? (information)
    if (m === 'GET' && ch === '/api/reglages') return { ...await base.reglage('jeu'), magal_web: articles(await base.reglage('boutique')).some((a) => a.id === 'magal_2') };
    if (m === 'GET' && ch === '/api/boutique') {
      const u = req.headers.authorization ? await joueur(req).catch(() => null) : null, essai = !!u && await testeur(u), petit = u ? await petitPrix(u) : 0;
      return { essai, petit, articles: (await enRayon(essai || petit > 0)).l.map(({ id, nom, texte, prix, jours }) => ({ id, nom, texte, prix: petit || prix, jours })), firebase: { apiKey: env.FIREBASE_WEB_API_KEY, authDomain: `${env.FIREBASE_PROJECT_ID}.firebaseapp.com`, projectId: env.FIREBASE_PROJECT_ID } };
    }
    if (m === 'POST' && ch === '/api/paiements') {
      const u = await joueur(req), d = await corps(req);
      const essai = await testeur(u), petit = await petitPrix(u), { c, l: rayon } = await enRayon(essai || petit > 0), a = rayon.find((k) => k.id === d.article);
      if (!a) throw new Refus(400, 'Article inconnu');
      const montant = petit || a.prix, tel = telephone(d.telephone);
      if (!tel) throw new Refus(400, 'Numéro Wave invalide (exemple : 77 123 45 67)');
      const t = horloge(), l = (essais.get(u.uid) || []).filter((h) => t - h < 3600000);
      if (l.length >= 8 && !essai && !petit) throw new Refus(429, 'Trop d’essais. Réessaie dans une heure.');
      essais.set(u.uid, [...l, t]);
      const jeu = d.jeu === true ? '&jeu=1' : '';      // payé depuis le jeu : la page ne fait que le ramener dans le jeu
      const jeton = randomBytes(16).toString('hex'); let id;
      /** Deux joueurs dans la même milliseconde peuvent tirer la même référence : on en tire une autre. */
      const ecrire = async (x) => { for (let k = 0; ; k++) { id = `lambji_${t}${randomInt(100, 1000)}`; try { return await base.creer({ id, ...x }); } catch (e) { if (e.code !== 'ER_DUP_ENTRY' || k >= 9) throw e; } } };
      if (essai) {
        await ecrire({ uid: u.uid, email: u.email, article: a.id, gain: JSON.stringify(a.gain), montant: 0, net: 0, cree: t, jeton, telephone: tel });
        await base.crediter(id, t);
        console.log(`[test] ${id} acceptée sans InTouch : ${a.id}`);
        return { commande: id, lien: `${site}/?commande=${id}${jeu}` };
      }
      // écrite avant d'appeler InTouch : un paiement n'est jamais perdu
      await ecrire({ uid: u.uid, email: u.email, article: a.id, gain: JSON.stringify(a.gain), montant, net: net(montant, c.commission), cree: t, jeton, telephone: tel });
      vus.set(id, t);
      try {
        const r = await intouch.creer({ id, montant, telephone: tel, email: u.email || env.CONTACT_EMAIL || 'joueur@lamb.innov.sn', retour: `${site}/?commande=${id}${jeu}`, annulation: `${site}/?commande=${id}&annule=1${jeu}`, callback: `${site}/api/callback/${id}/${jeton}` });
        return { commande: id, lien: r.lien };
      } catch (e) {
        console.error(`[vente] ${id} non créée : ${e.name === 'Error' ? e.message : e.name}`);
        if (e.name === 'Error') await base.echec(id);      // délai dépassé : InTouch l'a peut-être créée, elle reste surveillée
        throw new Refus(502, 'Wave ne répond pas. Rien n’a été payé, réessaie.');
      }
    }
    if ((x = /^\/api\/callback\/((?:lambji_)?\d{10,20})\/([0-9a-f]{32})$/.exec(ch)) && ['POST', 'GET', 'PUT'].includes(m)) {
      // InTouch annonce lui-même le résultat. Son message suffit : l'adresse contient un secret propre à cette commande, que seul InTouch a reçu.
      // S'il n'est pas clair, on demande à InTouch.
      const v = await base.vente(x[1]);
      if (!v || v.jeton !== x[2]) { console.warn(`[retour InTouch] ${x[1]} : commande ou secret inconnu, refusé`); throw new Refus(404, 'Inconnu'); }
      let t = '', d = {};
      if (m !== 'GET') for await (const y of req) { t += y; if (t.length > 10000) throw new Refus(413, 'Trop long'); }
      try { d = JSON.parse(t); } catch { d = Object.fromEntries(new URLSearchParams(t)); }
      await intouch.noter?.(v.id, v.montant, 'CALLBACK', `${m} ${url.search} ${t}`);
      d = { ...Object.fromEntries(url.searchParams), ...(d && typeof d === 'object' ? d : {}) };
      const dit = String(d.status ?? d.errorCode ?? '').toUpperCase().slice(0, 30);
      if (v.statut === 'PAYE') return { ok: true };
      // partner_transaction_id n'est pas comparé : InTouch le coupe au « _ » (« lambji », vu le 25-12-2026). L'adresse secrète désigne déjà la commande
      const lui = d.amount == null || assez(d.amount, v.montant);
      if (lui && ['SUCCESSFUL', 'SUCCESS', '200'].includes(dit)) { if (await base.crediter(v.id, horloge())) console.log(`[vente] ${v.id} payée, annoncée par InTouch : ${v.article}, ${v.montant} FCFA`); }
      else {
        console.log(`[retour InTouch] ${v.id} : pas crédité, statut « ${dit || 'absent'} »${lui ? '' : ', montant différent'}`);
        if (await verifier(v) === 'INJOIGNABLE' && lui && ['FAILED', 'CANCELLED', 'CANCELED', 'REFUSED', 'EXPIRED'].includes(dit)) await base.echec(v.id);
      }
      return { ok: true };
    }
    if (m === 'GET' && (x = /^\/api\/paiements\/((?:lambji_)?\d{10,20})$/.exec(ch))) {
      const u = await joueur(req), v = await base.vente(x[1]);
      if (!v || v.uid !== u.uid) throw new Refus(404, 'Commande inconnue');
      const revient = url.searchParams.has('retour') && !revenus.has(v.id);      // il vient de rentrer de Wave : on demande tout de suite
      if (revient) revenus.add(v.id);
      if (v.statut !== 'ATTENTE') return { statut: v.statut };
      const s = revient || horloge() - (vus.get(v.id) || 0) > (intouch.refuse ? 60000 : 4000) ? await verifier(v) : 'ATTENTE';
      return { statut: s === 'INJOIGNABLE' ? 'ATTENTE' : s };
    }
    if (m === 'GET' && ch === '/api/moi') { const u = await joueur(req); await base.vu(u.uid, u.email, quel(String(req.headers['user-agent'] || '')), horloge()); return fichejeu(u, await base.joueur(u.uid)); }
    if (m === 'POST' && ch === '/api/moi/cadeau') {      // le jeu le demande pour un joueur du Sénégal
      const u = await joueur(req);
      return fichejeu(u, await base.offrir(u.uid, (await base.reglage('rp')).magal_offerts, horloge()));
    }
    if (m === 'POST' && ch === '/api/moi/utiliser') {
      const u = await joueur(req), d = await corps(req);
      if (!['magal', 'argent'].includes(d.quoi) || !/^[A-Za-z0-9-]{8,64}$/.test(d.cle || '')) throw new Refus(400, 'Demande invalide');
      const r = await base.prendre(u.uid, d.quoi, d.cle, horloge());
      return { pris: r.pris, ...await fichejeu(u, r.joueur) };
    }
    if (ch.startsWith('/api/callback')) console.warn(`[retour InTouch] adresse non comprise : ${m} ${ch.replace(/[0-9a-f]{32}/, '…').slice(0, 200)}`);
    throw new Refus(404, 'Introuvable');
  }

  const quel = (ua) => (/iphone|ipad|\bios\b|darwin|cfnetwork/i.test(ua) ? 'iPhone' : /android/i.test(ua) ? 'Android' : /mozilla/i.test(ua) ? 'navigateur' : 'autre');
  /** Une ligne par appel du jeu (LOGS_JEU=non pour couper) : appareil, compte, durée, réponse. Jamais la preuve de compte, le numéro Wave ni l'adresse e-mail. */
  const attentes = new Map();      // commande déjà dite « ATTENTE » : le jeu redemande toutes les 3 secondes
  function noterJeu(req, code, debut, r) {
    const [ch] = String(req.url).split('?');
    if (env.LOGS_JEU === 'non' || !ch.startsWith('/api/') || ch.startsWith('/api/admin/') || ch.startsWith('/api/callback')) return;
    if (r?.statut) { if (r.statut === 'ATTENTE' && attentes.has(ch)) return; if (r.statut === 'ATTENTE') attentes.set(ch, 1); else attentes.delete(ch); if (attentes.size > 1000) attentes.clear(); }
    const ua = String(req.headers['user-agent'] || ''), appareil = quel(ua);
    const date = (t) => (t > horloge() ? `jusqu'au ${new Date(t).toISOString().slice(0, 16).replace('T', ' ')}` : 'non'), d = [];
    if (r && 'rpJusqua' in r) d.push(`accès RP ${date(r.rpJusqua)}`, `RP à payer ${r.rpRequis ? 'oui' : 'non'}`, `sans pub ${date(r.sansPubJusqua)}`, `Magal ${r.magal}`, `argent ${r.argent}`);
    if (r && 'pris' in r) d.push(`pris ${r.pris}`);
    if (r?.articles) d.push(`articles ${r.articles.map((a) => `${a.id}=${a.prix}F`).join(' ') || 'aucun'}`);
    if (r && 'pubs_actives' in r) d.push(`pubs ${r.pubs_actives ? 'oui' : 'non'}`, `tout gratuit ${r.tout_gratuit ? 'oui' : 'non'}`, `boutique ${r.boutique_active ? 'oui' : 'non'}`);
    if (r?.commande) d.push(`commande ${r.commande}`);
    if (r?.statut) d.push(`statut ${r.statut}`);
    if (r?.erreur) d.push(`REFUSÉ : ${r.erreur}`);
    if (req.motif) d.push(req.motif);
    const etat = String(req.headers['x-lamb-etat'] || '').replace(/[^\x20-\x7e]/g, '').slice(0, 200);
    if (etat) d.push(`état ${etat}`);
    console.log(`[jeu] ${appareil} ${req.method} ${ch.replace(/[^\w/.-]/g, '').slice(0, 80)} -> ${code} en ${Date.now() - debut} ms | compte ${req.compte?.uid || 'non connecté'} | ${d.join(', ') || 'ok'} | ${ua.replace(/[^\x20-\x7e]/g, '').slice(0, 90)}`);
  }

  const serveurHttp = http.createServer(async (req, res) => {
    const debut = Date.now();
    for (const [k, v] of Object.entries({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': CSP })) res.setHeader(k, v);
    try {
      const url = new URL(req.url, 'http://x');
      const page = req.method === 'GET' && Object.hasOwn(PAGES, url.pathname) && PAGES[url.pathname];
      const cde = url.pathname === '/' && url.searchParams.get('commande');
      if (page && /^(lambji_)?\d{10,20}$/.test(cde || '')) base.vente(cde).then((v) => v && intouch.noter?.(v.id, v.montant, url.searchParams.has('annule') ? 'RETOUR (annulé)' : 'RETOUR (payé)', url.search)).catch(() => {});
      if (page) { let f = await readFile(page[0]); if (url.pathname === '/confidentialite') f = contact(f.toString()); res.setHeader('Content-Type', page[1]); res.setHeader('Cache-Control', 'no-cache'); res.end(f); return; }
      const r = await route(req, res, url);
      noterJeu(req, 200, debut, r);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(r));
    } catch (e) {
      if (!(e instanceof Refus)) console.error(`[erreur] ${req.method} ${String(req.url).split('?')[0].replace(/[0-9a-f]{32}/, '…')} : ${e.message}`);
      res.statusCode = e instanceof Refus ? e.code : 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      const r = { erreur: e instanceof Refus ? e.message : 'Erreur du serveur' };
      noterJeu(req, res.statusCode, debut, r);
      res.end(JSON.stringify(r));
    }
  });
  return { http: serveurHttp, balayer };
}
