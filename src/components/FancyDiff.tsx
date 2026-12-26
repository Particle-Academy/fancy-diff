import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Button, Badge, Card, Separator } from "@particle-academy/react-fancy";
import { resolveSource } from "@particle-academy/fancy-file-commons";
import { mergeResult } from "@particle-academy/fancy-file-commons";
import type {
  AcceptanceState,
  AcceptanceStatus,
  Diff,
  DiffSegment,
  Hunk,
} from "@particle-academy/fancy-file-commons";
import { fileLabel } from "@particle-academy/fancy-file-commons";
import { emitHunkActivity } from "../activity";
import type {
  FancyDiffProps,
  DiffViewMode,
  MergedResult,
  HunkRenderArgs,
  ToolbarRenderArgs,
  GutterRenderArgs,
} from "./FancyDiff.types";

/** Imperative handle exposed via ref. */
export interface FancyDiffHandle {
  /** Compute the merged result from the current acceptance state. */
  getMergedResult: () => MergedResult;
  /** The resolved diffs (one per file). */
  getDiffs: () => Diff[];
  /** Current acceptance state. */
  getAcceptance: () => AcceptanceState;
}

const statusBadge: Record<AcceptanceStatus, { color: string; label: string }> = {
  accepted: { color: "success", label: "accepted" },
  rejected: { color: "danger", label: "rejected" },
  pending: { color: "warning", label: "pending" },
};

function cx(...parts: (string | false | undefined | null)[]): string {
  return parts.filter(Boolean).join(" ");
}

/** True when the document root currently signals a dark theme. */
function hostIsDark(): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  if (root.classList.contains("dark")) return true;
  if (root.getAttribute("data-theme") === "dark") return true;
  try {
    if (getComputedStyle(root).colorScheme === "dark") return true;
  } catch {
    /* getComputedStyle can throw in detached/SSR contexts */
  }
  return false;
}

/**
 * Resolve the effective dark state for a `theme` prop. `"dark"`/`"light"` are
 * honored verbatim; `"auto"` probes the host (`.dark` / `data-theme` /
 * `color-scheme` on <html>) and falls back to `prefers-color-scheme`,
 * re-resolving when either changes so a host theme toggle flips the diff too.
 */
function useResolvedDark(theme: FancyDiffProps["theme"]): boolean {
  const explicit = theme === "dark" ? true : theme === "light" ? false : null;
  const [isDark, setIsDark] = useState<boolean>(explicit ?? false);

  useEffect(() => {
    if (explicit !== null) {
      setIsDark(explicit);
      return;
    }
    if (typeof window === "undefined") return;

    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const resolve = () => setIsDark(hostIsDark() || !!mq?.matches);
    resolve();

    mq?.addEventListener?.("change", resolve);
    const observer = new MutationObserver(resolve);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "style"],
    });
    return () => {
      mq?.removeEventListener?.("change", resolve);
      observer.disconnect();
    };
  }, [explicit]);

  return isDark;
}

