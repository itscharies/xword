// Monochrome line icons (inherit currentColor). Paired with the Check /
// Reveal / Anagram / Reset text labels on desktop; replace them on mobile.
//
// Sharp throughout, to sit with the sharp-edged type: square stroke ends,
// mitred corners, and no rounded rectangles. Only what is round by nature
// stays round (heads, rings, the speech bubble). A line whose end
// lands on another path's corner takes `butt` (see `flush`) so its square
// cap doesn't poke out past that corner.

const base = {
  viewBox: "0 0 24 24",
  width: 20,
  height: 20,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinecap: "square" as const,
  strokeLinejoin: "miter" as const,
  "aria-hidden": true,
};
const flush = { strokeLinecap: "butt" as const };

export const CheckIcon = () => (
  <svg {...base}>
    <path d="M4 12.5l5 5L20 6.5" />
  </svg>
);

export const EyeIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12z" />
    <circle cx="12" cy="12" r="3.1" fill="currentColor" stroke="none" />
  </svg>
);

// The arrowhead's corner sits on the arc's end, with its legs square to the
// page. The tail starts at the circle's leftmost point, so its cut end is
// level.
export const ResetIcon = () => (
  <svg {...base}>
    <path d="M3.5 12A8.5 8.5 0 1 0 5.26 6.83" {...flush} />
    <path d="M5.26 2.83v4h4" />
  </svg>
);

// Shuffle / anagram: two crossing arrows (Feather "shuffle").
export const AnagramIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M16 3h5v5" />
    <path d="M4 4l5 5" />
    <path d="M15 15l6 6" {...flush} />
    <path d="M21 16v5h-5" />
    <path d="M4 20L21 3" {...flush} />
  </svg>
);

// Account / sign-in: a simple person silhouette.
export const UserIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <circle cx="12" cy="7.5" r="4" />
    <path d="M5 20a7 7 0 0 1 14 0" />
  </svg>
);

// Follow: a person with a plus (Feather "user-plus").
export const UserPlusIcon = () => (
  <svg {...base}>
    <circle cx="9" cy="8" r="4" />
    <path d="M2 21a7 7 0 0 1 14 0" />
    <path d="M19 8v6M16 11h6" />
  </svg>
);

// Unfollow: a person with a minus (Feather "user-minus").
export const UserMinusIcon = () => (
  <svg {...base}>
    <circle cx="9" cy="8" r="4" />
    <path d="M2 21a7 7 0 0 1 14 0" />
    <path d="M16 11h6" />
  </svg>
);

// Solve together: two people (Feather "users").
export const PeopleIcon = () => (
  <svg {...base}>
    <circle cx="9" cy="8" r="4" />
    <path d="M2 21a7 7 0 0 1 14 0" />
    <path d="M16 4.5a4 4 0 0 1 0 7" />
    <path d="M18.5 14.5a7 7 0 0 1 3.5 6" />
  </svg>
);

// Edit: a pencil (Feather "edit-2").
export const EditIcon = () => (
  <svg {...base}>
    <path d="M17 3l4 4L7.5 20.5 2 22l1.5-5.5z" />
  </svg>
);

// Fill tool: a text caret (I-beam) — typing letters into the grid. The pen
// above is kept for "edit details".
export const CaretIcon = () => (
  <svg {...base}>
    <path d="M12 5v14" {...flush} />
    <path d="M8 4h8M8 20h8" />
  </svg>
);

// Comment thread: a speech bubble (Feather "message-circle").
// The tail's tip is pulled in from Feather's (3, 21): a mitred corner runs
// well past its point, and from there it stuck out as a spike.
export const CommentIcon = () => (
  <svg {...base}>
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L4.5 19.5l.4-4.2a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
  </svg>
);

// Send: a paper plane (Feather "send").
export const SendIcon = () => (
  <svg {...base}>
    <path d="M22 2L11 13" {...flush} />
    <path d="M22 2l-7 20-4-9-9-4 20-7z" />
  </svg>
);

// Delete: a trash can (Feather "trash-2").
export const DeleteIcon = () => (
  <svg {...base}>
    <path d="M3 6h18" />
    <path d="M8 6V2h8v4" />
    <path d="M19 6l-1 16H6L5 6" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </svg>
);

// Filter: a solid funnel.
export const FilterIcon = () => (
  <svg viewBox="0 0 512 512" width={16} height={16} fill="currentColor" stroke="none" aria-hidden>
    <path d="M8 36h496v56L320 320v168l-128-64V320L8 92z" />
  </svg>
);

