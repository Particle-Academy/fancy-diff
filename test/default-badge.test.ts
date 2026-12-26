import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Badge } from '@particle-academy/react-fancy';

// This is a consumer contract: the minimum supported peer must provide the
// neutral colors, including both dark selectors, without a local override.
describe('shared neutral Badge contract', () => {
  for (const variant of ['soft', 'outline'] as const) {
    for (const mode of ['light', 'dark']) {
      it(`provides neutral ${variant} colors for a ${mode} host`, () => {
        const html = renderToStaticMarkup(createElement('div', { className: mode }, createElement(Badge, { variant, size: 'sm' }, 'Status')));
        const classes = /<span[^>]*class="([^"]*)"/.exec(html)?.[1] ?? '';
        assert.ok(classes.includes('--fancy-text-soft'), classes);
        assert.ok(classes.includes('dark:text-[color:var(--fancy-text-soft-dark'), classes);
        assert.ok(classes.includes(variant === 'soft' ? '--fancy-surface-muted' : '--fancy-p-neutral-300'), classes);
        assert.doesNotMatch(classes, /(?:^|\s)(?:dark:)?(?:bg|text|border)-zinc-\d/);
      });
    }
  }
});
