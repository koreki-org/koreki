const { execSync } = require('child_process');

console.log('Running npm audit --json...');
try {
    execSync('npm audit --audit-level=high --json', { stdio: 'pipe' });
    console.log('✅ Audit passed. No high/critical vulnerabilities found.');
    process.exit(0);
} catch (error) {
    if (error.stdout) {
        const output = JSON.parse(error.stdout.toString());
        const vulns = output.vulnerabilities || {};
        
        // Allowed vulnerabilities that we have mitigated locally or are dev-tooling only
        const allowedPackages = [
            // ABGEBAUT AM 03.12.2026: brace-expansion, js-yaml, braces und
            // picomatch. Nach dem Austausch von expr-eval (expr-eval-fork) und
            // den Updates von Next.js, DOMPurify, KaTeX, qs und minimatch meldet
            // npm audit keine einzige Luecke mehr — auch keine moderate. Die
            // Abbaubedingungen aller vier Eintraege waren damit erfuellt.

            // ABGEBAUT AM 29.10.2026: die Prisma-Kette (deepmerge-ts,
            // @prisma/config, prisma) und mysql2. Prisma 7.10.1 bringt
            // deepmerge-ts 8.0.2 und ein repariertes mysql2 mit; npm audit
            // meldet keines der vier Pakete mehr. Beide Abbaubedingungen waren
            // damit erfuellt. Eine Ausnahme, die nichts mehr stilllegt, ist
            // nicht harmlos: Sie winkte die NAECHSTE Meldung im selben Paket
            // ungeprueft durch.

            // AUFGENOMMEN AM 21.12.2026 (Andreas): mysql2, GHSA-f763-mv98-7rv9
            // (high). Einschleusen von SQL, nur wenn eine MySQL-Datenbank im
            // Modus NO_BACKSLASH_ESCAPES laeuft. Koreki nutzt PostgreSQL; mysql2
            // kommt allein ueber das Prisma-Werkzeug mit, das die Version fest
            // auf 3.24.4 setzt. Repariert ist 3.24.7+, Prisma 7.10.1 ist die
            // neueste stabile Fassung, Prisma 8 erst Vorabversion.
            // ABBAU: sobald eine stabile Prisma-Fassung mysql2 >= 3.24.7 mitbringt.
            // Gebunden an PostgreSQL: tests/unit/mysql2-ausnahme-governance.test.ts.
            'mysql2',

            // AUFGENOMMEN AM 21.12.2026 (Andreas): parse5, GHSA-wp8c-jm64-5g84
            // (high). Ein praeparierter HTML-Text kann das Lesen lahmlegen
            // (Dienstverweigerung), kein Zugriff auf Daten. Steckt in jsdom
            // (nur Tests) und in rehype-raw/rehype-katex (MathMarkdown, Anzeige
            // im Browser der Lehrkraft) — schlimmstenfalls haengt der eigene
            // Tab. Repariert ist erst parse5 8.1.1; jsdom 26 und die hast-Pakete
            // verlangen ^7.
            // ABBAU: sobald jsdom und hast-util-raw/-from-html parse5 >= 8.1.1
            // zulassen (jsdom 31 tut es bereits).
            'parse5',
        ];

        // Die Ausnahmeliste nennt URSACHEN, npm meldet WEITERLEITUNGEN.
        // 🧭
        //
        // GEFUNDEN AM 07.10.2026: Die Liste oben wurde gegen `pkgName` geprueft
        // — also gegen den Schluessel in `vulnerabilities`. Den fuellt npm aber
        // mit JEDEM Paket der Kette. Eine einzige Meldung in `braces` erschien
        // deshalb als 36 Treffer: `jest`, `jest-cli`, `babel-jest`, `chokidar`,
        // `tailwindcss` und so weiter — alles nur Pakete, die darauf zeigen.
        //
        // Ein Eintrag 'braces' in der Liste konnte davon nichts stillegen. Um
        // das Tor gruen zu bekommen, haette man alle 36 Namen eintragen muessen
        // — und damit auch jede KUENFTIGE, echte Meldung in `jest` oder
        // `tailwindcss` selbst mit stillgelegt. Genau das waere die pauschale
        // Ausnahme, die dieses Projekt nicht will.
        //
        // Also wird jetzt die Ursache verglichen. In `via` stehen entweder
        // Advisory-Objekte (das Paket ist SELBST betroffen, `name` nennt es)
        // oder Strings (Weiterleitung — der String nennt das naechste Paket der
        // Kette). Wir folgen den Strings bis zu den Objekten und sammeln die
        // tatsaechlichen Quellen.
        const wurzelUrsachen = (startPaket) => {
            const quellen = new Map(); // Name -> hoechste Advisory-Schwere
            const gesehen = new Set();
            const offen = [startPaket];
            const rang = { low: 1, moderate: 2, high: 3, critical: 4 };
            while (offen.length > 0) {
                const name = offen.pop();
                if (gesehen.has(name)) continue; // Zyklen in der Kette abfangen
                gesehen.add(name);
                for (const v of (vulns[name]?.via) || []) {
                    if (typeof v === 'string') offen.push(v);
                    else if (v?.name) {
                        const bisher = quellen.get(v.name);
                        const neu = v.severity || 'low';
                        if (!bisher || rang[neu] > rang[bisher]) quellen.set(v.name, neu);
                    }
                }
            }
            return quellen;
        };

        let hasBlocker = false;

        for (const [pkgName, vuln] of Object.entries(vulns)) {
            if (vuln.severity === 'high' || vuln.severity === 'critical') {
                const quellen = wurzelUrsachen(pkgName);
                const offen = [...quellen].filter(([name]) => !allowedPackages.includes(name));

                // Die Schwere am PAKET ist das Maximum ueber alle Pfade. Steht
                // sie auf "high", weil ein begruendeter Pfad high ist, waehrend
                // der verbleibende unbegruendete nur moderate ist, dann ist der
                // Treffer nach der eigenen Regel dieses Tores (high/critical)
                // keiner. Deshalb entscheidet die Schwere der UNBEGRUENDETEN
                // Ursache, nicht die des Pakets.
                //
                // Das schwaecht nichts ab: Eine high- oder critical-Ursache
                // ohne Begruendung blockiert weiterhin, egal wo in der Kette
                // sie sitzt. Es verhindert nur, dass ein moderate-Fund als high
                // auftritt, weil er sich eine Kette mit einem high teilt.
                const blocker = offen.filter(([, schwere]) => schwere === 'high' || schwere === 'critical');

                if (blocker.length > 0) {
                    const woher = blocker.map(([n, s]) => `${n} (${s})`).join(', ');
                    console.error(`🚨 Unmitigated vulnerability found in '${pkgName}' — Ursache: ${woher}`);
                    hasBlocker = true;
                } else if (quellen.size === 0) {
                    // Keine Ursache ermittelbar — lieber blockieren als raten.
                    console.error(`🚨 Unmitigated vulnerability found in '${pkgName}' (${vuln.severity}) — Ursache nicht ermittelbar`);
                    hasBlocker = true;
                } else {
                    const ursachen = [...quellen].map(([n, s]) => `${n} (${s})`).join(', ');
                    console.log(`⚠️  Ignoring mitigated vulnerability in '${pkgName}' — Ursache: ${ursachen}`);
                }
            }
        }

        if (hasBlocker) {
            console.error('\n❌ Security Audit failed due to unmitigated high/critical vulnerabilities.');
            process.exit(1);
        } else {
            console.log('\n✅ Security Audit passed (known vulnerabilities are mitigated).');
            process.exit(0);
        }
    } else {
        console.error('Audit failed to execute properly:', error);
        process.exit(1);
    }
}
