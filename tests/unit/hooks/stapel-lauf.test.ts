import { laufeStapel, type StapelSchritte } from '../../../src/hooks/file-processor/stapel-lauf';
import { useBatchStore } from '../../../src/hooks/store/useBatchStore';
import type { BatchFile } from '../../../src/types';

/**
 * Die Reihenfolge eines Stapels (31.12.2026): Je Arbeit ganz durch — oder erst alle
 * lesen, wenn ein eigenes Lesemodell sonst zwei Modellwechsel je Arbeit kostete.
 */
const arbeit = (p: Partial<BatchFile> = {}): BatchFile => ({
    name: 'A', status: 'pending', result: null, error: null, selected: true, ocrDone: false, documentType: 'scanned', ...p
});

const lauf = async (arbeiten: BatchFile[], o: { erstAlleLesen?: boolean; korrigieren?: boolean; nachZuordnung?: (i: number) => Partial<BatchFile>; liesScheitert?: number; abbruchBei?: number } = {}) => {
    useBatchStore.setState({ batchFiles: arbeiten });
    const aendere = (i: number, f: Partial<BatchFile>) => useBatchStore.setState(s => ({ batchFiles: s.batchFiles.map((b, n) => (n === i ? { ...b, ...f } : b)) }));
    const spur: string[] = [];
    const controller = new AbortController();
    const schritte: StapelSchritte = {
        lies: async a => {
            const i = arbeiten.indexOf(a);
            spur.push(`lesen ${i}`);
            if (o.liesScheitert === i) throw new Error('kaputt');
            if (o.abbruchBei === i) controller.abort();
            return { text: `Text ${i}`, pageCount: 1, angaben: {} };
        },
        merke: (i, gelesen) => aendere(i, { gelesen }),
        ordneZu: async (i, g) => { spur.push(`zuordnen ${i}`); aendere(i, { fileText: g.text, ocrDone: true, gelesen: undefined, ...o.nachZuordnung?.(i) }); },
        melde: i => aendere(i, { status: 'error' }),
        zeige: () => undefined,
        ...(o.korrigieren && { korrigiere: async (i: number) => { spur.push(`korrigieren ${i}`); aendere(i, { status: 'done' }); } })
    };
    const wartend = await laufeStapel(arbeiten, schritte, { erstAlleLesen: !!o.erstAlleLesen, signal: controller.signal });
    return { spur, wartend, stand: useBatchStore.getState().batchFiles };
};

describe('Reihenfolge', () => {
    it('ein Modell: jede Arbeit laeuft ganz durch', async () => {
        const { spur } = await lauf([arbeit(), arbeit()], { korrigieren: true });
        expect(spur).toEqual(['lesen 0', 'zuordnen 0', 'korrigieren 0', 'lesen 1', 'zuordnen 1', 'korrigieren 1']);
    });

    it('eigenes Lesemodell: erst alle lesen — ein Modellwechsel je Stapel', async () => {
        const { spur } = await lauf([arbeit(), arbeit()], { korrigieren: true, erstAlleLesen: true });
        expect(spur).toEqual(['lesen 0', 'lesen 1', 'zuordnen 0', 'korrigieren 0', 'zuordnen 1', 'korrigieren 1']);
    });

    it('gilt auch ohne Korrektur (Schritt fuer Schritt)', async () => {
        const { spur } = await lauf([arbeit(), arbeit()], { erstAlleLesen: true });
        expect(spur).toEqual(['lesen 0', 'lesen 1', 'zuordnen 0', 'zuordnen 1']);
    });
});

describe('Nichts wird doppelt gelesen', () => {
    it('korrigiert schon Gelesenes, ohne es noch einmal zu lesen', async () => {
        const { spur } = await lauf([arbeit({ ocrDone: true }), arbeit({ status: 'done', ocrDone: true }), arbeit({ selected: false })], { korrigieren: true });
        expect(spur).toEqual(['korrigieren 0']);
    });

    it('schickt digitalen Text nie in die Bilderkennung', async () => {
        const { spur } = await lauf([arbeit({ documentType: 'typed' })], { korrigieren: true });
        expect(spur).toEqual(['korrigieren 0']);
    });

    it('setzt nach einem Abbruch beim Gelesenen fort', async () => {
        const erster = await lauf([arbeit(), arbeit(), arbeit()], { erstAlleLesen: true, abbruchBei: 1 });
        expect(erster.spur).toEqual(['lesen 0', 'lesen 1']);
        expect(erster.stand[0].gelesen?.text).toBe('Text 0');

        const zweiter = await lauf(erster.stand, { erstAlleLesen: true });
        expect(zweiter.spur).toEqual(['lesen 1', 'lesen 2', 'zuordnen 0', 'zuordnen 1', 'zuordnen 2']);
    });
});

describe('Problemfaelle im Ablauf „Automatisch“', () => {
    it('korrigiert eine unvollstaendig gelesene Arbeit nicht, sondern laesst sie warten', async () => {
        const { spur, wartend } = await lauf([arbeit(), arbeit()], { korrigieren: true, nachZuordnung: i => (i === 0 ? { unvollstaendigeSeiten: [1] } : {}) });
        expect(spur).not.toContain('korrigieren 0');
        expect(spur).toContain('korrigieren 1');
        expect(wartend).toBe(1);
    });

    it('korrigiert sie, wenn die Lehrkraft danach noch einmal startet', async () => {
        const { spur, wartend } = await lauf([arbeit({ ocrDone: true, unvollstaendigeSeiten: [1] })], { korrigieren: true });
        expect(spur).toEqual(['korrigieren 0']);
        expect(wartend).toBe(0);
    });

    it('eine Arbeit, die sich nicht lesen laesst, haelt die anderen nicht auf und wird nicht korrigiert', async () => {
        for (const erstAlleLesen of [false, true]) {
            const { spur, stand } = await lauf([arbeit(), arbeit()], { korrigieren: true, liesScheitert: 0, erstAlleLesen });
            expect(spur).not.toContain('korrigieren 0');
            expect(spur).toContain('korrigieren 1');
            expect(stand[0].status).toBe('error');
        }
    });
});
