import { useEffect } from 'react';
import { WEATHER_SOURCE } from '../data/realWeather';
import { usePlatformStore } from '../store/usePlatformStore';

/** Swaps the made-up weather for measured weather of past years. */
export function WeatherSwitch() {
  const climate = usePlatformStore((s) => s.layout.site.climate);
  const weather = usePlatformStore((s) => s.weather);
  const setRealWeather = usePlatformStore((s) => s.setRealWeather);
  const wanted = usePlatformStore((s) => !!s.settings[s.layout.site.id]?.realWeather);
  const loading = weather === 'loading';

  // The box was ticked before, but the weather is gone or the field has moved.
  useEffect(() => {
    if (wanted && !climate && usePlatformStore.getState().weather === 'idle') void setRealWeather(true);
  }, [wanted, climate, setRealWeather]);

  return (
    <div className="mt-2 border-t border-line pt-2">
      <label className="flex cursor-pointer items-center justify-between gap-2.5 py-1">
        Real past weather
        <input
          type="checkbox"
          checked={!!climate || loading}
          disabled={loading}
          onChange={() => void setRealWeather(!climate)}
          className="switch"
        />
      </label>
      <p role="status" className="text-xs text-slate">
        {loading ? (
          'Getting the weather'
        ) : climate ? (
          <>
            Average of {climate.years}. Weather data by{' '}
            <a href={WEATHER_SOURCE.url} target="_blank" rel="noreferrer" className="underline">
              {WEATHER_SOURCE.name}
            </a>
          </>
        ) : weather === 'failed' ? (
          <span className="text-alert">
            The weather did not arrive. Check your internet connection and tick the box again.
          </span>
        ) : (
          `Sends this field's place, rounded to about 1 km, to ${WEATHER_SOURCE.name}.`
        )}
      </p>
    </div>
  );
}
