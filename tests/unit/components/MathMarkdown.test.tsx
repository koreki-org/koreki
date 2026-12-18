import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MathMarkdown, formatSquashedTables, preprocessMarkdown } from '../../../src/components/ui/MathMarkdown';

// Mock needed libraries that might fail in JSDOM
jest.mock('react-markdown', () => (props: any) => <div data-testid="markdown">{props.children}</div>);
jest.mock('remark-math', () => ({}));
jest.mock('remark-gfm', () => ({}));
jest.mock('rehype-katex', () => ({}));
jest.mock('rehype-raw', () => ({}));

describe('MathMarkdown Component (Layer 1)', () => {
    it('should render standard text correctly', () => {
        const content = "Hello World";
        render(<MathMarkdown content={content} />);
        expect(screen.getByTestId('markdown')).toHaveTextContent('Hello World');
    });

    it('should wrap OCR uncertainty (?) in a highlight span', () => {
        const content = "Unsicher (?) Wort und Wort(?)";
        render(<MathMarkdown content={content} />);
        
        const markdownContainer = screen.getByTestId('markdown');
        expect(markdownContainer.innerHTML).toContain('bg-warning/20');
        // Markiert, aber ruhig: blinkende Woerter mitten im Schuelertext stoeren
        // beim Lesen (animation-governance.test.ts, 23.10.2026).
        expect(markdownContainer.innerHTML).not.toContain('animate-pulse');
        expect(markdownContainer.innerHTML).toContain('Unsicher (?)');
        expect(markdownContainer.innerHTML).toContain('Wort(?)');
    });

    it('should transform didactical correction shorthand tokens [r], [f], [FF] into visual HTML badges styled in authentic school correction red', () => {
        const content = "Richtig [r], Fehler [f], Folgefehler [FF]";
        render(<MathMarkdown content={content} />);
        
        const markdownContainer = screen.getByTestId('markdown');
        expect(markdownContainer.innerHTML).toContain('bg-destructive/10');
        expect(markdownContainer.innerHTML).toContain('&gt;r&lt;/span&gt;');
        expect(markdownContainer.innerHTML).toContain('&gt;f&lt;/span&gt;');
        expect(markdownContainer.innerHTML).toContain('&gt;FF&lt;/span&gt;');
    });

    it('should render all regional and custom error codes uniformly as rose-red', () => {
        const content = "Spelling [Orth], Satzbau [Sb], custom annotation [Tipp]";
        render(<MathMarkdown content={content} />);
        
        const markdownContainer = screen.getByTestId('markdown');
        
        expect(markdownContainer.innerHTML).toContain('bg-destructive/10');
        expect(markdownContainer.innerHTML).toContain('&gt;Orth&lt;/span&gt;');
        expect(markdownContainer.innerHTML).toContain('&gt;Sb&lt;/span&gt;');
        expect(markdownContainer.innerHTML).toContain('&gt;Tipp&lt;/span&gt;');
    });

    it('should handle multi-line content correctly', () => {
        const content = "Line 1\nLine 2";
        render(<MathMarkdown content={content} />);
        expect(screen.getByTestId('markdown')).toHaveTextContent(/Line 1\s+Line 2/); 
    });

    describe('formatSquashedTables Utility', () => {
        it('should leave normal non-table text completely untouched', () => {
            const input = "Standard text with some | characters but no alignment row.";
            expect(formatSquashedTables(input)).toBe(input);
        });

        it('should leave already properly formatted tables untouched', () => {
            const input = "| Col A | Col B |\n| --- | --- |\n| Val 1 | Val 2 |";
            expect(formatSquashedTables(input)).toBe(input);
        });

        it('should preserve properly formatted tables with empty/dash cells and not mistake them as squashed', () => {
            const input = "| Subnetz | Netz-ID | Maske | Erste nutzbare IP | Letzte nutzbare IP | Broadcast | Gateway |\n| :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n| **Subnetz AUSSTELLER** | 172.16.2.0 [r] | - | - | - | - | 172.16.2. 254 [f] *(Erw: 172.16.2.126)* |";
            expect(formatSquashedTables(input)).toBe(input);
        });

        it('should reconstruct a squashed single-line table into a formatted multi-line markdown table', () => {
            const squashed = "| Bereich | Anzahl Adressen | Netzadresse | Netzmaske | Erste IP | Gateway | Broadcast | | --- | --- | --- | --- | --- | --- | --- | | Messebesucher | 500 | 172.16.0.0 | /22 | 172.16.0.1 | 172.16.3.254 | 172.16.3.255 | | Aussteller | 100 | 172.16.4.0 | /25 | 172.16.4.1 | 172.16.4.126 | 172.16.4.127 |";
            const formatted = formatSquashedTables(squashed);
            
            // Should contain newlines
            expect(formatted).toContain('\n');
            
            const rows = formatted.split('\n');
            expect(rows.length).toBe(4); // Header, Alignment, Row 1, Row 2
            
            expect(rows[0]).toBe("| Bereich | Anzahl Adressen | Netzadresse | Netzmaske | Erste IP | Gateway | Broadcast |");
            expect(rows[1]).toBe("| --- | --- | --- | --- | --- | --- | --- |");
            expect(rows[2]).toBe("| Messebesucher | 500 | 172.16.0.0 | /22 | 172.16.0.1 | 172.16.3.254 | 172.16.3.255 |");
            expect(rows[3]).toBe("| Aussteller | 100 | 172.16.4.0 | /25 | 172.16.4.1 | 172.16.4.126 | 172.16.4.127 |");
        });
    });

    /**
     * Quelltext im Codeblock geht unberuehrt an den Renderer (15.11.2026).
     *
     * Die Vorverarbeitung arbeitet zeilenweise und kennt keine Zaeune. Ohne den
     * Schutz wurde aus `liste[i]` ein rotes Korrekturzeichen „i", aus einer
     * Zeile mit vier Strichen eine „zerquetschte Tabelle", und jede Zeile bekam
     * zwei Leerzeichen fuer den Markdown-Umbruch angehaengt.
     */
    it('reicht Codebloecke unveraendert durch und bereitet nur den Text drumherum auf', () => {
        const code = [
            '```python',
            '# Rabatt berechnen',
            'def preis(liste, i):',
            '    if a || b || c || d:',
            '        return liste[i]',
            '```'
        ].join('\n');
        render(<MathMarkdown content={`Siehe [f] unten.\n${code}`} />);

        const ausgabe = screen.getByTestId('markdown');
        // Der Block kommt zeichengleich an — Einrueckung, Striche, Klammern.
        expect(ausgabe.textContent).toContain(code);
        // Nur EIN Korrekturzeichen: das im Text, keines aus `liste[i]`.
        expect(ausgabe.innerHTML.match(/bg-destructive\/10/g)).toHaveLength(1);
        // Keine Tabelle aus der Code-Zeile mit vier Strichen.
        expect(ausgabe.textContent).not.toContain('| --- |');
    });

    /**
     * Eine Schuelerantwort beginnt mit „# bezieht sich …“ (MQTT-Platzhalter). Als
     * Markdown-Ueberschrift verschwand die Raute in der Leseansicht (17.12.2026).
     */
    describe('Raute am Zeilenanfang', () => {
        it('bleibt als Zeichen stehen und wird keine Ueberschrift', () => {
            expect(preprocessMarkdown('# bezieht sich auf alle Ebenen')).toBe('\\# bezieht sich auf alle Ebenen  ');
            expect(preprocessMarkdown('Antwort\n## zwei')).toBe('Antwort  \n\\#\\# zwei  ');
            expect(preprocessMarkdown('#')).toBe('\\#  ');
        });

        it('laesst eine Raute mitten im Wort oder im Text unberuehrt', () => {
            expect(preprocessMarkdown('#1 und C# und zelle/#')).toBe('#1 und C# und zelle/#  ');
        });
    });
});