export const FancyDiff = forwardRef<FancyDiffHandle, FancyDiffProps>(
  function FancyDiff(props, ref) {
    const {
      source,
      variant = "review",
      value,
      onChange,
      defaultValue,
      defaultStatus = "pending",
      mode: modeProp,
      onModeChange,
      pendingMode = false,
      onProposal,
      onResult,
      renderHunk,
      renderToolbar,
      renderGutter,
      tokenizer,
      actor,
      activity,
      showToolbar = true,
      showGutter = true,
      wrap = false,
      className,
      theme = "auto",
      header,
    } = props;

    // `compare` strips the whole acceptance UX — read-only comparison only.
    const interactive = variant !== "compare";

    // One value, spliced into every line row, because there are five of them
    // (split before/after, inline, and the equal-context rows) and a diff whose
    // sides disagree about wrapping is worse than either choice.
    //
    // `pre` — not `pre-wrap` — is what makes the stylesheet's
    // `[data-fancy-diff-body] { overflow-x: auto }` mean anything: while rows
    // wrapped, nothing could overflow and that rule was dead.


    // Resolve `theme="auto"` at runtime: prefer an explicit host signal (a
    // `.dark` class / `data-theme="dark"` / `color-scheme` on <html>), then fall
    // back to `prefers-color-scheme`. Re-resolves on system + host changes so a
    // theme toggle flips the diff with it. (theme="dark"/"light" are honored
    // verbatim; SSR starts from the explicit value, then resolves on mount.)
    const isDark = useResolvedDark(theme);

    // Resolve source -> diffs. Memoized on identity of source + tokenizer.
    const diffs = useMemo(
      () => resolveSource(source, { tokenizer }),
      [source, tokenizer],
    );

    // Controlled / uncontrolled acceptance state.
    const [internal, setInternal] = useState<AcceptanceState>(
      () => defaultValue ?? {},
    );
    const acceptance = value ?? internal;

    // Controlled / uncontrolled view mode.
    const [internalMode, setInternalMode] = useState<DiffViewMode>(
      modeProp ?? "split",
    );
    const mode = modeProp ?? internalMode;
    const setMode = useCallback(
      (m: DiffViewMode) => {
        if (modeProp === undefined) setInternalMode(m);
        onModeChange?.(m);
      },
      [modeProp, onModeChange],
    );

    const allHunks = useMemo(() => {
      const list: { hunk: Hunk; fileIndex: number }[] = [];
      diffs.forEach((d, fi) =>
        d.hunks.forEach((h) => {
          if (h.type !== "equal") list.push({ hunk: h, fileIndex: fi });
        }),
      );
      return list;
    }, [diffs]);

    const statusOf = useCallback(
      (id: string): AcceptanceStatus => acceptance[id] ?? defaultStatus,
      [acceptance, defaultStatus],
    );

    const computeMerged = useCallback(
      (state: AcceptanceState): MergedResult => {
        const files = diffs.map((d) => ({
          meta: d.file,
          merged: mergeResult(d, state, { defaultStatus }),
        }));
        return { files, text: files[0]?.merged ?? "" };
      },
      [diffs, defaultStatus],
    );

    const apply = useCallback(
      (hunkId: string, status: AcceptanceStatus, action: string, fileIndex?: number) => {
        if (pendingMode) {
          onProposal?.({ hunkId, proposedStatus: status, actor });
        }
        const next: AcceptanceState = { ...acceptance, [hunkId]: status };

        emitHunkActivity({
          action: status === "accepted" ? "diff_accept_hunk" : "diff_reject_hunk",
          hunkId,
          fileId: fileIndex !== undefined ? diffs[fileIndex]?.file?.newPath : undefined,
          actor,
          emitter: activity,
        });

        if (value === undefined) setInternal(next);
        onChange?.(next, { hunkId, status, action });
        onResult?.(computeMerged(next));
      },
      [acceptance, pendingMode, onProposal, actor, activity, value, onChange, onResult, computeMerged, diffs],
    );

    const setAll = useCallback(
      (status: AcceptanceStatus, action: string) => {
        const next: AcceptanceState = { ...acceptance };
        for (const { hunk } of allHunks) next[hunk.id] = status;
        emitHunkActivity({
          action: status === "accepted" ? "diff_accept_all" : "diff_reject_all",
          actor,
          emitter: activity,
        });
        if (value === undefined) setInternal(next);
        onChange?.(next, { hunkId: "*", status, action });
        onResult?.(computeMerged(next));
      },
      [acceptance, allHunks, actor, activity, value, onChange, onResult, computeMerged],
    );

    useImperativeHandle(
      ref,
      () => ({
        getMergedResult: () => computeMerged(acceptance),
        getDiffs: () => diffs,
        getAcceptance: () => acceptance,
      }),
      [computeMerged, acceptance, diffs],
    );

    const counts = useMemo(() => {
      let accepted = 0;
      let rejected = 0;
      let pending = 0;
      for (const { hunk } of allHunks) {
        const s = statusOf(hunk.id);
        if (s === "accepted") accepted++;
        else if (s === "rejected") rejected++;
        else pending++;
      }
      return { total: allHunks.length, accepted, rejected, pending };
    }, [allHunks, statusOf]);

    // ---- Toolbar ----
    const defaultToolbar: ReactNode = showToolbar ? (
      <div
        data-fancy-diff-toolbar=""
        role="toolbar"
        aria-label="Diff actions"
        className="flex items-center gap-2 flex-wrap px-3 py-2"
      >
        <Badge variant="soft" size="sm" className={neutralBadge}>
          {counts.total} change{counts.total === 1 ? "" : "s"}
        </Badge>
        {interactive && (
          <>
            <Badge color="success" variant="soft" size="sm">
              {counts.accepted} accepted
            </Badge>
            <Badge color="warning" variant="soft" size="sm">
              {counts.pending} pending
            </Badge>
          </>
        )}
        <span className="flex-1" />
        <Button
          size="sm"
          variant="ghost"
          icon={mode === "split" ? "columns" : "list"}
          onClick={() => setMode(mode === "split" ? "inline" : "split")}
          data-fancy-diff-mode-toggle=""
        >
          {mode === "split" ? "Split" : "Inline"}
        </Button>
        {interactive && (
          <>
            <Separator orientation="vertical" className="h-5" />
            <Button
              size="sm"
              variant="ghost"
              icon="check"
              onClick={() => setAll("accepted", "accept-all")}
              data-fancy-diff-accept-all=""
            >
              Accept all
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon="x"
              onClick={() => setAll("rejected", "reject-all")}
              data-fancy-diff-reject-all=""
            >
              Reject all
            </Button>
          </>
        )}
      </div>
    ) : null;

    const toolbar: ReactNode = renderToolbar
      ? renderToolbar({
          acceptAll: () => setAll("accepted", "accept-all"),
          rejectAll: () => setAll("rejected", "reject-all"),
          counts,
          mode,
          setMode,
          defaultNode: defaultToolbar,
        })
      : defaultToolbar;

    const renderGutterCell = (args: GutterRenderArgs): ReactNode => {
      if (renderGutter) return renderGutter(args);
      return (
        <span className="select-none tabular-nums text-[color:var(--fancy-text-faint,var(--color-zinc-400))] dark:text-[color:var(--fancy-text-faint-dark,var(--color-zinc-500))] text-[11px] pr-2 text-right inline-block min-w-[2.5rem]">
          {args.side === "after"
            ? args.afterLineNo ?? ""
            : args.beforeLineNo ?? args.afterLineNo ?? ""}
        </span>
      );
    };

    return (
      <Card
        variant="outlined"
        padding="none"
        className={cx(
          "fancy-diff overflow-hidden font-mono text-[13px] text-[color:var(--fancy-p-neutral-800,var(--color-zinc-800))] dark:text-[color:var(--fancy-text-dark,var(--color-zinc-100))]",
          isDark && "dark",
          className,
        )}
        data-fancy-diff=""
        data-fancy-diff-wrap={wrap ? "" : undefined}
        data-fancy-diff-mode={mode}
        data-fancy-diff-variant={variant}
      >
        {header}
        {toolbar}
        {(header || toolbar) && <Separator />}
        <div data-fancy-diff-body="" role="table" aria-label="Diff">
          {diffs.map((diff, fileIndex) => (
            <FileBlock
              key={fileIndex}
              diff={diff}
              fileIndex={fileIndex}
              mode={mode}
              statusOf={statusOf}
              pendingMode={pendingMode}
              interactive={interactive}
              showGutter={showGutter}
              renderGutterCell={renderGutterCell}
              renderHunk={renderHunk}
              accept={(id) => apply(id, "accepted", "accept", fileIndex)}
              reject={(id) => apply(id, "rejected", "reject", fileIndex)}
            />
          ))}
        </div>
      </Card>
    );
  },
);

