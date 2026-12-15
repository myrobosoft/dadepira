import type { ReactNode } from 'react';

const P: Record<string, ReactNode> = {
  database: (
    <>
      <ellipse cx="12" cy="5.5" rx="8" ry="3" />
      <path d="M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
      <path d="M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
    </>
  ),
  relations: (
    <>
      <circle cx="6" cy="12" r="2.6" />
      <circle cx="18" cy="6" r="2.6" />
      <circle cx="18" cy="18" r="2.6" />
      <path d="M8.3 10.8l7.4-3.6M8.3 13.2l7.4 3.6" />
    </>
  ),
  query: <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />,
  dashboard: (
    <>
      <rect x="3.5" y="3.5" width="7" height="8" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" />
      <rect x="3.5" y="14.5" width="7" height="6" rx="1.5" />
    </>
  ),
  present: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  upload: <path d="M12 16V4M7 9l5-5 5 5M4.5 20h15" />,
  download: <path d="M12 4v12M7 11l5 5 5-5M4.5 20h15" />,
  plus: <path d="M12 5v14M5 12h14" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3" />,
  play: <path d="M7 4.8v14.4l12-7.2z" fill="currentColor" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronUp: <path d="M6 15l6-6 6 6" />,
  chevronRight: <path d="M9 6l6 6-6 6" />,
  table: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M3 15h18M9 4v16" />
    </>
  ),
  save: (
    <>
      <path d="M5 4h11l4 4v12H5z" />
      <path d="M8 4v5h7V4M8 20v-6h8v6" />
    </>
  ),
  folder: <path d="M3 6.5A1.5 1.5 0 014.5 5H9l2 2.5h8.5A1.5 1.5 0 0121 9v9.5a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 18.5z" />,
  palette: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v18a9 9 0 000-18z" fill="currentColor" stroke="none" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3.2 3 3.2 15 0 18M12 3c-3.2 3-3.2 15 0 18" />
    </>
  ),
  sparkle: <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 012-2h9" />
    </>
  ),
  filter: <path d="M4 5h16l-6 8v6l-4-2v-4z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.2-4.2" />
    </>
  ),
  layers: (
    <>
      <path d="M12 3l9 5-9 5-9-5z" />
      <path d="M3 13l9 5 9-5" />
    </>
  ),
  reset: <path d="M4 12a8 8 0 113 6.3M4 12V6M4 12h6" />,
  alert: (
    <>
      <path d="M12 4l9 16H3z" />
      <path d="M12 10v4M12 17.4v.1" />
    </>
  ),
  link: <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />,
  rowPlus: (
    <>
      <rect x="3" y="4" width="18" height="6" rx="1.5" />
      <path d="M12 14v6M9 17h6" />
    </>
  ),
  file: (
    <>
      <path d="M6 3h8l5 5v13H6z" />
      <path d="M14 3v5h5" />
    </>
  ),
  sheet: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M3 14h18M9 4v16M15 4v16" />
      <path d="M11 11.5l2 2M13 11.5l-2 2" strokeWidth="1.4" />
    </>
  ),
  app: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M10.5 18h3M9.5 7.5h5M9.5 10.5h5M9.5 13.5h3" />
    </>
  ),
  form: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8l1.5 1.5L12 7M14 8.5h3M8 13.5l1.5 1.5L12 12.5M14 14h3" />
    </>
  ),
  chevronLeft: <path d="M15 6l-6 6 6 6" />,
  sortAsc: <path d="M12 19V6M7 11l5-5 5 5" />,
  sortDesc: <path d="M12 5v13M7 13l5 5 5-5" />,
  moon: <path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" />,
  chartColumn: <path d="M5 20V11M12 20V5M19 20v-7M3.5 20h17" />,
  flask: <path d="M9 3h6M10 3v6.5L4.5 19a1.5 1.5 0 001.3 2.2h12.4a1.5 1.5 0 001.3-2.2L14 9.5V3M7.5 15h9" />,
  chartBar: <path d="M4 5h9M4 12h15M4 19h6M4 3v18" />,
  chartLine: <path d="M3.5 18l5-6 4 3 7-9M3.5 20.5h17" />,
  chartArea: (
    <>
      <path d="M3.5 18l5-6 4 3 7-9v12.5h-16z" fill="currentColor" fillOpacity="0.18" />
      <path d="M3.5 18l5-6 4 3 7-9" />
    </>
  ),
  chartPie: (
    <>
      <path d="M12 3v9h9" />
      <path d="M20.5 15A9 9 0 1112 3" />
    </>
  ),
  chartScatter: (
    <>
      <circle cx="7" cy="16" r="1.4" />
      <circle cx="11" cy="9" r="1.4" />
      <circle cx="16" cy="14" r="1.4" />
      <circle cx="19" cy="6.5" r="1.4" />
      <path d="M3.5 3.5v17h17" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17h.01" />
    </>
  ),
  expand: <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />,
  chartHistogram: <path d="M4 20V13h3.5v7M9 20V6h3.5v14M14 20V10h3.5v10M3 20.5h18" />,
  chartFunnel: <path d="M4 5h16l-4.5 6v6l-3 2v-8z" />,
  chartTreemap: (
    <>
      <rect x="3.5" y="4" width="10" height="16" rx="1" />
      <rect x="13.5" y="4" width="7" height="8" rx="1" />
      <rect x="13.5" y="12" width="7" height="8" rx="1" />
    </>
  ),
  chartHeatmap: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1" />
      <rect x="13" y="4" width="7" height="7" rx="1" opacity=".45" />
      <rect x="4" y="13" width="7" height="7" rx="1" opacity=".45" />
      <rect x="13" y="13" width="7" height="7" rx="1" />
    </>
  ),
  chartGauge: (
    <>
      <path d="M4 17a8 8 0 0116 0" />
      <path d="M12 17l4-5" />
    </>
  ),
  note: <path d="M5 4h14v12l-4 4H5zM15 20v-4h4M8.5 9h7M8.5 12.5h4" />,
  pivot: <path d="M3.5 5.5h17v13h-17zM3.5 10h17M9 5.5v13" />,
  kpi: <path d="M5 8l3-2v12M13 7.5a3 3 0 016 0c0 3-6 4-6 10.5h6" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="2.6" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>
  ),
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={`icon${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {P[name]}
    </svg>
  );
}
