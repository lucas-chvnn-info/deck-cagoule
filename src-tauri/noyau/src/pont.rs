// Pont vers R6 Cagoule, sur ce PC seulement (127.0.0.1) : son tableau de la partie, ses stats, son bouton Clip.
// R6 Cagoule écrit son port et son jeton dans pont.json à chaque lancement. Sans elle, tout le reste marche.

use crate::etat::Etat;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering::SeqCst};
use std::sync::Arc;
use std::time::Duration;

/// Réponse la plus grosse acceptée : un tableau de 9 manches fait quelques centaines de Ko
const REPONSE_MAX: u64 = 16 << 20;

#[derive(Clone, PartialEq, Debug)]
pub struct Adresse {
    port: u16,
    jeton: String,
}

pub fn adresse(fichier: &Path) -> Option<Adresse> {
    let v: Value = serde_json::from_str(&std::fs::read_to_string(fichier).ok()?).ok()?;
    let port = u16::try_from(v["port"].as_u64()?).ok().filter(|p| *p > 0)?;
    let jeton = v["jeton"].as_str().filter(|j| j.len() == 64 && j.bytes().all(|o| o.is_ascii_hexdigit()))?;
    Some(Adresse { port, jeton: jeton.into() })
}

pub fn demander(a: &Adresse, methode: &str, chemin: &str, corps: Option<&Value>, attente: Duration) -> Result<Value, String> {
    let erreur = |e: std::io::Error| e.to_string();
    let mut c = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, a.port)), Duration::from_secs(2)).map_err(erreur)?;
    c.set_read_timeout(Some(attente)).map_err(erreur)?;
    c.set_write_timeout(Some(Duration::from_secs(5))).map_err(erreur)?;
    let corps = corps.map(Value::to_string).unwrap_or_default();
    let genre = if corps.is_empty() { "" } else { "Content-Type: application/json\r\n" };
    let texte = format!("{methode} {chemin} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nX-Jeton: {}\r\n{genre}Content-Length: {}\r\nConnection: close\r\n\r\n{corps}", a.port, a.jeton, corps.len());
    c.write_all(texte.as_bytes()).map_err(erreur)?;
    let mut recu = Vec::new();
    // Une réponse par connexion : elle finit quand l'autre raccroche
    c.take(REPONSE_MAX).read_to_end(&mut recu).map_err(erreur)?;
    let i = recu.windows(4).position(|o| o == b"\r\n\r\n").ok_or("réponse coupée")?;
    if !recu.starts_with(b"HTTP/1.1 200") {
        return Err(String::from_utf8_lossy(&recu[..i]).lines().next().unwrap_or_default().to_string());
    }
    serde_json::from_slice(&recu[i + 4..]).map_err(|e| e.to_string())
}

/// Joueurs de la dernière manche du tableau : (profil, pseudo)
fn joueurs(tableau: &Value) -> Vec<(String, String)> {
    let derniere = tableau["manches"].as_array().and_then(|m| m.last()).map(|b| &b["joueurs"]);
    let lobby = tableau["lobby"].get("joueurs").unwrap_or(&tableau["lobby"]);
    let l = derniere.and_then(Value::as_array).or_else(|| lobby.as_array());
    l.into_iter().flatten().filter_map(|j| Some((j["profil"].as_str().filter(|p| !p.is_empty())?.to_string(), j["pseudo"].as_str()?.to_string()))).take(10).collect()
}

/// Le téléphone n'a pas besoin des endroits de chaque mort
fn alleger(tableau: &mut Value) {
    for b in tableau["manches"].as_array_mut().into_iter().flatten() {
        if let Some(o) = b.as_object_mut() {
            for lourd in ["lieux", "morts"] {
                o.remove(lourd);
            }
        }
    }
}

pub struct Pont {
    fichier: PathBuf,
    etat: Arc<Etat>,
    /// Révision du tableau montré
    revision: AtomicU64,
}

impl Pont {
    pub fn nouveau(fichier: PathBuf, etat: Arc<Etat>) -> Arc<Self> {
        Arc::new(Self { fichier, etat, revision: AtomicU64::new(0) })
    }

