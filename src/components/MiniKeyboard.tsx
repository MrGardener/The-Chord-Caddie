// A small piano keyboard that marks chord notes, the sung note and a voice range.
const BLACK = new Set([1, 3, 6, 8, 10]);
const isBlack = (m: number) => BLACK.has(((m % 12) + 12) % 12);

interface Props {
  from: number;
  to: number;
  /** Pitch classes to mark as chord notes (every octave). */
  tones?: number[];
  /** Pitch class of the key's tonic, drawn with a small dot. */
  tonic?: number;
  /** Midi note being sung now. */
  sung?: number | null;
  /** Voice range shaded under the keys. */
  range?: { low: number; high: number } | null;
  label?: string;
}

export function MiniKeyboard({ from, to, tones = [], tonic, sung, range, label }: Props) {
  const W = 14;
  const H = 64;
  const whites: number[] = [];
  for (let m = from; m <= to; m++) if (!isBlack(m)) whites.push(m);
  const x = (m: number) => {
    // Position of a white key by its index; a black key sits on the line between its neighbours.
    if (!isBlack(m)) return whites.indexOf(m) * W;
    return whites.indexOf(m - 1) * W + W - 4.5;
  };
  const cls = (m: number) => {
    const pc = ((m % 12) + 12) % 12;
    const sungNow = sung !== null && sung !== undefined && Math.round(sung) === m;
    const inRange = range && m >= range.low && m <= range.high;
    return `${isBlack(m) ? 'bk' : 'wk'}${tones.includes(pc) ? ' tone' : ''}${inRange ? ' inrange' : ''}${sungNow ? ' sung' : ''}`;
  };
  const keys: number[] = [];
  for (let m = from; m <= to; m++) keys.push(m);
  return (
    <svg className="kb" viewBox={`0 0 ${whites.length * W} ${H}`} role="img" aria-label={label ?? 'Keyboard'} preserveAspectRatio="xMidYMid meet">
      {keys.filter((m) => !isBlack(m)).map((m) => (
        <rect key={m} className={cls(m)} x={x(m)} y={0} width={W - 0.6} height={H} rx={2} data-midi={m} />
      ))}
      {keys.filter(isBlack).map((m) => (
        <rect key={m} className={cls(m)} x={x(m)} y={0} width={9} height={H * 0.6} rx={1.5} data-midi={m} />
      ))}
      {keys.filter((m) => m % 12 === 0).map((m) => (
        <text key={m} x={x(m) + W / 2} y={H - 4} className="kb-c" textAnchor="middle">C{Math.floor(m / 12) - 1}</text>
      ))}
      {tonic !== undefined && keys.filter((m) => m % 12 === tonic).map((m) => (
        <circle key={m} className="kb-tonic" cx={x(m) + (isBlack(m) ? 4.5 : (W - 0.6) / 2)} cy={isBlack(m) ? H * 0.6 - 6 : H - 16} r={2.2} />
      ))}
    </svg>
  );
}
