/**
 * The examine card (iteration 49): looking at an object shows it up close in 3D on the left, which you can turn
 * and zoom, with what you notice about it on the right. Some objects have more to see: the wedding photo turns
 * over, the album has pages, the fridge stands open.
 *
 * The close-up is its own small canvas. The room behind stops redrawing while a card is open (GameCanvas).
 */
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Center, Html } from "@react-three/drei";
import { Box3, Quaternion, Sphere, Vector3 } from "three";
import type { Group, Mesh, PerspectiveCamera } from "three";
import { useGame } from "../store.ts";
import { t, hasString } from "../strings.ts";
import { Art } from "../scene/Room.tsx";
import { RoomNode } from "../scene/House.tsx";
import { OpenAlbum } from "../scene/props.tsx";
import { facingTurn, isAlbum, stepView, viewCount, viewer, viewsFor } from "../examine.ts";
import type { PublicScene } from "@gwp/engine";
import type { CardId } from "../scene/photos.ts";
import { touchOnly } from "../settings.ts";

type Item = PublicScene["interactables"][number];

/** Writing on the back of a picture, by scene node: turn it over to read it (12-12). */
const BACKS: Record<string, CardId> = { WeddingPhotoCN: "wedding_cn_back" };

function Subject({ item, view, turn }: { item: Item; view: number; turn: number }) {
  if (isAlbum(item.node)) return <OpenAlbum album={item.node} spread={view} />;
  const detail = item.node === "WeddingPhoto" ? { flipped: view === 1 } : item.kind === "fixture" ? { open: true } : undefined;
  // The room model's own object, except where the close-up shows more than the room does (the photo's back,
  // the open fridge).
  const own = item.model && !detail;
  return (
    <Facing turn={turn}>
      {own ? (
        <RoomNode name={item.model!} model={useGame.getState().scene?.model} photos={useGame.getState().scene?.photos} back={BACKS[item.node]} />
      ) : (
        <Art item={item} detail={detail} />
      )}
    </Facing>
  );
}

/**
 * Which way the object faces the close-up camera. A picture, sign or calendar (anything with a printed `_photo`
 * sheet) shows its face square on, stand or wall angle undone (12-12, from play: the wedding photo came up side on).
 * Anything else shows the side the player was looking at in the room (`turn`).
 */
function Facing({ turn, children }: { turn: number; children: ReactNode }) {
  const g = useRef<Group>(null);
  useLayoutEffect(() => {
    const grp = g.current;
    if (!grp) return;
    grp.quaternion.identity();
    grp.rotation.set(0, turn, 0);
    let print: Mesh | null = null;
    grp.traverse((o) => {
      if (!print && (o as Mesh).isMesh && (/_photo$/.test(o.name) || /_photo$/.test(o.parent?.name ?? ""))) print = o as Mesh;
    });
    if (!print) return;
    const sheet = print as Mesh;
    grp.quaternion.identity();
    grp.updateMatrixWorld(true);
    // The sheet's thin side is its normal; it points out of the frame, away from the frame's middle.
    sheet.geometry.computeBoundingBox();
    const size = sheet.geometry.boundingBox!.getSize(new Vector3()).toArray();
    const thin = size.indexOf(Math.min(...size));
    const toGroup = grp.matrixWorld.clone().invert().multiply(sheet.matrixWorld);
    const n = new Vector3().setComponent(thin, 1).transformDirection(toGroup);
    const sheetMid = sheet.geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(toGroup);
    const out = sheetMid.sub(new Box3().setFromObject(grp).getCenter(new Vector3()).applyMatrix4(grp.matrixWorld.clone().invert()));
    const along = out.dot(n);
    const seen = new Vector3(-Math.sin(turn), 0, Math.cos(turn)); // the side the player saw
    if (along < -1e-4 || (Math.abs(along) <= 1e-4 && n.dot(seen) < 0)) n.negate();
    grp.quaternion.setFromUnitVectors(n, new Vector3(0, 0, 1));
  }, [turn]);
  return <group ref={g}>{children}</group>;
}

/** The camera looks at the object's centre from a little above. */
const LOOK = new Vector3(0, 0.22, 1).normalize();
const Y = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);

/**
 * Holds the object at the middle of the view and turns it about its own centre (12-12, from play: the orbiting
 * camera turned it about an axis at its base, awkward for flat things). Dragging turns it the way the hand moves,
 * any direction, about the screen's axes; "turn over" spins it half way round; the wheel or a pinch zooms.
 */
