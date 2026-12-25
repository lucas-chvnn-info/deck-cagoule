/** Boutons à montrer maintenant : certains ne servent qu'en jeu, d'autres seulement en dehors */
export function visibles(e) {
  const enJeu = !!(e.jeu || e.r6?.jeu);
  return e.boutons?.filter((b) => !b.quand || (b.quand === 'jeu') === enJeu);
}
