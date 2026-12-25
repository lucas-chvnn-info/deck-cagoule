// Tout ce qu'un téléphone peut demander au PC : cette liste, et rien d'autre. Jamais de commande libre, de chemin
// de programme ni de touche : un bouton réglé sur le PC n'est connu du téléphone que par son numéro.

use serde::Deserialize;

#[derive(Deserialize, Debug, Clone, Copy, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Musique {
    Pause,
    Suivant,
    Precedent,
}

#[derive(Deserialize, Debug, Clone, PartialEq)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum Action {
    /// `cible` : « general » ou une application de la liste envoyée au téléphone ; valeur de 0 à 100
    Volume { cible: String, valeur: u8 },
    /// Sans `muet` : l'inverse de maintenant
    Muet { cible: String, muet: Option<bool> },
    Micro { muet: Option<bool> },
    /// Sortie du son : casque, enceintes…
    Sortie { id: String },
    Musique { commande: Musique },
    /// Place dans le morceau, en secondes
    Avancer { a: u32 },
    Clip,
    /// Intensité d'une lumière : `id` est le numéro du bouton, jamais le nom de la lumière
    Lumiere { id: String, intensite: u8 },
    /// Bouton réglé sur le PC
    Bouton { id: String },
}

impl Action {
    pub fn lire(texte: &[u8]) -> Option<Self> {
        let a: Self = serde_json::from_slice(texte).ok()?;
        let court = |t: &str| !t.is_empty() && t.len() <= 200;
        let bon = match &a {
            Self::Volume { cible, valeur } => court(cible) && *valeur <= 100,
            Self::Muet { cible, .. } => court(cible),
            Self::Sortie { id } | Self::Bouton { id } => court(id),
            Self::Lumiere { id, intensite } => court(id) && *intensite <= 100,
            Self::Avancer { a } => *a < 86_400,
            _ => true,
        };
        bon.then_some(a)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn liste_fixe() {
        let l = |t: &str| Action::lire(t.as_bytes());
        assert_eq!(l(r#"{"action":"clip"}"#), Some(Action::Clip));
        assert_eq!(l(r#"{"action":"micro"}"#), Some(Action::Micro { muet: None }));
        assert_eq!(l(r#"{"action":"volume","cible":"general","valeur":40}"#), Some(Action::Volume { cible: "general".into(), valeur: 40 }));
        assert_eq!(l(r#"{"action":"musique","commande":"suivant"}"#), Some(Action::Musique { commande: Musique::Suivant }));
        assert_eq!(l(r#"{"action":"lumiere","id":"b8","intensite":40}"#), Some(Action::Lumiere { id: "b8".into(), intensite: 40 }));
        for refus in [r#"{"action":"lumiere","id":"b8","intensite":101}"#, r#"{"action":"lancer","chemin":"C:\\x.exe"}"#, r#"{"action":"volume","cible":"general","valeur":101}"#, r#"{"action":"volume","cible":"general","valeur":-1}"#, r#"{"action":"bouton","id":""}"#, "clip", ""] {
            assert_eq!(l(refus), None, "{refus}");
        }
    }
}
