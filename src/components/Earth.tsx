import { Earth as EarthIcon, MapPin, Ruler } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { loadBangladesh, TIME_ZONE, type Bangladesh } from '../data/bangladesh';
import { buildField, fieldProblem, shapeProblem } from '../data/fieldBuilder';
import { formatBigha, landSizes, measure, middleOf } from '../data/landSize';
import type { MapSquare } from '../data/mapTiles';
import { checkPlace, isFree, squaresUnder, type PlaceCheck } from '../data/placeCheck';
import { SAMPLES } from '../data/siteApi';
import { lngLatToGround } from '../geo/projection';
import { areaOf, rectCorners } from '../geo/shapes';
import { EarthMap, type HouseOnMap } from '../maps/EarthMap';
import { usePlatformStore } from '../store/usePlatformStore';
import type { FieldSpec, LngLat, SiteLayout } from '../types/platform';
import { FieldDialog } from './FieldDialog';
import { HouseFloors } from './HouseFloors';
import { PlaceFacts } from './PlaceFacts';
import { PlaceSearch } from './PlaceSearch';
import { Choices, inputBox, mainButton, quietButton, Readings } from './Readings';
import { usePage } from './usePage';

const PHOTO_KEY = 'agrivoltaic.photoKey';
const readPhotoKey = () => {
  try {
    return localStorage.getItem(PHOTO_KEY) ?? '';
  } catch {
    return '';
  }
};

/** Any place in the country will do to draw up the shape of a field that is still being placed. */
const DRAWING_BOARD = { lat: 23.8, lng: 90.4 };

const newField = (name: string, at: LngLat): FieldSpec => ({
  id: crypto.randomUUID(),
  name,
  ...at,
  timeZone: TIME_ZONE,
  rowsPerSide: 8,
  rowSpacing: 8.5,
  panelHeight: 3.6,
  crops: ['tomato', 'onion', 'potato', 'turmeric'],
});

/** A field in the shape of the land that was drawn, with as many crops as there is room for. */
function fieldOn(corners: LngLat[], name: string): FieldSpec {
  const at = middleOf(corners);
  const spec = newField(name, tidy(at));
  spec.shape = corners.map((c) => {
    const p = lngLatToGround(c, at);
    return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 };
  });
  while (spec.crops.length > 1 && fieldProblem(spec)) spec.crops = spec.crops.slice(0, -1);
  return spec;
}

const tidy = ({ lat, lng }: LngLat): LngLat => ({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });

/** About as large as a field, for one whose shape is not known here. */
const AROUND_PIN = rectCorners({ minX: -60, maxX: 60, minZ: -55, maxZ: 55 });

let introSeen = false;

/** What the panel is about: nothing yet, a field that is there, or one that is being placed. */
type Mode =
  | { kind: 'look' }
  | { kind: 'field'; id: string }
  | { kind: 'place'; spec: FieldSpec; moving: boolean }
  | { kind: 'land'; corners: LngLat[] }
  | { kind: 'house'; house: HouseOnMap; before: Mode };

function CheckList({ check }: { check: PlaceCheck }) {
  const many = (n: number, one: string, more: string) => (n === 1 ? `1 ${one}` : `${n} ${more}`);
  const problems = [
    !check.inCountry && 'A part of the field lies outside Bangladesh.',
    check.houses > 0 && `${many(check.houses, 'house stands', 'houses stand')} here.`,
    check.roads > 0 && `${many(check.roads, 'road runs', 'roads run')} through it.`,
    check.water && 'There is a river, canal or pond here.',
  ].filter((p): p is string => !!p);
  if (!check.known) return <p role="status" className="text-slate">Looking at what is there</p>;
  return (
    <div role="status">
      {problems.length ? (
        <ul className="space-y-1 rounded-md border border-alert/60 bg-alert/10 px-3 py-2">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
          <li className="text-slate">
            {check.inCountry ? 'Drag the field to free ground.' : 'Drag it back inside the border.'}
          </li>
        </ul>
      ) : (
        <p className="rounded-md border border-accent/50 bg-accent/10 px-3 py-2">
          No houses, roads or water on the map here.
          {check.paths > 0 && ` ${many(check.paths, 'footpath crosses', 'footpaths cross')} it.`}
        </p>
      )}
    </div>
  );
}

