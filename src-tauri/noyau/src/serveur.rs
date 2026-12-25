// Le petit serveur web du téléphone. Réseau de la maison seulement ; la page est publique, tout le reste demande
// le jeton d'un téléphone associé. Un fil par connexion, un nombre borné de connexions, rien ne tourne au repos.

use crate::actions::Action;
use crate::appareils::{Appareils, Refus};
use crate::etat::Etat;
use crate::reseau;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const PORT: u16 = 47800;
/// Ports essayés à la suite si le premier est pris
const PORTS: u16 = 10;
const CONNEXIONS: usize = 48;
/// Flux ouverts en même temps
const FLUX: usize = 8;
const ENTETE_MAX: usize = 8192;
const CORPS_MAX: usize = 4096;
/// Un signe de vie, pour que le téléphone voie vite une coupure
const BATTEMENT: Duration = Duration::from_secs(4);

type Fichier = dyn Fn(&str) -> Option<(String, Vec<u8>)> + Send + Sync;
type Agir = dyn Fn(Action) -> Result<String, String> + Send + Sync;

pub struct Contenu {
    /// Fichier de la page (« tel/index.html », « rangs/… ») : type et octets
    pub fichier: Box<Fichier>,
    pub agir: Box<Agir>,
    /// La liste des téléphones a changé : à enregistrer
    pub telephones_changes: Box<dyn Fn() + Send + Sync>,
}

struct Partage {
    port: u16,
    nom: Option<String>,
    etat: Arc<Etat>,
    appareils: Arc<Mutex<Appareils>>,
    contenu: Contenu,
    arret: AtomicBool,
    connexions: AtomicUsize,
}

pub struct Serveur {
    pub port: u16,
    partage: Arc<Partage>,
}

/// Une place occupée, rendue même si la réponse échoue
struct Place<'a>(&'a AtomicUsize);

impl Drop for Place<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, SeqCst);
    }
}

impl Serveur {
    /// `nom` : « mon-pc.local »
    pub fn lancer(premier: u16, nom: Option<String>, etat: Arc<Etat>, appareils: Arc<Mutex<Appareils>>, contenu: Contenu) -> Result<Self, String> {
        let ecoute = (premier..premier.saturating_add(PORTS))
            .find_map(|p| TcpListener::bind((Ipv4Addr::UNSPECIFIED, p)).ok())
            .ok_or("Aucun port libre sur ce PC")?;
        let port = ecoute.local_addr().map_err(|e| e.to_string())?.port();
        let partage = Arc::new(Partage { port, nom, etat, appareils, contenu, arret: AtomicBool::new(false), connexions: AtomicUsize::new(0) });
        let p = partage.clone();
        std::thread::Builder::new()
            .name("serveur".into())
            .spawn(move || {
                for c in ecoute.incoming() {
                    if p.arret.load(SeqCst) {
                        return;
                    }
                    let Ok(c) = c else {
                        std::thread::sleep(Duration::from_millis(200));
                        continue;
                    };
                    if !c.peer_addr().is_ok_and(|a| reseau::maison(a.ip())) || p.connexions.load(SeqCst) >= CONNEXIONS {
                        continue;
                    }
                    p.connexions.fetch_add(1, SeqCst);
                    let q = p.clone();
                    if std::thread::Builder::new().name("telephone".into()).stack_size(256 << 10).spawn(move || servir(c, &q)).is_err() {
                        p.connexions.fetch_sub(1, SeqCst);
                    }
                }
            })
            .map_err(|e| e.to_string())?;
        Ok(Self { port, partage })
    }
}

impl Drop for Serveur {
    fn drop(&mut self) {
        self.partage.arret.store(true, SeqCst);
        self.partage.etat.reveiller();
        // Réveille le fil qui attend une connexion : il voit l'arrêt et rend le port
        let _ = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, self.port)), Duration::from_millis(500));
    }
}

struct Demande {
    methode: String,
    chemin: String,
    entetes: Vec<(String, String)>,
    corps: Vec<u8>,
}

impl Demande {
    fn entete(&self, nom: &str) -> Option<&str> {
        self.entetes.iter().find(|(n, _)| n == nom).map(|(_, v)| v.as_str())
    }
}

