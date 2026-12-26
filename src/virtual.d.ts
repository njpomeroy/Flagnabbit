declare module 'virtual:deck' {
  export const cards: import('./deck/schema').Card[];
  export const icons: Record<string, string>;
}
