// Mises à jour automatiques depuis les versions publiées sur GitHub.
// Vérification 2 min après le démarrage puis toutes les 6 h ; jamais pendant un jeu ni quand un téléphone regarde.

use crate::Appli;
use serde::Serialize;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::UpdaterExt;

#[derive(Serialize)]
pub struct InfoMaj {
    actuelle: String,
    disponible: Option<String>,
}

fn message(e: tauri_plugin_updater::Error) -> String {
    match e {
        tauri_plugin_updater::Error::ReleaseNotFound => "Impossible de lire les versions en ligne.".into(),
        tauri_plugin_updater::Error::Reqwest(_) => "Pas de connexion à GitHub : vérifie ta connexion Internet.".into(),
        autre => format!("Recherche de mise à jour impossible : {autre}"),
    }
}

pub async fn verifier(app: &AppHandle) -> Result<InfoMaj, String> {
    let maj = app.updater().map_err(|e| e.to_string())?.check().await.map_err(message)?;
    Ok(InfoMaj { actuelle: app.package_info().version.to_string(), disponible: maj.map(|m| m.version) })
}

pub async fn installer(app: &AppHandle) -> Result<bool, String> {
    let Some(maj) = app.updater().map_err(|e| e.to_string())?.check().await.map_err(message)? else { return Ok(false) };
    maj.download_and_install(|_, _| {}, || {}).await.map_err(message)?;
    app.restart();
}

pub fn lancer(app: AppHandle) {
    let _ = std::thread::Builder::new().name("mises-a-jour".into()).spawn(move || {
        std::thread::sleep(Duration::from_secs(120));
        loop {
            let a = app.state::<Arc<Appli>>().inner().clone();
            let libre = a.stock.donnees.lock().unwrap().maj_auto && a.etat.telephones() == 0 && crate::jeux::lire().is_null();
            if libre {
                let _ = tauri::async_runtime::block_on(installer(&app));
            }
            std::thread::sleep(Duration::from_secs(if libre { 6 * 3600 } else { 900 }));
        }
    });
}
