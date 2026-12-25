// Requêtes HTTP par WinHTTP, le client réseau de Windows : rien à ajouter à l'app.

use std::ffi::c_void;
use std::ptr::{null, null_mut};
use windows_sys::Win32::Networking::WinHttp::*;

const TAILLE_MAX: usize = 16 << 20;

struct Poignee(*mut c_void);
impl Drop for Poignee {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { WinHttpCloseHandle(self.0) };
        }
    }
}

pub fn large(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

/// (https, hôte, port, chemin) ; None si l'adresse n'est pas comprise
pub fn decouper(url: &str) -> Option<(bool, String, u16, String)> {
    let (https, reste) = url.strip_prefix("https://").map(|r| (true, r)).or_else(|| url.strip_prefix("http://").map(|r| (false, r)))?;
    let (hote, chemin) = reste.find('/').map_or((reste, "/"), |i| reste.split_at(i));
    let (nom, port) = match hote.split_once(':') {
        Some((n, p)) => (n, p.parse().ok()?),
        None => (hote, if https { 443 } else { 80 }),
    };
    (!nom.is_empty() && !nom.contains('@')).then(|| (https, nom.to_string(), port, chemin.to_string()))
}

/// Code HTTP et texte de la réponse. Err : pas de réponse (réseau coupé, certificat refusé, délai dépassé…)
pub fn demander(methode: &str, url: &str, entetes: &str, corps: &str, attente_s: u32) -> Result<(u32, String), String> {
    let echec = || format!("Pas de réponse ({})", std::io::Error::last_os_error());
    let (https, hote, port, chemin) = decouper(url).ok_or("Adresse invalide")?;
    let (agent, methode, hote, chemin, entetes) = (large("Deck Cagoule"), large(methode), large(&hote), large(&chemin), large(entetes));
    unsafe {
        let session = Poignee(WinHttpOpen(agent.as_ptr(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, null(), null(), 0));
        if session.0.is_null() {
            return Err(echec());
        }
        let ms = (attente_s * 1000) as i32;
        WinHttpSetTimeouts(session.0, ms, ms, ms, ms);
        let connexion = Poignee(WinHttpConnect(session.0, hote.as_ptr(), port, 0));
        if connexion.0.is_null() {
            return Err(echec());
        }
        let requete = Poignee(WinHttpOpenRequest(connexion.0, methode.as_ptr(), chemin.as_ptr(), null(), null(), null(), if https { WINHTTP_FLAG_SECURE } else { 0 }));
        if requete.0.is_null() {
            return Err(echec());
        }
        // Jamais de redirection suivie : le jeton partirait vers une autre adresse
        let jamais = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
        WinHttpSetOption(requete.0, WINHTTP_OPTION_REDIRECT_POLICY, &jamais as *const u32 as *const c_void, 4);
        let n = corps.len() as u32;
        if WinHttpSendRequest(requete.0, entetes.as_ptr(), u32::MAX, corps.as_ptr() as *const c_void, n, n, 0) == 0 || WinHttpReceiveResponse(requete.0, null_mut()) == 0 {
            return Err(echec());
        }
        let (mut code, mut taille) = (0u32, 4u32);
        if WinHttpQueryHeaders(requete.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, null(), &mut code as *mut u32 as *mut c_void, &mut taille, null_mut()) == 0 {
            return Err(echec());
        }
        let (mut recu, mut bloc) = (Vec::new(), vec![0u8; 32 << 10]);
        loop {
            let mut lus = 0u32;
            if WinHttpReadData(requete.0, bloc.as_mut_ptr() as *mut c_void, bloc.len() as u32, &mut lus) == 0 {
                return Err(echec());
            }
            if lus == 0 {
                break;
            }
            recu.extend_from_slice(&bloc[..lus as usize]);
            if recu.len() > TAILLE_MAX {
                return Err("Réponse trop grosse".into());
            }
        }
        Ok((code, String::from_utf8_lossy(&recu).into_owned()))
    }
}
