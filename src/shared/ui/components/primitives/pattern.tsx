import { diceFor, type Roll } from "../../../utils/dice";

const SHADES = 7;
const MIDDLE = (SHADES - 1) / 2;
const CONTRAST = 9;
const KNOTS = 17;

const _between = (from: number, to: number, share: number): number =>
  from + (to - from) * share;

const _shadesIn = (roll: Roll, columns: number, rows: number): number[][] => {
  const patch = roll(2, 7);
  const noise = roll(0.15, 0.8);
  const knots = Array.from({ length: KNOTS }, () =>
    Array.from({ length: KNOTS }, () => roll()),
  );
  const cloud = (x: number, y: number): number => {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const along = (row: number): number =>
      _between(knots[row][left], knots[row][left + 1], x - left);
    return _between(along(top), along(top + 1), y - top);
  };
  return Array.from({ length: rows }, (_row, y) =>
    Array.from({ length: columns }, (_column, x) => {
      const value = _between(cloud(x / patch, y / patch), roll(), noise);
      const shade = Math.round((value - 0.5) * CONTRAST + MIDDLE);
      return Math.min(SHADES - 1, Math.max(0, shade));
    }),
  );
};

const _pathsOf = (squares: number[][]): string[] => {
  const paths = Array.from({ length: SHADES }, () => "");
  squares.forEach((row, y) => {
    for (let x = 0, end = 0; x < row.length; x = end) {
      while (row[end] === row[x]) end += 1;
      paths[row[x]] += `M${x} ${y}h${end - x}`;
    }
  });
  return paths;
};

const _coloursFrom = (roll: Roll): string[] => {
  const hue = roll(0, 360);
  const darkHue = roll(170, 360);
  const spread = roll(10, 120);
  const range = roll(0.1, 0.16);
  const chroma = roll(0.045, 0.085);
  return Array.from({ length: SHADES }, (_, shade) => {
    const turn = roll(-0.5, 0.5) * spread;
    return [
      `--light: ${((shade / (SHADES - 1) - 0.5) * range).toFixed(3)}`,
      `--chroma: ${(chroma * roll(0.7, 1.2)).toFixed(3)}`,
      `--hue: ${Math.round(hue + turn)}`,
      `--dark-hue: ${Math.round(darkHue + turn / 3)}`,
    ].join("; ");
  });
};

export const Pattern = ({ seed }: { seed: string }): JSX.Element => {
  const roll = diceFor(seed);
  const colours = _coloursFrom(roll);
  const columns = Math.round(160 / roll(5, 20));
  const rows = Math.ceil((columns * 9) / 16);
  return (
    <svg
      class="degoog-card-pattern"
      viewBox={`0 0 ${columns} ${rows}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {_pathsOf(_shadesIn(roll, columns, rows)).map((path, shade) =>
        path ? <path style={colours[shade]} d={path} /> : null,
      )}
    </svg>
  );
};
