#![allow(dead_code)]
// Températures du processeur publiées par HWiNFO ou Core Temp dans leur mémoire partagée.
// Lire le capteur soi-même demande un pilote noyau, que des anti-cheats bloquent : Deck Cagoule n'en installe pas.
// Module sans Windows : il ne reçoit que des octets, et se teste partout.

fn u32_a(b: &[u8], i: usize) -> Option<u32> {
    b.get(i..i + 4).map(|o| u32::from_le_bytes(o.try_into().unwrap()))
}
fn f32_a(b: &[u8], i: usize) -> Option<f64> {
    b.get(i..i + 4).map(|o| f32::from_le_bytes(o.try_into().unwrap()) as f64)
}
fn texte(b: &[u8]) -> String {
    b.iter().take_while(|o| **o != 0).map(|o| *o as char).collect()
}
fn plausible(t: f64) -> Option<f64> {
    (t.is_finite() && (5.0..=125.0).contains(&t)).then_some(t)
}

/// Libellés de HWiNFO, du plus représentatif au moins : AMD (Tctl/Tdie), Intel (Package), puis la moyenne
const LIBELLES: [&str; 6] = ["cpu (tctl/tdie)", "cpu die (average)", "cpu package", "cpu (tctl)", "core max", "cpu"];

/// Ce que HWiNFO mesure en plus de Windows ; vide si le capteur n'existe pas sur ce PC
#[derive(Default, Clone, PartialEq, Debug, serde::Serialize)]
pub struct Plus {
    pub cpu: Option<f64>,
    pub cpu_watts: Option<f64>,
    /// Endroit le plus chaud de la puce graphique, et sa mémoire
    pub gpu_point: Option<f64>,
    pub gpu_memoire: Option<f64>,
    pub ram: Option<f64>,
    pub carte_mere: Option<f64>,
    pub vrm: Option<f64>,
    pub chipset: Option<f64>,
    /// Nom et tours par minute, sans ceux de la carte graphique ; 0 = branché mais arrêté, ou prise vide
    pub ventilos: Vec<(String, u32)>,
}

/// Mesures de « Global\HWiNFO_SENS_SM2 » : genre (1 température, 3 tours par minute, 5 watts), nom d'origine en anglais, valeur
fn mesures_hwinfo(b: &[u8], maintenant: i64) -> Option<Vec<(u32, String, f64)>> {
    if !matches!(b.get(..4)?, b"HWiS" | b"SiWH") {
        return None;
    }
    // Mesures arrêtées (version gratuite limitée à 12 h, programme figé) : on n'affiche pas une vieille valeur
    let releve = i64::from_le_bytes(b.get(12..20)?.try_into().ok()?);
    if (maintenant - releve).abs() > 60 {
        return None;
    }
    let (debut, taille, nombre) = (u32_a(b, 32)? as usize, u32_a(b, 36)? as usize, u32_a(b, 40)? as usize);
    if taille < 292 || nombre > 20_000 {
        return None;
    }
    let mut l = vec![];
    for i in 0..nombre {
        let Some(e) = debut.checked_add(i * taille).and_then(|d| b.get(d..d + 292)) else { break };
        let genre = u32_a(e, 0)?;
        if !matches!(genre, 1 | 3 | 5) {
            continue;
        }
        let mut v = f64::from_le_bytes(e[284..292].try_into().unwrap());
        if genre == 1 && texte(&e[268..284]).contains('F') {
            v = (v - 32.0) / 1.8;
        }
        if v.is_finite() {
            l.push((genre, texte(&e[12..140]), v));
        }
    }
    (!l.is_empty()).then_some(l)
}

/// Toutes les mesures utiles de HWiNFO. `maintenant` : secondes depuis 1970.
pub fn hwinfo(b: &[u8], maintenant: i64) -> Option<Plus> {
    let l = mesures_hwinfo(b, maintenant)?;
    let temps: Vec<(String, f64)> = l.iter().filter(|m| m.0 == 1).filter_map(|m| Some((m.1.to_lowercase(), plausible(m.2)?))).collect();
    // Le plus chaud des capteurs de ce nom : deux barrettes, deux cartes
    let max = |ok: &dyn Fn(&str) -> bool| temps.iter().filter(|t| ok(&t.0)).map(|t| t.1).fold(None, |m: Option<f64>, t| Some(m.map_or(t, |m| m.max(t))));
    let mut ventilos: Vec<(String, u32)> = vec![];
    for (_, nom, v) in l.iter().filter(|m| m.0 == 3 && (0.0..=9000.0).contains(&m.2) && !m.1.to_lowercase().contains("gpu")) {
        if ventilos.iter().all(|x| x.0 != *nom) {
            ventilos.push((nom.clone(), v.round() as u32));
        }
    }
    Some(Plus {
        // Sans capteur global, le cœur le plus chaud (« Distance to TjMAX » est un écart, pas une température)
        cpu: LIBELLES.iter().find_map(|n| temps.iter().find(|t| t.0 == *n)).map(|t| t.1)
            .or_else(|| max(&|n| ["core ", "p-core ", "e-core ", "cpu ccd"].iter().any(|d| n.starts_with(d)) && !n.contains("distance"))),
        cpu_watts: l.iter().find(|m| m.0 == 5 && m.1.eq_ignore_ascii_case("cpu package power")).map(|m| m.2).filter(|w| (0.5..1000.0).contains(w)),
        gpu_point: max(&|n| n.starts_with("gpu hot spot")),
        gpu_memoire: max(&|n| n.starts_with("gpu memory junction")),
        ram: max(&|n| n.starts_with("spd hub") || n.starts_with("dimm")),
        carte_mere: max(&|n| n == "motherboard"),
        vrm: max(&|n| n.starts_with("vrm") || n == "mos"),
        chipset: max(&|n| n == "chipset" || n.starts_with("pch")),
        ventilos,
    })
}

/// Core Temp (« CoreTempMappingObjectEx ») : le cœur le plus chaud, et les watts du processeur s'ils sont donnés
pub fn core_temp(b: &[u8]) -> Option<(f64, Option<f64>)> {
    let coeurs = (u32_a(b, 1536)? as usize) * (u32_a(b, 1540)?.clamp(1, 8) as usize);
    if coeurs == 0 || coeurs > 256 {
        return None;
    }
    let (fahrenheit, ecart) = (*b.get(2684)? != 0, *b.get(2685)? != 0);
    let tj = u32_a(b, 1024)? as f64;
    let max = (0..coeurs)
        .filter_map(|i| f32_a(b, 1544 + i * 4))
        .map(|t| if ecart { tj - t } else { t })
        .map(|t| if fahrenheit { (t - 32.0) / 1.8 } else { t })
        .filter_map(plausible)
        .fold(None, |m: Option<f64>, t| Some(m.map_or(t, |m| m.max(t))))?;
    let watts = (*b.get(2687)? != 0 && u32_a(b, 2688)? >= 2).then(|| f32_a(b, 3204)).flatten().filter(|w| (0.5..1000.0).contains(w));
    Some((max, watts))
}
