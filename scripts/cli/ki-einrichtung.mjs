/**
 * Die KI-Frage des Installationsassistenten: „Welche KI soll Koreki nutzen?“
 *
 * Gilt fuer Einzelplatz und mehrere Lehrkraefte gleich. Die Regel fuer Ollama auf
 * demselben Rechner (Andreas, 01.01.2027): ein vorhandenes Ollama verwenden, sonst
 * unter Linux einen Container neben Koreki. Ein vorhandenes Ollama wird nie veraendert,
 * auch nicht, wenn Koreki es aus Docker heraus nicht erreicht — vielleicht nutzen es
 * noch andere Programme.
 *
 * WARUM EINE EIGENE DATEI: `index.mjs` laden die Einzeiler-Installer immer frisch von
 * `main`, die Compose-Dateien dagegen kommen aus der freigegebenen Version. Diese Datei
 * laedt der Assistent aus derselben Version wie die Compose-Dateien — so kann er nie
 * etwas eintragen, das sie noch nicht kennen.
 *
 * Alles nach aussen (Tastatur, Ausgabe, Befehle, Netz) kommt ueber `welt` herein;
 * damit laufen die Wege im Test ohne Docker und ohne Ollama.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

/** Dasselbe Modell, das die Einstellungen empfehlen (Waechter: tests/unit/cli/ki-einrichtung-cli.test.ts). */
export const MODELL = { id: 'qwen3.8:27b-mtp-q4_K_M', name: 'Qwen 3.8', gb: 17.7 };

/** Adressen und Modelle wie in `src/lib/ai/anbieter-voreinstellungen.ts` (derselbe Waechter). */
export const ANBIETER = [
  { id: 'deutschlandgpt', name: 'DeutschlandGPT', adresse: 'https://api.deutschlandgpt.de/v2', modell: 'qwen3.8-27b' },
  { id: 'mittwald', name: 'Mittwald', adresse: 'https://llm.aihosting.mittwald.de/v1', modell: 'Qwen3.8-27B-NVFP4' },
  { id: 'mistral', name: 'Mistral' },
];

const DIESER_RECHNER = 'http://127.0.0.1:11434';
/** Dieser Rechner, gesehen aus dem Koreki-Container (`extra_hosts` in den Compose-Dateien). */
const AUS_DEM_CONTAINER = 'http://host.docker.internal:11434';
/** Der Ollama-Dienst aus `docker-compose.ollama.yml`. */
const OLLAMA_CONTAINER = 'http://ollama:11434';
/** Eine Karte mit 24 GB meldet je nach Modell 22,5 bis 24 GiB. */
const GENUG_GRAFIK_MIB = 22 * 1024;
/** Modell, Ollama-Abbild und Koreki selbst. */
const PLATZ_GB = 35;

export const echteWelt = ({ frage, c }) => ({
  frage,
  c,
  plattform: os.platform(),
  sag: (text = '') => console.log(text),
  schreibe: (text) => process.stdout.write(text),
  hole: (url, optionen) => fetch(url, optionen),
  freiGb: (ordner) => {
    try {
      const s = fs.statfsSync(ordner);
      return (s.bavail * s.bsize) / 1e9;
    } catch {
      return null;
    }
  },
  /** `zeigen`: Ausgabe direkt ins Terminal statt als Text zurueck. */
  befehl: (programm, argumente, { zeigen = false, ordner } = {}) => {
    const r = spawnSync(programm, argumente, { cwd: ordner, encoding: 'utf8', stdio: zeigen ? 'inherit' : 'pipe' });
    return { ok: r.status === 0, text: r.stdout || '' };
  },
});

/** Aus „192.168.1.50“ wird „http://192.168.1.50:11434“ — wie auf der Einrichtungsseite der Desktop-App. */
export function vollstaendigeAdresse(eingabe) {
  const roh = eingabe.trim().replace(/\/+$/, '');
  if (!roh) return '';
  const mitSchema = /^https?:\/\//i.test(roh) ? roh : `http://${roh}`;
  const hatPort = /^https?:\/\/(\[[^\]]+\]|[^/:]+):\d+/i.test(mitSchema);
  return hatPort || /^https:/i.test(mitSchema) ? mitSchema : `${mitSchema}:11434`;
}

const istDieserRechner = (adresse) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(adresse);
const ja = (antwort) => /^j/i.test(antwort);
const istModell = (name) => name === MODELL.id;

