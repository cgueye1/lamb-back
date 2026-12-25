// La connexion Google (Android) ou Apple (iPhone) du jeu (Firebase Authentication). Seulement les clés publiques de Google : aucun fichier secret.
import { createRemoteJWKSet, jwtVerify } from 'jose';

export function connexion(projet, cles = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'))) {
  return async (jeton) => {
    const { payload: p } = await jwtVerify(jeton, cles, { algorithms: ['RS256'], audience: projet, issuer: `https://securetoken.google.com/${projet}` });
    if (!p.sub || p.firebase?.sign_in_provider === 'anonymous') throw new Error('compte refusé');
    return { uid: p.sub, email: p.email || '', verifie: p.email_verified === true && ['google.com', 'apple.com'].includes(p.firebase?.sign_in_provider) };
  };
}
