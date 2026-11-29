// Skins de Rocas (patrón estrategia, port de SKINS de
// references/started-games/03-tetris/game.js). Cada skin trae su paleta, su
// fondo y las funciones que dibujan cada entidad. El motor nunca pinta colores
// propios. Toda función deja el contexto limpio (save/restore).
import { H, W } from "./utils";

export type SkinId = "clasico" | "neon" | "retro";

type Verts = readonly (readonly [number, number])[];

export interface AsteroidsSkinColors {
  ship: string;
  flame: string;
  rock: string;
  bullet: string;
  particle: string;
}

export interface AsteroidsSkin {
  name: string;
  colors: AsteroidsSkinColors;
  /** Fondo del tablero; null = transparente (se ve la pantalla CRT). */
  boardBg: string | null;
  /** Textura sobre el fondo (tras pintar boardBg). */
  drawBoard(ctx: CanvasRenderingContext2D): void;
  /** Nave centrada en (x, y) apuntando a `angle`; `flame` = largo extra de la llama (0 = sin llama). */
  drawShip(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    flame: number,
    alpha?: number,
  ): void;
  /** Roca: polígono `verts` (relativo al centro, |v| ≤ `radius`) rotado `rot`. */
  drawRock(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    rot: number,
    verts: Verts,
    radius: number,
    alpha?: number,
  ): void;
  drawBullet(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    alpha?: number,
  ): void;
  /** Chispa de explosión de (x, y) a (tx, ty); `k` = vida restante 0–1. */
  drawParticle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    tx: number,
    ty: number,
    k: number,
  ): void;
}

function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  let hex = m[1];
  if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

// ── Caché de sprites offscreen (SPEC 12, B1) ───────────────────────────────
// clasico/neon hornean el glow (shadowBlur) una vez por roca/bala/longitud de
// chispa; por frame solo hay drawImage. La nave (única, animada) sigue en vivo.

/** Margen alrededor del sprite para no recortar el halo del blur (≥ 1.5×blur). */
const SPRITE_PAD = 24;

interface Sprite {
  canvas: HTMLCanvasElement;
  /** Origen local dentro del sprite. */
  ox: number;
  oy: number;
}

interface SpriteCache {
  /** Por polígono de roca (identidad de `verts`): se libera con la roca. */
  rocks: WeakMap<Verts, Sprite>;
  /** Por radio de bala. */
  bullets: Map<number, Sprite>;
  /** Por longitud cuantizada (½ px) de chispa × nivel de glow (acotado). */
  particles: Map<number, Sprite>;
}

function newCache(): SpriteCache {
  return { rocks: new WeakMap(), bullets: new Map(), particles: new Map() };
}

let clasicoCache = newCache();
let neonCache = newCache();

/** Invalida los sprites horneados (al cambiar de skin). */
export function resetSpriteCaches(): void {
  clasicoCache = newCache();
  neonCache = newCache();
}

/** Crea un sprite w×h y pinta con `paint` (origen trasladado a ox, oy). */
function bakeSprite(
  w: number,
  h: number,
  ox: number,
  oy: number,
  paint: (c: CanvasRenderingContext2D) => void,
): Sprite | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  const c = canvas.getContext("2d");
  if (!c) return undefined;
  c.translate(ox, oy);
  paint(c);
  return { canvas, ox, oy };
}

function rockSprite(
  cache: SpriteCache,
  verts: Verts,
  paint: (c: CanvasRenderingContext2D) => void,
): Sprite | undefined {
  let s = cache.rocks.get(verts);
  if (s) return s;
  let r = 0;
  for (let i = 0; i < verts.length; i++) {
    r = Math.max(r, Math.hypot(verts[i][0], verts[i][1]));
  }
  const half = Math.ceil(r + 2) + SPRITE_PAD;
  s = bakeSprite(half * 2, half * 2, half, half, paint);
  if (s) cache.rocks.set(verts, s);
  return s;
}

function drawRockSprite(
  ctx: CanvasRenderingContext2D,
  s: Sprite,
  x: number,
  y: number,
  rot: number,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.drawImage(s.canvas, -s.ox, -s.oy);
  ctx.restore();
}

