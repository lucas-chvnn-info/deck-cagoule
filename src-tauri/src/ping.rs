// Temps de réponse d'Internet, par une demande d'écho toutes les 2 s, seulement tant qu'un téléphone regarde.

use serde_json::{json, Value};
use std::collections::VecDeque;
use std::net::Ipv4Addr;
use windows_sys::Win32::NetworkManagement::IpHelper::{IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, ICMP_ECHO_REPLY};

/// Le serveur public de Cloudflare : proche partout, et fait pour répondre
const CIBLE: Ipv4Addr = Ipv4Addr::new(1, 1, 1, 1);
const GARDES: usize = 30;

/// Une demande ; None si rien ne revient en une seconde
fn demander() -> Option<u32> {
    unsafe {
        let h = IcmpCreateFile();
        if h as isize == -1 || h.is_null() {
            return None;
        }
        let envoi = [0u8; 16];
        // Aligné pour la réponse : l'en-tête, ce qui a été envoyé et 8 octets d'erreur possibles
        let mut recu = [0u64; 16];
        let n = IcmpSendEcho(h, u32::from_ne_bytes(CIBLE.octets()), envoi.as_ptr().cast(), envoi.len() as u16, std::ptr::null(), recu.as_mut_ptr().cast(), std::mem::size_of_val(&recu) as u32, 1000);
        IcmpCloseHandle(h);
        let r = &*(recu.as_ptr() as *const ICMP_ECHO_REPLY);
        (n > 0 && r.Status == 0).then_some(r.RoundTripTime)
    }
}

#[derive(Default)]
pub struct Ping(VecDeque<Option<u32>>, bool);

impl Ping {
    pub fn mesurer(&mut self) -> Value {
        self.noter(demander())
    }

    /// { ms, pertes } : le milieu des 5 dernières réponses, et les pertes sur la dernière minute (%)
    fn noter(&mut self, r: Option<u32>) -> Value {
        self.0.push_back(r);
        self.1 |= r.is_some();
        if self.0.len() > GARDES {
            self.0.pop_front();
        }
        let mut l: Vec<u32> = self.0.iter().rev().take(5).flatten().copied().collect();
        l.sort_unstable();
        let perdus = self.0.iter().filter(|r| r.is_none()).count();
        // Trop peu de demandes : une seule perdue ferait peur pour rien. Jamais de réponse : ce réseau les bloque, rien n'est perdu
        let pertes = if self.0.len() < 10 || !self.1 { 0 } else { (100 * perdus / self.0.len()) as u32 };
        json!({ "ms": l.get(l.len() / 2), "pertes": pertes })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn milieu_et_pertes() {
        let mut p = Ping::default();
        assert_eq!(p.noter(None), json!({ "ms": null, "pertes": 0 }));
        for ms in [10, 12, 200, 11] {
            p.noter(Some(ms));
        }
        assert_eq!(p.noter(Some(13)), json!({ "ms": 12, "pertes": 0 }));
        for _ in 0..4 {
            p.noter(Some(12));
        }
        assert_eq!(p.0.len(), 10);
        assert_eq!(p.noter(Some(12))["pertes"], 9);
        for _ in 0..40 {
            p.noter(Some(12));
        }
        assert_eq!((p.0.len(), p.noter(Some(12))["pertes"].as_u64()), (30, Some(0)));
    }

    #[test]
    fn reseau_qui_bloque() {
        let mut p = Ping::default();
        for _ in 0..20 {
            assert_eq!(p.noter(None), json!({ "ms": null, "pertes": 0 }));
        }
        p.noter(Some(9));
        assert!(p.noter(None)["pertes"].as_u64().unwrap() > 80);
    }

    /// Le PC de GitHub ne laisse souvent pas sortir ces demandes : seul l'appel est essayé
    #[test]
    fn ping_de_ce_pc() {
        println!("ping : {:?}", demander());
    }
}
