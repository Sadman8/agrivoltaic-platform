import { ChevronDown, Layers } from 'lucide-react';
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
import { PlaceSwitch } from './PlaceSwitch';
import { WeatherSwitch } from './WeatherSwitch';

const LAYERS: { key: keyof LayerVisibility; label: string }[] = [
  { key: 'solarPanels', label: 'Solar panels' },
  { key: 'cropZones', label: 'Crops' },
  { key: 'sensors', label: 'Sensors' },
  { key: 'shadeHeatmap', label: 'Daily light map' },
];

/** Things that only the 3D view shows. */
const MACHINES: { key: keyof LayerVisibility; label: string }[] = [
  { key: 'wires', label: 'Cables and current' },
  { key: 'pipes', label: 'Water pipes' },
  { key: 'messages', label: 'Sensor messages' },
  { key: 'cameras', label: 'Cameras' },
  { key: 'coverage', label: 'What cameras see' },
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
    viewMode === '3d' ? [...LAYERS, ...MACHINES] : [...LAYERS, { key: 'streetMap' as const, label: 'Street map (2D)' }];

  const scale = layers.shadeHeatmap
    ? LIGHT_SCALE
    : cropTint === 'moisture'
      ? MOISTURE_SCALE
      : cropTint === 'ndvi'
        ? NDVI_SCALE
        : null;

  return (
    <section className="absolute top-3 left-3 max-h-[calc(100%-5rem)] w-52 overflow-y-auto rounded-md border border-edge bg-paper/95 shadow-panel">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between rounded-md px-3 py-2 font-medium"
      >
        <span className="flex items-center gap-2">
          <Layers className="size-4 text-accent" strokeWidth={1.75} aria-hidden="true" />
          Layers
        </span>
        <ChevronDown className={`size-4 text-slate ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="px-3 pb-3">
          {rows.map(({ key, label }) => (
            <label key={key} className="flex cursor-pointer items-center justify-between gap-2.5 py-1">
              {label}
              <input type="checkbox" checked={layers[key]} onChange={() => toggleLayer(key)} className="switch" />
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
                    className="size-4 accent-accent"
                  />
                  {label}
                </label>
              ))}
            </div>
          )}
          {scale && <Legend scale={scale} />}
          <PlaceSwitch />
          <WeatherSwitch />
        </div>
      )}
    </section>
  );
}
