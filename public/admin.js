import { $, appel, demarrer, entrer, fcfa, sortir } from '/commun.js';

const NOMS = { magal_2: '2 Magal', sac_petit: 'Petit sac', sac_grand: 'Grand sac', sans_pub_30: 'Sans publicité' };
const PRIX = Object.keys(NOMS); NOMS.acces_rp = 'Monde RP';
const ETATS = { PAYE: '✔ Payé', ATTENTE: '… En attente', ECHEC: '✕ Non abouti' };
const nb = (n) => Number(n).toLocaleString('fr-FR'), iso = (d) => d.toISOString().slice(0, 10), JOUR = 86400000;
const dire = (t, mal) => { $('message').textContent = t; $('message').hidden = !t; $('message').className = mal ? 'mal' : ''; };
const el = (n, t, c) => { const e = document.createElement(n); if (t != null) e.textContent = t; if (c) e.className = c; return e; };
const svg = (n, a, t) => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const k in a) e.setAttribute(k, a[k]); if (t != null) e.textContent = t; return e; };
let liste = [], dernier = null, demande = 0;

function bulle(e, texte) {
  const b = $('bulle'); b.hidden = !texte; if (!texte) return;
  b.textContent = texte;
  const r = e.clientX != null && e.type !== 'focus' ? { x: e.clientX, y: e.clientY } : (({ x, y, width }) => ({ x: x + width / 2, y }))(e.target.getBoundingClientRect());
  b.style.left = Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, r.x + 12)) + 'px'; b.style.top = Math.max(8, r.y - b.offsetHeight - 12) + 'px';
}
const survol = (n, t) => { n.setAttribute('tabindex', '0'); n.setAttribute('role', 'img'); n.setAttribute('aria-label', t.replace(/\n/g, ', ')); for (const k of ['pointermove', 'focus']) n.addEventListener(k, (e) => bulle(e, t)); for (const k of ['pointerleave', 'blur']) n.addEventListener(k, () => bulle()); };

