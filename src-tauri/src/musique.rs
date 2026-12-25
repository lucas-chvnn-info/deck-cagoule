// Musique ou vidéo en cours, par les contrôles multimédias de Windows (ceux des touches lecture et pause) :
// Spotify, Deezer, YouTube dans le navigateur… Aucun compte à relier.

use noyau::actions::Musique;
use serde_json::{json, Value};
use std::sync::Mutex;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Gestion, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Lecture,
};
use windows::Storage::Streams::{DataReader, IRandomAccessStreamReference};

static GESTION: Mutex<Option<Gestion>> = Mutex::new(None);
/// Pochette gardée : (titre et artiste, image)
static POCHETTE: Mutex<(String, Value)> = Mutex::new((String::new(), Value::Null));
const POCHETTE_MAX: u64 = 3 << 20;

fn session() -> Option<Session> {
    let mut g = GESTION.lock().unwrap();
    if g.is_none() {
        *g = Gestion::RequestAsync().and_then(|o| o.get()).ok();
    }
    g.as_ref()?.GetCurrentSession().ok()
}

fn base64(o: &[u8]) -> String {
    const L: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity(o.len() * 4 / 3 + 4);
    for m in o.chunks(3) {
        let n = (m[0] as u32) << 16 | (*m.get(1).unwrap_or(&0) as u32) << 8 | *m.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            s.push(if i <= m.len() { L[(n >> (18 - 6 * i)) as usize & 63] as char } else { '=' });
        }
    }
    s
}

/// Genre d'image d'après ses premiers octets ; rien d'autre qu'une image ne part au téléphone
fn image(o: &[u8]) -> Option<&'static str> {
    match o {
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        _ => None,
    }
}

fn pochette(r: &IRandomAccessStreamReference) -> windows::core::Result<Value> {
    let f = r.OpenReadAsync()?.get()?;
    let n = f.Size()?;
    if n == 0 || n > POCHETTE_MAX {
        return Ok(Value::Null);
    }
    let l = DataReader::CreateDataReader(&f)?;
    let lus = l.LoadAsync(n as u32)?.get()?;
    let mut o = vec![0u8; lus as usize];
    l.ReadBytes(&mut o)?;
    Ok(image(&o).map_or(Value::Null, |g| json!(format!("data:{g};base64,{}", base64(&o)))))
}

/// (musique, pochette) ; null si rien ne joue. `depuis` : heure Unix (ms) où la place `position` était vraie.
pub fn lire() -> (Value, Value) {
    let Some(s) = session() else { return (Value::Null, Value::Null) };
    lire_session(&s).unwrap_or((Value::Null, Value::Null))
}

fn lire_session(s: &Session) -> windows::core::Result<(Value, Value)> {
    let p = s.TryGetMediaPropertiesAsync()?.get()?;
    let (titre, artiste) = (p.Title()?.to_string(), p.Artist()?.to_string());
    let info = s.GetPlaybackInfo()?;
    let lecture = info.PlaybackStatus()? == Lecture::Playing;
    if titre.is_empty() && !lecture {
        return Ok((Value::Null, Value::Null));
    }
    let deplacer = info.Controls().and_then(|c| c.IsPlaybackPositionEnabled()).unwrap_or(false);
    let t = s.GetTimelineProperties()?;
    const S: i64 = 10_000_000;
    let duree = (t.EndTime()?.Duration - t.StartTime()?.Duration) / S;
    let position = (t.Position()?.Duration - t.StartTime()?.Duration) / (S / 10);
    // Dates de Windows : dixièmes de microseconde depuis 1601
    let depuis = t.LastUpdatedTime()?.UniversalTime / 10_000 - 11_644_473_600_000;
    let appli = s.SourceAppUserModelId()?.to_string();
    let appli = appli.rsplit(['\\', '!', '.']).find(|m| !m.eq_ignore_ascii_case("exe") && !m.eq_ignore_ascii_case("app")).unwrap_or_default().to_string();
    let cle = format!("{titre}\n{artiste}");
    let mut garde = POCHETTE.lock().unwrap();
    // Souvent en retard sur le titre : redemandée tant qu'elle manque
    if garde.0 != cle || garde.1.is_null() {
        *garde = (cle, p.Thumbnail().and_then(|r| pochette(&r)).unwrap_or_default());
    }
    let m = json!({
        "titre": titre, "artiste": artiste, "appli": appli, "lecture": lecture, "deplacer": deplacer && duree > 0,
        "duree": duree.max(0), "position": position.max(0) as f64 / 10.0, "depuis": if depuis > 0 { json!(depuis) } else { Value::Null },
    });
    Ok((m, garde.1.clone()))
}

pub fn commander(c: Musique) -> Result<(), String> {
    let s = session().ok_or("Rien ne joue sur le PC.")?;
    let fait = match c {
        Musique::Pause => s.TryTogglePlayPauseAsync(),
        Musique::Suivant => s.TrySkipNextAsync(),
        Musique::Precedent => s.TrySkipPreviousAsync(),
    };
    fait.and_then(|o| o.get()).ok().filter(|f| *f).map(|_| ()).ok_or("L'application n'a pas accepté.".into())
}

pub fn avancer(a: u32) -> Result<(), String> {
    let s = session().ok_or("Rien ne joue sur le PC.")?;
    s.TryChangePlaybackPositionAsync(a as i64 * 10_000_000).and_then(|o| o.get()).ok().filter(|f| *f).map(|_| ()).ok_or("L'application n'a pas accepté.".into())
}

/// Plus aucun téléphone : tout est rendu
pub fn fermer() {
    *GESTION.lock().unwrap() = None;
    *POCHETTE.lock().unwrap() = (String::new(), Value::Null);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn images_et_base64() {
        assert_eq!((base64(b"a").as_str(), base64(b"ab").as_str(), base64(b"abc").as_str(), base64(b"").as_str()), ("YQ==", "YWI=", "YWJj", ""));
        assert_eq!(image(b"\x89PNG\r\n"), Some("image/png"));
        assert_eq!(image(b"<svg onload=x>"), None);
    }

    #[test]
    fn musique_de_ce_pc() {
        println!("musique : {}", lire().0);
        fermer();
    }

    /// Edge joue un morceau : scripts/essai-son.mjs
    #[test]
    #[ignore]
    fn avec_un_vrai_morceau() {
        let attendre = |quoi: &str, f: &dyn Fn(&Value) -> bool| {
            for _ in 0..50 {
                let m = lire().0;
                if f(&m) {
                    return m;
                }
                std::thread::sleep(std::time::Duration::from_millis(200));
            }
            panic!("{quoi} : {}", lire().0);
        };
        let m = attendre("morceau en cours", &|m| m["lecture"] == true && m["titre"] == "Morceau d'essai");
        println!("musique : {m}");
        assert_eq!(m["duree"], 60);
        let maintenant = noyau::appareils::maintenant() as i64 * 1000;
        assert!((m["depuis"].as_i64().unwrap() - maintenant).abs() < 120_000, "heure de la place : {m}");
        commander(Musique::Pause).unwrap();
        attendre("pause", &|m| m["lecture"] == false);
        commander(Musique::Pause).unwrap();
        attendre("reprise", &|m| m["lecture"] == true);
        commander(Musique::Suivant).unwrap();
        attendre("suivant", &|m| m["titre"] == "Morceau suivant");
        if m["deplacer"] == true {
            avancer(30).unwrap();
            attendre("déplacement", &|m| m["position"].as_f64().is_some_and(|p| (29.0..40.0).contains(&p)));
        }
        fermer();
    }
}
