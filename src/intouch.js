// InTouch (TouchPay), Wave seulement. Les clés restent sur le serveur et ne sont jamais écrites dans les journaux.
import { createHash, randomBytes } from 'node:crypto';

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

  return {
    /** Crée le paiement ; renvoie l'adresse Wave où envoyer le joueur. */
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
      if (r.status < 200 || r.status > 299 || !/^https:\/\//.test(j.payment_url || '')) {
        throw new Error(`InTouch refuse (HTTP ${r.status}) : ${String(j.detailMessage || 'sans détail').slice(0, 200)}`);
      }
      return { lien: j.payment_url, idInTouch: j.idFromGU || null };
    },

    /** Demande à InTouch la vérité sur un paiement : PAYE, ECHEC, ATTENTE ou INJOIGNABLE. */
    async statut(id, montant) {
      const c = await reglages(), agence = c.agence, cle = c.secure_code;
      let r, j = {};
      try {
        r = await fetch(`${c.url_statut}/${encodeURIComponent(agence)}/check_status`, {
          method: 'POST', signal: AbortSignal.timeout(10000),
          headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${agence}:${cle}`).toString('base64') },
          body: JSON.stringify({ partner_id: agence, partner_transaction_id: id, login_api: agence, password_api: cle }),
        });
        try { j = JSON.parse(await r.text()) || {}; } catch { /* corps vide */ }
      } catch (e) {
        console.warn(`[intouch] statut de ${id} injoignable (${e.name}). Si cela dure : faire autoriser l'adresse IP du serveur par InTouch.`);
        return 'INJOIGNABLE';
      }
      const s = String(j.status ?? '').toUpperCase();
      console.log(`[intouch] statut de ${id} : HTTP ${r.status} ${s}`);
      if (r.status === 200 && ['', '200', 'SUCCESS', 'SUCCESSFUL'].includes(s)) {
        if (j.amount != null && Number(j.amount) < montant) { console.error(`[intouch] ${id} : montant reçu ${j.amount} au lieu de ${montant}, NON crédité`); return 'ATTENTE'; }
        return 'PAYE';
      }
      if (r.status === 400 || ['FAILED', 'CANCELLED', 'CANCELED', 'REFUSED', 'EXPIRED'].includes(s)) return 'ECHEC';
      if ([401, 403].includes(r.status)) return 'INJOIGNABLE';
      return 'ATTENTE';
    },
  };
}