/** Asks for the key of a photo service. It stays in this browser. */
function PhotoKey({ value, problem, onSave, onClose }: { value: string; problem: boolean; onSave: (key: string) => void; onClose: () => void }) {
  const [text, setText] = useState(value);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(text.trim());
      }}
      className="space-y-2.5"
    >
      <h2 className="text-base font-semibold">Satellite photos need your own key</h2>
      {problem && (
        <p role="status" className="text-alert">
          Esri did not send photos for this key. Check that you copied all of it and that it allows basemaps.
        </p>
      )}
      <p className="text-slate">
        The photos come from Esri. Make an account for the{' '}
        <a href="https://location.arcgis.com/" target="_blank" rel="noreferrer" className="text-accent underline">
          ArcGIS Location Platform
        </a>
        , create an API key there and paste it here. Esri gives a free amount each month and charges after that.
      </p>
      <label className="block">
        <span className="text-sm text-slate">ArcGIS API key</span>
        <input
          required
          type="password"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`mt-1 w-full px-2.5 py-2 ${inputBox}`}
        />
      </label>
      <p className="text-sm text-slate">The key is kept in this browser only and is sent to nobody but Esri.</p>
      <div className="flex gap-2">
        <button type="submit" className={mainButton}>Show photos</button>
        <button type="button" onClick={onClose} className={quietButton}>Keep the drawn map</button>
      </div>
    </form>
  );
}