/// La demande, ou rien si elle est mal écrite, trop longue ou trop lente
fn lire(c: &mut TcpStream) -> Option<Demande> {
    let (fin, mut recu, mut morceau) = (Instant::now() + Duration::from_secs(5), Vec::new(), [0u8; 2048]);
    let mut encore = |recu: &mut Vec<u8>| {
        let reste = fin.checked_duration_since(Instant::now()).filter(|d| !d.is_zero())?;
        c.set_read_timeout(Some(reste)).ok()?;
        let n = c.read(&mut morceau).ok().filter(|n| *n > 0)?;
        recu.extend(&morceau[..n]);
        Some(())
    };
    let tete = loop {
        if let Some(i) = recu.windows(4).position(|o| o == b"\r\n\r\n") {
            break i;
        }
        if recu.len() > ENTETE_MAX {
            return None;
        }
        encore(&mut recu)?;
    };
    let texte = std::str::from_utf8(&recu[..tete]).ok()?;
    let mut lignes = texte.split("\r\n");
    let mut mots = lignes.next()?.split(' ');
    let (methode, adresse) = (mots.next()?.to_string(), mots.next()?);
    let chemin = adresse.split('?').next()?.to_string();
    let entetes: Vec<(String, String)> = lignes.filter_map(|l| l.split_once(':')).map(|(n, v)| (n.trim().to_ascii_lowercase(), v.trim().to_string())).collect();
    let mut d = Demande { methode, chemin, entetes, corps: vec![] };
    let longueur: usize = d.entete("content-length").map_or(Some(0), |l| l.parse().ok())?;
    if longueur > CORPS_MAX || d.entete("transfer-encoding").is_some() {
        return None;
    }
    while recu.len() < tete + 4 + longueur {
        encore(&mut recu)?;
    }
    d.corps = recu[tete + 4..tete + 4 + longueur].to_vec();
    Some(d)
}

const COMMUN: &str = "Connection: close\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\n";

fn repondre(c: &mut TcpStream, code: &str, genre: &str, plus: &str, corps: &[u8]) {
    let tete = format!("HTTP/1.1 {code}\r\nContent-Type: {genre}\r\nContent-Length: {}\r\n{COMMUN}{plus}\r\n", corps.len());
    let _ = c.write_all(tete.as_bytes()).and_then(|_| c.write_all(corps));
}

fn repondre_json(c: &mut TcpStream, code: &str, v: Value) {
    repondre(c, code, "application/json; charset=utf-8", "Cache-Control: no-store\r\n", v.to_string().as_bytes());
}

