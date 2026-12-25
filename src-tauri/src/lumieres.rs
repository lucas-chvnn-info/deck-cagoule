// Lumières et prises de Home Assistant. L'adresse est réglée sur le PC, le jeton reste dans le coffre de Windows
// (Gestionnaire d'identification) : ni l'un ni l'autre ne va au téléphone.

use crate::http::{decouper, demander, large};
use serde::Serialize;
use serde_json::{json, Value};

const COFFRE: &str = "Deck Cagoule/Home Assistant";
/// Ce qu'un bouton peut allumer ou lancer
const GENRES: [&str; 6] = ["light", "switch", "scene", "script", "fan", "input_boolean"];

pub fn garder_jeton(jeton: &str) -> bool {
    use windows_sys::Win32::Security::Credentials::{CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC};
    let (cible, nom, octets) = (large(COFFRE), large("jeton"), jeton.as_bytes().to_vec());
    let mut c: CREDENTIALW = unsafe { std::mem::zeroed() };
    c.Type = CRED_TYPE_GENERIC;
    c.TargetName = cible.as_ptr() as *mut u16;
    c.UserName = nom.as_ptr() as *mut u16;
    c.CredentialBlob = octets.as_ptr() as *mut u8;
    c.CredentialBlobSize = octets.len() as u32;
    c.Persist = CRED_PERSIST_LOCAL_MACHINE;
    unsafe { CredWriteW(&c, 0) != 0 }
}

fn jeton() -> Option<String> {
    use windows_sys::Win32::Security::Credentials::{CredFree, CredReadW, CREDENTIALW, CRED_TYPE_GENERIC};
    let cible = large(COFFRE);
    let mut p: *mut CREDENTIALW = std::ptr::null_mut();
    unsafe {
        if CredReadW(cible.as_ptr(), CRED_TYPE_GENERIC, 0, &mut p) == 0 || p.is_null() {
            return None;
        }
        let j = String::from_utf8(std::slice::from_raw_parts((*p).CredentialBlob, (*p).CredentialBlobSize as usize).to_vec()).ok();
        CredFree(p as *const _);
        j
    }
}

pub fn oublier() {
    use windows_sys::Win32::Security::Credentials::{CredDeleteW, CRED_TYPE_GENERIC};
    unsafe { CredDeleteW(large(COFFRE).as_ptr(), CRED_TYPE_GENERIC, 0) };
}

/// Adresse propre : « http://hôte:port », sans rien après
pub fn adresse(texte: &str) -> Option<String> {
    let t = texte.trim().trim_end_matches('/');
    let t = if t.contains("://") { t.to_string() } else { format!("http://{t}") };
    let (https, hote, port, _) = decouper(&t)?;
    let bon = hote.bytes().all(|o| o.is_ascii_alphanumeric() || b".-_".contains(&o));
    bon.then(|| format!("{}://{hote}:{port}", if https { "https" } else { "http" }))
}

fn entite_valable(e: &str) -> Option<&str> {
    let (genre, nom) = e.split_once('.')?;
    let bon = GENRES.contains(&genre) && !nom.is_empty() && nom.bytes().all(|o| o.is_ascii_alphanumeric() || o == b'_');
    bon.then_some(genre)
}

