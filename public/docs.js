import { $, appel, demarrer, entrer, jeton, sortir } from '/commun.js';
const dire = (t) => { $('message').textContent = t; };
$('connexion').onclick = async () => { try { if ($('connexion').dataset.changer) await sortir(); await entrer(); } catch { dire('Connexion non terminée. Réessaie.'); } };
try {
  await demarrer(async (u) => {
    $('connexion').hidden = !!u; if (!u) { dire('Réservé à l’administrateur.'); return; }
    try {
      const spec = await appel('/api/admin/openapi');
      $('entree').hidden = true;
      window.SwaggerUIBundle({ spec, dom_id: '#swagger', docExpansion: 'list', requestInterceptor: async (r) => { r.headers.Authorization = 'Bearer ' + await jeton(); return r; } });
    } catch (e) { dire(e.message); $('connexion').hidden = false; $('connexion').dataset.changer = '1'; $('connexion').textContent = 'Changer de compte'; }
  });
} catch { dire('Le serveur ne répond pas.'); }
