# Flagnabbit

A 3D capture-the-flag brawl for 2 to 4 players. Play live, or one turn at a time by email, in the same game. The whole thing builds to one static HTML file: no server, no accounts.

## Play

| You want to | Do this |
| --- | --- |
| Try it alone | **Play the computer** |
| Just watch | **Watch the computers play**, or start a new game with every team set to "Computer". Pause it, step through it, or change the speed. Pick a hero to read their cards. |
| Play by email | **Play with friends**, set the others to "A friend elsewhere", take your turn, then **Email** the link. The link is the game. |
| Play live | Turn on **live play** in the same game and give the others the six-letter code. Turns then arrive by themselves. |
| Share one device | Set several teams to "On this device" and pass it around. |
| Cover for someone | Menu, then **Play for …**. They can take over again later. |
| Change how the heroes look | **Change the look**, on the title or in the menu. It only changes your own screen. |

Live and email mix freely. If somebody drops out of a live game, send them the link and carry on.

Moving the camera:

| | Phone or tablet | Mouse |
| --- | --- | --- |
| Move the board | Drag with one finger | Drag |
| Zoom | Pinch | Scroll |
| Turn | Twist two fingers | Drag with the right button |
| Tilt | Slide two fingers up or down | Drag with the right button |
| Go close, or see everything | Double tap the floor | Double click the floor |
| See what lies in a square | Tap it | Click it |

The buttons on the screen do the same things. When you are close, a small map shows where you are; tap it to go somewhere else.

Keys: `1` `2` `3` pick a hero, `Tab` walks through the squares you can choose, arrows move the board, `[` `]` turn it, `+` `-` zoom, `0` shows the whole board, `U` undo, `Esc` cancel. While watching: `Space` pauses, `N` goes to the next card, roll or move.

## Write your own deck

Every power and gadget is in [`src/deck/deck.yaml`](src/deck/deck.yaml). The cards in there now are **test data**. The top of that file has a blank template and explains every field.

```sh
npm install
npm run check-deck   # names the card and field of any mistake
npm run dev          # play it while you edit
npm run build        # makes dist/index.html
```

A card is a few lines, and the game does exactly what the fields say:

```yaml
- name: Hot Take
  kind: power
  icon: fire-breath
  rules: Breathe fire in a straight line, 4 squares. 2 energy damage on 3+.
  strike:
    aim: line
    range: 4
    type: energy
    to-hit: 3+
    damage: 2
```

Working with an AI? Give it `deck.yaml` and ask for cards. The file explains itself, and `npm run check-deck` tells it what to fix. An effect that no field covers needs a new field in `src/deck/schema.ts` and its behavior in `src/engine/`.

Games remember which deck they started with. Finish or restart them when you change the deck.

## Put it online

`dist/index.html` is the entire site. Any static host works.

For GitHub Pages: Settings, Pages, Source: **GitHub Actions**. From then on every push to `main` is checked and published by [`pages.yml`](.github/workflows/pages.yml). Pages sites are public even when the repository is private, and private repositories need a paid plan for Pages.

## The rules it plays

The in-game **How to play** has all of them. They follow the "Online Edition" basic rules written for the original play-by-email campaign:

- 1d6. A basic strike hits on 4+ for 1 hard damage. Damage is hard, sharp, energy or mental; stun does no damage.
- 6 hit points, 2 squares of movement, one move and one strike in either order.
- Teams differ. Red strikes for 2. Green has 7 hit points. Blue carries any number of things. Yellow moves 3, minus 1 per gadget.
- No diagonal moves, and no slipping between two barriers that touch at a corner.
- Being rammed into a barrier hurts. Being rammed into a hero does not. Nobody can be knocked off the board.
- You can leave the board yourself. The hero is gone for good; flags and gadgets stay.
- Picking up, giving or taking costs the strike. Dropping is free.
- Red, green, blue, yellow. Win with your own flag and your secret flag both on your base.
- First kill, first death, biggest strike and most cards used are named at the end.

The board is 10 by 12, and an uninvited fifth team can turn up halfway through.

## Trust

There is no referee. Dice come from a seed inside the game, and face-down cards and secret picks are inside the link. The page keeps them hidden, but a determined player could decode the link. Play with people you trust.

Live play connects browsers directly. Public [Nostr](https://nostr.com) relays introduce them to each other through [Trystero](https://github.com/dmotz/trystero). Some strict office networks block that; the email link always works.

## How it is built

| Folder | What is in it |
| --- | --- |
| `src/deck` | The deck and its checker |
| `src/engine` | Rules, computer player, and the turn-link format. No graphics, fully tested |
| `src/net` | Saved games, merging copies of a game, live play |
| `src/view` | The 3D board, heroes, effects and sound (Three.js), all made in code |
| `src/view/looks` | The art styles for the heroes, one file each. Copy one to start another, and add it to `index.ts` |
| `src/ui` | Everything around the board (Preact) |

```sh
npm test             # rules, deck, links, saved games, and full computer games
npm run e2e          # plays the built page in real browsers (needs Playwright)
```

Slow computer? Add `?quality=low` to the address.

## Credits

Card pictures: [game-icons.net](https://game-icons.net) by Lorc, Delapouite and contributors, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), recolored. Lettering: Bowlby One and Barlow Semi Condensed, SIL Open Font License.
