import { useEinrichtungStore } from '@/hooks/store/useEinrichtungStore';
import { useDashboardStore } from '@/hooks/store/useDashboardStore';
import * as einrichtung from '@/lib/ai/ki-einrichtung';
import * as verwaltung from '@/lib/ai/ollama-verwaltung';

jest.mock('@/lib/ai/ki-einrichtung', () => ({
    ...jest.requireActual('@/lib/ai/ki-einrichtung'),
    pruefeRechner: jest.fn(), holeOllama: jest.fn(), installiereOllama: jest.fn(), starteOllama: jest.fn(), testeLesen: jest.fn()
}));
jest.mock('@/lib/ai/ollama-verwaltung');

const e = jest.mocked(einrichtung);
const v = jest.mocked(verwaltung);
const MODELL = 'qwen3.8:27b-mtp-q4_K_M';
const antwort = (erreichbar: boolean, modelle: string[] = []) => ({ erreichbar, modelle, version: '', selbstsigniert: false });
const rechner = (ollamaInstalliert: boolean, plattform = 'windows') => ({ plattform, grafikGib: 24, freiBytes: 1e12, ollamaInstalliert });
const start = useEinrichtungStore.getState();

describe('Einrichtung der KI', () => {
    beforeEach(() => {
        jest.resetAllMocks();
        useEinrichtungStore.setState(start, true);
        useDashboardStore.setState({ aiSettings: { provider: 'mistral' } });
        e.testeLesen.mockResolvedValue({ gelesen: true, passt: true });
    });

    it('installiert Ollama, laedt das Modell, testet und uebernimmt erst dann die Einstellung', async () => {
        v.pruefeOllama.mockResolvedValueOnce(antwort(false)).mockResolvedValue(antwort(true));
        e.pruefeRechner.mockResolvedValue(rechner(false));
        v.ladeOllamaModell.mockImplementation(async () => {
            expect(useDashboardStore.getState().aiSettings.provider).toBe('mistral');
        });
        await useEinrichtungStore.getState().starte(einrichtung.DIESER_RECHNER, rechner(false));

        expect(e.installiereOllama).toHaveBeenCalledTimes(1);
        expect(v.ladeOllamaModell).toHaveBeenCalledWith(expect.objectContaining({ modell: MODELL }));
        expect(useEinrichtungStore.getState()).toMatchObject({ ansicht: 'fertig', schritt: null, fehler: null });
        expect(useDashboardStore.getState().aiSettings).toMatchObject({ provider: 'ollama', ollamaUrl: einrichtung.DIESER_RECHNER, ollamaModel: MODELL });
    });

    it('fasst ein vorhandenes Ollama nicht an', async () => {
        v.pruefeOllama.mockResolvedValueOnce(antwort(false)).mockResolvedValue(antwort(true, [MODELL]));
        e.pruefeRechner.mockResolvedValue(rechner(true));
        await useEinrichtungStore.getState().starte(einrichtung.DIESER_RECHNER, rechner(true));

        expect(e.holeOllama).not.toHaveBeenCalled();
        expect(e.installiereOllama).not.toHaveBeenCalled();
        expect(e.starteOllama).toHaveBeenCalled();
        expect(v.ladeOllamaModell).not.toHaveBeenCalled();
    });

    it('installiert auf einem anderen Rechner nie etwas', async () => {
        v.pruefeOllama.mockResolvedValue(antwort(false));
        await useEinrichtungStore.getState().starte('http://10.0.0.5:11434');
        expect(e.holeOllama).not.toHaveBeenCalled();
        expect(e.starteOllama).not.toHaveBeenCalled();
        expect(useEinrichtungStore.getState().fehler?.titel).toBe('Ollama antwortet nicht');
    });

    it('bleibt nach einem Fehler stehen, laesst die Einstellung und macht dort weiter', async () => {
        v.pruefeOllama.mockResolvedValue(antwort(false));
        e.pruefeRechner.mockResolvedValue(rechner(false));
        e.installiereOllama.mockRejectedValueOnce(new einrichtung.EinrichtungFehler('Ollama wurde nicht installiert', 'x'));
        await useEinrichtungStore.getState().starte(einrichtung.DIESER_RECHNER, rechner(false));
        expect(useEinrichtungStore.getState()).toMatchObject({ schritt: null, stehtBei: 'installieren', fehler: { titel: 'Ollama wurde nicht installiert' } });
        expect(useDashboardStore.getState().aiSettings.provider).toBe('mistral');

        v.pruefeOllama.mockResolvedValue(antwort(true, [MODELL]));
        await useEinrichtungStore.getState().weiter();
        expect(useEinrichtungStore.getState().ansicht).toBe('fertig');
    });

    it('Anhalten ist kein Fehler, und danach wird nichts installiert', async () => {
        v.pruefeOllama.mockResolvedValue(antwort(false));
        e.pruefeRechner.mockResolvedValue(rechner(false));
        e.holeOllama.mockImplementation(async () => useEinrichtungStore.getState().halteAn());
        await useEinrichtungStore.getState().starte(einrichtung.DIESER_RECHNER, rechner(false));
        expect(e.installiereOllama).not.toHaveBeenCalled();
        expect(useEinrichtungStore.getState()).toMatchObject({ schritt: null, stehtBei: 'holen', fehler: null });
    });
});
