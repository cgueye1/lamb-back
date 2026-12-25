import { $, appel, demarrer, entrer, entrerApple, fcfa, sortir } from '/commun.js';

const dire = (t) => { $('message').textContent = t; $('message').hidden = !t; };
let suivi = false;

async function solde() {
  const m = await appel('/api/moi'), l = [`${m.magal} Magal`];
  if (m.argent) l.push(`${fcfa(m.argent)} du jeu à recevoir`);
  if (m.sansPubJusqua > Date.now()) l.push('sans pub jusqu’au ' + new Date(m.sansPubJusqua).toLocaleDateString('fr-FR'));
  $('solde').textContent = 'Tes achats : ' + l.join(' · ');
}
async function suivre(id, annule) {
  if (suivi) return;
  suivi = true;
  try { await regarder(id, annule); } finally { suivi = false; }
}
async function regarder(id, annule) {
  dire('Vérification du paiement…');
  for (let k = 0; k < 40; k++) {
    let s = 'ATTENTE';
    try { s = (await appel('/api/paiements/' + id)).statut; } catch (e) { if (k > 5) { dire(e.message); return; } }
    if (s === 'PAYE') { history.replaceState(null, '', '/'); dire('Paiement reçu. Merci ! Ouvre le jeu pour le recevoir.');
      // téléphone : retour dans le jeu ; si le navigateur le refuse sans un geste du joueur, le bouton reste là
      const iphone = /iPhone|iPad/i.test(navigator.userAgent);
      if (iphone) document.querySelector('.jeu').href = 'lambji://achat';
      if (iphone || /Android/i.test(navigator.userAgent)) { $('retour').hidden = false; await solde().catch(() => {}); setTimeout(() => { location.href = document.querySelector('.jeu').href; }, 1500); return; }
      await solde(); return; }
    if (s === 'ECHEC' || (annule && k >= 1)) { dire('Paiement non abouti. Tu peux réessayer.'); history.replaceState(null, '', '/'); return; }
    await new Promise((r) => setTimeout(r, 5000));
  }
  dire('Le paiement n’est pas encore confirmé. S’il a été fait, il sera ajouté tout seul à ton compte.');
}
async function compte(u) {
  $('entree').hidden = !!u; $('boutique').hidden = !u;
  dire('');
  if (!u) return;
  $('compte').textContent = u.email || u.displayName || 'Compte Apple';
  const q = new URLSearchParams(location.search), id = q.get('commande');
  try { montrer(await appel('/api/boutique')); await solde(); if (/^(lambji_)?\d{10,20}$/.test(id || '')) await suivre(id, q.has('annule')); } catch (e) { dire(e.message); }
}
function montrer(b) {
  $('essai').hidden = !b.essai && !b.petit; $('essaiTexte').textContent = b.essai ? 'Mode test : rien n’est payé.' : 'Compte de test : vrai paiement Wave, au prix de test.'; $('articles').replaceChildren();
  b.articles.forEach((a, i) => {
    const l = document.createElement('label'), r = document.createElement('input'), s = document.createElement('span'), n = document.createElement('b'), t = document.createElement('small'), p = document.createElement('b');
    l.className = 'a'; r.type = 'radio'; r.name = 'article'; r.value = a.id; r.checked = i === 0;
    n.textContent = a.nom; t.textContent = a.texte; p.textContent = fcfa(a.prix); p.className = 'p';
    s.append(n, t); l.append(r, s, p); $('articles').append(l);
  });
}
const depuisJeu = new URLSearchParams(location.search);
if (depuisJeu.has('jeu')) {
  // Wave a fini : retour dans le jeu, qui suit le paiement lui-même. Pas de connexion ici.
  dire(depuisJeu.has('annule') ? 'Paiement annulé. Retourne dans le jeu.' : 'Merci ! Retourne dans le jeu : ton achat arrive dès que Wave confirme.');
  if (/iPhone|iPad/i.test(navigator.userAgent)) document.querySelector('.jeu').href = 'lambji://achat';
  $('retour').hidden = false;
  setTimeout(() => { location.href = document.querySelector('.jeu').href; }, 800);
} else try { const b = await demarrer(compte); if (!$('articles').children.length) montrer(b); } catch { dire('La boutique ne répond pas. Réessaie dans un moment.'); }

const connecter = (f) => async () => {
  dire('');
  try { await f(); } catch (e) {
    dire(e.code === 'auth/account-exists-with-different-credential' ? 'Cette adresse est déjà utilisée avec l’autre bouton. Prends le même que dans le jeu.'
      : e.code === 'auth/operation-not-allowed' ? 'La connexion Apple n’est pas encore ouverte.' : 'Connexion non terminée. Réessaie.');
  }
};
$('connexion').onclick = connecter(entrer);
$('apple').onclick = connecter(entrerApple);
$('sortir').onclick = sortir;
$('achat').onsubmit = async (e) => {
  e.preventDefault(); dire(''); $('retour').hidden = true; $('payer').disabled = true;
  try {
    const r = await appel('/api/paiements', { article: new FormData(e.target).get('article'), telephone: $('tel').value });
    // le lien ouvre souvent l'application Wave sans quitter cette page : la commande reste dans l'adresse et la page suit le paiement elle-même
    history.replaceState(null, '', '/?commande=' + r.commande);
    location.href = r.lien;
    setTimeout(() => { $('payer').disabled = false; suivre(r.commande); }, 4000);
  }
  catch (x) { dire(x.message); $('payer').disabled = false; }
};
addEventListener('pageshow', () => { $('payer').disabled = false; });
