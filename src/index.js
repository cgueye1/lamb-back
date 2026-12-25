import { ouvrir } from './base.js';
import { chercheur, connexion } from './connexion.js';
import { intouch } from './intouch.js';
import { serveur } from './serveur.js';

const env = process.env, stop = (t) => { console.error(t); process.exit(1); };
const manque = ['SITE_URL', 'FIREBASE_PROJECT_ID', 'FIREBASE_WEB_API_KEY', 'ADMIN_EMAILS', 'CLE_SECRETE', 'DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'].filter((k) => !env[k]);
if (manque.length) stop('Variables manquantes : ' + manque.join(', '));
if (env.CLE_SECRETE.length < 32) stop('CLE_SECRETE : au moins 32 caractères (openssl rand -hex 32)');

const acces = { host: env.DB_HOST, port: Number(env.DB_PORT || 3306), database: env.DB_NAME, user: env.DB_USER, password: env.DB_PASSWORD };
let base;
for (let k = 1; !base; k++) {
  try {
    // chiffrée si MySQL le propose (certificat fait par MySQL lui-même) ; sinon, simple connexion interne
    base = await ouvrir({ ...acces, ssl: { rejectUnauthorized: false } }, env.CLE_SECRETE)
      .catch((e) => { if (e.code !== 'HANDSHAKE_NO_SSL_SUPPORT') throw e; return ouvrir({ ...acces, allowPublicKeyRetrieval: true }, env.CLE_SECRETE); });
  }
  catch (e) { console.error(`MySQL ${acces.host}:${acces.port}/${acces.database} ne répond pas (${e.code || e.message}), essai ${k}/10`); if (k >= 10) process.exit(1); await new Promise((r) => setTimeout(r, 3000)); }
}

// Premier démarrage : les clés InTouch des variables sont enregistrées (chiffrées) ; ensuite, seule la page admin les change.
const cles = await base.reglage('intouch').catch((e) => { console.error(e.message); return null; });
if (cles && !cles.agence && env.INTOUCH_AGENCE) {
  for (const k of ['agence', 'login_agent', 'password_agent', 'secure_code', 'api_username', 'api_password']) cles[k] = (env['INTOUCH_' + k.toUpperCase()] || '').trim();
  await base.regler('intouch', cles);
  console.log('[intouch] clés enregistrées dans la base');
}

const s = serveur({ base, intouch: intouch(() => base.reglage('intouch'), base.noter), qui: connexion(env.FIREBASE_PROJECT_ID, undefined, chercheur(env.FIREBASE_WEB_API_KEY)), env });
let occupe = false;
setInterval(async () => { if (occupe) return; occupe = true; try { await s.balayer(); } catch (e) { console.error(e.message); } occupe = false; }, 10000);
s.http.listen(Number(env.PORT || 3000), () => console.log('Lamb Ji boutique : prête'));
process.on('SIGTERM', () => { s.http.close(async () => { await base.fermer(); process.exit(0); }); s.http.closeIdleConnections(); });
