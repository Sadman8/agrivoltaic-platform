import { formatDay, formatDayShort, PLANTING_DATES, yearlyDay } from '../data/growthModel';

const nameOf = (monthDay: string) => formatDay(yearlyDay(monthDay, 2026));

/** Picks the day of the year a crop is planted. Empty text means the best day at this place. */
export function PlantingSelect(props: {
  label: string;
  value: string;
  best: string;
  onChange: (monthDay: string) => void;
  className: string;
}) {
  const { label, value, best, onChange, className } = props;
  const days = !value || PLANTING_DATES.includes(value) ? PLANTING_DATES : [value, ...PLANTING_DATES];
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      <option value="">Best day ({formatDayShort(yearlyDay(best, 2026))})</option>
      {days.map((d) => (
        <option key={d} value={d}>
          {nameOf(d)}
        </option>
      ))}
    </select>
  );
}