// Info: circled "i" (Feather "info").
export const InfoIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M12 11.3v5.7" />
    <circle cx="12" cy="7.4" r="1.3" fill="currentColor" stroke="none" />
  </svg>
);

// Link: two chain links (Feather "link") — a clue tied to another clue.
export const LinkIcon = () => (
  <svg {...base} {...flush}>
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </svg>
);

// Help: circled "?" — the info icon's sibling, for "how does this work".
export const HelpIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M9.3 9.4a2.7 2.7 0 1 1 4.3 2.2c-1 .7-1.6 1.2-1.6 2.3" strokeLinecap="butt" />
    <circle cx="12" cy="17" r="1.3" fill="currentColor" stroke="none" />
  </svg>
);

// Settings: a gear with seven flat-topped, tapered teeth, drawn as straight edges so
// it stays sharp like the rest of the set; only the hub is round. It fills
// nearly the whole box: a toothed ring reads smaller than a solid shape.
export const SettingsIcon = () => (
  <svg {...base} strokeWidth={2.2}>
    <circle cx="12" cy="12" r="2.9" />
    <path d="M9.89 5.01L10.53 1.81L13.47 1.81L14.11 5.01L16.15 5.99L19.05 4.5L20.89 6.79L18.78 9.29L19.28 11.5L22.27 12.84L21.61 15.7L18.34 15.61L16.93 17.38L17.75 20.55L15.1 21.82L13.13 19.21L10.87 19.21L8.9 21.82L6.25 20.55L7.07 17.38L5.66 15.61L2.39 15.7L1.73 12.84L4.72 11.5L5.22 9.29L3.11 6.79L4.95 4.5L7.85 5.99z" />
  </svg>
);

export const PlayIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <path d="M6.5 3.5v17L20.5 12z" />
  </svg>
);

export const PauseIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <rect x="6" y="4" width="4" height="16" />
    <rect x="14" y="4" width="4" height="16" />
  </svg>
);

export const FullscreenIcon = () => (
  <svg {...base}>
    <path d="M8 3H3v5" />
    <path d="M16 3h5v5" />
    <path d="M21 16v5h-5" />
    <path d="M3 16v5h5" />
  </svg>
);

export const FullscreenExitIcon = () => (
  <svg {...base}>
    <path d="M9 3v5H4" />
    <path d="M15 3v5h5" />
    <path d="M15 21v-5h5" />
    <path d="M9 21v-5H4" />
  </svg>
);

// Lock / unlock (Feather "lock" / "unlock") — the Builder's square-grid toggle.
export const LockIcon = () => (
  <svg {...base}>
    <rect x="4" y="11" width="16" height="10" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);
export const UnlockIcon = () => (
  <svg {...base}>
    <rect x="4" y="11" width="16" height="10" />
    <path d="M7 11V7a5 5 0 0 1 9.5-2.2" />
  </svg>
);

// Paint mode: a solid square, echoing the black grid squares it paints.
export const SquareIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <rect x="5" y="5" width="14" height="14" />
  </svg>
);

// Symmetry: a diagonal with corner brackets at each end.
export const SymmetryIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M7 17L17 7" {...flush} />
    <path d="M7 13v4h4" />
    <path d="M17 11V7h-4" />
  </svg>
);

// The mirror symmetries: the axis, with a black square either side of it.
// "None" is one square on its own.
const block = { fill: "currentColor", stroke: "none" };
export const MirrorHIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M12 3v18" {...flush} />
    <rect x="3" y="8" width="5" height="8" {...block} />
    <rect x="16" y="8" width="5" height="8" {...block} />
  </svg>
);
export const MirrorVIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M3 12h18" {...flush} />
    <rect x="8" y="3" width="8" height="5" {...block} />
    <rect x="8" y="16" width="8" height="5" {...block} />
  </svg>
);
export const MirrorDiagIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M4 4l16 16" {...flush} />
    <rect x="14" y="4" width="6" height="6" {...block} />
    <rect x="4" y="14" width="6" height="6" {...block} />
  </svg>
);
export const NoSymmetryIcon = () => (
  <svg {...base} strokeWidth={2}>
    <rect x="4" y="4" width="16" height="16" />
    <rect x="7" y="7" width="5" height="5" {...block} />
  </svg>
);

// Circle decoration toggle: a plain ring.
export const CircleIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="8" />
  </svg>
);

// Shade decoration toggle: a squared-off grid.
export const ShadeIcon = () => (
  <svg {...base} strokeWidth={2}>
    <rect x="4" y="4" width="16" height="16" />
    <path d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16" />
  </svg>
);

