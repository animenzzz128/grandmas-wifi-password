/**
 * The 3D room and its HUD, loaded as their own chunk (three.js and drei are most of the JS), so the
 * title screen appears without waiting for them. The room also shows behind the title screen.
 */
import { useEffect, useState } from "react";
import { useProgress } from "@react-three/drei";
import type { PublicScene } from "@gwp/engine";
import { GameCanvas } from "./scene/GameCanvas.tsx";
import { Hud } from "./ui/Hud.tsx";
import { useGame } from "./store.ts";
import { t } from "./strings.ts";

/** Whether the room has downloaded: until then the poster stays up (html[data-room], house.css) and no HUD shows. */
function useRoomReady(): { ready: boolean; progress: number } {
  const { active, progress, loaded, total } = useProgress();
  // Latched: the loading progress is global, so a model loaded later (a close-up, the photos' figures) must not
  // send the game back to the loading poster and take the HUD away mid-visit.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready && !active && total > 0 && loaded >= total) setReady(true);
  }, [ready, active, total, loaded]);
  useEffect(() => {
    document.documentElement.dataset.room = ready ? "ready" : "loading";
  }, [ready]);
  return { ready, progress };
}

/** While the house is still downloading, say so over the poster, with a bar (12-13: not the HUD over black). */
function HouseLoading({ progress, playing }: { progress: number; playing: boolean }) {
  const pct = Math.round(progress);
  return (
    <div className={`loading-pill house-loading ${playing ? "playing" : ""}`} role="status">
      {t("loading.room", { pct })}
      <span className="loading-bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

export default function Game({ scene }: { scene: PublicScene }) {
  const playing = useGame((s) => Boolean(s.run));
  const { ready, progress } = useRoomReady();
  useEffect(() => {
    if (playing) document.documentElement.dataset.playing = "1";
    else delete document.documentElement.dataset.playing;
  }, [playing]);
  return (
    <>
      <GameCanvas scene={scene} />
      {!ready && <HouseLoading progress={progress} playing={playing} />}
      {playing && ready && <Hud />}
    </>
  );
}
