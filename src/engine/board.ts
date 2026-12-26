import { COLS, ROWS, type Sq } from './types';

export const sq = (row: number, col: number): Sq => row * COLS + col;
export const rowOf = (s: Sq) => Math.floor(s / COLS);
export const colOf = (s: Sq) => s % COLS;
export const inside = (r: number, c: number) => r >= 0 && r < ROWS && c >= 0 && c < COLS;
/** "C7" style names: a letter for the row, a number for the column. */
export const sqName = (s: Sq) => 'ABCDEFGHIJKL'[rowOf(s)]! + (colOf(s) + 1);
export const parseSq = (n: string): Sq => sq('ABCDEFGHIJKL'.indexOf(n[0]!.toUpperCase()), Number(n.slice(1)) - 1);

/** Directions: 0-3 are north, east, south, west; 4-7 are the diagonals. */
export const DIRS: readonly (readonly [number, number])[] = [
  [-1, 0], [0, 1], [1, 0], [0, -1],
  [-1, 1], [1, 1], [1, -1], [-1, -1],
];
export const step = (s: Sq, d: number, n = 1): Sq => {
  const r = rowOf(s) + DIRS[d]![0] * n;
  const c = colOf(s) + DIRS[d]![1] * n;
  return inside(r, c) ? sq(r, c) : -1;
};
export const dirTo = (a: Sq, b: Sq): number =>
  DIRS.findIndex(([dr, dc]) => dr === Math.sign(rowOf(b) - rowOf(a)) && dc === Math.sign(colOf(b) - colOf(a)));
/** Distance when diagonal steps are allowed: the size of the square ring. */
export const ring = (a: Sq, b: Sq) => Math.max(Math.abs(rowOf(a) - rowOf(b)), Math.abs(colOf(a) - colOf(b)));
/** Distance in orthogonal steps. */
export const steps = (a: Sq, b: Sq) => Math.abs(rowOf(a) - rowOf(b)) + Math.abs(colOf(a) - colOf(b));
export const area = (center: Sq, side: number): Sq[] => {
  const k = (side - 1) / 2;
  const out: Sq[] = [];
  for (let r = rowOf(center) - k; r <= rowOf(center) + k; r++)
    for (let c = colOf(center) - k; c <= colOf(center) + k; c++) if (inside(r, c)) out.push(sq(r, c));
  return out;
};
export const isEdge = (s: Sq) => rowOf(s) === 0 || colOf(s) === 0 || rowOf(s) === ROWS - 1 || colOf(s) === COLS - 1;

export interface Arena {
  name: string;
  /** Permanent walls. */
  pillars: ReadonlySet<Sq>;
}
const arena = (name: string, squares: string): Arena => ({ name, pillars: new Set(squares.split(' ').map(parseSq)) });

/** Home base of each faction: red, green, blue, yellow. */
export const BASES: readonly Sq[] = ['B2', 'B9', 'K2', 'K9'].map(parseSq);
/** Where the gatecrashers land. */
export const CRASH_SITE: readonly Sq[] = ['F5', 'G6'].map(parseSq);

export const ARENAS: readonly Arena[] = [
  arena('Pinwheel', 'C5 D5 I6 J6 F2 F3 G9 G8 E8 H3'),
  arena('Four Rooms', 'E3 E4 E7 E8 H3 H4 H7 H8 C6 J5'),
  arena('Stepping Stones', 'D3 D8 I3 I8 F5 G6 B5 K6 F9 G2'),
];
