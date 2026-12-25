// Le réseau de la maison, et rien d'autre.

use std::net::{IpAddr, Ipv4Addr, UdpSocket};

/// Adresse privée (ou ce PC lui-même) : internet est toujours refusé
pub fn maison(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => ip.is_private() || ip.is_loopback() || ip.is_link_local(),
        // Un IPv4 écrit en IPv6
        IpAddr::V6(ip) => ip.to_ipv4_mapped().is_some_and(|ip| maison(ip.into())),
    }
}

/// Adresse de ce PC sur le réseau de la maison. Aucun paquet n'est envoyé.
pub fn adresse_locale() -> Option<Ipv4Addr> {
    let s = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    s.connect((Ipv4Addr::new(1, 1, 1, 1), 443)).ok()?;
    match s.local_addr().ok()?.ip() {
        IpAddr::V4(ip) if maison(ip.into()) && !ip.is_loopback() => Some(ip),
        _ => None,
    }
}

/// Nom du PC sur le réseau (« mon-pc.local ») : il reste le même quand la box change l'adresse
pub fn nom_local(nom: &str) -> Option<String> {
    let n = nom.trim().to_ascii_lowercase();
    let bon = !n.is_empty() && n.len() <= 63 && n.bytes().all(|o| o.is_ascii_alphanumeric() || o == b'-');
    bon.then(|| format!("{n}.local"))
}

/// En-tête Host accepté : une adresse privée ou le nom de ce PC, avec le bon port. Un site web qui ferait pointer son
/// nom vers ce PC (« DNS rebinding ») est donc refusé.
pub fn hote_permis(hote: &str, port: u16, nom: Option<&str>) -> bool {
    let Some(h) = hote.strip_suffix(&format!(":{port}")) else { return false };
    h.parse::<Ipv4Addr>().is_ok_and(|ip| maison(ip.into())) || nom.is_some_and(|n| h.eq_ignore_ascii_case(n))
}

/// En-tête Origin accepté : seulement la page de ce PC
pub fn origine_permise(origine: &str, port: u16, nom: Option<&str>) -> bool {
    origine.strip_prefix("http://").is_some_and(|h| hote_permis(h, port, nom))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seulement_la_maison() {
        let m = |t: &str| maison(t.parse().unwrap());
        assert!(m("192.168.0.20") && m("10.0.0.4") && m("172.20.1.1") && m("127.0.0.1") && m("::ffff:192.168.0.20"));
        assert!(!m("8.8.8.8") && !m("172.32.0.1") && !m("2001:db8::1") && !m("::ffff:8.8.8.8"));
    }

    #[test]
    fn hotes_et_origines() {
        let nom = nom_local("PC-de-Test").unwrap();
        let h = |t: &str| hote_permis(t, 47800, Some(&nom));
        assert!(h("192.168.0.20:47800") && h("pc-de-test.local:47800") && h("PC-DE-TEST.local:47800"));
        for refus in ["192.168.0.20", "192.168.0.20:80", "mechant.example:47800", "8.8.8.8:47800", "pc-de-test.local.mechant.example:47800", ""] {
            assert!(!h(refus), "{refus}");
        }
        let o = |t: &str| origine_permise(t, 47800, Some(&nom));
        assert!(o("http://192.168.0.20:47800") && !o("https://192.168.0.20:47800") && !o("null") && !o("http://mechant.example"));
        assert!(nom_local("a b").is_none() && nom_local("").is_none());
    }
}