interface FileBlockProps {
  diff: Diff;
  fileIndex: number;
  mode: DiffViewMode;
  statusOf: (id: string) => AcceptanceStatus;
  pendingMode: boolean;
  interactive: boolean;
  showGutter: boolean;
  renderGutterCell: (args: GutterRenderArgs) => ReactNode;
  renderHunk?: FancyDiffProps["renderHunk"];
  accept: (id: string) => void;
  reject: (id: string) => void;
}

function FileBlock({
  diff,
  fileIndex,
  mode,
  statusOf,
  pendingMode,
  interactive,
  showGutter,
  renderGutterCell,
  renderHunk,
  accept,
  reject,
}: FileBlockProps) {
  const label = fileLabel(diff.file);
  return (
    <div data-fancy-diff-file={fileIndex} role="rowgroup">
      {label && (
        // The file's heading row: inside the rowgroup, so it must be a row.
        <div role="row" data-fancy-diff-file-label="">
        <div role="rowheader" className="flex items-center gap-2 px-3 py-1.5 bg-[color:var(--fancy-p-neutral-50,var(--color-zinc-50))] dark:bg-[color:var(--fancy-p-neutral-800,var(--color-zinc-800))]/60 border-b border-[color:var(--fancy-border,var(--color-zinc-200))] dark:border-[color:var(--fancy-border-dark,var(--color-zinc-700))] text-xs">
          <span className="font-semibold text-[color:var(--fancy-text-soft,var(--color-zinc-700))] dark:text-[color:var(--fancy-text-soft-dark,var(--color-zinc-300))]">{label}</span>
          {diff.file?.partial && (
            <Badge color="warning" variant="soft" size="sm" title="Unified diff: only changed hunks + context are present">
              partial
            </Badge>
          )}
        </div>
        </div>
      )}
      {diff.hunks.map((hunk) => {
        const status = statusOf(hunk.id);
        const defaultNode = (
          <HunkRow
            hunk={hunk}
            mode={mode}
            status={status}
            pendingMode={pendingMode}
            interactive={interactive}
            showGutter={showGutter}
            renderGutterCell={renderGutterCell}
            accept={() => accept(hunk.id)}
            reject={() => reject(hunk.id)}
          />
        );
        if (renderHunk && hunk.type !== "equal") {
          const args: HunkRenderArgs = {
            hunk,
            fileIndex,
            status,
            mode,
            pending: pendingMode && status === "pending",
            accept: () => accept(hunk.id),
            reject: () => reject(hunk.id),
            defaultNode,
          };
          const custom = renderHunk(args);
          return <div key={hunk.id}>{custom ?? defaultNode}</div>;
        }
        return <div key={hunk.id}>{defaultNode}</div>;
      })}
    </div>
  );
}

