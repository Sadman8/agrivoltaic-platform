import { HEIGHT_SOURCE } from '../data/houseHeights';
import { usePlatformStore, wantsRealPlace } from '../store/usePlatformStore';

const MAP_LINKS = [
  ['OpenStreetMap', 'https://www.openstreetmap.org/copyright'],
  ['OpenMapTiles', 'https://www.openmaptiles.org/'],
  ['OpenFreeMap', 'https://openfreemap.org/'],
] as const;

/** Where the real map comes from. The makers ask to be named wherever it is shown. */
export function MapCredit({ heights = false }: { heights?: boolean }) {
  const link = (name: string, url: string) => (
    <a key={url} href={url} target="_blank" rel="noreferrer" className="underline">
      {name}
    </a>
  );
  return (
    <>
      Map © {MAP_LINKS.map(([name, url], i) => [i ? ', ' : '', link(name, url)])}
      {heights && <>. Heights: {link('Google', HEIGHT_SOURCE.url)}, estimated</>}
    </>
  );
}

/** Swaps the made-up countryside for the real houses, roads and water. */
export function PlaceSwitch() {
  const around = usePlatformStore((s) => s.layout.site.around);
  const state = usePlatformStore((s) => s.surroundings);
  const wanted = usePlatformStore((s) => wantsRealPlace(s, s.layout.site.id));
  const { setRealPlace, loadSurroundings } = usePlatformStore.getState();
  return (
    <div className="mt-2 border-t border-line pt-2">
      <label className="flex cursor-pointer items-center justify-between gap-2.5 py-1">
        Real surroundings
        <input
          type="checkbox"
          checked={wanted}
          onChange={() => setRealPlace(!wanted)}
          className="switch"
        />
      </label>
      <div role="status" className="text-xs text-slate">
        {!wanted ? (
          'The land around the field is made up.'
        ) : around ? (
          <>
            <p>
              {around.houses.length.toLocaleString('en')} real houses within 1 km. Their height is a
              rough guess and their look is made up. Asks OpenFreeMap for the map around the field.
            </p>
            {around.inField > 0 && (
              <p className="mt-1 text-sun">
                {around.inField === 1 ? '1 house stands' : `${around.inField} houses stand`} where this
                field is, so {around.inField === 1 ? 'it is' : 'they are'} left out.
              </p>
            )}
          </>
        ) : state === 'failed' ? (
          <p>
            <span className="text-alert">The real map did not arrive, so the land is made up.</span>{' '}
            <button type="button" onClick={() => void loadSurroundings()} className="font-medium text-accent underline">
              Try again
            </button>
          </p>
        ) : (
          'Getting the real map'
        )}
      </div>
    </div>
  );
}

/** Names the makers of the map in a corner of the view, as they ask. */
export function PlaceCredit() {
  const around = usePlatformStore((s) => s.layout.site.around);
  const flat = usePlatformStore((s) => s.viewMode === '2d');
  if (!around) return null;
  return (
    <p
      className={`pointer-events-none absolute right-1 max-w-[70%] rounded bg-paper/80 px-1.5 text-right text-[0.6875rem] leading-4 text-slate ${
        flat ? 'bottom-7' : 'bottom-16 md:bottom-1'
      } [&_a]:pointer-events-auto`}
    >
      <MapCredit heights={around.guessed > 0} />
    </p>
  );
}
