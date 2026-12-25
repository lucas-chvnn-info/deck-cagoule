// Pare-feu de Windows : dire s'il empêche les téléphones d'entrer, et l'autoriser sur demande.
// La règle posée ne vaut que pour cette app, sur les réseaux privés, et seulement pour les appareils du même réseau.

use windows::core::{Interface, BSTR};
use windows::Win32::Foundation::{VARIANT_FALSE, VARIANT_TRUE};
use windows::Win32::NetworkManagement::WindowsFirewall::*;
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, IDispatch, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
use windows::Win32::System::Ole::IEnumVARIANT;
use windows::Win32::System::Variant::VARIANT;

const NOM: &str = "Deck Cagoule (téléphones de la maison)";
/// Demande envoyée à la même app, relancée en administrateur
pub const DEMANDE: &str = "--autoriser-parefeu";

fn exe() -> Option<String> {
    Some(std::env::current_exe().ok()?.to_string_lossy().trim_start_matches(r"\\?\").to_lowercase())
}

fn ouvrir() -> windows::core::Result<INetFwPolicy2> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        CoCreateInstance(&NetFwPolicy2, None, CLSCTX_INPROC_SERVER)
    }
}

/// Règles d'entrée de cette app
fn regles(p: &INetFwPolicy2, exe: &str) -> windows::core::Result<Vec<INetFwRule>> {
    unsafe {
        let e: IEnumVARIANT = p.Rules()?._NewEnum()?.cast()?;
        let mut l = vec![];
        loop {
            let (mut v, mut n) = ([VARIANT::default()], 0u32);
            if e.Next(&mut v, &mut n).is_err() || n == 0 {
                return Ok(l);
            }
            let Ok(r) = IDispatch::try_from(&v[0]).and_then(|d| d.cast::<INetFwRule>()) else { continue };
            if r.Direction() == Ok(NET_FW_RULE_DIR_IN) && r.ApplicationName().is_ok_and(|a| a.to_string().to_lowercase() == exe) {
                l.push(r);
            }
        }
    }
}

/// « ok », « bloque » (refusé, ou jamais autorisé) ou « public » (réseau réglé comme un lieu public)
pub fn lire() -> &'static str {
    let etat = || -> windows::core::Result<&'static str> {
        unsafe {
            let p = ouvrir()?;
            let actuel = p.CurrentProfileTypes()?;
            let allume = [NET_FW_PROFILE2_DOMAIN, NET_FW_PROFILE2_PRIVATE, NET_FW_PROFILE2_PUBLIC].into_iter().filter(|t| actuel & t.0 != 0).any(|t| p.get_FirewallEnabled(t).is_ok_and(|a| a.as_bool()));
            if !allume {
                return Ok("ok");
            }
            let (mut permis, mut refuse) = (false, false);
            for r in regles(&p, &exe().unwrap_or_default())? {
                if !r.Enabled()?.as_bool() || r.Profiles()? & actuel == 0 {
                    continue;
                }
                if r.Action()? == NET_FW_ACTION_BLOCK { refuse = true } else { permis = true }
            }
            // Un refus l'emporte toujours sur une autorisation
            Ok(if permis && !refuse { "ok" } else if actuel == NET_FW_PROFILE2_PUBLIC.0 { "public" } else { "bloque" })
        }
    };
    // Impossible à lire (autre pare-feu, stratégie) : ne pas inquiéter pour rien
    etat().unwrap_or("ok")
}

/// Pose la règle ; seulement dans l'app relancée en administrateur
pub fn autoriser() -> windows::core::Result<()> {
    unsafe {
        let p = ouvrir()?;
        let exe = exe().unwrap_or_default();
        // Un « Annuler » dans la question de Windows laisse des refus : ceux de cette app sont éteints, rien d'autre n'est touché
        for r in regles(&p, &exe)? {
            if r.Action()? == NET_FW_ACTION_BLOCK {
                r.SetEnabled(VARIANT_FALSE)?;
            }
        }
        let r: INetFwRule = CoCreateInstance(&NetFwRule, None, CLSCTX_INPROC_SERVER)?;
        r.SetName(&BSTR::from(NOM))?;
        r.SetApplicationName(&BSTR::from(exe.as_str()))?;
        r.SetProtocol(6)?;
        r.SetDirection(NET_FW_RULE_DIR_IN)?;
        r.SetRemoteAddresses(&BSTR::from("LocalSubnet"))?;
        r.SetProfiles(NET_FW_PROFILE2_PRIVATE.0 | NET_FW_PROFILE2_DOMAIN.0)?;
        r.SetAction(NET_FW_ACTION_ALLOW)?;
        r.SetEnabled(VARIANT_TRUE)?;
        let l = p.Rules()?;
        let _ = l.Remove(&BSTR::from(NOM));
        l.Add(&r)
    }
}

/// Relance l'app en administrateur, juste pour poser la règle : Windows demande la confirmation habituelle
pub fn demander() -> Result<(), String> {
    use crate::http::large;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let r = unsafe { ShellExecuteW(std::ptr::null_mut(), large("runas").as_ptr(), large(&exe.to_string_lossy()).as_ptr(), large(DEMANDE).as_ptr(), std::ptr::null(), 0) };
    if r as isize > 32 { Ok(()) } else { Err("Autorisation annulée.".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lecture() {
        println!("pare-feu : {}", lire());
    }

    /// Change le pare-feu : seulement sur la machine jetable de la CI, qui est administrateur
    #[test]
    #[ignore]
    fn autorise_puis_range() {
        let (p, e) = (ouvrir().unwrap(), exe().unwrap());
        assert!(regles(&p, &e).unwrap().is_empty());
        autoriser().unwrap();
        autoriser().unwrap();
        let l = regles(&p, &e).unwrap();
        assert_eq!(l.len(), 1, "une seule règle, même demandée deux fois");
        unsafe {
            assert_eq!(l[0].Profiles().unwrap() & NET_FW_PROFILE2_PUBLIC.0, 0);
            assert_eq!(l[0].RemoteAddresses().unwrap().to_string(), "LocalSubnet");
            println!("réseau : {}, pare-feu : {}", p.CurrentProfileTypes().unwrap(), lire());
            // Un refus de Windows, comme après « Annuler »
            let r: INetFwRule = CoCreateInstance(&NetFwRule, None, CLSCTX_INPROC_SERVER).unwrap();
            r.SetName(&BSTR::from("refus d'essai")).unwrap();
            r.SetApplicationName(&BSTR::from(e.as_str())).unwrap();
            r.SetDirection(NET_FW_RULE_DIR_IN).unwrap();
            r.SetAction(NET_FW_ACTION_BLOCK).unwrap();
            r.SetEnabled(VARIANT_TRUE).unwrap();
            p.Rules().unwrap().Add(&r).unwrap();
            assert_ne!(lire(), "ok");
            autoriser().unwrap();
            assert!(regles(&p, &e).unwrap().iter().all(|r| r.Action().unwrap() != NET_FW_ACTION_BLOCK || !r.Enabled().unwrap().as_bool()));
            for n in [NOM, "refus d'essai"] {
                p.Rules().unwrap().Remove(&BSTR::from(n)).unwrap();
            }
        }
    }
}
