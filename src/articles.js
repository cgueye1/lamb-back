// Les articles vendus. Le prix de l'iPhone (en euros) et la commission d'InTouch se changent dans la page admin.
// Le prix payé est toujours calculé ici, jamais par la page web.
const EURO = 655.957;      // parité fixe euro / FCFA

/** Prix à faire payer pour qu'il reste le prix de l'iPhone une fois la commission retirée : prix / (1 - commission), arrondi au-dessus. */
export function prixClient(euros, commission, arrondi = 5) {
  const e = Number(euros), c = Number(commission), a = Number(arrondi) > 0 ? Number(arrondi) : 5;
  if (!(e > 0) || !(c >= 0 && c < 50)) return 0;
  return Math.ceil((e * EURO) / (1 - c / 100) / a - 1e-9) * a;
}
export const net = (montant, commission) => Math.round(montant * (1 - commission / 100));

export function articles(c) {
  return [
    { id: 'magal_2', nom: '2 Magal', texte: 'Guide le convoi vers Touba, deux fois.', gain: { magal: 2 } },
    { id: 'sac_petit', nom: 'Petit sac', texte: '50 000 FCFA du jeu pour ta carrière.', gain: { argent: 50000 } },
    { id: 'sac_grand', nom: 'Grand sac', texte: '300 000 FCFA du jeu pour ta carrière.', gain: { argent: 300000 } },
    { id: 'sans_pub_30', nom: 'Sans publicité', texte: '30 jours, sans renouvellement automatique. Les pubs à récompense restent.', gain: { jours: 30 } },
  ].map((a) => ({ ...a, prix: c.ouverte === false ? 0 : prixClient(c[`euros_${a.id}`], c.commission, c.arrondi) })).filter((a) => a.prix > 0);
}
