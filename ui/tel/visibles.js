/** Ping montré en haut : { texte, mauvais }, ou rien */
export function ping(r) {
  if (!r) return null;
  if (r.pertes >= 5) return { texte: `${r.pertes} % perdus`, mauvais: true };
  return r.ms == null ? null : { texte: `${r.ms} ms`, mauvais: r.ms >= 80 };
}

/** Boutons à montrer maintenant : certains ne servent qu'en jeu, d'autres seulement en dehors */
export function visibles(e) {
  const enJeu = !!(e.jeu || e.r6?.jeu);
  return e.boutons?.filter((b) => !b.quand || (b.quand === 'jeu') === enJeu);
}
