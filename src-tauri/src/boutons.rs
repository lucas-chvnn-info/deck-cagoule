// Ce que fait chaque bouton, et la liste des programmes proposés dans la fenêtre du PC.

use crate::config::Bouton;
use crate::{lumieres, musique, son, Appli};
use noyau::actions::{Action, Musique};
use serde::Serialize;
use std::path::{Path, PathBuf};

/// Ouvre un programme, un raccourci ou une adresse comme un double-clic
fn ouvrir(quoi: &str) -> Result<(), String> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    let large = crate::http::large;
    let dossier = Path::new(quoi).parent().filter(|d| d.is_dir()).map(|d| large(&d.to_string_lossy()));
    let r = unsafe { ShellExecuteW(std::ptr::null_mut(), large("open").as_ptr(), large(quoi).as_ptr(), std::ptr::null(), dossier.as_ref().map_or(std::ptr::null(), |d| d.as_ptr()), 1) };
    if r as isize > 32 { Ok(()) } else { Err("Windows n'a pas pu l'ouvrir.".into()) }
}

/// `voulu` : dans une suite, allumer ou rouvrir (vrai), éteindre ou couper (faux) ; sinon l'inverse de maintenant
pub fn appuyer(a: &Appli, b: &Bouton, voulu: Option<bool>) -> Result<String, String> {
    let muet = voulu.map(|v| !v);
    match b.genre.as_str() {
        "clip" => return a.pont.clip(),
        "micro" => return son::micro(muet).map(|m| if m { "Micro coupé" } else { "Micro ouvert" }.into()),
        "son" => son::muet("general", muet)?,
        "appli_muette" => son::muet(&b.cible, muet)?,
        "niveau" => {
            son::volume(&b.cible, b.valeur)?;
            // Un volume réglé sur une application muette ne s'entendrait pas
            son::muet(&b.cible, Some(b.valeur == 0))?;
        }
        "sortie" => return son::sortie((!b.cible.is_empty()).then_some(b.cible.as_str())),
        "pause" => musique::commander(Musique::Pause)?,
        "suivant" => musique::commander(Musique::Suivant)?,
        "precedent" => musique::commander(Musique::Precedent)?,
        "lancer" => {
            if !Path::new(&b.cible).exists() {
                return Err(format!("{} n'est plus sur le PC.", b.nom));
            }
            ouvrir(&b.cible)?;
            return Ok(format!("{} ouvert", b.nom));
        }
        "site" if b.valable() => {
            ouvrir(&b.cible)?;
            return Ok(format!("{} ouvert", b.nom));
        }
        "lumiere" => {
            let base = a.stock.donnees.lock().unwrap().maison.clone();
            lumieres::regler(&base, &b.cible, voulu)?;
            a.relire_lumieres();
        }
        "suite" => return enchainer(a, b),
        "verrouiller" => {
            if unsafe { windows_sys::Win32::System::Shutdown::LockWorkStation() } == 0 {
                return Err("Windows n'a pas verrouillé le PC.".into());
            }
        }
        "veille" => {
            // Après la réponse au téléphone, sinon elle ne partirait qu'au réveil
            std::thread::spawn(|| {
                std::thread::sleep(std::time::Duration::from_millis(800));
                unsafe { windows_sys::Win32::System::Power::SetSuspendState(false, false, false) };
            });
        }
        _ => return Err("Ce bouton ne fait rien sur le PC.".into()),
    }
    Ok(String::new())
}

/// Fait chaque étape, même si une autre rate ; dit la première qui a raté
fn enchainer(a: &Appli, suite: &Bouton) -> Result<String, String> {
    let tous = a.stock.donnees.lock().unwrap().boutons.clone();
    let mut rate = None;
    for (id, voulu) in suite.etapes() {
        // Un bouton supprimé depuis est simplement sauté
        let Some(b) = tous.iter().find(|b| b.id == id && b.enchainable()) else { continue };
        if let Err(e) = appuyer(a, b, voulu) {
            rate.get_or_insert(format!("{} : {e}", b.nom));
        }
        std::thread::sleep(std::time::Duration::from_millis(120));
    }
    rate.map_or(Ok(format!("{} : fait", suite.nom)), Err)
}

pub fn agir(a: &Appli, action: Action) -> Result<String, String> {
    let rien = |()| String::new();
    let r = match action {
        Action::Volume { cible, valeur } => son::volume(&cible, valeur).map(rien),
        Action::Muet { cible, muet } => son::muet(&cible, muet).map(rien),
        Action::Micro { muet } => son::micro(muet).map(|_| String::new()),
        Action::Sortie { id } => son::sortie(Some(&id)),
        Action::Musique { commande } => musique::commander(commande).map(rien),
        Action::Avancer { a } => musique::avancer(a).map(rien),
        Action::Clip => a.pont.clip(),
        Action::Lumiere { id, intensite } => {
            let (base, b) = {
                let d = a.stock.donnees.lock().unwrap();
                (d.maison.clone(), d.boutons.iter().find(|b| b.id == id && b.genre == "lumiere").cloned())
            };
            let r = b.ok_or("Ce bouton n'existe plus.".to_string()).and_then(|b| lumieres::intensite(&base, &b.cible, intensite)).map(rien);
            a.relire_lumieres();
            r
        }
        Action::Bouton { id } => {
            let b = a.stock.donnees.lock().unwrap().boutons.iter().find(|b| b.id == id).cloned();
            b.ok_or("Ce bouton n'existe plus.".to_string()).and_then(|b| appuyer(a, &b, None))
        }
    };
    a.relire_vite();
    r
}

#[derive(Serialize)]
pub struct Programme {
    nom: String,
    chemin: String,
}

/// Raccourcis du menu Démarrer : rien à chercher dans les dossiers
pub fn programmes() -> Vec<Programme> {
    fn parcourir(d: &Path, profondeur: u8, l: &mut Vec<Programme>) {
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
            let p = e.path();
            if p.is_dir() && profondeur < 4 {
                parcourir(&p, profondeur + 1, l);
            } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk") || x.eq_ignore_ascii_case("url")) {
                let nom = p.file_stem().unwrap_or_default().to_string_lossy().to_string();
                let bas = nom.to_lowercase();
                if !["désinstall", "uninstall", "readme", "aide", "help"].iter().any(|m| bas.contains(m)) {
                    l.push(Programme { nom, chemin: p.to_string_lossy().into() });
                }
            }
        }
    }
    let mut l = vec![];
    for v in ["APPDATA", "PROGRAMDATA"] {
        if let Some(d) = std::env::var_os(v) {
            parcourir(&PathBuf::from(d).join(r"Microsoft\Windows\Start Menu\Programs"), 0, &mut l);
        }
    }
    if let Some(d) = std::env::var_os("USERPROFILE") {
        parcourir(&PathBuf::from(d).join("Desktop"), 4, &mut l);
    }
    l.sort_by_key(|p| p.nom.to_lowercase());
    l.dedup_by(|a, b| a.nom.eq_ignore_ascii_case(&b.nom));
    l
}

#[cfg(test)]
mod tests {
    #[test]
    fn menu_demarrer() {
        let l = super::programmes();
        println!("{} programmes", l.len());
        assert!(!l.is_empty() && l.iter().all(|p| std::path::Path::new(&p.chemin).exists()));
        assert!(super::ouvrir(r"C:\n-existe-pas\x.exe").is_err());
    }
}
