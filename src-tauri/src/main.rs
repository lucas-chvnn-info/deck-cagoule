// Deck Cagoule : le téléphone devient un deuxième écran de jeu (tracker, clips, micro, volumes, musique, lumières).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod automatique;
mod boutons;
mod capteurs;
mod config;
mod demarrage;
mod diagnostic;
mod fenetres;
mod http;
mod jeux;
mod lumieres;
mod maj;
mod materiel;
mod musique;
mod parefeu;
mod ping;
mod secours;
mod son;

use config::{Bouton, Stockage};
use noyau::{appareils::Appareils, etat::Etat, pont::Pont, reseau, serveur};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, RunEvent, State};

type Res<T> = Result<T, String>;

pub struct Appli {
    pub stock: Stockage,
    pub etat: Arc<Etat>,
    pub appareils: Arc<Mutex<Appareils>>,
    pub pont: Arc<Pont>,
    serveur: Mutex<Option<serveur::Serveur>>,
    /// Pourquoi le serveur n'a pas démarré
    panne: Mutex<Option<String>>,
    nom: Option<String>,
    /// Une action vient d'être faite : le téléphone doit voir le résultat tout de suite
    presse: (Mutex<bool>, Condvar),
    lumieres_a_relire: AtomicBool,
}

impl Appli {
    pub fn relire_vite(&self) {
        *self.presse.0.lock().unwrap() = true;
        self.presse.1.notify_all();
    }

    pub fn relire_lumieres(&self) {
        self.lumieres_a_relire.store(true, SeqCst);
    }

    /// Attend au plus `d`, moins si une action arrive
    fn patienter(&self, d: Duration) {
        let g = self.presse.0.lock().unwrap();
        let (mut g, _) = self.presse.1.wait_timeout_while(g, d, |p| !*p).unwrap();
        *g = false;
    }

    fn poser_boutons(&self) {
        let l: Vec<Value> = self.stock.donnees.lock().unwrap().boutons.iter().map(Bouton::public).collect();
        self.etat.poser("boutons", json!(l));
    }

    fn garder_telephones(&self) {
        let l = self.appareils.lock().unwrap().liste.clone();
        self.stock.donnees.lock().unwrap().telephones = l;
        self.stock.sauver();
    }

    fn port(&self) -> Option<u16> {
        self.serveur.lock().unwrap().as_ref().map(|s| s.port)
    }
}

/// Mesure le PC tant qu'un téléphone regarde ; sinon ce fil dort et tout est refermé.
fn suivre(a: Arc<Appli>) {
    let b = a.clone();
    // À part : une application ou une maison qui répond mal ne doit pas geler les volumes
    let _ = std::thread::Builder::new().name("musique".into()).spawn(move || {
        let mut ouvert = false;
        loop {
            if b.etat.telephones() == 0 {
                if std::mem::take(&mut ouvert) {
                    musique::fermer();
                }
                std::thread::sleep(Duration::from_millis(600));
                continue;
            }
            ouvert = true;
            let (m, p) = musique::lire();
            b.etat.poser("musique", m);
            b.etat.poser("pochette", p);
            std::thread::sleep(Duration::from_millis(700));
        }
    });
    let b = a.clone();
    let _ = std::thread::Builder::new().name("lumieres".into()).spawn(move || {
        let mut lu: Option<Instant> = None;
        loop {
            std::thread::sleep(Duration::from_millis(400));
            if b.etat.telephones() == 0 {
                lu = None;
                continue;
            }
            if !b.lumieres_a_relire.swap(false, SeqCst) && lu.is_some_and(|t| t.elapsed() < Duration::from_secs(8)) {
                continue;
            }
            lu = Some(Instant::now());
            let (base, l) = {
                let d = b.stock.donnees.lock().unwrap();
                (d.maison.clone(), d.boutons.iter().filter(|x| x.genre == "lumiere").map(|x| (x.id.clone(), x.cible.clone())).collect::<Vec<_>>())
            };
            if l.is_empty() || base.is_empty() {
                continue;
            }
            let v: serde_json::Map<String, Value> = l.into_iter().filter_map(|(id, e)| Some((id, json!({ "allumee": lumieres::allumee(&base, &e)? })))).collect();
            b.etat.poser("lumieres", Value::Object(v));
        }
    });
    let b = a.clone();
    let _ = std::thread::Builder::new().name("ping".into()).spawn(move || {
        let mut p = ping::Ping::default();
        loop {
            if b.etat.telephones() == 0 {
                p = Default::default();
                std::thread::sleep(Duration::from_millis(600));
                continue;
            }
            b.etat.poser("reseau", p.mesurer());
            std::thread::sleep(Duration::from_secs(2));
        }
    });
    let _ = std::thread::Builder::new().name("mesures".into()).spawn(move || {
        let (mut ouvert, mut tour) = (false, 0u32);
        loop {
            if a.etat.telephones() == 0 {
                if std::mem::take(&mut ouvert) {
                    materiel::fermer();
                    son::oublier();
                    tour = 0;
                }
                std::thread::sleep(Duration::from_millis(600));
                continue;
            }
            ouvert = true;
            a.etat.poser("son", son::lire());
            if tour % 4 == 0 {
                a.etat.poser("materiel", materiel::lire());
                a.etat.poser("jeu", jeux::lire());
            }
            tour = tour.wrapping_add(1);
            a.patienter(Duration::from_millis(500));
        }
    });
}

