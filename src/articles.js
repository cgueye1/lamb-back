// Les articles vendus. Le prix de l'iPhone (en euros) et la commission d'InTouch se changent dans la page admin.
// Le prix payé est toujours calculé ici, jamais par la page web.
const EURO = 655.957;      // parité fixe euro / FCFA

/** Prix à faire payer pour qu'il reste le prix de l'iPhone une fois la commission retirée : prix / (1 - commission), arrondi au-dessus. */
export function prixClient(euros, commission, arrondi = 5) {
  return prixPourNet(Number(euros) * EURO, commission, arrondi);
}
/** Prix à faire payer pour qu'il te reste au moins « voulu » FCFA après InTouch. */
export function prixPourNet(voulu, commission, arrondi = 5) {
  const v = Number(voulu), c = Number(commission), a = Number(arrondi) > 0 ? Number(arrondi) : 5;
  if (!(v > 0) || !(c >= 0 && c < 50)) return 0;
  return Math.ceil(v / (1 - c / 100) / a - 1e-9) * a;
}
export const net = (montant, commission) => Math.round(montant * (1 - commission / 100));

/** « 1 jour », « 30 jours ». */
export const enJours = (n) => `${n} jour${n > 1 ? 's' : ''}`;

/** La durée de « Sans publicité » se règle dans la page admin (jours_sans_pub) ; son code reste sans_pub_30, que les jeux installés connaissent.
 *  rp : l'accès au monde RP des joueurs du Sénégal (prix voulu en FCFA, durée en jours). */
export function articles(c, rp) {
  const sansPub = c.jours_sans_pub || 30;
  const l = [
    { id: 'magal_2', nom: '2 Magal', texte: 'Guide le convoi vers Touba, deux fois.', gain: { magal: 2 } },
    { id: 'sac_petit', nom: 'Petit sac', texte: '50 000 FCFA du jeu pour ta carrière.', gain: { argent: 50000 } },
    { id: 'sac_grand', nom: 'Grand sac', texte: '300 000 FCFA du jeu pour ta carrière.', gain: { argent: 300000 } },
    { id: 'sans_pub_30', nom: 'Sans publicité', texte: `${enJours(sansPub)}, sans renouvellement automatique. Les pubs à récompense restent.`, jours: sansPub, gain: { jours: sansPub } },
  ].map((a) => ({ ...a, prix: c.ouverte === false ? 0 : prixClient(c[`euros_${a.id}`], c.commission, c.arrondi) })).filter((a) => a.prix > 0);
  if (rp?.payant && c.ouverte !== false) l.push({ id: 'acces_rp', nom: 'Monde RP', texte: `Accès au monde RP pendant ${enJours(rp.jours)}.`, jours: rp.jours, gain: { rp: rp.jours }, prix: prixPourNet(rp.prix_net, c.commission, c.arrondi) });
  return l;
}
