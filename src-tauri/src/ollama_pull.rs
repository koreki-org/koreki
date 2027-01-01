//! Modelle ueber Ollama laden (`POST /api/pull`).
//!
//! Reicht jede Zeile des Fortschritts als Ereignis `ollama-pull` an die Oberflaeche. Gelesen
//! und uebersetzt wird sie dort (`src/lib/ai/ollama-laden.ts`), wie im Browser auch.
//! Es laeuft hoechstens ein Download; das stellt die Oberflaeche sicher.

use futures_util::StreamExt;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Emitter;

static ANHALTEN: AtomicBool = AtomicBool::new(false);

/// Nimmt alle vollstaendigen Zeilen aus dem Puffer; ein angefangener Rest bleibt liegen.
fn ganze_zeilen(puffer: &mut Vec<u8>) -> Vec<String> {
    let mut zeilen = Vec::new();
    while let Some(ende) = puffer.iter().position(|&b| b == b'\n') {
        let zeile: Vec<u8> = puffer.drain(..=ende).collect();
        let zeile = String::from_utf8_lossy(&zeile).trim().to_string();
        if !zeile.is_empty() {
            zeilen.push(zeile);
        }
    }
    zeilen
}

async fn sende(ziel: &str, rumpf: &serde_json::Value, unsicher: bool) -> Result<reqwest::Response, String> {
    reqwest::Client::builder()
        .danger_accept_invalid_certs(unsicher)
        .build()
        .map_err(|e| e.to_string())?
        .post(ziel)
        .json(rumpf)
        .send()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn pull_ollama_command(app: tauri::AppHandle, url: String, model: String) -> Result<(), String> {
    ANHALTEN.store(false, Ordering::SeqCst);
    let ziel = format!("{}/api/pull", url.trim_end_matches('/'));
    let rumpf = serde_json::json!({ "model": model, "stream": true });

    // Selbstsignierte Zertifikate gelten hier wie beim Pruefen und Korrigieren (lib.rs).
    let antwort = match sende(&ziel, &rumpf, false).await {
        Err(_) if ziel.starts_with("https") => sende(&ziel, &rumpf, true).await?,
        ergebnis => ergebnis?,
    };
    if !antwort.status().is_success() {
        // Ollama nennt den Grund als `{"error": ...}` — dieselbe Form wie im Strom.
        let _ = app.emit("ollama-pull", antwort.text().await.unwrap_or_default());
        return Err("Ollama hat den Download abgelehnt.".into());
    }

    let mut strom = antwort.bytes_stream();
    let mut puffer = Vec::new();
    while let Some(paket) = strom.next().await {
        // Der Strom wird verworfen, die Verbindung endet — und damit der Download bei Ollama.
        if ANHALTEN.load(Ordering::SeqCst) {
            return Ok(());
        }
        puffer.extend_from_slice(&paket.map_err(|e| e.to_string())?);
        for zeile in ganze_zeilen(&mut puffer) {
            let _ = app.emit("ollama-pull", zeile);
        }
    }
    puffer.push(b'\n');
    for zeile in ganze_zeilen(&mut puffer) {
        let _ = app.emit("ollama-pull", zeile);
    }
    Ok(())
}

#[tauri::command]
pub fn stop_ollama_pull_command() {
    ANHALTEN.store(true, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
    use super::ganze_zeilen;

    #[test]
    fn halbe_zeile_bleibt_im_puffer() {
        let mut puffer = b"{\"a\":1}\n\n{\"b\":2}\n{\"c\"".to_vec();
        assert_eq!(ganze_zeilen(&mut puffer), vec!["{\"a\":1}", "{\"b\":2}"]);
        puffer.extend_from_slice(b":3}\n");
        assert_eq!(ganze_zeilen(&mut puffer), vec!["{\"c\":3}"]);
    }
}
