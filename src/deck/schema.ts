/**
 * Turns the hand-written deck file (deck.yaml) into the shape the engine uses,
 * and reports problems by card name and field. No engine code lives here.
 */

export const DAMAGE_TYPES = ['hard', 'sharp', 'energy', 'mental', 'stun'] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export const AIMS = ['touch', 'line', 'throw', 'around-me', 'anyone', 'ally', 'open-square'] as const;
export type Aim = (typeof AIMS)[number];

export const COSTS = ['strike', 'move'] as const;
export type Cost = (typeof COSTS)[number];

export const WHENS = ['targeted', 'hurt', 'dying', 'dead', 'miss'] as const;
export type When = (typeof WHENS)[number];
export const REACTIONS = ['dodge', 'strike-back', 'survive', 'explode', 'hit-anyway', 'rage'] as const;
export type ReactionDo = (typeof REACTIONS)[number];
/** Which reactions make sense at which moment. */
export const REACTION_PAIRS: Record<When, ReactionDo[]> = {
  targeted: ['dodge'],
  hurt: ['strike-back', 'rage'],
  dying: ['survive'],
  dead: ['explode'],
  miss: ['hit-anyway'],
};

export interface Strike {
  cost: Cost;
  aim: Aim;
  range: number;
  /** Side of the square area hit, in squares. 1 = one target. */
  area: number;
  type: DamageType;
  /** Lowest die roll that hits. 1 = automatic. */
  toHit: number;
  /** [lowest, highest] damage. Same number twice = fixed damage. */
  damage: [number, number];
  push: number;
  pull: boolean;
  stun: boolean;
  bleed: number;
  weaken: number;
  steal: boolean;
  swap: boolean;
  turncoat: boolean;
  chain: number;
  toss: boolean;
  dash: boolean;
  recoil: number;
  wander: boolean;
  throughWalls: boolean;
  heal: number;
  refresh: boolean;
  wall: number;
  fog: number;
  trap: number;
  lasts: number;
  teleport: boolean;
  goHome: boolean;
}

export interface Passive {
  move: number;
  hp: number;
  toHit: number;
  damage: number;
  touchDamage: number;
  damageTimes: number;
  strikes: number;
  dodge: number;
  rangedDodge: number;
  reach: number;
  regen: number;
  thorns: number;
  allyArmor: number;
  flagMove: number;
  flagDodge: number;
  extraPowers: number;
  diagonal: boolean;
  walkThroughWalls: boolean;
  jumpOver: boolean;
  anchored: boolean;
  freePickup: boolean;
  armor: Partial<Record<DamageType, number>>;
  immune: DamageType[];
  absorb: DamageType[];
  reflect: DamageType[];
}

export interface Reaction {
  when: When;
  do: ReactionDo;
  amount: number;
  area: number;
  type: DamageType;
  once: boolean;
}

export interface Card {
  id: string;
  name: string;
  kind: 'power' | 'gadget';
  icon: string;
  secret: boolean;
  rules: string;
  copies: number;
  /** Times it can be used per game. 0 = no limit. */
  uses: number;
  strike?: Strike;
  passive?: Partial<Passive>;
  reaction?: Reaction;
}

export interface DeckResult {
  cards: Card[];
  errors: string[];
}

type Raw = Record<string, unknown>;

const CARD_FIELDS = ['name', 'id', 'kind', 'icon', 'secret', 'rules', 'copies', 'uses', 'strike', 'passive', 'reaction'];

