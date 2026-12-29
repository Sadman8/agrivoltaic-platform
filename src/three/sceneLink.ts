import type { GroundPoint } from '../types/platform';

/** The 3D view on screen, for parts of the app that want a picture of it; null while there is none. */
export const sceneLink: {
  current: {
    picture: () => string;
    /** Shows only the panels and crops, over the picture of the camera; null ends that. */
    setOnLand: (at: GroundPoint | null) => void;
    standAt: (at: GroundPoint) => void;
  } | null;
} = { current: null };