function bulletSprite(
  cache: SpriteCache,
  radius: number,
  paint: (c: CanvasRenderingContext2D) => void,
): Sprite | undefined {
  let s = cache.bullets.get(radius);
  if (s) return s;
  const half = Math.ceil(radius + 2) + SPRITE_PAD;
  s = bakeSprite(half * 2, half * 2, half, half, paint);
  if (s) cache.bullets.set(radius, s);
  return s;
}

/**
 * Chispa horneada en horizontal (de (0,0) a (len,0)) y orientada por frame
 * con transform(ux, uy): sin blur en vivo. Devuelve false si no hay sprite.
 */
function drawParticleSprite(
  ctx: CanvasRenderingContext2D,
  cache: SpriteCache,
  x: number,
  y: number,
  tx: number,
  ty: number,
  k: number,
  glow: number,
  paint: (c: CanvasRenderingContext2D, len: number) => void,
): boolean {
  const dx = tx - x;
  const dy = ty - y;
  const d = Math.hypot(dx, dy);
  const lenKey = Math.round(d * 2);
  const key = lenKey * 2 + glow;
  let s = cache.particles.get(key);
  if (!s) {
    const len = lenKey / 2;
    s = bakeSprite(
      len + SPRITE_PAD * 2,
      SPRITE_PAD * 2,
      SPRITE_PAD,
      SPRITE_PAD,
      (c) => paint(c, len),
    );
    if (!s) return false;
    cache.particles.set(key, s);
  }
  const ux = d > 0 ? dx / d : 1;
  const uy = d > 0 ? dy / d : 0;
  ctx.save();
  ctx.globalAlpha = Math.max(k, 0);
  ctx.transform(ux, uy, -uy, ux, x, y);
  ctx.drawImage(s.canvas, -s.ox, -s.oy);
  ctx.restore();
  return true;
}

// ── Geometría compartida ───────────────────────────────────────────────────

/** Silueta clásica: triángulo con muesca trasera (contexto ya rotado). */
function traceShip(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(20, 0); // nariz
  ctx.lineTo(-12, -9); // ala izquierda
  ctx.lineTo(-7, 0); // muesca trasera
  ctx.lineTo(-12, 9); // ala derecha
  ctx.closePath();
}

function traceFlame(ctx: CanvasRenderingContext2D, flame: number): void {
  ctx.beginPath();
  ctx.moveTo(-8, -4);
  ctx.lineTo(-8 - flame, 0);
  ctx.lineTo(-8, 4);
}

function traceRock(ctx: CanvasRenderingContext2D, verts: Verts): void {
  ctx.beginPath();
  ctx.moveTo(verts[0][0], verts[0][1]);
  for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i][0], verts[i][1]);
  ctx.closePath();
}

// ── CLÁSICO: look original (trazo amarillo #f5ff00 + glow 8, fondo CRT) ────

const CLASICO_BLUR = 8;

// Pintores sin translate (origen = centro de la entidad); compartidos por el
// horneado de sprites y el fallback en vivo.
function paintClasicoRock(
  c: CanvasRenderingContext2D,
  verts: Verts,
  color: string,
): void {
  c.shadowColor = color;
  c.shadowBlur = CLASICO_BLUR;
  c.strokeStyle = color;
  c.lineWidth = 1.5;
  c.lineJoin = "round";
  traceRock(c, verts);
  c.stroke();
}

function paintClasicoBullet(
  c: CanvasRenderingContext2D,
  radius: number,
  color: string,
): void {
  c.shadowColor = color;
  c.shadowBlur = CLASICO_BLUR;
  c.fillStyle = color;
  c.beginPath();
  c.arc(0, 0, radius, 0, Math.PI * 2);
  c.fill();
}

function paintClasicoParticle(
  c: CanvasRenderingContext2D,
  len: number,
  color: string,
): void {
  c.shadowColor = color;
  c.shadowBlur = CLASICO_BLUR;
  c.strokeStyle = color;
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(len, 0);
  c.stroke();
}

