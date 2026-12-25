// Fenêtre et icône de la zone de notification.
// L'interface n'existe que tant qu'elle est ouverte : la fermer libère toute sa mémoire (WebView2).

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::PageLoadEvent;
use tauri::window::Color;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub fn ouvrir(app: &AppHandle) {
    if let Some(f) = app.get_webview_window("main") {
        let _ = f.unminimize();
        let _ = f.show();
        let _ = f.set_focus();
        return;
    }
    let app2 = app.clone();
    let _ = app.run_on_main_thread(move || {
        let f = WebviewWindowBuilder::new(&app2, "main", WebviewUrl::App("index.html".into()));
        // Dans l'essai de la CI (jamais dans une version publiée), la fenêtre se laisse piloter à distance
        #[cfg(debug_assertions)]
        let f = match std::env::var("DECK_CAGOULE_ESSAI_PORT") {
            Ok(port) => f.additional_browser_args(&format!("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={port}")),
            Err(_) => f,
        };
        // Cachée et sur fond sombre jusqu'au chargement de la page : pas d'éclair blanc
        let _ = f
            .title("Deck Cagoule")
            .theme(Some(tauri::Theme::Dark))
            .inner_size(1040.0, 700.0)
            .min_inner_size(860.0, 580.0)
            .center()
            .visible(false)
            .background_color(Color(21, 22, 24, 255))
            .on_page_load(|f, p| {
                if p.event() == PageLoadEvent::Finished {
                    let _ = f.show();
                    let _ = f.set_focus();
                }
            })
            .build();
    });
}

pub fn creer_icone(app: &AppHandle) -> tauri::Result<()> {
    let ouvrir_ = MenuItem::with_id(app, "ouvrir", "Ouvrir Deck Cagoule", true, None::<&str>)?;
    let quitter = MenuItem::with_id(app, "quitter", "Quitter", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&ouvrir_, &quitter])?;
    let mut icone = TrayIconBuilder::with_id("principale").tooltip("Deck Cagoule").menu(&menu).show_menu_on_left_click(false);
    if let Some(i) = app.default_window_icon() {
        icone = icone.icon(i.clone());
    }
    icone
        .on_menu_event(|app, e| match e.id.as_ref() {
            "ouvrir" => ouvrir(app),
            "quitter" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|t, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                ouvrir(t.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}
