// Boutons qui partent tout seuls quand un jeu s'ouvre ou se ferme. Rien n'est regardé si aucun bouton ne le demande.

use crate::{boutons, jeux, Appli};
use serde_json::json;
use std::sync::Arc;
use std::time::Duration;

/// Ouverture et fermeture d'un jeu, confirmées deux fois : un lanceur qui cède sa place au jeu ne compte pas
#[derive(Default)]
struct Suivi {
    connu: Option<bool>,
    change: bool,
}

impl Suivi {
    fn voir(&mut self, en_jeu: bool) -> Option<&'static str> {
        // Première lecture : un jeu déjà ouvert ne déclenche rien
        let Some(avant) = self.connu else {
            self.connu = Some(en_jeu);
            return None;
        };
        if avant == en_jeu {
            self.change = false;
            return None;
        }
        if !std::mem::replace(&mut self.change, true) {
            return None;
        }
        (self.connu, self.change) = (Some(en_jeu), false);
        Some(if en_jeu { "jeu" } else { "fin" })
    }
}

pub fn lancer(a: Arc<Appli>) {
    let _ = std::thread::Builder::new().name("automatique".into()).spawn(move || {
        let (mut suivi, mut fois) = (Suivi::default(), 0u32);
        loop {
            std::thread::sleep(Duration::from_secs(4));
            if a.stock.donnees.lock().unwrap().boutons.iter().all(|b| b.seul.is_empty()) {
                suivi = Suivi::default();
                continue;
            }
            let Some(quand) = suivi.voir(!jeux::lire().is_null()) else { continue };
            let l: Vec<_> = a.stock.donnees.lock().unwrap().boutons.iter().filter(|b| b.seul == quand).cloned().collect();
            for b in l {
                let r = boutons::appuyer(&a, &b, None);
                fois += 1;
                a.etat.poser("automatique", json!({ "fois": fois, "texte": match r { Ok(_) => format!("{} : fait tout seul", b.nom), Err(e) => e } }));
            }
            a.relire_vite();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::Suivi;

    #[test]
    fn un_jeu_s_ouvre_et_se_ferme() {
        let voir = |l: &[bool]| { let mut s = Suivi::default(); l.iter().filter_map(|&x| s.voir(x)).collect::<Vec<_>>() };
        assert_eq!(voir(&[false, true, true, true, false, false, false]), ["jeu", "fin"]);
        assert!(voir(&[true, true, true]).is_empty(), "jeu déjà ouvert au départ");
        assert!(voir(&[false, true, false, true, false]).is_empty(), "un passage trop court ne compte pas");
        assert_eq!(voir(&[false, true, true, false, true, true]), ["jeu"], "lanceur qui cède sa place");
    }
}
