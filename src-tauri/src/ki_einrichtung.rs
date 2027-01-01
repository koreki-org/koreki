//! Die KI auf diesem Rechner einrichten: Was kann er, und Ollama holen, pruefen, installieren.
//!
//! Installiert wird nur, was Ollama Inc. signiert hat, und nur mit dessen eigenem Fenster.
//! Ein vorhandenes Ollama wird gestartet, nie veraendert. Ausserhalb von Windows gibt es nur
//! den Befund; dort zeigt die Oberflaeche den Befehl (Ollama braucht dort Administratorrechte).

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};

const INSTALLER: &str = "https://ollama.com/download/OllamaSetup.exe";
static ANHALTEN: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Default, Debug)]
pub struct RechnerBefund {
    plattform: &'static str,
    /// Eigener Speicher der groessten Grafikkarte von NVIDIA oder AMD, in GiB. 0: keine da.
    /// Fehlt der Wert, liess es sich nicht feststellen.
    grafik_gib: Option<f64>,
    frei_bytes: Option<u64>,
    ollama_installiert: bool,
}

#[derive(Serialize, Clone)]
struct HolStand {
    geladen: u64,
    gesamt: u64,
}

fn ordner(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let ordner = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("ki-einrichtung");
    std::fs::create_dir_all(&ordner).map_err(|e| e.to_string())?;
    Ok(ordner)
}

#[tauri::command]
pub async fn rechner_befund_command() -> RechnerBefund {
    tauri::async_runtime::spawn_blocking(system::befund).await.unwrap_or_default()
}

/// Holt das Installationsprogramm. Ein abgebrochener Download geht an derselben Stelle weiter;
/// ob das Ergebnis heil ist, entscheidet danach die Signatur.
#[tauri::command]
pub async fn ollama_holen_command(app: tauri::AppHandle) -> Result<bool, String> {
    ANHALTEN.store(false, Ordering::SeqCst);
    hole(&ordner(&app)?, |stand| {
        let _ = app.emit("ollama-holen", stand);
    })
    .await
}

