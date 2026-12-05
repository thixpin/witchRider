import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Constitution III: these folders run under Vitest with synthetic input, so they never touch the DOM or Three.js. */
const PURE = ['src/flight', 'src/tracking', 'src/gameplay'];
const FORBIDDEN = [/from ['"]three['"]/, /\b(document|window|navigator|localStorage|requestAnimationFrame|HTMLElement)\b/];

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));

describe('pure folders', () => {
  for (const dir of PURE) {
    it(`${dir} has no DOM or Three.js use`, () => {
      const offenders = files(dir).flatMap((f) => {
        const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        return FORBIDDEN.filter((re) => re.test(code)).map((re) => `${f}: ${re.source}`);
      });
      expect(offenders).toEqual([]);
    });
  }
});
