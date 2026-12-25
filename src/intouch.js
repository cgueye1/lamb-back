// InTouch (TouchPay), Wave seulement. Les clés restent sur le serveur et ne sont jamais écrites dans les journaux.
import { createHash, randomBytes } from 'node:crypto';

/** Le montant annoncé suffit-il ? InTouch peut le donner sans sa commission : 10 % de marge, 1 F au moins (essais à 1 F). */
export const assez = (recu, montant) => Number(recu) >= montant - Math.max(1, montant * 0.1);

const md5 = (s) => createHash('md5').update(s).digest('hex');

/** Réponse à un défi « Digest » (InTouch peut la demander à la création du paiement). */
export function digest(defi, methode, chemin, utilisateur, motDePasse, cnonce = randomBytes(8).toString('hex')) {
  const p = {};
  for (const [, k, a, b] of defi.matchAll(/(\w+)=(?:"([^"]*)"|([^\s,]+))/g)) p[k.toLowerCase()] = a ?? b;
  const nc = '00000001';
  const ha1 = md5(`${utilisateur}:${p.realm}:${motDePasse}`);
  const ha2 = md5(`${methode}:${chemin}`);
  const qop = (p.qop || '').split(',').map((x) => x.trim()).includes('auth') ? 'auth' : '';
  const r = qop ? md5(`${ha1}:${p.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${p.nonce}:${ha2}`);
  return `Digest username="${utilisateur}", realm="${p.realm}", nonce="${p.nonce}", uri="${chemin}", response="${r}"`
    + (qop ? `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"` : '') + (p.opaque ? `, opaque="${p.opaque}"` : '');
}

/** reglages() : les clés saisies dans la page admin. */
export function intouch(lire) {
  const reglages = async () => {
    const c = await lire(), vide = ['agence', 'login_agent', 'password_agent', 'secure_code'].filter((k) => !c[k]);
    if (vide.length) throw new Error('clés InTouch à remplir dans la page admin : ' + vide.join(', '));
    return c;
  };

  let voie = '';           // les identifiants que la vérification accepte
  return {
    detailStatut: '',
    codeStatut: 0,      // dernière réponse HTTP de la vérification (0 : aucune réponse)

    /** Crée le paiement ; renvoie l'adresse Wave où envoyer le joueur : page https ou lien profond wave:// qui ouvre l'application. */
    async creer({ id, montant, telephone, email, retour, annulation, callback }) {
      const c = await reglages();
      const url = new URL(`${c.url_paiement}/${encodeURIComponent(c.agence)}/transaction`);
      url.searchParams.set('loginAgent', c.login_agent);
      url.searchParams.set('passwordAgent', c.password_agent);
      const corps = JSON.stringify({
        idFromClient: id,
        additionnalInfos: {
          recipientEmail: email, recipientFirstName: 'Joueur', recipientLastName: 'Lamb Ji', destinataire: telephone,
          partner_name: c.partenaire, return_url: retour, cancel_url: annulation, currency: 'XOF',
        },
        amount: montant, callback, recipientNumber: telephone, serviceCode: c.service_wave,
      });
      const envoi = (auth) => fetch(url, {
        method: 'PUT', body: corps, redirect: 'manual', signal: AbortSignal.timeout(30000),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(auth ? { Authorization: auth } : {}) },
      });
      let r = await envoi();
      const defi = r.headers.get('www-authenticate') || '';
      if (r.status === 401 && c.api_username) {
        await r.arrayBuffer();
        r = await envoi(/^digest/i.test(defi)
          ? digest(defi, 'PUT', url.pathname + url.search, c.api_username, c.api_password)
          : 'Basic ' + Buffer.from(`${c.api_username}:${c.api_password}`).toString('base64'));
      }
      const texte = await r.text();
      let j = {};
      try { j = JSON.parse(texte); } catch { /* réponse illisible : traitée comme un refus */ }
      // InTouch annonce ses refus avec un code HTTP 300
      if (r.status < 200 || r.status > 299 || !/^(https|wave):\/\//i.test(j.payment_url || '')) {
        throw new Error(`InTouch refuse (HTTP ${r.status}) : ${String(j.detailMessage || 'sans détail').slice(0, 200)}`);
      }
      return { lien: j.payment_url, idInTouch: j.idFromGU || null };
    },

    /** Demande à InTouch la vérité sur un paiement : PAYE, ECHEC, ATTENTE ou INJOIGNABLE. */
    async statut(id, montant) {
      const c = await reglages(), agence = c.agence;
      let r, j = {};
      this.codeStatut = 0; this.detailStatut = '';
      // InTouch n'accepte pas les mêmes identifiants pour toutes les agences : si l'un est refusé (401, 403), on essaie le suivant,
      // et celui qui marche est gardé. Une vérification ne fait que lire : elle ne paie et ne crée rien.
      const A = [agence, c.secure_code], G = [c.login_agent, c.password_agent], P = [c.api_username, c.api_password];
      const voies = [['agence + secure_code', A, A], ['API + agent', P, G], ['API + API', P, P], ['agent + agent', G, G], ['API + secure_code', P, A]].filter(([, x, y]) => x[0] && x[1] && y[0] && y[1]);
      const url = new URL(`${c.url_statut}/${encodeURIComponent(agence)}/check_status`), k0 = voies.findIndex(([n]) => n === voie);
      if (k0 > 0) voies.unshift(...voies.splice(k0, 1));
      try {
        for (const [nom, entete, dedans] of voies) {
          const envoi = (auth) => fetch(url, {
            method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json', Authorization: auth },
            body: JSON.stringify({ partner_id: agence, partner_transaction_id: id, login_api: dedans[0], password_api: dedans[1] }),
          });
          r = await envoi('Basic ' + Buffer.from(entete.join(':')).toString('base64'));
          const defi = r.headers.get('www-authenticate') || '';
          if (r.status === 401 && /^digest/i.test(defi)) { await r.arrayBuffer(); r = await envoi(digest(defi, 'POST', url.pathname, entete[0], entete[1])); }
          const texte = await r.text();
          j = {}; try { j = JSON.parse(texte) || {}; } catch { /* corps vide */ }
          this.codeStatut = r.status;
          if (![401, 403].includes(r.status)) { if (voie !== nom) console.log(`[intouch] vérification acceptée avec : ${nom}`); voie = nom; break; }
          this.detailStatut += `${nom} : ${r.status} ; `;
        }
      } catch (e) {
        this.codeStatut = 0;
        console.warn(`[intouch] statut de ${id} injoignable (${e.name}). Si cela dure : faire autoriser l'adresse IP du serveur par InTouch.`);
        this.detailStatut = `pas de réponse (${e.name})`;
        return 'INJOIGNABLE';
      }
      if (this.detailStatut && [401, 403].includes(r.status)) console.warn(`[intouch] identifiants refusés pour la vérification. ${this.detailStatut}`);
      const s = String(j.status ?? '').toUpperCase();
      console.log(`[intouch] statut de ${id} : HTTP ${r.status} ${s}`);
      this.detailStatut = `HTTP ${r.status} ${s.slice(0, 30)}` + (j.amount != null ? `, montant ${String(j.amount).slice(0, 12)}` : '') + (this.detailStatut && [401, 403].includes(r.status) ? ` (${this.detailStatut})` : '');
      // (InTouch peut annoncer le montant sans sa commission : 10 % de marge)
      if (r.status === 200 && ['', '200', 'SUCCESS', 'SUCCESSFUL'].includes(s)) {
        if (j.amount != null && !assez(j.amount, montant)) { console.error(`[intouch] ${id} : montant reçu ${j.amount} au lieu de ${montant}, NON crédité`); return 'ATTENTE'; }
        return 'PAYE';
      }
      if (r.status === 400 || ['FAILED', 'CANCELLED', 'CANCELED', 'REFUSED', 'EXPIRED'].includes(s)) return 'ECHEC';
      if ([401, 403].includes(r.status)) return 'INJOIGNABLE';
      // une réponse qui ne dit rien du paiement (404, 500, mot inconnu) n'est pas « en attente » : le callback peut alors trancher
      return ['PENDING', 'INITIATED', 'PROCESSING', 'IN_PROGRESS'].includes(s) || [201, 202].includes(r.status) ? 'ATTENTE' : 'INJOIGNABLE';
    },
  };
}
