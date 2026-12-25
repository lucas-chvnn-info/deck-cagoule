// Ce que voit le téléphone, rangé par sections (son, musique, jeu, tableau…). Chaque section garde le numéro de sa
// dernière modification : un téléphone ne reçoit que ce qui a changé depuis son dernier message.

use serde_json::Value;
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering::SeqCst};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

#[derive(Default)]
struct Dedans {
    numero: u64,
    sections: BTreeMap<&'static str, (u64, Value)>,
}

#[derive(Default)]
pub struct Etat {
    dedans: Mutex<Dedans>,
    change: Condvar,
    telephones: AtomicUsize,
}

impl Etat {
    /// Range une section ; rien ne part si elle est identique
    pub fn poser(&self, section: &'static str, valeur: Value) {
        let mut d = self.dedans.lock().unwrap();
        if d.sections.get(section).is_some_and(|(_, v)| *v == valeur) {
            return;
        }
        d.numero += 1;
        let n = d.numero;
        d.sections.insert(section, (n, valeur));
        self.change.notify_all();
    }

    pub fn lire(&self, section: &str) -> Value {
        self.dedans.lock().unwrap().sections.get(section).map_or(Value::Null, |(_, v)| v.clone())
    }

    /// Attend du nouveau depuis `vu` ; None si rien n'a bougé pendant `attente`
    pub fn nouveau(&self, vu: u64, attente: Duration) -> Option<(u64, Value)> {
        let fin = Instant::now() + attente;
        let mut d = self.dedans.lock().unwrap();
        while d.numero <= vu {
            let reste = fin.checked_duration_since(Instant::now())?;
            d = self.change.wait_timeout(d, reste).unwrap().0;
        }
        let m = d.sections.iter().filter(|(_, (n, _))| *n > vu).map(|(k, (_, v))| (k.to_string(), v.clone())).collect();
        Some((d.numero, Value::Object(m)))
    }

    /// Réveille tous les téléphones (app qui se ferme, téléphone oublié)
    pub fn reveiller(&self) {
        self.dedans.lock().unwrap().numero += 1;
        self.change.notify_all();
    }

    /// Téléphones qui regardent en ce moment : sans eux, rien n'est mesuré
    pub fn telephones(&self) -> usize {
        self.telephones.load(SeqCst)
    }

    /// Un téléphone regarde tant que ce jeton existe
    pub fn regarder(&self) -> Regard<'_> {
        self.telephones.fetch_add(1, SeqCst);
        Regard(self)
    }
}

pub struct Regard<'a>(&'a Etat);

impl Drop for Regard<'_> {
    fn drop(&mut self) {
        self.0.telephones.fetch_sub(1, SeqCst);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn seulement_ce_qui_change() {
        let e = Etat::default();
        e.poser("son", json!({ "volume": 50 }));
        e.poser("jeu", json!(null));
        let (n, v) = e.nouveau(0, Duration::ZERO).unwrap();
        assert_eq!(v, json!({ "son": { "volume": 50 }, "jeu": null }));
        assert!(e.nouveau(n, Duration::from_millis(20)).is_none());
        e.poser("son", json!({ "volume": 50 }));
        assert!(e.nouveau(n, Duration::ZERO).is_none(), "identique : rien à envoyer");
        e.poser("son", json!({ "volume": 60 }));
        assert_eq!(e.nouveau(n, Duration::ZERO).unwrap().1, json!({ "son": { "volume": 60 } }));
    }

    #[test]
    fn compte_les_telephones() {
        let e = Etat::default();
        let a = e.regarder();
        assert_eq!(e.telephones(), 1);
        drop(a);
        assert_eq!(e.telephones(), 0);
    }
}
