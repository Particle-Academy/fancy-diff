import React from "react";
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FancyDiff } from "../src/index";

/**
 * Every colour the viewer paints follows the kit's `--fancy-*` tokens, and with
 * none set it is exactly the colour it painted before it read them.
 *
 * Classes are resolved the way Tailwind and the browser do: `/NN` is the alpha,
 * and `var(--token, fallback)` is the token when a host sets it, else the fallback.
 */
type Tokens = Record<string, string>;

function resolveVar(value: string, tokens: Tokens): string {
  const match = /^var\((--fancy-[a-z0-9-]+),(.*)\)$/.exec(value);
  if (!match) return value;
  return tokens[match[1] as string] ?? resolveVar(match[2] as string, tokens);
}

/** `dark:bg-[color:var(--fancy-p-x-500,var(--color-rose-500))]/10` to `dark:bg-rose-500/10`. */
function paint(cls: string, tokens: Tokens = {}): string {
  const match = /^(.*)-\[color:(.*)\](\/\d+)?$/.exec(cls);
  if (!match) return cls;
  const colour = resolveVar(match[2] as string, tokens).replace(/^var\(--color-([a-z]+-\d+)\)$/, "$1");
  return `${match[1]}-${colour}${match[3] ?? ""}`;
}

const COLOUR = /^(?:dark:)?(?:bg|text|border)-(?:\[color:|[a-z]+-\d{2,}|#)/;

/** The colours on the elements whose opening tag matches, one sorted list per element, deduplicated. */
function colours(html: string, tag: RegExp, tokens?: Tokens): string[] {
  const found = [...html.matchAll(/<[a-z]+ [^>]*>/g)]
    .map((m) => m[0])
    .filter((open) => tag.test(open))
    .map((open) => (/class="([^"]*)"/.exec(open)?.[1] ?? "").split(" "))
    .map((classes) => classes.filter((c) => COLOUR.test(c)).map((c) => paint(c, tokens)).sort().join(" "));
  return [...new Set(found)].filter(Boolean);
}

const SOURCE = { before: "same\nkeep one two\nsame2\ngone\n", after: "same\nkeep one three\nsame2\n" };
const render = (props: Record<string, unknown>) => renderToStaticMarkup(<FancyDiff source={SOURCE} {...props} />);

const split = render({ mode: "split", variant: "compare" });
const inline = render({ mode: "inline", variant: "compare" });
const rejected = render({ mode: "split", defaultStatus: "rejected" });

const REMOVED_SIGN = /select-none/;
const REMOVED_SEGMENT = /data-fancy-diff-seg="(?:remove|delete|del)"/;
const REMOVE_HUNK = /data-fancy-diff-hunk-type="remove"/;
const REJECTED_HUNK = /data-fancy-diff-hunk-status="rejected"/;
const CELL = /role="cell"/;
const BADGE = /data-react-fancy-badge/;

const BADGE_BEFORE = "bg-zinc-100 dark:bg-zinc-900/30 dark:text-zinc-300 text-zinc-700";
const hasAll = (list: string[], ...wanted: string[]) => list.some((c) => wanted.every((w) => c.split(" ").includes(w)));

test("with no token set, every colour is the one it painted before", () => {
  for (const html of [split, inline]) {
    assert.ok(colours(html, REMOVED_SIGN).includes("text-rose-500"), "minus sign");
    assert.ok(hasAll(colours(html, CELL), "bg-rose-50", "dark:bg-rose-500/10"), "removed row");
    assert.deepEqual(colours(html, REMOVED_SEGMENT), ["bg-rose-200/70 dark:bg-rose-400/25"], "removed words");
    assert.deepEqual(colours(html, REMOVE_HUNK), ["border-rose-300"], "removed hunk edge");
    assert.deepEqual(colours(html, BADGE), [BADGE_BEFORE], "change count");
  }
  assert.deepEqual(colours(rejected, REJECTED_HUNK), ["border-rose-300"], "rejected hunk edge");
});

test("setting a token changes each of those colours", () => {
  const tokens: Tokens = {
    "--fancy-p-danger-50": "#000050",
    "--fancy-p-danger-200": "#000200",
    "--fancy-p-danger-300": "#000300",
    "--fancy-p-danger-400": "#000400",
    "--fancy-p-danger-500": "#000500",
    "--fancy-p-neutral-900": "#000900",
    "--fancy-surface-muted": "#111111",
    "--fancy-text-soft": "#222222",
    "--fancy-text-soft-dark": "#333333",
  };
  for (const html of [split, inline]) {
    assert.ok(colours(html, REMOVED_SIGN, tokens).includes("text-#000500"), "minus sign");
    assert.ok(hasAll(colours(html, CELL, tokens), "bg-#000050", "dark:bg-#000500/10"), "removed row");
    assert.deepEqual(colours(html, REMOVED_SEGMENT, tokens), ["bg-#000200/70 dark:bg-#000400/25"], "removed words");
    assert.deepEqual(colours(html, REMOVE_HUNK, tokens), ["border-#000300"], "removed hunk edge");
    assert.deepEqual(colours(html, BADGE, tokens), ["bg-#111111 dark:bg-#000900/30 dark:text-#333333 text-#222222"], "change count");
  }
  assert.deepEqual(colours(rejected, REJECTED_HUNK, tokens), ["border-#000300"], "rejected hunk edge");
});

test("no element paints a fixed palette colour of this package's own", () => {
  const fixed = /(?:bg|text|border)-(?:zinc|rose|emerald|amber|red)-\d+/;
  // The toolbar's buttons and intent badges are react-fancy's; the rows and the count are ours.
  for (const html of [split, inline, rejected]) {
    const own = [...html.matchAll(/<[a-z]+ [^>]*>/g)].map((m) => m[0]).filter((open) => !/data-react-fancy-(?!badge)/.test(open));
    const count = own.filter((open) => BADGE.test(open)).slice(0, 1);
    const rows = own.filter((open) => !BADGE.test(open) && !/<(?:svg|path|button)/.test(open));
    assert.ok(rows.length > 10, "it looked at the rows");
    assert.deepEqual([...count, ...rows].filter((open) => fixed.test(open.replace(/var\(--color-[a-z]+-\d+\)/g, ""))), []);
  }
});