function Turntable({ children, margin, flips, resets }: { children: ReactNode; margin: number; flips: number; resets: number }) {
  const spin = useRef<Group>(null);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const goal = useRef(new Quaternion());
  const zoom = useRef(1);
  const fit = useRef(2);

  // How far back the camera stands so the whole object fits, measured upright, once it has loaded (and on resize).
  useLayoutEffect(() => {
    const g = spin.current;
    if (!g) return;
    const was = g.quaternion.clone();
    g.quaternion.identity();
    g.updateMatrixWorld(true);
    const sphere = new Box3().setFromObject(g).getBoundingSphere(new Sphere());
    g.quaternion.copy(was);
    const vfov = (camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (size.width / Math.max(1, size.height)));
    if (sphere.radius > 0) fit.current = (sphere.radius * margin) / Math.sin(Math.min(vfov, hfov) / 2);
  }, [camera, size.width, size.height, margin]);

  // Turn over: half a turn about the screen's upright axis.
  useEffect(() => {
    if (flips) goal.current.premultiply(new Quaternion().setFromAxisAngle(Y, Math.PI));
  }, [flips]);
  useEffect(() => {
    if (!resets) return;
    goal.current.identity();
    zoom.current = 1;
  }, [resets]);

  useEffect(() => {
    const el = gl.domElement;
    const down = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const turn = (dx: number, dy: number) => {
      const k = 3.2 / Math.max(240, Math.min(el.clientWidth, el.clientHeight));
      const up = Y.clone().applyQuaternion(camera.quaternion);
      const right = X.clone().applyQuaternion(camera.quaternion);
      goal.current.premultiply(new Quaternion().setFromAxisAngle(up, dx * k)).premultiply(new Quaternion().setFromAxisAngle(right, dy * k)).normalize();
    };
    const zoomBy = (f: number) => (zoom.current = Math.min(2.5, Math.max(0.3, zoom.current * f)));
    const onDown = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = 0;
    };
    const onMove = (e: PointerEvent) => {
      const was = down.get(e.pointerId);
      if (!was) return;
      if (down.size === 1) turn(e.clientX - was.x, e.clientY - was.y);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 2) {
        const [a, b] = [...down.values()];
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        if (pinch) zoomBy(pinch / d);
        pinch = d;
      }
    };
    const onUp = (e: PointerEvent) => {
      down.delete(e.pointerId);
      pinch = 0;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(Math.exp(e.deltaY * 0.0012));
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
    };
  }, [gl, camera]);

  useFrame((_, dt) => {
    spin.current?.quaternion.slerp(goal.current, 1 - Math.exp(-dt * 12));
    const d = fit.current * zoom.current;
    camera.position.copy(LOOK).multiplyScalar(d);
    camera.lookAt(0, 0, 0);
    camera.near = d / 200;
    camera.far = d * 20 + 5;
    camera.updateProjectionMatrix();
  });

  return (
    <group ref={spin}>
      <Center>{children}</Center>
    </group>
  );
}

function Stage({ item, view, flips, resets }: { item: Item; view: number; flips: number; resets: number }) {
  // Show the side meant to be seen: the one facing the object's own view in the room (the TV's screen from the TV
  // corner, 12-12), or else the side facing where the player stands. The room model's own objects keep their room
  // turn, so only Art needs its rotation undone.
  const [turn] = useState(() => {
    const seat = useGame.getState().scene?.views?.find((v) => v.id === item.view)?.pos;
    const ownModel = Boolean(item.model) && item.node !== "WeddingPhoto" && item.kind !== "fixture" && !isAlbum(item.node);
    return facingTurn(item.position[0], item.position[2], ownModel ? 0 : (item.rotation_y ?? 0), seat?.[0] ?? viewer.x, seat?.[2] ?? viewer.z);
  });
  return (
    <Canvas
      className="examine-canvas"
      dpr={[1, 1.5]}
      flat
      gl={{ antialias: true }}
      camera={{ fov: 32, position: [0, 0.4, 2], near: 0.01, far: 50 }}
      aria-label={t("examine.view", { label: item.label })}
      role="img"
    >
      <color attach="background" args={["#2a2018"]} />
      <hemisphereLight args={["#fff1d6", "#4a3426", 1.4]} />
      <directionalLight position={[1.5, 2.2, 2.5]} intensity={2.4} color="#fff4e0" />
      <directionalLight position={[-2, 1, -1.5]} intensity={0.7} color="#c8d8ff" />
      <Suspense
        fallback={
          <Html center>
            <div className="loading-pill">{t("examine.loading")}</div>
          </Html>
        }
      >
        {/* Fit once per object; turning pages or flipping the photo keeps the zoom the player chose. */}
        <Turntable margin={item.kind === "fixture" ? 1.0 : isAlbum(item.node) ? 0.74 : 1.12} flips={flips} resets={resets}>
          <Subject item={item} view={view} turn={turn} />
        </Turntable>
      </Suspense>
    </Canvas>
  );
}

