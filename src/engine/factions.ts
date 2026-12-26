import type { Faction } from './types';

/** Play order is list order. The fifth team is the uninvited one. */
export const FACTIONS: readonly Faction[] = [
  {
    name: 'Cinders', color: '#F2452E', perk: 'Basic strikes do 2 damage',
    powers: 2, gadgets: 1, hp: 6, move: 2, fist: 2, carry: 2, heroes: ['Stoke', 'Auntie Ash', 'Clinker'],
  },
  {
    name: 'Mossbacks', color: '#2FB457', perk: 'Start with 7 hit points',
    powers: 2, gadgets: 1, hp: 7, move: 2, fist: 1, carry: 2, heroes: ['Burl', 'Dollop', 'Fenwick'],
  },
  {
    name: 'Tinkers', color: '#2F7DF6', perk: 'Carry as much as they like',
    powers: 1, gadgets: 2, hp: 6, move: 2, fist: 1, carry: 99, heroes: ['Professor Oops', 'Flask', 'Bit'],
  },
  {
    name: 'Jolts', color: '#FFC51F', perk: 'Move 3, minus 1 per gadget carried',
    powers: 3, gadgets: 0, hp: 6, move: 3, fist: 1, carry: 2, heroes: ['Zip', 'Tizzy', 'Volta'],
  },
  {
    name: 'Gatecrashers', color: '#FF8A1F', perk: 'Not invited',
    powers: 3, gadgets: 0, hp: 8, move: 2, fist: 2, carry: 2, heroes: ['The Gatecrasher', 'Plus One'],
  },
];
export const CRASHERS = 4;