/** The real Earth, to put a field anywhere in Bangladesh and to find the fields that are there. */
export default function Earth({ onClose }: { onClose: () => void }) {
  const closer = usePage('Earth map', onClose);
  const host = useRef<HTMLDivElement>(null);
  const earth = useRef<EarthMap | null>(null);
  const fields = usePlatformStore((s) => s.fields);
  const openId = usePlatformStore((s) => s.layout.site.id);
  const [country, setCountry] = useState<Bangladesh | null>(null);
  const [trouble, setTrouble] = useState<'none' | 'borders' | 'map'>('none');
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<Mode>({ kind: 'look' });
  const [squares, setSquares] = useState<MapSquare[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [key, setKey] = useState(readPhotoKey);
  const [ground, setGround] = useState<'drawn' | 'photo'>('drawn');
  const [askKey, setAskKey] = useState(false);
  const [badKey, setBadKey] = useState(false);
  const [floods, setFloodsOn] = useState(false);
  const [grid, setGridOn] = useState(false);
  const recount = useRef(false);

  // A look at a house keeps the field that is being placed on the map.
  const shownMode = mode.kind === 'house' ? mode.before : mode;
  const spec = shownMode.kind === 'place' ? shownMode.spec : null;
  // The shape does not depend on the place, so dragging does not work it out again.
  const { rowsPerSide, rowSpacing, panelHeight, shape, crops, rows } = spec ?? {};
  const layout = useMemo<SiteLayout | null>(
    () => (spec ? buildField({ ...spec, ...DRAWING_BOARD, plantingDays: spec.crops.map(() => '01-01') }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rowsPerSide, rowSpacing, panelHeight, shape, crops, rows],
  );
  const at = useMemo(() => (spec ? { lat: spec.lat, lng: spec.lng } : null), [spec?.lat, spec?.lng]);
  const check = useMemo(
    () => (layout && at && country ? checkPlace(layout, at, country, squares) : null),
    [layout, at, country, squares],
  );
  const placeName = useMemo(() => (at && country ? country.nameAt(at) : null), [at, country]);

  const put = (to: LngLat) => {
    if (!country) return;
    if (!country.isInside(to)) {
      setNote('That is outside Bangladesh. Click inside the bright border.');
      return;
    }
    setNote('');
    const place = tidy(to);
    setMode((m) => {
      if (m.kind === 'place') return { ...m, spec: { ...m.spec, ...place } };
      const near = country.nameAt(place)?.split(', ')[0];
      return { kind: 'place', moving: false, spec: newField(near ? `${near} field` : 'New field', place) };
    });
    if (!earth.current?.isClose()) earth.current?.showPlace(place);
  };

  const events = useRef({ put, setMode });
  events.current = { put, setMode };

  useEffect(() => {
    let cancelled = false;
    setTrouble('none');
    loadBangladesh().then(
      (c) => {
        if (cancelled || !host.current) return;
        setCountry(c);
        earth.current = new EarthMap(
          host.current,
          c,
          {
            onPlace: (to) => events.current.put(to),
            onDrag: (to) =>
              events.current.setMode((m) => (m.kind === 'place' ? { ...m, spec: { ...m.spec, ...tidy(to) } } : m)),
            onLand: (corners) => events.current.setMode({ kind: 'land', corners }),
            onHouse: (house) =>
              events.current.setMode((m) => ({ kind: 'house', house, before: m.kind === 'house' ? m.before : m })),
            onPin: (id) => {
              setNote('');
              events.current.setMode({ kind: 'field', id });
            },
            onPhotoProblem: () => {
              setBadKey(true);
              setAskKey(true);
              setGround('drawn');
            },
            onTrouble: () => setTrouble('map'),
          },
          !introSeen,
        );
        introSeen = true;
      },
      () => !cancelled && setTrouble('borders'),
    );
    return () => {
      cancelled = true;
      earth.current?.destroy();
      earth.current = null;
    };
  }, [attempt]);

  const pins = useMemo(
    () => [
      ...SAMPLES.map((s) => ({ id: s.id, name: s.name, at: s.origin })),
      ...fields.map((f) => ({ id: f.id, name: f.name, at: { lat: f.lat, lng: f.lng } })),
    ],
    [fields],
  );
  const hidden = spec?.id ?? null;
  useEffect(() => {
    earth.current?.setPins(pins.filter((p) => p.id !== hidden).map((p) => ({ ...p, open: p.id === openId })));
  }, [pins, hidden, openId, country]);

  useEffect(() => {
    earth.current?.showField(layout, at, check ? !check.known || isFree(check) : true);
  }, [layout, at, check, country]);

  // Gets the map below the field once it lies still.
  useEffect(() => {
    if (!at) {
      setSquares(null);
      return;
    }
    let old = false;
    const wait = setTimeout(() => {
      squaresUnder(at).then(
        (list) => !old && setSquares(list),
        () => !old && setTrouble('map'),
      );
    }, 120);
    return () => {
      old = true;
      clearTimeout(wait);
    };
  }, [at]);

  useEffect(() => {
    earth.current?.setPhoto(ground === 'photo' && key ? key : null);
  }, [ground, key, country]);

  const land = mode.kind === 'land' ? mode.corners : null;
  useEffect(() => earth.current?.setLand(land), [land, country]);
  const houseName = mode.kind === 'house' ? mode.house.name : null;
  useEffect(() => earth.current?.chooseHouse(houseName), [houseName, country]);
  useEffect(() => earth.current?.setFloods(floods), [floods, country]);
  useEffect(() => {
    earth.current?.setPower(grid).catch(() => {
      setGridOn(false);
      setTrouble('map');
    });
  }, [grid, country]);
  // The open field gets the new floors once the map is closed.
  useEffect(() => () => {
    if (recount.current) usePlatformStore.getState().recountFloors();
  }, []);

  const chooseGround = (to: 'drawn' | 'photo') => {
    if (to === 'photo' && !key) {
      setAskKey(true);
      return;
    }
    setAskKey(false);
    setBadKey(false);
    setGround(to);
  };
  const saveKey = (next: string) => {
    try {
      localStorage.setItem(PHOTO_KEY, next);
    } catch {
      // It works until the page is closed.
    }
    setKey(next);
    setBadKey(false);
    setAskKey(false);
    setGround('photo');
  };

  const openField = (id: string) => {
    const store = usePlatformStore.getState();
    if (store.layout.site.id !== id) store.openField(id);
    store.setViewMode('3d');
    onClose();
  };
  const keep = () => {
    if (!spec) return;
    const store = usePlatformStore.getState();
    store.saveField({ ...spec, name: spec.name.trim() || 'New field' });
    store.setViewMode('3d');
    onClose();
  };
  const look = () => {
    setMode({ kind: 'look' });
    setNote('');
  };
  const chosen = mode.kind === 'field' ? pins.find((p) => p.id === mode.id) : null;
  const own = chosen ? fields.find((f) => f.id === chosen.id) : undefined;

  let panel: ReactNode;
  if (mode.kind === 'house') {
    panel = (
      <HouseFloors
        key={mode.house.name}
        house={mode.house}
        onSaved={() => {
          recount.current = true;
          void earth.current?.redrawHouses();
          setMode(mode.before);
        }}
        onClose={() => setMode(mode.before)}
      />
    );
  } else if (land) {
    const { area, around } = measure(land);
    const problem = land.length > 2 ? shapeProblem(fieldOn(land, '').shape!) : null;
    panel = (
      <>
        <div>
          <h2 className="text-base font-semibold">Measure land</h2>
          <p className="text-slate">
            Zoom in to your land, then click its corners one after the other. Drag a corner to move it.
          </p>
        </div>
        {land.length > 2 && (
          <>
            <Readings rows={[...landSizes(area), ['Fence around it', `${Math.round(around)} m`]]} />
            <p className="text-sm text-slate">
              One bigha is counted as 33 decimals here. Some districts count it differently.
            </p>
            {problem && <p role="status" className="text-sm text-sun">{problem}</p>}
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={land.length < 3 || !!problem}
            onClick={() => {
              const place = tidy(middleOf(land));
              if (!country?.isInside(place)) {
                setNote('That is outside Bangladesh. Click inside the bright border.');
                return;
              }
              const near = country.nameAt(place)?.split(', ')[0];
              const next = fieldOn(land, near ? `${near} field` : 'New field');
              const wrong = fieldProblem(next);
              if (wrong) {
                setNote(wrong);
                return;
              }
              setNote('');
              setMode({ kind: 'place', moving: false, spec: next });
              earth.current?.showPlace(place);
            }}
            className={`w-full ${mainButton}`}
          >
            Make a field of this land
          </button>
          <button type="button" disabled={!land.length} onClick={() => setMode({ kind: 'land', corners: land.slice(0, -1) })} className={quietButton}>
            Take back a corner
          </button>
          <button type="button" onClick={look} className={quietButton}>Close</button>
        </div>
      </>
    );
  } else if (spec && at && mode.kind === 'place') {
    panel = (
      <>
        <div>
          <h2 className="text-base font-semibold">{mode.moving ? `Move ${spec.name}` : 'New field'}</h2>
          <p className="text-slate">{placeName ?? 'Outside Bangladesh'}</p>
        </div>
        {!mode.moving && (
          <label className="block">
            <span className="text-sm text-slate">Field name</span>
            <input
              value={spec.name}
              maxLength={60}
              onChange={(e) => setMode({ ...mode, spec: { ...spec, name: e.target.value } })}
              className={`mt-1 w-full px-2.5 py-2 ${inputBox}`}
            />
          </label>
        )}
        {check && <CheckList check={check} />}
        {layout && <PlaceFacts at={at} outline={layout.site.outline} />}
        <p className="text-sm text-slate">
          Drag the field to move it, or click another spot.{' '}
          {layout && `It is ${formatBigha(areaOf(layout.site.outline))} with ${layout.rows.length} panel rows. `}
          {shape && 'The square beside your land is a yard for the water tank and the machines. '}
          <span className="font-mono text-xs">{at.lat.toFixed(5)}, {at.lng.toFixed(5)}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!check?.inCountry} onClick={keep} className={`flex-1 ${mainButton}`}>
            {mode.moving ? 'Save the new place' : 'Open it in 3D'}
          </button>
          <button type="button" onClick={look} className={quietButton}>Cancel</button>
        </div>
        {!mode.moving && (
          <button
            type="button"
            disabled={!check?.inCountry}
            onClick={() => setEditing(true)}
            className="text-left font-medium text-accent hover:underline disabled:opacity-40"
          >
            Choose crops, size and shape first
          </button>
        )}
      </>
    );
  } else if (chosen) {
    panel = (
      <>
        <div>
          <h2 className="text-base font-semibold">{chosen.name}</h2>
          <p className="text-slate">{own ? '' : 'Sample field. '}{country?.nameAt(chosen.at) ?? 'Outside Bangladesh'}</p>
        </div>
        {country?.isInside(chosen.at) && <PlaceFacts at={chosen.at} outline={own?.shape ?? AROUND_PIN} />}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => openField(chosen.id)} className={`flex-1 ${mainButton}`}>
            Open it in 3D
          </button>
          <button type="button" onClick={() => earth.current?.showPlace(chosen.at)} className={quietButton}>
            Zoom in
          </button>
          {own && (
            <button
              type="button"
              onClick={() => {
                setMode({ kind: 'place', spec: own, moving: true });
                earth.current?.showPlace(chosen.at);
              }}
              className={quietButton}
            >
              Move it
            </button>
          )}
        </div>
        <button type="button" onClick={look} className="text-left font-medium text-accent hover:underline">
          Back to the list
        </button>
      </>
    );
  } else {
    panel = (
      <>
        <div>
          <h2 className="text-base font-semibold">Where is your field?</h2>
          <p className="text-slate">Find a place, or click anywhere in Bangladesh.</p>
        </div>
        <PlaceSearch country={country} onPick={(p) => earth.current?.showBox(p.box)} />
        <button
          type="button"
          disabled={!country}
          onClick={() => put(earth.current!.middle())}
          className={`w-full ${quietButton}`}
        >
          Put a field in the middle of the map
        </button>
        <button
          type="button"
          disabled={!country}
          onClick={() => {
            setNote('');
            setMode({ kind: 'land', corners: [] });
          }}
          className={`flex w-full items-center justify-center gap-2 ${quietButton}`}
        >
          <Ruler className="size-4" aria-hidden="true" />
          Measure land in bigha
        </button>
        <p className="text-sm text-slate">
          Zoom in and click a building to say how many floors it really has.
        </p>
        <div className="border-t border-line pt-3 max-md:hidden">
          <p className="font-medium">Fields on the map</p>
          <ul className="mt-1 -ml-2">
            {pins.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    setNote('');
                    setMode({ kind: 'field', id: p.id });
                    earth.current?.showPlace(p.at);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-mist"
                >
                  <MapPin className="size-4 shrink-0 text-accent" aria-hidden="true" />
                  <span className="truncate">{p.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="page-title" className="fixed inset-0 z-50 flex flex-col bg-paper text-ink">
      <header className="flex h-13 shrink-0 items-center gap-3 border-b border-line px-3 sm:px-4">
        <EarthIcon className="size-5 shrink-0 text-accent" strokeWidth={1.75} aria-hidden="true" />
        <h1 id="page-title" className="mr-auto text-[0.9375rem] font-semibold">Earth map</h1>
        <button ref={closer} type="button" onClick={onClose} className={mainButton}>
          <span className="sm:hidden">Back</span>
          <span className="hidden sm:inline">Back to the field</span>
        </button>
      </header>
      <div className="earth relative min-h-0 flex-1 bg-[#05090d]">
        <div ref={host} className="size-full" />
        {trouble !== 'none' && (
          <p role="status" className="absolute top-14 right-3 z-10 max-w-72 rounded-md border border-alert/60 bg-paper px-3 py-2 md:top-3 md:left-1/2">
            {trouble === 'borders'
              ? 'The map could not be loaded. Check your internet connection. '
              : 'Parts of the map did not arrive. Check your internet connection. '}
            <button
              type="button"
              onClick={() => {
                setSquares(null);
                setAttempt((n) => n + 1);
              }}
              className="font-medium text-accent underline"
            >
              Try again
            </button>
          </p>
        )}
        <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-2 right-3 md:left-[23rem] md:justify-end">
          <div className="flex rounded-md bg-paper">
            <button type="button" onClick={() => earth.current?.showEarth()} className={`${quietButton} rounded-r-none`}>Whole Earth</button>
            <button type="button" onClick={() => earth.current?.showCountry()} className={`${quietButton} -ml-px rounded-l-none`}>Bangladesh</button>
          </div>
          <Choices
            label="Ground"
            value={ground}
            options={[
              { value: 'drawn', label: 'Drawn' },
              { value: 'photo', label: 'Photo' },
            ]}
            onChange={chooseGround}
          />
          {([['Past floods', floods, setFloodsOn], ['Power lines', grid, setGridOn]] as const).map(([name, on, set]) => (
            <button
              key={name}
              type="button"
              aria-pressed={on}
              onClick={() => set(!on)}
              className={`${quietButton} ${on ? 'border-accent text-accent' : ''}`}
            >
              {name}
            </button>
          ))}
        </div>
        {floods && (
          <p className="absolute top-26 left-3 z-10 max-w-72 rounded-md bg-paper/95 px-2.5 py-1.5 text-sm text-slate md:top-26 md:right-3 md:left-auto lg:top-15">
            Blue: water stood here in past years, stronger blue for more years. Satellites, 1984 to 2024.
          </p>
        )}
        <section
          aria-label="Place a field"
          className="absolute inset-x-2 bottom-2 z-10 max-h-[46%] space-y-3 overflow-y-auto rounded-md border border-edge bg-paper px-4 py-3.5 shadow-panel md:inset-x-auto md:top-3 md:bottom-auto md:left-3 md:max-h-[calc(100%-1.5rem)] md:w-[21rem]"
        >
          {askKey ? (
            <PhotoKey
              value={key}
              problem={badKey}
              onSave={saveKey}
              onClose={() => {
                setAskKey(false);
                setBadKey(false);
              }}
            />
          ) : (
            panel
          )}
          {note && <p role="status" className="text-sun">{note}</p>}
        </section>
      </div>
      {editing && spec && (
        <FieldDialog
          spec={null}
          start={spec}
          onClose={() => setEditing(false)}
          onSaved={() => {
            usePlatformStore.getState().setViewMode('3d');
            onClose();
          }}
        />
      )}
    </div>,
    document.body,
  );
}
