// Réglages, boutons et téléphones associés, en JSON dans %APPDATA%\ch.lucas-chvnn.deck-cagoule.

use noyau::appareils::Appareil;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq, Default)]
#[serde(default)]
pub struct Bouton {
    pub id: String,
    /// clip, micro, son, sortie, appli_muette, pause, suivant, precedent, chrono, lancer, site, lumiere, verrouiller, veille, suite, niveau
    pub genre: String,
    pub nom: String,
    pub icone: String,
    /// Programme à lancer, adresse d'un site, lumière, application à couper, boutons d'une suite : reste sur le PC (sauf l'application)
    pub cible: String,
    pub secondes: u32,
    /// Volume voulu (niveau), de 0 à 100
    pub valeur: u8,
    /// Montré : toujours (vide), seulement « jeu » ou seulement « hors » jeu
    pub quand: String,
    /// Part tout seul : jamais (vide), quand un « jeu » s'ouvre, ou à sa « fin »
    pub seul: String,
    /// Couleur de l'icône : bleu si vide ; pas de rouge, qui veut dire « coupé »
    pub couleur: String,
}

pub const GENRES: [&str; 16] = ["clip", "micro", "son", "sortie", "appli_muette", "pause", "suivant", "precedent", "chrono", "lancer", "site", "lumiere", "verrouiller", "veille", "suite", "niveau"];
/// Ce qu'une suite peut enchaîner : ni une autre suite (boucle), ni le compte à rebours (il vit sur le téléphone), ni la veille
const DANS_UNE_SUITE: [&str; 13] = ["clip", "micro", "son", "sortie", "appli_muette", "pause", "suivant", "precedent", "lancer", "site", "lumiere", "verrouiller", "niveau"];
/// Ce qui peut partir tout seul : jamais une bascule, dont le résultat dépendrait d'avant
const TOUT_SEUL: [&str; 5] = ["suite", "niveau", "sortie", "lancer", "site"];
const COULEURS: [&str; 6] = ["", "vert", "jaune", "orange", "rose", "violet"];

impl Bouton {
    /// Étapes d'une suite, « b8+,b2-,b10 » : numéro du bouton, puis allumer (+), éteindre ou couper (-), ou simple appui
    pub fn etapes(&self) -> Vec<(&str, Option<bool>)> {
        let lire = |e: &'_ str| -> Option<bool> { e.ends_with('+').then_some(true).or(e.ends_with('-').then_some(false)) };
        self.cible.split(',').filter(|e| !e.is_empty()).map(|e| (e.trim_end_matches(['+', '-']), lire(e))).collect()
    }

    pub fn enchainable(&self) -> bool {
        DANS_UNE_SUITE.contains(&self.genre.as_str())
    }

    /// Ce que le téléphone a le droit d'en savoir
    pub fn public(&self) -> Value {
        json!({ "id": self.id, "genre": self.genre, "nom": self.nom, "icone": self.icone, "secondes": self.secondes, "quand": self.quand, "valeur": self.valeur, "couleur": self.couleur, "cible": if self.genre == "appli_muette" { self.cible.as_str() } else { "" } })
    }

    pub fn valable(&self) -> bool {
        let cible = match self.genre.as_str() {
            "site" => self.cible.starts_with("https://") || self.cible.starts_with("http://"),
            "niveau" => !self.cible.is_empty() && self.valeur <= 100,
            "lancer" | "lumiere" | "appli_muette" => !self.cible.is_empty(),
            "suite" => (1..=12).contains(&self.etapes().len()),
            _ => true,
        };
        let seul = self.seul.is_empty() || (matches!(self.seul.as_str(), "jeu" | "fin") && TOUT_SEUL.contains(&self.genre.as_str()) && (self.genre != "sortie" || !self.cible.is_empty()));
        GENRES.contains(&self.genre.as_str()) && seul && COULEURS.contains(&self.couleur.as_str()) && ["", "jeu", "hors"].contains(&self.quand.as_str()) && cible && !self.id.is_empty() && !self.nom.trim().is_empty() && self.nom.chars().count() <= 24 && self.cible.len() <= 600
    }
}

