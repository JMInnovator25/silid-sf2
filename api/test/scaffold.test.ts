import { createRequire } from 'node:module';
import { expect, test } from 'vitest';

const fromApi = createRequire(new URL('../package.json', import.meta.url));

test('the host configuration selects the Functions v4-compatible schema', () => {
  expect(fromApi('./host.json').version).toBe('2.0');
});

test('the built Functions entry point loads', () => {
  const { main } = fromApi('./package.json');
  expect(main).toBe('dist/functions/*.js');
  expect(() => fromApi('./dist/functions/index.js')).not.toThrow();
});
