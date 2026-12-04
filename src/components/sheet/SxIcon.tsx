import type { ReactNode } from 'react';

const P: Record<string, ReactNode> = {
  paste: <><rect x="4" y="3" width="8" height="2.5" rx="1" /><path d="M5 4.2H3.5v9.3h9V4.2H11" /><path d="M6 8h4M6 10.5h4" /></>,
  cut: <><circle cx="4.5" cy="11.5" r="1.8" /><circle cx="11.5" cy="11.5" r="1.8" /><path d="M5.6 10l5.4-7M10.4 10L5 3" /></>,
  copy: <><rect x="5.5" y="5.5" width="8" height="8" rx="1.4" /><path d="M10.5 3.5v-.3a1 1 0 00-1-1h-6a1 1 0 00-1 1v6a1 1 0 001 1h.3" /></>,
  brush: <><path d="M10 2.5l3.5 3.5-5 5-3.5-3.5z" /><path d="M5 8.5c-2 .2-2.5 2-2.5 4 2 0 3.8-.5 4-2.5" /></>,
  undo: <><path d="M5 3L2.5 5.5 5 8" /><path d="M2.8 5.5h6.2a3.5 3.5 0 010 7H6" /></>,
  redo: <><path d="M11 3l2.5 2.5L11 8" /><path d="M13.2 5.5H7a3.5 3.5 0 000 7h3" /></>,
  fill: <><path d="M3 9l5-5.5L12.5 8 7.5 13.5z" /><path d="M13.5 10.5c1 1.4 1.2 2.4 0 3-1.2-.6-1-1.6 0-3z" fill="currentColor" /></>,
  fontcolor: <><path d="M4.5 11.5L8 2.8l3.5 8.7M5.8 8.6h4.4" /></>,
  border: <><rect x="2.5" y="2.5" width="11" height="11" /><path d="M8 2.5v11M2.5 8h11" strokeDasharray="1.5 1.5" /></>,
  borderNone: <><rect x="2.5" y="2.5" width="11" height="11" strokeDasharray="1.5 1.5" /></>,
  left: <path d="M2.5 3.5h11M2.5 6.5h7M2.5 9.5h11M2.5 12.5h7" />,
  center: <path d="M2.5 3.5h11M4.5 6.5h7M2.5 9.5h11M4.5 12.5h7" />,
  right: <path d="M2.5 3.5h11M6.5 6.5h7M2.5 9.5h11M6.5 12.5h7" />,
  wrap: <><path d="M2.5 4h11M2.5 8h8.2a2 2 0 010 4H8.5" /><path d="M9.8 10.6l-1.4 1.4 1.4 1.4" /></>,
  sum: <path d="M12 3.5H4.5l4 4.5-4 4.5H12" />,
  chart: <path d="M2.5 13.5h11M4.5 13V8M8 13V3.5M11.5 13V6" />,
  sort: <><path d="M4.5 13V3M2.6 11l1.9 2 1.9-2" /><path d="M9 4h4l-4 3h4M9.2 13l2-4.5 2 4.5M9.9 11.6h2.2" /></>,
  filter: <path d="M2.5 3h11l-4.2 5v4.5L6.7 14V8z" />,
  find: <><circle cx="7" cy="7" r="4" /><path d="M10 10l3.5 3.5" /></>,
  plusRow: <><rect x="2.5" y="2.5" width="11" height="4" /><path d="M8 9v4M6 11h4" /></>,
  plusCol: <><rect x="2.5" y="2.5" width="4" height="11" /><path d="M11 6v4M9 8h4" /></>,
  delRow: <><rect x="2.5" y="2.5" width="11" height="4" /><path d="M6 11h4" /></>,
  delCol: <><rect x="2.5" y="2.5" width="4" height="11" /><path d="M9 8h4" /></>,
  fx: <><path d="M9 2.5c-2 0-2 1.5-2.2 3.5L6.5 13c-.2 1-.8 1.5-1.8 1.5M4.5 7h5" /><path d="M9.8 9.5l3.4 3.5M13.2 9.5l-3.4 3.5" /></>,
  freeze: <><rect x="2.5" y="2.5" width="11" height="11" /><path d="M2.5 6.5h11M6.5 2.5v11" strokeWidth="2" /></>,
  grid: <><rect x="2.5" y="2.5" width="11" height="11" /><path d="M2.5 6.2h11M2.5 9.8h11M6.2 2.5v11M9.8 2.5v11" /></>,
  dup: <><path d="M3 4h7v7H3z" /><path d="M6 4V2.5h7.5V10H10" /><path d="M5.2 7.5h3M6.7 6v3" /></>,
  eye: <><path d="M1.5 8C3 5 5.3 3.7 8 3.7S13 5 14.5 8c-1.5 3-3.8 4.3-6.5 4.3S3 11 1.5 8z" /><circle cx="8" cy="8" r="2" /></>,
  rtl: <><path d="M13 3.5H8.2a2.7 2.7 0 000 5.4H9M11 3.5v9M9 3.5v9" /><path d="M5 11.5l-2.5 1.5L5 14.5" /></>,
  zoomin: <><circle cx="7" cy="7" r="4" /><path d="M10 10l3.5 3.5M5.2 7h3.6M7 5.2v3.6" /></>,
  zoomout: <><circle cx="7" cy="7" r="4" /><path d="M10 10l3.5 3.5M5.2 7h3.6" /></>,
  csv: <><path d="M4 1.8h5.5l3 3V14H4z" /><path d="M9.5 1.8v3h3" /><path d="M6 8.2h4M6 10.4h4M6 12.2h2.5" /></>,
  upload: <path d="M8 11V2.5M4.8 5.5L8 2.3l3.2 3.2M2.5 13.5h11" />,
  download: <path d="M8 2.5V11M4.8 8L8 11.2 11.2 8M2.5 13.5h11" />,
  table: <><rect x="2.5" y="2.5" width="11" height="11" rx="1" /><path d="M2.5 6.2h11M6.2 2.5v11" /></>,
  dedupe: <><path d="M3 3.5h5.5v5.5H3z" /><path d="M7.5 7h5.5v5.5H7.5z" fill="var(--surface)" /><path d="M9.3 9.7l1.2 1.2 2-2.2" /></>,
  merge: <><rect x="2.5" y="4" width="11" height="8" rx="1" /><path d="M5 8h6M6.6 6.6L5 8l1.6 1.4M9.4 6.6L11 8l-1.6 1.4" /></>,
  note: <><path d="M3 2.5h10v8.5l-3 3H3z" /><path d="M10 14v-3h3M5.5 6h5M5.5 8.5h3" /></>,
  spark: <><path d="M2 11l3-4 3 2.5 3-5 3 3" /><path d="M2 14h12" /></>,
  split: <><path d="M2.5 3h4v10h-4zM9.5 3h4v10h-4z" /><path d="M7 8h2M8.3 6.8L9.5 8 8.3 9.2" /></>,
  print: <><path d="M4.5 6V2.5h7V6" /><rect x="2.5" y="6" width="11" height="5.5" rx="1" /><path d="M4.5 9.5h7v4h-7z" /></>,
  today: <><rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><path d="M2.5 6.7h11M5.5 2v3M10.5 2v3" /><circle cx="8" cy="10" r="1" fill="currentColor" /></>,
  clear: <><path d="M3 11.5l5.5-8.5 4.5 3-5.5 8.5H4.5z" /><path d="M6 14h7.5" /></>,
  newsheet: <><path d="M4 1.8h5.5l3 3V14H4z" /><path d="M8 7v4.5M5.8 9.2h4.4" /></>,
  currency: <path d="M10.8 5.2c-.4-1-1.4-1.6-2.8-1.6-1.6 0-2.8.8-2.8 2.1 0 3 5.8 1.4 5.8 4.4 0 1.3-1.2 2.2-3 2.2-1.5 0-2.6-.7-3-1.8M8 2v12" />,
  percent: <><path d="M12.5 3.5l-9 9" /><circle cx="4.7" cy="4.7" r="1.4" /><circle cx="11.3" cy="11.3" r="1.4" /></>,
  comma: <><path d="M3 8.5h10" strokeWidth="0" /><text x="8" y="11.5" fontSize="11" fontWeight="700" textAnchor="middle" fill="currentColor" stroke="none">,000</text></>,
  decUp: <><text x="1" y="9.5" fontSize="7" fontWeight="700" fill="currentColor" stroke="none">.0</text><path d="M13 5L10 8l3 3M10 8h4" transform="translate(-1 1)" /></>,
  decDown: <><text x="1" y="9.5" fontSize="7" fontWeight="700" fill="currentColor" stroke="none">.00</text><path d="M14 5l3 3-3 3" transform="translate(-4 1)" /></>,
};

export type SxIconName = keyof typeof P;

export function SxIcon({ name, size = 16 }: { name: SxIconName; size?: number }) {
  return (
    <svg className="sx-ico" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}
