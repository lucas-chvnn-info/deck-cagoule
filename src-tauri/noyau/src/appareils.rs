// Téléphones associés. Pour associer : un code court affiché sur le PC (ou le QR code, qui en porte un long), valable
// 5 minutes, une seule fois, 5 essais au plus. Le téléphone reçoit alors son propre jeton ; seul son empreinte est gardée.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const DUREE: Duration = Duration::from_secs(300);
pub const ESSAIS: u8 = 5;
/// Au-delà, il faut en oublier un
pub const MAX: usize = 10;

#[derive(Clone, Serialize, Deserialize, Default, Debug, PartialEq)]
#[serde(default)]
pub struct Appareil {
    pub id: String,
    pub nom: String,
    /// SHA-256 du jeton
    pub empreinte: String,
    /// Secondes Unix
    pub ajoute: u64,
    pub vu: u64,
}

#[derive(Clone, Debug)]
struct Offre {
    code: String,
    secret: String,
    fin: Instant,
    essais: u8,
}

#[derive(Serialize, Clone, Debug)]
pub struct Invitation {
    pub code: String,
    #[serde(skip)]
    pub secret: String,
    pub reste_s: u64,
}

#[derive(Default)]
pub struct Appareils {
    pub liste: Vec<Appareil>,
    offre: Option<Offre>,
}

#[derive(Debug, PartialEq)]
pub enum Refus {
    /// Aucune association ouverte sur le PC
    Ferme,
    Faux { reste: u8 },
    Trop,
}

pub fn maintenant() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

fn empreinte(jeton: &str) -> String {
    Sha256::digest(jeton.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

/// Comparaison dont la durée ne dit rien de l'endroit où les textes diffèrent
fn pareil(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |t, (x, y)| t | (x ^ y)) == 0
}

/// Six chiffres au hasard, sans favoriser les petits
fn six_chiffres() -> String {
    loop {
        let n = u32::from_str_radix(&crate::hasard(4), 16).unwrap();
        if n < 4_294_000_000 {
            return format!("{:06}", n % 1_000_000);
        }
    }
}

impl Appareils {
    pub fn nouveau(liste: Vec<Appareil>) -> Self {
        Self { liste, offre: None }
    }

    /// Ouvre une association (ou en refait une)
    pub fn inviter(&mut self) -> Invitation {
        self.offre = Some(Offre { code: six_chiffres(), secret: crate::hasard(16), fin: Instant::now() + DUREE, essais: 0 });
        self.invitation().unwrap()
    }

    pub fn invitation(&self) -> Option<Invitation> {
        let o = self.offre.as_ref()?;
        let reste = o.fin.checked_duration_since(Instant::now())?;
        Some(Invitation { code: o.code.clone(), secret: o.secret.clone(), reste_s: reste.as_secs() })
    }

    pub fn fermer(&mut self) {
        self.offre = None;
    }

    /// Un téléphone présente son code : son jeton s'il est bon
    pub fn associer(&mut self, code: &str, nom: &str) -> Result<(String, Appareil), Refus> {
        if self.invitation().is_none() {
            self.offre = None;
            return Err(Refus::Ferme);
        }
        let o = self.offre.as_mut().unwrap();
        if !pareil(code, &o.code) && !pareil(code, &o.secret) {
            o.essais += 1;
            let reste = ESSAIS - o.essais;
            if reste == 0 {
                self.offre = None;
            }
            return Err(Refus::Faux { reste });
        }
        if self.liste.len() >= MAX {
            return Err(Refus::Trop);
        }
        self.offre = None;
        let jeton = crate::hasard(32);
        let nom: String = nom.chars().filter(|c| !c.is_control()).take(40).collect();
        let nom = if nom.trim().is_empty() { "Téléphone".into() } else { nom.trim().to_string() };
        let a = Appareil { id: crate::hasard(6), nom, empreinte: empreinte(&jeton), ajoute: maintenant(), vu: maintenant() };
        self.liste.push(a.clone());
        Ok((jeton, a))
    }

    /// Le téléphone de ce jeton
    pub fn reconnaitre(&self, jeton: &str) -> Option<&Appareil> {
        let e = empreinte(jeton);
        self.liste.iter().find(|a| pareil(&a.empreinte, &e))
    }

    pub fn existe(&self, id: &str) -> bool {
        self.liste.iter().any(|a| a.id == id)
    }

    /// Note le passage d'un téléphone
    pub fn passage(&mut self, id: &str) {
        if let Some(a) = self.liste.iter_mut().find(|a| a.id == id) {
            a.vu = maintenant();
        }
    }

    pub fn oublier(&mut self, id: &str) -> bool {
        let n = self.liste.len();
        self.liste.retain(|a| a.id != id);
        self.liste.len() < n
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_code_sert_une_fois() {
        let mut a = Appareils::default();
        assert_eq!(a.associer("123456", "x").unwrap_err(), Refus::Ferme);
        let i = a.inviter();
        assert!(i.code.len() == 6 && i.secret.len() == 32 && i.reste_s > 290);
        let (jeton, tel) = a.associer(&i.code, " iPhone\n de test ").unwrap();
        assert_eq!(tel.nom, "iPhone de test");
        assert_eq!(a.reconnaitre(&jeton).unwrap().id, tel.id);
        assert!(a.reconnaitre(&crate::hasard(32)).is_none() && a.reconnaitre("").is_none());
        assert!(!serde_json::to_string(&a.liste).unwrap().contains(&jeton), "le jeton n'est jamais écrit");
        assert_eq!(a.associer(&i.code, "autre").unwrap_err(), Refus::Ferme);
        assert!(a.oublier(&tel.id) && a.reconnaitre(&jeton).is_none());
    }

    #[test]
    fn cinq_essais_puis_ferme() {
        let mut a = Appareils::default();
        let i = a.inviter();
        for reste in (0..5).rev() {
            assert_eq!(a.associer("pas bon", "x").unwrap_err(), Refus::Faux { reste });
        }
        assert_eq!(a.associer(&i.code, "x").unwrap_err(), Refus::Ferme, "même le bon code ne sert plus");
    }

    #[test]
    fn code_perime_et_trop_de_telephones() {
        let mut a = Appareils::default();
        let i = a.inviter();
        a.offre.as_mut().unwrap().fin = Instant::now() - Duration::from_secs(1);
        assert_eq!(a.associer(&i.code, "x").unwrap_err(), Refus::Ferme);
        for _ in 0..MAX {
            let s = a.inviter().secret;
            a.associer(&s, "x").unwrap();
        }
        let s = a.inviter().secret;
        assert_eq!(a.associer(&s, "x").unwrap_err(), Refus::Trop);
    }
}
