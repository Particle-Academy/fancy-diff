# Changelog

All notable changes to `@particle-academy/fancy-diff` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

> **Pre-1.0:** breaking changes land in MINOR releases. Until 1.0 the minor
> number is not a compatibility promise — read the entry, not the version.

> This file starts here. Earlier releases predate it and were never written up;
> `git log` is the record for those. It is not backfilled rather than
> guessed-at, because a changelog that invents its own history is worse than one
> that admits where it begins.

## [Unreleased]

## [0.9.1] - 2027-01-01

### Security

- Large comparisons now use the shared core's bounded alignment, including
  every word region and file in a patch. The viewer forwards `maxLcsCells`
  (default 256,000,000) and requires fancy-file-commons 0.5.2 or newer. Beyond
  the budget, changes are grouped more coarsely and marked `coarse: true`;
  accept and reject still recover the exact original texts. Upgrade when
  comparing text from others. **Consumer action:** none; apps needing a
  different alignment budget can set the prop or the core function's option.

## [0.9.0] - 2026-12-26

### Changed

- **BREAKING: requires react-fancy 6.34.0 or newer.** Upgrade the host's peer
  to use its shared theme-aware neutral Badge styles.

### Removed

- Redundant local neutral badge color overrides. The shared Badge renders the
  same colors in light and dark, including custom theme tokens.

## [0.8.0] - 2026-12-26

### Changed

- **Removed lines, rejected edges and the change count read the kit's `--fancy-*` tokens.** They were the last fixed colours here, so a theme could restyle added lines but not removed ones. Rose reads the danger scale (`--fancy-p-danger-50`, `-200`, `-300`, `-400`, `-500`) with the same rose as the fallback; the count reads `--fancy-surface-muted` and `--fancy-text-soft` (dark: `--fancy-p-neutral-900` and `--fancy-text-soft-dark`). **What to do:** normally nothing. With no token set every colour is the same. If your app already sets these tokens, look at a diff once after upgrading.

## [0.7.0] - 2026-12-21

### Security

- Patch the cross-spawn development dependency tree for GHSA-ghv9-86vm-4v8m on Windows; the published package is unchanged.

### Changed

- **BREAKING: needs `@particle-academy/react-fancy` 6.33.0 or newer** (peer range `>=6.33.0 <7.0.0`, was `>=2`), the release that added the intent colours used below. **To do:** `npm install @particle-academy/react-fancy@^6.33.0` before or with this upgrade. No prop changed.
- **Every badge and button colour follows the theme.** The toolbar passed fixed hues to react-fancy (`emerald`, `amber`), which a theme cannot restyle. It now passes intents: accepted is `success`; pending and the partial-diff notice are `warning`. **No default colour looks different:** each intent paints the hue it replaces until a theme sets `--fancy-p-*`.
- **Palette colour classes read `--fancy-*` tokens.** Each class became the react-fancy semantic role whose default it already was (`--fancy-text-muted`, `--fancy-surface-dark`, ...) or the tier-1 primitive for its step (`--fancy-p-neutral-200`, added in react-fancy). The fallback is the exact colour the class painted. **Nothing to do:** with no token set, nothing changes. Set the tokens to retheme this package along with the rest of the kit.
- **CI: the lab-certificate gate verifies against the lab's rotated key list.**
  The lab's first signing key is retired: certificates it already issued still
  verify, and nothing new it signs ever can. Consumers do nothing.

- Rebranded the display name to Fancy Dev Kit (README and package description). Package names, the npm scope, URLs and the `fancy-ui` MCP id are unchanged.
- **Docs:** `AGENTS.md` added: the guide to using this package (install, its entries on the Fancy MCP catalog server, API essentials, traps), and it ships in the package. `CONTRIBUTING.md` added for the contributor notes, with `CLAUDE.md` as a symlink to it. The README points to the MCP server and to `AGENTS.md`. No code changed; nothing to do.
- CI: re-pin org third-party allowlist to 2614224

## 0.6.0 — 2026-11-13

### Changed

- **Releases need a lab-run certificate.** `publish.yml` gains a read-only
  `lab-certificate` job that every publishing job needs: a tag is published only
  when the fancy-labs lab has certified that exact version and commit. Consumers
  do nothing; this changes how releases are cut, not what the package does.

### Fixed

- **The diff body's table semantics are valid** (axe `aria-required-children`
  and `aria-required-parent`, both critical, lab run 601, K30). Each hunk was
  `role="row"` holding the line rows and the accept/reject buttons, a row
  inside a row, and each line row held bare divs instead of cells. Now: the
  hunk (`[data-fancy-diff-hunk]`) has no role and groups its line rows; every
  line row holds `role="cell"` elements; the accept/reject controls sit in a
  row and cell of their own (`[data-fancy-diff-hunk-actions-row]`, the cell
  keeping `[data-fancy-diff-hunk-actions]`); and the file label is a row with a
  `rowheader`. Nothing changes visually. Nothing to do unless you selected
  hunks by `[role="row"]`; use `[data-fancy-diff-hunk]`.

