/**
 * Medelålders Häckenpodd player — one audio element, shared by the row under
 * the last result and the floating mini-player.
 *
 * Modelled on the Min Radio app's player (same owner), with the lessons its
 * comments record:
 *   - the <audio> element is ATTACHED to the document (`document.body`), not a
 *     detached `new Audio()`. A detached element leaves iOS now-playing and
 *     position reporting unreliable (Min Radio WS199).
 *   - `preload = "none"`: the episode is 50+ MB; only the metadata is fetched
 *     up front. The `src` is set when the episode arrives, so the first tap
 *     calls `audio.play()` SYNCHRONOUSLY inside the gesture — iOS refuses play
 *     that follows an async fetch.
 *   - Media Session gets the episode title, show name and cover, plus
 *     play/pause and ±15 s handlers, so the lock screen works.
 *   - the seek slider is Min Radio's pointer state machine
 *     (`podcastSeek.ts`): horizontal drag previews and commits on release,
 *     vertical intent cancels, tap seeks, keyboard Home/End/arrows work.
 *   - playback position is remembered per episode in localStorage and resumed
 *     when the episode is played again (not when it is near the end).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Pause, Play, X } from "lucide-react";
import { fmtDay } from "./format";
import {
  PODCAST_NAME,
  clearSavedPodcastPosition,
  formatPodcastClock,
  formatPodcastLength,
  loadLatestPodcastEpisode,
  readSavedPodcastPosition,
  writeSavedPodcastPosition,
  type PodcastEpisode,
} from "./podcast";
import { installPodcastSeekPointerHandlers } from "./podcastSeek";

const SEEK_STEP_SECONDS = 15;
const RESUME_MIN_SECONDS = 5;
const RESUME_END_GUARD_SECONDS = 10;
const SAVE_EVERY_MS = 5000;

/**
 * Seek the media element, pausing first when the target is the very end.
 *
 * Measured in WebKit (the WebKit e2e project): a seek to exactly `duration`
 * on a PLAYING element fires `seeking 90 → seeked 0.00 → pause → ended →
 * play 0.00`, i.e. the episode visibly restarts from the beginning instead of
 * finishing. Pausing first makes the same seek land at the end and fire
 * `ended` cleanly. Chromium is unaffected either way.
 */
function applyMediaSeek(audio: HTMLAudioElement, target: number) {
  const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
  if (d > 0 && target >= d) {
    try {
      audio.pause();
    } catch {
      /* ignore */
    }
  }
  try {
    audio.currentTime = target;
  } catch {
    /* metadata not ready yet */
  }
}

type PlayerStatus = "idle" | "playing" | "paused" | "ended" | "error";

interface PodcastContextValue {
  episode: PodcastEpisode | null;
  status: PlayerStatus;
  /** True once playback has been started (the mini-player is shown). */
  active: boolean;
  currentTime: number;
  duration: number;
  /** Load the latest episode if it is not loaded yet (called by the row). */
  ensureEpisode: () => void;
  togglePlay: () => void;
  skip: (delta: number) => void;
  seekTo: (seconds: number) => void;
  close: () => void;
}

const PodcastContext = createContext<PodcastContextValue | null>(null);

export function usePodcast(): PodcastContextValue {
  const value = useContext(PodcastContext);
  if (!value) throw new Error("usePodcast must be used inside <PodcastProvider>");
  return value;
}

function setMediaMetadata(ep: PodcastEpisode) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !navigator.mediaSession) return;
  try {
    const artwork = ep.imageUrl ? [{ src: ep.imageUrl, sizes: "512x512", type: "image/jpeg" }] : [];
    navigator.mediaSession.metadata = new MediaMetadata({
      title: ep.title,
      artist: PODCAST_NAME,
      album: PODCAST_NAME,
      artwork,
    });
  } catch {
    /* Media Session is a progressive enhancement */
  }
}

function setMediaPlaybackState(state: MediaSessionPlaybackState) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !navigator.mediaSession) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    /* ignore */
  }
}

