import { Component, Suspense, lazy, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { SettingsCard } from "./ui/Settings.tsx";
import { applyTextSettings, touchOnly, useSettings } from "./settings.ts";
import { useGame } from "./store.ts";
import { switchLang, t, uiLang } from "./strings.ts";
import { fullestMemoir } from "./memoir.ts";
import { dailyStreak, formatCountdown, loadDailyRecords } from "./daily.ts";
import { forgetLesson, hasVisited } from "./firsts.ts";
import { loadNoteStars } from "./noteStars.ts";
import { startMusic } from "./audio.ts";

/** The 3D room and HUD are their own chunk; the title screen shows while it loads. */
const loadGame = () => import("./Game.tsx");
const Game = lazy(loadGame);

/** "12 of 30 visits today solved it, in 9 questions (median)". */
export function dailyStatsLine(s: { finished: number; solved: number; medianQuestions?: number }): string {
  const base = t("daily.stats", { solved: s.solved, finished: s.finished, pct: Math.round((100 * s.solved) / s.finished) });
  return s.medianQuestions !== undefined ? `${base} ${t("daily.statsMedian", { n: s.medianQuestions })}` : base;
}

/** Today's Daily Grandma: play it, or see how you did and when the next one comes. */
function DailyBox() {
  const daily = useGame((s) => s.daily);
  const dailyAt = useGame((s) => s.dailyAt);
  const startDaily = useGame((s) => s.startDaily);
  const busy = useGame((s) => s.busy);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const left = daily ? Math.max(0, daily.resetsInSeconds - Math.floor((now - dailyAt) / 1000)) : 1;
  useEffect(() => {
    if (daily && left === 0) useGame.getState().refreshDaily(); // a new Grandma is up
  }, [daily, left]);
  if (!daily) return null;
  const records = loadDailyRecords();
  const rec = records[daily.number];
  const streak = dailyStreak(records, daily.number);
  const vars = { n: daily.number, difficulty: t(`difficulty.${daily.difficulty}`), name: daily.grandma.nickname ?? daily.grandma.name };
  return (
    <div className="daily-box">
      <button className="secondary" disabled={busy} onClick={() => void startDaily()}>
        {rec ? t("daily.again", vars) : t("daily.play", vars)}
      </button>
      {rec && (
        <p className="daily-status">
          {rec.solved ? t("daily.solved", { stars: "★".repeat(rec.stars), n: rec.questions }) : t("daily.failed")} · {t("daily.next", { time: formatCountdown(left) })}
        </p>
      )}
      {streak > 1 && <p className="daily-status">{t("daily.streak", { n: streak })}</p>}
      {daily.stats && <p className="daily-status">{dailyStatsLine(daily.stats)}</p>}
    </div>
  );
}

/** Stars as text with a spoken label (never colour alone). */
function Stars({ n, of = 3 }: { n: number; of?: number }) {
  return (
    <span className="note-stars" role="img" aria-label={t("result.starsLabel", { n })}>
      {"★".repeat(n)}
      <span className="dim">{"☆".repeat(Math.max(0, of - n))}</span>
    </span>
  );
}

/**
 * "How hard today?" The three tiers with your best stars (docs/15). Each visit draws a new note of the tier from
 * Grandma's part bank, so there is no list of notes to pick from any more.
 */
function NotePicker({ onBack }: { onBack: () => void }) {
  const tiers = useGame((s) => s.notes);
  const start = useGame((s) => s.start);
  const busy = useGame((s) => s.busy);
  const [stars] = useState(loadNoteStars);
  return (
    <div className="picker" role="dialog" aria-labelledby="picker-title">
      <div className="picker-head">
        <div>
          <h2 id="picker-title">{t("title.pick")}</h2>
          <p className="picker-help">{t("title.pickHelp")}</p>
        </div>
        <button className="secondary" onClick={onBack}>
          {t("title.back")}
        </button>
      </div>
      <div className="note-grid">
        {(tiers ?? []).map((n, i) => (
          <button key={n.difficulty} className={`note-choice ${n.difficulty}`} disabled={busy} autoFocus={i === 0} onClick={() => void start(n.difficulty as "easy" | "medium" | "hard")} style={{ ["--tilt" as string]: `${((i * 37) % 5) - 2}deg` }}>
            <span className="note-meta">
              <span>{t(`difficulty.${n.difficulty}`)}</span>
              <Stars n={stars[n.difficulty] ?? 0} />
            </span>
            <span className="note-text">{t(`tier.${n.difficulty}`)}</span>
            <span className="note-count">{t("tier.count", { n: n.notes })}</span>
          </button>
        ))}
        {tiers === null && <p>{t("loading.door")}</p>}
      </div>
      <DailyBox />
    </div>
  );
}

function HowToPlay({ onClose, onGuided }: { onClose: () => void; onGuided: () => void }) {
  return (
    <div className="card howto" role="dialog" aria-labelledby="howto-title">
      <h3 id="howto-title">{t("howto.title")}</h3>
      <ol>
        <li>{t("howto.1")}</li>
        <li>{t("howto.2")}</li>
        <li>{t("howto.3")}</li>
        <li>{t("howto.4")}</li>
        <li>{t("howto.5")}</li>
      </ol>
      <p className="hint">{t(touchOnly() ? "howto.touch" : "howto.keys")}</p>
      <div className="title-buttons">
        <button autoFocus onClick={onGuided}>
          {t("howto.guided")}
        </button>
        <button className="secondary" onClick={onClose}>
          {t("close")}
        </button>
      </div>
    </div>
  );
}

/** The title over the live room (the camera drifts behind it), as in the Godot edition. */
/**
 * The waltz on the title too (iteration 56), from the player's first click or key there: browsers only allow
 * sound after an interaction. It carries on into the visit, which starts the same loop.
 */
function useTitleMusic() {
  const musicOn = useSettings((s) => s.musicVolume > 0);
  useEffect(() => {
    if (!musicOn) return;
    const go = () => startMusic();
    window.addEventListener("pointerdown", go, { once: true });
    window.addEventListener("keydown", go, { once: true });
    return () => {
      window.removeEventListener("pointerdown", go);
      window.removeEventListener("keydown", go);
    };
  }, [musicOn]);
}

function TitleScreen() {
  useTitleMusic();
  const busy = useGame((s) => s.busy);
  const error = useGame((s) => s.error);
  const health = useGame((s) => s.health);
  const start = useGame((s) => s.start);
  const resumable = useGame((s) => s.resumable);
  const resume = useGame((s) => s.resume);
  const [step, setStep] = useState<"home" | "pick">("home");
  const [panel, setPanel] = useState<"settings" | "howto" | null>(null);
  const [firstVisit] = useState(() => !hasVisited());
  const [memoir] = useState(() => fullestMemoir(undefined, uiLang));
  return (
    <div className="title-screen over-room">
      {panel && (
        <div className="panel-wrap" role="dialog" aria-labelledby="panel-title">
          {panel === "settings" ? <SettingsCard onClose={() => setPanel(null)} /> : <HowToPlay onClose={() => setPanel(null)} onGuided={() => { forgetLesson("tutorial"); setPanel(null); void start("easy"); }} />}
        </div>
      )}
      {step === "home" ? (
        <div className="title-column">
          <p className="kicker">{t("title.kicker")}</p>
          {/* A non-breaking hyphen: "Wi-Fi" never splits across lines. */}
          <h1>{t("title").replace("-", "‑")}</h1>
          <p className="premise">{t("premise")}</p>
          {memoir && <p className="memoir-line">📖 {t("memoir.count", { name: memoir.name, n: memoir.heard, total: memoir.total })}</p>}
          <div className="title-buttons">
            {/* A visit left half-way (reload, a phone closing the tab) can be picked up again (iteration 56). */}
            {resumable && (
              <button className="primary big resume" autoFocus disabled={busy} onClick={() => void resume()}>
                {t("resume.button")}
                <small>{t("resume.detail", { note: resumable.note, n: resumable.questions })}</small>
              </button>
            )}
            {/* The very first visit goes straight in on Easy: playing within seconds (plan A1). */}
            <button className="primary big" autoFocus={!resumable} disabled={busy} onClick={() => (firstVisit ? void start("easy") : setStep("pick"))}>
              {t("title.firstVisit")}
            </button>
            {firstVisit && (
              <button className="secondary" onClick={() => setStep("pick")}>
                {t("title.chooseNote")}
              </button>
            )}
            <button className="secondary" onClick={() => setPanel("howto")}>
              {t("howto.title")}
            </button>
            <button className="secondary" onClick={() => setPanel("settings")}>
              {t("settings.title")}
            </button>
            <button className="secondary lang-switch" lang={uiLang === "en" ? "zh-CN" : "en"} onClick={() => switchLang(uiLang === "en" ? "zh-CN" : "en")}>
              {t("lang.switch")}
            </button>
          </div>
          {health && import.meta.env.DEV && <div className="badge">{health.grandmaMode === "mock" ? t("mode.mock") : t("mode.llm", { model: (uiLang === "zh-CN" && health.modelZh) || health.model || "" })}</div>}
          {health?.degraded && <p className="device-note">{t(`mode.degraded.${health.degraded}`)}</p>}
          {error && <div className="error">{error}</div>}
        </div>
      ) : (
        <NotePicker onBack={() => setStep("home")} />
      )}
    </div>
  );
}

export function App() {
  const init = useGame((s) => s.init);
  const run = useGame((s) => s.run);
  const scene = useGame((s) => s.scene);
  const textScale = useSettings((s) => s.textScale);
  const readableFont = useSettings((s) => s.readableFont);
  const highContrast = useSettings((s) => s.highContrast);
  useEffect(() => {
    void init();
  }, [init]);
  useEffect(() => applyTextSettings({ textScale, readableFont, highContrast }), [textScale, readableFont, highContrast]);
  useEffect(() => {
    void loadGame().catch(() => undefined); // prefetch; a real failure shows when the game mounts
  }, []);
  return (
    <>
      {/* A still of her room until the 3D one has downloaded (12-13, phones: no empty half-screen), and on a phone
          held sideways, a deliberate "turn it upright" card (the room and chat are laid out for portrait). */}
      <div className="poster" aria-hidden="true" />
      <div className="rotate-card" role="alert">
        <div className="rotate-icon" aria-hidden="true">📱</div>
        <h2>{t("rotate.title")}</h2>
        <p>{t("rotate.body")}</p>
      </div>
      {scene && (
        <GameErrorBoundary>
          <Suspense fallback={run ? <div className="title-screen"><p className="tagline">{t("loading.door")}</p></div> : null}>
            <Game scene={scene} />
          </Suspense>
        </GameErrorBoundary>
      )}
      {!run && <TitleScreen />}
    </>
  );
}

/**
 * If the 3D room can't start (no WebGL, a failed download, a crash while drawing), say so in plain words
 * with a way back, instead of a blank page (review, iteration 39).
 */
class GameErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(err: unknown) {
    console.error("[game] the room failed to start:", err);
    // Dev only: keep the cause where automated playtests can read it.
    if (import.meta.env.DEV) Object.assign(window, { __gameError: err instanceof Error ? `${err.message}
${err.stack}` : String(err) });
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="title-screen" role="alert">
        <h1>{t("title")}</h1>
        <p className="tagline">{t("error.room")}</p>
        <div className="difficulty">
          <button onClick={() => window.location.reload()}>{t("error.reload")}</button>
          <button className="ghost" onClick={() => useGame.getState().leave()}>
            {t("error.back")}
          </button>
        </div>
      </div>
    );
  }
}
