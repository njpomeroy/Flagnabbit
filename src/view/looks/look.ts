/** What an art style has to provide. A style draws all the heroes; the game does not care how. */
import type * as T from 'three';

export type Mood = 'open' | 'shut' | 'dizzy';
export interface Figure {
  /** Feet at y = 0, facing +z, in whatever size is handy. The game scales it to `tall`. */
  node: T.Object3D;
  tall: number;
  eyes?(mood: Mood): void;
  /** Set by figures that face the camera in their own way. */
  flat?: boolean;
  /** For figures that react to the camera. `face` is where the hero looks, `az` and `el` where the camera is. */
  tick?(t: number, dt: number, view: { face: number; az: number; el: number }): void;
}
export interface Look { id: string; name: string; about: string; make(hero: string, color: string): Figure }

/** Heroes who are bigger than the others. */
export const SIZE: Record<string, number> = { 'The Gatecrasher': 1.22, 'Plus One': 1.06, Clinker: 1.03, Burl: 1.03, Bit: 0.96 };