fn genre(nom: &str) -> &'static str {
    match nom.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "webp" => "image/webp",
        _ => "application/octet-stream",
    }
}

fn ouvrir_serveur(app: &AppHandle, a: &Arc<Appli>) {
    let (app2, b, c) = (app.clone(), a.clone(), a.clone());
    let contenu = serveur::Contenu {
        // Les pages du téléphone sont dans l'app, à côté de celles de la fenêtre
        fichier: Box::new(move |n| app2.asset_resolver().get(n.to_string()).map(|f| (genre(n).to_string(), f.bytes().to_vec()))),
        agir: Box::new(move |x| boutons::agir(&b, x)),
        telephones_changes: Box::new(move || c.garder_telephones()),
    };
    match serveur::Serveur::lancer(serveur::PORT, a.nom.clone(), a.etat.clone(), a.appareils.clone(), contenu) {
        Ok(s) => *a.serveur.lock().unwrap() = Some(s),
        Err(e) => *a.panne.lock().unwrap() = Some(e),
    }
}

// --- Commandes de la fenêtre du PC ---

type A<'a> = State<'a, Arc<Appli>>;

/// Tout ce que montre la fenêtre, relu chaque seconde tant qu'elle est ouverte
#[tauri::command(async)]
fn etat_pc(app: AppHandle, a: A) -> Value {
    let ap = a.appareils.lock().unwrap();
    let invitation = ap.invitation().map(|i| json!({ "code": i.code, "reste_s": i.reste_s }));
    let telephones: Vec<Value> = ap.liste.iter().map(|t| json!({ "id": t.id, "nom": t.nom, "vu": t.vu })).collect();
    drop(ap);
    let ip = reseau::adresse_locale();
    json!({
        "version": app.package_info().version.to_string(),
        "adresse": ip.zip(a.port()).map(|(ip, p)| format!("{ip}:{p}")),
        "panne": *a.panne.lock().unwrap(),
        "invitation": invitation,
        "telephones": telephones,
        "regardent": a.etat.telephones(),
        "r6": !a.etat.lire("r6").is_null(),
    })
}

/// Ouvre une association : code court et QR code
#[tauri::command(async)]
fn associer(a: A) -> Res<Value> {
    let port = a.port().ok_or_else(|| a.panne.lock().unwrap().clone().unwrap_or_else(|| "Le serveur n'a pas démarré.".into()))?;
    let ip = reseau::adresse_locale().ok_or("Ce PC n'est relié à aucun réseau.")?;
    let i = a.appareils.lock().unwrap().inviter();
    Ok(json!({ "code": i.code, "reste_s": i.reste_s, "adresse": format!("{ip}:{port}"), "qr": noyau::qr(&format!("http://{ip}:{port}/#a={}", i.secret))? }))
}

