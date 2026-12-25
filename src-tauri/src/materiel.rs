// État du PC : processeur, carte graphique, mémoire. Rien d'installé, aucun pilote noyau.
// Ouvert quand un téléphone regarde, refermé quand il part.

use crate::http::large;
use serde_json::{json, Value};
use std::ffi::c_void;
use std::sync::Mutex;
use windows_sys::Win32::Foundation::{CloseHandle, FreeLibrary, FILETIME};
use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32};
use windows_sys::Win32::System::Performance::*;

type Appareil = *mut c_void;

/// NVML, la bibliothèque de mesures livrée avec le pilote NVIDIA
struct Nvml {
    dll: *mut c_void,
    appareil: Appareil,
}

impl Nvml {
    unsafe fn f<F: Copy>(&self, nom: &[u8]) -> Option<F> {
        GetProcAddress(self.dll, nom.as_ptr()).map(|p| std::mem::transmute_copy::<_, F>(&p))
    }

    fn ouvrir() -> Option<Self> {
        unsafe {
            // Dossier système seulement : un fichier du même nom ailleurs ne doit pas être chargé
            let dll = LoadLibraryExW(large("nvml.dll").as_ptr(), std::ptr::null_mut(), LOAD_LIBRARY_SEARCH_SYSTEM32);
            if dll.is_null() {
                return None;
            }
            let mut n = Nvml { dll, appareil: std::ptr::null_mut() };
            let init: Option<unsafe extern "C" fn() -> i32> = n.f(b"nvmlInit_v2\0");
            if init.is_none_or(|f| f() != 0) {
                FreeLibrary(dll);
                std::mem::forget(n);
                return None;
            }
            let choisir: unsafe extern "C" fn(u32, *mut Appareil) -> i32 = n.f(b"nvmlDeviceGetHandleByIndex_v2\0")?;
            let mut a = std::ptr::null_mut();
            if choisir(0, &mut a) != 0 {
                return None;
            }
            n.appareil = a;
            Some(n)
        }
    }

    /// (charge en %, température)
    fn lire(&self) -> (Option<f64>, Option<f64>) {
        unsafe {
            let mut charge = [0u32; 2]; // puce, mémoire
            let c = self.f::<unsafe extern "C" fn(Appareil, *mut [u32; 2]) -> i32>(b"nvmlDeviceGetUtilizationRates\0").is_some_and(|f| f(self.appareil, &mut charge) == 0);
            let mut temp = 0u32;
            let t = self.f::<unsafe extern "C" fn(Appareil, u32, *mut u32) -> i32>(b"nvmlDeviceGetTemperature\0").is_some_and(|f| f(self.appareil, 0, &mut temp) == 0);
            (c.then_some(charge[0] as f64), t.then_some(temp as f64))
        }
    }
}

impl Drop for Nvml {
    fn drop(&mut self) {
        unsafe {
            if let Some(f) = self.f::<unsafe extern "C" fn() -> i32>(b"nvmlShutdown\0") {
                f();
            }
            FreeLibrary(self.dll);
        }
    }
}

/// Charge 3D de la carte graphique par les compteurs de Windows : pour AMD et Intel
struct Compteur {
    requete: PDH_HQUERY,
    c: PDH_HCOUNTER,
}

impl Compteur {
    fn ouvrir() -> Option<Self> {
        unsafe {
            let (mut requete, mut c): (PDH_HQUERY, PDH_HCOUNTER) = (std::ptr::null_mut(), std::ptr::null_mut());
            if PdhOpenQueryW(std::ptr::null(), 0, &mut requete) != 0 {
                return None;
            }
            // Fermée toute seule si le compteur n'existe pas
            let mut r = Self { requete, c };
            if PdhAddEnglishCounterW(requete, large(r"\GPU Engine(*engtype_3D)\Utilization Percentage").as_ptr(), 0, &mut c) != 0 {
                return None;
            }
            r.c = c;
            PdhCollectQueryData(requete);
            Some(r)
        }
    }

    fn lire(&self) -> Option<f64> {
        unsafe {
            PdhCollectQueryData(self.requete);
            let (mut octets, mut nombre) = (0u32, 0u32);
            if PdhGetFormattedCounterArrayW(self.c, PDH_FMT_DOUBLE, &mut octets, &mut nombre, std::ptr::null_mut()) != PDH_MORE_DATA || octets == 0 {
                return None;
            }
            // Tampon aligné sur 8 octets : la structure contient des pointeurs et des nombres à virgule
            let mut tampon = vec![0u64; octets as usize / 8 + 1];
            let debut = tampon.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
            if PdhGetFormattedCounterArrayW(self.c, PDH_FMT_DOUBLE, &mut octets, &mut nombre, debut) != 0 {
                return None;
            }
            let t: f64 = std::slice::from_raw_parts(debut, nombre as usize).iter().filter(|e| e.FmtValue.CStatus <= 1).map(|e| e.FmtValue.Anonymous.doubleValue).filter(|v| v.is_finite()).sum();
            Some(t.clamp(0.0, 100.0))
        }
    }
}

