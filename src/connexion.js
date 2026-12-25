// La connexion Google (Android) ou Apple (iPhone) du jeu (Firebase Authentication). Seulement les clés publiques de Google : aucun fichier secret.
import { createRemoteJWKSet, jwtVerify } from 'jose';

/** L'e-mail que Firebase connaît par Google ou Apple quand la preuve de connexion n'en porte pas (vu le 25-12-2026 : comptes Google sans e-mail). */
export function chercheur(cleWeb, demander = fetch) {
  const su = new Map();      // uid -> { mail, fin } : un e-mail trouvé est gardé un jour, une absence dix minutes
  return async (uid, jeton) => {
    const d = su.get(uid); if (d && d.fin > Date.now()) return d.mail;
    let mail = '';
    try {
      const r = await demander(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cleWeb)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: jeton }), signal: AbortSignal.timeout(4000) });
      const u = r.ok ? (await r.json()).users?.find((x) => x.localId === uid) : null;
      if (!r.ok) console.warn(`[connexion] Firebase ne donne pas l'e-mail (HTTP ${r.status})`);
      mail = u?.email || u?.providerUserInfo?.map((x) => x.email).find(Boolean) || '';
    } catch (e) { console.warn(`[connexion] e-mail non demandé : ${e.name}`); }      // jamais une raison de refuser un joueur
    if (su.size > 5000) su.clear();
    su.set(uid, { mail, fin: Date.now() + (mail ? 86400000 : 600000) });
    return mail;
  };
}

export function connexion(projet, cles = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')), chercher = async () => '') {
  return async (jeton) => {
    const { payload: p } = await jwtVerify(jeton, cles, { algorithms: ['RS256'], audience: projet, issuer: `https://securetoken.google.com/${projet}` });
    if (!p.sub || p.firebase?.sign_in_provider === 'anonymous') throw new Error('compte refusé');
    return { uid: p.sub, email: p.email || await chercher(p.sub, jeton), verifie: !!p.email && p.email_verified === true && ['google.com', 'apple.com'].includes(p.firebase?.sign_in_provider) };
  };
}