export function PodcastProvider({ children }: { children: ReactNode }) {
  const [episode, setEpisode] = useState<PodcastEpisode | null>(null);
  const [status, setStatus] = useState<PlayerStatus>("idle");
  const [active, setActive] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const episodeRef = useRef<PodcastEpisode | null>(null);
  const activeRef = useRef(false);
  const statusRef = useRef<PlayerStatus>("idle");
  const durationRef = useRef(0);
  const pendingResumeRef = useRef<number | null>(null);
  const lastSaveRef = useRef(0);
  const episodeRequestedRef = useRef(false);

  useEffect(() => {
    episodeRef.current = episode;
  }, [episode]);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  // Create and attach the one audio element. Declared BEFORE the feed effect
  // so the element exists by the time the episode arrives.
  useEffect(() => {
    const audio = new Audio();
    audio.preload = "none";
    audio.setAttribute("data-testid", "podcast-audio");
    document.body.appendChild(audio);
    audioRef.current = audio;

    const persist = () => {
      const ep = episodeRef.current;
      if (ep && audio.currentTime > 0 && !audio.ended) {
        writeSavedPodcastPosition(ep.id, audio.currentTime);
      }
    };

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0);
      if (Number.isFinite(audio.duration) && audio.duration > 0) setDuration(audio.duration);
      if (Date.now() - lastSaveRef.current > SAVE_EVERY_MS) {
        lastSaveRef.current = Date.now();
        persist();
      }
      if (
        typeof navigator !== "undefined" &&
        "mediaSession" in navigator &&
        navigator.mediaSession &&
        Number.isFinite(audio.duration) &&
        audio.duration > 0
      ) {
        try {
          navigator.mediaSession.setPositionState({
            duration: audio.duration,
            position: Math.min(audio.currentTime, audio.duration),
            playbackRate: 1,
          });
        } catch {
          /* position state is optional */
        }
      }
    };

    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        durationRef.current = audio.duration;
      }
      const resume = pendingResumeRef.current;
      pendingResumeRef.current = null;
      if (
        resume != null &&
        Number.isFinite(audio.duration) &&
        audio.duration > resume + RESUME_END_GUARD_SECONDS
      ) {
        audio.currentTime = resume;
        setCurrentTime(resume);
      }
    };

    const onPlay = () => {
      setStatus("playing");
      setMediaPlaybackState("playing");
    };
    const onPause = () => {
      persist();
      if (activeRef.current) setStatus((s) => (s === "ended" || s === "error" ? s : "paused"));
      setMediaPlaybackState("paused");
    };
    const onEnded = () => {
      setStatus("ended");
      setCurrentTime(audio.duration || 0);
      clearSavedPodcastPosition();
      setMediaPlaybackState("none");
    };
    const onError = () => {
      setStatus("error");
      setMediaPlaybackState("none");
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    // Media Session action handlers. Guarded per action: some browsers do not
    // support every action name.
    const session =
      typeof navigator !== "undefined" && "mediaSession" in navigator ? navigator.mediaSession : null;
    const safeHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        session?.setActionHandler(action, handler);
      } catch {
        /* action unsupported */
      }
    };
    const seekBy = (delta: number) => {
      const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durationRef.current;
      const target = Math.max(0, Math.min(d || 0, (audio.currentTime || 0) + delta));
      applyMediaSeek(audio, target);
      setCurrentTime(target);
    };
    safeHandler("play", () => {
      void audio.play().catch(() => setStatus("error"));
    });
    safeHandler("pause", () => audio.pause());
    safeHandler("stop", () => {
      persist();
      audio.pause();
      activeRef.current = false;
      setActive(false);
      setStatus("idle");
    });
    safeHandler("seekbackward", (d) => seekBy(-(d?.seekOffset ?? SEEK_STEP_SECONDS)));
    safeHandler("seekforward", (d) => seekBy(d?.seekOffset ?? SEEK_STEP_SECONDS));

    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      for (const action of ["play", "pause", "stop", "seekbackward", "seekforward"] as MediaSessionAction[]) {
        safeHandler(action, null);
      }
      audio.pause();
      audio.removeAttribute("src");
      audio.remove();
      audioRef.current = null;
    };
  }, []);

  // Fetch the latest episode lazily — the podcast row calls this when it
  // mounts. Loading the 250 KB feed on EVERY page load delayed first paint on
  // pages that show no podcast UI at all (measured: the News layout e2e timed
  // out in WebKit); the feed is only needed where the row is, and once loaded
  // it stays in state (podcast.ts also caches it for 30 minutes).
  const ensureEpisode = useCallback(() => {
    if (episodeRequestedRef.current) return;
    episodeRequestedRef.current = true;
    loadLatestPodcastEpisode().then((ep) => {
      if (!ep) {
        // A failed fetch is not cached: allow a later mount to try again.
        episodeRequestedRef.current = false;
        return;
      }
      setEpisode(ep);
      setDuration(ep.durationSeconds ?? 0);
      durationRef.current = ep.durationSeconds ?? 0;
      setMediaMetadata(ep);
      const audio = audioRef.current;
      if (audio && audio.dataset.episodeId !== ep.id) {
        audio.dataset.episodeId = ep.id;
        audio.src = ep.audioUrl;
        const saved = readSavedPodcastPosition();
        pendingResumeRef.current =
          saved && saved.episodeId === ep.id && saved.position >= RESUME_MIN_SECONDS
            ? saved.position
            : null;
      }
    });
  }, []);

  // The floating player takes space above the nav; the scroll layer reserves
  // room for it while it is visible.
  useEffect(() => {
    const root = document.documentElement;
    if (active && episode) root.setAttribute("data-podcast-player", "true");
    else root.removeAttribute("data-podcast-player");
    return () => root.removeAttribute("data-podcast-player");
  }, [active, episode]);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : durationRef.current;
    const target = Math.max(0, Math.min(d || 0, seconds));
    applyMediaSeek(audio, target);
    setCurrentTime(target);
  }, []);

  const skip = useCallback(
    (delta: number) => {
      const audio = audioRef.current;
      seekTo((audio?.currentTime ?? 0) + delta);
    },
    [seekTo],
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    const ep = episodeRef.current;
    if (!audio || !ep) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    const atEnd = audio.ended || (Number.isFinite(audio.duration) && audio.duration > 0 && audio.currentTime >= audio.duration - 0.5);
    if (atEnd) {
      audio.currentTime = 0;
      setCurrentTime(0);
    } else if ((audio.currentTime || 0) < 1) {
      // Resume where the supporter left off, unless that is near the end.
      const saved = readSavedPodcastPosition();
      if (saved && saved.episodeId === ep.id && saved.position >= RESUME_MIN_SECONDS) {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          if (audio.duration > saved.position + RESUME_END_GUARD_SECONDS) {
            audio.currentTime = saved.position;
            setCurrentTime(saved.position);
          }
        } else {
          pendingResumeRef.current = saved.position;
        }
      }
    }
    activeRef.current = true;
    setActive(true);
    setStatus("playing");
    const played = audio.play();
    if (played && typeof played.catch === "function") {
      played.catch(() => {
        setStatus("error");
        setMediaPlaybackState("none");
      });
    }
  }, []);

  const close = useCallback(() => {
    const audio = audioRef.current;
    const ep = episodeRef.current;
    if (audio) {
      if (ep && audio.currentTime > 0 && !audio.ended) writeSavedPodcastPosition(ep.id, audio.currentTime);
      activeRef.current = false;
      audio.pause();
    }
    setActive(false);
    setStatus("idle");
    setMediaPlaybackState("none");
  }, []);

  const value = useMemo<PodcastContextValue>(
    () => ({ episode, status, active, currentTime, duration, ensureEpisode, togglePlay, skip, seekTo, close }),
    [episode, status, active, currentTime, duration, ensureEpisode, togglePlay, skip, seekTo, close],
  );

  return <PodcastContext.Provider value={value}>{children}</PodcastContext.Provider>;
}