// Bar-right / bar-bottom decoration toggles: a square with one thick edge.
export const BarRightIcon = () => (
  <svg {...base} strokeWidth={2}>
    <rect x="4" y="4" width="16" height="16" />
    <path d="M17 4v16" strokeWidth={3.6} />
  </svg>
);
export const BarBottomIcon = () => (
  <svg {...base} strokeWidth={2}>
    <rect x="4" y="4" width="16" height="16" />
    <path d="M4 17h16" strokeWidth={3.6} />
  </svg>
);

// Save: a floppy disk (Feather "save").
export const SaveIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M3 3h13l5 5v13H3z" />
    <path d="M17 21v-8H7v8" />
    <path d="M7 3v5h8" />
  </svg>
);

// Upload / download (Feather "upload" / "download") — publish, import, export.
export const UploadIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M12 16V4" {...flush} />
    <path d="M6.5 9.5L12 4l5.5 5.5" />
    <path d="M4 16.5V21h16v-4.5" />
  </svg>
);
export const DownloadIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M12 4v12" {...flush} />
    <path d="M6.5 11l5.5 5.5L17.5 11" />
    <path d="M4 16.5V21h16v-4.5" />
  </svg>
);

// Theme controls: sun / moon / half-circle ("system").
export const SunIcon = () => (
  <svg {...base} strokeWidth={2}>
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2.5v2.3M12 19.2v2.3M4.4 4.4l1.6 1.6M18 18l1.6 1.6M2.5 12h2.3M19.2 12h2.3M4.4 19.6l1.6-1.6M18 6l1.6-1.6" />
  </svg>
);
export const MoonIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <path d="M20.5 14.7A8.5 8.5 0 1 1 9.3 3.5a7 7 0 0 0 11.2 11.2z" />
  </svg>
);
export const SystemIcon = () => (
  <svg {...base} strokeWidth={2}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
  </svg>
);

// Magic wand with sparkles, for the builder's autofill button.
export const WandIcon = () => (
  <svg {...base} strokeWidth={2}>
    <path d="M3 21L14.5 9.5" />
    <path d="M16.5 7.5L19 5" />
    <path d="M19 11.5v5" />
    <path d="M16.5 14h5" />
    <path d="M8.5 2.5v4" />
    <path d="M6.5 4.5h4" />
  </svg>
);

// Disclosure caret on the Toolbar's dropdown buttons. 16px with a 3 stroke
// draws a 2px line — the weight of the 20px icon at the button's other end.
export const ChevronDownIcon = () => (
  <svg {...base} width={16} height={16} strokeWidth={3}>
    <path d="M5 9l7 7 7-7" />
  </svg>
);

// Previous / next (the autofill option pager) — ChevronDownIcon, turned.
export const ChevronLeftIcon = () => (
  <svg {...base} width={16} height={16} strokeWidth={3}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
);
export const ChevronRightIcon = () => (
  <svg {...base} width={16} height={16} strokeWidth={3}>
    <path d="M9 5l7 7-7 7" />
  </svg>
);

// Mobile keyboard's backspace key.
export const BackspaceIcon = () => (
  // Sized to sit with the key letters beside it (.kb-face: Figtree 700 at
  // 17px): a 2.3 stroke at 22px, a touch under the letters' ~2.4px stem.
  // The X sits in the square part (x 9–22), nudged half a unit left of its
  // centre toward the point so it looks centred by eye.
  <svg {...base} width={22} height={22} strokeWidth={2.3}>
    <path d="M9 5h13v14H9l-6-7z" />
    <path d="M13 10l4 4M17 10l-4 4" />
  </svg>
);

// Anagram (mobile key): letters arranged in a circle, echoing the helper's
// circle view of the scrambled tiles.
export const AnagramCircleIcon = () => {
  const letters = ["A", "B", "C", "D", "E"];
  const c = 14;
  const r = 9;
  return (
    <svg
      {...base}
      width={24}
      height={24}
      viewBox="0 0 28 28"
      fill="currentColor"
      stroke="none"
    >
      {letters.map((ch, i) => {
        const a = (i / letters.length) * 2 * Math.PI - Math.PI / 2;
        return (
          <text
            key={ch}
            x={c + Math.cos(a) * r}
            y={c + Math.sin(a) * r}
            fontSize="10"
            fontWeight="800"
            textAnchor="middle"
            dominantBaseline="central"
          >
            {ch}
          </text>
        );
      })}
    </svg>
  );
};