const STRIKE_NUMBERS: Record<string, keyof Strike> = {
  push: 'push', bleed: 'bleed', weaken: 'weaken', chain: 'chain', recoil: 'recoil',
  heal: 'heal', wall: 'wall', fog: 'fog', trap: 'trap', lasts: 'lasts',
};
const STRIKE_FLAGS: Record<string, keyof Strike> = {
  pull: 'pull', stun: 'stun', steal: 'steal', swap: 'swap', turncoat: 'turncoat', toss: 'toss',
  dash: 'dash', wander: 'wander', 'through-walls': 'throughWalls', refresh: 'refresh',
  teleport: 'teleport', 'go-home': 'goHome',
};
const PASSIVE_NUMBERS: Record<string, keyof Passive> = {
  move: 'move', hp: 'hp', 'to-hit': 'toHit', damage: 'damage', 'touch-damage': 'touchDamage',
  'damage-times': 'damageTimes', strikes: 'strikes', dodge: 'dodge', 'ranged-dodge': 'rangedDodge',
  reach: 'reach', regen: 'regen', thorns: 'thorns', 'ally-armor': 'allyArmor',
  'flag-move': 'flagMove', 'flag-dodge': 'flagDodge', 'extra-powers': 'extraPowers',
};
const PASSIVE_FLAGS: Record<string, keyof Passive> = {
  diagonal: 'diagonal', 'walk-through-walls': 'walkThroughWalls', 'jump-over': 'jumpOver',
  anchored: 'anchored', 'free-pickup': 'freePickup',
};
const PASSIVE_LISTS = ['immune', 'absorb', 'reflect'] as const;

export const STRIKE_FIELDS = ['cost', 'aim', 'range', 'area', 'type', 'to-hit', 'damage', ...Object.keys(STRIKE_NUMBERS), ...Object.keys(STRIKE_FLAGS)];
export const PASSIVE_FIELDS = [...Object.keys(PASSIVE_NUMBERS), ...Object.keys(PASSIVE_FLAGS), ...PASSIVE_LISTS, 'armor'];
export const REACTION_FIELDS = ['when', 'do', 'amount', 'area', 'type', 'once'];