/** Un point par jour ; au-delà de 62 jours, par mois. Les jours sans vente sont montrés à zéro. */
function suite(s) {
  const long = (Date.parse(s.au) - Date.parse(s.du)) / JOUR > 62, m = new Map();
  for (let t = Date.parse(s.du); t <= Date.parse(s.au); t += JOUR) { const k = iso(new Date(t)).slice(0, long ? 7 : 10); if (!m.has(k)) m.set(k, { k, total: 0, net: 0, nombre: 0 }); }
  for (const j of s.jours) { const p = m.get(j.jour.slice(0, long ? 7 : 10)); if (p) { p.total += j.total; p.net += j.net; p.nombre += j.nombre; } }
  const f = new Intl.DateTimeFormat('fr-FR', long ? { month: 'short', year: '2-digit', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return { long, points: [...m.values()].map((p) => ({ ...p, nom: f.format(new Date(p.k)) })) };
}
function colonnes(s) {
  const { long, points } = suite(s), z = $('courbe'), L = Math.max(280, z.clientWidth), H = 230, g = 58, b = 26, h = 14;
  $('titreCourbe').textContent = `Chiffre d’affaires par ${long ? 'mois' : 'jour'} (FCFA)`; $('vide').hidden = s.nombre > 0; z.replaceChildren(); if (!s.nombre) return;
  const max = Math.max(...points.map((p) => p.total)), brut = max / 4, d = 10 ** Math.floor(Math.log10(brut)), pas = [1, 2, 5, 10].map((x) => x * d).find((x) => x >= brut), haut = Math.ceil(max / pas) * pas;
  const y = (v) => h + (H - h - b) * (1 - v / haut), l = (L - g) / points.length, w = Math.min(24, Math.max(1, l - 2)), c = svg('svg', { viewBox: `0 0 ${L} ${H}`, height: H });
  for (let v = 0; v <= haut; v += pas) c.append(svg('line', { x1: g, x2: L, y1: y(v), y2: y(v), stroke: v ? 'var(--trait)' : 'var(--axe)' }), svg('text', { x: g - 8, y: y(v) + 4, 'text-anchor': 'end' }, nb(v)));
  const saut = Math.ceil(points.length / Math.max(1, Math.floor((L - g) / 62)));
  points.forEach((p, i) => {
    const x = g + l * i + (l - w) / 2, r = Math.min(4, w / 2, H - b - y(p.total));
    if (p.total) c.append(svg('path', { d: `M${x},${y(0)}V${y(p.total) + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${y(0)}z`, fill: 'var(--serie)' }));
    if (i % saut === 0) c.append(svg('text', { x: g + l * (i + 0.5), y: H - 6, 'text-anchor': 'middle' }, p.nom));
    const zone = svg('rect', { x: g + l * i, y: h, width: l, height: H - h - b, fill: 'transparent' }); survol(zone, `${p.nom}\n${fcfa(p.total)}\nNet : ${fcfa(p.net)}\nVentes : ${nb(p.nombre)}`); c.append(zone);
  });
  z.append(c);
}
function barres(s) {
  const z = $('articles'); z.replaceChildren(); if (!s.articles.length) { z.append(el('p', 'Aucune vente sur cette période.', 'g')); return; }
  const L = Math.max(280, z.clientWidth), g = 118, d = 92, max = Math.max(...s.articles.map((x) => x.total)), c = svg('svg', { viewBox: `0 0 ${L} ${s.articles.length * 38}`, height: s.articles.length * 38 });
  s.articles.forEach((a, i) => {
    const w = Math.max(5, (L - g - d) * a.total / max), y = i * 38 + 9, nom = NOMS[a.article] || a.article;
    c.append(svg('text', { x: 0, y: y + 14 }, nom), svg('path', { d: `M${g},${y}h${w - 4}q4,0 4,4v12q0,4 -4,4h${4 - w}z`, fill: 'var(--serie)' }), svg('text', { x: g + w + 8, y: y + 14 }, `${nb(a.total)}  (${nb(a.nombre)} vente${a.nombre > 1 ? 's' : ''})`));
    const zone = svg('rect', { x: 0, y: i * 38, width: L, height: 38, fill: 'transparent' }); survol(zone, `${nom}\n${fcfa(a.total)}\nNet : ${fcfa(a.net)}\nVentes : ${nb(a.nombre)}`); c.append(zone);
  });
  z.append(c);
}
const quand = (t) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' }).format(t);
const numero = (t) => (t || '').replace(/^(\d\d)(\d{3})(\d\d)(\d\d)$/, '$1 $2 $3 $4');
/** Combien dure un achat ; les Magal et les sacs n'ont pas de fin. */
const duree = (v) => v.jours ? `${v.jours} jour${v.jours > 1 ? 's' : ''}` : 'Sans limite';
const finie = (v) => v.fin && v.fin < Date.now();
const jusqua = (v) => v.statut !== 'PAYE' || !v.fin ? '' : v.resilie ? `Résilié le ${quand(v.resilie)}` : quand(v.fin) + (finie(v) ? ' (terminé)' : '');
const compte = (v) => { const c = el('td'), b = el('button', v.email || 'Sans e-mail', 't'); b.title = 'Ouvrir la fiche du joueur'; b.onclick = () => { onglet('joueurs'); $('qui').value = v.uid; faire(b, chercher); }; c.append(b); return c; };
const ACCES = { rp: ['Monde RP', 'rpJusqua'], sans_pub: ['Sans publicité', 'sansPubJusqua'] };
function carte(j) {
  const s = el('section', null, 'c'), nom = j.emails.join(', ') || 'Sans e-mail', haut = el('div', null, 'ligne'), t = el('table'), d = el('div', null, 'defile'), corps = el('tbody'), tete = el('tr');
  const changer = (b, chemin, x, fait) => faire(b, async () => { s.replaceWith(carte(await appel('/api/admin/joueurs/' + chemin, { uid: j.uid, ...x }))); dire(fait); });
  s.append(el('h2', nom), el('p', `Téléphone : ${j.telephones.map(numero).join(', ') || 'aucun'}\nCode joueur : ${j.uid.slice(0, 8).toUpperCase()}\nUID : ${j.uid}${j.vu ? `\nVu le ${quand(j.vu)} sur ${j.appareil}` : ''}`, 'g')); s.lastChild.style.cssText = 'white-space:pre-line;overflow-wrap:anywhere;margin:0 0 12px';
  for (const [k, [titre, champ]] of Object.entries(ACCES)) {
    const actif = j[champ] > Date.now(), l = el('div', null, 'ligne'), b = el('button', 'Résilier'); l.style.marginBottom = '8px';
    l.append(el('span', `${titre} : ${actif ? `actif jusqu’au ${quand(j[champ])}` : 'pas d’accès en cours'}`));
    if (actif) { b.setAttribute('aria-label', `Résilier ${titre}`); b.onclick = () => { if (confirm(`Résilier « ${titre} » de ${nom} ?\n\nL’accès s’arrête maintenant. Les paiements restent dans l’historique. L’argent n’est pas rendu au joueur.`)) changer(b, 'resilier', { quoi: k }, `${titre} résilié. L’historique est gardé.`); }; l.append(b); }
    s.append(l);
  }
  s.append(el('p', `Magal restants : ${nb(j.magal)}. Argent du jeu pas encore pris : ${nb(j.argent)}.`));
  for (const r of j.resiliations) {
    const l = el('div', null, 'ligne'), b = el('button', 'Rétablir'), titre = ACCES[r.quoi][0]; l.style.marginBottom = '8px';
    l.append(el('span', `${titre} résilié le ${quand(r.le)} par ${r.par} (allait jusqu’au ${quand(r.avant)})${r.retabli ? `, rétabli le ${quand(r.retabli)}` : ''}`, 'g'));
    if (!r.retabli) { b.onclick = () => { if (confirm(`Rétablir « ${titre} » de ${nom} ?\n\nLe joueur retrouve le temps qui lui restait.`)) changer(b, 'retablir', { id: r.id }, `${titre} rétabli.`); }; l.append(b); }
    s.append(l);
  }
  const m = el('button', 'Déplacer vers un autre compte'), lm = el('div', null, 'ligne'); lm.append(m); s.append(lm);
  m.onclick = () => faire(m, async () => {
    const code = (prompt('Le joueur a un nouveau compte ?\n\nÉcris le code joueur ou l’UID du NOUVEAU compte (les 8 premiers signes de l’UID dans Firebase).') || '').trim(); if (!code) return;
    if (!/^[A-Za-z0-9 ]{8,128}$/.test(code)) return dire('Écris au moins les 8 premiers signes de l’UID.', true);
    const l = (await appel('/api/admin/joueurs/chercher', { texte: code })).joueurs.filter((x) => x.uid.toLowerCase().startsWith(code.replace(/ /g, '').toLowerCase()));
    if (l.length !== 1 || l[0].uid === j.uid) return dire(!l.length ? 'Ce compte n’est pas encore connu du serveur. Ouvre d’abord le jeu avec ce compte, attends une minute, puis recommence.' : l.length > 1 ? 'Plusieurs comptes commencent ainsi : colle l’UID complet.' : 'C’est le même compte.', true);
    if (!confirm(`Déplacer tous les achats ?\n\nDE : ${nom}\n${j.uid}\n\nVERS : ${l[0].emails.join(', ') || 'compte sans e-mail'}\n${l[0].uid}\n\nAccès, Magal, argent et historique passent au nouveau compte. L’ancien n’a plus rien.`)) return;
    const r = await appel('/api/admin/joueurs/deplacer', { uid: j.uid, vers: l[0].uid }); $('qui').value = r.uid; $('joueurs').replaceChildren(carte(r)); dire('Achats déplacés. Le joueur les retrouve dans le jeu.');
  });
  for (const x of ['Date (Dakar)', 'Article', 'État', 'Durée', 'Actif jusqu’au', 'Montant', 'Téléphone', 'Commande']) tete.append(el('th', x, x === 'Montant' ? 'n' : ''));
  for (const v of j.achats) { const r = el('tr'); r.append(el('td', quand(v.paye || v.cree)), el('td', NOMS[v.article] || v.article), dit(v), el('td', duree(v)), el('td', jusqua(v)), el('td', nb(v.montant), 'n'), el('td', numero(v.telephone)), el('td', v.id)); corps.append(r); }
  const th = el('thead'); th.append(tete); t.append(th, corps); d.append(t); s.append(el('h2', `Historique des paiements (${j.achats.length})`), j.achats.length ? d : el('p', 'Aucun paiement.', 'g'));
  return s;
}
async function chercher() {
  const r = await appel('/api/admin/joueurs/chercher', { texte: $('qui').value });
  $('joueurs').replaceChildren(...r.joueurs.map(carte));
  dire(!r.joueurs.length ? 'Aucun joueur trouvé.' : r.plus ? 'Plus de 30 joueurs trouvés : écris un morceau plus long.' : `${r.joueurs.length} joueur${r.joueurs.length > 1 ? 's' : ''} trouvé${r.joueurs.length > 1 ? 's' : ''}.`);
}
/** L'état, et juste dessous pourquoi un paiement n'aboutit pas. */
const dit = (v) => { const d = el('td', etat(v)); if (v.motif) { const p = el('div', v.motif + (v.appareil ? ` (${v.appareil})` : ''), v.alerte ? null : 'g'); p.style.cssText = 'font-size:13px;white-space:normal;min-width:230px;max-width:320px' + (v.alerte ? ';font-weight:700;color:#c62828' : ''); d.append(p); } return d; };
const etat = (v) => v.statut === 'PAYE' && !v.montant ? '✔ Test' : ETATS[v.statut] || v.statut;
function tableau() {
  $('liste').replaceChildren(...liste.slice(0, 200).map((v) => {
    const r = el('tr'); r.append(el('td', quand(v.paye || v.cree)), el('td', NOMS[v.article] || v.article), dit(v), el('td', duree(v)), el('td', jusqua(v)), el('td', nb(v.montant), 'n'), el('td', v.statut === 'PAYE' ? nb(v.net) : '', 'n'), compte(v), el('td', numero(v.telephone)));
    const no = el('td', v.id);
    const d = el('td'); if (v.statut !== 'PAYE') { const b = el('button', 'Revérifier'); b.onclick = () => faire(b, async () => { const x = await appel(`/api/admin/ventes/${v.id}/verifier`, null, 'POST'); await ventes(); dire((x.statut === 'INJOIGNABLE' ? 'InTouch ne confirme pas à ce serveur' : `Commande ${v.id} : ${ETATS[x.statut]}`) + (x.detail ? `. Réponse d’InTouch : ${x.detail}` : ''), x.statut === 'INJOIGNABLE'); }); const c = el('button', 'Valider'); c.title = 'L’argent est arrivé mais InTouch ne le confirme pas'; c.onclick = () => { if (confirm(`As-tu bien reçu ${nb(v.montant)} FCFA pour cette commande ?\n${v.email || ''} ${numero(v.telephone)}\nLe joueur recevra : ${NOMS[v.article] || v.article}.`)) faire(c, async () => { await appel(`/api/admin/ventes/${v.id}/valider`, null, 'POST'); await ventes(); dire('Paiement validé. Le joueur le reçoit dans le jeu.'); }); }; d.append(b, ' ', c); }
    const j = el('button', 'Retour InTouch'); d.append(' ', j);
    j.onclick = () => faire(j, async () => {
      if (r.nextSibling?.dataset?.journal) { r.nextSibling.remove(); return; }
      const x = await appel(`/api/admin/ventes/${v.id}/journal`), l = el('tr'), c = el('td'), t = el('pre', x.journal || 'Rien de gardé pour cette commande (faite avant cette version). Clique « Revérifier », puis rouvre.');
      l.dataset.journal = '1'; c.colSpan = 11; t.style.cssText = 'white-space:pre-wrap;word-break:break-all;margin:0;font-size:13px'; c.append(t); l.append(c); r.after(l);
    });
    r.append(d, no); return r;
  }));
  $('reste').textContent = !liste.length ? 'Aucun paiement sur cette période.' : liste.length > 200 ? `200 lignes affichées sur ${nb(liste.length)}. Le fichier Excel les contient toutes.` : '';
}
async function ventes() {
  const q = `?du=${$('du').value}&au=${$('au').value}&article=${$('type').value}`, moi = ++demande;
  const [s, l] = await Promise.all([appel('/api/admin/stats' + q), appel('/api/admin/ventes' + q)]);
  if (moi !== demande) return;
  dernier = s; liste = l.ventes;
  $('k1').textContent = fcfa(s.total); $('k2').textContent = fcfa(s.net); $('k3').textContent = nb(s.nombre); $('k4').textContent = nb(s.joueurs);
  $('k5').textContent = nb(s.enCours.acces_rp); $('k6').textContent = nb(s.enCours.sans_pub_30);
  const t = $('type').value; $('c5').hidden = !!t && t !== 'acces_rp'; $('c6').hidden = !!t && t !== 'sans_pub_30';
  colonnes(s); barres(s); tableau();
}
async function faire(b, f) { b.disabled = true; dire(''); try { await f(); } catch (e) { dire(e.message, true); } b.disabled = false; }
function periode(j) {
  const a = new Date(), d = j === 'mois' ? new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 1)) : j === 'an' ? new Date(Date.UTC(a.getUTCFullYear(), 0, 1)) : new Date(a - j * JOUR);
  $('du').value = iso(d); $('au').value = iso(a);
  for (const b of $('periodes').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.j === String(j));
}
const lire = (f) => Object.fromEntries([...f.elements].filter((e) => e.name).map((e) => [e.name, e.type === 'checkbox' ? e.checked : e.type === 'number' ? Number(e.value) : e.value]));
function remplir(f, v) {
  for (const e of f.elements) if (e.name) { if (e.type === 'checkbox') e.checked = v[e.name]; else e.value = v[e.name]; if (v.remplis && e.type === 'password') e.placeholder = v.remplis.includes(e.name) ? '•••••• (enregistré)' : 'à remplir'; }
  if ('prix_net' in v) {
    $('rpPrix').textContent = `Le joueur paie ${fcfa(v.prix)}, il te reste ${fcfa(v.net)} (commission ${v.commission} %, onglet Prix)`;
    $('rpActifs').textContent = `${nb(v.actifs)} joueur${v.actifs > 1 ? 's ont' : ' a'} un accès en cours.` + (!v.ouverte ? ' Attention : la boutique est fermée (onglet Prix), donc le monde RP est ouvert à tous.' : '');
  }
  if (v.articles) for (const k of PRIX) { const a = v.articles.find((x) => x.id === k); f.elements['euros_' + k].parentNode.querySelector('small').textContent = a ? `Le joueur paie ${fcfa(a.prix)}, il te reste ${fcfa(a.net)}` : 'Pas en vente'; }
}
const FORMES = { prix: ['fPrix', 'boutique'], rp: ['fRp', 'rp'], jeu: ['fJeu', 'jeu'], intouch: ['fIntouch', 'intouch'] };
for (const [id, c] of Object.values(FORMES)) $(id).onsubmit = (e) => { e.preventDefault(); faire(e.submitter, async () => { remplir($(id), await appel('/api/admin/' + c, lire($(id)), 'PUT')); dire('Enregistré.'); }); };
function testeurs(c) {
  $('tPrix').value = c.prix;
  $('testeurs').replaceChildren(...(c.emails.length ? c.emails.map((m) => {
    const l = el('li', '', 'ligne'), n = el('span', m), b = el('button', 'Supprimer'); n.style.flex = '1'; b.setAttribute('aria-label', 'Supprimer ' + m);
    b.onclick = () => faire(b, async () => { testeurs(await appel('/api/admin/testeurs', { email: m }, 'DELETE')); dire(m + ' est supprimé : ce compte paie le prix normal.'); });
    l.append(n, b); return l;
  }) : [el('li', 'Aucun compte de test.', 'g')]));
}
$('fTesteur').onsubmit = (e) => { e.preventDefault(); faire(e.submitter, async () => { const m = $('tMail').value; testeurs(await appel('/api/admin/testeurs', { email: m }, 'POST')); $('tMail').value = ''; dire(m + ' est ajouté.'); }); };
$('fPetit').onsubmit = (e) => { e.preventDefault(); faire(e.submitter, async () => { testeurs(await appel('/api/admin/testeurs', { prix: Number($('tPrix').value) }, 'PUT')); dire('Prix de test enregistré.'); }); };
async function onglet(o) {
  for (const b of $('onglets').children) b.setAttribute('aria-selected', b.dataset.o === o);
  for (const p of document.querySelectorAll('[data-p]')) p.hidden = p.dataset.p !== o;
  dire('');
  try { if (o === 'ventes') await ventes(); else if (o === 'joueurs') $('qui').focus(); else { remplir($(FORMES[o][0]), await appel('/api/admin/' + FORMES[o][1])); if (o === 'intouch') testeurs(await appel('/api/admin/testeurs')); } } catch (e) { dire(e.message, true); }
}
function donner(nom, texte, type) { const a = el('a'); a.href = URL.createObjectURL(new Blob([texte], { type })); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
const cellule = (x) => { let t = String(x ?? ''); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };

$('onglets').onclick = (e) => { if (e.target.dataset.o) onglet(e.target.dataset.o); };
$('fCherche').onsubmit = (e) => { e.preventDefault(); faire(e.submitter, chercher); };
$('periodes').onclick = (e) => { const j = e.target.dataset.j; if (j) { periode(/^\d+$/.test(j) ? Number(j) : j); ventes().catch((x) => dire(x.message, true)); } };
$('type').onchange = () => faire($('type'), ventes);
for (const i of ['du', 'au']) $(i).onchange = () => { for (const b of $('periodes').querySelectorAll('button')) b.setAttribute('aria-pressed', false); if ($('du').value && $('au').value) { dire(''); ventes().catch((x) => dire(x.message, true)); } };
$('csv').onclick = () => donner(`ventes-${$('du').value}-${$('au').value}.csv`, '\ufeff' + [['Date', 'Article', 'Durée', 'Actif jusqu’au', 'Compte', 'Téléphone', 'Montant FCFA', 'Net FCFA', 'Etat', 'Commande'], ...liste.map((v) => [quand(v.paye || v.cree), NOMS[v.article] || v.article, duree(v), jusqua(v), v.email || 'Sans e-mail', numero(v.telephone), v.montant, v.statut === 'PAYE' ? v.net : 0, v.statut, 'n° ' + v.id])].map((l) => l.map(cellule).join(';')).join('\r\n'), 'text/csv');
$('essai').onclick = (e) => faire(e.target, async () => { const r = await appel('/api/admin/intouch/essai', null, 'POST'); dire(r.repond ? 'InTouch répond à ce serveur.' : r.code ? `InTouch répond, mais refuse l’accès (HTTP ${r.code}) : les identifiants de vérification sont refusés. Vérifie secure_code et password_agent.` : 'InTouch ne répond pas : fais autoriser l’adresse IP du serveur.', !r.repond); });
$('sauver').onclick = (e) => faire(e.target, async () => { donner(`lamb-${iso(new Date())}.json`, JSON.stringify(await appel('/api/admin/sauvegarde')), 'application/json'); dire('Sauvegarde téléchargée. Garde-la dans un endroit privé.'); });
$('connexion').onclick = async () => { try { if ($('connexion').dataset.changer) await sortir(); await entrer(); } catch { dire('Connexion non terminée. Réessaie.', true); } };
$('sortir').onclick = sortir;
let attente; addEventListener('resize', () => { clearTimeout(attente); attente = setTimeout(() => { if (dernier && !document.querySelector('[data-p=ventes]').hidden) { colonnes(dernier); barres(dernier); } }, 150); });

try {
  await demarrer(async (u) => {
    $('connexion').hidden = !!u; $('sortir').hidden = $('lienDocs').hidden = $('espace').hidden = true; delete $('connexion').dataset.changer; $('connexion').textContent = 'Se connecter avec Google';
    if (!u) { dire('Réservé à l’administrateur.'); return; }
    try { await appel('/api/admin/infos'); } catch (e) { dire(e.message, true); $('connexion').hidden = false; $('connexion').dataset.changer = '1'; $('connexion').textContent = 'Changer de compte'; return; }
    $('sortir').hidden = $('lienDocs').hidden = $('espace').hidden = false; periode(29); await onglet('ventes');
  });
} catch { dire('Le serveur ne répond pas.', true); }