    /// Garde le moment, comme la touche des clips de R6 Cagoule
    pub fn clip(&self) -> Result<String, String> {
        let a = adresse(&self.fichier).ok_or("Ouvre R6 Cagoule pour garder un clip.")?;
        let (debut, attente) = (std::time::Instant::now(), Duration::from_secs(20));
        let v = match demander(&a, "POST", "/v1/clip", None, attente) {
            Ok(v) => v,
            // La réponse vient quand le fichier est écrit : long si le dossier des clips est sur un serveur
            Err(_) if debut.elapsed() >= attente => return Ok("Clip demandé, R6 Cagoule l'écrit encore.".into()),
            Err(_) => return Err("R6 Cagoule ne répond pas.".into()),
        };
        let message = v["message"].as_str().unwrap_or_default().to_string();
        if v["ok"] == true { Ok(if message.is_empty() { "Clip gardé".into() } else { message }) } else { Err(if message.is_empty() { "Clip impossible.".into() } else { message }) }
    }

    /// Suit R6 Cagoule tant qu'un téléphone regarde
    pub fn lancer(self: &Arc<Self>) {
        let p = self.clone();
        let _ = std::thread::Builder::new().name("pont".into()).spawn(move || {
            // Rien lu encore : None, et pas 0, qui est la vraie première révision de R6 Cagoule
            let mut revision = None;
            loop {
                if p.etat.telephones() == 0 {
                    std::thread::sleep(Duration::from_millis(700));
                    continue;
                }
                match p.un_tour(revision) {
                    Some(r) => revision = Some(r),
                    None => {
                        revision = None;
                        p.etat.poser("r6", Value::Null);
                        p.etat.poser("tableau", Value::Null);
                        p.etat.poser("soiree", Value::Null);
                        p.etat.poser("bans", Value::Null);
                        p.etat.poser("sites", Value::Null);
                        std::thread::sleep(Duration::from_secs(3));
                    }
                }
            }
        });
    }

    /// Attend du nouveau et le range ; la nouvelle révision, ou rien si R6 Cagoule n'est pas là
    fn un_tour(self: &Arc<Self>, revision: Option<u64>) -> Option<u64> {
        let a = adresse(&self.fichier)?;
        let e = match revision {
            None => demander(&a, "GET", "/v1/etat", None, Duration::from_secs(5)),
            Some(r) => demander(&a, "GET", &format!("/v1/attendre?revision={r}"), None, Duration::from_secs(35)),
        }
        .ok()?;
        let r = e["revision"].as_u64()?;
        self.etat.poser("r6", json!({ "version": e["version"], "jeu": e["jeu"], "clips": e["clips"] }));
        if revision == Some(r) {
            return Some(r);
        }
        let mut t = demander(&a, "GET", "/v1/tableau", None, Duration::from_secs(10)).ok()?;
        // Bilan de la soirée, depuis R6 Cagoule 1.95 ; sans lui, le téléphone montre ce qu'il a vu
        self.etat.poser("soiree", demander(&a, "GET", "/v1/session", None, Duration::from_secs(5)).unwrap_or_default());
        // Bans conseillés, depuis R6 Cagoule 1.103
        self.etat.poser("bans", demander(&a, "GET", "/v1/bans", None, Duration::from_secs(5)).unwrap_or_default());
        // Sites de bombe de la manche à venir, depuis R6 Cagoule 1.117
        self.etat.poser("sites", demander(&a, "GET", "/v1/sites", None, Duration::from_secs(5)).unwrap_or_default());
        let l = joueurs(&t);
        alleger(&mut t);
        // Le tableau part tout de suite ; saisons et agents, plus lents, le complètent ensuite. Ceux d'avant restent affichés.
        let avant = self.etat.lire("tableau");
        for cle in ["saisons", "agents"] {
            t[cle] = avant.get(cle).cloned().unwrap_or_else(|| json!({}));
        }
        self.etat.poser("tableau", t);
        self.revision.store(r, SeqCst);
        if !l.is_empty() {
            let p = self.clone();
            let _ = std::thread::Builder::new().name("pont-stats".into()).spawn(move || p.completer(&a, r, &l));
        }
        Some(r)
    }

    /// Ajoute une partie du tableau, sauf si une nouvelle manche est arrivée entre-temps
    fn ajouter(&self, revision: u64, cle: &str, v: Value) -> bool {
        if self.revision.load(SeqCst) != revision {
            return false;
        }
        let mut t = self.etat.lire("tableau");
        if t.is_object() {
            t[cle] = v;
            self.etat.poser("tableau", t);
        }
        true
    }

