import * as THREE from 'three';
import { seededRandom } from '../maps/groundPainter';

/**
 * Pictures for the houses around a field, drawn by the app itself. Nobody recorded what these
 * houses look like, so windows, doors and tin sheets follow what is common in Bangladesh.
 */

/** Each picture shows this many bays side by side, and this many floors. */
export const CITY = { bays: 4, floors: 4 };
export const VILLAGE = { bays: 6, floors: 1 };

type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number, rnd: () => number) => void;

function picture(w: number, h: number, seed: number, paint: Paint): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d')!, w, h, seededRandom(seed));
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Rain streaks and patches, so plaster does not look new. */
function weather(ctx: CanvasRenderingContext2D, w: number, h: number, rnd: () => number, strength: number) {
  for (let i = 0; i < 260; i++) {
    const long = 20 + rnd() * 120;
    ctx.fillStyle = rnd() > 0.4 ? `rgba(60,56,44,${strength * rnd()})` : `rgba(255,255,255,${strength * rnd()})`;
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, long);
  }
}

interface Bay {
  x: number;
  y: number;
  w: number;
  h: number;
  lit: boolean;
  kind: 'window' | 'balcony' | 'wide';
}

function cityBays(size: number, rnd: () => number): Bay[] {
  const bw = size / CITY.bays;
  const fh = size / CITY.floors;
  const bays: Bay[] = [];
  for (let f = 0; f < CITY.floors; f++) {
    for (let b = 0; b < CITY.bays; b++) {
      const kind = b === 2 ? 'balcony' : rnd() < 0.3 ? 'wide' : 'window';
      const w = bw * (kind === 'balcony' ? 0.62 : kind === 'wide' ? 0.56 : 0.4);
      const h = fh * (kind === 'balcony' ? 0.68 : 0.44);
      bays.push({
        x: b * bw + (bw - w) / 2,
        y: f * fh + fh * (kind === 'balcony' ? 0.18 : 0.24),
        w,
        h,
        kind,
        lit: rnd() < 0.42,
      });
    }
  }
  return bays;
}

const CITY_SIZE = 1024;

export function cityWall(): { map: THREE.Texture; lights: THREE.Texture } {
  const bays = cityBays(CITY_SIZE, seededRandom(9));
  const map = picture(CITY_SIZE, CITY_SIZE, 11, (ctx, w, h, rnd) => {
    ctx.fillStyle = '#e9e6df';
    ctx.fillRect(0, 0, w, h);
    weather(ctx, w, h, rnd, 0.1);
    const fh = h / CITY.floors;
    for (let f = 0; f < CITY.floors; f++) {
      // The edge of the floor slab, darker below where the rain runs off.
      ctx.fillStyle = '#d5d1c7';
      ctx.fillRect(0, f * fh, w, fh * 0.06);
      ctx.fillStyle = 'rgba(50,46,36,0.28)';
      ctx.fillRect(0, f * fh + fh * 0.06, w, 4);
    }
    for (const b of bays) {
      // A concrete shade above the opening, with its shadow on the wall.
      ctx.fillStyle = 'rgba(40,38,32,0.32)';
      ctx.fillRect(b.x - 8, b.y - 4, b.w + 16, 14);
      ctx.fillStyle = '#d9d5cb';
      ctx.fillRect(b.x - 12, b.y - 14, b.w + 24, 11);
      ctx.fillStyle = b.kind === 'balcony' ? '#3c3f3e' : '#33464f';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      if (b.kind === 'balcony') {
        ctx.fillStyle = '#6a5140';
        ctx.fillRect(b.x + b.w * 0.55, b.y + 10, b.w * 0.3, b.h - 10);
        ctx.fillStyle = '#d2cdc2';
        ctx.fillRect(b.x - 6, b.y + b.h * 0.6, b.w + 12, 7);
        ctx.strokeStyle = '#40413d';
        ctx.lineWidth = 3;
        for (let x = b.x; x <= b.x + b.w; x += 11) {
          ctx.beginPath();
          ctx.moveTo(x, b.y + b.h * 0.62);
          ctx.lineTo(x, b.y + b.h);
          ctx.stroke();
        }
        continue;
      }
      // Curtains, the frame, and the iron bars that most windows have.
      ctx.fillStyle = ['rgba(214,196,150,0.5)', 'rgba(150,170,180,0.4)', 'rgba(170,96,80,0.35)'][Math.floor(rnd() * 3)];
      ctx.fillRect(b.x, b.y, b.w * (0.2 + rnd() * 0.25), b.h);
      ctx.strokeStyle = '#f1efe9';
      ctx.lineWidth = 5;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.beginPath();
      ctx.moveTo(b.x + b.w / 2, b.y);
      ctx.lineTo(b.x + b.w / 2, b.y + b.h);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(30,32,32,0.6)';
      ctx.lineWidth = 1.6;
      for (let y = b.y + 12; y < b.y + b.h; y += 13) {
        ctx.beginPath();
        ctx.moveTo(b.x, y);
        ctx.lineTo(b.x + b.w, y);
        ctx.stroke();
      }
      if (rnd() < 0.22) {
        ctx.fillStyle = '#f3f2ee';
        ctx.fillRect(b.x + b.w * 0.1, b.y + b.h + 8, 46, 28);
        ctx.fillStyle = '#7c7f7e';
        ctx.beginPath();
        ctx.arc(b.x + b.w * 0.1 + 30, b.y + b.h + 22, 10, 0, 7);
        ctx.fill();
      }
    }
  });
  const lights = picture(CITY_SIZE / 4, CITY_SIZE / 4, 12, (ctx, w, h, rnd) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    for (const b of bays) {
      if (!b.lit) continue;
      ctx.fillStyle = rnd() > 0.35 ? '#ffd592' : '#e8f1ff';
      ctx.fillRect(b.x / 4, b.y / 4, b.w / 4, b.h / 4);
    }
  });
  return { map, lights };
}