const clasico: AsteroidsSkin = {
  name: "CLÁSICO",
  colors: {
    ship: "#f5ff00",
    flame: "rgba(255, 130, 0, 0.85)",
    rock: "#f5ff00",
    bullet: "#f5ff00",
    particle: "#f5ff00",
  },
  boardBg: null,
  drawBoard() {},
  drawShip(ctx, x, y, angle, flame, alpha = 1) {
    // En vivo: entidad única y animada (≤ 2 draws con blur por frame).
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.shadowColor = this.colors.ship;
    ctx.shadowBlur = CLASICO_BLUR;
    ctx.strokeStyle = this.colors.ship;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = "round";
    traceShip(ctx);
    ctx.stroke();
    if (flame > 0) {
      traceFlame(ctx, flame);
      ctx.strokeStyle = this.colors.flame;
      ctx.stroke();
    }
    ctx.restore();
  },
  drawRock(ctx, x, y, rot, verts, _radius, alpha = 1) {
    const color = this.colors.rock;
    const s = rockSprite(clasicoCache, verts, (c) =>
      paintClasicoRock(c, verts, color),
    );
    if (s) {
      drawRockSprite(ctx, s, x, y, rot, alpha);
      return;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    paintClasicoRock(ctx, verts, color);
    ctx.restore();
  },
  drawBullet(ctx, x, y, radius, alpha = 1) {
    const color = this.colors.bullet;
    const s = bulletSprite(clasicoCache, radius, (c) =>
      paintClasicoBullet(c, radius, color),
    );
    ctx.save();
    ctx.globalAlpha = alpha;
    if (s) {
      ctx.drawImage(s.canvas, x - s.ox, y - s.oy);
    } else {
      ctx.translate(x, y);
      paintClasicoBullet(ctx, radius, color);
    }
    ctx.restore();
  },
  drawParticle(ctx, x, y, tx, ty, k) {
    const color = this.colors.particle;
    const baked = drawParticleSprite(
      ctx,
      clasicoCache,
      x,
      y,
      tx,
      ty,
      k,
      0,
      (c, len) => paintClasicoParticle(c, len, color),
    );
    if (baked) return;
    ctx.save();
    ctx.globalAlpha = Math.max(k, 0);
    ctx.translate(x, y);
    // Fallback en vivo (sin document): misma línea de (x,y) a (tx,ty).
    ctx.shadowColor = color;
    ctx.shadowBlur = CLASICO_BLUR;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(tx - x, ty - y);
    ctx.stroke();
    ctx.restore();
  },
};

// ── NEÓN: fondo negro, synthwave, relleno 0.55 + trazo + glow por entidad ──

const NEON_COLORS: AsteroidsSkinColors = {
  ship: "#00f5ff",
  flame: "#ff8a00",
  rock: "#ff006e",
  bullet: "#f5ff00",
  particle: "#f5ff00",
};

/** Rellenos al 55 % precomputados una vez (antes withAlpha por draw). */
const NEON_FILL = {
  ship: withAlpha(NEON_COLORS.ship, 0.55),
  flame: withAlpha(NEON_COLORS.flame, 0.55),
  rock: withAlpha(NEON_COLORS.rock, 0.55),
  bullet: withAlpha(NEON_COLORS.bullet, 0.55),
} as const;

function paintNeonRock(
  c: CanvasRenderingContext2D,
  verts: Verts,
  blur: number,
): void {
  c.shadowColor = NEON_COLORS.rock;
  c.shadowBlur = blur;
  c.lineJoin = "round";
  traceRock(c, verts);
  c.fillStyle = NEON_FILL.rock;
  c.fill();
  c.strokeStyle = NEON_COLORS.rock;
  c.lineWidth = 2;
  c.stroke();
}

function paintNeonBullet(c: CanvasRenderingContext2D, radius: number): void {
  c.shadowColor = NEON_COLORS.bullet;
  c.shadowBlur = 12;
  c.beginPath();
  c.arc(0, 0, radius + 1, 0, Math.PI * 2);
  c.fillStyle = NEON_FILL.bullet;
  c.fill();
  c.strokeStyle = NEON_COLORS.bullet;
  c.lineWidth = 1.5;
  c.stroke();
}

function paintNeonParticle(
  c: CanvasRenderingContext2D,
  dx: number,
  dy: number,
  blur: number,
): void {
  c.shadowColor = NEON_COLORS.particle;
  c.shadowBlur = blur;
  c.strokeStyle = NEON_COLORS.particle;
  c.lineWidth = 2;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(dx, dy);
  c.stroke();
}

const paintNeonParticleLo = (c: CanvasRenderingContext2D, len: number) =>
  paintNeonParticle(c, len, 0, 6);
const paintNeonParticleHi = (c: CanvasRenderingContext2D, len: number) =>
  paintNeonParticle(c, len, 0, 12);

const neon: AsteroidsSkin = {
  name: "NEÓN",
  colors: NEON_COLORS,
  boardBg: "#000",
  drawBoard() {},
  drawShip(ctx, x, y, angle, flame, alpha = 1) {
    // En vivo: entidad única y animada (≤ 4 draws con blur por frame).
    const c = this.colors.ship;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.lineJoin = "round";
    if (flame > 0) {
      const f = this.colors.flame;
      ctx.shadowColor = f;
      ctx.shadowBlur = 14;
      traceFlame(ctx, flame);
      ctx.closePath();
      ctx.fillStyle = NEON_FILL.flame;
      ctx.fill();
      ctx.strokeStyle = f;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.shadowColor = c;
    ctx.shadowBlur = alpha < 0.5 ? 8 : 15;
    traceShip(ctx);
    ctx.fillStyle = NEON_FILL.ship;
    ctx.fill();
    ctx.strokeStyle = c;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  },
  drawRock(ctx, x, y, rot, verts, _radius, alpha = 1) {
    const blur = alpha < 0.5 ? 8 : 15;
    // Sprite horneado con blur 15 (alpha ≥ 0.5, caso del juego); si no, vivo.
    const s =
      blur === 15
        ? rockSprite(neonCache, verts, (c) => paintNeonRock(c, verts, 15))
        : undefined;
    if (s) {
      drawRockSprite(ctx, s, x, y, rot, alpha);
      return;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot);
    paintNeonRock(ctx, verts, blur);
    ctx.restore();
  },
  drawBullet(ctx, x, y, radius, alpha = 1) {
    const s = bulletSprite(neonCache, radius, (c) =>
      paintNeonBullet(c, radius),
    );
    ctx.save();
    ctx.globalAlpha = alpha;
    if (s) {
      ctx.drawImage(s.canvas, x - s.ox, y - s.oy);
    } else {
      ctx.translate(x, y);
      paintNeonBullet(ctx, radius);
    }
    ctx.restore();
  },
  drawParticle(ctx, x, y, tx, ty, k) {
    const hi = k >= 0.5;
    const baked = drawParticleSprite(
      ctx,
      neonCache,
      x,
      y,
      tx,
      ty,
      k,
      hi ? 1 : 0,
      hi ? paintNeonParticleHi : paintNeonParticleLo,
    );
    if (baked) return;
    ctx.save();
    ctx.globalAlpha = Math.max(k, 0);
    ctx.translate(x, y);
    paintNeonParticle(ctx, tx - x, ty - y, hi ? 12 : 6);
    ctx.restore();
  },
};

// ── RETRO: 8-bit desaturado, fondo #1a1a2e, textura pixel, sin glow ────────

const RETRO_PX = 4; // tamaño del "pixel" de la textura
const RETRO_SHADE = "rgba(0, 0, 0, 0.3)";
const RETRO_SCANLINE = "rgba(0, 0, 0, 0.18)";

/** Patrón de scanlines (tile 1×2·RETRO_PX) por contexto: 1 fillRect por frame. */
const scanlinePatterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

function scanlinePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const cached = scanlinePatterns.get(ctx);
  if (cached) return cached;
  if (typeof document === "undefined") return null;
  const tile = document.createElement("canvas");
  tile.width = 1;
  tile.height = RETRO_PX * 2;
  const tc = tile.getContext("2d");
  if (!tc) return null;
  tc.fillStyle = RETRO_SCANLINE;
  tc.fillRect(0, 0, 1, RETRO_PX);
  const pattern = ctx.createPattern(tile, "repeat");
  if (pattern) scanlinePatterns.set(ctx, pattern);
  return pattern;
}

/** Extent de la textura = radio redondeado al período (conserva la fase). */
function textureExtent(radius: number): number {
  return Math.ceil(radius / (RETRO_PX * 2)) * RETRO_PX * 2;
}

/** Relleno sólido + líneas oscurecidas cada RETRO_PX px dentro del path actual. */
function fillPixelTexture(
  ctx: CanvasRenderingContext2D,
  color: string,
  extent: number,
): void {
  ctx.fillStyle = color;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = RETRO_SHADE;
  for (let i = -extent; i < extent; i += RETRO_PX * 2) {
    ctx.fillRect(-extent, i, extent * 2, RETRO_PX);
  }
}

const retro: AsteroidsSkin = {
  name: "RETRO",
  colors: {
    ship: "#a8c8a0",
    flame: "#c87840",
    rock: "#9a8c74",
    bullet: "#d4b840",
    particle: "#d4b840",
  },
  boardBg: "#1a1a2e",
  drawBoard(ctx) {
    // Scanlines tenues cada RETRO_PX px.
    ctx.save();
    const pattern = scanlinePattern(ctx);
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = RETRO_SCANLINE;
      for (let y = 0; y < H; y += RETRO_PX * 2) ctx.fillRect(0, y, W, RETRO_PX);
    }
    ctx.restore();
  },
  drawShip(ctx, x, y, angle, flame, alpha = 1) {
    // Rotación cuantizada a 16 direcciones (sprite 8-bit).
    const step = Math.PI / 8;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowBlur = 0;
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(Math.round(angle / step) * step);
    if (flame > 0) {
      ctx.fillStyle = this.colors.flame;
      const len = Math.round(flame / RETRO_PX) * RETRO_PX;
      ctx.fillRect(-8 - len, -RETRO_PX / 2, len, RETRO_PX);
      ctx.fillRect(-8 - len / 2, -RETRO_PX, len / 2, RETRO_PX * 2);
    }
    traceShip(ctx);
    fillPixelTexture(ctx, this.colors.ship, 24);
    ctx.restore();
  },
  drawRock(ctx, x, y, rot, verts, radius, alpha = 1) {
    const step = Math.PI / 8;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowBlur = 0;
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(Math.round(rot / step) * step);
    traceRock(ctx, verts);
    fillPixelTexture(ctx, this.colors.rock, textureExtent(radius));
    ctx.restore();
  },
  drawBullet(ctx, x, y, _radius, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowBlur = 0;
    ctx.fillStyle = this.colors.bullet;
    ctx.fillRect(
      Math.round(x - RETRO_PX / 2),
      Math.round(y - RETRO_PX / 2),
      RETRO_PX,
      RETRO_PX,
    );
    ctx.restore();
  },
  drawParticle(ctx, x, y, _tx, _ty, k) {
    const s = k > 0.5 ? RETRO_PX : RETRO_PX / 2;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = Math.max(0, Math.min(1, k + 0.2));
    ctx.fillStyle = this.colors.particle;
    ctx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s);
    ctx.restore();
  },
};

