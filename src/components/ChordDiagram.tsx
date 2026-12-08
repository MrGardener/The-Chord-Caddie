import type { Instrument } from '../instruments/types';

const FRETS = 5;

/** Generic fretboard diagram: any instrument with strings and a fingering. */
export function ChordDiagram({ name, instrument }: { name: string; instrument: Instrument }) {
  const f = instrument.voicing(name);
  const strings = instrument.stringNames.length;
  const w = 20 + (strings - 1) * 14 + 20;
  const h = 132;
  const x = (s: number) => 20 + s * 14;
  const top = 34;
  const gap = 16;

  if (!f) {
    return (
      <figure className="diagram">
        <figcaption>{name}</figcaption>
        <div className="diagram-missing">No diagram</div>
      </figure>
    );
  }

  const fretted = f.frets.filter((n): n is number => n !== null && n > 0);
  const maxFret = Math.max(0, ...fretted);
  const base = maxFret > FRETS ? Math.min(...fretted) : 1;
  const y = (fret: number) => top + (fret - base + 0.5) * gap;

  return (
    <figure className="diagram">
      <figcaption>{name}</figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${name} chord diagram`}>
        {base === 1 ? (
          <rect x={x(0)} y={top - 4} width={x(strings - 1) - x(0)} height={4} className="nut" />
        ) : (
          <text x={x(0) - 6} y={top + gap * 0.5 + 4} textAnchor="end" className="fret-label">{base}</text>
        )}
        {Array.from({ length: FRETS + 1 }, (_, i) => (
          <line key={'f' + i} x1={x(0)} x2={x(strings - 1)} y1={top + i * gap} y2={top + i * gap} className="fret" />
        ))}
        {Array.from({ length: strings }, (_, s) =>
          instrument.doubled ? (
            // a pair of strings (one course)
            [-1.6, 1.6].map((d) => <line key={`s${s}${d}`} x1={x(s) + d} x2={x(s) + d} y1={top} y2={top + FRETS * gap} className="string" />)
          ) : (
            <line key={'s' + s} x1={x(s)} x2={x(s)} y1={top} y2={top + FRETS * gap} className="string" />
          ),
        )}
        {instrument.stringNames.map((n, s) => (
          <text key={'n' + s} x={x(s)} y={top + FRETS * gap + 13} textAnchor="middle" className="string-name">{n}</text>
        ))}
        {f.barre !== undefined && (() => {
          const covered = f.frets.map((n, i) => (n === f.barre ? i : -1)).filter((i) => i >= 0);
          return covered.length > 1 ? (
            <rect x={x(covered[0]) - 6} y={y(f.barre) - 6} width={x(covered[covered.length - 1]) - x(covered[0]) + 12} height={12} rx={6} className="dot" />
          ) : null;
        })()}
        {f.frets.map((n, s) =>
          n === null ? (
            <text key={'m' + s} x={x(s)} y={top - 10} textAnchor="middle" className="marker">×</text>
          ) : n === 0 ? (
            <circle key={'o' + s} cx={x(s)} cy={top - 14} r={4} className="open" />
          ) : (
            <circle key={'d' + s} cx={x(s)} cy={y(n)} r={5.5} className="dot" />
          ),
        )}
      </svg>
    </figure>
  );
}
