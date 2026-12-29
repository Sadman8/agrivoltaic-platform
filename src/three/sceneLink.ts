import type { Cam } from '../data/cameras';
import type { Spot } from '../data/equipment';
import type { GroundPoint } from '../types/platform';

/** Something that a camera sees, with its place in the picture from 0 to 1. */
export interface Seen {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The 3D view on screen, for parts of the app that want a picture of it; null while there is none. */
export const sceneLink: {
  current: {
    picture: () => string;
    /** Shows only the panels and crops, over the picture of the camera; null ends that. */
    setOnLand: (at: GroundPoint | null) => void;
    standAt: (at: GroundPoint) => void;
    /** Draws what a camera on the land sees, or `around` metres to both sides of `target`; null while the 3D view cannot draw. */
    look: (canvas: HTMLCanvasElement, cam: Cam, night: boolean, target?: Spot, around?: number) => { seen: Seen[]; dark: boolean } | null;
  } | null;
} = { current: null };