interface HunkRowProps {
  hunk: Hunk;
  mode: DiffViewMode;
  status: AcceptanceStatus;
  pendingMode: boolean;
  interactive: boolean;
  showGutter: boolean;
  renderGutterCell: (args: GutterRenderArgs) => ReactNode;
  accept: () => void;
  reject: () => void;
}

/**
 * react-fancy's soft Badge has no neutral intent: without a `color` it paints
 * fixed zinc classes. These are the same colours, read through the kit's tokens.
 */
const neutralBadge =
  "bg-[color:var(--fancy-surface-muted,var(--color-zinc-100))] text-[color:var(--fancy-text-soft,var(--color-zinc-700))] dark:bg-[color:var(--fancy-p-neutral-900,var(--color-zinc-900))]/30 dark:text-[color:var(--fancy-text-soft-dark,var(--color-zinc-300))]";

// Removed lines have always been rose, which has no token scale of its own. They
// read the danger scale and keep the exact rose as the fallback.
const sideBg: Record<string, string> = {
  add: "bg-[color:var(--fancy-p-success-50,var(--color-emerald-50))] dark:bg-[color:var(--fancy-p-success-500,var(--color-emerald-500))]/10",
  remove: "bg-[color:var(--fancy-p-danger-50,var(--color-rose-50))] dark:bg-[color:var(--fancy-p-danger-500,var(--color-rose-500))]/10",
  replaceBefore: "bg-[color:var(--fancy-p-danger-50,var(--color-rose-50))] dark:bg-[color:var(--fancy-p-danger-500,var(--color-rose-500))]/10",
  replaceAfter: "bg-[color:var(--fancy-p-success-50,var(--color-emerald-50))] dark:bg-[color:var(--fancy-p-success-500,var(--color-emerald-500))]/10",
};

