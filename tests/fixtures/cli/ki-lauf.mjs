/**
 * Spielt einen Weg durch die KI-Frage des Installationsassistenten — ohne Docker, ohne Ollama.
 * Aufruf: node ki-lauf.mjs '<Fall als JSON>'; Ergebnis als JSON auf der Standardausgabe.
 * Eigener Prozess, weil Jest die ES-Module des Assistenten nicht laden kann.
 */
import { frageKi, nachDemStart, alsEnvZeilen, MODELL, ANBIETER } from '../../../scripts/cli/ki-einrichtung.mjs';

const fall = JSON.parse(process.argv[2]);
const antworten = [...(fall.antworten ?? [])];
const text = [];
const fragen = [];
const befehle = [];
let toolkit = fall.toolkit ?? true;

const welt = {
    plattform: fall.plattform ?? 'linux',
    c: (_farbe, t) => t,
    sag: (t = '') => text.push(t),
    schreibe: () => {},
    frage: async (frage, vorgabe) => {
        fragen.push(frage);
        if (!antworten.length) throw new Error(`Keine Antwort mehr fuer: ${frage}`);
        if (/nochmal prüfen/.test(frage)) toolkit = true;
        return antworten.shift() || vorgabe;
    },
    freiGb: () => fall.frei ?? 500,
    hole: async (url, optionen) => {
        const modelle = fall.ollama?.[new URL(url).origin];
        if (!modelle) throw new Error('ECONNREFUSED');
        if (url.endsWith('/api/pull')) {
            befehle.push(`POST ${url} ${optionen.body}`);
            return new Response('{"status":"pulling","digest":"a","total":10,"completed":5}\n{"status":"success"}\n');
        }
        return Response.json({ models: modelle.map(name => ({ name })) });
    },
    befehl: (programm, argumente) => {
        const zeile = [programm, ...argumente].join(' ');
        befehle.push(zeile);
        if (programm === 'nvidia-smi') return { ok: !!fall.grafik, text: fall.grafik ? `${fall.grafik}\n` : '' };
        if (programm === 'nvidia-ctk') return { ok: toolkit, text: '' };
        if (zeile.includes('.Runtimes')) return { ok: true, text: '{"runc":{}}' };
        if (zeile.includes('DockerRootDir')) return { ok: true, text: '/var/lib/docker\n' };
        if (zeile.includes('api/version')) return { ok: fall.erreicht ?? true, text: '' };
        return { ok: true, text: '' };
    }
};

const plan = await frageKi(welt);
if (fall.start) await nachDemStart(welt, plan, { composeDatei: 'x.yml', dienst: 'app', ordner: '.', warte: 0 });
console.log(JSON.stringify({ plan, env: alsEnvZeilen(plan.env), text: text.join('\n'), fragen, befehle, uebrig: antworten, MODELL, ANBIETER }));
