// Son de Windows : volume général, volume de chaque application, sortie choisie, micro. Rien n'est capturé ni enregistré.

use crate::jeux;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use windows::core::{Interface, GUID, HRESULT, PCWSTR, PWSTR};
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::*;
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ};

/// Choix de la sortie par défaut : Windows n'a pas de fonction publique pour ça. Interface connue depuis Windows 7,
/// la même que celle des autres outils de ce genre. Si elle disparaît, seul ce bouton cesse de marcher.
#[windows_core::interface("f8679f50-850a-41cf-9c72-430f290290c8")]
unsafe trait IPolicyConfig: windows_core::IUnknown {
    fn _a(&self) -> HRESULT;
    fn _b(&self) -> HRESULT;
    fn _c(&self) -> HRESULT;
    fn _d(&self) -> HRESULT;
    fn _e(&self) -> HRESULT;
    fn _f(&self) -> HRESULT;
    fn _g(&self) -> HRESULT;
    fn _h(&self) -> HRESULT;
    fn _i(&self) -> HRESULT;
    fn _j(&self) -> HRESULT;
    fn set_default_endpoint(&self, id: PCWSTR, role: ERole) -> HRESULT;
}
const POLICY_CONFIG: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

fn enumerateur() -> windows::core::Result<IMMDeviceEnumerator> {
    unsafe {
        // Déjà fait dans ce fil : pas une erreur
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
    }
}

unsafe fn texte(p: PWSTR) -> String {
    let t = p.to_string().unwrap_or_default();
    CoTaskMemFree(Some(p.0 as *const _));
    t
}

fn volume_de(a: &IMMDevice) -> windows::core::Result<IAudioEndpointVolume> {
    unsafe { a.Activate(CLSCTX_ALL, None) }
}

fn liste(e: &IMMDeviceEnumerator, flux: EDataFlow) -> Vec<IMMDevice> {
    unsafe {
        let Ok(c) = e.EnumAudioEndpoints(flux, DEVICE_STATE_ACTIVE) else { return vec![] };
        (0..c.GetCount().unwrap_or(0)).filter_map(|i| c.Item(i).ok()).collect()
    }
}

fn nom_appareil(a: &IMMDevice) -> Option<String> {
    unsafe {
        let v = a.OpenPropertyStore(STGM_READ).ok()?.GetValue(&PKEY_Device_FriendlyName).ok()?;
        Some(v.to_string()).filter(|n| !n.is_empty())
    }
}

/// « Casque (HyperX Cloud II) » → « Casque » si ce début est unique, sinon le nom entier
fn noms_courts(noms: &[String]) -> Vec<String> {
    let court = |n: &String| n.split(" (").next().unwrap_or(n).trim().to_string();
    let l: Vec<String> = noms.iter().map(court).collect();
    noms.iter().zip(&l).map(|(n, c)| if c.is_empty() || l.iter().filter(|x| *x == c).count() > 1 { n.clone() } else { c.clone() }).collect()
}

/// Nom écrit dans le programme (« Google Chrome »), sinon celui du fichier
fn nom_programme(chemin: &str) -> String {
    use windows_sys::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
    let fichier = chemin.rsplit('\\').next().unwrap_or(chemin);
    let simple = || {
        let n = fichier.strip_suffix(".exe").or_else(|| fichier.strip_suffix(".EXE")).unwrap_or(fichier);
        n.chars().next().map(|c| c.to_uppercase().chain(n.chars().skip(1)).collect()).unwrap_or_default()
    };
    let large = crate::http::large;
    let lu = || unsafe {
        let c = large(chemin);
        let n = GetFileVersionInfoSizeW(c.as_ptr(), std::ptr::null_mut());
        if n == 0 {
            return None;
        }
        let mut b = vec![0u32; n as usize / 4 + 1];
        if GetFileVersionInfoW(c.as_ptr(), 0, n, b.as_mut_ptr() as *mut _) == 0 {
            return None;
        }
        let lire = |cle: &str| {
            let (mut p, mut l) = (std::ptr::null_mut(), 0u32);
            (VerQueryValueW(b.as_ptr() as *const _, large(cle).as_ptr(), &mut p, &mut l) != 0 && l > 0).then_some((p as *const u16, l as usize))
        };
        let (t, l) = lire(r"\VarFileInfo\Translation")?;
        if l < 4 {
            return None;
        }
        let (langue, page) = (*t, *t.add(1));
        let (p, l) = lire(&format!(r"\StringFileInfo\{langue:04x}{page:04x}\FileDescription"))?;
        let n = String::from_utf16_lossy(std::slice::from_raw_parts(p, l)).trim_end_matches('\0').trim().to_string();
        (!n.is_empty() && n.chars().count() <= 40).then_some(n)
    };
    lu().unwrap_or_else(simple)
}