function HunkRow({
  hunk,
  mode,
  status,
  pendingMode,
  interactive,
  showGutter,
  renderGutterCell,
  accept,
  reject,
}: HunkRowProps) {
  const isChange = hunk.type !== "equal";
  const dimmed = interactive && isChange && status === "rejected";

  return (
    <div
      data-fancy-diff-hunk={hunk.id}
      data-fancy-diff-hunk-type={hunk.type}
      data-fancy-diff-hunk-status={isChange && interactive ? status : undefined}
      className={cx(
        "group relative",
        dimmed && "opacity-50",
        isChange && "border-l-2",
        // review: the left border tracks acceptance status.
        interactive && isChange && status === "accepted" && "border-[color:var(--fancy-p-success-400,var(--color-emerald-400))]",
        interactive && isChange && status === "rejected" && "border-[color:var(--fancy-p-danger-300,var(--color-rose-300))]",
        interactive && isChange && status === "pending" && "border-[color:var(--fancy-p-warning-300,var(--color-amber-300))]",
        // compare: no acceptance — the border marks the change *type* instead.
        !interactive && hunk.type === "add" && "border-[color:var(--fancy-p-success-400,var(--color-emerald-400))]",
        !interactive && hunk.type === "remove" && "border-[color:var(--fancy-p-danger-300,var(--color-rose-300))]",
        !interactive && hunk.type === "replace" && "border-[color:var(--fancy-p-warning-300,var(--color-amber-300))]",
        !isChange && "border-l-2 border-transparent",
      )}
    >
      {mode === "split" && hunk.type === "replace" ? (
        <SplitReplace hunk={hunk} showGutter={showGutter} renderGutterCell={renderGutterCell} />
      ) : mode === "split" ? (
        <SplitSimple hunk={hunk} showGutter={showGutter} renderGutterCell={renderGutterCell} />
      ) : (
        <Inline hunk={hunk} showGutter={showGutter} renderGutterCell={renderGutterCell} />
      )}

      {isChange && interactive && (
        // The controls get a row and cell of their own: a hunk is a run of
        // line rows, and a button loose in the rowgroup (or a row nested in a
        // row, which the hunk used to be) is invalid table structure. The cell
        // is absolutely positioned against the hunk, so the row takes no space.
        <div role="row" data-fancy-diff-hunk-actions-row="">
        <div
          role="cell"
          data-fancy-diff-hunk-actions=""
          className="absolute right-1.5 top-1/2 -translate-y-1/2 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
        >
          <Button
            size="xs"
            variant="circle"
            icon="check"
            color={status === "accepted" ? "success" : undefined}
            checked={status === "accepted"}
            aria-label={pendingMode ? "Propose accept" : "Accept change"}
            title={pendingMode ? "Propose accept" : "Accept change"}
            onClick={accept}
            data-fancy-diff-accept={hunk.id}
          />
          <Button
            size="xs"
            variant="circle"
            icon="x"
            warn={status === "rejected"}
            aria-label={pendingMode ? "Propose reject" : "Reject change"}
            title={pendingMode ? "Propose reject" : "Reject change"}
            onClick={reject}
            data-fancy-diff-reject={hunk.id}
          />
        </div>
        </div>
      )}
    </div>
  );
}

function gutterArgs(
  side: "before" | "after" | "both",
  beforeLineNo?: number,
  afterLineNo?: number,
): GutterRenderArgs {
  return { side, beforeLineNo, afterLineNo };
}

/** Split view for add/remove/equal hunks (no intra-line segments). */
function SplitSimple({
  hunk,
  showGutter,
  renderGutterCell,
}: {
  hunk: Hunk;
  showGutter: boolean;
  renderGutterCell: (a: GutterRenderArgs) => ReactNode;
}) {
  return (
    <>
      {hunk.lines.map((line, i) => {
        const leftText = line.side === "before" || line.side === "both" ? line.text : "";
        const rightText = line.side === "after" || line.side === "both" ? line.text : "";
        const leftFilled = line.side === "before" || line.side === "both";
        const rightFilled = line.side === "after" || line.side === "both";
        return (
          <div key={i} className="grid grid-cols-2" role="row">
            <div
              role="cell"
              className={cx(
                "flex items-start gap-1 px-2 py-0.5 min-h-[1.4em] border-r border-[color:var(--fancy-p-neutral-100,var(--color-zinc-100))] dark:border-[color:var(--fancy-p-neutral-800,var(--color-zinc-800))]",
                line.side === "before" && sideBg.remove,
              )}
            >
              {showGutter && renderGutterCell(gutterArgs("before", line.beforeLineNo))}
              {line.side === "before" && <span className="text-[color:var(--fancy-p-danger-500,var(--color-rose-500))] select-none">-</span>}
              <span>{leftFilled ? leftText : ""}</span>
            </div>
            <div
              role="cell"
              className={cx(
                "flex items-start gap-1 px-2 py-0.5 min-h-[1.4em]",
                line.side === "after" && sideBg.add,
              )}
            >
              {showGutter && renderGutterCell(gutterArgs("after", undefined, line.afterLineNo))}
              {line.side === "after" && <span className="text-[color:var(--fancy-p-success-500,var(--color-emerald-500))] select-none">+</span>}
              <span>{rightFilled ? rightText : ""}</span>
            </div>
          </div>
        );
      })}
    </>
  );
}

