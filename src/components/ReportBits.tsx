import type { ReactNode } from 'react';

/** `long` lets it run on over two sheets of paper. */
export function Block({ title, note, long, children }: { title: string; note?: ReactNode; long?: boolean; children: ReactNode }) {
  return (
    <section className={long ? '' : 'report-block'}>
      <h3 className="text-base font-semibold">{title}</h3>
      {note && <p className="max-w-[42rem] text-slate">{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

export function Table({ head, rows }: { head: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return (
    <div className="overflow-x-auto max-sm:pb-3">
      <table className="w-full">
        <thead className="text-sm text-slate">
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={`py-1 align-bottom font-normal ${i ? 'pl-3 text-right' : 'text-left'}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map(({ key, cells }) => (
            <tr key={key} className="border-t border-line">
              {cells.map((cell, i) =>
                i ? (
                  <td key={head[i]} className="py-1.5 pl-3 text-right">{cell}</td>
                ) : (
                  <th key={head[i]} scope="row" className="py-1.5 text-left font-medium">{cell}</th>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
