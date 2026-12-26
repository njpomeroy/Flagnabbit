/**
 * Plays the built page in real browsers. Run `npm run build` first.
 *   npm run e2e            every scenario
 *   npm run e2e mail live  only the named ones
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { WebSocketServer } from 'ws';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const page = readFileSync(new URL('../dist/index.html', import.meta.url));
const shots = new URL('../shots/', import.meta.url).pathname;
mkdirSync(shots, { recursive: true });

const web = createServer((_, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(page); });
await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${web.address().port}/`;

/** The smallest Nostr relay that can introduce two browsers to each other. */
const relay = new WebSocketServer({ port: 0, host: '127.0.0.1' });
const subs = new Map();
relay.on('connection', (ws) => {
  subs.set(ws, new Map());
  ws.on('close', () => subs.delete(ws));
  ws.on('message', (raw) => {
    const [kind, ...rest] = JSON.parse(raw);
    if (kind === 'REQ') { subs.get(ws).set(rest[0], rest.slice(1)); ws.send(JSON.stringify(['EOSE', rest[0]])); }
    if (kind === 'CLOSE') subs.get(ws).delete(rest[0]);
    if (kind === 'EVENT') {
      const ev = rest[0];
      ws.send(JSON.stringify(['OK', ev.id, true, '']));
      for (const [peer, list] of subs) for (const [id, filters] of list) {
        const match = filters.some((f) => (!f.kinds || f.kinds.includes(ev.kind)) && Object.entries(f).every(([k, v]) => !k.startsWith('#') || ev.tags.some((t) => t[0] === k.slice(1) && v.includes(t[1]))));
        if (match) peer.send(JSON.stringify(['EVENT', id, ev]));
      }
    }
  });
});
await new Promise((ok) => (relay.address() ? ok() : relay.once('listening', ok)));
const relayUrl = `ws://127.0.0.1:${relay.address().port}`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
const errors = [];
const pages = [];
async function open(ctx, name, hash = '', query = '') {
  const p = await ctx.newPage();
  pages.push({ name, page: p });
  p.setDefaultTimeout(20_000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  await p.goto(`${url}?debug&quality=low${query}${hash}`);
  await p.waitForFunction('window.stage', null, { polling: 100 });
  // Several 3D pages share one processor here, so draw one frame in twelve and act fast.
  await p.evaluate(() => {
    let n = 0;
    const draw = stage.renderer.render.bind(stage.renderer);
    stage.renderer.render = (...a) => { if (n++ % 12 === 0) draw(...a); };
    stage.clock.speed = 40;
  });
  return p;
}
const context = () => browser.newContext({ viewport: { width: 800, height: 600 } });
const check = (ok, what) => { if (!ok) throw new Error(what); };
const button = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' });

async function setUp(p, goal, hero) {
  await button(p, 'Do it for me').click();
  await p.locator('.two .chip', { hasText: goal }).first().click();
  await p.locator('.two .chip', { hasText: hero }).click();
  await button(p, 'Send them in').click();
}
async function newGame(p, who, names = {}) {
  await button(p, 'Play with friends').click();
  for (const [team, kind] of Object.entries(who)) await p.getByLabel(`Who plays ${team}`).selectOption(kind);
  for (const [team, name] of Object.entries(names)) await p.getByLabel(`Name for ${team}`).fill(name);
  await button(p, 'Deal the cards').click();
}
const code = (p) => p.locator('details textarea').inputValue({ timeout: 5000 });
const state = (p) => p.evaluate(() => ({ round: director.state?.round, turn: director.state?.turn, winner: director.state?.winner, n: director.shown, busy: director.busy, pending: director.pending, file: director.session?.file.actions.length }));
const settled = (p, n) => p.waitForFunction((k) => director.state && !director.busy && !director.held && director.pending === 0 && director.shown >= k, n ?? 0, { timeout: 25_000, polling: 100 });

const runs = {
  /** Two people who never have the page open at the same time. */
  async mail() {
    const [A, B] = [await context(), await context()];
    const a = await open(A, 'mail A');
    await newGame(a, { Cinders: 'me', Mossbacks: 'friend', Tinkers: 'none', Jolts: 'none' }, { Cinders: 'Ann', Mossbacks: 'Ben' });
    await setUp(a, 'Mossbacks', 'Stoke');
    await a.getByRole('heading', { name: 'Invite the others' }).waitFor();
    const mail = await a.locator('a[href^="mailto:"]').getAttribute('href');
    const link = decodeURIComponent(mail).match(/https?:\S+/)[0];
    check(link.startsWith(url.slice(0, -1)), 'the mail has a link to this page');

    const b = await open(B, 'mail B', new URL(link).hash);
    await button(b, 'Ben, Mossbacks').click();
    await setUp(b, 'Cinders', 'Burl');
    await b.getByRole('heading', { name: 'Send the turn to Ann' }).waitFor();
    const back = await code(b);

    await a.getByRole('button', { name: 'Close' }).click();
    await a.evaluate((t) => { location.hash = 'turn=' + t; }, back);
    await settled(a);
    check((await state(a)).turn === 0, 'Ann goes first');
    await a.locator('.keys button').first().focus();
    await a.keyboard.press('Enter');
    await settled(a, 1);
    await button(a, 'Undo').click();
    await settled(a, 0);
    check((await state(a)).file === 0, 'undo takes the move back');
    await a.locator('.keys button').first().focus();
    await a.keyboard.press('Enter');
    await settled(a, 1);
    await a.getByRole('button', { name: /^End turn/ }).click();
    await a.getByRole('heading', { name: 'Send the turn to Ben' }).waitFor();
    const second = await code(a);

    // Ben closed the page in the meantime and pastes the whole mail.
    await b.close();
    const b2 = await open(B, 'mail B again');
    await button(b2, 'Open a turn').click();
    await b2.getByLabel('Link, code or message').fill(`Hi Ben, your turn!\n${second}\n-- Ann`);
    await button(b2, 'Open').click();
    await b2.getByRole('heading', { name: 'While you were away' }).waitFor();
    await b2.screenshot({ path: shots + 'mail-recap.png' });
    await button(b2, 'Watch it').click();
    await settled(b2, 2);
    check((await state(b2)).turn === 1, 'it is Ben’s turn');
    await b2.getByRole('button', { name: /^End turn/ }).waitFor();
    // Opening an old turn must not undo anything.
    await b2.evaluate((t) => { location.hash = 'turn=' + t; }, back);
    await b2.getByText('You already have a newer copy').waitFor();
    check((await state(b2)).n === 2, 'an old turn changes nothing');
    await b2.evaluate(() => { location.hash = 'turn=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'; });
    await b2.getByText(/incomplete|different version/).waitFor();
  },

  /** Two browsers talking directly, introduced by a relay. */
  async live() {
    const [A, B] = [await context(), await context()];
    const q = `&relay=${encodeURIComponent(relayUrl)}`;
    const a = await open(A, 'live A', '', q);
    await newGame(a, { Cinders: 'me', Mossbacks: 'friend', Tinkers: 'bot', Jolts: 'none' }, { Cinders: 'Ann', Mossbacks: 'Ben' });
    await setUp(a, 'Mossbacks', 'Stoke');
    await a.getByRole('button', { name: 'Close' }).click();
    await button(a, 'Turn on live play').click();
    const room = await a.locator('.code').innerText();
    const b = await open(B, 'live B', '', q);
    await button(b, 'Join with a code').click();
    await b.getByLabel('Game code').fill(room.toLowerCase());
    await button(b, 'Join').click();
    await b.getByRole('button', { name: 'Ben, Mossbacks' }).click({ timeout: 40_000 });
    await setUp(b, 'Cinders', 'Burl');
    // Joining with a code keeps both pages connected, so Ann's page starts by itself.
    await a.waitForFunction(() => director.session.started, null, { timeout: 40_000, polling: 100 });
    await settled(a);
    await a.locator('.keys button').first().focus();
    await a.keyboard.press('Enter');
    await settled(b, 1);
    await a.getByRole('button', { name: /^End turn/ }).click();
    await settled(b, 2);
    check((await state(b)).turn === 1, 'Ben sees that it is his turn');
    await b.getByRole('button', { name: /^End turn/ }).click();
    await a.waitForFunction(() => director.state.round === 2 && director.state.turn === 0 && !director.busy, null, { timeout: 25_000, polling: 100 });
    const [x, y] = await Promise.all([a, b].map((p) => p.evaluate(() => director.session.token)));
    check(x === y, 'both pages hold the same game');
    check((await a.locator('.roster em').allInnerTexts()).includes('live'), 'Ann sees that Ben is here');
  },

  /** Two people passing one device around. */
  async pass() {
    const a = await open(await context(), 'pass');
    await newGame(a, { Cinders: 'me', Mossbacks: 'me', Tinkers: 'none', Jolts: 'none' }, { Cinders: 'Ann', Mossbacks: 'Ben' });
    await button(a, 'I’m Ann').click();
    await setUp(a, 'Mossbacks', 'Stoke');
    check(await a.locator('.deal').count() === 0, 'Ben’s cards stay hidden until he takes the device');
    await button(a, 'I’m Ben').click();
    await setUp(a, 'Cinders', 'Burl');
    await button(a, 'I’m Ann').click();
    await a.getByRole('button', { name: /^End turn/ }).click();
    await a.getByRole('heading', { name: 'Pass it to Ben' }).waitFor();
    await button(a, 'I’m Ben').click();
    check((await state(a)).turn === 1, 'it is Ben’s turn');
  },

  /** One person against three computers, to the end. The computer also plays our side. */
  async solo() {
    const a = await open(await context(), 'solo');
    await button(a, 'Play the computer').click();
    await setUp(a, 'Tinkers', 'Clinker');
    await settled(a);
    // Use every kind of control at least once before handing over.
    await a.locator('.card').first().waitFor();
    await a.getByRole('button', { name: 'What happened' }).click();
    await a.locator('.log li').first().waitFor();
    await a.getByRole('button', { name: 'What happened' }).click();
    await a.getByRole('button', { name: 'How to play' }).click();
    await a.getByRole('button', { name: 'Close' }).click();
    await a.getByRole('button', { name: 'Menu' }).click();
    await button(a, 'Computer plays You').click();
    await a.waitForFunction(() => director.pending > 3);
    for (let i = 0; i < 200 && !(await a.locator('.ending').count()); i++) {
      await a.evaluate(() => { stage.clock.speed = 400; if (director.busy) stage.clock.rush = true; });
      await a.waitForTimeout(150);
    }
    await a.locator('.ending h1').waitFor();
    check((await state(a)).winner !== -1, 'the game ended');
    await a.screenshot({ path: shots + 'solo-end.png' });
    // The game is still there after a reload.
    await a.reload();
    await a.getByText('Finished').waitFor();
  },
};

const wanted = process.argv.slice(2).filter((n) => runs[n]);
const list = wanted.length ? wanted : Object.keys(runs);
const results = await Promise.all(list.map(async (n) => {
  const t = Date.now();
  try { await runs[n](); return `ok    ${n} (${((Date.now() - t) / 1000).toFixed(0)}s)`; } catch (e) {
    let i = 0;
    for (const p of pages.filter((x) => x.name.startsWith(n))) await p.page.screenshot({ path: `${shots}fail-${n}-${i++}.png`, timeout: 6000 }).catch(() => {});
    return `FAIL  ${n}: ${e.message.slice(0, 700)}`;
  }
}));
console.log(results.join('\n'));
if (errors.length) console.log('Page errors:\n' + [...new Set(errors)].map((e) => e.slice(0, 400)).join('\n'));
await browser.close();
relay.close();
web.close();
process.exit(results.some((r) => r.startsWith('FAIL')) || errors.length ? 1 : 0);
