/**
 * Grandma's photos, generated in the game: each one is a small 3D set (people from her base body, dogs,
 * a church, a porch) rendered once off screen, then "developed" into an old print (develop.ts). Cards with
 * writing (the back of the wedding photo, a birth announcement, album pages) are drawn on 2D canvases.
 *
 * What each photo shows follows the object's inspect text in data/scenes (the floor rule "text matches the
 * world"): e.g. the porch mailbox shows only "41", the last digit hidden by the rosebush.
 *
 * Results are cached as plain canvases, so any WebGL context (the room, the examine view) can make a texture.
 */
import { useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  SphereGeometry,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderTarget,
} from "three";
import type { BufferGeometry, Object3D, WebGLRenderer } from "three";
import { BODY_URL, HAIR_URL } from "./body.ts";
import { develop, flipRows } from "./develop.ts";
import type { PhotoStyle } from "./develop.ts";
import { buildDog, buildPerson } from "./people.ts";

/** Rosie's photos, then 奶奶's (docs/17): her wedding portrait, 爷爷 and his white pigeon, the black cat. */
export type PhotoId = "wedding" | "beagle" | "cocker" | "cherry" | "porch" | "cat" | "wedding_cn" | "pigeon" | "blackcat" | AlbumCnId | SignId;
/** The rest of 奶奶's album (12-12), as its inspect text tells it: West Lake, 卫东's first month, 姑姑 on the bike, 光荣退休, the new flat. */
type AlbumCnId = "westlake" | "baby1977" | "bike" | "retire" | "newflat";
/**
 * Printed and painted things in 奶奶's room (docs/17), drawn flat on a 2D canvas instead of rendered: the framed
 * 奖状, the upside-down 福 on the door, the calendar, the 1997 commemorative plate. The text follows the inspect
 * texts in data/scenes/nainai-living-room.json. The characters come from the player's own system fonts.
 */
export type SignId = "award_cn" | "fu" | "calendar_cn" | "hk1997";
const SIGN_IDS: readonly SignId[] = ["award_cn", "fu", "calendar_cn", "hk1997"];
export const PHOTO_IDS: readonly PhotoId[] = ["wedding", "beagle", "cocker", "cherry", "porch", "cat", "wedding_cn", "pigeon", "blackcat", "westlake", "baby1977", "bike", "retire", "newflat", ...SIGN_IDS];
type RenderedId = Exclude<PhotoId, SignId>;
export const isSign = (id: string): id is SignId => (SIGN_IDS as readonly string[]).includes(id);
const KAI = '"KaiTi", "STKaiti", "Kaiti SC", "楷体", "AR PL UKai CN", serif';
const SONG = '"SimSun", "Songti SC", "STSong", "宋体", "Noto Serif CJK SC", serif';

/** A painted sign as a canvas (cached; no 3D rendering, so any context can use it). */
export function signCanvas(id: SignId): HTMLCanvasElement {
  const hit = signCache.get(id);
  if (hit) return hit;
  const c = drawSign(id);
  signCache.set(id, c);
  return c;
}
const signCache = new Map<SignId, HTMLCanvasElement>();

function drawSign(id: SignId): HTMLCanvasElement {
  const centred = (g: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color: string) => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, x, y);
  };
  switch (id) {
    case "award_cn":
      // A 1980s factory award: red paper, a gold border with a star, gold 奖状, the citation in black.
      return canvas(560, 400, (g) => {
        g.fillStyle = "#b8221a";
        g.fillRect(0, 0, 560, 400);
        g.strokeStyle = "#e7c35a";
        g.lineWidth = 10;
        g.strokeRect(18, 18, 524, 364);
        g.lineWidth = 3;
        g.strokeRect(34, 34, 492, 332);
        g.fillStyle = "#f7efd9";
        g.fillRect(60, 120, 440, 210);
        centred(g, "★", 280, 62, `40px ${SONG}`, "#f2cf5b");
        centred(g, "奖　状", 280, 98, `bold 52px ${KAI}`, "#f2cf5b");
        g.textAlign = "left";
        g.fillStyle = "#2a1c14";
        g.font = `30px ${KAI}`;
        g.fillText("授予周玉兰同志", 86, 160);
        g.fillText("“先进生产者”称号，", 86, 206);
        g.fillText("特发此状，以资鼓励。", 86, 252);
        centred(g, "国棉二厂", 410, 302, `28px ${KAI}`, "#2a1c14");
        g.strokeStyle = "rgba(200,30,30,0.75)";
        g.lineWidth = 5;
        g.beginPath();
        g.arc(410, 298, 34, 0, Math.PI * 2);
        g.stroke();
        // Old paper: the edge has yellowed.
        const grad = g.createRadialGradient(280, 225, 120, 280, 225, 320);
        grad.addColorStop(0, "rgba(255,240,200,0)");
        grad.addColorStop(1, "rgba(140,100,40,0.28)");
        g.fillStyle = grad;
        g.fillRect(60, 120, 440, 210);
      });
    case "fu":
      // 福 upside down (福到了) on a red diamond, the way every family pastes it on the door at New Year.
      return canvas(400, 400, (g) => {
        g.translate(200, 200);
        g.rotate(Math.PI / 4);
        g.fillStyle = "#c81f17";
        g.fillRect(-128, -128, 256, 256);
        g.strokeStyle = "#e9c25a";
        g.lineWidth = 6;
        g.strokeRect(-116, -116, 232, 232);
        g.rotate(-Math.PI / 4 + Math.PI);
        centred(g, "福", 0, 6, `bold 210px ${KAI}`, "#1c1410");
      });
    case "calendar_cn":
      // A wall calendar: a West Lake picture above this month's page (no year: the room doesn't say which).
      return canvas(360, 540, (g) => {
        g.fillStyle = "#faf6ec";
        g.fillRect(0, 0, 360, 540);
        const sky = g.createLinearGradient(0, 20, 0, 250);
        sky.addColorStop(0, "#9cc3dc");
        sky.addColorStop(1, "#e9f0e6");
        g.fillStyle = sky;
        g.fillRect(20, 20, 320, 230);
        g.fillStyle = "#7b9a86";
        g.beginPath();
        g.moveTo(20, 170);
        g.quadraticCurveTo(110, 110, 190, 160);
        g.quadraticCurveTo(260, 120, 340, 165);
        g.lineTo(340, 250);
        g.lineTo(20, 250);
        g.fill();
        g.fillStyle = "#5f87a6";
        g.fillRect(20, 195, 320, 55);
        g.fillStyle = "#3a3a3a";
        for (const x of [70, 230]) g.fillRect(x, 150, 6, 45);
        g.fillStyle = "#b8392e";
        g.fillRect(150, 140, 40, 8);
        centred(g, "十二月", 180, 290, `bold 34px ${SONG}`, "#b8221a");
        const days = ["日", "一", "二", "三", "四", "五", "六"];
        days.forEach((d, i) => centred(g, d, 40 + i * 47, 330, `20px ${SONG}`, i === 0 || i === 6 ? "#b8221a" : "#333"));
        for (let n = 1; n <= 31; n++) {
          const k = n + 1;
          const col = k % 7;
          const row = Math.floor(k / 7);
          centred(g, String(n), 40 + col * 47, 362 + row * 34, `20px ${SONG}`, col === 0 || col === 6 ? "#b8221a" : "#333");
        }
      });
    case "hk1997":
      // The commemorative plate: a white bauhinia on red in the middle, a gold line of text round it.
      return canvas(400, 400, (g) => {
        g.fillStyle = "#f6f2ea";
        g.fillRect(0, 0, 400, 400);
        g.fillStyle = "#c8251c";
        g.beginPath();
        g.arc(200, 185, 110, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#ffffff";
        for (let i = 0; i < 5; i++) {
          g.save();
          g.translate(200, 185);
          g.rotate((i * 2 * Math.PI) / 5);
          g.beginPath();
          g.moveTo(0, 0);
          g.bezierCurveTo(40, -20, 52, -78, 8, -92);
          g.bezierCurveTo(-14, -70, -26, -30, 0, 0);
          g.fill();
          g.fillStyle = "#c8251c";
          g.fillRect(8, -70, 3, 40);
          g.fillStyle = "#ffffff";
          g.restore();
        }
        centred(g, "香港回归", 200, 325, `bold 40px ${KAI}`, "#b8892c");
        centred(g, "1997.7.1", 200, 368, `30px ${SONG}`, "#b8892c");
      });
  }
}