fn appel(methode: &str, base: &str, chemin: &str, jeton: &str, corps: &str) -> Result<Value, String> {
    // Un jeton collé avec un retour à la ligne ajouterait un en-tête
    if jeton.is_empty() || jeton.bytes().any(|o| !(33..127).contains(&o)) {
        return Err("Ce jeton n'est pas valable.".into());
    }
    let (code, texte) = demander(methode, &format!("{base}{chemin}"), &format!("Authorization: Bearer {jeton}\r\nContent-Type: application/json\r\n"), corps, 5).map_err(|_| "Home Assistant ne répond pas.")?;
    match code {
        200 | 201 => serde_json::from_str(&texte).map_err(|_| "Réponse de Home Assistant illisible.".into()),
        401 | 403 => Err("Home Assistant refuse ce jeton.".into()),
        404 => Err("Introuvable dans Home Assistant.".into()),
        c => Err(format!("Home Assistant a répondu {c}.")),
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Entite {
    id: String,
    nom: String,
}

fn trier(v: &Value) -> Vec<Entite> {
    let mut l: Vec<Entite> = v
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|e| {
            let id = e["entity_id"].as_str()?;
            entite_valable(id)?;
            Some(Entite { id: id.into(), nom: e["attributes"]["friendly_name"].as_str().unwrap_or(id).into() })
        })
        .collect();
    l.sort_by_key(|e| (GENRES.iter().position(|g| e.id.starts_with(g)), e.nom.to_lowercase()));
    l
}

/// Ce qui se commande dans la maison ; sert aussi à essayer l'adresse et le jeton (`nouveau`)
pub fn entites(base: &str, nouveau: Option<&str>) -> Result<Vec<Entite>, String> {
    let j = nouveau.map(str::to_string).or_else(jeton).ok_or("Colle d'abord le jeton de Home Assistant.")?;
    Ok(trier(&appel("GET", base, "/api/states", &j, "")?))
}

/// `voulu` : allumer, éteindre, ou l'inverse de maintenant
pub fn regler(base: &str, entite: &str, voulu: Option<bool>) -> Result<(), String> {
    let genre = entite_valable(entite).ok_or("Lumière inconnue.")?;
    let j = jeton().ok_or("Règle Home Assistant sur le PC.")?;
    let service = match voulu {
        _ if matches!(genre, "scene" | "script") => "turn_on",
        Some(true) => "turn_on",
        Some(false) => "turn_off",
        None => "toggle",
    };
    appel("POST", base, &format!("/api/services/{genre}/{service}"), &j, &json!({ "entity_id": entite }).to_string()).map(|_| ())
}

/// Intensité de 0 à 100 ; 0 éteint
pub fn intensite(base: &str, entite: &str, valeur: u8) -> Result<(), String> {
    if entite_valable(entite) != Some("light") {
        return Err("Cette lumière ne se règle pas.".into());
    }
    if valeur == 0 {
        return regler(base, entite, Some(false));
    }
    let j = jeton().ok_or("Règle Home Assistant sur le PC.")?;
    appel("POST", base, "/api/services/light/turn_on", &j, &json!({ "entity_id": entite, "brightness_pct": valeur.min(100) }).to_string()).map(|_| ())
}

/// { allumee, intensite } ; intensité de 0 à 100, seulement pour une lumière qui se règle
fn comprendre(v: &Value) -> Option<Value> {
    let allumee = match v["state"].as_str()? {
        "unavailable" => return None,
        e => e == "on",
    };
    let a = &v["attributes"];
    let reglable = a["supported_color_modes"].as_array().is_some_and(|m| m.iter().any(|x| !matches!(x.as_str(), Some("onoff" | "unknown") | None)));
    // Une lumière au minimum reste allumée : jamais 0 tant qu'elle éclaire
    let n = if allumee { a["brightness"].as_f64().map_or(100, |b| ((b / 2.55).round() as u8).clamp(1, 100)) } else { 0 };
    Some(json!({ "allumee": allumee, "intensite": reglable.then_some(n) }))
}

pub fn lire(base: &str, entite: &str) -> Option<Value> {
    entite_valable(entite)?;
    comprendre(&appel("GET", base, &format!("/api/states/{entite}"), &jeton()?, "").ok()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn intensites() {
        let l = |etat: &str, modes: Value, b: Value| comprendre(&json!({ "state": etat, "attributes": { "supported_color_modes": modes, "brightness": b } }));
        assert_eq!(l("on", json!(["brightness"]), json!(128)), Some(json!({ "allumee": true, "intensite": 50 })));
        assert_eq!(l("on", json!(["color_temp", "xy"]), json!(1)), Some(json!({ "allumee": true, "intensite": 1 })));
        assert_eq!(l("off", json!(["hs"]), Value::Null), Some(json!({ "allumee": false, "intensite": 0 })));
        assert_eq!(l("on", json!(["onoff"]), Value::Null), Some(json!({ "allumee": true, "intensite": null })));
        assert_eq!(l("unavailable", json!(["hs"]), Value::Null), None);
        assert_eq!(comprendre(&json!({ "state": "on" })), Some(json!({ "allumee": true, "intensite": null })), "une prise");
        assert!(intensite("http://127.0.0.1:1", "switch.x", 50).is_err());
    }

    #[test]
    fn adresses_et_entites() {
        assert_eq!(adresse("maison.local:8123/").as_deref(), Some("http://maison.local:8123"));
        assert_eq!(adresse("https://exemple.ch/lovelace").as_deref(), Some("https://exemple.ch:443"));
        assert!(adresse("ftp://x").is_none() && adresse("").is_none() && adresse("http://a b").is_none());
        assert!(entite_valable("light.bureau").is_some());
        for e in ["lock.porte", "light.", "light.a/../../x", "light"] {
            assert!(entite_valable(e).is_none(), "{e}");
        }
        let v = json!([{ "entity_id": "switch.b", "attributes": {} }, { "entity_id": "sensor.t" }, { "entity_id": "light.z", "attributes": { "friendly_name": "Bureau" } }]);
        assert_eq!(trier(&v).iter().map(|e| e.nom.as_str()).collect::<Vec<_>>(), ["Bureau", "switch.b"]);
        assert!(appel("GET", "http://127.0.0.1:1", "/", "a\r\nX: 1", "").unwrap_err().contains("jeton"));
    }
}
