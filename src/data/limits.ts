/** Limits for the form. They keep a field inside the drawn countryside and drawable at speed. */
export const LIMITS = {
  latitude: [-65, 65],
  longitude: [-180, 180],
  rowsPerSide: [3, 16],
  rowSpacing: [6.5, 12],
  panelHeight: [2.5, 5],
  crops: [1, 6],
  /** Corners of a field drawn on the map. */
  corners: [3, 40],
  /** Square metres of a drawn field. */
  area: [1000, 25_000],
  /** Longest side of the rectangle around a drawn field, in metres. */
  acrossMax: 240,
  downMax: 200,
} as const;
