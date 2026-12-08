import type { Fingering, Instrument } from '../instruments/types';
import { assignFingers } from '../instruments/fingers';

const FRETS = 5;

interface Props {
  name: string;
  /** Caption to show instead of the name (e.g. the same chord in Do Re Mi). */
  label?: string;
  instrument: Instrument;
  large?: boolean;
  /** Shape to draw instead of the instrument's usual one. */
  fingering?: Fingering | null;
  /** Makes the diagram a button (e.g. "show me how to play this"). */
  onOpen?: () => void;
}

/** Fretboard diagram for any instrument: dots carry finger numbers (1 index … 4 pinky). */
export function ChordDiagram({ name, label, instrument, large, onOpen, fingering }: Props) {
  const f = fingering !== undefined ? fingering : instrument.voicing(name);
  const strings = instrument.stringNames.length;
  const w = 20 + (strings - 1) * 14 + 20;
  const h = 132;
  const x = (s: number) => 20 + s * 14;
  const top = 34;
  const gap = 16;
  const cls = `diagram ${large ? 'large' : ''}`;

  const body = !f ? (
    <div className="diagram-missing">No shape found</div>
  ) : (() => {
    const fingers = f.fingers ?? assignFingers(f.frets) ?? f.frets.map(() => null);
    const fretted = f.frets.filter((n): n is number => n !== null && n > 0);
    const maxFret = Math.max(0, ...fretted);
    const base = maxFret > FRETS ? Math.min(...fretted) : 1;
    const y = (fret: number) => top + (fret - base + 0.5) * gap;
    const barre = fingers.map((g, s) => (g === 1 ? s : -1)).filter((s) => s >= 0);
    const hasBarre = barre.length > 1;

    return (
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label ?? name} chord diagram`}>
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
        {hasBarre && (
          <g>
            <rect x={x(barre[0]) - 6.5} y={y(f.frets[barre[0]]!) - 6.5} width={x(barre[barre.length - 1]) - x(barre[0]) + 13} height={13} rx={6.5} className="dot" />
            <text x={(x(barre[0]) + x(barre[barre.length - 1])) / 2} y={y(f.frets[barre[0]]!) + 3.5} textAnchor="middle" className="finger">1</text>
          </g>
        )}
        {f.frets.map((n, s) =>
          n === null ? (
            <text key={'m' + s} x={x(s)} y={top - 10} textAnchor="middle" className="marker">×</text>
          ) : n === 0 ? (
            <circle key={'o' + s} cx={x(s)} cy={top - 14} r={4} className="open" />
          ) : hasBarre && fingers[s] === 1 ? null : (
            <g key={'d' + s}>
              <circle cx={x(s)} cy={y(n)} r={6.5} className="dot" />
              {fingers[s] && <text x={x(s)} y={y(n) + 3.5} textAnchor="middle" className="finger">{fingers[s]}</text>}
            </g>
          ),
        )}
      </svg>
    );
  })();

  const content = (
    <>
      <figcaption>{label ?? name}</figcaption>
      {body}
    </>
  );
  return onOpen ? (
    <button className={`${cls} diagram-btn`} onClick={onOpen} aria-label={`How to play ${label ?? name}`}>
      {content}
    </button>
  ) : (
    <figure className={cls}>{content}</figure>
  );
}
