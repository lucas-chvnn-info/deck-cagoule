// Jeu en cours : un jeu connu, ou un programme au premier plan rangé dans le dossier d'un lanceur de jeux.

use serde_json::{json, Value};
use std::sync::Mutex;
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::*;
use windows_sys::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION};

const CONNUS: [(&str, &str); 22] = [
    ("rainbowsix.exe", "Rainbow Six Siege"),
    ("rainbowsix_vulkan.exe", "Rainbow Six Siege"),
    ("rainbowsix_dx12.exe", "Rainbow Six Siege"),
    ("fortniteclient-win64-shipping.exe", "Fortnite"),
    ("valorant-win64-shipping.exe", "Valorant"),
    ("cs2.exe", "Counter-Strike 2"),
    ("r5apex.exe", "Apex Legends"),
    ("r5apex_dx12.exe", "Apex Legends"),
    ("cod.exe", "Call of Duty"),
    ("league of legends.exe", "League of Legends"),
    ("rocketleague.exe", "Rocket League"),
    ("overwatch.exe", "Overwatch 2"),
    ("marvel-win64-shipping.exe", "Marvel Rivals"),
    ("discovery.exe", "The Finals"),
    ("gta5.exe", "GTA V"),
    ("gta5_enhanced.exe", "GTA V"),
    ("minecraft.windows.exe", "Minecraft"),
    ("eldenring.exe", "Elden Ring"),
    ("cyberpunk2077.exe", "Cyberpunk 2077"),
    ("rustclient.exe", "Rust"),
    ("helldivers2.exe", "Helldivers 2"),
    ("fc26.exe", "EA Sports FC 26"),
];

pub fn processus() -> Vec<(u32, String)> {
    let mut l = Vec::new();
    unsafe {
        let s = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if s == INVALID_HANDLE_VALUE {
            return l;
        }
        let mut e: PROCESSENTRY32W = std::mem::zeroed();
        e.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut ok = Process32FirstW(s, &mut e);
        while ok != 0 {
            let fin = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            l.push((e.th32ProcessID, String::from_utf16_lossy(&e.szExeFile[..fin])));
            ok = Process32NextW(s, &mut e);
        }
        CloseHandle(s);
    }
    l
}

/// Chemin complet du programme
pub fn chemin(pid: u32) -> Option<String> {
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h.is_null() {
            return None;
        }
        let (mut t, mut n) = ([0u16; 1024], 1024u32);
        let ok = QueryFullProcessImageNameW(h, 0, t.as_mut_ptr(), &mut n);
        CloseHandle(h);
        (ok != 0).then(|| String::from_utf16_lossy(&t[..n as usize]))
    }
}

pub fn connu(exe: &str) -> Option<&'static str> {
    let e = exe.to_lowercase();
    CONNUS.iter().find(|c| c.0 == e).map(|c| c.1)
}

/// Nom d'un jeu d'après son dossier : « …\steamapps\common\Hades II\… » → « Hades II »
pub fn du_dossier(chemin: &str) -> Option<String> {
    let bas = chemin.to_lowercase();
    let exe = bas.rsplit('\\').next()?;
    if ["launcher", "setup", "unins", "crash", "wallpaper", "eac", "easyanticheat"].iter().any(|m| exe.contains(m)) || bas.contains(r"\common\wallpaper_engine") || bas.contains(r"\common\steamworks") {
        return None;
    }
    [r"\steamapps\common\", r"\ubisoft game launcher\games\", r"\epic games\", r"\ea games\", r"\gog games\", r"\riot games\", r"\xboxgames\"].iter().find_map(|d| {
        // Même longueur en minuscules pour ces chemins : sinon, tant pis pour ce jeu
        let i = bas.find(d)? + d.len();
        let nom = chemin.get(i..)?.split('\\').next()?;
        (chemin.len() == bas.len() && !nom.is_empty() && !nom.to_lowercase().ends_with(".exe") && !nom.eq_ignore_ascii_case("launcher")).then(|| nom.to_string())
    })
}

fn premier_plan() -> u32 {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(GetForegroundWindow(), &mut pid) };
    pid
}

struct Jeu {
    pid: u32,
    nom: String,
    r6: bool,
    depuis: u64,
}
static EN_COURS: Mutex<Option<Jeu>> = Mutex::new(None);

/// { nom, r6, depuis } ou null
pub fn lire() -> Value {
    let procs = processus();
    let mut j = EN_COURS.lock().unwrap();
    if j.as_ref().is_some_and(|j| !procs.iter().any(|p| p.0 == j.pid)) {
        *j = None;
    }
    if j.is_none() {
        let trouve = procs.iter().find_map(|p| Some((p.0, connu(&p.1)?.to_string()))).or_else(|| {
            let pid = premier_plan();
            Some((pid, du_dossier(&chemin(pid)?)?))
        });
        *j = trouve.map(|(pid, nom)| Jeu { pid, r6: nom == "Rainbow Six Siege", nom, depuis: noyau::appareils::maintenant() });
    }
    j.as_ref().map_or(Value::Null, |j| json!({ "nom": j.nom, "r6": j.r6, "depuis": j.depuis }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn noms_des_jeux() {
        assert_eq!(connu("RainbowSix.exe"), Some("Rainbow Six Siege"));
        assert_eq!(du_dossier(r"D:\SteamLibrary\steamapps\common\Hades II\Ship\Hades2.exe").as_deref(), Some("Hades II"));
        for p in [r"C:\Program Files\Mozilla Firefox\firefox.exe", r"C:\Program Files\Epic Games\Launcher\x\a.exe", r"C:\x\steamapps\common\wallpaper_engine\w.exe", r"C:\x\steamapps\common\Jeu\CrashReporter.exe"] {
            assert_eq!(du_dossier(p), None, "{p}");
        }
        let moi = std::process::id();
        assert!(processus().iter().any(|p| p.0 == moi) && chemin(moi).is_some());
        let _ = lire();
    }
}
