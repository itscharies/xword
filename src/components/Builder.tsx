import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { slotKey, useBuilder, type BuilderTool, type Symmetry } from "../hooks/useBuilder.ts";
import { useAuth } from "../hooks/useAuthContext.tsx";
import { useDocumentTitle } from "../hooks/useDocumentTitle.ts";
import { getProfile } from "../lib/profile.ts";
import { showToast } from "../lib/toast.ts";
import { useStuck } from "../hooks/useStuck.ts";
import { localIsoDate, publishPuzzle, updatePuzzle, type Visibility } from "../lib/puzzles.ts";
import { saveSyndicatedPuzzle } from "../lib/syndicated.ts";
import { setLeaveGuard } from "../lib/navGuard.ts";
import type { Puzzle } from "../types.ts";
import { SIZE_LABEL, type PuzzleSource } from "../lib/sources.ts";
import { BuilderGrid } from "./BuilderGrid.tsx";
import { BuilderClues, ClueLinkMenu } from "./BuilderClues.tsx";
import { BuilderSuggestStrip } from "./BuilderSuggestions.tsx";
import { useMediaQuery } from "../hooks/useMediaQuery.ts";
import { MobileKeyboard } from "./MobileKeyboard.tsx";
import { RebusIcon } from "./RebusIcon.tsx";
import { Select, type SelectOption } from "./Select.tsx";
import { BuilderHelp } from "./BuilderHelp.tsx";
import { Modal } from "./Modal.tsx";
import { Tip } from "./Tip.tsx";
import { PublishDialog } from "./PublishDialog.tsx";
import { Logo } from "./Logo.tsx";
import {
  BarBottomIcon,
  BarRightIcon,
  CaretIcon,
  CheckIcon,
  CircleIcon,
  EditIcon,
  InfoIcon,
  LockIcon,
  MirrorDiagIcon,
  MirrorHIcon,
  MirrorVIcon,
  NoSymmetryIcon,
  SaveIcon,
  ShadeIcon,
  SquareIcon,
  SymmetryIcon,
  UnlockIcon,
  ResetIcon,
  UploadIcon,
  UserIcon,
} from "./icons.tsx";

const TOOLS: SelectOption<BuilderTool>[] = [
  { value: "black", label: "Paint", icon: <SquareIcon /> },
  { value: "fill", label: "Fill", icon: <CaretIcon /> },
  { value: "rebus", label: "Rebus", icon: <RebusIcon /> },
  { value: "circled", label: "Circle", icon: <CircleIcon /> },
  { value: "shaded", label: "Shade", icon: <ShadeIcon /> },
  { value: "barRight", label: "Bar →", icon: <BarRightIcon /> },
  { value: "barBottom", label: "Bar ↓", icon: <BarBottomIcon /> },
];

const SYMMETRIES: SelectOption<Symmetry>[] = [
  { value: "rotational", label: "Rotational", icon: <SymmetryIcon /> },
  { value: "horizontal", label: "Horizontal", icon: <MirrorHIcon /> },
  { value: "vertical", label: "Vertical", icon: <MirrorVIcon /> },
  { value: "diagonal", label: "Diagonal", icon: <MirrorDiagIcon /> },
  { value: "none", label: "Asymmetric", icon: <NoSymmetryIcon /> },
];

const KINDS: SelectOption<"crossword" | "cryptic">[] = [
  { value: "crossword", label: "Crossword" },
  { value: "cryptic", label: "Cryptic" },
];

/** "Thursday, 24 December 2026" in the viewer's locale, as the solver's
 *  header shows it. Falls back to the raw text for a non-ISO date. */
function longDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

/** A grid dimension field. Typing only edits a local draft; the grid is
 *  resized when the value is committed — Enter or leaving the field — so
 *  passing through "1" on the way to "13" doesn't crop the grid on the way.
 *  Escape puts the current size back. */
function SizeInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Math.max(1, Math.min(40, Math.floor(Number(draft)) || value));
    setDraft(String(n));
    if (n !== value) onCommit(n);
  };
  return (
    <label className="builder-field">
      <span>{label}</span>
      <input
        className="text-input"
        type="number"
        inputMode="numeric"
        enterKeyHint="done"
        min={1}
        max={40}
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          // Stop the key here: once the field blurs, the page-level grid
          // shortcuts would otherwise take the same Enter as "paint".
          if (e.key === "Enter") {
            e.stopPropagation();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            e.stopPropagation();
            setDraft(String(value));
            // Let the reset land before blur's commit reads the draft.
            const el = e.currentTarget;
            setTimeout(() => el.blur());
          }
        }}
      />
    </label>
  );
}

/** Squares with no letter, or clues with no text — the same rough
 *  completeness check applies whether the puzzle is being exported or
 *  published. */
/** Toggle a markdown marker ("**" bold, "*" italic) around a text field's
 *  selection: wrap it, or unwrap it if it is already wrapped. With nothing
 *  selected the markers go in empty, caret between them. Returns the new
 *  text and the selection to restore. */
function toggleMark(value: string, start: number, end: number, mark: "**" | "*") {
  const before = value.slice(0, start);
  const inner = value.slice(start, end);
  const after = value.slice(end);
  const n = mark.length;
  // Asterisks touching the selection: "**" needs two on each side; "*" needs
  // an odd run, so the stars of a bold span aren't mistaken for italics.
  const runBefore = /\**$/.exec(before)![0].length;
  const runAfter = /^\**/.exec(after)![0].length;
  const marked = (run: number) => (n === 2 ? run >= 2 : run % 2 === 1);
  if (marked(runBefore) && marked(runAfter)) {
    return {
      value: before.slice(0, -n) + inner + after.slice(n),
      start: start - n,
      end: end - n,
    };
  }
  return { value: before + mark + inner + mark + after, start: start + n, end: end + n };
}

function puzzleWarnings(puzzle: Puzzle): string[] {
  const openCells = puzzle.grid.flat().filter((c) => !c.black);
  const missingLetters = openCells.some((c) => !c.solution);
  const missingClues = [...puzzle.clues.across, ...puzzle.clues.down].some(
    (c) => !c.clue.trim(),
  );
  const warnings: string[] = [];
  if (missingLetters) warnings.push("some squares have no letter");
  if (missingClues) warnings.push("some clues are empty");
  return warnings;
}