export const SKINS: Record<SkinId, AsteroidsSkin> = { clasico, neon, retro };

export const DEFAULT_SKIN: SkinId = "clasico";

/** Fondo del tablero: `boardBg` (+ textura) o transparente si es null. */
export function paintBoard(
  ctx: CanvasRenderingContext2D,
  skin: AsteroidsSkin,
): void {
  ctx.clearRect(0, 0, W, H);
  if (!skin.boardBg) return;
  ctx.save();
  ctx.fillStyle = skin.boardBg;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  skin.drawBoard(ctx);
}

export function isSkinId(v: unknown): v is SkinId {
  return typeof v === "string" && Object.hasOwn(SKINS, v);
}

/** Fondo de la muestra cuando la skin es transparente (pantalla CRT). */
const SWATCH_SCREEN = "#0a0a0f";

/** Opciones para el selector de la UI: [fondo, nave, roca] por skin. */
export const SKIN_OPTIONS: readonly {
  id: SkinId;
  name: string;
  swatch: readonly [string, string, string];
}[] = (Object.keys(SKINS) as SkinId[]).map((id) => {
  const sk = SKINS[id];
  return {
    id,
    name: sk.name,
    swatch: [
      sk.boardBg ?? SWATCH_SCREEN,
      sk.colors.ship,
      sk.colors.rock,
    ] as const,
  };
});