/** A tin wall of one floor with a door and small shutters. The colour comes from each house. */
export function villageWall(): THREE.Texture {
  return picture(1536, 256, 21, (ctx, w, h, rnd) => {
    ctx.fillStyle = '#dfe0dd';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 12) {
      const g = ctx.createLinearGradient(x, 0, x + 12, 0);
      g.addColorStop(0, 'rgba(40,44,46,0.34)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.4)');
      g.addColorStop(1, 'rgba(40,44,46,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 12, h);
    }
    // Rust that rises from the ground, and sheets that overlap.
    const rust = ctx.createLinearGradient(0, h * 0.62, 0, h);
    rust.addColorStop(0, 'rgba(120,72,40,0)');
    rust.addColorStop(1, 'rgba(110,70,42,0.55)');
    ctx.fillStyle = rust;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(122,74,40,${0.08 + rnd() * 0.16})`;
      ctx.fillRect(Math.floor((rnd() * w) / 12) * 12, rnd() * h, 12, 30 + rnd() * 90);
    }
    // An earthen plinth.
    ctx.fillStyle = '#9a8468';
    ctx.fillRect(0, h * 0.89, w, h * 0.11);
    const bay = w / VILLAGE.bays;
    for (let b = 0; b < VILLAGE.bays; b++) {
      if (b === 1) {
        ctx.fillStyle = '#5b4331';
        ctx.fillRect(b * bay + bay * 0.3, h * 0.24, bay * 0.4, h * 0.65);
        ctx.fillStyle = '#3f2e22';
        ctx.fillRect(b * bay + bay * 0.49, h * 0.24, 5, h * 0.65);
      } else if (b % 2 === 0) {
        ctx.fillStyle = '#4c4034';
        ctx.fillRect(b * bay + bay * 0.33, h * 0.33, bay * 0.34, h * 0.27);
        ctx.strokeStyle = '#7b6650';
        ctx.lineWidth = 6;
        ctx.strokeRect(b * bay + bay * 0.33, h * 0.33, bay * 0.34, h * 0.27);
      }
    }
  });
}

/** Corrugated sheets, two metres of roof across and two along. */
export function tinRoof(): THREE.Texture {
  return picture(512, 512, 31, (ctx, w, h, rnd) => {
    ctx.fillStyle = '#e3e4e2';
    ctx.fillRect(0, 0, w, h);
    const fold = w / 20;
    for (let i = 0; i < 20; i++) {
      const g = ctx.createLinearGradient(i * fold, 0, (i + 1) * fold, 0);
      g.addColorStop(0, 'rgba(34,38,42,0.42)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(34,38,42,0.42)');
      ctx.fillStyle = g;
      ctx.fillRect(i * fold, 0, fold + 1, h);
    }
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(118,70,38,${0.06 + rnd() * 0.2})`;
      ctx.fillRect(Math.floor(rnd() * 20) * fold, rnd() * h, fold, 20 + rnd() * 130);
    }
    ctx.fillStyle = 'rgba(30,32,34,0.35)';
    ctx.fillRect(0, h * 0.5, w, 3);
  });
}
