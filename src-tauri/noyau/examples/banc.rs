// Banc d'essai : le vrai serveur avec un faux PC, sans Windows. banc <dossier ui> <pont.json> [port]
// Écrit une ligne « PRET port code » ; « code » sur l'entrée donne un nouveau code, « jeu », « fin » changent le jeu.
use noyau::actions::{Action, Musique};
use noyau::{appareils::Appareils, etat::Etat, pont::Pont, serveur::*};
use serde_json::{json, Value};
use std::io::BufRead;
use std::sync::{Arc, Mutex};

fn genre(n: &str) -> &'static str {
    match n.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        _ => "image/webp",
    }
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let ui = std::path::PathBuf::from(&a[1]);
    let etat = Arc::new(Etat::default());
    let appareils = Arc::new(Mutex::new(Appareils::default()));
    let pont = Pont::nouveau(a[2].clone().into(), etat.clone());
    pont.lancer();
    etat.poser("pc", json!({ "nom": "PC d'essai", "version": "1.0.0" }));
    etat.poser("jeu", Value::Null);
    etat.poser("materiel", json!({ "cpu": 34, "cpu_temp": 61, "gpu": 88, "gpu_temp": 67, "ram": 58, "ram_octets": 19864223744u64 }));
    etat.poser("reseau", json!({ "ms": 14, "pertes": 0 }));
    etat.poser("son", json!({ "volume": 62, "muet": false, "micro": { "muet": false }, "sortie": "a", "sorties": [{ "id": "a", "nom": "Casque" }, { "id": "b", "nom": "Enceintes" }],
        "applis": [{ "id": "rainbowsix.exe", "nom": "Rainbow Six Siege", "genre": "jeu", "volume": 80, "muet": false }, { "id": "discord.exe", "nom": "Discord", "genre": "discord", "volume": 65, "muet": false }, { "id": "spotify.exe", "nom": "Spotify", "genre": "musique", "volume": 30, "muet": false }, { "id": "chrome.exe", "nom": "Google Chrome", "genre": "navigateur", "volume": 100, "muet": true }] }));
    etat.poser("musique", json!({ "titre": "Morceau d'essai", "artiste": "Artiste inventé", "lecture": true, "position": 73.5, "depuis": noyau::appareils::maintenant() * 1000, "duree": 214, "deplacer": true, "appli": "Spotify" }));
    let pochette = r##"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 300'><defs><linearGradient id='g' x2='1' y2='1'><stop stop-color='#ff7a59'/><stop offset='1' stop-color='#4a2fbd'/></linearGradient></defs><rect width='300' height='300' fill='url(#g)'/><circle cx='150' cy='150' r='70' fill='#fff' opacity='.25'/></svg>"##;
    etat.poser("pochette", json!(format!("data:image/svg+xml,{}", pochette.replace('#', "%23").replace('<', "%3C").replace('>', "%3E"))));
    let b = |id: &str, genre: &str, nom: &str, icone: &str| json!({ "id": id, "genre": genre, "nom": nom, "icone": icone, "cible": if genre == "appli_muette" { "discord.exe" } else { "" } });
    etat.poser("boutons", json!([b("1", "clip", "Clip", "clip"), b("2", "micro", "Micro", "micro"), b("3", "appli_muette", "Discord", "discord"), b("4", "pause", "Musique", "musique"), b("5", "suivant", "Suivant", "suivant"), b("6", "son", "Son", "son"),
        b("7", "sortie", "Casque", "casque"), b("8", "lumiere", "Bureau", "lumiere"), b("9", "chrono", "Chrono", "chrono"), b("10", "lancer", "OBS", "appli"), b("11", "capture", "Capture", "capture"), b("12", "veille", "Veille", "veille")]));
    let mut l = etat.lire("boutons");
    for (i, c) in [(4, "vert"), (6, "violet"), (7, "jaune"), (9, "orange"), (10, "rose")] {
        l[i]["couleur"] = json!(c);
    }
    etat.poser("boutons", l);
    etat.poser("lumieres", json!({ "8": { "allumee": true, "intensite": 80 } }));
    let (e, p) = (etat.clone(), pont.clone());
    let changer = move |section: &'static str, f: &dyn Fn(&mut Value)| {
        let mut v = e.lire(section);
        f(&mut v);
        e.poser(section, v);
    };
    let agir = move |a: Action| -> Result<String, String> {
        eprintln!("ACTION {a:?}");
        match a {
            Action::Clip => return p.clip(),
            Action::Micro { muet } => changer("son", &|v| v["micro"]["muet"] = json!(muet.unwrap_or(v["micro"]["muet"] != true))),
            Action::Volume { cible, valeur } if cible == "general" => changer("son", &|v| v["volume"] = json!(valeur)),
            Action::Muet { cible, muet } if cible == "general" => changer("son", &|v| v["muet"] = json!(muet.unwrap_or(v["muet"] != true))),
            Action::Volume { ref cible, .. } | Action::Muet { ref cible, .. } => changer("son", &|v| {
                let x = v["applis"].as_array_mut().unwrap().iter_mut().find(|x| x["id"] == cible.as_str()).unwrap();
                match &a {
                    Action::Volume { valeur, .. } => x["volume"] = json!(valeur),
                    Action::Muet { muet, .. } => x["muet"] = json!(muet.unwrap_or(x["muet"] != true)),
                    _ => {}
                }
            }),
            Action::Lumiere { id, intensite } => changer("lumieres", &|v| v[id.as_str()] = json!({ "allumee": intensite > 0, "intensite": intensite })),
            Action::Sortie { id } => changer("son", &|v| v["sortie"] = json!(id)),
            Action::Musique { commande: Musique::Pause } => changer("musique", &|v| v["lecture"] = json!(v["lecture"] != true)),
            Action::Avancer { a } => changer("musique", &|v| v["position"] = json!(a)),
            Action::Bouton { id } => match id.as_str() {
                "1" => return p.clip(),
                "2" => changer("son", &|v| v["micro"]["muet"] = json!(v["micro"]["muet"] != true)),
                "3" => changer("son", &|v| v["applis"][1]["muet"] = json!(v["applis"][1]["muet"] != true)),
                "8" => changer("lumieres", &|v| v["8"]["allumee"] = json!(v["8"]["allumee"] != true)),
                "10" => return Err("Ce programme n'existe plus.".into()),
                _ => {}
            },
            _ => {}
        }
        Ok("Fait".into())
    };
    let contenu = Contenu { fichier: Box::new(move |n| std::fs::read(ui.join(n)).ok().map(|o| (genre(n).into(), o))), agir: Box::new(agir), telephones_changes: Box::new(|| {}) };
    let s = Serveur::lancer(a.get(3).and_then(|p| p.parse().ok()).unwrap_or(PORT), Some("pc-essai.local".into()), etat.clone(), appareils.clone(), contenu).unwrap();
    let code = || {
        let i = appareils.lock().unwrap().inviter();
        println!("PRET {} {} {}", s.port, i.code, i.secret);
    };
    code();
    for l in std::io::stdin().lock().lines().map_while(Result::ok) {
        match l.as_str() {
            "code" => code(),
            "maj" => etat.poser("pc", json!({ "nom": "PC d'essai", "version": "99.0.0" })),
            "jeu" => etat.poser("jeu", json!({ "nom": "Rainbow Six Siege", "r6": true, "depuis": noyau::appareils::maintenant() - 1500 })),
            "fin" => etat.poser("jeu", Value::Null),
            "oublier" => {
                appareils.lock().unwrap().liste.clear();
                etat.reveiller();
            }
            _ => break,
        }
    }
}
