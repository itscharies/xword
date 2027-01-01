import { useState } from "react";
import { ChevronRightIcon } from "./icons.tsx";
import { MOCK_PROFILES, mockCurrentUserId, mockSignIn, mockSignOut } from "../lib/mockSupabase.ts";

/** Dev-only widget, only rendered by App.tsx when VITE_MOCK_BACKEND=1: lets
 *  you flip between signed-out and each seeded fake user to exercise
 *  signed-in/signed-out UI locally, without real OAuth or editing state into
 *  the code by hand. Firing mockSignIn/mockSignOut here reuses the exact
 *  same onAuthStateChange listeners the real app already subscribes
 *  through — see mockSupabase.ts and hooks/useAuthContext.tsx. */
const COLLAPSED_KEY = "xword:mockSwitcherCollapsed";

export function MockAuthSwitcher() {
  const [current, setCurrent] = useState(mockCurrentUserId());
  // It floats over the page's bottom-left corner, so it can be tucked into
  // the margin — remembered, so it stays out of the way across reloads.
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(COLLAPSED_KEY) === "1",
  );
  const collapse = (on: boolean) => {
    setCollapsed(on);
    localStorage.setItem(COLLAPSED_KEY, on ? "1" : "0");
  };

  const onChange = (userId: string) => {
    if (userId) mockSignIn(userId);
    else mockSignOut();
    setCurrent(userId || null);
  };

  if (collapsed) {
    return (
      <button
        className="mock-auth-switcher mock-auth-tab"
        onClick={() => collapse(false)}
        aria-label="Show the mock backend switcher"
        title="Mock backend"
      >
        <ChevronRightIcon />
      </button>
    );
  }

  return (
    <div className="mock-auth-switcher">
      <label>
        Mock backend — signed in as:{" "}
        <select
          className="text-input"
          value={current ?? ""}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Signed out</option>
          {MOCK_PROFILES.map((p) => (
            <option key={p.user_id} value={p.user_id}>
              {p.display_name} (@{p.username})
            </option>
          ))}
        </select>
      </label>
      <button
        className="mock-auth-close"
        onClick={() => collapse(true)}
        aria-label="Hide the mock backend switcher"
      >
        ×
      </button>
    </div>
  );
}
