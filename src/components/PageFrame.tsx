import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePlatformStore, type Page } from '../store/usePlatformStore';
import { Choices, mainButton } from './Readings';
import { usePage } from './usePage';

const NEIGHBOURS = [
  { value: 'control', label: 'Control' },
  { value: 'pests', label: 'Pests' },
  { value: 'water', label: 'Water' },
  { value: 'power', label: 'Own power' },
  { value: 'work', label: 'Work list' },
  { value: 'report', label: 'Reports' },
  { value: 'offer', label: 'Offer' },
  { value: 'customers', label: 'Customers' },
] as const satisfies readonly { value: Page; label: string }[];

/** A page over the whole app, with a bar to go to the pages next to it. */
export function PageFrame(props: {
  page: (typeof NEIGHBOURS)[number]['value'];
  /** Name of the browser tab, and of a PDF made from it. */
  title: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const openTool = usePlatformStore((s) => s.openTool);
  const closer = usePage(props.title, props.onClose);
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="page-title"
      className={`fixed inset-0 z-50 overflow-y-auto bg-paper text-ink ${props.className ?? ''}`}
    >
      <div className="page-bar sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-3 py-2 sm:px-6">
        <div className="min-w-0 max-w-full overflow-x-auto">
          <Choices label="Page" value={props.page} options={NEIGHBOURS} onChange={openTool} className="w-max" />
        </div>
        <button ref={closer} type="button" onClick={props.onClose} className={mainButton}>
          <span className="sm:hidden">Back</span>
          <span className="hidden sm:inline">Back to the field</span>
        </button>
      </div>
      {props.children}
    </div>,
    document.body,
  );
}

/** A few big numbers in a row. */
export function Figures({ list }: { list: [label: string, value: string, note?: string][] }) {
  return (
    <dl className="report-block grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
      {list.map(([label, value, note]) => (
        <div key={label} className="bg-raise px-3 py-2.5">
          <dt className="text-sm text-slate">{label}</dt>
          <dd className="font-mono text-xl">{value}</dd>
          {note && <dd className="text-sm text-slate">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Says that no real machine is connected. */
export const TestMode = ({ children }: { children: ReactNode }) => (
  <p className="max-w-[46rem] rounded-md border border-sun/50 bg-sun/10 px-3 py-2">
    <strong className="font-semibold text-sun">Test mode.</strong> {children}
  </p>
);

export function Section(props: { title: string; note?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`min-w-0 rounded-md border border-line bg-raise p-4 ${props.className ?? ''}`}>
      <h2 className="text-base font-semibold">{props.title}</h2>
      {props.note && <p className="mt-0.5 text-sm text-slate">{props.note}</p>}
      <div className="mt-3 space-y-3">{props.children}</div>
    </section>
  );
}