#[tauri::command]
fn associer_fermer(a: A) {
    a.appareils.lock().unwrap().fermer();
}

#[tauri::command(async)]
fn telephone_oublier(a: A, id: String) {
    a.appareils.lock().unwrap().oublier(&id);
    a.garder_telephones();
    a.etat.reveiller();
}

#[tauri::command]
fn boutons_lire(a: A) -> Vec<Bouton> {
    a.stock.donnees.lock().unwrap().boutons.clone()
}

#[tauri::command(async)]
fn boutons_garder(a: A, boutons: Vec<Bouton>) -> Res<()> {
    let ids: std::collections::HashSet<_> = boutons.iter().map(|b| &b.id).collect();
    if boutons.len() > 48 || ids.len() != boutons.len() || !boutons.iter().all(Bouton::valable) {
        return Err("Un bouton n'est pas complet.".into());
    }
    a.stock.donnees.lock().unwrap().boutons = boutons;
    a.stock.sauver();
    a.poser_boutons();
    a.relire_lumieres();
    Ok(())
}

#[tauri::command(async)]
fn programmes() -> Vec<boutons::Programme> {
    boutons::programmes()
}

/// Applications qui jouent du son en ce moment, pour le bouton « Couper une application »
#[tauri::command(async)]
fn applis_du_son() -> Value {
    son::lire()["applis"].clone()
}

#[tauri::command(async)]
fn sorties_du_son() -> Value {
    son::lire()["sorties"].clone()
}

#[tauri::command(async)]
fn maison_lire(a: A) -> Value {
    json!({ "adresse": a.stock.donnees.lock().unwrap().maison })
}

/// Essaie l'adresse et le jeton, puis les garde seulement s'ils marchent. Jeton vide : celui déjà gardé.
#[tauri::command(async)]
fn maison_regler(a: A, adresse: String, jeton: String) -> Res<usize> {
    if adresse.trim().is_empty() {
        lumieres::oublier();
        a.stock.donnees.lock().unwrap().maison.clear();
        a.stock.sauver();
        return Ok(0);
    }
    let base = lumieres::adresse(&adresse).ok_or("Cette adresse n'est pas comprise.")?;
    let j = jeton.trim();
    let ancienne = a.stock.donnees.lock().unwrap().maison.clone();
    // Le jeton gardé ne part jamais vers une autre adresse que la sienne
    if j.is_empty() && base != ancienne {
        return Err("Nouvelle adresse : recolle le jeton.".into());
    }
    let n = lumieres::entites(&base, (!j.is_empty()).then_some(j))?.len();
    if !j.is_empty() && !lumieres::garder_jeton(j) {
        return Err("Windows n'a pas pu garder le jeton.".into());
    }
    a.stock.donnees.lock().unwrap().maison = base;
    a.stock.sauver();
    Ok(n)
}

#[tauri::command(async)]
fn maison_entites(a: A) -> Res<Vec<lumieres::Entite>> {
    let base = a.stock.donnees.lock().unwrap().maison.clone();
    if base.is_empty() {
        return Err("Règle d'abord Home Assistant dans les réglages.".into());
    }
    lumieres::entites(&base, None)
}

#[tauri::command(async)]
fn reglages_lire(a: A) -> Value {
    json!({ "demarrage": demarrage::actif(), "maj_auto": a.stock.donnees.lock().unwrap().maj_auto })
}

#[tauri::command(async)]
fn reglage_garder(a: A, cle: String, actif: bool) -> Res<()> {
    match cle.as_str() {
        "demarrage" => demarrage::regler(actif),
        "maj_auto" => {
            a.stock.donnees.lock().unwrap().maj_auto = actif;
            a.stock.sauver();
            Ok(())
        }
        _ => Err("Réglage inconnu".into()),
    }
}

