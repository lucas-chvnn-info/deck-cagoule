/** Clip gardé depuis le dernier état : son annonce, ou rien. Le premier état reçu n'annonce rien : le clip est peut-être vieux */
export function clipNeuf(avant, r6) {
  const d = r6?.clips?.dernier;
  if (!d?.id || avant === undefined || avant === d.id) return null;
  // « 3K · Ash · Bank · Pseudo » : son propre pseudo n'apprend rien
  const m = String(d.titre || '').split(' · ');
  return m.length > 1 ? `Clip gardé : ${m.slice(0, -1).join(' · ')}` : 'Clip gardé';
}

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

/** Ce qu'une tuile règle en glissant dessus : { cible, volume, muet } pour un son, { lumiere, volume } pour une lampe, ou rien */
export function volumeDe(b, e) {
  if (b?.genre === 'son') return e.son?.volume == null ? null : { cible: 'general', volume: e.son.volume, muet: !!e.son.muet };
  if (b?.genre === 'lumiere') { const l = e.lumieres?.[b.id]; return l?.intensite == null ? null : { lumiere: b.id, volume: l.intensite, muet: false }; }
  const a = b?.genre === 'appli_muette' && e.son?.applis?.find((x) => x.id === b.cible);
  return a ? { cible: a.id, volume: a.volume, muet: !!a.muet } : null;
}