/** Split view for replace hunks, pairing before/after rows with segment highlights. */
function SplitReplace({
  hunk,
  showGutter,
  renderGutterCell,
}: {
  hunk: Hunk;
  showGutter: boolean;
  renderGutterCell: (a: GutterRenderArgs) => ReactNode;
}) {
  const before = hunk.lines.filter((l) => l.side === "before");
  const after = hunk.lines.filter((l) => l.side === "after");
  const rows = Math.max(before.length, after.length);
  const segs = hunk.segments ?? [];

  return (
    <>
      {Array.from({ length: rows }).map((_, i) => {
        const b = before[i];
        const a = after[i];
        const seg = segs.find((s) => s.pairIndex === i);
        return (
          <div key={i} className="grid grid-cols-2" role="row">
            <div
              role="cell"
              className={cx(
                "flex items-start gap-1 px-2 py-0.5 min-h-[1.4em] border-r border-[color:var(--fancy-p-neutral-100,var(--color-zinc-100))] dark:border-[color:var(--fancy-p-neutral-800,var(--color-zinc-800))]",
                b && sideBg.replaceBefore,
              )}
            >
              {showGutter && renderGutterCell(gutterArgs("before", b?.beforeLineNo))}
              {b && <span className="text-[color:var(--fancy-p-danger-500,var(--color-rose-500))] select-none">-</span>}
              <span>{b ? (seg ? renderSegments(seg.before, "remove") : b.text) : ""}</span>
            </div>
            <div
              role="cell"
              className={cx(
                "flex items-start gap-1 px-2 py-0.5 min-h-[1.4em]",
                a && sideBg.replaceAfter,
              )}
            >
              {showGutter && renderGutterCell(gutterArgs("after", undefined, a?.afterLineNo))}
              {a && <span className="text-[color:var(--fancy-p-success-500,var(--color-emerald-500))] select-none">+</span>}
              <span>{a ? (seg ? renderSegments(seg.after, "add") : a.text) : ""}</span>
            </div>
          </div>
        );
      })}
    </>
  );
}

/** Inline (single-column) view. */
function Inline({
  hunk,
  showGutter,
  renderGutterCell,
}: {
  hunk: Hunk;
  showGutter: boolean;
  renderGutterCell: (a: GutterRenderArgs) => ReactNode;
}) {
  const segs = hunk.segments ?? [];
  let removeIdx = 0;
  let addIdx = 0;
  return (
    <>
      {hunk.lines.map((line, i) => {
        const sign = line.side === "before" ? "-" : line.side === "after" ? "+" : " ";
        const bg =
          line.side === "before"
            ? sideBg.remove
            : line.side === "after"
              ? sideBg.add
              : "";
        let content: ReactNode = line.text;
        if (hunk.type === "replace") {
          if (line.side === "before") {
            const seg = segs.find((s) => s.pairIndex === removeIdx++);
            if (seg) content = renderSegments(seg.before, "remove");
          } else if (line.side === "after") {
            const seg = segs.find((s) => s.pairIndex === addIdx++);
            if (seg) content = renderSegments(seg.after, "add");
          }
        }
        return (
          <div key={i} role="row">
          <div
            role="cell"
            className={cx(
              "flex items-start gap-1 px-2 py-0.5 min-h-[1.4em]",
              bg,
            )}
          >
            {showGutter &&
              renderGutterCell(
                gutterArgs(line.side, line.beforeLineNo, line.afterLineNo),
              )}
            <span
              className={cx(
                "select-none w-3",
                sign === "-" && "text-[color:var(--fancy-p-danger-500,var(--color-rose-500))]",
                sign === "+" && "text-[color:var(--fancy-p-success-500,var(--color-emerald-500))]",
              )}
            >
              {sign}
            </span>
            <span>{content}</span>
          </div>
          </div>
        );
      })}
    </>
  );
}

/** Render intra-line segments with add/remove emphasis. */
function renderSegments(segments: DiffSegment[], emphasis: "add" | "remove"): ReactNode {
  return segments.map((s, i) => {
    if (s.op === "equal") return <span key={i}>{s.text}</span>;
    const cls =
      emphasis === "add"
        ? "bg-[color:var(--fancy-p-success-200,var(--color-emerald-200))]/70 dark:bg-[color:var(--fancy-p-success-400,var(--color-emerald-400))]/25 rounded-sm"
        : "bg-[color:var(--fancy-p-danger-200,var(--color-rose-200))]/70 dark:bg-[color:var(--fancy-p-danger-400,var(--color-rose-400))]/25 rounded-sm";
    return (
      <span key={i} className={cls} data-fancy-diff-seg={s.op}>
        {s.text}
      </span>
    );
  });
}
