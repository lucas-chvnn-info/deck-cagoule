// Liaison avec le PC : jeton de ce téléphone, direct (une ligne JSON par changement), actions, reprise après coupure.

const CLE = 'deck-jeton';
/** Le PC donne signe de vie toutes les 4 s : au-delà de ce délai, la liaison est morte même si rien ne le dit */
const SILENCE = 11000;

/** « #a=… » : invitation du QR code ; « #k=… » : jeton, gardé dans l'adresse pour l'icône de l'écran d'accueil
 *  (l'app de l'écran d'accueil ne voit pas ce que Safari a enregistré). Ce qui suit « # » n'est jamais envoyé au serveur. */
export function lireAncre(h) {
  const m = /^#(a|k)=([0-9a-f]{32,64})$/.exec(h || '');
  return m ? { [m[1] === 'a' ? 'invitation' : 'jeton']: m[2] } : {};
}

/** Découpe un texte reçu par morceaux en lignes entières ; rend [messages, reste] */
export function lignes(reste, morceau) {
  const l = (reste + morceau).split('\n'), fin = l.pop();
  return [l.filter((x) => x.trim()).map((x) => JSON.parse(x)), fin];
}

/** Attente avant de réessayer : courte d'abord, 5 s au plus */
export const attente = (essai) => Math.min(5000, 400 * 2 ** Math.min(essai, 5));

const poster = (chemin, corps, jeton) => fetch(chemin, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(jeton ? { 'X-Jeton': jeton } : {}) }, body: JSON.stringify(corps) });

export class Liaison {
  constructor({ surEtat, surLien, surOubli }) {
    Object.assign(this, { surEtat, surLien, surOubli, jeton: null, etat: {}, relie: null, essai: 0, recu: 0, decalage: 0 });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.reprendre(); });
    addEventListener('online', () => this.reprendre());
    setInterval(() => { if (this.arret && Date.now() - this.recu > SILENCE) this.arret.abort(); }, 2000);
  }

  charger() {
    let garde = null;
    try { garde = localStorage.getItem(CLE); } catch { /* stockage coupé */ }
    // L'icône de l'écran d'accueil garde l'adresse du premier jour : si ce jeton a été remplacé depuis, l'autre est essayé
    this.jetons = [...new Set([lireAncre(location.hash).jeton, garde].filter(Boolean))];
    return this.suivant();
  }

  suivant() {
    this.jeton = this.jetons?.shift() || null;
    return !!this.jeton;
  }

  garder(jeton) {
    this.jeton = jeton;
    try { localStorage.setItem(CLE, jeton); } catch { /* l'adresse suffit */ }
    history.replaceState(null, '', `/#k=${jeton}`);
  }

  oublier() {
    this.jeton = null;
    try { localStorage.removeItem(CLE); } catch { /* rien à enlever */ }
    history.replaceState(null, '', '/');
    this.arret?.abort();
  }

  async associer(code, nom) {
    const r = await poster('/associer', { code, nom }), v = await r.json();
    if (!r.ok) throw new Error(v.erreur || 'Le PC a refusé.');
    this.garder(v.jeton);
    return v;
  }

  /** Coupure ou retour sur l'app : tout de suite, sans finir l'attente */
  reprendre() {
    this.essai = 0;
    if (this.arret && Date.now() - this.recu > 5000) this.arret.abort();
    this.reveil?.();
  }

  async suivre() {
    while (this.jeton) {
      this.arret = new AbortController();
      this.recu = Date.now();
      try {
        const r = await fetch('/flux', { headers: { 'X-Jeton': this.jeton }, signal: this.arret.signal, cache: 'no-store' });
        if (r.status === 401) { if (this.suivant()) continue; return this.perdu(); }
        if (!r.ok) throw new Error(r.status);
        this.jetons = [];
        this.garder(this.jeton);
        const lecteur = r.body.getReader(), texte = new TextDecoder();
        for (let reste = '', m; ;) {
          const { done, value } = await lecteur.read();
          if (done) break;
          this.recu = Date.now();
          this.lien(true);
          [m, reste] = lignes(reste, texte.decode(value, { stream: true }));
          for (const x of m) {
            if (x.oublie) return this.perdu();
            if (x.t) { this.decalage = Date.now() - x.t; delete x.t; }
            Object.assign(this.etat, x);
            this.surEtat(this.etat, Object.keys(x));
          }
        }
      } catch { /* PC éteint, app fermée ou Wi-Fi perdu : réessai */ }
      this.arret = null;
      if (!this.jeton) return;
      this.lien(false);
      await new Promise((ok) => { const t = setTimeout(ok, attente(this.essai++)); this.reveil = () => { clearTimeout(t); ok(); }; });
    }
  }

  lien(relie) {
    if (relie) this.essai = 0;
    if (this.relie !== relie) this.surLien((this.relie = relie));
  }

  perdu() {
    this.arret = null;
    this.oublier();
    this.surOubli();
  }

  /** Rend { ok, message } ; ne lève jamais d'erreur */
  async agir(action) {
    try {
      const r = await poster('/action', action, this.jeton);
      if (r.status === 401) { this.perdu(); return { ok: false, message: '' }; }
      const v = await r.json();
      return { ok: !!v.ok, message: v.message || v.erreur || '' };
    } catch {
      return { ok: false, message: 'Le PC ne répond pas.' };
    }
  }

  async partir() {
    await poster('/partir', {}, this.jeton).catch(() => {});
    this.perdu();
  }
}

/** Passe de l'adresse chiffrée au nom du PC (« mon-pc.local »), qui survit à un changement d'adresse, si ce réseau le connaît */
export async function versLeNom(nomPc, jeton) {
  if (!nomPc || nomPc === location.origin) return false;
  const arret = new AbortController(), t = setTimeout(() => arret.abort(), 2500);
  try {
    const r = await fetch(`${nomPc}/bonjour`, { signal: arret.signal });
    if ((await r.json()).app !== 'Deck Cagoule') return false;
    location.replace(`${nomPc}/#k=${jeton}`);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}