    /// Saisons et agents : ils peuvent prendre plusieurs secondes. Un joueur absent d'une réponse est encore en
    /// chargement : redemandé, les saisons moins souvent que les agents.
    fn completer(&self, a: &Adresse, revision: u64, l: &[(String, String)]) {
        let complet = |v: &Value| l.iter().all(|j| v.get(&j.0).or_else(|| v.get(j.0.to_lowercase())).is_some());
        let profils: Vec<_> = l.iter().map(|j| &j.0).collect();
        let paires: Vec<_> = l.iter().map(|j| json!([j.0, j.1])).collect();
        let (mut saisons, mut agents) = (false, false);
        for tour in 0..24 {
            if self.etat.telephones() == 0 {
                return;
            }
            for (cle, chemin, corps, fini, tous_les) in [("saisons", "/v1/saisons", json!({ "profils": profils }), &mut saisons, 4), ("agents", "/v1/agents", json!({ "joueurs": paires }), &mut agents, 1)] {
                if *fini || tour % tous_les != 0 {
                    continue;
                }
                if let Ok(v) = demander(a, "POST", chemin, Some(&corps), Duration::from_secs(40)) {
                    *fini = complet(&v);
                    if !self.ajouter(revision, cle, v) {
                        return;
                    }
                }
            }
            if saisons && agents {
                return;
            }
            std::thread::sleep(Duration::from_secs(3));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn suit_un_faux_r6_cagoule() {
        let ecoute = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = ecoute.local_addr().unwrap().port();
        let jeton = crate::hasard(32);
        let f = std::env::temp_dir().join(format!("deck-pont-{}.json", std::process::id()));
        std::fs::write(&f, json!({ "v": 1, "port": port, "jeton": jeton }).to_string()).unwrap();
        let j = jeton.clone();
        std::thread::spawn(move || {
            for c in ecoute.incoming() {
                let mut c = c.unwrap();
                let mut t = [0u8; 4096];
                let n = c.read(&mut t).unwrap();
                let d = String::from_utf8_lossy(&t[..n]).to_string();
                assert!(d.contains(&format!("X-Jeton: {j}")) && !d.contains("Origin"));
                let corps = match d.split(' ').nth(1).unwrap() {
                    "/v1/etat" => json!({ "v": 1, "version": "1.89.0", "revision": 0, "jeu": { "nom": "R6", "r6": true, "depuis_s": 3 }, "clips": { "actif": true } }),
                    "/v1/tableau" => json!({ "manches": [{ "lieux": [1, 2], "joueurs": [{ "profil": "p1", "pseudo": "Un" }, { "profil": "", "pseudo": "?" }] }], "ubisoft": {}, "ubisoft_connecte": true, "lobby": null }),
                    "/v1/session" => json!({ "gagnees": 2, "parties": [] }),
                    "/v1/bans" => json!({ "compte": "Un", "maps": [], "agents": [] }),
                    "/v1/sites" => json!({ "manche": 2 }),
                    "/v1/saisons" => json!({ "p1": [] }),
                    "/v1/agents" => json!({ "p1": { "att": [] } }),
                    "/v1/clip" => json!({ "ok": true, "message": "Clip gardé : 30 s" }),
                    x => panic!("{x}"),
                }
                .to_string();
                c.write_all(format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{corps}", corps.len()).as_bytes()).unwrap();
            }
        });
        let etat = Arc::new(Etat::default());
        let premier = etat.regarder();
        let p = Pont::nouveau(f.clone(), etat.clone());
        assert_eq!(p.un_tour(None), Some(0), "R6 Cagoule commence à 0 : son tableau est lu quand même");
        // Saisons et agents arrivent dans un second temps
        for _ in 0..50 {
            std::thread::sleep(Duration::from_millis(40));
            if etat.lire("tableau")["agents"].get("p1").is_some() {
                break;
            }
        }
        let t = etat.lire("tableau");
        assert_eq!((&t["saisons"], &t["agents"]["p1"]["att"], t["manches"][0].get("lieux")), (&json!({ "p1": [] }), &json!([]), None));
        assert_eq!((&etat.lire("r6")["jeu"]["r6"], &etat.lire("soiree")["gagnees"]), (&json!(true), &json!(2)));
        assert_eq!((&etat.lire("bans")["compte"], &etat.lire("sites")["manche"]), (&json!("Un"), &json!(2)));
        assert_eq!(p.clip().unwrap(), "Clip gardé : 30 s");
        std::fs::remove_file(&f).unwrap();
        assert!(p.un_tour(Some(0)).is_none() && p.clip().is_err());
        drop(premier);
    }

    #[test]
    fn fichier_du_pont_abime() {
        let f = std::env::temp_dir().join(format!("deck-pont-faux-{}.json", std::process::id()));
        for t in ["", "{}", r#"{"port":70000,"jeton":"aa"}"#, r#"{"port":80,"jeton":"zz"}"#] {
            std::fs::write(&f, t).unwrap();
            assert_eq!(adresse(&f), None, "{t}");
        }
        std::fs::remove_file(&f).unwrap();
    }
}
