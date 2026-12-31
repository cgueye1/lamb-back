// Toutes les données, dans MySQL. Les tables se créent toutes seules au premier démarrage.
import mysql from 'mysql2/promise';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export const JOUR = 86400000;
/** Les accès qui durent : la case du joueur et l'article qui les donne. */
export const ACCES = { rp: ['rpJusqua', 'acces_rp'], sans_pub: ['sansPubJusqua', 'sans_pub_30'] };
export const jourDe = (ms) => new Date(ms).toISOString().slice(0, 10);      // heure de Dakar = UTC

// Prix de l'iPhone en euros (0 = pas en vente) ; commission d'InTouch en %.
const BOUTIQUE = { ouverte: true, commission: 2, arrondi: 5, euros_magal_2: 0.99, euros_sac_petit: 0.99, euros_sac_grand: 3.99, euros_sans_pub_30: 0, jours_sans_pub: 30 };
const INTOUCH = {
  agence: '', login_agent: '', password_agent: '', secure_code: '', api_username: '', api_password: '', partenaire: 'Lamb Ji', partner_id: '',
  url_paiement: 'https://api.gutouch.com/dist/api/touchpayapi/v1', url_statut: 'https://apidist.gutouch.net/apidist/sec', service_wave: 'SNPAIEMENTWAVE',
  mode_test: false,      // les achats des administrateurs sont acceptés sans passer par InTouch (montant 0)
};
// Les boutons à distance, lus par le jeu.
const JEU = { boutique_active: true, magal_payant: true, abonnement_actif: true, pubs_actives: true, pubs_combats: 2, tout_gratuit: false };
// Les comptes Google qui paient un tout petit prix, avec le vrai Wave.
const TESTEURS = { emails: [], prix: 1 };
// magal_offerts : donnés une seule fois à chaque joueur du Sénégal.
// L'accès au monde RP, pour les joueurs du Sénégal seulement (le jeu regarde le pays). prix_net = ce qu'il te reste après InTouch.
const RP = { payant: true, prix_net: 100, jours: 7, magal_offerts: 1 };
export const DEPART = { boutique: BOUTIQUE, intouch: INTOUCH, jeu: JEU, testeurs: TESTEURS, rp: RP };
export const SECRETS = ['login_agent', 'password_agent', 'secure_code', 'api_username', 'api_password'];