export function ExamineCard({ objectId }: { objectId: string }) {
  const scene = useGame((s) => s.scene);
  const run = useGame((s) => s.run)!;
  const { openPanel, setOpened, showObject, offerCookie, callMichael } = useGame();
  const busy = useGame((s) => s.busy);
  const [view, setView] = useState(0);
  const [flips, setFlips] = useState(0);
  const [resets, setResets] = useState(0);
  const it = scene?.interactables.find((i) => i.id === objectId);
  // ← and → turn the album's pages (or the photo over), as the buttons do (review 3, F12).
  useEffect(() => {
    if (!it) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (document.activeElement instanceof HTMLInputElement) return;
      e.preventDefault();
      setView((v) => stepView(it.node, v, e.key === "ArrowRight" ? 1 : -1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [it]);
  if (!it) return null;
  const views = viewsFor(it.node);
  const n = viewCount(it.node);

  return (
    <div className="card examine-card">
      <div className="examine-stage">
        <Stage key={it.id} item={it} view={view} flips={flips} resets={resets} />
        <div className="examine-hint">{t(touchOnly() ? "examine.hintTouch" : "examine.hint")}</div>
        <div className="examine-tools">
          <button className="ghost" onClick={() => setFlips((n) => n + 1)}>
            {t("examine.flip")}
          </button>
          <button className="ghost" onClick={() => setResets((n) => n + 1)}>
            {t("examine.reset")}
          </button>
        </div>
      </div>
      <div className="examine-text">
        <h3 id="panel-title" className="cap">
          {it.label}
        </h3>
        {views?.kind === "sides" && (
          <div className="examine-tabs" role="group">
            {views.labels.map((key, i) => (
              <button key={key} className={i === view ? "" : "ghost"} aria-pressed={i === view} onClick={() => setView(i)}>
                {t(key)}
              </button>
            ))}
          </div>
        )}
        {views?.kind === "pages" && (
          <div className="examine-tabs" role="group">
            <button className="ghost" aria-label={t("examine.prev")} onClick={() => setView(stepView(it.node, view, -1))}>
              ◀
            </button>
            <span aria-live="polite">{t("examine.page", { n: view + 1, total: n })}</span>
            <button className="ghost" aria-label={t("examine.next")} onClick={() => setView(stepView(it.node, view, 1))}>
              ▶
            </button>
          </div>
        )}
        {/* An album page says what's on that page (review F9); the whole card text goes to the notebook. */}
        <p>{views?.kind === "pages" && hasString(`examine.pages.${it.id}.${view + 1}`) ? t(`examine.pages.${it.id}.${view + 1}`) : it.inspect_text}</p>
        <div className="examine-actions">
          {it.kind === "glasses" ? (
            <button disabled={run.glasses || !run.note.smudged} onClick={() => void useGame.getState().putOnGlasses()}>
              {run.glasses ? t("glasses.wearing") : run.note.smudged ? t("glasses.putOn") : t("glasses.notNeeded")}
            </button>
          ) : it.kind === "phone" ? (
            <button disabled={busy || run.callsLeft <= 0 || run.status !== "playing"} onClick={() => void callMichael()}>
              {run.callsLeft > 0 ? t("phone.call", { n: run.callsLeft }) : t("phone.none")}
            </button>
          ) : it.kind === "cookie_jar" ? (
            <button disabled={run.cookies <= 0 || busy} onClick={() => void offerCookie()}>
              {run.cookies <= 0 ? t("cookie.none") : t("cookie.give")}
            </button>
          ) : it.kind === "fixture" ? (
            <button
              onClick={() => {
                setOpened(it.id, false);
                openPanel(null);
              }}
            >
              {t("fixture.close", { label: it.label })}
            </button>
          ) : (
            <button disabled={busy || run.status !== "playing"} onClick={() => void showObject(it.id)}>
              {t("inspect.show")}
            </button>
          )}
          <button className="ghost" onClick={() => openPanel(null)}>
            {t("close")}
          </button>
        </div>
      </div>
    </div>
  );
}
