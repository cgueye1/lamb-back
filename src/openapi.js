const j = (schema, exemple) => ({ content: { 'application/json': { schema, ...(exemple ? { example: exemple } : {}) } } });
const o = (properties) => ({ type: 'object', properties });
const T = { type: 'string' }, N = { type: 'number' }, B = { type: 'boolean' };
const dates = ['du', 'au'].map((name) => ({ name, in: 'query', required: true, schema: { type: 'string', format: 'date' }, example: '2026-12-25' }));
const op = (tag, summary, x = {}) => ({ tags: [tag], summary, responses: { 200: { description: 'OK' }, 400: { description: 'Demande invalide' }, 401: { description: 'Pas connecté' } }, ...x });
const libre = { security: [] };
const boutique = o({ ouverte: B, commission: N, arrondi: N, euros_magal_2: N, euros_sac_petit: N, euros_sac_grand: N, euros_sans_pub_30: N, jours_sans_pub: N });
const rp = o({ payant: B, prix_net: N, jours: N, magal_offerts: N });
const jeu = o({ boutique_active: B, magal_payant: B, abonnement_actif: B, pubs_actives: B, pubs_combats: N, tout_gratuit: B });
const intouch = o(Object.fromEntries(['agence', 'login_agent', 'password_agent', 'secure_code', 'api_username', 'api_password', 'partenaire', 'partner_id', 'url_paiement', 'url_statut', 'service_wave'].map((k) => [k, T])));

export const openapi = {
  openapi: '3.0.3',
  info: { title: 'Lamb Ji : boutique', version: '1.0.0', description: 'Paiement Wave par InTouch. Les adresses « admin » demandent un compte de ADMIN_EMAILS. Cette page met ton jeton toute seule.' },
  components: { securitySchemes: { google: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  security: [{ google: [] }],
  paths: {
    '/sante': { get: op('Public', 'Le serveur marche-t-il ?', libre) },
    '/api/boutique': { get: op('Public', 'Articles en vente et prix en FCFA', libre) },
    '/api/reglages': { get: op('Public', 'Boutons à distance, lus par le jeu, et magal_web : les Magal sont-ils en vente sur le site ?', libre) },
    '/api/paiements': { post: op('Joueur', 'Créer un paiement Wave (rend le lien Wave)', { requestBody: j(o({ article: T, telephone: T }), { article: 'magal_2', telephone: '771234567' }) }) },
    '/api/paiements/{commande}': { get: op('Joueur', 'Où en est ce paiement', { parameters: [{ name: 'commande', in: 'path', required: true, schema: T }] }) },
    '/api/moi': { get: op('Joueur', 'Ce que le joueur a acheté et pas encore pris') },
    '/api/moi/utiliser': { post: op('Joueur', 'Le jeu prend un Magal ou l’argent (même clé = même réponse)', { requestBody: j(o({ quoi: { type: 'string', enum: ['magal', 'argent'] }, cle: T }), { quoi: 'magal', cle: 'une-cle-unique-1' }) }) },
    '/api/admin/stats': { get: op('Admin', 'Chiffre d’affaires, net, par jour et par article', { parameters: dates }) },
    '/api/admin/ventes': { get: op('Admin', 'Liste des ventes', { parameters: dates }) },
    '/api/admin/ventes/{commande}/verifier': { post: op('Admin', 'Redemander la vérité à InTouch', { parameters: [{ name: 'commande', in: 'path', required: true, schema: T }] }) },
    '/api/admin/joueurs/chercher': { post: op('Admin', 'Chercher un joueur : e-mail, téléphone, commande ou identifiant Firebase', { requestBody: j(o({ texte: T }), { texte: '771234567' }) }) },
    '/api/admin/joueurs/resilier': { post: op('Admin', 'Couper l’accès maintenant, l’historique des paiements reste', { requestBody: j(o({ uid: T, quoi: { type: 'string', enum: ['rp', 'sans_pub'] } })) }) },
    '/api/admin/joueurs/retablir': { post: op('Admin', 'Annuler une résiliation (id donné par la recherche)', { requestBody: j(o({ uid: T, id: N })) }) },
    '/api/moi/cadeau': { post: op('Joueur', 'Magal offerts, une seule fois par compte (joueurs du Sénégal)') },
    '/api/admin/rp': { get: op('Admin', 'Accès au monde RP'), put: op('Admin', 'Changer l’accès au monde RP', { requestBody: j(rp) }) },
    '/api/admin/boutique': { get: op('Admin', 'Prix et commission'), put: op('Admin', 'Changer les prix et la commission', { requestBody: j(boutique) }) },
    '/api/admin/jeu': { get: op('Admin', 'Boutons à distance'), put: op('Admin', 'Changer les boutons à distance', { requestBody: j(jeu) }) },
    '/api/admin/intouch': { get: op('Admin', 'Réglages InTouch (les secrets ne sont jamais rendus)'), put: op('Admin', 'Changer les réglages InTouch (secret vide = inchangé)', { requestBody: j(intouch) }) },
    '/api/admin/testeurs': { get: op('Admin', 'Comptes de test à petit prix'), post: op('Admin', 'Ajouter { email }'), delete: op('Admin', 'Supprimer { email }'), put: op('Admin', 'Changer { prix }') },
    '/api/admin/intouch/essai': { post: op('Admin', 'InTouch répond-il à ce serveur ? (aucun paiement)') },
    '/api/admin/sauvegarde': { get: op('Admin', 'Télécharger une copie de la base') },
  },
};