- **`CHANGELOG.md` is now in the published tarball.** `files` did not whitelist it, so npm never shipped it — and this package puts breaking changes in MINOR releases and tells you in the README to read the entry before taking one. The instruction existed for the author, who has the file, and not for the consumer, who is the only one being instructed. Nothing for you to do; the file simply arrives from this release on.

## 0.5.1 — 2026-09-29

### Fixed

- **The published tarball now ships `docs/`.** `files` was
  `["dist", "README.md"]` and there was no `docs/` directory, so the package
  went to npm with a README and nothing else. The workspace publishing protocol
  lists `dist`, `docs`, `README.md` as a hard requirement for a TS package
  precisely so a tarball carries its own reference — an agent resolving the
  package offline has only what shipped.

  Adds `docs/FancyDiff.md`: the full prop table, the three `source` shapes, the
  `pendingMode` propose-then-confirm contract, the imperative handle, why `wrap`
  defaults to `false`, and a pointer to the shared diff core in
  `fancy-file-commons` that this package re-exports.

  No code changed.

## 0.5.0 — 2026-08-18

### Fixed

- **Long lines no longer break mid-token.** The stylesheet has always set
  `[data-fancy-diff-body] { overflow-x: auto }`, but every line row rendered
  with `whitespace-pre-wrap break-words` — so nothing could ever overflow and
  that rule was dead. What you actually got was `$plan->amount` split across two
  rows after the hyphen, which destroys the line-against-line correspondence a
  diff exists to show, and does it silently, because a wrapped diff still looks
  like a diff.

  The two rules contradicted each other; `overflow-x` is the one that said what
  was intended. Each source line now stays on one row and the body scrolls.

  **This is a visible change.** If you preferred wrapping, pass the new `wrap`
  prop — nothing else moves.

  ```tsx
  <FancyDiff source={{ before, after }} wrap />
  ```

### Changed

- **Whitespace is owned by `styles.css`, not a Tailwind utility.** This package
  is absent from most consumers' Tailwind `@source` list, so a utility class
  here is generated only when some *other* scanned file happens to use the same
  one — it worked by coincidence or not at all. The stylesheet is already a
  required import, which makes it the only thing guaranteed to be present.

  It is declared once on the root (`white-space` inherits) rather than repeated
  across the five places rows are rendered, where one path keeping a stale value
  is exactly the drift that survives review. The root carries
  `data-fancy-diff-wrap` when wrapping is on, so you can style against it.

## [0.4.0] — 2026-08-07

### Changed

- **BREAKING — Node 22 is now declared as the floor.** `engines.node` is `>=22`, where this package previously declared **nothing at all**.

  Declaring nothing was not the same as supporting old Node: a consumer on 18 installed cleanly and found out at runtime.

  **What you must do:** on Node 22 or newer, nothing. Note npm only *warns* on an `engines` mismatch while **pnpm fails the install**, so this surfaces differently depending on your package manager. Node 18 is end-of-life and 20 is maintenance-only.

- **BREAKING — React 18 is no longer supported.** `peerDependencies.react` / `react-dom` are now `^19.0.0`.

  **What you must do:** on React 19, nothing. On React 18, stay on the previous release, or upgrade your app to 19 first.

  React 18 support was a claim nothing tested — every build and test in this package ran against 19, so the 18 half of the old range was never executed. An untested compatibility claim is worse than an absent one, because it reads as support.

### Why

These are the kit 0.5 platform floors, applied across every package at once so a consumer never has to resolve a mix. **No API changed, nothing was removed, nothing was renamed** — only what the package requires.

## [0.3.2] — 2026-07-28

### Fixed

- **0.3.1 did not actually contain the range widen its entry describes.** The
  `@particle-academy/fancy-file-commons` requirement went out as a caret, not
  `>=0.2 <2.0`. The widen was real when it was written and was then
  silently reverted before the tag: verifying it meant running
  `npm install @particle-academy/fancy-file-commons@latest` to prove the
  package builds against the newest sibling, and that command **rewrites the
  range in `package.json` to a caret on whatever it just installed**. The
  verification step overwrote the thing it was verifying.

  0.3.1 is still an improvement on what came before it — the caret it shipped
  points at the current sibling rather than a stale one, so the install that was
  failing now succeeds. It just re-imposes the same cap one minor later. 0.3.2
  carries the range the entry promised.

  `devDependencies` deliberately keeps a caret: that pin is the version the
  suite is built and tested against, and it is what makes the wide runtime range
  a tested claim rather than a hopeful one.

## [0.3.1] — 2026-07-28

### Changed

- Widened the `@particle-academy/fancy-file-commons` requirement from `^0.1.0` to `>=0.2 <2.0`, so a
  sibling minor release is an upgrade and not a resolver conflict. **No action
  needed** — widening a range only adds candidates; the version you have today
  still resolves.

  A caret on a `0.x` range locks the MINOR, so this pinned a sibling at
  whatever it happened to be on the day it was written, and each sibling
  release then read as a conflict to the resolver rather than an upgrade.
  Nothing here was using an API the newer minors removed — the range was the
  whole problem.

  This one was **already blocking**: the sibling had shipped past the cap,
  so installing the two together resolved to an old copy or refused
  outright. Nothing reported it, because a resolver quietly picking an older
  version looks exactly like success.