/** Antwortet dort ein Ollama, und welche Modelle hat es? `null`: niemand da. */
async function sucheOllama(welt, adresse) {
  try {
    const r = await welt.hole(`${adresse}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    const { models } = await r.json();
    return Array.isArray(models) ? models.map((m) => m.name) : null;
  } catch {
    return null;
  }
}

/** Speicher der groessten NVIDIA-Karte in MiB; 0: keine gefunden. */
function grafikspeicher(welt) {
  const { ok, text } = welt.befehl('nvidia-smi', ['--query-gpu=memory.total', '--format=csv,noheader,nounits']);
  return ok ? Math.max(0, ...text.split('\n').map((z) => parseInt(z, 10)).filter(Number.isFinite)) : 0;
}

/** Warnen, nicht sperren. `false`: lieber doch nicht. */
async function grafikGenuegt(welt) {
  const mib = grafikspeicher(welt);
  // Ohne nvidia-smi wissen wir es nicht (Mac, AMD) — dann entscheidet, wer installiert.
  if (!mib || mib >= GENUG_GRAFIK_MIB) {
    if (mib) welt.sag(welt.c('green', `✔ Grafikkarte mit ${Math.round(mib / 1024)} GB gefunden. Das reicht.`));
    else welt.sag(`${MODELL.name} braucht eine Grafikkarte mit 24 GB Speicher.`);
    return true;
  }
  welt.sag(welt.c('yellow', `Die Grafikkarte hat ${Math.round(mib / 1024)} GB, ${MODELL.name} braucht 24 GB.`));
  welt.sag('Eine Arbeit würde sehr lange dauern oder gar nicht fertig werden.');
  return ja(await welt.frage('Trotzdem diesen Weg nehmen? [j/N]', ''));
}

async function willLaden(welt, wo) {
  return !/^n/i.test(await welt.frage(`${MODELL.name} fehlt noch (${String(MODELL.gb).replace('.', ',')} GB, gespeichert ${wo}). Nach dem Start laden? [J/n]`, ''));
}

const ollamaEnv = (adresse) => ({ KOREKI_KI_ANBIETER: 'ollama', KOREKI_KI_OLLAMA_URL: adresse, KOREKI_KI_OLLAMA_MODELL: MODELL.id });

/** Ein Ollama, das schon laeuft: verwenden, nichts daran aendern. */
async function nimmVorhandenes(welt, art, adresse, modelle) {
  const da = modelle.some(istModell);
  welt.sag(welt.c('green', `✔ Ollama gefunden.${da ? ` ${MODELL.name} ist dort schon geladen.` : ''}`));
  const laden = !da && await willLaden(welt, art === 'netz' ? 'auf dem KI-Rechner' : 'auf diesem Rechner');
  return { art, adresse, laden, env: ollamaEnv(art === 'lokal' ? AUS_DEM_CONTAINER : adresse) };
}

/** Linux ohne Ollama: als Container neben Koreki. `null`: zurueck zur Auswahl. */
async function planeContainer(welt) {
  const { c, sag, frage, befehl } = welt;
  if (!grafikspeicher(welt)) {
    sag(c('yellow', 'Koreki kann Ollama hier nicht selbst einrichten: Es wurde keine NVIDIA-Grafikkarte gefunden.'));
    sag('Steckt eine andere Karte im Server, installiere Ollama von https://ollama.com/download');
    sag('und starte diesen Assistenten noch einmal. Er erkennt es dann.');
    return null;
  }
  if (!(await grafikGenuegt(welt))) return null;

  const dockerKannGrafik = () => /nvidia/i.test(befehl('docker', ['info', '--format', '{{json .Runtimes}}']).text)
    || befehl('nvidia-ctk', ['--version']).ok;
  while (!dockerKannGrafik()) {
    sag(c('yellow', '\nDocker kann die Grafikkarte noch nicht nutzen. Es fehlt das „NVIDIA Container Toolkit“.'));
    sag('1. Installieren: https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html');
    sag('2. Danach in einem zweiten Terminal:');
    sag(c('cyan', '   sudo nvidia-ctk runtime configure --runtime=docker && sudo systemctl restart docker'));
    if (/^z/i.test(await frage('Enter = nochmal prüfen, z = zurück zur Auswahl', ''))) return null;
  }

  const ablage = befehl('docker', ['info', '--format', '{{.DockerRootDir}}']).text.trim();
  const frei = ablage ? welt.freiGb(ablage) : null;
  if (frei !== null && frei < PLATZ_GB) {
    sag(c('yellow', `Unter ${ablage} sind nur ${Math.floor(frei)} GB frei. Ollama, das Modell und Koreki brauchen etwa ${PLATZ_GB} GB.`));
    if (!ja(await frage('Trotzdem fortfahren? [j/N]', ''))) return null;
  }

  sag('Ollama läuft als eigener Container neben Koreki. Aus dem Schulnetz ist es nicht erreichbar.');
  const laden = await willLaden(welt, 'auf diesem Server');
  return { art: 'container', laden, env: { ...ollamaEnv(OLLAMA_CONTAINER), COMPOSE_PROFILES: 'ollama' } };
}

/** 1) Ollama auf diesem Rechner. */
async function planeDiesenRechner(welt) {
  for (;;) {
    const modelle = await sucheOllama(welt, DIESER_RECHNER);
    if (modelle) return (await grafikGenuegt(welt)) ? nimmVorhandenes(welt, 'lokal', DIESER_RECHNER, modelle) : null;
    if (welt.plattform === 'linux') return planeContainer(welt);
    welt.sag('Auf diesem Rechner läuft noch kein Ollama.');
    welt.sag(`Lade es von ${welt.c('cyan', 'https://ollama.com/download')}, installiere es und starte es.`);
    if (/^z/i.test(await welt.frage('Enter = nochmal prüfen, z = zurück zur Auswahl', ''))) return null;
  }
}

/** 2) Ollama auf einem anderen Rechner. */
async function planeNetz(welt) {
  const { c, sag, frage } = welt;
  for (;;) {
    const adresse = vollstaendigeAdresse(await frage('Adresse des KI-Rechners, z. B. 192.168.1.50 (leer = zurück)', ''));
    if (!adresse) return null;
    if (istDieserRechner(adresse)) {
      sag('Das ist dieser Rechner.');
      return planeDiesenRechner(welt);
    }
    const modelle = await sucheOllama(welt, adresse);
    if (modelle) return nimmVorhandenes(welt, 'netz', adresse, modelle);

    sag(c('yellow', `\nUnter ${adresse} antwortet kein Ollama. Prüfe drei Dinge:`));
    sag('1. Ollama ist auf dem KI-Rechner installiert und läuft.');
    sag('2. Ollama ist im Netz freigegeben: dort OLLAMA_HOST=0.0.0.0 setzen und Ollama neu starten.');
    sag('3. Keine Firewall sperrt den Anschluss 11434.');
    if (/^t/i.test(await frage('Enter = andere Adresse oder nochmal, t = trotzdem eintragen', ''))) {
      return { art: 'netz', adresse, laden: false, env: ollamaEnv(adresse) };
    }
  }
}

/** 3) Anbieter in der EU. */
async function planeAnbieter(welt) {
  ANBIETER.forEach((a, i) => welt.sag(`  ${i + 1}) ${a.name}`));
  const anbieter = ANBIETER[Number(await welt.frage(`Auswahl (1-${ANBIETER.length})`, '1')) - 1];
  if (!anbieter) return null;
  // Anfuehrungszeichen und Umbrueche zerlegten die .env; in einem Schluessel kommen sie nicht vor.
  const schluessel = (await welt.frage(`Zugangsschlüssel von ${anbieter.name} (leer = zurück)`, '')).replace(/['"\s]/g, '');
  if (!schluessel) return null;
  if (!anbieter.adresse) return { art: 'anbieter', laden: false, env: { KOREKI_KI_ANBIETER: 'mistral', MISTRAL_API_KEY: schluessel } };
  return {
    art: 'anbieter',
    laden: false,
    env: {
      KOREKI_KI_ANBIETER: 'openai-compatible',
      KOREKI_KI_URL: anbieter.adresse,
      KOREKI_KI_MODELL: anbieter.modell,
      KOREKI_KI_SCHLUESSEL: schluessel,
    },
  };
}

/** Die Frage selbst. Wer aus einem Weg zurueckkehrt, landet wieder hier. */
export async function frageKi(welt) {
  const wege = { 1: planeDiesenRechner, 2: planeNetz, 3: planeAnbieter };
  for (;;) {
    welt.sag(`
${welt.c('bold', '🤖 Welche KI soll Koreki nutzen?')}
  1) Ollama auf diesem Rechner      keine Arbeit verlässt das Haus, kostenlos
  2) Ollama auf einem anderen Rechner im Netz
  3) Anbieter in der EU             Zugangsschlüssel nötig, kostet beim Anbieter
  4) Später in Koreki einstellen
