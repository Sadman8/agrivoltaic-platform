import { useEffect, useState } from 'react';
import { floodsAt, floodText, type FloodHistory } from '../data/floods';
import { formatDistance, formatKv, powerNear, type NearPower } from '../data/powerGrid';
import { phWords, SOIL_SOURCE, soilAt, soilKind, type Soil } from '../data/soil';
import { formatWind, stormsNear, stormText, STORM_SOURCE, type Storm } from '../data/storms';
import type { GroundPoint, LngLat } from '../types/platform';

const DOT = { none: 'bg-leaf', some: 'bg-sun', often: 'bg-alert', most: 'bg-alert' };

const MOST_STORMS = 4;

function Storms({ storms }: { storms: Storm[] | null | 'busy' }) {
  if (storms === 'busy') return <p className="text-slate">Looking at past storms</p>;
  if (!storms) return <p className="text-slate">The list of storms could not be loaded.</p>;
  return (
    <>
      <p>{stormText(storms)}</p>
      {storms.length > 0 && (
        <ul className="space-y-0.5">
          {storms.slice(0, MOST_STORMS).map((s) => (
            <li key={`${s.year}${s.name}${s.metres}`} className="flex justify-between gap-3">
              <span>{s.name ? <span translate="no">{s.name}</span> : 'No name'}<span>{`, ${s.year}`}</span></span>
              <span className="text-right text-sm text-slate">{`${formatWind(s.wind)}, ${Math.round(s.metres / 1000)} km away`}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Water, storms, soil and the way to the power grid, for a place where a field may stand. */
export function PlaceFacts({ at, outline }: { at: LngLat; outline: GroundPoint[] }) {
  const [flood, setFlood] = useState<FloodHistory | null | 'busy'>('busy');
  const [power, setPower] = useState<NearPower | null | 'busy'>('busy');
  const [soil, setSoil] = useState<Soil | null | 'busy'>('busy');
  const [storms, setStorms] = useState<Storm[] | null | 'busy'>('busy');

  useEffect(() => {
    let old = false;
    // Waits until the field lies still.
    const wait = setTimeout(() => {
      floodsAt(at, outline).then((f) => !old && setFlood(f), () => !old && setFlood(null));
      soilAt(at).then((s) => !old && setSoil(s), () => !old && setSoil(null));
      stormsNear(at).then((s) => !old && setStorms(s), () => !old && setStorms(null));
      powerNear(at).then((p) => !old && setPower(p), () => !old && setPower(null));
    }, 150);
    return () => {
      old = true;
      clearTimeout(wait);
    };
  }, [at, outline]);

  return (
    <div className="space-y-2 border-t border-line pt-3">
      <h3 className="font-medium">Floods</h3>
      {flood === 'busy' ? (
        <p className="text-slate">Looking at past years</p>
      ) : flood ? (
        <p className="flex items-start gap-2">
          <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${DOT[flood.level]}`} aria-hidden="true" />
          {floodText(flood)}
        </p>
      ) : (
        <p className="text-slate">No flood data for this place.</p>
      )}
      <p className="text-sm text-slate">
        From satellites, 1984 to 2024. Clouds hide many short monsoon floods, and wet rice fields can look
        like water, so ask the neighbours too.
      </p>
      <h3 className="pt-1 font-medium">Storms</h3>
      <Storms storms={storms} />
      <p className="text-sm text-slate">
        The wind is the one near the middle of the storm; here it was weaker, gusts were stronger. An engineer must
        design the posts for the wind here. From{' '}
        <a href={STORM_SOURCE.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{STORM_SOURCE.name}</a>.
      </p>
      <h3 className="pt-1 font-medium">Soil</h3>
      {soil === 'busy' ? (
        <p className="text-slate">Looking at the soil map</p>
      ) : soil ? (
        <>
          <p><span className="font-medium">{soilKind(soil).name}</span>, <span>{phWords(soil.ph)}</span></p>
          <p>{soilKind(soil).text}</p>
          <p className="text-sm text-slate">{`Sand ${soil.sand}%, clay ${soil.clay}%, silt ${100 - soil.sand - soil.clay}%, pH ${soil.ph.toFixed(1)}`}</p>
        </>
      ) : (
        <p className="text-slate">No soil data for this place.</p>
      )}
      <p className="text-sm text-slate">
        From a world map in steps of about 1 km, not from a test. Have the soil tested before you decide. Map:{' '}
        <a href={SOIL_SOURCE.url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{SOIL_SOURCE.name}</a>.
      </p>
      <h3 className="pt-1 font-medium">Power grid</h3>
      {power === 'busy' ? (
        <p className="text-slate">Looking for the nearest line</p>
      ) : power?.line && power.station ? (
        <ul className="space-y-0.5">
          <li>Nearest mapped line: {formatDistance(power.line.metres)} away, {formatKv(power.line.kv)}</li>
          <li>
            Nearest substation: {formatDistance(power.station.metres)} away
            {power.station.name && <span translate="no">, {power.station.name}</span>}
            {power.station.kv > 0 && `, ${formatKv(power.station.kv)}`}
          </li>
        </ul>
      ) : (
        <p className="text-slate">The power lines could not be loaded.</p>
      )}
      <p className="text-sm text-slate">
        In a straight line, from OpenStreetMap. Small village lines are mostly missing there, so a nearer one
        may exist.
      </p>
    </div>
  );
}
