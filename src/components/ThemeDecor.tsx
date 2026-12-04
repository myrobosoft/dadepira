import type { DecorKind } from '../core/types';

/** Decoration drawn behind a slide's content, in the 1920x1080 slide space. Colours come from the theme variables. */
export function ThemeDecor({ kind }: { kind: DecorKind }) {
  const a = 'var(--decor)';
  const svg = (children: React.ReactNode) => (
    <svg className="slide-decor" viewBox="0 0 1920 1080" width={1920} height={1080} aria-hidden="true">{children}</svg>
  );
  switch (kind) {
    case 'none':
      return null;
    case 'left-bar':
      return svg(<><rect x={0} y={0} width={34} height={1080} fill={a} /><rect x={34} y={0} width={6} height={1080} fill={a} opacity={0.35} /></>);
    case 'top-bar':
      return svg(<rect x={0} y={0} width={1920} height={22} fill={a} />);
    case 'top-line':
      return svg(<><rect x={0} y={0} width={1920} height={10} fill={a} /><rect x={0} y={10} width={1920} height={2} fill={a} opacity={0.35} /><rect x={120} y={10} width={220} height={22} fill={a} /></>);
    case 'bottom-bar':
      return svg(<><rect x={0} y={1034} width={1920} height={46} fill={a} /><rect x={0} y={1024} width={1920} height={6} fill={a} opacity={0.4} /></>);
    case 'facets':
      return svg(<><polygon points="0,0 560,0 0,760" fill={a} opacity={0.14} /><polygon points="0,1080 0,380 700,1080" fill={a} opacity={0.22} /><polygon points="0,0 300,0 0,420" fill={a} opacity={0.45} /><polygon points="0,1080 0,860 240,1080" fill={a} opacity={0.7} /></>);
    case 'frame':
      return svg(<><rect x={44} y={44} width={1832} height={992} fill="none" stroke={a} strokeWidth={4} /><rect x={62} y={62} width={1796} height={956} fill="none" stroke={a} strokeWidth={1.5} opacity={0.55} /></>);
    case 'double-border':
      return svg(<><rect x={50} y={50} width={1820} height={980} fill="none" stroke={a} strokeWidth={6} /><rect x={70} y={70} width={1780} height={940} fill="none" stroke={a} strokeWidth={2} /></>);
    case 'matte':
      return svg(<rect x={60} y={50} width={1800} height={980} fill="var(--surface)" stroke="var(--border)" strokeWidth={2} />);
    case 'diagonal':
      return svg(<><polygon points="0,1080 0,720 360,1080" fill={a} /><polygon points="0,1080 0,900 180,1080" fill="#fff" opacity={0.22} /><polygon points="1920,0 1920,230 1690,0" fill={a} opacity={0.85} /></>);
    case 'accent-tick':
      return svg(<rect x={120} y={46} width={110} height={12} fill={a} />);
    case 'grid':
      return <div className="slide-decor decor-grid" aria-hidden="true" />;
    case 'wisp':
      return <div className="slide-decor decor-wisp" aria-hidden="true" />;
    case 'blobs':
      return <div className="slide-decor decor-blobs" aria-hidden="true" />;
  }
}
