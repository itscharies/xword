import type { Builder } from "../hooks/useBuilder.ts";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons.tsx";

/** An autofill run's live state: progress, a verdict, or the options to
 *  walk — the count keeps climbing while the search runs, and each option
 *  shows as ghost letters on the grid until accepted. Shown in the
 *  suggestion row, which it takes over. Renders nothing while idle. */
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
          {/* The count, then previous / next to step it. */}
          <span className="autofill-pager">
            <span className="autofill-msg" aria-live="polite">
              {af.index + 1} of {af.count}
              {af.status === "running" && "…"}
            </span>
            <button
              className="btn"
              onClick={() => af.cycle(-1)}
              disabled={af.count < 2}
              aria-label="Previous option"
            >
              <ChevronLeftIcon />
            </button>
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
            className="btn"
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
