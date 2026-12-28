import type { Builder } from "../hooks/useBuilder.ts";
import { ChevronLeftIcon, ChevronRightIcon, WandIcon } from "./icons.tsx";

/** An autofill run's live state: progress, a verdict, or the options to
 *  walk — the count keeps climbing while the search runs, and each option
 *  shows as ghost letters on the grid until accepted. Shared by the desktop
 *  panel and the mobile suggestion row. Renders nothing while idle. */
export function AutofillStatus({ af }: { af: Builder["autofill"] }) {
  return (
    <>
      {af.status === "running" && af.count === 0 && (
        <>
          <span className="autofill-msg" aria-live="polite">
            Searching for fills…
            {af.nodes >= 1_000_000
              ? ` ${(af.nodes / 1_000_000).toFixed(1)}M words tried`
              : af.nodes >= 1000
                ? ` ${Math.round(af.nodes / 1000)}k words tried`
                : ""}
          </span>
          <button className="btn" onClick={af.dismiss}>
            Cancel
          </button>
        </>
      )}

      {af.status === "done" && af.error && (
        <>
          <span className="autofill-msg">Autofill failed: {af.error}</span>
          <button className="btn" onClick={af.dismiss}>
            OK
          </button>
        </>
      )}

      {af.status === "done" && !af.error && af.count === 0 && (
        <>
          <span className="autofill-msg">
            No combination of words completes this grid — try freeing up some
            letters.
          </span>
          <button className="btn" onClick={af.dismiss}>
            OK
          </button>
        </>
      )}

      {!af.error && af.count > 0 && (
        <>
          {/* Previous / next sit either side of the count they step. */}
          <span className="autofill-pager">
            <button
              className="btn"
              onClick={() => af.cycle(-1)}
              disabled={af.count < 2}
              aria-label="Previous option"
            >
              <ChevronLeftIcon />
            </button>
            <span className="autofill-msg" aria-live="polite">
              {af.index + 1} of {af.count}
              {af.status === "running" && "…"}
            </span>
            <button
              className="btn"
              onClick={() => af.cycle(1)}
              disabled={af.count < 2}
              aria-label="Next option"
            >
              <ChevronRightIcon />
            </button>
          </span>
          <button
            className="btn"
            onClick={() => af.accept("word")}
            disabled={!af.canAcceptWord}
            title="Write only the selected word from this fill"
          >
            Accept word
          </button>
          <button
            className="btn autofill-accept"
            onClick={() => af.accept("grid")}
            title="Write this whole fill into the grid"
          >
            Accept grid
          </button>
          <button className="btn" onClick={af.dismiss}>
            Dismiss
          </button>
        </>
      )}
    </>
  );
}

/** The "fill it in for me" strip under the builder grid (desktop): start a
 *  search, then walk the fills as they stream in and accept one — all of
 *  it, or just its word for the selected slot. Ghost letters that vary across the options carry the
 *  shown letter's share of the fills, e.g. "3/8". */
export function BuilderAutofill({ b }: { b: Builder }) {
  const af = b.autofill;
  if (b.mode !== "fill") return null;

  return (
    <div className="builder-autofill">
      {af.status === "idle" && (
        <button
          className="btn autofill-btn"
          onClick={af.start}
          disabled={!af.canStart}
          title={
            af.canStart
              ? "Search the word list for fills that complete the grid, branching out from the selected word"
              : "No empty squares to fill"
          }
        >
          <span className="btn-icon">
            <WandIcon />
          </span>
          Fill it in for me
        </button>
      )}
      <AutofillStatus af={af} />
    </div>
  );
}