interface PhotoSet {
  scene: Scene;
  camera: PerspectiveCamera;
}

/** Print size in pixels (rendered at twice this and scaled down, for smooth edges). */
const PRINT: Record<RenderedId, [number, number]> = {
  wedding: [300, 400],
  beagle: [400, 300],
  cocker: [400, 300],
  cherry: [400, 300],
  porch: [400, 300],
  cat: [400, 300],
  wedding_cn: [300, 400],
  pigeon: [400, 300],
  blackcat: [400, 300],
  westlake: [400, 300],
  baby1977: [300, 400],
  bike: [400, 300],
  retire: [300, 400],
  newflat: [400, 300],
};
const STYLE: Record<RenderedId, PhotoStyle> = {
  wedding: "bw",
  beagle: "faded",
  cocker: "faded",
  cherry: "faded",
  porch: "faded",
  cat: "faded",
  wedding_cn: "bw",
  pigeon: "faded",
  blackcat: "faded",
  westlake: "bw",
  baby1977: "bw",
  bike: "faded",
  retire: "faded",
  newflat: "faded",
};

const mat = (color: string, rough = 0.9) => new MeshStandardMaterial({ color, roughness: rough, flatShading: true });

function box(w: number, h: number, d: number, color: string | MeshStandardMaterial, x = 0, y = 0, z = 0) {
  const m = new Mesh(new BoxGeometry(w, h, d), typeof color === "string" ? mat(color) : color);
  m.position.set(x, y, z);
  return m;
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  return c;
}

function texture(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = NearestFilter;
  if (repeat) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

function setOf(sky: string, fov = 35): PhotoSet {
  const scene = new Scene();
  scene.background = new Color(sky);
  scene.add(new HemisphereLight("#eef2f6", "#5a4a3a", 1.3));
  const sun = new DirectionalLight("#fff4e0", 2.2);
  sun.position.set(-2, 4, 3);
  scene.add(sun);
  const camera = new PerspectiveCamera(fov, 4 / 3, 0.05, 50);
  return { scene, camera };
}

/** A soft dark blob under feet, so people don't float (no shadow maps needed). */
function blob(r: number, x = 0, y = 0.003, z = 0) {
  const m = new Mesh(new CircleGeometry(r, 16), new MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.3 }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

const bricks = () =>
  texture(
    canvas(64, 32, (g) => {
      g.fillStyle = "#cfc4b4";
      g.fillRect(0, 0, 64, 32);
      for (let row = 0; row < 4; row++)
        for (let i = -1; i < 4; i++) {
          const x = i * 16 + (row % 2) * 8;
          g.fillStyle = ["#8e4a36", "#9a5440", "#82432f"][(row + i + 3) % 3]!;
          g.fillRect(x + 1, row * 8 + 1, 14, 6);
        }
    }),
    [6, 6],
  );

const siding = (color: string) =>
  texture(
    canvas(16, 16, (g) => {
      g.fillStyle = color;
      g.fillRect(0, 0, 16, 16);
      g.fillStyle = "rgba(0,0,0,0.18)";
      for (let y = 3; y < 16; y += 4) g.fillRect(0, y, 16, 1);
    }),
    [6, 10],
  );

/** A bush of leaves with a few roses in it. */
function rosebush(r: number) {
  const g = new Group();
  const leaf = mat("#3f5a2e");
  const rose = mat("#b8333a", 0.7);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4;
    const m = new Mesh(new IcosahedronGeometry(r * (0.45 + (i % 3) * 0.08), 0), leaf);
    m.position.set(Math.cos(a) * r * 0.55, r * (0.5 + ((i * 7) % 5) * 0.12), Math.sin(a) * r * 0.4);
    g.add(m);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.7 + 0.4;
    const m = new Mesh(new IcosahedronGeometry(r * 0.13, 0), rose);
    m.position.set(Math.cos(a) * r * 0.7, r * (0.75 + (i % 3) * 0.2), Math.sin(a) * r * 0.5 + r * 0.25);
    g.add(m);
  }
  return g;
}

/** Two long braids over her shoulders, down to the waist, in little knots like real plaits. In her own space (she
 * faces +z), so they turn with her: from behind the ears, over the shoulders, down the front. */
function braids(her: Group, color: string, height: number) {
  const braid = mat(color);
  const k = height / 1.6;
  // Two plaits brought forward over the shoulders: a tapered rope with a few bands to read as plaited, a tie at the end.
  for (const side of [-1, 1]) {
    const top = new Vector3(side * 0.09 * k, 1.5 * k, 0.02 * k);
    const bottom = new Vector3(side * 0.11 * k, 1.1 * k, 0.17 * k); // over the jacket, not through it
    const len = top.distanceTo(bottom);
    const rope = new Mesh(new CylinderGeometry(0.018 * k, 0.009 * k, len, 10), braid);
    rope.position.copy(top).add(bottom).multiplyScalar(0.5);
    rope.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), top.clone().sub(bottom).normalize());
    her.add(rope);
    for (let i = 1; i < 7; i++) {
      const p = top.clone().lerp(bottom, i / 7);
      const band = new Mesh(new SphereGeometry((0.019 - i * 0.0013) * k, 10, 6), braid);
      band.scale.set(1, 0.55, 1);
      band.position.copy(p);
      her.add(band);
    }
    const tie = new Mesh(new SphereGeometry(0.008 * k, 8, 6), mat("#c23a30", 0.6));
    tie.position.copy(bottom);
    her.add(tie);
  }
}

/** Where a person's bone is, in the person's own space (after buildPerson). */
function boneAt(p: Group, name: string): Vector3 {
  p.updateMatrixWorld(true);
  return p.worldToLocal(p.getObjectByName(name)!.getWorldPosition(new Vector3()));
}

/** A round bar from a to b. */
function tube(a: [number, number, number], b: [number, number, number], r: number, m: MeshStandardMaterial) {
  const A = new Vector3(...a);
  const B = new Vector3(...b);
  const mesh = new Mesh(new CylinderGeometry(r, r, A.distanceTo(B), 8), m);
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return mesh;
}

/** A big red paper rosette with two ribbon tails, as pinned on a model worker or a man retiring. */
function rosette(size: number) {
  const g = new Group();
  const red = mat("#d42a22", 0.6);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const petal = new Mesh(new IcosahedronGeometry(size * 0.38, 0), red);
    petal.position.set(Math.cos(a) * size * 0.45, Math.sin(a) * size * 0.45, 0);
    g.add(petal);
  }
  g.add(new Mesh(new IcosahedronGeometry(size * 0.42, 1), red));
  for (const s of [-1, 1]) {
    const tail = new Mesh(new BoxGeometry(size * 0.35, size * 1.6, size * 0.05), red);
    tail.position.set(s * size * 0.25, -size * 1.2, -size * 0.1);
    tail.rotation.z = s * 0.18;
    g.add(tail);
  }
  return g;
}