/// `false`: angehalten, der angefangene Teil bleibt liegen.
async fn hole(ordner: &Path, melde: impl Fn(HolStand)) -> Result<bool, String> {
    let fertig = ordner.join("OllamaSetup.exe");
    if fertig.exists() {
        return Ok(true);
    }
    let teil = ordner.join("OllamaSetup.part");
    let vorhanden = std::fs::metadata(&teil).map(|m| m.len()).unwrap_or(0);

    let mut anfrage = reqwest::Client::new().get(INSTALLER);
    if vorhanden > 0 {
        anfrage = anfrage.header("Range", format!("bytes={vorhanden}-"));
    }
    let antwort = anfrage.send().await.map_err(|e| e.to_string())?;
    if antwort.status().as_u16() == 416 {
        // Der Rest passt nicht mehr zur Datei im Netz: beim naechsten Versuch von vorn.
        let _ = std::fs::remove_file(&teil);
        return Err("Der angefangene Download passt nicht mehr.".into());
    }
    if !antwort.status().is_success() {
        return Err(format!("Download abgelehnt ({})", antwort.status()));
    }
    let weiter = antwort.status().as_u16() == 206;
    let mut geladen = if weiter { vorhanden } else { 0 };
    let gesamt = geladen + antwort.content_length().unwrap_or(0);
    let mut datei = std::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(weiter)
        .truncate(!weiter)
        .open(&teil)
        .map_err(|e| e.to_string())?;

    let mut strom = antwort.bytes_stream();
    let mut gemeldet = 0;
    while let Some(paket) = strom.next().await {
        if ANHALTEN.load(Ordering::SeqCst) {
            return Ok(false);
        }
        let paket = paket.map_err(|e| e.to_string())?;
        datei.write_all(&paket).map_err(|e| e.to_string())?;
        geladen += paket.len() as u64;
        if geladen - gemeldet > 10_000_000 || geladen == gesamt {
            gemeldet = geladen;
            melde(HolStand { geladen, gesamt });
        }
    }
    drop(datei);
    if gesamt > 0 && geladen < gesamt {
        return Err("Die Verbindung ist abgebrochen.".into());
    }
    std::fs::rename(&teil, &fertig).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
pub fn ollama_holen_anhalten_command() {
    ANHALTEN.store(true, Ordering::SeqCst);
}

/// Prueft die Signatur, oeffnet Ollamas eigenes Fenster und wartet, bis es zu ist.
#[tauri::command]
pub async fn ollama_installieren_command(app: tauri::AppHandle) -> Result<(), String> {
    let setup = ordner(&app)?.join("OllamaSetup.exe");
    tauri::async_runtime::spawn_blocking(move || installiere(&setup)).await.map_err(|e| e.to_string())?
}

fn installiere(setup: &Path) -> Result<(), String> {
    if !system::ist_von_ollama(setup) {
        let _ = std::fs::remove_file(setup);
        return Err("signatur".into());
    }
    let ende = std::process::Command::new(setup).status().map_err(|e| e.to_string())?;
    if !ende.success() {
        // Die Datei bleibt liegen: Der naechste Versuch beginnt gleich mit dem Fenster.
        return Err("abgebrochen".into());
    }
    let _ = std::fs::remove_file(setup);
    Ok(())
}

/// Startet ein installiertes Ollama. `false`: Es ist keines da.
#[tauri::command]
pub fn ollama_starten_command() -> Result<bool, String> {
    let Some(programm) = system::ollama_programm() else { return Ok(false) };
    std::process::Command::new(programm).spawn().map_err(|e| e.to_string())?;
    Ok(true)
}

#[derive(Deserialize)]
struct Belegung {
    #[serde(default)]
    models: Vec<GeladenesModell>,
}

#[derive(Deserialize)]
struct GeladenesModell {
    #[serde(default)]
    name: String,
    #[serde(default)]
    size: u64,
    #[serde(default)]
    size_vram: u64,
}

/// Liegt das gerade geladene Modell ganz auf der Grafikkarte? `None`: nicht geladen.
fn ganz_auf_der_karte(belegung: &Belegung, modell: &str) -> Option<bool> {
    belegung.models.iter().find(|m| m.name == modell).map(|m| m.size_vram >= m.size)
}

#[tauri::command]
pub async fn ollama_passt_command(url: String, model: String) -> Result<Option<bool>, String> {
    let (antwort, _) = crate::fetch_with_ssl_failover(&format!("{}/api/ps", url.trim_end_matches('/'))).await?;
    let belegung: Belegung = antwort.json().await.map_err(|e| e.to_string())?;
    Ok(ganz_auf_der_karte(&belegung, &model))
}

#[cfg(not(windows))]
mod system {
    use super::RechnerBefund;
    use std::path::{Path, PathBuf};

    pub fn befund() -> RechnerBefund {
        RechnerBefund { plattform: std::env::consts::OS, ..Default::default() }
    }
    pub fn ollama_programm() -> Option<PathBuf> {
        None
    }
    pub fn ist_von_ollama(_: &Path) -> bool {
        false
    }
}

#[cfg(windows)]
mod system {
    use super::RechnerBefund;
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1};
    use windows::Win32::Security::Cryptography::{szOID_ORGANIZATION_NAME, CertGetNameStringW, CERT_NAME_ATTR_TYPE};
    use windows::Win32::Security::WinTrust::*;
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    const NVIDIA: u32 = 0x10DE;
    const AMD: u32 = 0x1002;
    const HERAUSGEBER: &str = "Ollama Inc.";

    pub fn befund() -> RechnerBefund {
        RechnerBefund {
            plattform: "windows",
            grafik_gib: grafikspeicher(),
            frei_bytes: freier_platz(),
            ollama_installiert: ollama_programm().is_some(),
        }
    }

    pub fn ollama_programm() -> Option<PathBuf> {
        let pfad = PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("Programs\\Ollama\\ollama app.exe");
        pfad.exists().then_some(pfad)
    }

    /// Nur Karten, auf denen Ollama rechnet. Eine Grafik im Prozessor leiht sich den
    /// Arbeitsspeicher und zaehlt deshalb nicht.
    fn grafikspeicher() -> Option<f64> {
        let fabrik: IDXGIFactory1 = unsafe { CreateDXGIFactory1() }.ok()?;
        let mut groesste = 0usize;
        for nummer in 0.. {
            let Ok(karte) = (unsafe { fabrik.EnumAdapters1(nummer) }) else { break };
            let Ok(angaben) = (unsafe { karte.GetDesc1() }) else { continue };
            if angaben.VendorId == NVIDIA || angaben.VendorId == AMD {
                groesste = groesste.max(angaben.DedicatedVideoMemory);
            }
        }
        Some(groesste as f64 / 1_073_741_824.0)
    }

    /// Dort, wo Ollama die Modelle ablegt.
    fn freier_platz() -> Option<u64> {
        let ziel = std::env::var_os("OLLAMA_MODELS")
            .map(PathBuf::from)
            .filter(|p| p.exists())
            .or_else(|| std::env::var_os("USERPROFILE").map(PathBuf::from))?;
        let mut frei = 0u64;
        unsafe { GetDiskFreeSpaceExW(&HSTRING::from(ziel.as_os_str()), Some(&mut frei), None, None) }.ok()?;
        Some(frei)
    }

    /// Gueltige Signatur UND Ollama als Herausgeber. Eine gueltige Signatur allein hat
    /// auch jedes andere signierte Programm.
    pub fn ist_von_ollama(datei: &Path) -> bool {
        herausgeber(datei).as_deref() == Some(HERAUSGEBER)
    }

    pub(super) fn herausgeber(datei: &Path) -> Option<String> {
        let pfad: Vec<u16> = datei.as_os_str().encode_wide().chain(Some(0)).collect();
        let mut angabe = WINTRUST_FILE_INFO {
            cbStruct: std::mem::size_of::<WINTRUST_FILE_INFO>() as u32,
            pcwszFilePath: PCWSTR(pfad.as_ptr()),
            ..Default::default()
        };
        let mut daten = WINTRUST_DATA {
            cbStruct: std::mem::size_of::<WINTRUST_DATA>() as u32,
            dwUIChoice: WTD_UI_NONE,
            fdwRevocationChecks: WTD_REVOKE_NONE,
            dwUnionChoice: WTD_CHOICE_FILE,
            Anonymous: WINTRUST_DATA_0 { pFile: &mut angabe },
            dwStateAction: WTD_STATEACTION_VERIFY,
            ..Default::default()
        };
        let mut aktion = WINTRUST_ACTION_GENERIC_VERIFY_V2;
        // SAFETY: `pfad`, `angabe` und `daten` leben bis nach dem Schliessen; die Zeiger aus
        // dem Zustand werden nur dazwischen gelesen und vorher auf null geprueft.
        unsafe {
            let ergebnis = WinVerifyTrust(HWND::default(), &mut aktion, &mut daten as *mut _ as *mut c_void);
            let name = if ergebnis == 0 { name_des_unterzeichners(&daten) } else { None };
            daten.dwStateAction = WTD_STATEACTION_CLOSE;
            WinVerifyTrust(HWND::default(), &mut aktion, &mut daten as *mut _ as *mut c_void);
            name
        }
    }

    unsafe fn name_des_unterzeichners(daten: &WINTRUST_DATA) -> Option<String> {
        let anbieter = WTHelperProvDataFromStateData(daten.hWVTStateData);
        if anbieter.is_null() {
            return None;
        }
        let unterzeichner = WTHelperGetProvSignerFromChain(anbieter, 0, false, 0);
        if unterzeichner.is_null() || (*unterzeichner).csCertChain == 0 || (*unterzeichner).pasCertChain.is_null() {
            return None;
        }
        let zertifikat = (*(*unterzeichner).pasCertChain).pCert;
        if zertifikat.is_null() {
            return None;
        }
        let mut name = [0u16; 256];
        let laenge = CertGetNameStringW(
            zertifikat,
            CERT_NAME_ATTR_TYPE,
            0,
            Some(szOID_ORGANIZATION_NAME.0 as *const c_void),
            Some(&mut name),
        ) as usize;
        (laenge > 1).then(|| String::from_utf16_lossy(&name[..laenge - 1]))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nur_das_gemeinte_modell_zaehlt() {
        let belegung: Belegung = serde_json::from_str(
            r#"{"models":[{"name":"a","size":10,"size_vram":10},{"name":"b","size":10,"size_vram":4}]}"#,
        )
        .unwrap();
        assert_eq!(ganz_auf_der_karte(&belegung, "a"), Some(true));
        assert_eq!(ganz_auf_der_karte(&belegung, "b"), Some(false));
        assert_eq!(ganz_auf_der_karte(&belegung, "c"), None);
    }

    #[cfg(windows)]
    #[test]
    fn unsigniertes_wird_nicht_ausgefuehrt_und_entfernt() {
        let datei = std::env::temp_dir().join("koreki-unsigniert.exe");
        std::fs::copy(std::env::current_exe().unwrap(), &datei).unwrap();
        assert_eq!(installiere(&datei), Err("signatur".to_string()));
        assert!(!datei.exists());
    }

    /// Gueltig signiert, aber von jemand anderem.
    #[cfg(windows)]
    #[test]
    fn fremde_signatur_reicht_nicht() {
        let edge = Path::new("C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe");
        if edge.exists() {
            assert_eq!(system::herausgeber(edge).as_deref(), Some("Microsoft Corporation"));
            assert!(!system::ist_von_ollama(edge));
        }
    }

    /// Laedt das echte Installationsprogramm (gut 2 GB), haelt einmal an und prueft die
    /// Signatur. Installiert nichts. `cargo test echter_download -- --ignored --nocapture`
    #[cfg(windows)]
    #[tokio::test]
    #[ignore]
    async fn echter_download_mit_pause_ist_von_ollama() {
        let ordner = std::env::temp_dir().join("koreki-echter-download");
        let _ = std::fs::remove_dir_all(&ordner);
        std::fs::create_dir_all(&ordner).unwrap();

        ANHALTEN.store(false, Ordering::SeqCst);
        let fertig = hole(&ordner, |stand| {
            if stand.geladen > 300_000_000 {
                ANHALTEN.store(true, Ordering::SeqCst);
            }
        })
        .await;
        let teil = std::fs::metadata(ordner.join("OllamaSetup.part")).map(|m| m.len()).unwrap_or(0);
        println!("angehalten bei {teil} Bytes");
        assert_eq!(fertig, Ok(false));

        ANHALTEN.store(false, Ordering::SeqCst);
        let erster = std::sync::Mutex::new(None);
        let fertig = hole(&ordner, |stand| {
            erster.lock().unwrap().get_or_insert(stand.geladen);
        })
        .await;
        let setup = ordner.join("OllamaSetup.exe");
        println!("weiter ab {:?}, am Ende {:?} Bytes", erster.lock().unwrap(), std::fs::metadata(&setup).map(|m| m.len()));
        let herausgeber = system::herausgeber(&setup);
        println!("Herausgeber: {herausgeber:?}");
        let _ = std::fs::remove_dir_all(&ordner);

        assert_eq!(fertig, Ok(true));
        assert!(erster.lock().unwrap().unwrap() > teil);
        assert_eq!(herausgeber.as_deref(), Some("Ollama Inc."));
    }

    #[cfg(windows)]
    #[test]
    fn befund_dieses_rechners() {
        let befund = system::befund();
        println!("{befund:?}");
        assert!(befund.frei_bytes.unwrap_or(0) > 0);
        if let Some(programm) = system::ollama_programm() {
            assert!(system::ist_von_ollama(&programm));
        }
    }
}
