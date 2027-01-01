import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import type { PuzzleSource } from "../lib/sources.ts";
import {
  SOURCES,
  SOURCE_ORDER,
  SOURCE_SHORT,
  PAPERS,
  TYPES,
  TYPE_LABEL,
  SIZES,
  SIZE_LABEL,
  SIZE_ORDER,
  sizeOfPattern,
  puzzleTheme,
} from "../lib/sources.ts";
import { patternOf } from "../lib/pattern.ts";
import { getFilters, setFilters, type Filters } from "../lib/theme.ts";
import type { FeedFilter } from "../lib/puzzles.ts";
import { Modal } from "./Modal.tsx";
import { ThemeControls } from "./ThemeControls.tsx";
import { SaveDataControls } from "./SaveDataControls.tsx";
import { UpdateLog } from "./UpdateLog.tsx";
import { HowToPlay } from "./HowToPlay.tsx";
import { AboutPuzzles } from "./AboutPuzzles.tsx";
import {
  CheckIcon,
  DeleteIcon,
  DownloadIcon,
  FilterIcon,
  InfoIcon,
  PeopleIcon,
  SettingsIcon,
  UserIcon,
} from "./icons.tsx";
import { JoinSessionDialog } from "./JoinSessionDialog.tsx";
import { sessionsEnabled } from "../lib/session.ts";
import { isRestoring } from "../lib/navScroll.ts";
import { ArchiveDaySkeleton, ArchiveSkeleton, Sk } from "./Skeleton.tsx";
import { loadCommunityProgress, loadProgress, type Progress } from "../lib/storage.ts";
import { useAuth } from "../hooks/useAuthContext.tsx";
import { useFlyout } from "../hooks/useFlyout.ts";
import { useDocumentTitle } from "../hooks/useDocumentTitle.ts";
import { useProfile } from "../hooks/useProfile.ts";
import { useConnState } from "../hooks/useConnState.ts";
import { useMediaQuery } from "../hooks/useMediaQuery.ts";
import { TOUCH_QUERY, useSwipeActions, type SwipeAction } from "../hooks/useSwipeActions.ts";
import { markSolved, type ProgressTarget } from "../lib/markSolved.ts";
import { getConnState } from "../lib/online.ts";
import { withTimeout } from "../lib/timeout.ts";
import { listArchivePage, getPuzzleById, type ArchiveFeedItem, type MutualProgress } from "../lib/puzzles.ts";
import { getSyndicatedPuzzle } from "../lib/syndicated.ts";
import {
  listOfflinePuzzles,
  removePuzzleOffline,
  saveCommunityOffline,
  saveSyndicatedOffline,
  syndicatedOfflineKey,
  communityOfflineKey,
  getOfflineStoreError,
  onOfflineStoreError,
  readOfflineIndex,
  isOfflineStoreMigrated,
  type CachedPuzzle,
  type OfflineIndexEntry,
} from "../lib/offlineCache.ts";
import { Avatar } from "./Avatar.tsx";
import { AvatarStack } from "./AvatarStack.tsx";
import { Card } from "./Card.tsx";
import { GridThumb } from "./GridThumb.tsx";
import { PaperLogo } from "./PaperLogo.tsx";

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

const PROGRESS_STATUSES = ["Complete", "In progress", "Not started"] as const;

/** Days revealed per page — the archive loads and shows a week at a time. */
const DAYS_PER_PAGE = 7;
/** Rows per backend request: comfortably a week of ~11-puzzle days, so a
 *  week's page usually costs a single round-trip. */
const FETCH_PAGE_SIZE = 90;

/** Most requests one load (the first, or a Show more) will make before
 *  handing back whatever it has. With the filtering done in the query a
 *  load is one or two; this only bites when the browser has to do the
 *  narrowing itself — the Progress filter, which lives in localStorage, or a
 *  backend that predates the feed's filter arguments — and matches are
 *  sparse. Show more then carries on from where the search stopped. */
const MAX_PAGES_PER_LOAD = 6;

/** Distinct days in a fetched batch that hold a match and are provably
 *  complete: while more rows may follow, the oldest fetched day could still
 *  be cut by the row-based page boundary, so it doesn't count until a row
 *  from an older day (or the feed's end) confirms it. Counting days *with a
 *  match*, not days fetched, is what lets a sparse filter load until it has
 *  a page worth showing. */
function completeDayCount(
  list: ArchiveFeedItem[],
  more: boolean,
  matches: (it: ArchiveFeedItem) => boolean,
): number {
  const dates = new Set(list.filter(matches).map((it) => it.isoDate));
  const oldest = list[list.length - 1]?.isoDate;
  return more && oldest !== undefined && dates.has(oldest) ? dates.size - 1 : dates.size;
}

/** The community entries in the Sources filter row — they sit beside the
 *  paper names and behave the same way (multi-select include; an empty
 *  selection means everything shows). */
const FOLLOWING_CHIP = "Following";
const MINE_CHIP = "Your puzzles";
const COMMUNITY_CHIPS: string[] = [FOLLOWING_CHIP, MINE_CHIP];

function progressStatus(prog: Progress | null): (typeof PROGRESS_STATUSES)[number] {
  if (prog?.completed) return "Complete";
  if (prog && (prog.filled ?? 0) > 0) return "In progress";
  return "Not started";
}

/** A labelled row of multi-select filter chips ("All" plus each option —
 *  any number of options can be on at once), used inside the filters modal. */
