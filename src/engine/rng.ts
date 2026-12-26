/** Small integer hash. The same seed and count always give the same number, on every device. */
export function hash(seed: number, n: number): number {
  let x = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}
export const pickInt = (seed: number, n: number, max: number) => Math.floor((hash(seed, n) / 0x100000000) * max);

export function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = pickInt(seed, i, i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