export function Builder({
  onOpenArchive,
  onOpenAccount,
  editing,
  draftPuzzle,
}: {
  onOpenArchive: () => void;
  onOpenAccount: () => void;
  /** Set when an admin opened this Builder to fix an existing syndicated
   *  puzzle rather than author a new one — see App.tsx's EditPuzzleView. */
  editing?: { source: PuzzleSource; date: string; puzzle: Puzzle };
  /** Set when continuing a puzzle already saved as a draft — see App.tsx's
   *  DraftPuzzleView. Mutually exclusive with `editing`. */
  draftPuzzle?: { id: string; puzzle: Puzzle; visibility: Visibility };
}) {
  const b = useBuilder();
  const { user } = useAuth();
  const sizeIsSquare = b.linked;
  // Same breakpoint as index.css's mobile block.
  const mobile = useMediaQuery("(max-width: 820px)");
  const activeKey = b.activeSlot ? slotKey(b.activeSlot) : null;
  const bodyRef = useRef<HTMLDivElement>(null);
  // Pinned under the status bar → takes the safe-area inset, as the solver's
  // action bar does (index.css).
  const controlsRef = useStuck<HTMLDivElement>();
  const [showPublish, setShowPublish] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  // The clue field, and bold / italic applied to its selection — by the
  // Cmd/Ctrl+B and +I shortcuts, or the B and I buttons a phone shows.
  const clueInput = useRef<HTMLInputElement>(null);
  const applyMark = (mark: "**" | "*") => {
    const el = clueInput.current;
    if (!el || !activeKey) return;
    const next = toggleMark(
      el.value,
      el.selectionStart ?? el.value.length,
      el.selectionEnd ?? el.value.length,
      mark,
    );
    b.setClue(activeKey, next.value);
    // The field is controlled: put the selection back once the new text has
    // been rendered into it.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  };

  // Header line under the title: who, when, and what kind of puzzle.
  const byline = [
    b.author.trim() && `By ${b.author.trim()}`,
    b.editor.trim() && `Edited by ${b.editor.trim()}`,
    b.date && longDate(b.date),
    `${SIZE_LABEL[b.size]} ${b.width}×${b.height}`,
    b.puzzleType === "cryptic" ? "Cryptic" : "Crossword",
  ]
    .filter(Boolean)
    .join(" · ");

  // Mobile: the body is one viewport tall and sticks once the header has
  // scrolled away. When the keyboard bar appears (fill mode) with the header
  // still showing, the bar would ride up over the grid — scroll the header
  // off so the grid is whole, as the solver does on load.
  useLayoutEffect(() => {
    if (!mobile || b.mode !== "fill") return;
    const body = bodyRef.current;
    if (body && body.getBoundingClientRect().top > 1) body.scrollIntoView({ block: "start" });
  }, [mobile, b.mode]);
  const [hasProfile, setHasProfile] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(draftPuzzle?.id ?? null);
  const [draftSaving, setDraftSaving] = useState(false);
  // Reopening something already published/unlisted/etc. via the Solver's
  // "Edit" button, not a fresh or still-unpublished draft — "Save draft"
  // doesn't apply (it would just be a confusing way to unpublish it), and
  // the publish action is really a re-save rather than a first publish.
  // Also true once a puzzle is published from this page: from then on it's
  // the same situation, so the toolbar drops to the one Save button.
  const [publishedHere, setPublishedHere] = useState(false);
  const justPublished = useRef(false);
  const isEditingPublished =
    publishedHere || (draftPuzzle ? draftPuzzle.visibility !== "draft" : false);
  // Flipped when the publish dialog closes, not the moment it succeeds, so
  // its "Published! Share this link" screen doesn't reword itself mid-view.
  const closePublish = () => {
    setShowPublish(false);
    if (justPublished.current) setPublishedHere(true);
  };

  useDocumentTitle(
    editing ? `Fixing: ${editing.puzzle.title}` : "Crossword builder",
  );

  // Load the puzzle being fixed/continued once, replacing whatever local
  // draft was here.
  const imported = useRef(false);
  useEffect(() => {
    if (!imported.current && (editing || draftPuzzle)) {
      imported.current = true;
      b.importPuzzle((editing ?? draftPuzzle)!.puzzle);
    }
  }, [editing, draftPuzzle, b]);

  // A new puzzle is by whoever is signed in until they say otherwise.
  const isNew = !editing && !draftPuzzle;
  const { setDefaultAuthor } = b;
  useEffect(() => {
    if (!user || !isNew) return;
    let live = true;
    getProfile(user.id)
      .then((p) => {
        if (live && p) setDefaultAuthor(p.display_name || p.username);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [user, isNew, setDefaultAuthor]);

  // Nothing is autosaved, so warn before the work would be lost: the native
  // dialog for reload/tab-close, and a confirm for in-app navigation (the
  // logo, back/forward) via the router's leave guard.
  useEffect(() => {
    if (!b.dirty) return;
    setLeaveGuard(() =>
      window.confirm("Leave the builder? Your unsaved changes will be lost."),
    );
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ""; // legacy engines want a returnValue set
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      setLeaveGuard(null);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [b.dirty]);

  const dialogOpen = useRef(false);
  dialogOpen.current = showDetails || showPublish || showReset;

  // Physical keyboard → builder, unless a text field (clue / metadata) is
  // focused, so typing into inputs doesn't leak into the grid.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "SELECT")) return;
      if (dialogOpen.current) return; // a dialog is up: the grid is behind it
      // Space/Enter on a focused button is that button's click, not the
      // grid's "toggle direction" / "paint this square".
      if (el && el.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
      b.handleKeyDown(e);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [b.handleKeyDown]);

  const saveFix = async () => {
    if (!editing || saving) return;
    setSaving(true);
    const { error } = await saveSyndicatedPuzzle(editing.source, editing.date, b.buildPuzzle());
    setSaving(false);
    if (error) showToast(error, "error");
    else {
      showToast("Fix saved");
      b.markClean();
    }
  };

  const saveDraft = async () => {
    if (!user || draftSaving) return;
    setDraftSaving(true);
    const puzzle = b.buildPuzzle();
    const title = puzzle.title.trim() || "Untitled draft";
    const { id, error } = draftId
      ? await updatePuzzle(draftId, title, puzzle, "draft").then((r) => ({ id: draftId, error: r.error }))
      : await publishPuzzle(user.id, title, puzzle, "draft");
    setDraftSaving(false);
    if (error) showToast(error, "error");
    else {
      if (id) setDraftId(id);
      showToast("Draft saved");
      b.markClean();
    }
  };

  const openPublish = () => {
    // First-publishing with the Date field blank dates the puzzle "today" in
    // the author's own timezone — the day it goes live — rather than letting
    // the feed fall back to the (UTC) day the draft row was first created.
    // Written back into builder state so later re-saves keep the same date.
    if (!isEditingPublished && !b.date) b.setDate(localIsoDate());
    // A failed lookup leaves `hasProfile` unknown rather than asserting the
    // user has no profile and sending them to claim one they may well have.
    if (user) getProfile(user.id).then((p) => setHasProfile(Boolean(p))).catch(() => {});
    setShowPublish(true);
  };

  // Sits after Save draft (or after Details when there is none to show).
  const resetButton = (
    <button
      className="btn"
      onClick={() => {
        // Asked in a dialog of our own: native prompts are kept for leaving
        // the page with unsaved work.
        if (b.dirty) setShowReset(true);
        else b.clearDraft();
      }}
      title="Start over with a blank grid"
      aria-label="Reset to a blank grid"
    >
      <ResetIcon />
      <span className="btn-label">Reset</span>
    </button>
  );

  // The selected word's clue: its number (which flips across/down), the
  // clue field, and its links. Above the keyboard on a phone; above the grid
  // on desktop, where the solver's clue banner sits.
  const clueBar = b.activeSlot && activeKey && (
      <div className="builder-bar-clue">
        <div className="builder-bar-clue-row">
          <button
            className="builder-bar-num"
            onClick={b.toggleDirection}
            aria-label={`${b.activeSlot.number} ${b.activeSlot.direction} — switch direction`}
          >
            {b.activeSlot.number}
            {b.activeSlot.direction === "across" ? "A" : "D"}
          </button>
          <input
            ref={clueInput}
            value={b.clueText.get(activeKey) ?? ""}
            placeholder="Write the clue…"
            aria-label="Clue"
            enterKeyHint="done"
            onChange={(e) => b.setClue(activeKey, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Tab") {
                // On to the next word's clue (or back), staying in the field.
                e.preventDefault();
                b.moveToClue(e.shiftKey ? -1 : 1);
              }
              // Cmd/Ctrl+B and +I: markdown bold / italic around the selection.
              const letter = e.key.toLowerCase();
              if ((e.metaKey || e.ctrlKey) && !e.altKey && (letter === "b" || letter === "i")) {
                e.preventDefault();
                applyMark(letter === "b" ? "**" : "*");
                return;
              }
              if (e.key !== "Enter") return;
              e.stopPropagation(); // not the grid's "switch direction"
              e.currentTarget.blur();
            }}
          />
          {/* No Cmd/Ctrl on a phone keyboard: buttons for the same two
              marks. Holding the pointer's default keeps the field focused
              (and its selection, and the keyboard up) through the tap. */}
          {mobile &&
            (["**", "*"] as const).map((mark) => (
              <button
                key={mark}
                className={`builder-bar-mark ${mark === "*" ? "italic" : ""}`}
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyMark(mark)}
                aria-label={mark === "**" ? "Bold" : "Italic"}
              >
                {mark === "**" ? "B" : "I"}
              </button>
            ))}
          <ClueLinkMenu b={b} sourceKey={activeKey} />
        </div>
      </div>
    
  );

  return (
    <div className="app builder">
      <header className="header">
        <div className="header-left">
          <Logo onClick={onOpenArchive} />
          <div className="title-block">
            <h1>
              {editing ? "Fixing: " : ""}
              {b.title.trim() || "Untitled"}
            </h1>
            <div className="byline">{byline}</div>
          </div>
        </div>
        {/* Top-right corner, where the home page keeps its info button. */}
      </header>

      {/* display: contents on desktop. On a phone it's the solver's layout:
          a one-viewport-tall sticky box — toolbar, fitted grid, keyboard
          bar — that the header scrolls away above (index.css). */}
      <div className="builder-body" ref={bodyRef}>
        <div className="builder-controls" ref={controlsRef}>
          {/* What a tap or drag on the grid does. */}
          {/* How the tool picked beside it works. */}
          <BuilderHelp tool={b.tool} mobile={mobile} />
          <div className="builder-field builder-tool">
            <Select label="Tool" value={b.tool} onChange={b.setTool} options={TOOLS} />
          </div>

          {/* Where a painted black square's partner lands — only black
              squares mirror, so it shows with the Paint tool alone. */}
          {b.tool === "black" && (
            <div className="builder-field builder-symmetry">
              <Select
                label="Symmetry"
                value={b.symmetry}
                onChange={b.setSymmetry}
                options={SYMMETRIES.map((o) =>
                  o.value === "diagonal" ? { ...o, disabled: b.width !== b.height } : o,
                )}
              />
            </div>
          )}

          <div className="builder-export">
            <button
              className="btn"
              onClick={() => setShowDetails(true)}
              title="Title, author, date, size and type"
              aria-label="Puzzle details"
            >
              <EditIcon />
              <span className="btn-label">Details</span>
            </button>
            {editing ? (
              <>
                <button className="btn btn-accent" onClick={() => void saveFix()} disabled={saving} aria-label="Save fix">
                  <CheckIcon />
                  <span className="btn-label">{saving ? "Saving…" : "Save fix"}</span>
                </button>
              </>
            ) : user ? (
              <>
                {!isEditingPublished && (
                  <button className="btn" onClick={() => void saveDraft()} disabled={draftSaving} aria-label="Save draft">
                    <SaveIcon />
                    <span className="btn-label">{draftSaving ? "Saving…" : "Save draft"}</span>
                  </button>
                )}
                {/* A published puzzle gets the one Save button: no draft to
                    save, and no Reset — blanking it would overwrite the live
                    puzzle on the next save. */}
                {!isEditingPublished && resetButton}
                <button
                  className="btn btn-accent"
                  onClick={openPublish}
                  aria-label={isEditingPublished ? "Save changes" : "Publish"}
                >
                  {isEditingPublished ? <CheckIcon /> : <UploadIcon />}
                  <span className="btn-label">{isEditingPublished ? "Save changes" : "Publish"}</span>
                </button>
              </>
            ) : (
              <>
                {resetButton}
              <button
                className="btn"
                onClick={onOpenAccount}
                title="Sign in from the Account page to save drafts or publish"
                aria-label="Sign in to save"
              >
                <UserIcon />
                <span className="btn-label">Sign in to save</span>
              </button>
              </>
            )}
          </div>
        </div>

        <div className="main builder-main">
          <div className="board">
            {!mobile && b.mode === "fill" && clueBar}
            <div className="builder-fit">
              <BuilderGrid b={b} />
            </div>
            {/* Word suggestions and autofill, right under the grid. On a
                phone the same row rides above the keyboard (the bar below). */}
            {!mobile && b.mode === "fill" && <BuilderSuggestStrip b={b} />}
          </div>
          {/* Desktop only — the solver's clue list. Clues are written one
              word at a time, in the bar above the grid (or the keyboard). */}
          {!mobile && <BuilderClues b={b} />}
        </div>

        {/* Mobile fill-mode bar: word suggestions, then the active word's
            clue (and its links), then the keyboard. */}
        {b.mode === "fill" && (
          <div className="mobile-bar builder-bar">
            {mobile && <BuilderSuggestStrip b={b} />}
            {mobile && clueBar}
            <MobileKeyboard xw={b} onAnagram={() => {}} />
          </div>
        )}
      </div>

      {showDetails && (
        <Modal title="Puzzle details" onClose={() => setShowDetails(false)}>
          <div className="builder-details">
            <label className="builder-field wide">
              <span>Title</span>
              <input className="text-input" value={b.title} onChange={(e) => b.setTitle(e.target.value)} />
            </label>
            <label className="builder-field">
              <span>Author</span>
              <input className="text-input" value={b.author} onChange={(e) => b.setAuthor(e.target.value)} />
            </label>
            <label className="builder-field">
              <span>Editor</span>
              <input className="text-input" value={b.editor} onChange={(e) => b.setEditor(e.target.value)} />
            </label>
            <label className="builder-field">
              <span>Date</span>
              <input className="text-input" type="date" value={b.date} onChange={(e) => b.setDate(e.target.value)} />
            </label>
            <div className="builder-field">
              <span>Type</span>
              <Select
                label="Type"
                value={b.puzzleType === "cryptic" ? "cryptic" : "crossword"}
                onChange={b.setKind}
                options={KINDS}
              />
            </div>

            {/* Grid size: applied on Enter or on leaving the field. */}
            <div className="builder-group">
              <SizeInput
                label={sizeIsSquare ? "Size" : "Width"}
                value={b.width}
                onCommit={sizeIsSquare ? b.setSize : b.setWidth}
              />
              {!sizeIsSquare && (
                <SizeInput label="Height" value={b.height} onCommit={b.setHeight} />
              )}
              <button
                className="btn icon-btn"
                onClick={b.toggleLink}
                title={
                  sizeIsSquare ? "Square (locked) — click to unlock" : "Unlocked"
                }
                aria-label="Keep the grid square"
                aria-pressed={sizeIsSquare}
              >
                {sizeIsSquare ? <LockIcon /> : <UnlockIcon />}
              </button>
            </div>
            <div className="builder-field">
              <span className="builder-field-head">
                Size class
                <Tip
                  className="tip-up"
                  label="About puzzle sizes"
                  tip="Set by the grid's longer side: Mini up to 7, Midi up to 12, Large up to 18, Extra Large beyond. It's what the feed's Size filter goes by."
                >
                  <span className="builder-info"><InfoIcon /></span>
                </Tip>
              </span>
              <div className="builder-readout">
                {SIZE_LABEL[b.size]}
                <span>
                  {b.width}×{b.height}
                </span>
              </div>
            </div>

            <div className="builder-field wide">
              <span className="builder-field-head">
                Clue lengths
                <Tip
                  className="tip-up"
                  label="About the clue lengths setting"
                  tip="On export, sets each clue's length enumeration like (3,4), split at any bars within the word. Switching to Cryptic turns this on; Crossword turns it off."
                >
                  <span className="builder-info"><InfoIcon /></span>
                </Tip>
              </span>
              <button
                className={`btn ${b.autoEnumerate ? "active" : ""}`}
                onClick={b.toggleAutoEnumerate}
                aria-pressed={b.autoEnumerate}
              >
                (#) {b.autoEnumerate ? "On" : "Off"}
              </button>
            </div>
          </div>
          <button className="btn btn-accent builder-details-done" onClick={() => setShowDetails(false)}>
            Done
          </button>
        </Modal>
      )}

      {showReset && (
        <Modal title="Reset the grid?" onClose={() => setShowReset(false)}>
          <p>This discards your changes and starts a blank grid.</p>
          <div className="modal-actions">
            <button className="btn" onClick={() => setShowReset(false)}>
              Keep editing
            </button>
            <button
              className="btn btn-accent"
              onClick={() => {
                b.clearDraft();
                setShowReset(false);
              }}
            >
              Reset
            </button>
          </div>
        </Modal>
      )}

      {showPublish && (
        <Modal
          title={isEditingPublished ? "Save changes" : "Publish puzzle"}
          onClose={closePublish}
        >
          {hasProfile === false ? (
            <div className="setting-row">
              <p>Set up a username on your Account page before publishing.</p>
              <button className="btn" onClick={onOpenAccount}>
                Go to Account
              </button>
            </div>
          ) : (
            <PublishDialog
              puzzle={b.buildPuzzle()}
              warnings={puzzleWarnings(b.buildPuzzle())}
              onClose={closePublish}
              existingId={draftId}
              republish={isEditingPublished}
              onPublished={(id) => {
                // Remember the row so a later re-publish updates it instead
                // of inserting a duplicate, and the leave warnings stand down.
                setDraftId(id);
                justPublished.current = true;
                b.markClean();
              }}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
