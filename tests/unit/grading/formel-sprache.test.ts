/**
 * Die Formelsprache der PANG-Engine — alles, was der Prompt
 * `src/prompts/graph-generation/refine-system.md` dem Modell erlaubt.
 *
 * Anlass (03.12.2026): Der Formelrechner wurde von `expr-eval` auf
 * `expr-eval-fork` umgestellt, weil das Original eine kritische, nie
 * behobene Schwachstelle hat. Die übrigen Engine-Tests decken nur einen Teil
 * der erlaubten Sprache ab (kein `%`, kein `min`/`max`, keine IP-Helfer).
 * Dieser Test hält fest, dass jede erlaubte Form weiter rechnet — und dass
 * die Reparatur des Forks wirkt.
 */
import { evaluateExpression } from '@/lib/grading/plugins';

describe('Formelsprache der PANG-Engine', () => {
  it.each([
    ['a + b - c', { a: 5, b: 3, c: 1 }, 7],
    ['a * b / c', { a: 6, b: 4, c: 3 }, 8],
    ['a ^ 2', { a: 3 }, 9],
    ['a % 3', { a: 7 }, 1],
    ['(a + b) * c', { a: 1, b: 2, c: 4 }, 12],
    ['sqrt(S^2 - P^2)', { S: 5, P: 3 }, 4],
    ['abs(a)', { a: -2 }, 2],
    ['ceil(a) + floor(b)', { a: 1.2, b: 1.8 }, 3],
    ['log2(a)', { a: 8 }, 3],
    ['min(a, b) + max(a, b)', { a: 1, b: 5 }, 6],
    ['anzahl > 4 ? 2 : 1', { anzahl: 5 }, 2],
    ['anzahl > 4 ? 2 : 1', { anzahl: 3 }, 1],
  ])('%s', (formel, werte, erwartet) => {
    expect(evaluateExpression(formel, werte)).toBe(erwartet);
  });

  it('rechnet mit IP-Adressen als Text', () => {
    expect(evaluateExpression('longToIp(ipToLong(ip) + 1)', { ip: '10.0.0.1' })).toBe('10.0.0.2');
  });

  it('bildet die alte Punkt-Schreibweise der Plugins weiter ab', () => {
    expect(evaluateExpression('network.calculateMask(hosts)', { hosts: 50 })).toBe('/26');
    expect(evaluateExpression('math.percentage(a, b)', { a: 1, b: 4 })).toBe(25);
  });

  describe('Sicherheit', () => {
    it('ruft keine Funktion auf, die nur in den Werten steckt', () => {
      // GHSA-jc85-fpwf-qm7x: Im Original wurde jede Funktion im Kontext
      // ausgeführt. Nur registrierte Funktionen dürfen laufen.
      let aufgerufen = false;
      const werte = {
        f: () => {
          aufgerufen = true;
          return 1;
        },
      };
      expect(() => evaluateExpression('f()', werte)).toThrow();
      expect(aufgerufen).toBe(false);
    });

    it('weist Zugriffe auf die Prototyp-Kette ab', () => {
      expect(() => evaluateExpression('a.constructor', { a: 1 })).toThrow();
      expect(() => evaluateExpression('a.__proto__', { a: 1 })).toThrow();
    });
  });
});