export const slug = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Closest allowed word, for "did you mean" hints. */
function closest(word: string, options: readonly string[]): string | null {
  let best: string | null = null;
  let bestD = 3;
  for (const o of options) {
    const d = distance(word.toLowerCase(), o);
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return row[b.length]!;
}

export function parseDeck(raw: unknown, knownIcons?: ReadonlySet<string>): DeckResult {
  const errors: string[] = [];
  const cards: Card[] = [];
  const list = isObj(raw) ? raw.cards : raw;
  if (!Array.isArray(list)) {
    return { cards, errors: ['The deck needs a "cards:" list. Each card starts with "- name: ...".'] };
  }
  const seen = new Map<string, string>();

  list.forEach((r, i) => {
    const label = isObj(r) && typeof r.name === 'string' && r.name.trim() ? `"${r.name}"` : `Card ${i + 1}`;
    const say = (field: string, msg: string) => errors.push(`${label}, field "${field}": ${msg}`);
    if (!isObj(r)) { errors.push(`${label}: expected fields such as name and kind.`); return; }

    const unknown = (obj: Raw, allowed: readonly string[], prefix: string) => {
      for (const k of Object.keys(obj)) {
        if (allowed.includes(k)) continue;
        const c = closest(k, allowed);
        say(prefix + k, `unknown field.${c ? ` Did you mean "${c}"?` : ` Allowed: ${allowed.join(', ')}.`}`);
      }
    };
    const pick = <T extends string>(obj: Raw, k: string, allowed: readonly T[], prefix: string, dflt?: T): T => {
      const v = obj[k];
      if (v === undefined && dflt !== undefined) return dflt;
      if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T;
      const c = typeof v === 'string' ? closest(v, allowed) : null;
      say(prefix + k, v === undefined ? `missing. Use one of: ${allowed.join(', ')}.`
        : `"${String(v)}" is not allowed.${c ? ` Did you mean "${c}"?` : ''} Use one of: ${allowed.join(', ')}.`);
      return dflt ?? allowed[0]!;
    };
    const int = (obj: Raw, k: string, prefix: string, dflt: number, min: number, max: number): number => {
      const v = obj[k];
      if (v === undefined) return dflt;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
        say(prefix + k, `"${String(v)}" should be a whole number from ${min} to ${max}.`);
        return dflt;
      }
      return v;
    };
    const bool = (obj: Raw, k: string, prefix: string): boolean => {
      const v = obj[k];
      if (v === undefined || v === false || v === 'no') return false;
      if (v === true || v === 'yes') return true;
      say(prefix + k, `"${String(v)}" should be yes or no.`);
      return false;
    };
    const odd = (obj: Raw, k: string, prefix: string, dflt: number): number => {
      const v = int(obj, k, prefix, dflt, 1, 15);
      if (v % 2 === 0) { say(prefix + k, `${v} should be an odd number (3 means a 3 by 3 area).`); return dflt; }
      return v;
    };

    unknown(r, CARD_FIELDS, '');
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    if (!name) say('name', 'missing.');
    const id = typeof r.id === 'string' && r.id ? r.id : slug(name);
    if (seen.has(id)) say('name', `another card already uses this name (${seen.get(id)}). Names must be unique.`);
    seen.set(id, label);
    const icon = typeof r.icon === 'string' ? r.icon : '';
    if (!icon) say('icon', 'missing. Pick any name from https://game-icons.net.');
    else if (knownIcons && !knownIcons.has(icon)) say('icon', `"${icon}" is not in the icon set. Pick any name from https://game-icons.net.`);
    const rules = typeof r.rules === 'string' ? r.rules.trim().replace(/\s+/g, ' ') : '';
    if (!rules) say('rules', 'missing. Write what the card does in a sentence or two.');

    const card: Card = {
      id, name, icon, rules,
      kind: pick(r, 'kind', ['power', 'gadget'] as const, ''),
      secret: bool(r, 'secret', ''),
      copies: int(r, 'copies', '', 1, 1, 9),
      uses: int(r, 'uses', '', 0, 0, 9),
    };

    if (r.strike !== undefined) {
      if (!isObj(r.strike)) say('strike', 'expected indented fields such as aim, range, type.');
      else {
        const s = r.strike;
        const P = 'strike.';
        unknown(s, STRIKE_FIELDS, P);
        const aim = pick(s, 'aim', AIMS, P);
        const out: Strike = {
          cost: pick(s, 'cost', COSTS, P, 'strike'),
          aim,
          range: int(s, 'range', P, 1, 1, 15),
          area: odd(s, 'area', P, 1),
          type: pick(s, 'type', DAMAGE_TYPES, P, 'hard'),
          toHit: 1, damage: [0, 0],
          push: 0, pull: false, stun: false, bleed: 0, weaken: 0, steal: false, swap: false, turncoat: false,
          chain: 0, toss: false, dash: false, recoil: 0, wander: false, throughWalls: false, heal: 0, refresh: false,
          wall: 0, fog: 0, trap: 0, lasts: 1, teleport: false, goHome: false,
        };
        const th = s['to-hit'];
        if (th !== undefined && th !== 'auto') {
          const m = /^([2-6])\+?$/.exec(String(th));
          if (m) out.toHit = Number(m[1]);
          else say(P + 'to-hit', `"${String(th)}" should be auto, 2+, 3+, 4+, 5+ or 6+.`);
        }
        const d = s.damage;
        if (d !== undefined) {
          const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(String(d));
          const lo = m ? Number(m[1]) : NaN;
          const hi = m ? Number(m[2] ?? m[1]) : NaN;
          if (!m || hi < lo || hi > 20) say(P + 'damage', `"${String(d)}" should be a number such as 2, or a range such as 1-6.`);
          else if (hi !== lo && hi - lo > 5) say(P + 'damage', `"${String(d)}" is wider than one six-sided die can roll. Use a spread of 6 or less, such as 1-6.`);
          else out.damage = [lo, hi];
        }
        const bag = out as unknown as Record<string, number | boolean>;
        for (const [k, f] of Object.entries(STRIKE_NUMBERS)) bag[f] = int(s, k, P, f === 'lasts' ? 1 : 0, 0, 9);
        for (const [k, f] of Object.entries(STRIKE_FLAGS)) bag[f] = bool(s, k, P);
        if (out.fog && out.fog % 2 === 0) say(P + 'fog', `${out.fog} should be an odd number (3 means a 3 by 3 cloud).`);
        const places = out.wall || out.fog || out.trap || out.teleport;
        if (aim === 'open-square' && !places) say(P + 'aim', 'open-square needs one of: teleport, wall, fog, trap.');
        if (places && aim !== 'open-square') say(P + 'aim', 'teleport, wall, fog and trap need "aim: open-square".');
        if (aim === 'ally' && !(out.heal || out.refresh || out.swap || out.goHome)) say(P + 'aim', 'ally needs one of: heal, refresh, swap, go-home.');
        if (aim === 'around-me' && out.area < 3) say(P + 'area', 'around-me needs an area of 3 or more.');
        card.strike = out;
      }
    }

    if (r.passive !== undefined) {
      if (!isObj(r.passive)) say('passive', 'expected indented fields such as move, hp, armor.');
      else {
        const p = r.passive;
        const P = 'passive.';
        unknown(p, PASSIVE_FIELDS, P);
        const out: Record<string, unknown> = {};
        for (const [k, f] of Object.entries(PASSIVE_NUMBERS)) if (p[k] !== undefined) out[f] = int(p, k, P, 0, -5, 9);
        for (const [k, f] of Object.entries(PASSIVE_FLAGS)) if (bool(p, k, P)) out[f] = true;
        for (const k of PASSIVE_LISTS) {
          if (p[k] === undefined) continue;
          const arr = Array.isArray(p[k]) ? (p[k] as unknown[]) : [p[k]];
          const bad = arr.filter((x) => !(DAMAGE_TYPES as readonly unknown[]).includes(x));
          if (bad.length) say(P + k, `"${bad.join(', ')}" is not a damage type. Use a list such as [energy, mental]. Types: ${DAMAGE_TYPES.join(', ')}.`);
          out[k] = arr.filter((x) => !bad.includes(x));
        }
        if (p.armor !== undefined) {
          const a: Partial<Record<DamageType, number>> = {};
          if (typeof p.armor === 'number') for (const t of DAMAGE_TYPES) a[t] = p.armor;
          else if (isObj(p.armor)) {
            unknown(p.armor, DAMAGE_TYPES, P + 'armor.');
            for (const t of DAMAGE_TYPES) if (p.armor[t] !== undefined) a[t] = int(p.armor, t, P + 'armor.', 0, 0, 9);
          } else say(P + 'armor', 'use one number for every type, or a list such as { hard: 1, sharp: 1 }.');
          out.armor = a;
        }
        card.passive = out as Partial<Passive>;
      }
    }

    if (r.reaction !== undefined) {
      if (!isObj(r.reaction)) say('reaction', 'expected indented fields: when, do.');
      else {
        const x = r.reaction;
        const P = 'reaction.';
        unknown(x, REACTION_FIELDS, P);
        const when = pick(x, 'when', WHENS, P);
        const act = pick(x, 'do', REACTIONS, P);
        if (!REACTION_PAIRS[when].includes(act)) say(P + 'do', `"${act}" does not work with "when: ${when}". Use: ${REACTION_PAIRS[when].join(', ')}.`);
        card.reaction = {
          when, do: act,
          amount: int(x, 'amount', P, 1, 0, 9),
          area: odd(x, 'area', P, 3),
          type: pick(x, 'type', DAMAGE_TYPES, P, 'energy'),
          once: x.once === undefined ? true : bool(x, 'once', P),
        };
      }
    }
    if (!card.strike && !card.passive && !card.reaction) errors.push(`${label}: needs at least one of strike, passive or reaction, or it does nothing.`);
    cards.push(card);
  });
  for (const kind of ['power', 'gadget'] as const) if (!errors.length && !cards.some((c) => c.kind === kind)) errors.push(`The deck needs at least one card with "kind: ${kind}". Every hero is dealt some.`);
  return { cards, errors };
}
