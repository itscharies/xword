import { useState, type ReactNode } from "react";
import type { BuilderTool } from "../hooks/useBuilder.ts";
import { HelpIcon } from "./icons.tsx";
import { Modal } from "./Modal.tsx";

type Topic = "paint" | "fill" | "rebus" | "marks";

const topicOf = (tool: BuilderTool): Topic =>
  tool === "black" ? "paint" : tool === "fill" ? "fill" : tool === "rebus" ? "rebus" : "marks";

/** The header's "i" button: how the editor works, opening on the tool in
 *  use (the rest follows underneath). Also carries the word list's credit —
 *  its licence asks for one wherever its words are offered. Wording follows
 *  the layout: the phone has the clue bar and word row above its keyboard,
 *  the desktop has the clue list and panels beside the grid. */
export function BuilderHelp({ tool, mobile }: { tool: BuilderTool; mobile: boolean }) {
  const [open, setOpen] = useState(false);
  const current = topicOf(tool);

  const topics: Record<Topic, { title: string; body: ReactNode }> = {
    paint: {
      title: "Paint — black squares",
      body: (
        <ul>
          <li>Tap a square to make it black, and again to clear it. Drag to paint a run.</li>
          <li>
            <strong>Symmetry</strong> (next to the tool) paints a matching square for
            you: Rotational is the crossword standard; Horizontal and Vertical mirror
            left–right and top–bottom; Diagonal needs a square grid; Asymmetric paints
            only where you tap.
          </li>
          <li>Slots too short to hold a word are marked on the grid as you go.</li>
        </ul>
      ),
    },
    fill: {
      title: "Fill — letters and clues",
      body: (
        <ul>
          <li>
            Tap a square to select its word. Tap the same square again
            {mobile ? ", or the number tab on the clue bar," : ", or press Space,"} to
            switch between across and down.
          </li>
          <li>
            Type to fill the word. A finished word that isn't in the word list is
            flagged on the grid, in case it's a typo.
          </li>
          {mobile ? (
            <li>
              Write the selected word's clue in the bar above the keyboard.{" "}
The <strong>B</strong> and <strong>I</strong> buttons make the selected
              text bold or italic, and the chain button links it to other clues
              ("See 5-Down").
            </li>
          ) : null}
          {mobile ? (
            <li>
              Press and hold a square to select several: keep holding and drag for a
              block, or lift to add that square (or drop it, if it was selected). Tap
              any square to go back to one.
            </li>
          ) : (
            <li>
              Write the selected word's clue in the bar above the grid; Tab moves on
              to the next word, Enter goes back to the grid. The chain button at its end
              links it to other clues ("See 5-Down"). Ctrl/⌘+B and Ctrl/⌘+I make the
              selected text **bold** or *italic*. The lists beside the grid show
              every clue with its letters so far — click one to select that word.
              Shift-click or drag on the grid to select several squares.
            </li>
          )}
          <li>
            <strong>Suggestions</strong>{" "}
            {mobile ? "(the row above the clue)" : "(the row under the grid)"} are words that
            fit the selected word, matching any letters already there, common words
            first. Pick one to write it in
            {mobile ? "." : "; rest the pointer on one for its definition."}
          </li>
          <li>
            <strong>The magic wand</strong> searches for fills of the whole grid,
            starting from the selected word, and shows each as ghost letters.{" "}
            The arrows after the count step through them (the count keeps
            climbing while the search runs); <strong>Accept grid</strong> writes
            the one shown; <strong>Accept word</strong> writes only the selected word
            from it and searches again around that word, so you can take it a word at
            a time; <strong>Dismiss</strong> drops them. A fraction like 3/8 on a ghost
            square is how many of the fills use that letter there, and typing a letter
            narrows the fills the same way.
          </li>
        </ul>
      ),
    },
    rebus: {
      title: "Rebus — several letters in a square",
      body: (
        <ul>
          <li>
            Works like Fill, but each letter you type is added to the selected square
            instead of moving on. Select another square to continue.
          </li>
          <li>Backspace takes the letters off one at a time.</li>
        </ul>
      ),
    },
    marks: {
      title: "Circle, Shade and Bars",
      body: (
        <ul>
          <li>
            Tap or drag across squares to add the mark. Start on a square that already
            has it to remove it instead.
          </li>
          <li>
            Bars draw a thick edge on the right of, or below, a square — the word
            breaks in a barred grid. Clue lengths like (3,4) split at them.
          </li>
        </ul>
      ),
    },
  };

  const order = [current, ...(Object.keys(topics) as Topic[]).filter((t) => t !== current)];

  return (
    <>
      <button
        className="btn icon-btn"
        onClick={() => setOpen(true)}
        title="How the editor works"
        aria-label="How the editor works"
      >
        <HelpIcon />
      </button>
      {open && (
        <Modal title="Using the editor" onClose={() => setOpen(false)}>
          <div className="howto builder-help">
            {order.map((t, i) => (
              <section key={t}>
                <h3>
                  {topics[t].title}
                  {i === 0 && <span className="builder-help-now">In use</span>}
                </h3>
                {topics[t].body}
              </section>
            ))}
            <section>
              <h3>Details and saving</h3>
              <ul>
                <li>
                  <strong>Details</strong> (the pen) holds the title, author, editor,
                  date, grid size and type. A new size applies when you press Enter or
                  leave the field.
                </li>
                <li>
                  <strong>Reset</strong> starts a blank grid. Nothing is saved until you
                  save a draft or publish, so the page warns before you leave with
                  unsaved changes.
                </li>
              </ul>
            </section>
            <p className="howto-dim">
              Words from{" "}
              <a
                href="https://www.spreadthewordlist.com/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Spread the Word(list)
              </a>{" "}
              · CC BY-NC-SA 4.0
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