impl Drop for Compteur {
    fn drop(&mut self) {
        unsafe { PdhCloseQuery(self.requete) };
    }
}

struct Session {
    nvml: Option<Nvml>,
    compteur: Option<Compteur>,
    avant: Option<(u64, u64)>,
}
unsafe impl Send for Session {}
static SESSION: Mutex<Option<Session>> = Mutex::new(None);

fn filetime(f: &FILETIME) -> u64 {
    (f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64
}

/// Temps libre et temps total du processeur depuis le démarrage de Windows
fn temps() -> Option<(u64, u64)> {
    unsafe {
        let (mut i, mut k, mut u): (FILETIME, FILETIME, FILETIME) = std::mem::zeroed();
        // Le temps noyau comprend déjà le temps libre
        (windows_sys::Win32::System::Threading::GetSystemTimes(&mut i, &mut k, &mut u) != 0).then(|| (filetime(&i), filetime(&k) + filetime(&u)))
    }
}

fn memoire_partagee<T>(nom: &str, lire: impl Fn(&[u8]) -> Option<T>) -> Option<T> {
    use windows_sys::Win32::System::Memory::*;
    unsafe {
        let h = OpenFileMappingW(FILE_MAP_READ, 0, large(nom).as_ptr());
        if h.is_null() {
            return None;
        }
        let vue = MapViewOfFile(h, FILE_MAP_READ, 0, 0, 0);
        let mut r = None;
        if !vue.Value.is_null() {
            let mut infos: MEMORY_BASIC_INFORMATION = std::mem::zeroed();
            if VirtualQuery(vue.Value, &mut infos, std::mem::size_of::<MEMORY_BASIC_INFORMATION>()) != 0 {
                // Copié d'abord : l'autre programme peut réécrire pendant la lecture
                r = lire(&std::slice::from_raw_parts(vue.Value as *const u8, infos.RegionSize.min(16 << 20)).to_vec());
            }
            UnmapViewOfFile(vue);
        }
        CloseHandle(h);
        r
    }
}

/// Température du processeur, si HWiNFO ou Core Temp est ouvert : Windows ne la donne pas
fn temp_cpu() -> Option<f64> {
    let s = noyau::appareils::maintenant() as i64;
    memoire_partagee(r"Global\HWiNFO_SENS_SM2", |b| crate::capteurs::hwinfo(b, s)).and_then(|p| p.cpu).or_else(|| memoire_partagee("CoreTempMappingObjectEx", crate::capteurs::core_temp).map(|t| t.0))
}

pub fn lire() -> Value {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut verrou = SESSION.lock().unwrap();
    let s = verrou.get_or_insert_with(|| {
        let nvml = Nvml::ouvrir();
        Session { compteur: if nvml.is_none() { Compteur::ouvrir() } else { None }, nvml, avant: temps() }
    });
    let (gpu, gpu_temp) = s.nvml.as_ref().map(Nvml::lire).unwrap_or_else(|| (s.compteur.as_ref().and_then(Compteur::lire), None));
    let maintenant = temps();
    let cpu = maintenant.zip(s.avant).and_then(|(b, a)| Some((b.0.checked_sub(a.0)?, b.1.checked_sub(a.1).filter(|t| *t > 0)?))).map(|(libre, total)| (100.0 - 100.0 * libre as f64 / total as f64).clamp(0.0, 100.0));
    s.avant = maintenant;
    let mut m: MEMORYSTATUSEX = unsafe { std::mem::zeroed() };
    m.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
    let ram = unsafe { GlobalMemoryStatusEx(&mut m) } != 0;
    let rond = |v: Option<f64>| v.map(f64::round);
    json!({ "cpu": rond(cpu), "cpu_temp": rond(temp_cpu()), "gpu": rond(gpu), "gpu_temp": rond(gpu_temp), "ram": ram.then_some(m.dwMemoryLoad), "ram_octets": ram.then(|| (m.ullTotalPhys - m.ullAvailPhys) >> 27 << 27) })
}

pub fn fermer() {
    *SESSION.lock().unwrap() = None;
}

#[cfg(test)]
mod tests {
    #[test]
    fn mesures_du_pc() {
        super::lire();
        std::thread::sleep(std::time::Duration::from_millis(600));
        let m = super::lire();
        println!("{m}");
        assert!(m["cpu"].as_f64().is_some_and(|v| (0.0..=100.0).contains(&v)) && m["ram"].as_u64().is_some_and(|v| v > 0 && v <= 100));
        super::fermer();
    }
}
