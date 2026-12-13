import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ACESFilmicToneMapping, AgXToneMapping, PCFShadowMap } from "three";
import { ADAPT, adapt, medianFps, qualityStep, shouldDraw } from "./adaptive.ts";
import { t } from "../strings.ts";
import { touchOnly, useSettings } from "../settings.ts";
import { useGame } from "../store.ts";
import { RetroFilter } from "./RetroFilter.tsx";
import type { PublicScene } from "@gwp/engine";
import { House } from "./House.tsx";
import type { HouseInfo } from "./House.tsx";
import { Rosie } from "./Rosie.tsx";
import { ViewRig } from "./ViewRig.tsx";
import { HighPost } from "./HighPost.tsx";
import { setMetalEnvironment, setRichMaterials } from "./materials.ts";
import { PMREMGenerator } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const PARAMS = new URLSearchParams(location.search);
const POST_PARAM = PARAMS.get("post");

/** Resolution by quality (device pixels per CSS pixel), capped by the screen. ?px= pins it (screenshots). */
const PINNED = PARAMS.has("px") ? Math.min(2, Math.max(0.25, Number(PARAMS.get("px")) || 1)) : null;
const MAX_DPR = { low: 1, medium: 1.25, high: 2 } as const;
/**
 * Phones (12-13, phone review round 0): Low's 1x picture on a 2-3x screen, unsmoothed, broke her face into
 * stair-steps. They draw up to 1.5x with antialiasing (cheap on phone GPUs) and pay for it with fewer draw calls
 * (mergeParts) and no shadows; the adaptive resolution still steps down on a slow phone.
 */
const PHONE = touchOnly();
const PHONE_DPR = 1.5;

/** Dev only: the renderer and scene for performance checks from the console (draw calls, frame cost). */
function DevHooks() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const get = useThree((s) => s.get);
  useEffect(() => {
    // advance(): draw one whole frame on demand (post-processing included), for timing from the console.
    if (import.meta.env.DEV) Object.assign(window, { __three: { gl, scene, camera, advance: () => get().advance(performance.now()) } });
  }, [gl, scene, camera, get]);
  return null;
}

/**
 * Watches the frame rate and calls `onScale` with a new resolution scale when it should change (see
 * adaptive.ts). Frames longer than a quarter second (a hidden tab, a breakpoint) aren't counted.
 */
function AdaptiveResolution({ scale, max, onScale }: { scale: number; max: number; onScale: (scale: number) => void }) {
  const acc = useRef({ time: 0, dts: [] as number[], goodStreak: 0, slowStreak: 0 });
  useFrame((_, dt) => {
    if (dt > 0.25) return;
    const a = acc.current;
    a.time += dt;
    a.dts.push(dt);
    if (a.time < ADAPT.window) return;
    // The median frame, so a few hitches from outside the game (a live wallpaper, another tab) don't count.
    const fps = medianFps(a.dts);
    const next = adapt({ scale, goodStreak: a.goodStreak }, fps, max);
    Object.assign(a, { time: 0, dts: [], goodStreak: next.goodStreak });
    // Still slow: step the quality down too (High → Medium → Low), if the player left it on automatic.
    const q = qualityStep(a.slowStreak, fps);
    a.slowStreak = q.slowStreak;
    const prefs = useSettings.getState();
    if (q.down && prefs.autoQuality && prefs.quality !== "low") {
      const lower = prefs.quality === "high" ? "medium" : "low";
      prefs.set({ quality: lower });
      useGame.getState().showHint(t("settings.qualityLowered", { quality: t(`settings.quality.${lower}`) }));
    }
    if (import.meta.env.DEV) ((window as unknown as { __dprLog?: unknown[] }).__dprLog ??= []).push({ t: Math.round(performance.now()), fps: Math.round(fps), scale: next.scale });
    if (next.scale !== scale) onScale(next.scale);
  });
  return null;
}