fn servir(mut c: TcpStream, p: &Arc<Partage>) {
    let _place = Place(&p.connexions);
    let _ = c.set_nodelay(true);
    let _ = c.set_write_timeout(Some(Duration::from_secs(6)));
    let Some(d) = lire(&mut c) else { return };
    let nom = p.nom.as_deref();
    if !d.entete("host").is_some_and(|h| reseau::hote_permis(h, p.port, nom)) {
        return repondre_json(&mut c, "421 Misdirected Request", json!({ "erreur": "Adresse inconnue" }));
    }
    let origine = d.entete("origin");
    if origine.is_some_and(|o| !reseau::origine_permise(o, p.port, nom)) {
        return repondre_json(&mut c, "403 Forbidden", json!({ "erreur": "Origine refusée" }));
    }
    match (d.methode.as_str(), d.chemin.as_str()) {
        // Sert au téléphone à voir si le nom du PC marche sur ce réseau. Ne dit rien d'autre.
        ("GET", "/bonjour") => {
            let cors = origine.map(|o| format!("Access-Control-Allow-Origin: {o}\r\nVary: Origin\r\n")).unwrap_or_default();
            repondre(&mut c, "200 OK", "application/json", &format!("{cors}Cache-Control: no-store\r\n"), br#"{"app":"Deck Cagoule"}"#)
        }
        ("GET", "/flux") => flux(c, &d, p),
        ("POST", "/associer" | "/action" | "/partir") => {
            // Un formulaire d'une page étrangère ne peut pas envoyer ce type sans demander la permission au serveur
            if !d.entete("content-type").is_some_and(|t| t.starts_with("application/json")) {
                return repondre_json(&mut c, "415 Unsupported Media Type", json!({ "erreur": "JSON attendu" }));
            }
            let (code, v) = if d.chemin == "/associer" { associer(&d, p) } else { commande(&d, p) };
            repondre_json(&mut c, code, v)
        }
        ("GET", chemin) => fichier(&mut c, chemin, p),
        _ => repondre_json(&mut c, "405 Method Not Allowed", json!({ "erreur": "Non" })),
    }
}

fn associer(d: &Demande, p: &Partage) -> (&'static str, Value) {
    let v: Value = serde_json::from_slice(&d.corps).unwrap_or_default();
    let (code, nom) = (v["code"].as_str().unwrap_or_default(), v["nom"].as_str().unwrap_or_default());
    // Une réponse toujours un peu lente : deviner un code n'est pas une course
    std::thread::sleep(Duration::from_millis(300));
    let r = p.appareils.lock().unwrap().associer(code, nom);
    match r {
        Ok((jeton, a)) => {
            (p.contenu.telephones_changes)();
            ("200 OK", json!({ "jeton": jeton, "id": a.id, "nom_pc": p.nom.as_ref().map(|n| format!("http://{n}:{}", p.port)) }))
        }
        Err(Refus::Ferme) => ("403 Forbidden", json!({ "erreur": "Sur le PC, clique d'abord sur « Associer un téléphone »." })),
        Err(Refus::Faux { reste: 0 }) => ("403 Forbidden", json!({ "erreur": "Trop d'essais. Demande un nouveau code sur le PC." })),
        Err(Refus::Faux { reste }) => ("403 Forbidden", json!({ "erreur": format!("Ce n'est pas le bon code. Encore {reste} essai{}.", if reste > 1 { "s" } else { "" }) })),
        Err(Refus::Trop) => ("403 Forbidden", json!({ "erreur": "Trop de téléphones associés : oublies-en un sur le PC." })),
    }
}

/// Numéro du téléphone qui parle, ou rien
fn qui(d: &Demande, p: &Partage) -> Option<String> {
    let jeton = d.entete("x-jeton")?;
    p.appareils.lock().unwrap().reconnaitre(jeton).map(|a| a.id.clone())
}

const INCONNU: &str = "Ce téléphone n'est plus associé.";

fn commande(d: &Demande, p: &Partage) -> (&'static str, Value) {
    let Some(id) = qui(d, p) else { return ("401 Unauthorized", json!({ "erreur": INCONNU })) };
    if d.chemin == "/partir" {
        p.appareils.lock().unwrap().oublier(&id);
        (p.contenu.telephones_changes)();
        return ("200 OK", json!({ "ok": true }));
    }
    let Some(a) = Action::lire(&d.corps) else { return ("400 Bad Request", json!({ "erreur": "Action inconnue" })) };
    match (p.contenu.agir)(a) {
        Ok(message) => ("200 OK", json!({ "ok": true, "message": message })),
        Err(e) => ("200 OK", json!({ "ok": false, "message": e })),
    }
}

/// Le direct : une ligne JSON par changement, une ligne vide pour dire « toujours là »
fn flux(mut c: TcpStream, d: &Demande, p: &Partage) {
    let Some(id) = qui(d, p) else { return repondre_json(&mut c, "401 Unauthorized", json!({ "erreur": INCONNU })) };
    let regard = p.etat.regarder();
    if p.etat.telephones() > FLUX {
        return repondre_json(&mut c, "503 Service Unavailable", json!({ "erreur": "Trop de téléphones ouverts en même temps." }));
    }
    p.appareils.lock().unwrap().passage(&id);
    (p.contenu.telephones_changes)();
    let tete = format!("HTTP/1.1 200 OK\r\nContent-Type: application/x-ndjson; charset=utf-8\r\nCache-Control: no-store\r\n{COMMUN}\r\n");
    // Safari garde les premiers octets d'une réponse avant de les donner : un peu de blanc les fait partir
    let mut ok = c.write_all(tete.as_bytes()).and_then(|_| c.write_all(format!("{}\n", " ".repeat(1024)).as_bytes())).is_ok();
    let mut vu = 0;
    while ok && !p.arret.load(SeqCst) {
        let ligne = match p.etat.nouveau(vu, BATTEMENT) {
            Some((n, mut v)) => {
                vu = n;
                // Heure du PC (ms) : le téléphone en déduit la place dans la musique, même si les deux horloges diffèrent
                v["t"] = json!(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64));
                format!("{v}\n")
            }
            None => "\n".into(),
        };
        // Oublié sur le PC pendant qu'il regardait : la page l'apprend tout de suite
        if !p.appareils.lock().unwrap().existe(&id) {
            let _ = c.write_all(b"{\"oublie\":true}\n");
            break;
        }
        ok = c.write_all(ligne.as_bytes()).is_ok();
    }
    drop(regard);
}