/**
 * The podcast row under "Senast" (the last played game) on Hem.
 *
 * Renders nothing until the latest episode has loaded — a failed feed hides
 * the row instead of showing a dead control. The play button is the single
 * action: one tap starts the latest episode.
 */
export function PodcastRow() {
  const { episode, status, ensureEpisode, togglePlay } = usePodcast();
  useEffect(() => {
    ensureEpisode();
  }, [ensureEpisode]);
  if (!episode) return null;
  const playing = status === "playing";
  const length = formatPodcastLength(episode.durationSeconds);
  const date = episode.publishedAt ? fmtDay(episode.publishedAt) : "";
  const meta = [date, length].filter(Boolean).join(" · ");
  return (
    <div className="podcast-row" data-testid="podcast-row">
      {episode.imageUrl ? (
        <img className="podcast-cover" src={episode.imageUrl} alt="" loading="lazy" data-testid="podcast-cover" />
      ) : (
        <span className="podcast-cover podcast-cover-empty" aria-hidden="true" />
      )}
      <div className="podcast-body">
        <div className="podcast-kicker">{PODCAST_NAME}</div>
        <div className="podcast-title" data-testid="podcast-title">
          {episode.title}
        </div>
        {meta && (
          <div className="podcast-meta" data-testid="podcast-meta">
            {meta}
          </div>
        )}
      </div>
      <button
        type="button"
        className="podcast-play"
        onClick={togglePlay}
        aria-label={playing ? `Pausa ${episode.title}` : `Spela senaste avsnittet: ${episode.title}`}
        data-testid="podcast-play"
      >
        {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
      </button>
    </div>
  );
}

/** The floating mini-player, above the navigation bar, on every page. */
export function PodcastMiniPlayer() {
  const { episode, status, active, currentTime, duration, togglePlay, skip, seekTo, close } = usePodcast();
  if (!active || !episode) return null;
  const playing = status === "playing";
  const total = duration > 0 ? duration : episode.durationSeconds ?? 0;
  return (
    <section className="podcast-player" aria-label="Poddspelare" data-testid="podcast-player">
      <div className="podcast-player-row">
        {episode.imageUrl ? (
          <img className="podcast-player-cover" src={episode.imageUrl} alt="" />
        ) : (
          <span className="podcast-player-cover podcast-cover-empty" aria-hidden="true" />
        )}
        <div className="podcast-player-meta">
          <span className="podcast-player-title" data-testid="podcast-player-title">
            {episode.title}
          </span>
          <span className="podcast-player-sub">{PODCAST_NAME}</span>
        </div>
        <button
          type="button"
          className="podcast-player-btn"
          onClick={() => skip(-SEEK_STEP_SECONDS)}
          aria-label={`Spola tillbaka ${SEEK_STEP_SECONDS} sekunder`}
          data-testid="podcast-back"
        >
          −15
        </button>
        <button
          type="button"
          className="podcast-player-btn podcast-player-play"
          onClick={togglePlay}
          aria-label={playing ? "Pausa" : "Spela"}
          data-testid="podcast-player-toggle"
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <button
          type="button"
          className="podcast-player-btn"
          onClick={() => skip(SEEK_STEP_SECONDS)}
          aria-label={`Spola framåt ${SEEK_STEP_SECONDS} sekunder`}
          data-testid="podcast-forward"
        >
          +15
        </button>
        <button
          type="button"
          className="podcast-player-close"
          onClick={close}
          aria-label="Stäng spelaren"
          data-testid="podcast-player-close"
        >
          <X aria-hidden />
        </button>
      </div>
      <PodcastSeekBar currentTime={currentTime} duration={total} onSeek={seekTo} />
    </section>
  );
}

function PodcastSeekBar({
  currentTime,
  duration,
  onSeek,
}: {
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const durationRef = useRef(duration);
  const seekRef = useRef(onSeek);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);
  useEffect(() => {
    seekRef.current = onSeek;
  }, [onSeek]);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    return installPodcastSeekPointerHandlers(bar, {
      getDuration: () => durationRef.current,
      seekToFraction: (fraction) => {
        const d = durationRef.current;
        if (d > 0) seekRef.current(fraction * d);
        setPreview(null);
      },
      onPreview: (fraction) => {
        const d = durationRef.current;
        if (d > 0) setPreview(fraction * d);
      },
      onRestore: () => setPreview(null),
    });
  }, []);

  const display = preview ?? currentTime;
  const fraction = duration > 0 ? Math.min(1, Math.max(0, display / duration)) : 0;

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!(duration > 0)) return;
    const step = e.shiftKey ? SEEK_STEP_SECONDS : 5;
    let target: number | null = null;
    if (e.key === "Home") target = 0;
    else if (e.key === "End") target = duration;
    else if (e.key === "ArrowLeft") target = Math.max(0, display - step);
    else if (e.key === "ArrowRight") target = Math.min(duration, display + step);
    if (target != null) {
      e.preventDefault();
      onSeek(target);
    }
  };

  return (
    <div className="podcast-seek-row">
      <span className="podcast-time" data-testid="podcast-time-current">
        {formatPodcastClock(display)}
      </span>
      <div
        ref={barRef}
        className="podcast-slider"
        role="slider"
        aria-label="Spola i avsnittet"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(display)}
        aria-valuetext={`${formatPodcastClock(display)} av ${formatPodcastClock(duration)}`}
        tabIndex={0}
        onKeyDown={onKeyDown}
        data-testid="podcast-slider"
      >
        <div className="podcast-slider-fill" style={{ width: `${fraction * 100}%` }} />
        <div className="podcast-slider-thumb" style={{ left: `${fraction * 100}%` }} />
      </div>
      <span className="podcast-time" data-testid="podcast-time-total">
        {formatPodcastClock(duration)}
      </span>
    </div>
  );
}