`);
    const wahl = await welt.frage('Auswahl (1-4)', '1');
    if (wahl === '4') return { art: 'spaeter', laden: false, env: {} };
    const plan = wege[wahl] ? await wege[wahl](welt) : null;
    if (plan) return plan;
  }
}

/** Die Zeilen fuer die `.env`. Einfache Anfuehrungszeichen: Compose ersetzt darin kein `$`. */
export const alsEnvZeilen = (env) => Object.entries(env).map(([name, wert]) => `${name}='${wert}'`).join('\n');

/** Laedt das Modell ueber die Schnittstelle von Ollama. Setzt an, wo ein Abbruch stehen blieb. */
async function ladeUeberNetz(welt, adresse) {
  const r = await welt.hole(`${adresse}/api/pull`, { method: 'POST', body: JSON.stringify({ model: MODELL.id }) });
  if (!r.ok || !r.body) return false;
  const teile = new Map();
  let rest = '';
  let fertig = false;
  const lies = new TextDecoder();
  for await (const stueck of r.body) {
    const zeilen = (rest + lies.decode(stueck, { stream: true })).split('\n');
    rest = zeilen.pop();
    for (const zeile of zeilen.filter(Boolean)) {
      const stand = JSON.parse(zeile);
      if (stand.error) throw new Error(stand.error);
      if (stand.status === 'success') fertig = true;
      if (!stand.digest || !stand.total) continue;
      teile.set(stand.digest, stand.completed || 0);
      const geladen = [...teile.values()].reduce((a, b) => a + b, 0) / 1e9;
      welt.schreibe(`\r   ${geladen.toFixed(1).replace('.', ',')} von ${String(MODELL.gb).replace('.', ',')} GB   `);
    }
  }
  welt.schreibe('\n');
  return fertig;
}

/** Laedt das Modell im Ollama-Container; Ollama zeigt dort seinen eigenen Balken. */
function ladeImContainer(welt, compose, ordner) {
  const ohneTerminal = process.stdin.isTTY ? [] : ['-T'];
  return welt.befehl('docker', [...compose, 'exec', ...ohneTerminal, 'ollama', 'ollama', 'pull', MODELL.id], { zeigen: true, ordner }).ok;
}

/** Fragt Ollama dort, wo spaeter auch Koreki fragt: aus dem Koreki-Container. */
const PROBE = "fetch(process.env.OLLAMA_BASE_URL+'/api/version',{signal:AbortSignal.timeout(8000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))";
/** Nach „neu einrichten“ gewoenne sonst die alte Wahl aus den System-Einstellungen gegen die neue. */
const ALTE_WAHL_BEISEITE = 'f=data/prompts/global_ai_settings.json; if [ -f $f ]; then mv $f $f.vorher; fi';

/**
 * Nach `docker compose up`: Verbindung pruefen, Modell laden.
 * Wirft nie — Koreki laeuft da schon, und die KI laesst sich spaeter einstellen.
 */
export async function nachDemStart(welt, plan, { composeDatei, dienst, ordner, warte = 3000 }) {
  const { c, sag, befehl } = welt;
  if (plan.art === 'spaeter') {
    sag('\nDie KI stellst du in Koreki ein: Zahnrad unten in der Seitenleiste.');
    return;
  }
  const compose = ['compose', '-f', composeDatei];
  befehl('docker', [...compose, 'exec', '-T', dienst, 'sh', '-c', ALTE_WAHL_BEISEITE], { ordner });
  if (plan.art === 'anbieter') return;

  let erreicht = false;
  for (let i = 0; i < 10 && !erreicht; i++) {
    erreicht = befehl('docker', [...compose, 'exec', '-T', dienst, 'node', '-e', PROBE], { ordner }).ok;
    if (!erreicht) await new Promise((r) => setTimeout(r, warte));
  }
  if (erreicht) {
    sag(c('green', '\n✔ Koreki erreicht Ollama.'));
  } else {
    sag(c('yellow', '\nKoreki läuft, erreicht Ollama aber noch nicht.'));
    if (plan.art === 'lokal' && welt.plattform === 'linux') {
      sag('Ab Werk antwortet Ollama nur dem Server selbst, nicht den Programmen in Docker. So änderst du das:');
      sag(c('cyan', '   sudo systemctl edit ollama'));
      sag('   Dort eintragen:');
      sag('     [Service]');
      sag('     Environment="OLLAMA_HOST=0.0.0.0"');
      sag(c('cyan', '   sudo systemctl restart ollama'));
      sag('Ollama hat keine Anmeldung und ist danach auch aus dem Netz erreichbar. Soll nur Koreki es nutzen,');
      sag('sperre den Anschluss 11434 in der Firewall für das übrige Netz. An Koreki musst du nichts mehr ändern.');
    } else if (plan.art === 'container') {
      sag(`Warum, zeigt: docker compose -f ${composeDatei} logs ollama`);
    } else {
      sag('Prüfe, ob Ollama läuft und keine Firewall den Anschluss 11434 sperrt.');
    }
  }

  if (!plan.laden) return;
  sag(c('bold', `\n⬇️  ${MODELL.name} wird geladen. Bei einem Abbruch geht es später an derselben Stelle weiter.`));
  let geladen = false;
  try {
    geladen = plan.art === 'container' ? ladeImContainer(welt, compose, ordner) : await ladeUeberNetz(welt, plan.adresse);
  } catch (err) {
    sag(c('dim', `\n   ${err instanceof Error ? err.message : String(err)}`));
  }
  sag(geladen
    ? c('green', `✔ ${MODELL.name} ist geladen. Koreki kann korrigieren.`)
    : c('yellow', `${MODELL.name} wurde nicht fertig geladen. In Koreki geht es weiter: Zahnrad, dann „Laden“ unter dem Modell.`));
}