fn fichier(c: &mut TcpStream, chemin: &str, p: &Partage) {
    let demande = match chemin {
        "/" => "tel/index.html",
        autre => autre.trim_start_matches('/'),
    };
    // Seulement la page du téléphone et ses images, jamais le reste de l'app
    let propre = !demande.contains("..") && demande.bytes().all(|o| o.is_ascii_alphanumeric() || b"/._-".contains(&o));
    let permis = propre && ["tel/", "r6/", "rangs/", "operateurs/"].iter().any(|d| demande.starts_with(d));
    match permis.then(|| (p.contenu.fichier)(demande)).flatten() {
        Some((genre, octets)) => {
            let cache = if genre.starts_with("image/") { "Cache-Control: max-age=86400\r\n" } else { "Cache-Control: no-store\r\n" };
            let nom = p.nom.as_ref().map(|n| format!(" http://{n}:{}", p.port)).unwrap_or_default();
            let csp = format!("Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src data:; connect-src 'self'{nom}; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\r\n");
            repondre(c, "200 OK", &genre, &format!("{cache}{csp}"), &octets)
        }
        None => repondre(c, "404 Not Found", "text/plain", "", b""),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Banc {
        s: Serveur,
        etat: Arc<Etat>,
        appareils: Arc<Mutex<Appareils>>,
        faits: Arc<Mutex<Vec<Action>>>,
    }

    fn banc(port: u16) -> Banc {
        let (etat, appareils, faits) = (Arc::new(Etat::default()), Arc::new(Mutex::new(Appareils::default())), Arc::new(Mutex::new(vec![])));
        let f = faits.clone();
        let contenu = Contenu {
            fichier: Box::new(|n| (n == "tel/index.html").then(|| ("text/html; charset=utf-8".into(), b"<p>page</p>".to_vec()))),
            agir: Box::new(move |a| {
                f.lock().unwrap().push(a);
                Ok("fait".into())
            }),
            telephones_changes: Box::new(|| {}),
        };
        let s = Serveur::lancer(port, Some("pc-test.local".into()), etat.clone(), appareils.clone(), contenu).unwrap();
        Banc { s, etat, appareils, faits }
    }

    impl Banc {
        fn brut(&self, texte: &str) -> String {
            let mut c = TcpStream::connect((Ipv4Addr::LOCALHOST, self.s.port)).unwrap();
            c.set_read_timeout(Some(Duration::from_secs(8))).unwrap();
            c.write_all(texte.as_bytes()).unwrap();
            let mut r = String::new();
            let _ = c.read_to_string(&mut r);
            r
        }
        fn get(&self, chemin: &str, plus: &str) -> String {
            self.brut(&format!("GET {chemin} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n{plus}\r\n", self.s.port))
        }
        fn post(&self, chemin: &str, plus: &str, corps: &str) -> String {
            self.brut(&format!("POST {chemin} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{plus}\r\n{corps}", self.s.port, corps.len()))
        }
        fn associe(&self) -> String {
            let code = self.appareils.lock().unwrap().inviter().code;
            let r = self.post("/associer", "", &format!(r#"{{"code":"{code}","nom":"Essai"}}"#));
            let v: Value = serde_json::from_str(r.split("\r\n\r\n").nth(1).unwrap()).unwrap();
            v["jeton"].as_str().unwrap().into()
        }
    }

    #[test]
    fn la_page_et_rien_de_plus() {
        let b = banc(48300);
        assert!(b.get("/", "").ends_with("<p>page</p>"));
        for c in ["/index.html", "/tel/../config.json", "/tel/%2e%2e/x", "/config.json", "//tel/index.htm", "/tel/absent.js"] {
            assert!(b.get(c, "").starts_with("HTTP/1.1 404"), "{c}");
        }
        assert!(b.brut("GET / HTTP/1.1\r\n\r\n").starts_with("HTTP/1.1 421"), "sans Host");
        assert!(b.brut("GET / HTTP/1.1\r\nHost: mechant.example\r\n\r\n").starts_with("HTTP/1.1 421"));
        assert_eq!(b.brut(&"x".repeat(ENTETE_MAX + 4000)), "");
        assert!(b.brut(&format!("PUT / HTTP/1.1\r\nHost: 127.0.0.1:{}\r\n\r\n", b.s.port)).starts_with("HTTP/1.1 405"));
    }

    #[test]
    fn rien_sans_jeton() {
        let b = banc(48320);
        for r in [b.get("/flux", ""), b.get("/flux", "X-Jeton: faux\r\n"), b.post("/action", "", r#"{"action":"clip"}"#), b.post("/partir", "X-Jeton: 00\r\n", "{}")] {
            assert!(r.starts_with("HTTP/1.1 401"), "{r}");
        }
        assert!(b.post("/associer", "", r#"{"code":"000000"}"#).starts_with("HTTP/1.1 403"));
        assert!(b.faits.lock().unwrap().is_empty());
    }

    #[test]
    fn page_etrangere_refusee() {
        let b = banc(48340);
        let j = b.associe();
        let r = b.post("/action", &format!("X-Jeton: {j}\r\nOrigin: http://mechant.example\r\n"), r#"{"action":"clip"}"#);
        assert!(r.starts_with("HTTP/1.1 403"));
        let formulaire = b.brut(&format!("POST /action HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Type: text/plain\r\nX-Jeton: {j}\r\nContent-Length: 17\r\n\r\n{{\"action\":\"clip\"}}", b.s.port));
        assert!(formulaire.starts_with("HTTP/1.1 415"));
        assert!(b.faits.lock().unwrap().is_empty());
        let nom = format!("Origin: http://pc-test.local:{}\r\n", b.s.port);
        assert!(b.get("/bonjour", &nom).contains("Access-Control-Allow-Origin: http://pc-test.local"));
        assert!(b.get("/bonjour", "Origin: http://mechant.example\r\n").starts_with("HTTP/1.1 403"));
    }

    #[test]
    fn associe_puis_agit_puis_oublie() {
        let b = banc(48360);
        let j = b.associe();
        let r = b.post("/action", &format!("X-Jeton: {j}\r\n"), r#"{"action":"micro","muet":true}"#);
        assert!(r.starts_with("HTTP/1.1 200") && r.contains("fait"));
        assert_eq!(*b.faits.lock().unwrap(), [Action::Micro { muet: Some(true) }]);
        assert!(b.post("/action", &format!("X-Jeton: {j}\r\n"), r#"{"action":"lancer","chemin":"x"}"#).starts_with("HTTP/1.1 400"));
        // Le direct : tout au départ, puis « oublié » quand le PC retire le téléphone
        b.etat.poser("jeu", json!({ "nom": "Essai" }));
        let (app, etat) = (b.appareils.clone(), b.etat.clone());
        let t = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(400));
            assert_eq!(etat.telephones(), 1);
            etat.poser("son", json!({ "volume": 3 }));
            std::thread::sleep(Duration::from_millis(200));
            let id = app.lock().unwrap().liste[0].id.clone();
            app.lock().unwrap().oublier(&id);
            etat.reveiller();
        });
        let r = b.get("/flux", &format!("X-Jeton: {j}\r\n"));
        t.join().unwrap();
        assert!(r.contains(r#"{"jeu":{"nom":"Essai"},"t":"#) && r.contains(r#"{"son":{"volume":3},"t":"#) && r.trim_end().ends_with(r#"{"oublie":true}"#), "{r}");
        std::thread::sleep(Duration::from_millis(100));
        assert_eq!(b.etat.telephones(), 0);
        assert!(b.post("/partir", &format!("X-Jeton: {j}\r\n"), "{}").starts_with("HTTP/1.1 401"));
    }

    #[test]
    fn port_rendu() {
        let b = banc(48380);
        assert_eq!(b.s.port, 48380);
        drop(b);
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(banc(48380).s.port, 48380);
    }
}