/// « ok », « bloque » ou « public »
#[tauri::command(async)]
fn parefeu_lire() -> &'static str {
    parefeu::lire()
}

#[tauri::command(async)]
fn parefeu_autoriser() -> Res<()> {
    parefeu::demander()
}

/// Paramètres de Windows, page du réseau : pour passer le Wi-Fi en « réseau privé »
#[tauri::command(async)]
fn ouvrir_reseau() {
    let large = crate::http::large;
    unsafe { windows_sys::Win32::UI::Shell::ShellExecuteW(std::ptr::null_mut(), large("open").as_ptr(), large("ms-settings:network-status").as_ptr(), std::ptr::null(), std::ptr::null(), 1) };
}

#[tauri::command]
async fn maj_verifier(app: AppHandle) -> Res<maj::InfoMaj> {
    maj::verifier(&app).await
}

#[tauri::command]
async fn maj_installer(app: AppHandle) -> Res<bool> {
    maj::installer(&app).await
}

fn main() {
    // Relancée en administrateur pour poser la règle du pare-feu, et rien d'autre
    if std::env::args().nth(1).as_deref() == Some(parefeu::DEMANDE) {
        std::process::exit(parefeu::autoriser().is_err() as i32);
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _dossier| fenetres::ouvrir(app)))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let dossier = app.path().app_data_dir()?;
            let stock = Stockage::ouvrir(dossier.clone());
            diagnostic::installer(dossier.clone());
            // Lancée avec Windows dès le premier jour : sinon le téléphone ne trouverait personne. Réglable ensuite.
            if !cfg!(debug_assertions) && !std::mem::replace(&mut stock.donnees.lock().unwrap().deja, true) {
                let _ = demarrage::regler(true);
            }
            stock.sauver();
            let etat = Arc::new(Etat::default());
            let r6 = dossier.parent().map(|d| d.join("ch.lucas-chvnn.r6-cagoule").join("pont.json")).unwrap_or_default();
            let telephones = stock.donnees.lock().unwrap().telephones.clone();
            let nom_pc = std::env::var("COMPUTERNAME").unwrap_or_default();
            etat.poser("pc", json!({ "nom": nom_pc, "version": app.package_info().version.to_string() }));
            let a = Arc::new(Appli {
                stock,
                appareils: Arc::new(Mutex::new(Appareils::nouveau(telephones))),
                pont: Pont::nouveau(r6, etat.clone()),
                etat,
                serveur: Mutex::new(None),
                panne: Mutex::new(None),
                nom: reseau::nom_local(&nom_pc),
                presse: Default::default(),
                lumieres_a_relire: AtomicBool::new(false),
            });
            a.poser_boutons();
            a.pont.lancer();
            suivre(a.clone());
            automatique::lancer(a.clone());
            ouvrir_serveur(app.handle(), &a);
            app.manage(a);
            fenetres::creer_icone(app.handle())?;
            if !std::env::args().any(|x| x == "--cache") {
                fenetres::ouvrir(app.handle());
            }
            maj::lancer(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            etat_pc,
            associer,
            associer_fermer,
            telephone_oublier,
            boutons_lire,
            boutons_garder,
            programmes,
            applis_du_son,
            sorties_du_son,
            maison_lire,
            maison_regler,
            maison_entites,
            reglages_lire,
            reglage_garder,
            ouvrir_reseau,
            parefeu_lire,
            parefeu_autoriser,
            maj_verifier,
            maj_installer,
        ])
        .build(tauri::generate_context!())
        .expect("démarrage de Deck Cagoule")
        .run(|_, ev| {
            // Fenêtre fermée : l'app reste près de l'horloge, sans interface en mémoire
            if let RunEvent::ExitRequested { api, code: None, .. } = ev {
                api.prevent_exit();
            }
        });
}