fn boutons_de_depart() -> Vec<Bouton> {
    [
        ("clip", "Clip", "clip", ""),
        ("micro", "Micro", "micro", ""),
        ("appli_muette", "Discord", "discord", "discord.exe"),
        ("pause", "Musique", "musique", ""),
        ("suivant", "Suivant", "suivant", ""),
        ("son", "Son", "son", ""),
        ("sortie", "Sortie", "casque", ""),
        ("chrono", "Chrono", "chrono", ""),
        ("verrouiller", "Verrouiller", "verrou", ""),
    ]
    .into_iter()
    .enumerate()
    .map(|(i, (genre, nom, icone, cible))| Bouton { id: format!("b{}", i + 1), genre: genre.into(), nom: nom.into(), icone: icone.into(), cible: cible.into(), secondes: 45, valeur: 0, quand: String::new(), seul: String::new(), couleur: String::new() })
    .collect()
}

#[derive(Serialize, Deserialize)]
#[serde(default)]
pub struct Donnees {
    pub maj_auto: bool,
    pub boutons: Vec<Bouton>,
    pub telephones: Vec<Appareil>,
    /// Adresse de Home Assistant ; son jeton est dans le coffre de Windows
    pub maison: String,
    /// Premier lancement déjà passé (démarrage avec Windows réglé une fois)
    pub deja: bool,
}

impl Default for Donnees {
    fn default() -> Self {
        Self { maj_auto: true, boutons: boutons_de_depart(), telephones: vec![], maison: String::new(), deja: false }
    }
}

pub struct Stockage {
    dossier: PathBuf,
    pub donnees: Mutex<Donnees>,
}

impl Stockage {
    pub fn ouvrir(dossier: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&dossier);
        let donnees = crate::secours::lire_json(&dossier.join("config.json"));
        Self { dossier, donnees: Mutex::new(donnees) }
    }

    pub fn sauver(&self) {
        let d = self.donnees.lock().unwrap();
        crate::secours::ecrire_json(&self.dossier.join("config.json"), &*d);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn boutons_valables_et_discrets() {
        let l = boutons_de_depart();
        assert!(l.iter().all(Bouton::valable));
        let b = |genre: &str, cible: &str| Bouton { id: "x".into(), genre: genre.into(), nom: "Essai".into(), icone: "appli".into(), cible: cible.into(), secondes: 0, valeur: 0, quand: String::new(), seul: String::new(), couleur: String::new() };
        assert!(!b("site", "file:///c:/x").valable() && !b("site", "javascript:1").valable() && !b("lancer", "").valable() && !b("commande", "x").valable());
        assert!(b("site", "https://exemple.ch").valable());
        assert!(!Bouton { quand: "x".into(), ..b("clip", "") }.valable() && Bouton { quand: "jeu".into(), ..b("clip", "") }.valable());
        assert_eq!(b("suite", "b8+,b2-,b10").etapes(), [("b8", Some(true)), ("b2", Some(false)), ("b10", None)]);
        assert!(b("suite", "b1").valable() && !b("suite", "").valable() && !b("suite", ",").valable() && !b("suite", "b1").enchainable());
        assert!(b("niveau", "general").valable() && !Bouton { valeur: 101, ..b("niveau", "general") }.valable());
        let seul = |genre: &str, cible: &str, seul: &str| Bouton { seul: seul.into(), ..b(genre, cible) }.valable();
        assert!(seul("suite", "b1", "jeu") && seul("sortie", "a", "fin") && !seul("sortie", "", "jeu") && !seul("micro", "", "jeu") && !seul("suite", "b1", "x"));
        assert!(Bouton { couleur: "vert".into(), ..b("clip", "") }.valable() && !Bouton { couleur: "red;x".into(), ..b("clip", "") }.valable());
        // Un fichier de la 1.0.0 n'a pas « quand »
        assert!(serde_json::from_str::<Bouton>(r#"{"id":"b1","genre":"clip","nom":"Clip","icone":"clip","cible":"","secondes":45}"#).unwrap().valable());
        assert!(!b("lancer", r"C:\Secret\x.exe").public().to_string().contains("Secret"), "le chemin reste sur le PC");
    }
}