fn genre(exe: &str, chemin: &str) -> &'static str {
    match exe {
        "discord.exe" | "discordptb.exe" | "discordcanary.exe" | "ts3client_win64.exe" => "discord",
        "spotify.exe" | "deezer.exe" | "applemusic.exe" | "itunes.exe" | "tidal.exe" | "vlc.exe" | "youtube music.exe" => "musique",
        "chrome.exe" | "firefox.exe" | "msedge.exe" | "opera.exe" | "brave.exe" | "zen.exe" | "arc.exe" => "navigateur",
        _ if jeux::connu(exe).is_some() || jeux::du_dossier(chemin).is_some() => "jeu",
        _ => "",
    }
}

struct Session {
    id: String,
    nom: String,
    genre: &'static str,
    volume: ISimpleAudioVolume,
}

/// Programmes déjà vus : numéro → (nom du fichier, nom montré, genre)
static VUS: Mutex<Option<HashMap<u32, (String, String, &'static str)>>> = Mutex::new(None);

fn identite(pid: u32) -> Option<(String, String, &'static str)> {
    let mut v = VUS.lock().unwrap();
    let v = v.get_or_insert_with(HashMap::new);
    // Windows réutilise les numéros : tout est relu de temps en temps
    if v.len() > 200 {
        v.clear();
    }
    if let Some(i) = v.get(&pid) {
        return Some(i.clone());
    }
    let chemin = jeux::chemin(pid)?;
    let exe = chemin.rsplit('\\').next()?.to_lowercase();
    let nom = jeux::connu(&exe).map(str::to_string).or_else(|| jeux::du_dossier(&chemin)).unwrap_or_else(|| nom_programme(&chemin));
    let i = (exe.clone(), nom, genre(&exe, &chemin));
    v.insert(pid, i.clone());
    Some(i)
}

/// Oublie les noms gardés : fait quand plus aucun téléphone ne regarde
pub fn oublier() {
    *VUS.lock().unwrap() = None;
}

fn sessions(e: &IMMDeviceEnumerator) -> Vec<Session> {
    let mut l = vec![];
    for a in liste(e, eRender) {
        let _ = (|| -> windows::core::Result<()> {
            unsafe {
                let g: IAudioSessionManager2 = a.Activate(CLSCTX_ALL, None)?;
                let s = g.GetSessionEnumerator()?;
                for i in 0..s.GetCount()? {
                    let Ok(c) = s.GetSession(i).and_then(|c| c.cast::<IAudioSessionControl2>()) else { continue };
                    if c.GetState().is_ok_and(|e| e == AudioSessionStateExpired) {
                        continue;
                    }
                    let Ok(volume) = c.cast::<ISimpleAudioVolume>() else { continue };
                    if c.IsSystemSoundsSession().is_ok() && c.IsSystemSoundsSession().0 == 0 {
                        l.push(Session { id: "windows".into(), nom: "Sons de Windows".into(), genre: "", volume });
                    } else if let Some((id, nom, genre)) = c.GetProcessId().ok().filter(|p| *p != 0).and_then(identite) {
                        l.push(Session { id, nom, genre, volume });
                    }
                }
                Ok(())
            }
        })();
    }
    l
}

fn pourcent(v: f32) -> u8 {
    (v * 100.0).round().clamp(0.0, 100.0) as u8
}

fn ordre(genre: &str) -> u8 {
    match genre {
        "jeu" => 0,
        "discord" => 1,
        "musique" => 2,
        "navigateur" => 3,
        _ => 4,
    }
}

/// { volume, muet, sortie, sorties, applis, micro } ; volume null sans sortie de son
pub fn lire() -> Value {
    let Ok(e) = enumerateur() else { return json!({ "volume": null, "applis": [], "sorties": [], "micro": null }) };
    unsafe {
        let sortie = e.GetDefaultAudioEndpoint(eRender, eConsole).ok();
        let general = sortie.as_ref().and_then(|a| volume_de(a).ok());
        let id = |a: &IMMDevice| a.GetId().map(|p| texte(p)).unwrap_or_default();
        let appareils: Vec<(String, String)> = liste(&e, eRender).iter().filter_map(|a| Some((id(a), nom_appareil(a)?))).collect();
        let courts = noms_courts(&appareils.iter().map(|a| a.1.clone()).collect::<Vec<_>>());
        let sorties: Vec<Value> = appareils.iter().zip(courts).map(|(a, nom)| json!({ "id": a.0, "nom": nom })).collect();
        // Une application a souvent plusieurs sessions : une seule barre, celle de la plus forte
        let mut applis: Vec<(String, String, &str, u8, bool)> = vec![];
        for s in sessions(&e) {
            let (v, m) = (s.volume.GetMasterVolume().map(pourcent).unwrap_or(0), s.volume.GetMute().is_ok_and(|m| m.as_bool()));
            match applis.iter_mut().find(|a| a.0 == s.id) {
                Some(a) => (a.3, a.4) = (a.3.max(v), a.4 && m),
                None => applis.push((s.id, s.nom, s.genre, v, m)),
            }
        }
        applis.sort_by(|a, b| (ordre(a.2), a.0 == "windows", a.1.to_lowercase()).cmp(&(ordre(b.2), b.0 == "windows", b.1.to_lowercase())));
        let micro = e.GetDefaultAudioEndpoint(eCapture, eConsole).ok().and_then(|a| volume_de(&a).ok()).and_then(|v| v.GetMute().ok()).map(|m| json!({ "muet": m.as_bool() }));
        json!({
            "volume": general.as_ref().and_then(|v| v.GetMasterVolumeLevelScalar().ok()).map(pourcent),
            "muet": general.as_ref().is_some_and(|v| v.GetMute().is_ok_and(|m| m.as_bool())),
            "sortie": sortie.as_ref().map(id),
            "sorties": sorties,
            "applis": applis.into_iter().map(|a| json!({ "id": a.0, "nom": a.1, "genre": a.2, "volume": a.3, "muet": a.4 })).collect::<Vec<_>>(),
            "micro": micro,
        })
    }
}

fn message(e: windows::core::Error) -> String {
    format!("Windows a refusé : {}", e.message())
}

/// `cible` : « general » ou une application qui joue du son en ce moment
pub fn volume(cible: &str, valeur: u8) -> Result<(), String> {
    let (e, v) = (enumerateur().map_err(message)?, valeur.min(100) as f32 / 100.0);
    unsafe {
        if cible == "general" {
            let a = e.GetDefaultAudioEndpoint(eRender, eConsole).map_err(|_| "Aucune sortie de son.")?;
            return volume_de(&a).and_then(|g| g.SetMasterVolumeLevelScalar(v, std::ptr::null())).map_err(message);
        }
        let l: Vec<Session> = sessions(&e).into_iter().filter(|s| s.id == cible).collect();
        if l.is_empty() {
            return Err("Cette application ne joue plus de son.".into());
        }
        l.iter().try_for_each(|s| s.volume.SetMasterVolume(v, std::ptr::null())).map_err(message)
    }
}

pub fn muet(cible: &str, voulu: Option<bool>) -> Result<(), String> {
    let e = enumerateur().map_err(message)?;
    unsafe {
        if cible == "general" {
            let g = e.GetDefaultAudioEndpoint(eRender, eConsole).and_then(|a| volume_de(&a)).map_err(|_| "Aucune sortie de son.")?;
            let m = voulu.unwrap_or(!g.GetMute().map_err(message)?.as_bool());
            return g.SetMute(m, std::ptr::null()).map_err(message);
        }
        let l: Vec<Session> = sessions(&e).into_iter().filter(|s| s.id == cible).collect();
        if l.is_empty() {
            return Err("Cette application ne joue pas de son.".into());
        }
        let m = voulu.unwrap_or(!l.iter().all(|s| s.volume.GetMute().is_ok_and(|m| m.as_bool())));
        l.iter().try_for_each(|s| s.volume.SetMute(m, std::ptr::null())).map_err(message)
    }
}

/// Coupe ou rouvre le micro pour tout le PC : Discord et le jeu n'entendent plus rien. Le micro des appels et
/// celui par défaut peuvent être deux appareils : les deux sont réglés pareil.
pub fn micro(voulu: Option<bool>) -> Result<bool, String> {
    let e = enumerateur().map_err(message)?;
    unsafe {
        let l: Vec<IAudioEndpointVolume> = [eConsole, eCommunications].into_iter().filter_map(|r| volume_de(&e.GetDefaultAudioEndpoint(eCapture, r).ok()?).ok()).collect();
        let premier = l.first().ok_or("Aucun micro sur ce PC.")?;
        let m = voulu.unwrap_or(!premier.GetMute().map_err(message)?.as_bool());
        l.iter().try_for_each(|v| v.SetMute(m, std::ptr::null())).map_err(message)?;
        Ok(m)
    }
}

/// Change la sortie par défaut : `voulue`, sinon la suivante de la liste. Rend son nom.
pub fn sortie(voulue: Option<&str>) -> Result<String, String> {
    let l = lire();
    let vide = vec![];
    let (s, actuelle) = (l["sorties"].as_array().unwrap_or(&vide), l["sortie"].as_str().unwrap_or_default());
    let i = match voulue {
        Some(v) => s.iter().position(|x| x["id"] == v).ok_or("Cette sortie n'est plus branchée.")?,
        None if s.len() < 2 => return Err("Une seule sortie de son sur ce PC.".into()),
        None => (s.iter().position(|x| x["id"] == actuelle).unwrap_or(0) + 1) % s.len(),
    };
    let id: Vec<u16> = crate::http::large(s[i]["id"].as_str().unwrap_or_default());
    unsafe {
        let p: IPolicyConfig = CoCreateInstance(&POLICY_CONFIG, None, CLSCTX_ALL).map_err(message)?;
        for role in [eConsole, eMultimedia, eCommunications] {
            p.set_default_endpoint(PCWSTR(id.as_ptr()), role).ok().map_err(message)?;
        }
    }
    Ok(s[i]["nom"].as_str().unwrap_or_default().into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn noms_des_sorties() {
        let n = |l: &[&str]| noms_courts(&l.iter().map(|x| x.to_string()).collect::<Vec<_>>());
        assert_eq!(n(&["Casque (HyperX)", "Haut-parleurs (Realtek)"]), ["Casque", "Haut-parleurs"]);
        assert_eq!(n(&["Haut-parleurs (A)", "Haut-parleurs (B)", "Casque (C)"]), ["Haut-parleurs (A)", "Haut-parleurs (B)", "Casque"]);
    }

    /// Le PC de GitHub n'a souvent ni son ni micro : la lecture répond quand même, et les actions disent pourquoi
    #[test]
    fn son_de_ce_pc() {
        let s = lire();
        println!("son : {s}");
        assert!(s["applis"].is_array() && s["sorties"].is_array());
        if s["micro"].is_null() {
            assert!(micro(Some(true)).is_err());
        } else {
            let avant = s["micro"]["muet"] == true;
            assert_eq!(micro(None), Ok(!avant));
            assert_eq!(lire()["micro"]["muet"], !avant);
            assert_eq!(micro(Some(avant)), Ok(avant));
        }
        if s["volume"].is_null() {
            assert!(volume("general", 50).is_err());
        } else {
            volume("general", 37).unwrap();
            assert_eq!(lire()["volume"], 37);
            volume("general", s["volume"].as_u64().unwrap() as u8).unwrap();
        }
        assert!(volume("absent.exe", 10).is_err() && muet("absent.exe", None).is_err());
        assert_eq!(nom_programme(r"C:\x\monjeu.exe"), "Monjeu");
        println!("{}", nom_programme(r"C:\Windows\explorer.exe"));
    }

    /// Avec une vraie carte son (virtuelle) et Edge qui joue un morceau : scripts/essai-son.mjs
    #[test]
    #[ignore]
    fn avec_du_vrai_son() {
        let s = lire();
        println!("son : {s}");
        assert!(s["volume"].is_u64() && s["micro"].is_object() && !s["sorties"].as_array().unwrap().is_empty());
        let navigateur = |s: &Value| s["applis"].as_array().unwrap().iter().find(|a| a["id"] == "msedge.exe").cloned().unwrap();
        assert_eq!(navigateur(&s)["genre"], "navigateur");
        volume("msedge.exe", 42).unwrap();
        muet("msedge.exe", Some(true)).unwrap();
        let a = navigateur(&lire());
        assert_eq!((a["volume"].as_u64(), a["muet"].as_bool()), (Some(42), Some(true)));
        muet("msedge.exe", None).unwrap();
        assert_eq!(navigateur(&lire())["muet"], false);
        volume("general", 37).unwrap();
        muet("general", None).unwrap();
        let g = lire();
        assert_eq!((g["volume"].as_u64(), g["muet"] == true), (Some(37), s["muet"] != true));
        muet("general", None).unwrap();
        for voulu in [true, false] {
            assert_eq!(micro(Some(voulu)), Ok(voulu));
            assert_eq!(lire()["micro"]["muet"], voulu);
        }
        // Par l'interface que Windows ne documente pas
        let id = s["sortie"].as_str().unwrap();
        println!("sortie choisie : {}", sortie(Some(id)).unwrap());
        if let Some(autre) = s["sorties"].as_array().unwrap().iter().find(|x| x["id"] != id) {
            sortie(autre["id"].as_str()).unwrap();
            assert_eq!(lire()["sortie"], autre["id"]);
            sortie(Some(id)).unwrap();
        }
        assert!(sortie(Some("absente")).is_err());
    }
}
