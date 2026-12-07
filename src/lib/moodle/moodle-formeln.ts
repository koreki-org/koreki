/**
 * Formeln aus dem Moodle-Editor in der Schreibweise, die Koreki anzeigt und die KI liest (07.12.2026).
 *
 * Der Formeleditor von Moodle („Gleichung“, `tiny_equation`) fügt TeX zwischen `\( … \)` ein, abgesetzte
 * Formeln stehen zwischen `\[ … \]`; der MathJax-Filter zeigt sie in Moodle als Formel. Koreki kennt nur
 * `$…$` und `$$…$$` — ohne Umwandlung stünde in der Prüfansicht der rohe TeX-Text.
 *
 * Ersetzt wird mit einer Funktion, nicht mit einem Ersatztext: Darin hätten `$&`, `$'` usw. Sonderbedeutung,
 * und der Inhalt stammt aus Schülertext (dieselbe Regel wie `prompt-placeholder-governance`).
 *
 * Hoch- und Tiefstellung über das Menü „Format“ (`<sup>`, `<sub>`) kommt hier nicht an: Das Plugin wandelt
 * die Antwort mit Moodles `html_to_text` um, und das macht aus `10<sup>2</sup>` schon „102“.
 */
export function formelnAusMoodle(text: string): string {
    return text
        .replace(/\\\[([\s\S]+?)\\\]/g, (_ganz, formel: string) => `$$${formel.trim()}$$`)
        .replace(/\\\(([\s\S]+?)\\\)/g, (_ganz, formel: string) => `$${formel.trim()}$`);
}