/** A red cloth banner with yellow characters on it. */
function banner(text: string, w: number, h: number) {
  const c = canvas(512, Math.round((512 * h) / w), (g) => {
    g.fillStyle = "#b8231c";
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.fillStyle = "#f4d35e";
    g.font = `bold ${Math.round(g.canvas.height * 0.62)}px ${KAI}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 256, g.canvas.height / 2 + 2);
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: t, roughness: 1 }));
}

type Models = { body: Object3D; hair: Object3D };

const SETS: Record<RenderedId, (m: Models) => PhotoSet> = {
  // Black-and-white, 1961: Rosie and Walt on the church steps. Walt is squinting into the sun.
  wedding({ body, hair }) {
    const s = setOf("#c9cdd2", 30);
    s.camera.aspect = 3 / 4;
    const stone = mat("#b9b3a8");
    s.scene.add(box(8, 0.02, 6, "#8f8a80", 0, -0.01, 0));
    for (let i = 0; i < 3; i++) s.scene.add(box(4.2, 0.16, 0.42, stone, 0, 0.08 + i * 0.16, -0.2 - i * 0.42));
    s.scene.add(box(4.6, 3.6, 0.3, "#a9a296", 0, 1.8, -1.6));
    // Arched church door with columns.
    s.scene.add(box(1.2, 2.0, 0.1, "#3a2c22", 0, 1.48, -1.42));
    const arch = new Mesh(new CylinderGeometry(0.6, 0.6, 0.1, 16, 1, false, 0, Math.PI), mat("#3a2c22"));
    arch.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    arch.position.set(0, 2.48, -1.42);
    s.scene.add(arch);
    for (const x of [-0.85, 0.85]) s.scene.add(box(0.22, 2.6, 0.22, "#c4beb2", x, 1.78, -1.38));
    const top = 0.48;
    const rosie = buildPerson(body, hair, {
      outfit: { top: "#f4f1ea", bottom: "#f4f1ea", legs: "#f4f1ea", shoes: "#f4f1ea" },
      hair: "#3d2a1e",
      height: 1.62,
      hold: true,
      bouquet: true,
      veil: true,
      gown: "#f4f1ea",
    });
    rosie.position.set(-0.3, top, -0.75);
    rosie.rotation.y = 0.22;
    const walt = buildPerson(body, hair, {
      outfit: { top: "#25252b", bottom: "#25252b", legs: "#25252b", shoes: "#111111" },
      hair: "#241a14",
      height: 1.8,
      man: true,
      jacket: "#25252b",
    });
    walt.position.set(0.32, top, -0.8);
    walt.rotation.y = -0.18;
    s.scene.add(rosie, walt, blob(0.3, -0.3, top + 0.003, -0.75), blob(0.32, 0.32, top + 0.003, -0.8));
    s.camera.position.set(0, 1.75, 2.6);
    s.camera.lookAt(0, 1.62, -0.75);
    return s;
  },

  // A beagle with one floppy ear, chewing a sock, on the living-room rug.
  beagle() {
    const s = setOf("#d8cbb0", 40);
    s.scene.add(box(6, 0.02, 6, "#7a5a3c", 0, -0.01, 0));
    s.scene.add(box(2.4, 0.02, 1.6, "#8c3b3b", 0, 0.005, 0.1));
    s.scene.add(box(6, 2.4, 0.1, "#d9c9a3", 0, 1.2, -0.9));
    s.scene.add(box(6, 0.1, 0.03, "#6b4a2f", 0, 0.05, -0.84));
    const dog = buildDog({ coat: "#b8773a", saddle: "#1c1714", white: "#f1ece2", ears: "#9c5f2a", flippedEar: true, sock: true, height: 0.36 });
    dog.rotation.y = 0.75;
    s.scene.add(dog, blob(0.28, 0, 0.012, 0));
    s.camera.position.set(0.15, 0.55, 1.35);
    s.camera.lookAt(0, 0.25, 0);
    return s;
  },

  // A cocker spaniel sitting on a snowy porch step in falling snow, happy as anything: she was never the pet that hid
  // from the snow (the snow_pet riddle, iteration 71).
  cocker() {
    const s = setOf("#dfe5ea", 38);
    s.scene.add(box(8, 0.02, 8, "#eef1f4", 0, -0.01, 0));
    const wood = mat("#9b8a72");
    const snow = mat("#f6f8fa", 1);
    for (let i = 0; i < 3; i++) {
      s.scene.add(box(1.8, 0.18, 0.34, wood, 0, 0.09 + i * 0.18, -i * 0.34));
      s.scene.add(box(1.7, 0.04, 0.3, snow, 0, 0.2 + i * 0.18, -i * 0.34 + 0.01)); // snow on the step
    }
    s.scene.add(box(3, 0.54, 1.5, wood, 0, 0.27, -1.3));
    s.scene.add(box(2.9, 0.05, 1.4, snow, 0, 0.565, -1.3));
    // Drifts banked against the steps.
    for (const [x, z, r] of [[-1.15, 0.05, 0.32], [-1.0, -0.4, 0.28], [1.1, 0.1, 0.3], [1.25, -0.35, 0.26], [-0.7, 0.35, 0.2], [0.8, 0.4, 0.22]] as const) {
      const d = new Mesh(new IcosahedronGeometry(r, 1), snow);
      d.scale.y = 0.55;
      d.position.set(x, r * 0.3, z);
      s.scene.add(d);
    }
    // Falling snow (fixed positions, so the photo is the same every time).
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 70; i++) {
      const f = new Mesh(new IcosahedronGeometry(0.028, 0), new MeshBasicMaterial({ color: "#ffffff" }));
      f.position.set(-1.6 + rnd() * 3.2, 0.2 + rnd() * 1.8, -0.8 + rnd() * 1.6);
      s.scene.add(f);
    }
    const wall = new Mesh(new PlaneGeometry(4, 2.6), new MeshStandardMaterial({ map: siding("#e8e1cf"), roughness: 1 }));
    wall.position.set(0, 1.84, -1.9);
    s.scene.add(wall);
    s.scene.add(box(0.14, 2.2, 0.14, "#f1ede4", 0.95, 1.64, -0.75));
    const dog = buildDog({ coat: "#c38d45", ears: "#a9733a", longEars: true, sitting: true, height: 0.34 });
    dog.position.set(-0.05, 0.36, -0.36);
    dog.rotation.y = 0.35;
    s.scene.add(dog);
    s.camera.position.set(0.2, 0.75, 1.5);
    s.camera.lookAt(0, 0.55, -0.35);
    return s;
  },

  // Our cat, who would NOT sit still: an orange streak across the armchair (iteration 71; the caption is on the page).
  cat() {
    const s = setOf("#d8cbb0", 40);
    s.scene.add(box(6, 0.02, 6, "#7a5a3c", 0, -0.01, 0));
    s.scene.add(box(6, 2.4, 0.1, "#d9c9a3", 0, 1.2, -0.9));
    s.scene.add(box(1.5, 0.45, 0.8, "#7b3b3b", 0, 0.225, -0.3)); // armchair seat
    s.scene.add(box(1.5, 0.75, 0.2, "#6e3434", 0, 0.8, -0.65)); // back
    for (const x of [-0.8, 0.8]) s.scene.add(box(0.2, 0.6, 0.8, "#6e3434", x, 0.45, -0.3)); // arms
    // Motion blur: faint copies of the body trailing back along the way it ran, then the cat itself, head first,
    // half out of the frame.
    const orange = (opacity: number) => new MeshStandardMaterial({ color: "#d9822b", roughness: 1, transparent: opacity < 1, opacity });
    for (let i = 0; i < 4; i++) {
      const ghost = new Mesh(new IcosahedronGeometry(0.15, 1), orange(0.12 + i * 0.07));
      ghost.scale.set(1.7, 0.75, 0.85);
      ghost.position.set(-0.5 + i * 0.18, 0.6, -0.25);
      s.scene.add(ghost);
    }
    const cat = new Group();
    const body = new Mesh(new IcosahedronGeometry(0.15, 1), orange(1));
    body.scale.set(1.7, 0.75, 0.85);
    const head = new Mesh(new IcosahedronGeometry(0.1, 1), orange(1));
    head.position.set(0.27, 0.07, 0);
    cat.add(body, head);
    for (const z of [-0.05, 0.05]) {
      const ear = new Mesh(new ConeGeometry(0.035, 0.08, 4), orange(1));
      ear.position.set(0.29, 0.17, z);
      cat.add(ear);
    }
    const tail = new Mesh(new CylinderGeometry(0.03, 0.022, 0.36, 6), orange(0.7));
    tail.rotation.z = 1.1;
    tail.position.set(-0.3, 0.1, 0);
    cat.add(tail);
    cat.position.set(0.32, 0.6, -0.25);
    s.scene.add(cat);
    s.camera.position.set(0.1, 0.95, 1.7);
    s.camera.lookAt(0, 0.6, -0.3);
    return s;
  },

  // Black-and-white, 1972: 爷爷 in a buttoned-up tunic and 奶奶 with her two long braids and a paper flower, side
  // by side in front of a photo studio's painted backdrop.
  wedding_cn({ body, hair }) {
    const s = setOf("#c9cdd2", 30);
    s.camera.aspect = 3 / 4;
    s.scene.add(box(8, 0.02, 6, "#8a8378", 0, -0.01, 0));
    s.scene.add(box(4.6, 3.6, 0.1, "#b8b2a6", 0, 1.8, -1.4)); // the studio backdrop
    for (let i = 0; i < 5; i++) s.scene.add(box(0.5 + (i % 2) * 0.3, 0.06, 0.02, "#a39d92", -1.2 + i * 0.6, 2.2 + (i % 3) * 0.25, -1.34)); // painted clouds
    const her = buildPerson(body, hair, {
      outfit: { top: "#e9e4da", bottom: "#3b3f46", legs: "#3b3f46", shoes: "#1c1c1c" },
      hair: "#17120e",
      height: 1.6, toon: true,
      loose: true,
    });
    her.position.set(-0.3, 0, -0.6);
    her.rotation.y = 0.15;
    braids(her, "#17120e", 1.6);
    // a big red paper flower on her chest (it reads as a bright blot in black and white)
    const chest = boneAt(her, "spine_03");
    const flower = rosette(0.06);
    flower.position.set(chest.x + 0.09, chest.y + 0.05, chest.z + 0.13);
    her.add(flower);
    const him = buildPerson(body, hair, {
      outfit: { top: "#4a4f57", bottom: "#4a4f57", legs: "#4a4f57", shoes: "#141414" },
      hair: "#120e0b",
      height: 1.74, toon: true,
      man: true,
      tunic: true,
      jacket: "#4a4f57",
    });
    him.position.set(0.32, 0, -0.65);
    him.rotation.y = -0.12;
    s.scene.add(her, him, blob(0.3, -0.3, 0.003, -0.6), blob(0.32, 0.32, 0.003, -0.65));
    s.camera.position.set(0, 1.45, 1.7);
    s.camera.lookAt(0, 1.3, -0.6);
    return s;
  },

  // 爷爷 on the roof by his pigeon loft, holding up a white pigeon, with the lane's tiled roofs behind.
  pigeon({ body, hair }) {
    const s = setOf("#c8d6df", 38);
    const tiles = mat("#5d5a58");
    s.scene.add(box(8, 0.04, 6, "#6b6763", 0, -0.02, 0)); // flat roof
    for (let i = 0; i < 4; i++) s.scene.add(box(2.2, 0.5, 1.2, tiles, -2.6 + i * 1.8, 0.1 - i * 0.05, -3 - (i % 2) * 0.8)); // roofs behind
    // The loft: a wooden box with a wire front.
    s.scene.add(box(1.2, 0.9, 0.7, "#8a6a48", -1.1, 0.75, -0.9));
    s.scene.add(box(1.0, 0.6, 0.02, "#bfc4c6", -1.1, 0.8, -0.54));
    for (const x of [-1.6, -0.6]) s.scene.add(box(0.06, 0.3, 0.06, "#6e5238", x, 0.15, -0.9));
    const him = buildPerson(body, hair, {
      outfit: { top: "#7d8a92", bottom: "#3f4650", legs: "#3f4650", shoes: "#1a1a1a" },
      hair: "#1c1813",
      height: 1.74, toon: true,
      man: true,
      tunic: true,
    });
    him.position.set(0.35, 0, -0.5);
    him.rotation.y = -0.35;
    s.scene.add(him, blob(0.32, 0.35, 0.003, -0.5));
    // The white pigeon, held up at chest height.
    const white = mat("#f4f2ee", 0.7);
    const bird = new Group();
    const b = new Mesh(new IcosahedronGeometry(0.09, 1), white);
    b.scale.set(1.5, 0.9, 0.9);
    const h = new Mesh(new IcosahedronGeometry(0.05, 1), white);
    h.position.set(0.13, 0.06, 0);
    const beak = new Mesh(new ConeGeometry(0.012, 0.04, 4), mat("#c9a27a"));
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.19, 0.06, 0);
    bird.add(b, h, beak);
    for (const z of [-0.07, 0.07]) {
      const wing = new Mesh(new BoxGeometry(0.16, 0.02, 0.09), white);
      wing.position.set(-0.02, 0.03, z);
      wing.rotation.x = z > 0 ? 0.5 : -0.5;
      bird.add(wing);
    }
    bird.position.set(0.18, 1.28, -0.22);
    s.scene.add(bird);
    s.camera.position.set(0.1, 1.4, 2.3);
    s.camera.lookAt(-0.1, 1.05, -0.6);
    return s;
  },

  // A black cat asleep on the sewing machine, only its eyes and the shine on its fur showing.
  blackcat() {
    const s = setOf("#d8cbb0", 40);
    s.scene.add(box(6, 0.02, 6, "#6e5238", 0, -0.01, 0));
    s.scene.add(box(6, 2.4, 0.1, "#e2d6bd", 0, 1.2, -0.9));
    // The sewing-machine table: a wooden top on an iron treadle frame, the black machine head on it.
    s.scene.add(box(1.3, 0.05, 0.6, "#8a5a32", 0, 0.75, -0.4));
    for (const x of [-0.55, 0.55]) s.scene.add(box(0.05, 0.72, 0.5, "#2b2b2b", x, 0.37, -0.4));
    s.scene.add(box(0.9, 0.04, 0.3, "#2b2b2b", 0, 0.12, -0.4)); // treadle
    s.scene.add(box(0.12, 0.3, 0.16, "#1d1d1d", -0.45, 0.92, -0.45)); // machine head: the post
    s.scene.add(box(0.5, 0.1, 0.16, "#1d1d1d", -0.24, 1.07, -0.45)); // the arm
    const black = mat("#141414", 0.5);
    const cat = new Group();
    const body = new Mesh(new IcosahedronGeometry(0.15, 1), black);
    body.scale.set(1.6, 0.7, 1);
    const head = new Mesh(new IcosahedronGeometry(0.095, 1), black);
    head.position.set(0.25, 0.02, 0.04);
    cat.add(body, head);
    for (const z of [-0.04, 0.06]) {
      const ear = new Mesh(new ConeGeometry(0.03, 0.07, 4), black);
      ear.position.set(0.27, 0.11, z);
      cat.add(ear);
      const eye = new Mesh(new IcosahedronGeometry(0.014, 0), new MeshBasicMaterial({ color: "#e8d04a" }));
      eye.position.set(0.33, 0.03, z + 0.005);
      cat.add(eye);
    }
    const tail = new Mesh(new CylinderGeometry(0.025, 0.018, 0.34, 6), black);
    tail.rotation.set(0, 0.6, 1.45);
    tail.position.set(-0.24, -0.02, 0.12);
    cat.add(tail);
    cat.position.set(0.25, 0.86, -0.35);
    cat.rotation.y = -0.4;
    s.scene.add(cat);
    s.camera.position.set(0.2, 1.15, 1.5);
    s.camera.lookAt(0.05, 0.85, -0.4);
    return s;
  },

  // The window of the first apartment on Cherry Street (the caption is on the album page).
  cherry() {
    const s = setOf("#cfd9df", 38);
    const wall = new Mesh(new PlaneGeometry(6, 6), new MeshStandardMaterial({ map: bricks(), roughness: 1 }));
    wall.position.set(0, 1.5, -0.2);
    s.scene.add(wall);
    s.scene.add(box(1.3, 1.6, 0.1, "#efece4", 0, 1.6, -0.15)); // frame
    s.scene.add(box(1.1, 1.4, 0.1, "#3c4a55", 0, 1.6, -0.12)); // glass
    s.scene.add(box(0.06, 1.4, 0.12, "#efece4", 0, 1.6, -0.1)); // mullion
    s.scene.add(box(1.1, 0.06, 0.12, "#efece4", 0, 1.6, -0.1));
    for (const x of [-0.38, 0.38]) s.scene.add(box(0.32, 1.3, 0.02, "#e9d9b8", x, 1.62, -0.06)); // curtains
    s.scene.add(box(1.4, 0.08, 0.3, "#d8d2c4", 0, 0.78, 0)); // sill
    s.scene.add(box(1.2, 0.22, 0.24, "#7a5236", 0, 0.66, 0.06)); // flower box
    for (let i = 0; i < 7; i++) {
      const f = new Mesh(new IcosahedronGeometry(0.07, 0), mat(i % 2 ? "#c94a52" : "#e8b63c"));
      f.position.set(-0.5 + i * 0.165, 0.83, 0.07);
      s.scene.add(f);
    }
    s.camera.position.set(0.25, 1.35, 2.6);
    s.camera.lookAt(0, 1.4, 0);
    return s;
  },

  // The house on Maple Avenue, summer 1969: porch, steps and the mailbox. The rosebush hides the last digit.
  porch() {
    const s = setOf("#bcd0dc", 40);
    s.scene.add(box(12, 0.02, 10, "#5f7a3e", 0, -0.01, 0));
    const wall = new Mesh(new PlaneGeometry(7, 3.4), new MeshStandardMaterial({ map: siding("#f0ead8"), roughness: 1 }));
    wall.position.set(0, 1.7, -2.4);
    s.scene.add(wall);
    s.scene.add(box(4, 0.5, 1.6, "#a39580", 0, 0.25, -1.6)); // porch deck
    for (let i = 0; i < 2; i++) s.scene.add(box(1.2, 0.25, 0.3, "#9a8c76", 0.6, 0.125 + i * 0.25, -0.65 - i * 0.3)); // steps
    for (const x of [-1.8, 0, 1.8]) s.scene.add(box(0.14, 2.2, 0.14, "#f6f3ec", x, 1.6, -0.9)); // posts
    s.scene.add(box(4, 0.2, 1.7, "#5a4a3e", 0, 2.75, -1.6)); // porch roof
    s.scene.add(box(0.9, 1.9, 0.06, "#5b3a2a", 0.6, 1.45, -2.36)); // front door
    s.scene.add(box(0.7, 0.8, 0.06, "#3c4a55", -1.2, 1.6, -2.36)); // window
    // Mailbox on its post, side toward the camera, with "41" painted on.
    const post = box(0.08, 1.0, 0.08, "#6b4a2f", -1.0, 0.5, 0.35);
    const mailbox = new Group();
    mailbox.position.set(-1.0, 1.08, 0.35);
    mailbox.add(box(0.5, 0.2, 0.22, "#2f3b46", 0, 0, 0));
    const curve = new Mesh(new CylinderGeometry(0.11, 0.11, 0.5, 12, 1, false, 0, Math.PI), mat("#2f3b46"));
    curve.rotation.set(0, 0, Math.PI / 2);
    curve.position.y = 0.1;
    mailbox.add(curve);
    const label = canvas(128, 48, (g) => {
      g.fillStyle = "#f2efe6";
      g.fillRect(0, 0, 128, 48);
      g.fillStyle = "#1c1c1c";
      g.font = "bold 40px Georgia, serif";
      g.textBaseline = "middle";
      g.fillText("41", 10, 26); // only the first two digits are ever painted where the camera can see
    });
    const plate = new Mesh(new PlaneGeometry(0.42, 0.16), new MeshBasicMaterial({ map: texture(label) }));
    plate.position.set(0.02, 0.02, 0.112);
    mailbox.add(plate);
    mailbox.rotation.y = 0.05;
    // A rosebush beside the post; one cane has climbed up in front of the plate's right end, right where a
    // third digit would be.
    const bush = rosebush(0.45);
    bush.position.set(-0.45, 0, 0.6);
    const cane = new Group();
    const leaf = mat("#3f5a2e");
    const rose = mat("#b8333a", 0.7);
    for (const [x, y, z, r, m] of [
      [0, 0, 0, 0.075, leaf],
      [0.05, -0.07, 0.01, 0.07, leaf],
      [-0.02, 0.07, 0.02, 0.06, leaf],
      [0.07, 0.05, -0.01, 0.065, leaf],
      [0.0, -0.15, 0.0, 0.07, leaf],
      [0.03, -0.3, 0.02, 0.07, leaf],
      [0.02, 0.02, 0.07, 0.035, rose],
      [0.06, -0.12, 0.06, 0.03, rose],
    ] as const) {
      const p = new Mesh(new IcosahedronGeometry(r, 0), m);
      p.position.set(x, y, z);
      cane.add(p);
    }
    cane.position.set(-0.83, 1.08, 0.52);
    s.scene.add(post, mailbox, bush, cane, blob(0.45, -0.45, 0.005, 0.6));
    s.camera.position.set(-0.6, 1.25, 2.3);
    s.camera.lookAt(-0.85, 1.0, 0);
    return s;
  },
  // Black-and-white, 1972: on the bank at West Lake on their wedding trip, 奶奶 with her braids, 爷爷 bareheaded:
  // his hat is out on the water behind them (f_trip). A willow, the far hills and a pagoda.
  westlake({ body, hair }) {
    const s = setOf("#d9dde0", 36);
    s.scene.add(box(9, 0.04, 3, "#a29d94", 0, -0.02, 0.5)); // the stone bank
    const water = new Mesh(new PlaneGeometry(40, 24), new MeshStandardMaterial({ color: "#8a9ea8", roughness: 0.3 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.18, -13);
    s.scene.add(water);
    const stone = mat("#c4bdb0");
    for (let i = 0; i < 10; i++) s.scene.add(box(0.12, 0.5, 0.12, stone, -3.6 + i * 0.8, 0.25, -0.95));
    s.scene.add(box(7.4, 0.07, 0.1, stone, 0, 0.47, -0.95));
    // The far shore: low hills, a pagoda on one of them.
    const hill = mat("#6f7b74");
    for (const [x, r] of [[-5, 3.2], [-1.5, 2.4], [2.5, 3.6], [6.5, 2.8]] as const) {
      const h = new Mesh(new IcosahedronGeometry(r, 1), hill);
      h.scale.set(1.6, 0.42, 0.6);
      h.position.set(x, -0.2, -17);
      s.scene.add(h);
    }
    for (let i = 0; i < 5; i++) s.scene.add(box(0.5 - i * 0.07, 0.32, 0.5 - i * 0.07, "#59605c", 3.2, 1.15 + i * 0.34, -16.4));
    // A willow on the left, its long branches hanging.
    s.scene.add(tube([-2.1, 0, -0.6], [-1.9, 2.4, -0.7], 0.09, mat("#4a3d30")));
    const leaves = mat("#6d7d5a");
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const strand = new Mesh(new ConeGeometry(0.09, 1.6 + (i % 4) * 0.25, 5), leaves);
      strand.rotation.x = Math.PI;
      strand.position.set(-1.9 + Math.cos(a) * (0.3 + (i % 3) * 0.25), 1.75 - (i % 4) * 0.12, -0.7 + Math.sin(a) * 0.35);
      s.scene.add(strand);
    }
    // 爷爷's hat, floating away.
    const hat = new Group();
    const felt = mat("#2c2a28");
    hat.add(new Mesh(new CylinderGeometry(0.17, 0.17, 0.012, 16), felt));
    const crown = new Mesh(new CylinderGeometry(0.09, 0.1, 0.09, 12), felt);
    crown.position.y = 0.05;
    hat.add(crown);
    hat.rotation.set(0.25, 0, -0.2);
    hat.position.set(1.05, -0.16, -2.4);
    s.scene.add(hat);
    const her = buildPerson(body, hair, { outfit: { top: "#e9e4da", bottom: "#3b3f46", legs: "#3b3f46", shoes: "#1c1c1c" }, hair: "#17120e", height: 1.6, toon: true });
    braids(her, "#17120e", 1.6);
    her.position.set(-0.32, 0, -0.35);
    her.rotation.y = 0.2;
    const him = buildPerson(body, hair, {
      outfit: { top: "#4a4f57", bottom: "#4a4f57", legs: "#4a4f57", shoes: "#141414" },
      hair: "#120e0b",
      height: 1.74, toon: true,
      man: true,
      bald: true,
      tunic: true,
      jacket: "#4a4f57",
    });
    him.position.set(0.3, 0, -0.4);
    him.rotation.y = -0.15;
    s.scene.add(her, him, blob(0.3, -0.32, 0.003, -0.35), blob(0.32, 0.3, 0.003, -0.4));
    s.camera.position.set(0.1, 1.4, 2.9);
    s.camera.lookAt(0, 1.0, -0.8);
    return s;
  },

  // Black-and-white, 1977: 卫东's first-month portrait at the photo studio, a fat baby sat up on a quilted cushion.
  baby1977() {
    const s = setOf("#c6c9cc", 30);
    s.camera.aspect = 3 / 4;
    s.scene.add(box(6, 0.02, 4, "#8d877d", 0, -0.01, 0));
    s.scene.add(box(4, 3, 0.1, "#b3ada3", 0, 1.5, -1.0));
    s.scene.add(box(0.9, 0.42, 0.6, "#d8d1c4", 0, 0.21, -0.2)); // the stool under a cloth
    s.scene.add(box(0.8, 0.1, 0.55, "#e9e3d6", 0, 0.47, -0.2)); // the quilted cushion
    const skin = mat("#e9c9a6", 0.7);
    const jacket = mat("#efe9dc", 0.95);
    const baby = new Group();
    const tummy = new Mesh(new IcosahedronGeometry(0.15, 2), jacket);
    tummy.scale.set(1.05, 1.0, 0.9);
    tummy.position.y = 0.14;
    const head = new Mesh(new IcosahedronGeometry(0.12, 2), skin);
    head.scale.set(1.05, 0.98, 1);
    head.position.y = 0.36;
    baby.add(tummy, head);
    for (const x of [-1, 1]) {
      const cheek = new Mesh(new IcosahedronGeometry(0.05, 1), skin);
      cheek.position.set(x * 0.06, 0.33, 0.07);
      const eye = new Mesh(new IcosahedronGeometry(0.012, 0), new MeshBasicMaterial({ color: "#151210" }));
      eye.position.set(x * 0.042, 0.38, 0.11);
      const arm = new Mesh(new IcosahedronGeometry(0.06, 1), jacket);
      arm.scale.set(0.85, 1.4, 0.85);
      arm.position.set(x * 0.15, 0.16, 0.04);
      arm.rotation.z = x * 0.35;
      const hand = new Mesh(new IcosahedronGeometry(0.035, 1), skin);
      hand.position.set(x * 0.15, 0.06, 0.1);
      const leg = new Mesh(new CylinderGeometry(0.05, 0.055, 0.2, 8), jacket);
      leg.rotation.x = Math.PI / 2;
      leg.position.set(x * 0.08, 0.04, 0.14);
      const foot = new Mesh(new IcosahedronGeometry(0.04, 1), skin);
      foot.position.set(x * 0.08, 0.04, 0.26);
      baby.add(cheek, eye, arm, hand, leg, foot);
    }
    const mouth = new Mesh(new IcosahedronGeometry(0.012, 0), mat("#8a5550"));
    mouth.scale.set(1.6, 0.8, 0.6);
    mouth.position.set(0, 0.315, 0.115);
    const tuft = new Mesh(new IcosahedronGeometry(0.03, 1), mat("#1d1712"));
    tuft.scale.set(1.4, 0.35, 1.1);
    tuft.position.set(0, 0.465, -0.01);
    baby.add(mouth, tuft);
    baby.position.set(0, 0.52, -0.15);
    s.scene.add(baby);
    s.camera.position.set(0, 0.95, 1.45);
    s.camera.lookAt(0, 0.78, -0.15);
    return s;
  },

  // 姑姑 as a little girl with two bunches, sat sideways on the crossbar of 爷爷's bicycle in the lane; he stands
  // behind holding the handlebar, and the badge on the front of the bike shines (f_bike).
  bike({ body, hair }) {
    const s = setOf("#cfd3cf", 38);
    s.scene.add(box(8, 0.02, 5, "#8f8a82", 0, -0.01, 0));
    s.scene.add(box(8, 2.8, 0.2, "#a7a196", 0, 1.4, -1.4)); // the lane wall
    s.scene.add(box(1.0, 2.0, 0.05, "#3e2c22", -1.7, 1.0, -1.28)); // a black lacquered door
    s.scene.add(box(1.2, 0.14, 0.1, "#c2baa9", -1.7, 2.06, -1.26)); // its stone lintel
    s.scene.add(tube([-3.5, 2.2, -0.9], [3.5, 2.3, -0.9], 0.02, mat("#8a6f45"))); // a bamboo pole
    for (const [x, c] of [[-0.6, "#c9c3b6"], [0.9, "#7d8a96"], [2.2, "#b8a48a"]] as const) s.scene.add(box(0.5, 0.6, 0.02, c, x, 1.88, -0.9));
    const steel = mat("#1d1f22", 0.4);
    const chrome = new MeshStandardMaterial({ color: "#d9dcdf", roughness: 0.2, metalness: 0.8, flatShading: true });
    const bike = new Group();
    for (const x of [-0.55, 0.55]) {
      const tyre = new Mesh(new TorusGeometry(0.33, 0.022, 6, 28), mat("#111111"));
      tyre.position.set(x, 0.35, 0);
      const rim = new Mesh(new TorusGeometry(0.3, 0.008, 4, 28), chrome);
      rim.position.set(x, 0.35, 0);
      bike.add(tyre, rim);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI;
        bike.add(tube([x - Math.cos(a) * 0.3, 0.35 - Math.sin(a) * 0.3, 0], [x + Math.cos(a) * 0.3, 0.35 + Math.sin(a) * 0.3, 0], 0.003, chrome));
      }
    }
    bike.add(
      tube([-0.55, 0.35, 0], [-0.05, 0.32, 0], 0.016, steel),
      tube([-0.55, 0.35, 0], [-0.13, 0.86, 0], 0.014, steel),
      tube([-0.05, 0.32, 0], [-0.14, 0.88, 0], 0.018, steel),
      tube([-0.14, 0.84, 0], [0.4, 0.86, 0], 0.018, steel), // the crossbar
      tube([-0.05, 0.32, 0], [0.4, 0.8, 0], 0.02, steel),
      tube([0.4, 0.92, 0], [0.55, 0.35, 0], 0.014, steel),
      tube([0.4, 0.92, 0], [0.38, 1.08, 0], 0.014, chrome),
      tube([0.38, 1.08, -0.28], [0.38, 1.08, 0.28], 0.012, chrome), // the handlebar
      tube([-0.14, 0.88, 0], [-0.16, 0.96, 0], 0.012, chrome),
    );
    bike.add(box(0.24, 0.05, 0.1, "#2a2420", -0.18, 0.98, 0)); // the saddle
    bike.add(box(0.36, 0.02, 0.14, chrome, -0.45, 0.74, 0)); // the carrier
    const badge = new Mesh(new BoxGeometry(0.012, 0.07, 0.05), new MeshStandardMaterial({ color: "#f2d77a", roughness: 0.15, metalness: 0.9 }));
    badge.position.set(0.43, 0.86, 0);
    bike.add(badge);
    bike.position.set(0, 0, -0.1);
    s.scene.add(bike, blob(0.7, 0, 0.004, -0.1));
    const him = buildPerson(body, hair, { outfit: { top: "#6f7d86", bottom: "#3a4048", legs: "#3a4048", shoes: "#151515" }, hair: "#16120e", height: 1.74, toon: true, man: true, tunic: true });
    him.position.set(0.15, 0, -0.62);
    him.rotation.y = -0.1;
    const girl = buildPerson(body, hair, { outfit: { top: "#c4473d", bottom: "#2f3a58", legs: "#2f3a58", shoes: "#1a1a1a" }, hair: "#120e0b", height: 0.95, toon: true, child: true });
    const pelvis = boneAt(girl, "pelvis");
    const head = boneAt(girl, "Head");
    const tie = mat("#120e0b");
    for (const x of [-1, 1]) {
      const bunch = new Mesh(new IcosahedronGeometry(0.035, 1), tie);
      bunch.scale.set(0.8, 1.5, 0.8);
      bunch.position.set(head.x + x * 0.1, head.y + 0.02, head.z - 0.02);
      bunch.rotation.z = x * 0.5;
      const bow = new Mesh(new IcosahedronGeometry(0.02, 0), mat("#d9352c", 0.6));
      bow.position.set(head.x + x * 0.085, head.y + 0.065, head.z - 0.02);
      girl.add(bunch, bow);
    }
    girl.position.set(0.12, 0.87 - pelvis.y, 0.04 - pelvis.z);
    s.scene.add(him, girl, blob(0.3, 0.15, 0.004, -0.62));
    s.camera.position.set(0.05, 1.05, 2.7);
    s.camera.lookAt(0, 0.82, -0.2);
    return s;
  },

  // 2007: 爷爷 on his last day at the bicycle works, a big red rosette on his chest and the factory's new watch on his
  // wrist, under the send-off banner (f_retire).
  retire({ body, hair }) {
    const s = setOf("#d9d6cc", 30);
    s.camera.aspect = 3 / 4;
    s.scene.add(box(6, 0.02, 4, "#8a7f70", 0, -0.01, 0));
    s.scene.add(box(5, 1.2, 0.1, "#7fa08a", 0, 0.6, -1.0)); // green dado
    s.scene.add(box(5, 2.2, 0.1, "#eceae2", 0, 2.3, -1.0));
    const b = banner("欢送退休老同志", 2.6, 0.36);
    b.position.set(0, 2.05, -0.94);
    s.scene.add(b);
    const him = buildPerson(body, hair, {
      outfit: { top: "#3e4a5c", bottom: "#3e4a5c", legs: "#3e4a5c", shoes: "#141414" },
      hair: "#8e8b86",
      height: 1.72, toon: true,
      man: true,
      tunic: true,
      age: 0.7,
      jacket: "#3e4a5c",
    });
    const chest = boneAt(him, "spine_03");
    const flower = rosette(0.06);
    flower.position.set(chest.x + 0.08, chest.y + 0.04, chest.z + 0.14);
    const wrist = boneAt(him, "hand_l");
    const watch = new Group();
    watch.add(box(0.05, 0.02, 0.06, new MeshStandardMaterial({ color: "#d8dadc", roughness: 0.2, metalness: 0.9, flatShading: true })));
    const face = new Mesh(new CylinderGeometry(0.018, 0.018, 0.006, 12), new MeshBasicMaterial({ color: "#f4f1e8" }));
    face.rotation.z = Math.PI / 2;
    face.position.x = 0.026;
    watch.add(face);
    watch.position.set(wrist.x, wrist.y + 0.045, wrist.z);
    him.add(flower, watch);
    him.position.set(0, 0, -0.35);
    s.scene.add(him, blob(0.32, 0, 0.003, -0.35));
    s.camera.position.set(0.05, 1.4, 1.75);
    s.camera.lookAt(0, 1.22, -0.35);
    return s;
  },

  // 1995: the whole family on the steps of the new block, white tiles and balconies, the day they moved in (f_newflat).
  newflat({ body, hair }) {
    const s = setOf("#c9d8e2", 36);
    s.scene.add(box(10, 0.02, 6, "#9c978e", 0, -0.01, 0));
    const tile = mat("#e7e3d8");
    s.scene.add(box(9, 7, 0.3, tile, 0, 3.5, -2.2));
    const glass = mat("#4f5f6c", 0.3);
    for (let floor = 0; floor < 5; floor++) {
      for (const x of [-3.4, -2.0, 2.0, 3.4]) {
        const y = 1.6 + floor * 1.3;
        s.scene.add(box(0.8, 0.7, 0.05, glass, x, y, -2.03));
        s.scene.add(box(1.0, 0.45, 0.4, "#d6d1c4", x, y - 0.42, -1.85)); // the balcony front
      }
    }
    s.scene.add(box(1.4, 2.1, 0.08, "#5b4636", 0, 1.05, -2.02)); // the stair door
    s.scene.add(box(2.0, 0.12, 0.9, "#cfcac0", 0, 2.25, -1.75)); // its little concrete roof
    for (let i = 0; i < 2; i++) s.scene.add(box(2.4 - i * 0.3, 0.14, 0.4, "#b5b0a6", 0, 0.07 + i * 0.14, -1.45 - i * 0.3));
    const people = [
      buildPerson(body, hair, { outfit: { top: "#4d5866", bottom: "#353b44", legs: "#353b44", shoes: "#151515" }, hair: "#3b3733", height: 1.74, toon: true, man: true, tunic: true, age: 0.35 }),
      buildPerson(body, hair, { outfit: { top: "#7c5a74", bottom: "#3a3a44", legs: "#3a3a44", shoes: "#1a1a1a" }, hair: "#1d1915", height: 1.58, toon: true, age: 0.35 }),
      buildPerson(body, hair, { outfit: { top: "#d25a55", bottom: "#33425e", legs: "#33425e", shoes: "#f1ede6" }, hair: "#120e0b", height: 1.62, toon: true }),
      buildPerson(body, hair, { outfit: { top: "#3f6a9a", bottom: "#2b2f36", legs: "#2b2f36", shoes: "#f1ede6" }, hair: "#120e0b", height: 1.75, toon: true, man: true }),
    ];
    const xs = [-0.32, 0.18, -0.85, 0.72];
    people.forEach((p, i) => {
      p.position.set(xs[i]!, 0, -0.7 - (i % 2) * 0.08);
      p.rotation.y = -xs[i]! * 0.12;
      s.scene.add(p, blob(0.28, xs[i]!, 0.003, -0.7));
    });
    s.camera.position.set(0, 1.55, 4.2);
    s.camera.lookAt(0, 1.3, -1.0);
    return s;
  },
};

const cache = new Map<string, HTMLCanvasElement>();
// Dev only: look at the generated photos from the console.
if (import.meta.env.DEV && typeof window !== "undefined") Object.assign(window, { __photoCache: cache });

/** Geometry that belongs to the shared, cached model files (never dispose it). */
function sharedGeometry(...roots: Object3D[]) {
  const set = new Set<BufferGeometry>();
  for (const r of roots) r.traverse((o) => o instanceof Mesh && set.add(o.geometry));
  return set;
}

function renderPhoto(gl: WebGLRenderer, id: RenderedId, models: Models): HTMLCanvasElement {
  const [w, h] = PRINT[id];
  const W = w * 2;
  const H = h * 2;
  const set = SETS[id](models);
  set.camera.aspect = W / H;
  set.camera.updateProjectionMatrix();
  const rt = new WebGLRenderTarget(W, H);
  const before = gl.getRenderTarget();
  gl.setRenderTarget(rt);
  gl.clear();
  gl.render(set.scene, set.camera);
  const raw = new Uint8Array(W * H * 4);
  gl.readRenderTargetPixels(rt, 0, 0, W, H, raw);
  gl.setRenderTarget(before);
  rt.dispose();
  const keep = sharedGeometry(models.body, models.hair);
  set.scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (!keep.has(o.geometry)) o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      (m as MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
  });

  const pixels = flipRows(raw, W, H);
  develop(pixels, W, H, STYLE[id], id.length * 977);
  const big = canvas(W, H, (g) => g.putImageData(new ImageData(pixels as unknown as Uint8ClampedArray<ArrayBuffer>, W, H), 0, 0));
  return canvas(w, h, (g) => {
    g.imageSmoothingQuality = "high";
    g.drawImage(big, 0, 0, w, h);
  });
}

/** A photo as a canvas, rendered the first time it's asked for. */
export function photoCanvas(gl: WebGLRenderer, id: PhotoId, models: Models): HTMLCanvasElement {
  let c = cache.get(id);
  if (!c) {
    c = isSign(id) ? signCanvas(id) : renderPhoto(gl, id, models);
    cache.set(id, c);
  }
  return c;
}

/** Inside a <Canvas>: a texture of one of Grandma's photos (suspends while her body model loads). */
export function usePhoto(id: PhotoId): CanvasTexture {
  const gl = useThree((s) => s.gl);
  const body = useGLTF(BODY_URL);
  const hair = useGLTF(HAIR_URL);
  if (import.meta.env.DEV) {
    // Dev only: __photo("porch") renders a photo again (after editing its set) and returns the canvas.
    Object.assign(window, {
      __photo: (pid: PhotoId) => {
        cache.delete(pid);
        return photoCanvas(gl, pid, { body: body.scene, hair: hair.scene });
      },
    });
  }
  return useMemo(() => texture(photoCanvas(gl, id, { body: body.scene, hair: hair.scene })), [gl, id, body, hair]);
}

// ---- Drawn cards ---------------------------------------------------------------------------------------------

const HAND = "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive";

/** Lines of handwriting, wrapped to `width`. */
function writeLines(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, lineHeight: number) {
  const words = text.split(" ");
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width > width && line) {
      g.fillText(line, x, y);
      y += lineHeight;
      line = w;
    } else line = next;
  }
  if (line) g.fillText(line, x, y);
}

function paper(g: CanvasRenderingContext2D, w: number, h: number, color: string, speckle: string, seed = 3) {
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  let s = seed;
  g.fillStyle = speckle;
  for (let i = 0; i < (w * h) / 60; i++) {
    s = (s * 16807) % 2147483647;
    const x = s % w;
    s = (s * 16807) % 2147483647;
    g.fillRect(x, s % h, 1, 1);
  }
}

export type CardId = "wedding_back" | "announcement" | "wedding_cn_back";

const CARDS: Record<CardId, () => HTMLCanvasElement> = {
  // The back of 奶奶's wedding photo: 爷爷's fountain-pen hand (data/scenes/nainai-living-room.json).
  wedding_cn_back: () =>
    canvas(300, 380, (g) => {
      paper(g, 300, 380, "#d9cdb2", "rgba(80,60,30,0.2)", 11);
      // Written across the top, clear of the frame's stand.
      g.fillStyle = "#1f2a4a";
      g.font = `24px ${KAI}`;
      g.save();
      g.translate(18, 62);
      g.rotate(-0.02);
      g.fillText("国庆节，四桌喜酒。", 0, 0);
      g.fillText("缝纫机扛回家的第二年。", 0, 44);
      g.restore();
    }),
  wedding_back: () =>
    canvas(300, 400, (g) => {
      paper(g, 300, 400, "#c8ad84", "rgba(80,50,20,0.25)");
      g.strokeStyle = "rgba(80,50,20,0.35)";
      g.strokeRect(10, 10, 280, 380);
      g.fillStyle = "#2a2440";
      g.font = `26px ${HAND}`;
      g.save();
      g.translate(26, 70);
      g.rotate(-0.05);
      writeLines(g, "To my little songbird.", 0, 0, 250, 36);
      writeLines(g, "Married the June after the pierogi.", 0, 82, 250, 36);
      g.font = `22px ${HAND}`;
      g.fillText("— W.", 175, 180);
      g.restore();
    }),
  announcement: () =>
    canvas(300, 400, (g) => {
      paper(g, 300, 400, "#f6f1e4", "rgba(0,0,0,0.06)", 9);
      g.strokeStyle = "#5a86b8";
      g.lineWidth = 8;
      g.strokeRect(14, 14, 272, 372);
      g.lineWidth = 2;
      g.strokeRect(26, 26, 248, 348);
      g.fillStyle = "#3d6aa0";
      g.textAlign = "center";
      g.font = "bold 34px Georgia, serif";
      g.fillText("It's a Boy!", 150, 92);
      g.font = "italic 20px Georgia, serif";
      g.fillStyle = "#4a4a4a";
      g.fillText("We are happy to announce", 150, 150);
      g.fillText("the arrival of", 150, 176);
      g.font = `40px ${HAND}`;
      g.fillStyle = "#2a3f66";
      g.fillText("Michael", 150, 240);
      g.font = "20px Georgia, serif";
      g.fillStyle = "#4a4a4a";
      g.fillText("1966", 150, 290);
      // a stork, very roughly
      g.strokeStyle = "#9ab4d4";
      g.beginPath();
      g.arc(150, 335, 16, Math.PI, 0);
      g.stroke();
    }),
};

export function cardCanvas(id: CardId): HTMLCanvasElement {
  let c = cache.get(id);
  if (!c) {
    c = CARDS[id]();
    cache.set(id, c);
  }
  return c;
}

export function useCard(id: CardId): CanvasTexture {
  return useMemo(() => texture(cardCanvas(id)), [id]);
}

// ---- The photo album ---------------------------------------------------------------------------------------------

type AlbumSlot = { photo?: PhotoId; card?: CardId; caption?: string; empty?: boolean };

/** What's on each page of Rosie's album, left page then right page, in order. */
export const ALBUM: AlbumSlot[][] = [
  [{ photo: "beagle" }, { photo: "cocker" }], // nobody wrote the names underneath
  [
    { photo: "cherry", caption: "Cherry St., our first home — moved out summer '64" },
    { photo: "porch", caption: "Summer '69" },
  ],
  [{ photo: "cat", caption: "our cat, who would NOT sit still" }, { card: "announcement" }], // tucked in the back
];

/** 奶奶's album, in the order of its inspect text; the writing is under the photos, in her hand. */
export const ALBUM_CN: AlbumSlot[][] = [
  [{ photo: "blackcat" }, { photo: "pigeon" }], // no names written underneath
  [{ photo: "westlake" }, { photo: "baby1977", caption: "卫东满月，1977年" }],
  [{ photo: "bike" }, { photo: "retire", caption: "光荣退休" }],
  [{ photo: "newflat", caption: "搬新家" }, { empty: true }],
];

/** The albums by their scene node (examine.ts). */
export const ALBUMS: Record<string, AlbumSlot[][]> = { PhotoAlbum: ALBUM, Album: ALBUM_CN };

/** One album page (cream paper, black photo corners, a caption in Grandma's hand). */
export function albumPageCanvas(gl: WebGLRenderer, models: Models, album: string, spread: number, side: 0 | 1): HTMLCanvasElement {
  const key = `album:${album}:${spread}:${side}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const item = (ALBUMS[album] ?? ALBUM)[spread]![side]!;
  const W = 400;
  const H = 520;
  const c = canvas(W, H, (g) => {
    paper(g, W, H, "#efe6d0", "rgba(90,70,40,0.12)", 5 + spread * 2 + side);
    const pic = item.photo ? photoCanvas(gl, item.photo, models) : item.card ? cardCanvas(item.card) : null;
    let pw = item.card ? 230 : 320;
    let ph = pic ? (pic.height / pic.width) * pw : 240;
    // An upright print is fitted lower, so the writing under it stays on the page.
    const maxH = item.caption ? 320 : 380;
    if (pic && !item.card && ph > maxH) {
      ph = maxH;
      pw = (pic.width / pic.height) * ph;
    }
    const x = (W - pw) / 2;
    const y = item.card ? 70 : ph > 300 ? 56 : 90;
    g.save();
    if (item.card) {
      g.translate(W / 2, y + ph / 2);
      g.rotate(0.06);
      g.translate(-W / 2, -(y + ph / 2));
    }
    if (pic) {
      g.fillStyle = "#fbf8f0";
      g.fillRect(x - 10, y - 10, pw + 20, ph + 20); // white print border
      g.drawImage(pic, x, y, pw, ph);
    } else {
      g.fillStyle = "rgba(0,0,0,0.06)";
      g.fillRect(x, y, pw, ph); // a lighter patch where a photo used to be
    }
    if (!item.card) {
      g.fillStyle = "#1b1712";
      const corner = (cx: number, cy: number, dx: number, dy: number) => {
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + 34 * dx, cy);
        g.lineTo(cx, cy + 34 * dy);
        g.fill();
      };
      corner(x - 14, y - 14, 1, 1);
      corner(x + pw + 14, y - 14, -1, 1);
      corner(x - 14, y + ph + 14, 1, -1);
      corner(x + pw + 14, y + ph + 14, -1, -1);
    }
    g.restore();
    if (item.caption) {
      g.fillStyle = "#2a2440";
      g.font = /[\u4e00-\u9fff]/.test(item.caption) ? `30px ${KAI}` : `22px ${HAND}`;
      g.textAlign = "center";
      writeLines(g, item.caption, W / 2, y + ph + 60, W - 60, 30);
    }
  });
  cache.set(key, c);
  return c;
}

export function useAlbumPage(album: string, spread: number, side: 0 | 1): CanvasTexture {
  const gl = useThree((s) => s.gl);
  const body = useGLTF(BODY_URL);
  const hair = useGLTF(HAIR_URL);
  return useMemo(() => texture(albumPageCanvas(gl, { body: body.scene, hair: hair.scene }, album, spread, side)), [gl, body, hair, album, spread, side]);
}
