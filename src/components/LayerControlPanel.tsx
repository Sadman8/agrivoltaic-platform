import { useState } from 'react';
import {
  LIGHT_SCALE,
  MOISTURE_SCALE,
  NDVI_SCALE,
  scaleGradient,
  type Scale,
} from '../maps/layerSync';
import { usePlatformStore } from '../store/usePlatformStore';
import type { CropTint, LayerVisibility } from '../types/platform';
import { WeatherSwitch } from './WeatherSwitch';

const LAYERS: { key: keyof LayerVisibility; label: string }[] = [
  { key: 'solarPanels', label: 'Solar panels' },
  { key: 'cropZones', label: 'Crops' },
  { key: 'sensors', label: 'Sensors' },
  { key: 'shadeHeatmap', label: 'Daily light map' },
];

const TINTS: { tint: CropTint; label: string }[] = [
  { tint: 'natural', label: 'Crop type' },
  { tint: 'moisture', label: 'Soil moisture' },
  { tint: 'ndvi', label: 'Plant health' },
];

function Legend({ scale }: { scale: Scale }) {
  return (
    <figure className="mt-3">
      <figcaption className="text-sm">{scale.title}</figcaption>
      <div className="mt-1 h-2.5 rounded-sm" style={{ background: scaleGradient(scale) }} />
      <div className="mt-0.5 flex justify-between text-xs text-slate tabular-nums">
        <span>{scale.low}</span>
        <span>{scale.high}</span>
      </div>
    </figure>
  );
}

export function LayerControlPanel() {
  const [open, setOpen] = useState(() => window.innerWidth >= 768);
  const { layers, cropTint, viewMode, toggleLayer, setCropTint } = usePlatformStore();
  const rows =
    viewMode === '3d' ? LAYERS : [...LAYERS, { key: 'streetMap' as const, label: 'Street map (2D)' }];

  const scale = layers.shadeHeatmap
    ? LIGHT_SCALE
    : cropTint === 'moisture'
      ? MOISTURE_SCALE
      : cropTint === 'ndvi'
        ? NDVI_SCALE
        : null;

  return (
    <section className="absolute top-3 left-3 max-h-[calc(100%-5rem)] w-52 overflow-y-auto rounded-md bg-paper/95 shadow-panel">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between rounded-md px-3 py-2 font-medium"
      >
        Layers
        <svg
          viewBox="0 0 12 12"
          className={`size-3 ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M2 4l4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div className="px-3 pb-3">
          {rows.map(({ key, label }) => (
            <label key={key} className="flex cursor-pointer items-center gap-2.5 py-1">
              <input
                type="checkbox"
                checked={layers[key]}
                onChange={() => toggleLayer(key)}
                className="size-4 accent-leaf"
              />
              {label}
            </label>
          ))}

          {layers.cropZones && !layers.shadeHeatmap && (
            <div
              role="radiogroup"
              aria-labelledby="crop-tint-title"
              className="mt-2 border-t border-line pt-2"
            >
              <p id="crop-tint-title" className="mb-1 font-medium">
                Colour crops by
              </p>
              {TINTS.map(({ tint, label }) => (
                <label key={tint} className="flex cursor-pointer items-center gap-2.5 py-1">
                  <input
                    type="radio"
                    name="crop-tint"
                    checked={cropTint === tint}
                    onChange={() => setCropTint(tint)}
                    className="size-4 accent-leaf"
                  />
                  {label}
                </label>
              ))}
            </div>
          )}
          {scale && <Legend scale={scale} />}
          <WeatherSwitch />
        </div>
      )}
    </section>
  );
}
