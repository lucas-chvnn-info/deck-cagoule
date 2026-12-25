// Faux R6 Cagoule pour les essais : même contrat que le vrai pont, joueurs et chiffres inventés
const http = require('http'), fs = require('fs'), crypto = require('crypto');
exports.lancer = (fichier, { mode = 'solo_duo' } = {}) => new Promise((ok) => {
  const jeton = crypto.randomBytes(32).toString('hex'), noms = ['Toi_Test', 'Ami_Un', 'Ami_Deux', 'Quatre', 'Cinq', 'Adv_A', 'Adv_B', 'Adv_C', 'Adversaire_Long_', 'Adv_E'], ops = ['Ash', 'Thermite', 'Twitch', 'Ace', 'Sledge', 'Doc', 'Bandit', 'Smoke', 'Mute', 'Fuze'], armes = ['G36C', '556XI', 'F2', 'AK-12', 'L85A2', 'MP5', 'MP7', 'FMG-9', 'M590A1', 'AK-74M'];
  const e = { revision: 0, jeu: null, manches: 0, clips: 0, dernier: null, demandes: [] }, attend = new Set();
  const joueurs = (m) => noms.map((pseudo, i) => ({ pseudo, profil: 'x' + i, equipe: i < 5 ? 0 : 1, operateur: ops[(i + m) % 10], arme: armes[i], lien: i === 0 ? 5 : i === 1 ? 3 : 1, kills: i === 7 ? 2 : (i + m) % 3 ? 1 : 0, mort: (i * m) % 2 === 1 || (m === 5 && i === 0), assists: i % 2, kills_tete: i % 2, inflige: 90 + i * 11, recu: 80, soins: 0, partie: null }));
  const T0 = Date.now() - 36e5, G = { 5: 'VDVDVDVDVD', 6: 'VVVVVDVVDV', 7: 'VVVVVDVVDV', 4: 'DDDDDVDVDV' };
  const stat = (i) => i === 7 ? null : ({ matchs: G[i] ? [...G[i]].map((c, k) => [T0 - k * 24e5 - (i > 5 ? 1 : i) * 1000, c === 'V' ? 1 : -1]) : [], rang: 16 + i, saison: 44, pic_saison: 18 + i, niveau: i === 6 ? 54 : 100 + i, kills: i === 6 ? 420 : 200 + 20 * i, morts: 230, victoires: 40, defaites: 38 - i, abandons: 1, points: 2600, classe: true, solo_duo: { rang: 22 + i, points: 3150, pic_saison: 24 + i, kills: i === 6 ? 420 : 190 + 25 * i, morts: 230, victoires: 30 + i, defaites: 28, abandons: 0 } });
  const saisons = (i) => [44, 43, 42, 41, 40, 39].map((n, k) => ({ saison: n, nom: '', rang: n > 41 ? 20 + i - k : 18 + i - k, pic_saison: 21 + i - k, points: 2500, victoires: 60 - k, defaites: 50, abandons: 0, kills: 400 + 14 * i - 20 * k, morts: 400, solo_duo: null }));
  const monter = () => { e.revision++; for (const f of attend) f(); attend.clear(); };
  const s = http.createServer((q, r) => {
    let corps = '';
    q.on('data', (d) => (corps += d)).on('end', () => {
      const u = new URL(q.url, 'http://x'), rendre = (code, v) => { const t = JSON.stringify(v); r.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(t), Connection: 'close' }); r.end(t); };
      e.demandes.push(u.pathname);
      if (q.headers['x-jeton'] !== jeton) return rendre(401, null);
      if (q.headers.origin) return rendre(403, null);
      const etat = () => ({ v: 1, version: '1.90.1', revision: e.revision, jeu: e.jeu, clips: { actif: true, enregistrement: !!e.jeu, probleme: null, dernier: e.dernier } });
      if (u.pathname === '/v1/etat') return rendre(200, etat());
      if (u.pathname === '/v1/attendre') { if (+u.searchParams.get('revision') < e.revision) return rendre(200, etat()); const f = () => { clearTimeout(t); rendre(200, etat()); }, t = setTimeout(() => { attend.delete(f); f(); }, 25000); return attend.add(f); }
      if (u.pathname === '/v1/tableau') {
        const base = { partie: 'p1', map: 'Nighthaven Labs', moi: 'Toi_Test', mode };
        const manches = Array.from({ length: e.manches }, (_, k) => k + 1).map((m) => ({ ...base, manche: m, nous: Math.ceil(m / 2), eux: Math.floor(m / 2), gagnee: m % 2 === 1, attaque: m < 4, coups: [{ tireur: 'Adv_B', victime: 'Toi_Test', degats: 80, final: m < 3 }, { tireur: 'Toi_Test', victime: 'Adv_B', degats: 45, final: m === 2 }, { tireur: 'Toi_Test', victime: 'Adv_E', degats: 100, final: m === 5, tete: 60 }, { tireur: 'Toi_Test', victime: 'Adv_A', degats: 31, final: false }, { tireur: 'Quatre', victime: 'Adv_A', degats: 69, final: true }, ...(m === 5 ? [{ tireur: 'Adv_B', victime: 'Toi_Test', degats: 40, final: true, tete: 40 }] : [])], feed: [], joueurs: joueurs(m) }));
        return rendre(200, { manches, rencontres: { Adv_A: { contre: 3, avec: 1, ensemble: { Adv_E: 4 } }, Adv_E: { contre: 1, avec: 0, ensemble: { Adv_A: 4 } } }, ubisoft: Object.fromEntries(noms.map((x, i) => { const v = stat(i); if (x === 'Toi_Test' && v) v.solo_duo.points += e.points || 0; return [x, v]; })), ubisoft_connecte: true, lobby: e.jeu && !e.manches ? { ...base, joueurs: joueurs(0).map(({ pseudo, profil, equipe, operateur, lien }) => ({ pseudo, profil, equipe, operateur, lien })) } : null });
      }
      if (u.pathname === '/v1/sites') return rendre(200, e.manches && e.manches < 9 ? { map: 'Nighthaven Labs', manche: e.manches + 1, attaque: e.manches < 3, probable: 'Command Center · Servers', exclus: ['Tank · Assembly'], a_prendre: [{ site: 'Tank · Assembly', gagnees: 4, jouees: 7, bloque: false }, { site: 'Storage · Control Room', gagnees: 3, jouees: 6, bloque: false }] } : null);
      if (u.pathname === '/v1/bans') return rendre(200, { compte: 'Toi_Test', maps: [{ nom: 'Oregon', gagnees: 1, jouees: 5, note: 28 }, { nom: 'Border', gagnees: 4, jouees: 11, note: 39 }, { nom: 'Bank', gagnees: 8, jouees: 12, note: 63 }], agents: [{ nom: 'Mute', attaquant: false, kills: 6, morts: 11 }, { nom: 'Jäger', attaquant: false, kills: 3, morts: 6 }, { nom: 'Ash', attaquant: true, kills: 9, morts: 16 }, { nom: 'Buck', attaquant: true, kills: 2, morts: 4 }] });
      if (u.pathname === '/v1/session') { const h = Date.now(), n = e.manches; return rendre(200, { gagnees: 1, perdues: 1, kills: 45, morts: 36, parties: [...(n ? [{ date_ms: h - 6e5, compte: 'Toi_Test', map: 'Nighthaven Labs', mode, nous: Math.ceil(n / 2), eux: Math.floor(n / 2), score: [4, 3, 1], mvp: false }] : []), { date_ms: h - 36e5, compte: 'Toi_Test', map: 'Bank', mode, nous: 4, eux: 2, score: [41, 33, 12], mvp: true }, { date_ms: h - 66e5, compte: 'Toi_Test', map: 'Border', mode, nous: 1, eux: 4, score: null, mvp: false }] }); }
      if (u.pathname === '/v1/saisons') return setTimeout(() => rendre(200, Object.fromEntries(JSON.parse(corps).profils.map((p) => [p, p === 'x7' ? [] : saisons(+p.slice(1))]))), 300);
      if (u.pathname === '/v1/agents') { e.tours = (e.tours || 0) + 1; return rendre(200, Object.fromEntries(JSON.parse(corps).joueurs.filter(([p]) => e.tours > 1 || p !== 'x4').map(([p], i) => [p, p === 'x7' ? null : { att: [['Ash', 47], ['Twitch', 30]].map(([nom, manches]) => ({ nom, manches, kd: 1 + i / 20 })), def: [['Doc', 60], ['Jäger', 41]].map(([nom, manches]) => ({ nom, manches, kd: 1.4 })) }]))); }
      if (u.pathname === '/v1/clip') { e.clips++; return rendre(200, e.jeu ? { ok: true, message: 'Clip gardé : 30 dernières secondes' } : { ok: false, message: 'Aucune partie en cours.' }); }
      rendre(404, null);
    });
  }).listen(0, '127.0.0.1', () => {
    fs.writeFileSync(fichier, JSON.stringify({ v: 1, port: s.address().port, jeton }));
    ok({ e, partie: (n) => { e.jeu = { nom: 'Rainbow Six Siege', r6: true, depuis_s: 60 }; e.manches = n; monter(); }, points: (n) => { e.points = n; monter(); }, dernier: (d) => { e.dernier = d; monter(); }, fin: () => { e.jeu = null; monter(); }, fermer: () => { s.closeAllConnections(); s.close(); } });
  });
});