function FilterChips({
  label,
  options,
  values,
  onToggle,
  onClear,
}: {
  label: string;
  options: string[];
  values: string[];
  onToggle: (v: string) => void;
  onClear: () => void;
}) {
  // Nothing to filter on if there's only one option.
  if (options.length < 2) return null;
  return (
    <div className="setting-row">
      <span className="setting-label">{label}</span>
      <div className="filter-chip-group" role="group" aria-label={label}>
        <button
          className={`filter-chip ${values.length === 0 ? "on" : ""}`}
          onClick={onClear}
          role="checkbox"
          aria-checked={values.length === 0}
        >
          All
        </button>
        {options.map((opt) => (
          <button
            key={opt}
            className={`filter-chip ${values.includes(opt) ? "on" : ""}`}
            onClick={() => onToggle(opt)}
            role="checkbox"
            aria-checked={values.includes(opt)}
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The puzzle archive: one merged, backend-paginated feed of syndicated and
 *  community puzzles, grouped into a section per date, with Sources/Type/Size/
 *  Progress filters and a show/hide toggle for puzzles from people you
 *  follow — they sort ahead of syndicated puzzles on a shared day rather
 *  than living in a separate section. */
/** The feed as the archive last showed it, kept across unmounts so a
 *  Back/Forward return can pick up where it left off (see `restored`). */
let feedCache: {
  key: string;
  items: ArchiveFeedItem[];
  cursor: string | null;
  hasMore: boolean;
  visibleDays: number;
  at: number;
} | null = null;
const FEED_CACHE_MAX_AGE = 6 * 60 * 60 * 1000;

export function Archive({
  onPick,
  onOpenAccount,
  onOpenPuzzle,
  onJoinSession,
}: {
  onPick: (source: PuzzleSource, date: string) => void;
  onOpenAccount: () => void;
  onOpenPuzzle: (id: string) => void;
  onJoinSession: (sessionId: string) => void;
}) {
  const [showSettings, setShowSettings] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const { user } = useAuth();
  const profile = useProfile();
  useDocumentTitle("");

  // Which puzzles are saved for offline play, loaded once (a batch scan)
  // rather than per-tile — tiles just read `offlineKeys.has(key)` and call
  // `refreshOffline` after saving/removing, instead of each doing its own
  // async store round-trip. The full list doubles as the offline fallback
  // view below, when the feed itself couldn't be fetched. Re-read on resume
  // too: each read opens the store afresh (lib/cacheStore.ts), so a store
  // that went away while the app was backgrounded gets a clean retry. Null
  // until the first read settles — offline that read can take the store's
  // full 6 s of timeouts, and an empty array in the meantime would have the
  // fallback tell the user they have nothing saved.
  const [offlinePuzzles, setOfflinePuzzles] = useState<CachedPuzzle[] | null>(null);
  const offlineKeys = useMemo(() => new Set((offlinePuzzles ?? []).map((p) => p.key)), [offlinePuzzles]);
  const [storeError, setStoreError] = useState<string | null>(getOfflineStoreError);
  const refreshOffline = () => {
    listOfflinePuzzles().then(setOfflinePuzzles);
  };
  useEffect(() => {
    refreshOffline();
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshOffline();
    };
    window.addEventListener("xword:offline-changed", refreshOffline);
    document.addEventListener("visibilitychange", onVisible);
    const unsubscribe = onOfflineStoreError(setStoreError);
    return () => {
      window.removeEventListener("xword:offline-changed", refreshOffline);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
    };
  }, []);
  const online = useConnState() === "online";

  // Touch devices swipe tiles instead of tapping a hover-revealed toggle; one
  // matchMedia listener here, passed down, rather than one per tile.
  const swipe = useMediaQuery(TOUCH_QUERY);
  // Bumped after a tile flips its solved flag. Tiles and the progress filter
  // read localStorage synchronously during render, so without this nothing
  // would re-run until the next unrelated re-render.
  const [progressVersion, bumpProgress] = useReducer((n: number) => n + 1, 0);

  // Kept as one state object (rather than separate useState calls per field)
  // so every update — including "toggle one item in an array" — reads and
  // persists from the same up-to-date snapshot. Doing that as independent
  // setPapers/setTypes calls bit us before: each persisted using the other's
  // stale pre-update closure value, so whichever call ran last silently won
  // and could resurrect an already-cleared filter in localStorage.
  const [filters, setFiltersState] = useState(getFilters);
  const { papers: rawPapers, types, sizes, progress } = filters;
  // Signed out, the community chips aren't offered — drop any persisted
  // ones too, so a stale selection can't silently hide every paper.
  const papers = user ? rawPapers : rawPapers.filter((p) => !COMMUNITY_CHIPS.includes(p));

  // Which community rows the backend should even return. An empty Sources
  // selection means "no filter", so both kinds stay in; otherwise each kind
  // needs its chip. Paper chips alone don't refetch — they only narrow the
  // syndicated side, which is done client-side below.
  const includeFollowing = papers.length === 0 || papers.includes(FOLLOWING_CHIP);
  const includeMine = papers.length === 0 || papers.includes(MINE_CHIP);

  const togglePaper = (p: string) => {
    setFiltersState((f) => {
      const papers = f.papers.includes(p) ? f.papers.filter((x) => x !== p) : [...f.papers, p];
      const next = { ...f, papers };
      setFilters(next);
      return next;
    });
  };
  const toggleType = (t: string) => {
    setFiltersState((f) => {
      const types = f.types.includes(t) ? f.types.filter((x) => x !== t) : [...f.types, t];
      const next = { ...f, types };
      setFilters(next);
      return next;
    });
  };
  const clearPapers = () => {
    setFiltersState((f) => {
      const next = { ...f, papers: [] };
      setFilters(next);
      return next;
    });
  };
  const clearTypes = () => {
    setFiltersState((f) => {
      const next = { ...f, types: [] };
      setFilters(next);
      return next;
    });
  };
  const toggleSize = (z: string) => {
    setFiltersState((f) => {
      const sizes = f.sizes.includes(z) ? f.sizes.filter((x) => x !== z) : [...f.sizes, z];
      const next = { ...f, sizes };
      setFilters(next);
      return next;
    });
  };
  const clearSizes = () => {
    setFiltersState((f) => {
      const next = { ...f, sizes: [] };
      setFilters(next);
      return next;
    });
  };
  const toggleProgress = (p: string) => {
    setFiltersState((f) => {
      const progress = f.progress.includes(p) ? f.progress.filter((x) => x !== p) : [...f.progress, p];
      const next = { ...f, progress };
      setFilters(next);
      return next;
    });
  };
  const clearProgress = () => {
    setFiltersState((f) => {
      const next = { ...f, progress: [] };
      setFilters(next);
      return next;
    });
  };
  const clearFilters = () => {
    const next: Filters = { papers: [], types: [], sizes: [], progress: [] };
    setFiltersState(next);
    setFilters(next);
  };

  // What the feed query itself can narrow to — everything but Progress,
  // which lives in this browser's localStorage. A syndicated puzzle's paper
  // and type are both properties of its source, so the Sources and Type rows
  // fold into one list of sources; community puzzles take the type directly.
  const feedFilter = useMemo<FeedFilter | null>(() => {
    const paperNames = papers.filter((p) => !COMMUNITY_CHIPS.includes(p));
    const narrowsSources = papers.length > 0 || types.length > 0;
    const filter: FeedFilter = {
      sources: narrowsSources
        ? SOURCE_ORDER.filter(
            (s) =>
              (papers.length === 0 || paperNames.includes(SOURCES[s].paper)) &&
              (types.length === 0 || types.includes(SOURCES[s].type)),
          )
        : null,
      cryptic: types.length === 1 ? types[0] === "Cryptic" : null,
      sizes: sizes.length > 0 ? SIZE_ORDER.filter((z) => sizes.includes(SIZE_LABEL[z])) : null,
    };
    return filter.sources || filter.cryptic !== null || filter.sizes ? filter : null;
  }, [papers, types, sizes]);
  // Every filter change reloads from the top: the rows the query returns
  // depend on it, and a sparse filter needs older pages than are buffered.
  const filterKey = JSON.stringify([papers, types, sizes, progress]);

  // The progress filter applies to every item, community or syndicated —
  // they just look their status up from a different store (keyed by puzzle
  // id for community, source/date for syndicated).
  const matchesProgress = (prog: Progress | null) =>
    progress.length === 0 || progress.includes(progressStatus(prog));

  // The full filter, applied here as well as in the query: Progress can
  // only be checked here, and a backend that predates the query's filter
  // arguments sends everything. A puzzle whose grid the feed didn't send
  // can't be sized, so it's let through rather than hidden.
  const matches = (it: ArchiveFeedItem): boolean => {
    if (sizes.length > 0) {
      const size = sizeOfPattern(it.pattern);
      if (size && !sizes.includes(SIZE_LABEL[size])) return false;
    }
    if (it.kind === "syndicated") {
      const meta = SOURCES[it.source!];
      if (papers.length > 0 && !papers.includes(meta.paper)) return false;
      if (types.length > 0 && !types.includes(meta.type)) return false;
      return matchesProgress(loadProgress(it.source!, it.puzzleDate!));
    }
    if (types.length > 0 && !types.includes(TYPE_LABEL[it.type ?? "regular"])) return false;
    if (papers.length > 0) {
      const mine = !!user && it.authorProfile?.user_id === user.id;
      if (!papers.includes(mine ? MINE_CHIP : FOLLOWING_CHIP)) return false;
    }
    return matchesProgress(loadCommunityProgress(it.id));
  };

  // Coming back with Back/Forward, start from the feed this view had when it
  // was left (same filters and account) instead of refetching the first
  // week: the scroll offset being restored only means the same place if the
  // same days — including any Show more — are there on the first frame.
  const feedKey = JSON.stringify([includeFollowing, includeMine, filterKey, user?.id, online]);
  const [restored] = useState(() =>
    isRestoring() && feedCache?.key === feedKey && Date.now() - feedCache.at < FEED_CACHE_MAX_AGE
      ? feedCache
      : null,
  );
  const [items, setItems] = useState<ArchiveFeedItem[]>(restored?.items ?? []);
  const [cursor, setCursor] = useState<string | null>(restored?.cursor ?? null);
  const [hasMore, setHasMore] = useState(restored?.hasMore ?? true);
  const [loading, setLoading] = useState(!restored);
  const [loadingMore, setLoadingMore] = useState(false);
  const [visibleDays, setVisibleDays] = useState(restored?.visibleDays ?? DAYS_PER_PAGE);

  /** Fetch pages until `target` complete days with a match are buffered
   *  (or the feed ends, or the load's request budget runs out), returning
   *  the accumulated state — the caller decides whether to
   *  commit it, so a reload that starts mid-fetch can drop the stale run. */
  const fetchDays = async (
    target: number,
    from: { items: ArchiveFeedItem[]; cursor: string | null; hasMore: boolean },
  ): Promise<{ items: ArchiveFeedItem[]; cursor: string | null; hasMore: boolean; failed: boolean }> => {
    // Skip the doomed round-trip when already known offline — listArchivePage
    // would otherwise still attempt (and wait out) a network request that
    // Supabase's client normalizes into an empty result anyway.
    if (getConnState() === "offline") return { ...from, hasMore: false, failed: true };
    let { items: acc, cursor: cur, hasMore: more } = from;
    let failed = false;
    let pages = 0;
    try {
      while (more && completeDayCount(acc, more, matches) < target && pages++ < MAX_PAGES_PER_LOAD) {
        // Bounded here as well as by the query's own abort signal: the
        // client awaits a token refresh *before* the request, and offline
        // that alone can take ~25 s (see lib/timeout.ts).
        const { items: page, nextCursor, failed: pageFailed } = await withTimeout(
          listArchivePage({
            cursor: cur,
            pageSize: FETCH_PAGE_SIZE,
            includeFollowing,
            includeMine,
            filter: feedFilter,
          }),
          8000,
          "archive feed",
        );
        if (pageFailed) {
          failed = true;
          break;
        }
        acc = [...acc, ...page];
        cur = nextCursor;
        more = nextCursor !== null;
        if (page.length === 0) break; // a bad page must not spin the loop forever
      }
    } catch (err) {
      console.error("[archive] feed fetch failed", err);
      failed = true;
    }
    // A failed page mid-feed leaves `hasMore` as it was, so Show more can
    // retry it; a failure that loaded nothing has no feed to extend.
    return { items: acc, cursor: cur, hasMore: failed && acc.length === 0 ? false : more, failed };
  };

  // Whether the *last completed* fetch came back empty because it couldn't
  // reach the feed at all — set once, when that fetch settles, rather than
  // read live off `online` at render time. `online` can flip back to true
  // later (e.g. the periodic reachability probe in lib/online.ts) without a
  // new fetch ever having run, and reading it directly at render time made
  // the offline puzzle list flash back to the misleading "No puzzles match
  // these filters" message a while after it first appeared, even though
  // nothing had actually been re-fetched.
  const [feedUnavailable, setFeedUnavailable] = useState(false);

  // (Re)load from the top whenever sign-in state or any filter changes —
  // all of these affect which rows the backend returns (or, for Progress,
  // how far back the search has to reach), so a client-side re-filter of
  // already-loaded pages isn't enough. Also reloads on an online/offline transition, so coming back
  // online automatically retries a feed that couldn't be reached, instead of
  // leaving the offline list showing indefinitely. The generation counter
  // also invalidates any in-flight Show more.
  const genRef = useRef(0);
  const skipLoadRef = useRef(!!restored);
  useEffect(() => {
    if (skipLoadRef.current) {
      skipLoadRef.current = false; // the restored feed stands in for this load
      return;
    }
    const gen = ++genRef.current;
    setLoading(true);
    setVisibleDays(DAYS_PER_PAGE);
    fetchDays(DAYS_PER_PAGE, { items: [], cursor: null, hasMore: true }).then((next) => {
      if (genRef.current !== gen) return;
      setItems(next.items);
      setCursor(next.cursor);
      setHasMore(next.hasMore);
      setFeedUnavailable(next.failed && next.items.length === 0);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeFollowing, includeMine, filterKey, user?.id, online]);

  useEffect(() => {
    if (loading || (feedUnavailable && items.length === 0)) return;
    // Only a fetch replaces `items`, so the age counts from the last fetch.
    const at = feedCache?.items === items ? feedCache.at : Date.now();
    feedCache = { key: feedKey, items, cursor, hasMore, visibleDays, at };
  }, [loading, feedUnavailable, feedKey, items, cursor, hasMore, visibleDays]);

  // The ref guards against double-clicks synchronously; the state drives the
  // in-flight placeholder.
  const loadingMoreRef = useRef(false);
  const loadMore = () => {
    if (loadingMoreRef.current || loading) return;
    const target = visibleDays + DAYS_PER_PAGE;
    const gen = genRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    fetchDays(target, { items, cursor, hasMore }).then((next) => {
      loadingMoreRef.current = false;
      if (genRef.current !== gen) return;
      setItems(next.items);
      setCursor(next.cursor);
      setHasMore(next.hasMore);
      setVisibleDays(target);
      setLoadingMore(false);
    });
  };

  // The row-based fetch can cut the oldest buffered day in half, so hold
  // that day back until a later page (or the feed's end) confirms it's
  // complete — a day never renders with only some of its puzzles. If the
  // buffer is somehow a single day, show it anyway rather than nothing.
  const settledItems = useMemo(() => {
    if (!hasMore || items.length === 0) return items;
    const partialIso = items[items.length - 1].isoDate;
    const settled = items.filter((it) => it.isoDate !== partialIso);
    return settled.length > 0 ? settled : items;
  }, [items, hasMore]);

  // The Sources row covers both worlds: paper chips match syndicated
  // puzzles, the Following/Your puzzles chips match community ones. Type and
  // Size cover both too. Filtered before the days are counted out below, so
  // a "page" is a week of days that have something to show, however far
  // apart they fall.
  const matchedItems = useMemo(
    () => settledItems.filter(matches),
    // filterKey stands in for the filter arrays `matches` closes over;
    // progressVersion is a cache-buster: the progress reads hit
    // localStorage, which a mark-solved swipe changes without any prop moving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settledItems, filterKey, user, progressVersion],
  );

  // Reveal only the first `visibleDays` days of the matched buffer — a
  // fetch may overshoot the week, and the surplus stays banked for the next
  // Show more (which then reveals it without a network round-trip).
  const filteredItems = useMemo(() => {
    let seen = 0;
    let prevIso: string | null = null;
    const out: ArchiveFeedItem[] = [];
    for (const it of matchedItems) {
      if (it.isoDate !== prevIso) {
        if (seen === visibleDays) break; // items arrive date-ordered
        seen++;
        prevIso = it.isoDate;
      }
      out.push(it);
    }
    return out;
  }, [matchedItems, visibleDays]);

  // Whether Show more has anything left to reveal: unrevealed banked days,
  // or more rows behind the cursor.
  const settledDayCount = useMemo(
    () => new Set(matchedItems.map((it) => it.isoDate)).size,
    [matchedItems],
  );

  // How far back the loaded rows reach — what an empty or short result can
  // honestly claim to have searched.
  const searchedBackTo = items.length > 0 ? items[items.length - 1].isoDate : null;

  // Group by date — items arrive from the server already sorted newest-day
  // first, community-before-syndicated within a day, so insertion order into
  // the Map is already what we want to render.
  const days = useMemo(() => {
    const byDate = new Map<string, ArchiveFeedItem[]>();
    for (const it of filteredItems) {
      const arr = byDate.get(it.isoDate);
      if (arr) arr.push(it);
      else byDate.set(it.isoDate, [it]);
    }
    return [...byDate.entries()];
  }, [filteredItems]);

  const filterCount = papers.length + types.length + sizes.length + progress.length;

  return (
    <div className="app archive">
      <header className="header home-header">
        <div className="home-bar">
          <button className="btn filters-btn" onClick={() => setShowFilters(true)}>
            <FilterIcon /> Filters{filterCount > 0 ? ` (${filterCount})` : ""}
          </button>
        <div className="header-right">
          {sessionsEnabled && (
            <button
              className="btn icon-btn cog-btn"
              onClick={() => setShowJoin(true)}
              aria-label="Join a session"
              title="Join a session"
            >
              <PeopleIcon />
            </button>
          )}
          <button
            className="btn icon-btn cog-btn"
            onClick={() => setShowInfo(true)}
            aria-label="How to play"
            title="How to play"
          >
            <InfoIcon />
          </button>
          <button
            className="btn icon-btn cog-btn account-btn"
            onClick={onOpenAccount}
            aria-label={user ? "Account" : "Sign in"}
            title={user ? user.email : "Sign in"}
          >
            {profile && profile !== "loading" ? (
              <Avatar
                username={profile.username}
                displayName={profile.display_name}
                accent={profile.accent}
                size={28}
              />
            ) : user && profile === "loading" ? (
              // Shimmer square where the avatar will land, instead of a
              // UserIcon that pops into an avatar a beat later.
              <Sk w={28} h={28} className="sk-avatar" />
            ) : (
              <UserIcon />
            )}
          </button>
          <button
            className="btn icon-btn cog-btn"
            onClick={() => setShowSettings(true)}
            aria-label="Settings"
            title="Settings"
          >
            <SettingsIcon />
          </button>
          </div>
        </div>
        <h1 className="archive-heading brand masthead">
          {/* A real navigation, not SPA routing: clicking the wordmark on the
              page it already lives on reloads fresh. */}
          <a className="brand-link" href={import.meta.env.BASE_URL}>
            The Daily Grid
          </a>
        </h1>
      </header>

      {loading ? (
        <ArchiveSkeleton />
      ) : (
        <>
          {days.length === 0 &&
            (feedUnavailable ? (
              // The feed fetch came back empty because it couldn't be
              // reached, not because nothing matched — showing the usual
              // "no matches" message would misreport a connectivity problem
              // as a filter problem. Show what's actually available instead.
              <OfflineFallback
                puzzles={offlinePuzzles}
                storeError={storeError}
                indexEntries={readOfflineIndex()}
                onPick={onPick}
                onOpenPuzzle={onOpenPuzzle}
                swipe={swipe}
                onProgressChange={bumpProgress}
              />
            ) : (
              <div className="archive-empty">
                {/* With more feed behind the cursor, nothing found so far
                    isn't nothing at all — say how far the search got, and
                    let Show more (below) carry it on. */}
                <p>
                  {hasMore && searchedBackTo
                    ? `No puzzles match these filters back to ${formatDate(searchedBackTo)}.`
                    : "No puzzles match these filters."}
                </p>
                <button className="btn" onClick={clearFilters}>
                  Clear filters
                </button>
              </div>
            ))}

          {days.map(([iso, dayItems]) => (
            <section className="archive-day" key={iso}>
              <h2 className="archive-day-head">{formatDate(iso)}</h2>
              <PaperGroups
                items={dayItems}
                paperOf={(it) =>
                  it.kind === "syndicated"
                    ? SOURCES[it.source!].paper
                    : user && it.authorProfile?.user_id === user.id
                      ? MINE_GROUP
                      : FOLLOWING_GROUP
                }
              >
                {(it) =>
                  it.kind === "community" ? (
                    <CommunityItem
                      key={it.id}
                      item={it}
                      onOpen={onOpenPuzzle}
                      offlineKeys={offlineKeys}
                      onOfflineChange={refreshOffline}
                      swipe={swipe}
                      onProgressChange={bumpProgress}
                    />
                  ) : (
                    <SyndicatedItem
                      key={it.id}
                      item={it}
                      onPick={onPick}
                      offlineKeys={offlineKeys}
                      onOfflineChange={refreshOffline}
                      swipe={swipe}
                      onProgressChange={bumpProgress}
                    />
                  )
                }
              </PaperGroups>
            </section>
          ))}
        </>
      )}

      {/* While the next week is in flight, a day-shaped placeholder stands
          where its content will land, sized like the last rendered day. */}
      {loadingMore && <ArchiveDaySkeleton count={days[days.length - 1]?.[1].length ?? 4} />}

      {!loading && !loadingMore && (hasMore || settledDayCount > visibleDays) && (
        <div className="archive-more">
          <button className="btn" onClick={loadMore}>
            {days.length === 0 ? "Search further back" : "Show more"}
          </button>
        </div>
      )}

      <footer className="archive-footer">
        <p>Made with ❤️ by Caleb</p>
        <p>
          An independent project, unaffiliated with the papers whose puzzles
          appear here. All puzzles remain © their publishers and authors.
        </p>
        <button className="link-btn" onClick={() => setShowAbout(true)}>
          About the puzzles
        </button>
      </footer>

      {showAbout && (
        <Modal title="About the puzzles" onClose={() => setShowAbout(false)}>
          <AboutPuzzles />
        </Modal>
      )}

      {showJoin && (
        <JoinSessionDialog
          onJoin={(id) => {
            setShowJoin(false);
            onJoinSession(id);
          }}
          onClose={() => setShowJoin(false)}
        />
      )}

      {showSettings && (
        <Modal title="Settings" onClose={() => setShowSettings(false)}>
          <ThemeControls />
          {/* Signed-in progress lives in Supabase, not a local JSON backup. */}
          {!user && <SaveDataControls />}
          <UpdateLog />
        </Modal>
      )}

      {showInfo && (
        <Modal title="How to play" onClose={() => setShowInfo(false)}>
          <HowToPlay />
        </Modal>
      )}

      {showFilters && (
        <Modal title="Filters" onClose={() => setShowFilters(false)}>
          <div className="settings">
            <FilterChips
              label="Sources"
              options={user ? [...PAPERS, ...COMMUNITY_CHIPS] : PAPERS}
              values={papers}
              onToggle={togglePaper}
              onClear={clearPapers}
            />

            <FilterChips label="Type" options={TYPES} values={types} onToggle={toggleType} onClear={clearTypes} />

            <FilterChips label="Size" options={SIZES} values={sizes} onToggle={toggleSize} onClear={clearSizes} />

            <FilterChips
              label="Progress"
              options={[...PROGRESS_STATUSES]}
              values={progress}
              onToggle={toggleProgress}
              onClear={clearProgress}
            />

            {filterCount > 0 && (
              <button className="btn" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Nameplates for the community groups, which sit among the papers' cards
 *  on a day — the same split the Sources filter chips make. */
const MINE_GROUP = "Your puzzles";
const FOLLOWING_GROUP = "From people you follow";
const COMMUNITY_GROUP = "Community puzzles";

/** One day's tiles, gathered into a card per paper: the paper's nameplate
 *  (PaperLogo) over its puzzles. Groups appear in the order their first
 *  item does — the feed already sorts community puzzles ahead of syndicated
 *  ones and papers by source priority, so no re-sorting here. */
function PaperGroups<T>({
  items,
  paperOf,
  children,
}: {
  items: T[];
  paperOf: (item: T) => string;
  children: (item: T) => ReactNode;
}) {
  const groups = new Map<string, T[]>();
  for (const it of items) {
    const paper = paperOf(it);
    const list = groups.get(paper);
    if (list) list.push(it);
    else groups.set(paper, [it]);
  }
  return (
    <>
      {[...groups.entries()].map(([paper, list]) => (
        <section className="paper-card" key={paper}>
          <h3 className="paper-head">
            <PaperLogo paper={paper} />
          </h3>
          <ul className="card-list paper-tiles">{list.map(children)}</ul>
        </section>
      ))}
    </>
  );
}

/** The fields that say which puzzle a saved entry is — shared by the live
 *  store's CachedPuzzle and the index mirror's OfflineIndexEntry, so helpers
 *  below take either. */
type OfflineRef = Pick<OfflineIndexEntry, "kind" | "source" | "date" | "puzzleId">;

/** Where a saved puzzle's progress lives, in lib/markSolved.ts's keying —
 *  the same ProgressTarget then serves the tile's progress lookup and its
 *  mark-solved swipe. */
function offlineTarget(e: OfflineRef): ProgressTarget {
  return e.kind === "syndicated"
    ? { kind: "syndicated", source: e.source!, date: e.date! }
    : { kind: "community", puzzleId: e.puzzleId! };
}

function targetProgress(t: ProgressTarget): Progress | null {
  return t.kind === "syndicated" ? loadProgress(t.source, t.date) : loadCommunityProgress(t.puzzleId);
}

/** Shown in place of the archive feed when it's offline and the feed fetch
 *  came back empty — the puzzles saved via "Save offline" (the download icon
 *  on any tile, or in the Solver) are still openable even though the feed
 *  itself isn't reachable. Each saved puzzle gets the same tile as the live
 *  feed (OfflineItem): the solved tick / percent badge, and the swipe or
 *  hover controls to remove the download or flip the solved flag — so the
 *  saved list reads as the same archive, not a bolted-on view.
 *
 *  When the store itself couldn't be read (`storeError`), hasn't been read
 *  yet (`puzzles` null), or the one-time migration from IndexedDB hasn't
 *  finished yet, the live list is empty for a reason other than "nothing
 *  saved" — so the localStorage index mirror (`indexEntries`, titles only)
 *  is listed instead, with an honest notice, rather than telling the user
 *  they have no downloads. Those tiles still show progress (it lives in
 *  localStorage, not the store) but stay plain cards: removing a download
 *  can't succeed while the store is unreadable, so no control offers it. */
function OfflineFallback({
  puzzles,
  storeError,
  indexEntries,
  onPick,
  onOpenPuzzle,
  swipe,
  onProgressChange,
}: {
  puzzles: CachedPuzzle[] | null;
  storeError: string | null;
  indexEntries: OfflineIndexEntry[];
  onPick: (source: PuzzleSource, date: string) => void;
  onOpenPuzzle: (id: string) => void;
  swipe: boolean;
  onProgressChange: () => void;
}) {
  // Same grouping convention as the live feed above (a Map built in sorted
  // order, so insertion order is display order) — newest day first, one
  // section per date, so this reads as the same list rather than a
  // different, bolted-on view.
  const days = useMemo(() => {
    const sorted = [...(puzzles ?? [])].sort((a, b) => b.puzzle.isoDate.localeCompare(a.puzzle.isoDate));
    const byDate = new Map<string, CachedPuzzle[]>();
    for (const p of sorted) {
      const arr = byDate.get(p.puzzle.isoDate);
      if (arr) arr.push(p);
      else byDate.set(p.puzzle.isoDate, [p]);
    }
    return [...byDate.entries()];
  }, [puzzles]);

  const openEntry = (e: OfflineRef) =>
    e.kind === "syndicated" ? onPick(e.source!, e.date!) : onOpenPuzzle(e.puzzleId!);

  if (puzzles === null || (puzzles.length === 0 && (storeError || !isOfflineStoreMigrated()))) {
    return (
      <>
        <p className="archive-offline-notice">
          {storeError ?? "You're offline — here's what you've saved for later."}
        </p>
        {indexEntries.length > 0 && (
          <ul className="card-list">
            {indexEntries.map((e) => {
              const { done, pct } = progressOf(targetProgress(offlineTarget(e)));
              return (
                <Card key={e.key} onPress={() => openEntry(e)}>
                  <span className="ai-source">
                    {e.kind === "syndicated" ? SOURCES[e.source!].label : (e.title ?? "Community puzzle")}
                  </span>
                  {e.kind === "syndicated" && e.title !== SOURCES[e.source!].label && (
                    <span className="ai-theme">{e.title}</span>
                  )}
                  <span className="ai-author">{e.kind === "syndicated" ? "Saved for offline" : "Community puzzle"}</span>
                  <TileCorner swipe={swipe} done={done} pct={pct} />
                </Card>
              );
            })}
          </ul>
        )}
        {storeError && (
          <div className="archive-empty">
            <button className="btn" onClick={() => location.reload()}>
              Reload
            </button>
          </div>
        )}
      </>
    );
  }

  if (puzzles.length === 0) {
    return (
      <div className="archive-empty">
        <p>You're offline, and don't have any puzzles saved for offline play yet.</p>
        <p className="ai-author">
          Next time you're online, look for the download icon on a puzzle to save it for later.
        </p>
        <p className="ai-author">
          Downloads are per app — puzzles saved in Safari don't appear in the home-screen app, and vice versa.
        </p>
      </div>
    );
  }

  return (
    <>
      <p className="archive-offline-notice">You're offline — here's what you've saved for later.</p>
      {days.map(([iso, dayPuzzles]) => (
        <section className="archive-day" key={iso}>
          <h2 className="archive-day-head">{formatDate(iso)}</h2>
          <PaperGroups
            items={dayPuzzles}
            paperOf={(p) => (p.kind === "syndicated" ? SOURCES[p.source!].paper : COMMUNITY_GROUP)}
          >
            {(p) => (
              <OfflineItem
                key={p.key}
                cached={p}
                onOpen={() => openEntry(p)}
                swipe={swipe}
                onProgressChange={onProgressChange}
              />
            )}
          </PaperGroups>
        </section>
      ))}
    </>
  );
}

/** One saved puzzle in the offline fallback — the live feed's tile, with the
 *  download side reduced to "remove": everything listed here is saved by
 *  definition, so there is nothing to save, and the store itself is the
 *  source of truth for whether it's still there (removePuzzleOffline fires
 *  "xword:offline-changed", which refreshes Archive's list and drops this
 *  tile, so no callback is needed for that). Its own component, like
 *  SyndicatedItem, so the hooks sit at the top rather than in a map. */
function OfflineItem({
  cached,
  onOpen,
  swipe,
  onProgressChange,
}: {
  cached: CachedPuzzle;
  onOpen: () => void;
  swipe: boolean;
  onProgressChange: () => void;
}) {
  const { user } = useAuth();
  const target = offlineTarget(cached);
  const { done, pct } = progressOf(targetProgress(target));

  const [saving, setSaving] = useState(false);
  const online = useConnState() === "online";
  const remove = async () => {
    if (saving) return;
    setSaving(true);
    await removePuzzleOffline(cached.key);
    // A removal the store refused leaves the tile in place, so the control
    // has to come back; one that succeeded unmounts it a beat later anyway.
    setSaving(false);
  };

  const removeAction: SwipeAction = {
    label: "Remove download",
    icon: <DeleteIcon />,
    disabled: saving,
    onCommit: remove,
  };
  const solvedAction: SwipeAction = {
    label: done ? "Mark unsolved" : "Mark solved",
    icon: <CheckIcon />,
    onCommit: () => {
      markSolved(target, !done, user?.id ?? null);
      onProgressChange();
    },
  };

  const { puzzle } = cached;
  return (
    <SwipeTile
      enabled={swipe}
      onPress={onOpen}
      swipeLeft={removeAction}
      swipeRight={solvedAction}
      pattern={patternOf(puzzle)}
    >
      <span className="ai-source">{cached.kind === "syndicated" ? SOURCE_SHORT[cached.source!] : puzzle.title}</span>
      {cached.kind === "syndicated" && puzzle.title !== SOURCES[cached.source!].label && (
        <span className="ai-theme">{puzzle.title}</span>
      )}
      <span className="ai-author">
        {cached.kind === "syndicated" ? `By ${puzzle.author || "Anonymous"}` : "Community puzzle"}
      </span>
      <TileCorner swipe={swipe} saved saving={saving} online={online} onToggle={remove} done={done} pct={pct} />
    </SwipeTile>
  );
}

/** Mutuals who've started this puzzle, as a tiny stacked-avatar strip in
 *  the tile's corner — the same data the solver page's flyout shows,
 *  projected onto the feed query so it costs no extra request. Hover (mouse)
 *  or tap (touch) opens a per-mutual flyout; the tap stops propagation so it
 *  doesn't also open the puzzle. The tile is already a button, so the stack
 *  can't be a focusable control of its own — keyboard/screen-reader users
 *  get the same detail from the aria-label instead. */
function MutualStack({ mutuals }: { mutuals: MutualProgress[] }) {
  const { open, setOpen, wrapRef, hoverProps } = useFlyout<HTMLSpanElement>();
  const started = mutuals.filter((m) => m.completed || m.filled > 0);
  if (started.length === 0) return null;
  // Same 99% cap as the tile's own badge: filled isn't solved.
  const pctOf = (m: MutualProgress) =>
    Math.min(99, Math.round((100 * m.filled) / Math.max(1, m.total)));
  const label = started
    .map((m) => (m.completed ? `${m.display_name} solved this` : `${m.display_name} ${pctOf(m)}%`))
    .join(" · ");
  // Everyone who's finished shares one stacked-avatar group and a single
  // tick; only the in-progress mutuals carry their own %. (The server sorts
  // completed first, so the slice favours finishers.)
  const shown = started.slice(0, 3);
  const finished = shown.filter((m) => m.completed);
  const partial = shown.filter((m) => !m.completed);
  return (
    <span
      ref={wrapRef}
      className={`ai-mutuals tip tip-right ${open ? "open" : ""}`}
      aria-label={label}
      {...hoverProps}
      onClick={(e) => {
        e.stopPropagation();
        setOpen((v) => !v);
      }}
    >
      {finished.length > 0 && (
        <span className="ai-mutual">
          <AvatarStack people={finished} />
          <span className="ai-mutual-done">
            <CheckIcon />
          </span>
        </span>
      )}
      {partial.map((m) => (
        <span className="ai-mutual" key={m.user_id}>
          <AvatarStack people={[m]} />
          <span className="ai-mutual-pct">{pctOf(m)}%</span>
        </span>
      ))}
      {started.length > 3 && <span className="ai-mutual-pct">+{started.length - 3}</span>}
      {/* Same row layout as the solver page's solves-panel, spans instead of
          divs because we're inside the tile's <button>. */}
      <span className="tip-panel" role="tooltip">
        {started.map((m) => (
          <span className="solves-row" key={m.user_id}>
            <Avatar username={m.username} displayName={m.display_name} accent={m.accent} size={20} />
            <span className="solves-row-name">{m.display_name}</span>
            {m.completed ? (
              <span className="solves-row-done">
                <CheckIcon />
              </span>
            ) : (
              <span className="solves-row-pct">{pctOf(m)}%</span>
            )}
          </span>
        ))}
      </span>
    </span>
  );
}

/** "Save offline" toggle, grouped with the .ai-done/.ai-pct progress badge
 *  in the tile's top-right corner (.ai-corner-group) rather than a corner of
 *  its own — the title text is left-aligned and flush with the card's edge,
 *  so a top-left badge collides with it, but the top-right corner is already
 *  established as reserved/badge space. Cards here are pressable (Card's
 *  onPress opens the puzzle), so this has to be a real nested <button>
 *  inside Card's default <li role="button"> rather than Card's as="button"
 *  variant — see the comment on Card.tsx — and its own click must stop
 *  propagation so tapping it doesn't also open the puzzle. On touch devices
 *  it isn't rendered at all — swiping the tile left (SwipeTile) replaces it. */
function OfflineToggle({
  saved,
  saving,
  online,
  onToggle,
}: {
  saved: boolean;
  saving: boolean;
  online: boolean;
  onToggle: () => void;
}) {
  const disabled = saving || (!online && !saved);
  return (
    <button
      type="button"
      className={`ai-offline ${saved ? "on" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      disabled={disabled}
      aria-pressed={saved}
      aria-label={saved ? "Remove from offline puzzles" : "Save for offline play"}
      title={
        !online && !saved
          ? "Go online to save this for offline play"
          : saved
            ? "Saved for offline play — tap to remove"
            : "Save for offline play"
      }
    >
      <DownloadIcon />
    </button>
  );
}

/** Touch devices have no hover toggle (swiping the tile left saves/removes
 *  instead), but a puzzle that *is* saved still needs to say so — this is
 *  the same corner badge, inert, shown only once the download exists. */
function OfflineBadge() {
  return (
    <span className="ai-offline on ai-offline-badge" title="Available offline" aria-label="Available offline">
      <DownloadIcon />
    </span>
  );
}

/** A tile's solve state from its stored Progress. Cap at 99% while unsolved:
 *  a fully-filled grid with a wrong letter is 100% filled but not "done",
 *  and showing 100% would look solved. 100%/the tick is reserved for a
 *  correct solve. */
function progressOf(prog: Progress | null): { done: boolean; pct: number } {
  const done = prog?.completed ?? false;
  const pct = !done && prog?.total ? Math.min(99, Math.round((100 * (prog.filled ?? 0)) / prog.total)) : 0;
  return { done, pct };
}

/** The tile's top-right corner (.ai-corner-group): the offline download
 *  control — OfflineToggle, or on touch devices the inert OfflineBadge once
 *  saved — followed by the solve state, a tick when done or the filled
 *  percentage while in progress. Without `onToggle` only the solve state
 *  renders: the offline index-mirror list has no download control to offer,
 *  since its store can't currently be written. */
function TileCorner({
  swipe,
  saved = false,
  saving = false,
  online = true,
  onToggle,
  done,
  pct,
}: {
  swipe: boolean;
  saved?: boolean;
  saving?: boolean;
  online?: boolean;
  onToggle?: () => void;
  done: boolean;
  pct: number;
}) {
  return (
    <div className="ai-corner-group">
      {onToggle &&
        (swipe ? (
          saved && <OfflineBadge />
        ) : (
          <OfflineToggle saved={saved} saving={saving} online={online} onToggle={onToggle} />
        ))}
      {done ? (
        <span className="ai-done" title="Solved" aria-label="Solved">
          <CheckIcon />
        </span>
      ) : pct > 0 ? (
        <span className="ai-pct" title={`${pct}% filled`}>
          {pct}%
        </span>
      ) : null}
    </div>
  );
}

/** The archive tile on touch devices: the li is a "slot" that casts the one
 *  hard shadow and stays put while the card slides inside it over an action
 *  panel — swipe left to save/remove offline, right to mark solved/unsolved
 *  (lib/markSolved.ts). On everything else it is the plain Card, DOM-identical
 *  to before. */
function SwipeTile({
  enabled,
  onPress,
  swipeLeft,
  swipeRight,
  pattern,
  children,
}: {
  enabled: boolean;
  onPress: () => void;
  swipeLeft: SwipeAction;
  swipeRight: SwipeAction;
  /** The puzzle's block layout, drawn as the tile's thumbnail when known. */
  pattern?: string | null;
  children: ReactNode;
}) {
  const s = useSwipeActions({ swipeLeft, swipeRight });
  const body = (
    <>
      {pattern && <GridThumb pattern={pattern} />}
      <div className="tile-text">{children}</div>
    </>
  );
  if (!enabled)
    return (
      <Card className="tile" onPress={onPress}>
        {body}
      </Card>
    );
  const a = s.panel?.action;
  return (
    <li
      ref={s.rootRef}
      className="swipe-tile"
      data-phase={s.phase}
      data-dir={s.panel?.dir}
      data-armed={s.armed || undefined}
      data-pressed={s.pressed || undefined}
      {...s.rootProps}
    >
      {a && (
        <div
          className={`swipe-panel${a.disabled ? " is-disabled" : ""}`}
          aria-hidden="true"
        >
          <span className="swipe-panel-body">
            {a.icon}
            <span className="swipe-panel-label">{a.label}</span>
          </span>
        </div>
      )}
      <div ref={s.faceRef} className="swipe-face" {...s.faceProps}>
        <Card as="div" className="tile" onPress={onPress}>
          {body}
        </Card>
      </div>
    </li>
  );
}

/** One syndicated puzzle row — its own component only so the per-item
 *  progress lookup below doesn't get lost among the community-item JSX. */
function SyndicatedItem({
  item,
  onPick,
  offlineKeys,
  onOfflineChange,
  swipe,
  onProgressChange,
}: {
  item: ArchiveFeedItem;
  onPick: (source: PuzzleSource, date: string) => void;
  offlineKeys: Set<string>;
  onOfflineChange: () => void;
  swipe: boolean;
  onProgressChange: () => void;
}) {
  const { user } = useAuth();
  const source = item.source!;
  const date = item.puzzleDate!;
  // The paper is named on the card's nameplate, so the tile says only which
  // of its puzzles this is.
  const mainLabel = SOURCE_SHORT[source];
  const theme = puzzleTheme(source, item.title);
  const { done, pct } = progressOf(loadProgress(source, date));

  const offlineKey = syndicatedOfflineKey(source, date);
  const saved = offlineKeys.has(offlineKey);
  const [saving, setSaving] = useState(false);
  const online = useConnState() === "online";
  const toggleOffline = async () => {
    if (saving) return;
    setSaving(true);
    if (saved) {
      await removePuzzleOffline(offlineKey);
    } else {
      const puzzle = await getSyndicatedPuzzle(source, date);
      const result = puzzle
        ? await saveSyndicatedOffline(source, date, puzzle)
        : { ok: false as const, error: "Couldn't fetch this puzzle to save — try again once you're online." };
      if (!result.ok) window.alert(result.error);
    }
    setSaving(false);
    onOfflineChange();
  };

  const downloadAction: SwipeAction = {
    label: saved ? "Remove download" : online ? "Save offline" : "Go online to save",
    icon: saved ? <DeleteIcon /> : <DownloadIcon />,
    disabled: saving || (!online && !saved),
    onCommit: toggleOffline,
  };
  const solvedAction: SwipeAction = {
    label: done ? "Mark unsolved" : "Mark solved",
    icon: <CheckIcon />,
    onCommit: () => {
      markSolved({ kind: "syndicated", source, date }, !done, user?.id ?? null);
      onProgressChange();
    },
  };

  return (
    <SwipeTile
      enabled={swipe}
      onPress={() => onPick(source, date)}
      swipeLeft={downloadAction}
      swipeRight={solvedAction}
      pattern={item.pattern}
    >
      <span className="ai-source">{mainLabel}</span>
      {theme && <span className="ai-theme">{theme}</span>}
      <span className="ai-author">By {item.author || "Anonymous"}</span>
      <MutualStack mutuals={item.mutualProgress} />
      <TileCorner
        swipe={swipe}
        saved={saved}
        saving={saving}
        online={online}
        onToggle={toggleOffline}
        done={done}
        pct={pct}
      />
    </SwipeTile>
  );
}

/** One community (user-authored) puzzle row. Shows the viewer's own progress
 *  tick/percentage — same as a syndicated row — rather than an aggregate
 *  "N solved" count, so it reads consistently with the rest of the list. */
function CommunityItem({
  item,
  onOpen,
  offlineKeys,
  onOfflineChange,
  swipe,
  onProgressChange,
}: {
  item: ArchiveFeedItem;
  onOpen: (id: string) => void;
  offlineKeys: Set<string>;
  onOfflineChange: () => void;
  swipe: boolean;
  onProgressChange: () => void;
}) {
  const { user } = useAuth();
  const isMine = !!user && item.authorProfile?.user_id === user.id;
  const { done, pct } = progressOf(loadCommunityProgress(item.id));

  const offlineKey = communityOfflineKey(item.id);
  const saved = offlineKeys.has(offlineKey);
  const [saving, setSaving] = useState(false);
  const online = useConnState() === "online";
  const toggleOffline = async () => {
    if (saving) return;
    setSaving(true);
    if (saved) {
      await removePuzzleOffline(offlineKey);
    } else {
      const published = await getPuzzleById(item.id);
      const result = published
        ? await saveCommunityOffline(item.id, published.data, published.author_id)
        : { ok: false as const, error: "Couldn't fetch this puzzle to save — try again once you're online." };
      if (!result.ok) window.alert(result.error);
    }
    setSaving(false);
    onOfflineChange();
  };

  const downloadAction: SwipeAction = {
    label: saved ? "Remove download" : online ? "Save offline" : "Go online to save",
    icon: saved ? <DeleteIcon /> : <DownloadIcon />,
    disabled: saving || (!online && !saved),
    onCommit: toggleOffline,
  };
  const solvedAction: SwipeAction = {
    label: done ? "Mark unsolved" : "Mark solved",
    icon: <CheckIcon />,
    onCommit: () => {
      markSolved({ kind: "community", puzzleId: item.id }, !done, user?.id ?? null);
      onProgressChange();
    },
  };

  return (
    <SwipeTile
      enabled={swipe}
      onPress={() => onOpen(item.id)}
      swipeLeft={downloadAction}
      swipeRight={solvedAction}
      pattern={item.pattern}
    >
      <div className="ai-row">
        {/* The grid thumbnail takes the avatar's place when there is one. */}
        {item.authorProfile && !item.pattern && (
          <Avatar
            username={item.authorProfile.username}
            displayName={item.authorProfile.display_name}
            accent={item.authorProfile.accent}
            size={36}
          />
        )}
        <div className="ai-row-text">
          <span className="ai-source">{item.title}</span>
          <span className="ai-author">
            {isMine ? "By you" : `By ${item.authorProfile?.display_name} · @${item.authorProfile?.username}`}
            {/* Only the non-default kinds get a tag — "Crossword" on every
                regular row would just be noise. */}
            {item.type === "mini" && " · Mini"}
            {item.type === "cryptic" && " · Cryptic"}
          </span>
        </div>
      </div>
      <MutualStack mutuals={item.mutualProgress} />
      <TileCorner
        swipe={swipe}
        saved={saved}
        saving={saving}
        online={online}
        onToggle={toggleOffline}
        done={done}
        pct={pct}
      />
    </SwipeTile>
  );
}