/**
 * Draws at most about 60 frames a second, on every n-th screen refresh so the frames stay evenly spaced
 * (iteration 56). On a 144 or 240 Hz laptop screen the game used to draw 90–200 frames a second, which left
 * an integrated GPU no headroom: anything else using it (a live wallpaper) then showed up as stutter.
 * The canvas runs on demand, and this asks for each frame.
 */
function FrameCap({ paused }: { paused: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (paused) return;
    let id = 0, last = 0, drawn = 0, refresh = 0;
    const loop = (now: number) => {
      id = requestAnimationFrame(loop);
      // The screen's refresh interval: the shortest recent gap, eased (the window may move to another screen).
      if (last) refresh = refresh ? Math.min(now - last, refresh * 1.01) : now - last;
      last = now;
      if (shouldDraw(now - drawn, refresh)) {
        drawn = now;
        invalidate();
      }
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [invalidate, paused]);
  return null;
}

/** A soft studio room for the metals to reflect (iteration 56; see setMetalEnvironment). Made once per renderer. */
function MetalEnvironment() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    setMetalEnvironment(env);
    room.dispose();
    pmrem.dispose();
  }, [gl]);
  return null;
}

/**
 * Shadow maps on Medium and High; Low (phones) goes without. The room doesn't move, so the shadow maps are
 * drawn a few times while it settles and then kept (re-drawing the lamp's cube map every frame cost ~100 ms
 * on an integrated GPU). Grandma's own breathing doesn't change her shadow enough to notice.
 */
function ShadowSwitch({ ready }: { ready: boolean }) {
  const gl = useThree((s) => s.gl);
  const quality = useSettings((s) => s.quality);
  const frames = useRef(0);
  useEffect(() => {
    setRichMaterials(quality === "high");
    gl.shadowMap.enabled = quality !== "low";
    gl.shadowMap.type = PCFShadowMap;
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    frames.current = 0;
  }, [gl, quality, ready]);
  useFrame(() => {
    // A few refreshes after load or a quality change (models and Grandma's seat settle in the first frames).
    if (frames.current < 3) {
      frames.current++;
      gl.shadowMap.needsUpdate = true;
    }
  });
  return null;
}

export function GameCanvas({ scene }: { scene: PublicScene }) {
  const retro = useSettings((s) => s.retro) && POST_PARAM !== "0";
  const quality = useSettings((s) => s.quality);
  const max = Math.min(PHONE && quality === "low" ? PHONE_DPR : MAX_DPR[quality], typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const [dpr, setDpr] = useState(PINNED ?? max);
  useEffect(() => setDpr(PINNED ?? max), [max]);
  // Behind a close-up card the room stops redrawing (the card has its own small canvas; iteration 49).
  const examining = useGame((s) => s.panel?.type === "inspect");
  const [info, setInfo] = useState<HouseInfo | null>(null);
  const onReady = useCallback((i: HouseInfo) => setInfo(i), []);
  return (
    <Canvas
      id="game-canvas"
      dpr={dpr}
      shadows
      frameloop="demand"
      gl={{ antialias: quality !== "low" || PHONE, powerPreference: "high-performance", toneMapping: quality === "low" ? ACESFilmicToneMapping : AgXToneMapping, toneMappingExposure: 1.1 }}
      camera={{ fov: 55, near: 0.03, far: 60, position: [3, 1.6, -2.5] }}
    >
      <FrameCap paused={examining} />
      {PINNED === null && <AdaptiveResolution scale={dpr} max={max} onScale={setDpr} />}
      <ShadowSwitch ready={Boolean(info)} />
      <MetalEnvironment />
      <color attach="background" args={["#120c08"]} />
      <Suspense fallback={null}>
        <House scene={scene} onReady={onReady} />
        <Rosie seat={info?.seat ?? null} />
      </Suspense>
      <ViewRig scene={scene} info={info} />
      {import.meta.env.DEV && <DevHooks />}
      {retro ? <RetroFilter /> : quality === "high" && info && <HighPost ao={PARAMS.get("ao") === "1"} bloom={PARAMS.get("bloom") !== "0"} />}
    </Canvas>
  );
}
