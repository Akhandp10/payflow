import { expect, it } from 'vitest';

const files = import.meta.glob(['./**/*.{ts,tsx}', '!./**/*.test.*', '!./test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Google's branding rules fix these colours, so they must not follow our theme. */
const ALLOWED = ['./components/GoogleButton.tsx'];

const RAW = [
  /#[0-9a-f]{3,8}\b(?=['"\]\s;)])/i, // #1d6b5f
  /\b(?:rgb|hsl|oklch)a?\(/i,
  /\b(?:bg|text|border|fill|stroke|ring|outline|from|to)-(?:white|black|(?:stone|slate|gray|zinc|neutral|red|amber|green|teal|sky|blue)-\d+)/,
];

it('components use design tokens and never raw colours', () => {
  expect(Object.keys(files).length).toBeGreaterThan(30);
  const found = Object.entries(files)
    .filter(([name]) => !ALLOWED.includes(name))
    .flatMap(([name, text]) => RAW.map((r) => r.exec(text)?.[0]).filter(Boolean).map((colour) => `${name}: ${colour}`));
  expect(found).toEqual([]);
});

it('both themes define the same tokens', () => {
  const css = (import.meta.glob('./index.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)[
    './index.css'
  ]!;
  const names = (block: string) => new Set([...block.matchAll(/^ {2}(--[\w-]+):/gm)].map((m) => m[1]));
  const light = names(css.slice(css.indexOf(':root {'), css.indexOf('.dark {')));
  const dark = names(css.slice(css.indexOf('.dark {'), css.indexOf('@custom-variant')));
  expect([...dark].filter((name) => !light.has(name))).toEqual([]);
  // These are meant to look the same in both themes
  const shared = [...light].filter((name) => !dark.has(name));
  expect(shared.filter((name) => !/^--(sidebar-|mark|paper|card-dark|panel-shadow)/.test(name!))).toEqual([]);
});
