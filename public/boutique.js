// Page de retour après Wave : elle ramène le joueur dans le jeu, qui suit le paiement lui-même. Ni achat ni connexion ici.
const p = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
if (p.has('commande')) {
  const annule = p.has('annule');
  $('signe').textContent = annule ? '✕' : '✓';
  $('message').textContent = annule ? 'Paiement annulé. Rien n’a été payé.' : 'Merci ! Ton achat arrive dans le jeu dès que Wave confirme.';
  if (/iPhone|iPad|Macintosh/i.test(navigator.userAgent)) $('retour').href = 'lambji://achat';
  if (/iPhone|iPad|Macintosh|Android/i.test(navigator.userAgent)) { $('retour').hidden = false; setTimeout(() => { location.href = $('retour').href; }, 800); }
}
