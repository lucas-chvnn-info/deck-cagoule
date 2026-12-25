// Cœur de Deck Cagoule, sans rien de Windows : il tourne et se teste partout.

pub mod actions;
pub mod appareils;
pub mod etat;
pub mod pont;
pub mod reseau;
pub mod serveur;

/// `n` octets au hasard, en hexadécimal
pub fn hasard(n: usize) -> String {
    let mut o = vec![0u8; n];
    getrandom::fill(&mut o).expect("hasard du système");
    o.iter().map(|b| format!("{b:02x}")).collect()
}

/// Image SVG d'un QR code
pub fn qr(texte: &str) -> Result<String, String> {
    use qrcode::render::svg;
    let q = qrcode::QrCode::with_error_correction_level(texte, qrcode::EcLevel::M).map_err(|e| e.to_string())?;
    Ok(q.render::<svg::Color>().min_dimensions(240, 240).quiet_zone(true).dark_color(svg::Color("#101113")).light_color(svg::Color("#ffffff")).build())
}
