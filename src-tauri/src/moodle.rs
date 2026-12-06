//! Moodle-Anbindung des Desktops (Phase 1: "Aus Moodle holen").
//!
//! Eigener Befehl statt `execute_ai_proxy_command`: Der Schluessel, der hier mitgeht, darf
//! Testversuche lesen und Punkte eintragen. Deshalb gilt hier, anders als beim Anbieter-Proxy:
//! - Zertifikate werden geprueft (kein `danger_accept_invalid_certs`).
//! - Nur `https`, ausser auf dem eigenen Rechner.
//! - Nur POST an `<Basis>/webservice/rest/server.php`, nur die Funktionen des Dienstes "Koreki".
//! - Keine Weiterleitungen: Sonst koennte ein umgeleiteter Aufruf den Schluessel an eine andere
//!   Adresse tragen.
//!
//! Dieselbe Adressregel steht in `src/lib/moodle/moodle-adresse.ts`.

use std::collections::HashMap;
use std::time::Duration;

const FUNKTIONEN: [&str; 4] = [
    "core_webservice_get_site_info",
    "local_koreki_list_quizzes",
    "local_koreki_get_attempts",
    "local_koreki_grade",
];

/// Felder, die der Befehl selbst setzt und die kein Parameter ueberschreiben darf.
const EIGENE_FELDER: [&str; 3] = ["wstoken", "wsfunction", "moodlewsrestformat"];

fn ist_lokal(host: Option<&str>) -> bool {
    matches!(host, Some("localhost") | Some("127.0.0.1") | Some("[::1]") | Some("::1"))
}

/// Baut aus der Basisadresse den REST-Endpunkt. Fehler beginnen mit "adresse:".
pub fn endpunkt(basis_url: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(basis_url).map_err(|_| "adresse: Das ist keine gueltige Adresse.".to_string())?;
    match url.scheme() {
        "https" => {}
        "http" if ist_lokal(url.host_str()) => {}
        _ => return Err("adresse: Moodle muss ueber https:// erreichbar sein.".into()),
    }
    if !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() {
        return Err("adresse: Die Adresse darf nur aus Server und Pfad bestehen.".into());
    }
    let mut ziel = url.clone();
    ziel.set_path(&format!("{}/webservice/rest/server.php", url.path().trim_end_matches('/')));
    Ok(ziel)
}

#[tauri::command]
pub async fn moodle_request(
    basis_url: String,
    schluessel: String,
    funktion: String,
    parameter: HashMap<String, String>,
) -> Result<String, String> {
    if !FUNKTIONEN.contains(&funktion.as_str()) {
        return Err(format!("Unbekannte Moodle-Funktion: {}", funktion));
    }
    let ziel = endpunkt(&basis_url)?;

    let mut felder: Vec<(String, String)> = parameter
        .into_iter()
        .filter(|(name, _)| !EIGENE_FELDER.contains(&name.as_str()))
        .collect();
    felder.push(("wstoken".into(), schluessel));
    felder.push(("wsfunction".into(), funktion));
    felder.push(("moodlewsrestformat".into(), "json".into()));

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| format!("netz: {}", e))?;

    let antwort = client.post(ziel).form(&felder).send().await.map_err(|e| format!("netz: {}", e))?;
    if !antwort.status().is_success() {
        return Err(format!("http: {}", antwort.status()));
    }
    antwort.text().await.map_err(|e| format!("netz: {}", e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn https_mit_pfad_wird_zum_endpunkt() {
        let url = endpunkt("https://schule.example/moodle/").unwrap();
        assert_eq!(url.as_str(), "https://schule.example/moodle/webservice/rest/server.php");
    }

    #[test]
    fn http_nur_auf_dem_eigenen_rechner() {
        assert!(endpunkt("http://127.0.0.1:8642").is_ok());
        assert!(endpunkt("http://localhost").is_ok());
        assert!(endpunkt("http://[::1]:8080").is_ok());
        assert!(endpunkt("http://schule.example").unwrap_err().starts_with("adresse:"));
    }

    #[test]
    fn keine_zugangsdaten_keine_abfrage() {
        assert!(endpunkt("https://nutzer:pw@schule.example").is_err());
        assert!(endpunkt("https://schule.example/?x=1").is_err());
        assert!(endpunkt("ftp://schule.example").is_err());
    }

    #[tokio::test]
    async fn fremde_funktion_wird_abgelehnt() {
        let antwort = moodle_request("https://schule.example".into(), "x".into(), "core_user_get_users".into(), HashMap::new()).await;
        assert!(antwort.unwrap_err().starts_with("Unbekannte Moodle-Funktion"));
    }
}