// Les identifiants distinguent majuscules et minuscules : sans « ascii_bin », MySQL confondrait deux joueurs.
const ID = (n) => `VARCHAR(${n}) CHARACTER SET ascii COLLATE ascii_bin NOT NULL`;
const TABLES = [
  `CREATE TABLE IF NOT EXISTS ventes (id ${ID(40)} PRIMARY KEY, uid ${ID(128)}, email VARCHAR(255), article ${ID(40)}, gain VARCHAR(255) NOT NULL,
    montant INT NOT NULL, net INT NOT NULL, statut ${ID(10)}, cree BIGINT NOT NULL, paye BIGINT, jeton ${ID(32)},
    KEY ventes_statut (statut, cree), KEY ventes_paye (paye), KEY ventes_cree (cree)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS joueurs (uid ${ID(128)} PRIMARY KEY, magal INT NOT NULL DEFAULT 0, argent BIGINT NOT NULL DEFAULT 0, sansPubJusqua BIGINT NOT NULL DEFAULT 0, rpJusqua BIGINT NOT NULL DEFAULT 0, cadeau BIGINT NOT NULL DEFAULT 0) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS prises (uid ${ID(128)}, cle ${ID(64)}, quoi ${ID(10)}, n BIGINT NOT NULL, le BIGINT NOT NULL, PRIMARY KEY (uid, cle)) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS resiliations (id INT AUTO_INCREMENT PRIMARY KEY, uid ${ID(128)}, quoi ${ID(10)}, avant BIGINT NOT NULL, le BIGINT NOT NULL, par VARCHAR(255) NOT NULL, retabli BIGINT, KEY resiliations_uid (uid)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS reglages (nom ${ID(20)} PRIMARY KEY, valeur TEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

export async function ouvrir(acces, cleSecrete) {
  const cle = createHash('sha256').update(cleSecrete).digest();
  const pool = mysql.createPool({ ...acces, connectionLimit: 5, connectTimeout: 10000, charset: 'utf8mb4', decimalNumbers: true, enableKeepAlive: true });
  try { for (const t of TABLES) await pool.query(t); } catch (e) { await pool.end().catch(() => {}); throw e; }
  // colonnes ajoutées le 25-12-2026 : les tables déjà créées la reçoivent au démarrage
  for (const a of ['ventes ADD COLUMN telephone VARCHAR(20)', 'ventes ADD COLUMN journal MEDIUMTEXT', 'ventes ADD COLUMN fin BIGINT', 'ventes ADD COLUMN resilie BIGINT', 'joueurs ADD COLUMN rpJusqua BIGINT NOT NULL DEFAULT 0', 'joueurs ADD COLUMN cadeau BIGINT NOT NULL DEFAULT 0', 'joueurs ADD COLUMN email VARCHAR(255)', 'joueurs ADD COLUMN appareil VARCHAR(12)', 'joueurs ADD COLUMN vu BIGINT NOT NULL DEFAULT 0'])
    try { await pool.query(`ALTER TABLE ${a}`); } catch (e) { if (e.code !== 'ER_DUP_FIELDNAME') { await pool.end().catch(() => {}); throw e; } }
  try { await pool.query('ALTER TABLE ventes ADD KEY ventes_uid (uid, cree)'); } catch (e) { if (e.code !== 'ER_DUP_KEYNAME') { await pool.end().catch(() => {}); throw e; } }
  // références « lambji_… » : plus longues que les premières (25-12-2026)
  try { await pool.query(`ALTER TABLE ventes MODIFY id ${ID(40)}`); } catch (e) { await pool.end().catch(() => {}); throw e; }
  const q = async (s, a = [], c = pool) => (await c.execute(s, a))[0];
  const un = async (...x) => (await q(...x))[0];

  /** Tout ou rien ; recommence si MySQL annule à cause de deux demandes en même temps. */
  async function transaction(f) {
    for (let k = 0; ; k++) {
      const c = await pool.getConnection();
      try { await c.beginTransaction(); const r = await f(c); await c.commit(); return r; }
      catch (e) { await c.rollback().catch(() => {}); if (k >= 9 || !['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(e.code)) throw e; }
      finally { c.release(); }
      await new Promise((r) => setTimeout(r, Math.random() * 20 * (k + 1)));      // sinon les mêmes demandes se bloquent encore
    }
  }
  const JOUEUR = 'SELECT magal, argent, sansPubJusqua, rpJusqua, cadeau FROM joueurs WHERE uid = ?';
  /** La fiche du joueur, réservée jusqu'à la fin de la transaction (tout de suite en écriture : « INSERT IGNORE » faisait se bloquer deux demandes). */
  const fiche = async (c, uid) => { await q('INSERT INTO joueurs (uid) VALUES (?) ON DUPLICATE KEY UPDATE uid = VALUES(uid)', [uid], c); return un(JOUEUR + ' FOR UPDATE', [uid], c); };
  const garder = (c, uid, j) => q('UPDATE joueurs SET magal = ?, argent = ?, sansPubJusqua = ?, rpJusqua = ? WHERE uid = ?', [j.magal, j.argent, j.sansPubJusqua, j.rpJusqua, uid], c);

  const chiffrer = (t) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', cle, iv); const x = Buffer.concat([c.update(t, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), x]).toString('base64'); };
  const dechiffrer = (t) => { const b = Buffer.from(t, 'base64'), d = createDecipheriv('aes-256-gcm', cle, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); };

  /** Une ligne de vente comme la page admin la montre. */
  const montrer = ({ gain, fin, ...v }) => { const g = JSON.parse(gain), jours = g.rp || g.jours || 0; return { ...v, jours, fin: jours && v.paye ? fin || v.paye + jours * JOUR : null }; };
  /** (25-12-2026) Pourquoi un paiement n'aboutit pas, lu dans ce qui est déjà gardé : le retour d'InTouch, et la page où Wave renvoie le joueur. */
  const TRACES = ", statut <> 'PAYE' AND journal LIKE '%| RETOUR (annulé) |%' annule, statut <> 'PAYE' AND journal LIKE '%| RETOUR (payé) |%' revenu, IF(statut <> 'PAYE' AND LOCATE('| CALLBACK |', journal) > 20, LEFT(SUBSTRING_INDEX(SUBSTRING(journal, LOCATE('| CALLBACK |', journal) - 20), '\n', 1), 1500), NULL) rappel, (SELECT j.appareil FROM joueurs j WHERE j.uid = ventes.uid) appareil";
  function motif({ annule, revenu, rappel, ...v }) {
    if (v.statut === 'PAYE') return v;
    const l = [], dit = /"status"\s*:\s*"([^"]{1,40})"/.exec(rappel || '')?.[1], mot = /"message"\s*:\s*"([^"]{1,200})"/.exec(rappel || '')?.[1], le = rappel ? Date.parse(rappel.slice(0, 19).replace(' ', 'T') + 'Z') : NaN;
    if (annule) l.push('Le joueur a annulé dans Wave');
    if (revenu) l.push('ALERTE : Wave l’a renvoyé comme « payé », à vérifier dans Wave');
    if (!annule && !revenu) l.push('Le joueur n’est pas revenu de la page Wave');
    if (rappel) l.push(`InTouch : ${mot || dit || 'réponse sans raison'}${Number.isFinite(le) ? `, ${Math.max(0, Math.round((le - v.cree) / 60000))} min après` : ''}`); else l.push('InTouch n’a encore rien dit');
    return { ...v, alerte: !!revenu, motif: l.join('. ') };
  }
  const LIGNE = 'id, uid, email, telephone, article, gain, montant, net, statut, cree, paye, fin, resilie';

  return {
    q, fermer: () => pool.end(),
    /** Chaque joueur connecté, même sans achat et même si Apple cache son e-mail (une adresse déjà connue n'est jamais effacée). */
    vu: (uid, email, appareil, t) => q("INSERT INTO joueurs (uid, email, appareil, vu) VALUES (?, NULLIF(?, ''), ?, ?) ON DUPLICATE KEY UPDATE email = COALESCE(VALUES(email), email), appareil = VALUES(appareil), vu = VALUES(vu)", [uid, email, appareil, t]),
    vivante: () => q('SELECT 1'),
    /** Tout ce qu'InTouch a répondu pour cette commande, pour la page admin. */
    noter: (id, l) => q("UPDATE ventes SET journal = LEFT(CONCAT(COALESCE(journal, ''), ?), 60000) WHERE id = ?", [l + '\n', id]),
    vente: (id) => un('SELECT * FROM ventes WHERE id = ?', [id]),
    joueur: async (uid) => (await un(JOUEUR, [uid])) || { magal: 0, argent: 0, sansPubJusqua: 0, rpJusqua: 0, cadeau: 0 },
    async reglage(nom) {
      const v = (await un('SELECT valeur FROM reglages WHERE nom = ?', [nom]))?.valeur;
      if (!v) return { ...DEPART[nom] };
      try { return { ...DEPART[nom], ...JSON.parse(nom === 'intouch' ? dechiffrer(v) : v) }; }
      catch { throw new Error(`réglages « ${nom} » illisibles : CLE_SECRETE a changé ? Remets l'ancienne, ou ressaisis les clés InTouch.`); }
    },
    async regler(nom, v) { let t = JSON.stringify(v); if (nom === 'intouch') t = chiffrer(t); await q('INSERT INTO reglages (nom, valeur) VALUES (?, ?) ON DUPLICATE KEY UPDATE valeur = ?', [nom, t, t]); },
    creer: (v) => q("INSERT INTO ventes (id, uid, email, article, gain, montant, net, statut, cree, jeton, telephone) VALUES (?, ?, ?, ?, ?, ?, ?, 'ATTENTE', ?, ?, ?)", [v.id, v.uid, v.email, v.article, v.gain, v.montant, v.net, v.cree, v.jeton, v.telephone || null]),
    echec: (id) => q("UPDATE ventes SET statut = 'ECHEC' WHERE id = ? AND statut <> 'PAYE'", [id]),
    enAttente: () => q("SELECT * FROM ventes WHERE statut = 'ATTENTE' ORDER BY cree"),
    /** Vrai une seule fois par vente, quoi qu'il arrive. */
    crediter: (id, t) => transaction(async (c) => {
      const v = await un('SELECT * FROM ventes WHERE id = ? FOR UPDATE', [id], c);
      if (!v || v.statut === 'PAYE') return false;
      const g = JSON.parse(v.gain), j = await fiche(c, v.uid);
      await q("UPDATE ventes SET statut = 'PAYE', paye = ? WHERE id = ?", [t, id], c);
      const n = { magal: j.magal + (g.magal || 0), argent: j.argent + (g.argent || 0), sansPubJusqua: g.jours ? Math.max(t, j.sansPubJusqua) + g.jours * JOUR : j.sansPubJusqua, rpJusqua: g.rp ? Math.max(t, j.rpJusqua) + g.rp * JOUR : j.rpJusqua };
      await garder(c, v.uid, n);
      // jusqu'à quand cet achat donne accès (il s'ajoute à ce qui reste déjà)
      if (g.rp || g.jours) await q('UPDATE ventes SET fin = ? WHERE id = ?', [g.rp ? n.rpJusqua : n.sansPubJusqua, id], c);
      return true;
    }),
    /** Les Magal offerts : une seule fois par compte (cadeau = quand). */
    offrir: (uid, n, t) => transaction(async (c) => {
      const j = await fiche(c, uid);
      if (j.cadeau || !(n > 0)) return j;
      await q('UPDATE joueurs SET magal = magal + ?, cadeau = ? WHERE uid = ?', [n, t, uid], c);
      return { ...j, magal: j.magal + n, cadeau: t };
    }),
    /** Le jeu prend un Magal, ou tout l'argent. La même clé redemandée (réseau coupé) rend la même réponse sans rien reprendre. */
    prendre: (uid, quoi, cleJeu, t) => transaction(async (c) => {
      const j = await fiche(c, uid), deja = await un('SELECT n FROM prises WHERE uid = ? AND cle = ?', [uid, cleJeu], c);
      if (deja) return { pris: deja.n, joueur: j };
      const n = quoi === 'magal' ? Math.min(1, j.magal) : j.argent;
      if (n) { j[quoi] -= n; await garder(c, uid, j); await q('INSERT INTO prises (uid, cle, quoi, n, le) VALUES (?, ?, ?, ?, ?)', [uid, cleJeu, quoi, n, t], c); }
      return { pris: n, joueur: j };
    }),
    accesRp: async (t) => (await un('SELECT COUNT(*) n FROM joueurs WHERE rpJusqua > ?', [t])).n,
    async stats(du, au, article = '', t = Date.now()) {
      const p = [Date.parse(du), Date.parse(au) + JOUR, ...(article ? [article] : [])], S = 'COUNT(*) nombre, COALESCE(SUM(montant), 0) total, COALESCE(SUM(net), 0) net', W = "FROM ventes WHERE montant > 0 AND statut = 'PAYE' AND paye >= ? AND paye < ?" + (article ? ' AND article = ?' : '');
      return {
        du, au, enCours: { acces_rp: await this.accesRp(t), sans_pub_30: (await un('SELECT COUNT(*) n FROM joueurs WHERE sansPubJusqua > ?', [t])).n }, ...await un(`SELECT ${S}, COUNT(DISTINCT uid) joueurs ${W}`, p),
        jours: await q(`SELECT DATE_FORMAT(DATE_ADD('1970-01-01 00:00:00', INTERVAL FLOOR(paye / 1000) SECOND), '%Y-%m-%d') jour, ${S} ${W} GROUP BY jour ORDER BY jour`, p),
        articles: await q(`SELECT article, ${S} ${W} GROUP BY article ORDER BY total DESC`, p),
      };
    },
    async ventes(du, au, article = '') {
      const l = await q(`SELECT ${LIGNE.replace('email', "COALESCE(NULLIF(email, ''), (SELECT j.email FROM joueurs j WHERE j.uid = ventes.uid)) email")}${TRACES} FROM ventes WHERE COALESCE(paye, cree) >= ? AND COALESCE(paye, cree) < ?` + (article ? ' AND article = ?' : '') + ' ORDER BY COALESCE(paye, cree) DESC LIMIT 5000', [Date.parse(du), Date.parse(au) + JOUR, ...(article ? [article] : [])]);
      return l.map((v) => montrer(motif(v)));
    },
    /** Joueurs trouvés par un bout d'e-mail, de numéro Wave ou de commande, ou par l'identifiant Firebase exact ; 30 au plus, les derniers actifs d'abord. */
    async chercher(texte) {
      const b = (x) => '%' + x.replace(/[\\%_]/g, '\\$&') + '%', tel = texte.replace(/[\s.()-]/g, '').replace(/^(\+|00)?221(?=7)/, '');
      // le code joueur montré dans le jeu est le début de l'UID ; majuscules et minuscules comptent peu quand on le dicte
      const code = /^[A-Za-z0-9 ]{6,128}$/.test(texte) ? texte.replace(/ /g, '').toLowerCase() + '%' : '';
      const ou = ['LOWER(uid) LIKE ?', 'email LIKE ?', 'id LIKE ?'], p = [code, b(texte), b(/^[\x20-\x7e]+$/.test(texte) ? texte : '?')];
      if (/^\d{3,9}$/.test(tel)) { ou.push('telephone LIKE ?'); p.push(b(tel)); }
      const l = await q(`SELECT uid FROM ventes WHERE ${ou.join(' OR ')} GROUP BY uid ORDER BY MAX(cree) DESC LIMIT 31`, p);
      for (const x of await q('SELECT uid FROM joueurs WHERE LOWER(uid) LIKE ? OR email LIKE ? ORDER BY vu DESC LIMIT 31', [code, b(texte)])) if (l.length < 31 && !l.some((y) => y.uid === x.uid)) l.push(x);      // jamais rien acheté
      return { joueurs: await Promise.all(l.slice(0, 30).map((x) => this.dossier(x.uid))), plus: l.length > 30 };
    },
    async dossier(uid) {
      const achats = (await q(`SELECT ${LIGNE}${TRACES} FROM ventes WHERE uid = ? ORDER BY cree DESC LIMIT 200`, [uid])).map((v) => montrer(motif(v)));
      const voir = (k) => [...new Set(achats.map((a) => a[k]).filter(Boolean))];
      const f = await un('SELECT email, appareil, vu FROM joueurs WHERE uid = ?', [uid]);
      return { uid, appareil: f?.appareil || '', vu: f?.vu || 0, emails: [...new Set([...voir('email'), ...(f?.email ? [f.email] : [])])], telephones: voir('telephone'), ...await this.joueur(uid), achats, resiliations: await q('SELECT id, quoi, avant, le, par, retabli FROM resiliations WHERE uid = ? ORDER BY id DESC', [uid]) };
    },
    /** Coupe l'accès maintenant. Les ventes restent payées, seulement marquées. Faux s'il n'y avait rien à couper. */
    resilier: (uid, quoi, par, t) => transaction(async (c) => {
      const [k, article] = ACCES[quoi], j = await un(JOUEUR + ' FOR UPDATE', [uid], c);
      if (!j || j[k] <= t) return false;
      await q('INSERT INTO resiliations (uid, quoi, avant, le, par) VALUES (?, ?, ?, ?, ?)', [uid, quoi, j[k], t, par], c);
      await q("UPDATE ventes SET resilie = ? WHERE uid = ? AND article = ? AND statut = 'PAYE' AND resilie IS NULL AND (fin IS NULL OR fin > ?)", [t, uid, article, t], c);
      await garder(c, uid, { ...j, [k]: t });
      return true;
    }),
    /** Une erreur : le joueur retrouve le temps qui lui restait, en plus de ce qu'il a racheté depuis. Une seule fois. */
    retablir: (uid, id, t) => transaction(async (c) => {
      const j = await un(JOUEUR + ' FOR UPDATE', [uid], c), r = await un('SELECT * FROM resiliations WHERE id = ? AND uid = ? FOR UPDATE', [id, uid], c);
      if (!j || !r || r.retabli) return false;
      const [k, article] = ACCES[r.quoi], fin = Math.max(t, j[k]) + (r.avant - r.le);
      await q('UPDATE resiliations SET retabli = ? WHERE id = ?', [t, id], c);
      await q('UPDATE ventes SET fin = COALESCE(fin, paye) + ?, resilie = NULL WHERE uid = ? AND article = ? AND resilie = ? AND fin IS NOT NULL', [fin - r.avant, uid, article, r.le], c);
      await q('UPDATE ventes SET resilie = NULL WHERE uid = ? AND article = ? AND resilie = ?', [uid, article, r.le], c);
      await garder(c, uid, { ...j, [k]: fin });
      return true;
    }),
    /** Le joueur a un nouveau compte (l'ancien supprimé dans Firebase, ou un autre téléphone) : tout ce qui reste à l'ancien passe au nouveau, historique compris.
     *  Le temps qui reste s'ajoute à celui du nouveau compte. Une deuxième fois, il n'y a plus rien à déplacer : faux. */
    deplacer: (de, vers, par, t) => transaction(async (c) => {
      const f = {}; for (const u of [de, vers].sort()) f[u] = await un(JOUEUR + ' FOR UPDATE', [u], c);      // toujours dans le même ordre : deux déplacements croisés ne se bloquent pas
      const a = f[de], b = f[vers]; if (!a || !b) return false;
      const n = { magal: b.magal + a.magal, argent: b.argent + a.argent }, vide = { magal: 0, argent: 0 }; let rien = !a.magal && !a.argent;
      for (const [k, article] of Object.values(ACCES)) {
        n[k] = a[k] > t ? Math.max(t, b[k]) + a[k] - t : b[k]; vide[k] = Math.min(a[k], t);
        if (a[k] > t) { rien = false; await q("UPDATE ventes SET fin = fin + ? WHERE uid = ? AND article = ? AND statut = 'PAYE' AND resilie IS NULL AND fin > ?", [n[k] - a[k], de, article, t], c); }
      }
      const v = await q("UPDATE ventes SET uid = ?, journal = LEFT(CONCAT(COALESCE(journal, ''), ?), 60000) WHERE uid = ?", [vers, `${new Date(t).toISOString()} déplacé du compte ${de} par ${par}\n`, de], c);
      if (rien && !v.affectedRows) return false;
      await q('UPDATE resiliations SET uid = ? WHERE uid = ?', [vers, de], c);
      await garder(c, vers, n); await garder(c, de, vide);
      await q('UPDATE joueurs SET cadeau = GREATEST(cadeau, ?) WHERE uid = ?', [a.cadeau, vers], c);
      return true;
    }),
    /** Copie de toutes les tables (les clés InTouch y restent chiffrées). */
    async copie() { const r = {}; for (const t of ['ventes', 'joueurs', 'prises', 'resiliations', 'reglages']) r[t] = await q(`SELECT * FROM ${t}`); return r; },
  };
}
