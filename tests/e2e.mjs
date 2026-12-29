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

async function lookAtThings(name, viewport, twice) {
  const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
  const a = await open(ctx, name);
  await button(a, 'Play the computer').tap();
  await setUp(a, 'Mossbacks', 'Stoke');
  await settled(a);
  await button(a, 'Skip the tour').tap();
  await a.locator('.roster li').first().locator('button').first().tap();
  await a.waitForFunction(() => stage.selected === 0 && stage.prefer.size > 0, null, { polling: 100 });
  // Lay two gadgets and a flag in a square the hero can reach, one gadget far away, and one under a hero.
  const put = await a.evaluate(() => {
    const s = structuredClone(director.state);
    const taken = (q) => s.heroes.some((h) => h.sq === q) || s.fields.some((f) => f.sq === q);
    const near = [...stage.prefer].find((q) => !taken(q));
    const far = [...Array(120).keys()].find((q) => q > 40 && q < 60 && !taken(q) && !stage.prefer.has(q) && !stage.world.children.some((m) => Math.abs(m.position.x - ((q % 10) - 4.5)) < 0.1 && Math.abs(m.position.z - (Math.floor(q / 10) - 5.5)) < 0.1));
    const g = s.items.filter((i) => i.kind === 'gadget');
    const lay = (i, sq) => { i.holder = -1; i.sq = sq; };
    lay(g[0], near); lay(g[1], near); lay(s.items.find((i) => i.kind === 'flag' && i.team === 1), near);
    lay(g[2], far); lay(g[3], s.heroes[4].sq);
    director.state = s;
    for (const i of s.items) stage.putItem(i);
    director.onChange();
    return { near, far, cards: [g[0].uid, g[1].uid], far1: g[2].uid, under: g[3].uid };
  });
  const still = async () => {
    await button(a, 'See the whole board').tap();
    await a.waitForFunction(() => { const { now, view: v } = stage.rig; return Math.abs(now.dist - v.dist) < 0.02 && now.at.distanceTo(v.at) < 0.02; }, null, { polling: 100 });
    await a.waitForTimeout(700);
  };
  const gear = (uid) => a.evaluate((u) => { const r = stage.items.get(u).prop.root; const v = r.position.clone(); v.y += 0.44 * r.scale.y; v.project(stage.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; }, uid);
  const names = () => a.locator('.found .name').allInnerTexts();
  await still();

  await a.touchscreen.tap(...(await gear(put.cards[0])));
  await a.locator('.found').waitFor();
  check((await names()).length === 3 && (await names()).includes('Mossbacks flag'), `everything in the square is listed: ${await names()}`);
  check((await a.locator('.found .rules').allInnerTexts()).every((x) => x.length > 5), 'each gadget says what it does');
  check((await state(a)).file === 0, 'looking does not play the game');
  await a.waitForTimeout(400);
  await a.screenshot({ path: shots + name + '.png' });
  await button(a, 'Close').tap();
  check(await a.locator('.found').count() === 0, 'the list closes');

  await a.touchscreen.tap(...(await gear(put.far1)));
  await a.locator('.found').waitFor();
  check((await names()).length === 1, 'a square out of reach works too');
  check(await a.locator('.found').getByRole('button', { name: /^Move/ }).count() === 0, 'and offers no way to go there');
  await a.keyboard.press('Escape');
  check(await a.locator('.found').count() === 0, 'Escape closes the list');

  await a.touchscreen.tap(...(await gear(put.under)));
  await a.waitForTimeout(200);
  check(await a.locator('.found').count() === 0, 'under a hero, nothing is listed');

  await a.locator('.roster li').first().locator('button').first().tap();
  await still();
  const spot = await gear(put.cards[0]);
  await a.touchscreen.tap(...spot);
  await a.locator('.found').waitFor();
  // On a phone the list can cover the square, so the button is the way there.
  if (twice) await a.touchscreen.tap(...spot); else await a.locator('.found').getByRole('button', { name: /^Move/ }).tap();
  await settled(a, 1);
  check(await a.evaluate((q) => director.state.heroes[0].sq === q, put.near), 'the hero goes there');
  check(await a.locator('.found').count() === 0, 'the list is gone after the move');
}

const runs = {
  /** Safari can leave pieces of the title behind when they are painted outside its box. */
  async title() {
    const a = await open(await context(), 'title');
    await a.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 760, 820, 1024, 1366, 1920]) {
      await a.setViewportSize({ width, height: 860 });
      const gap = await a.evaluate(() => {
        const h = document.querySelector('.mast h1');
        const text = document.createRange();
        text.selectNodeContents(h);
        const [t, box, stroke] = [text.getBoundingClientRect(), h.getBoundingClientRect(), parseFloat(getComputedStyle(h).webkitTextStrokeWidth) / 2];
        return Math.min(t.left - stroke - box.left, box.right - t.right - stroke);
      });
      check(gap >= 0, `the title fits its box at ${width} pixels wide (${gap.toFixed(1)})`);
      check(await a.evaluate(() => { const m = document.querySelector('main.title'); return m.scrollWidth <= m.clientWidth; }), `no sideways scrolling at ${width} pixels wide`);
    }
  },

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

  /** The board stops the sun, so nothing standing on it throws a shadow on the gears below. */
  async shade() {
    const a = await open(await context(), 'shade');
    await a.waitForFunction(() => stage.board, null, { polling: 100 });
    const lit = await a.evaluate(() => {
      const { scene, board, ray } = stage;
      scene.updateMatrixWorld(true);
      const sun = scene.children.find((o) => o.isDirectionalLight);
      const toSun = sun.position.clone().normalize();
      const casters = board.group.children.filter((o) => o.isMesh && o.castShadow);
      const out = [];
      for (const x of [-3.5, 0, 3.5]) for (const z of [-4, 0, 4]) {
        ray.set(toSun.clone().set(x, -0.6, z), toSun);
        if (!ray.intersectObjects(casters, false).length) out.push(`${x},${z}`);
      }
      return out;
    });
    check(!lit.length, `sunlight passes through the board at ${lit.join(' ')}`);
  },

  /** Fingers on a phone. What you grab stays under your finger. */
  async touch() {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true });
    const a = await open(ctx, 'touch');
    await button(a, 'Play the computer').tap();
    await setUp(a, 'Mossbacks', 'Stoke');
    await settled(a);
    const cdp = await ctx.newCDPSession(a);
    const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: touchPoints.map(([x, y], id) => ({ x, y, id })) });
    /** Moves fingers from one set of places to another. Rests at the end, so nothing keeps gliding. */
    const swipe = async (from, to) => {
      for (let i = 1; i <= from.length; i++) await send('touchStart', ...from.slice(0, i));
      for (let k = 1; k <= 8; k++) await send('touchMove', ...from.map(([x, y], i) => [x + ((to[i][0] - x) * k) / 8, y + ((to[i][1] - y) * k) / 8]));
      await a.waitForTimeout(90);
      await send('touchMove', ...to);
      await send('touchEnd');
    };
    const ground = (x, y) => a.evaluate(([x, y]) => { const p = stage.rig.floor({ x, y }, stage.rig.view); return [p.x, p.z]; }, [x, y]);
    const view = () => a.evaluate(() => ({ dist: stage.rig.view.dist, az: stage.rig.view.az, el: stage.rig.view.el, whole: stage.rig.whole }));
    const calm = () => a.waitForFunction(() => { const { now, view: v } = stage.rig; return Math.abs(now.dist - v.dist) < 0.05 && now.at.distanceTo(v.at) < 0.03 && Math.abs(now.el - v.el) < 0.01 && Math.abs(now.az - v.az) < 0.01; }, null, { polling: 60 });
    const near = (p, q, far, what) => check(Math.hypot(p[0] - q[0], p[1] - q[1]) < far, `${what}: ${p.map((n) => n.toFixed(2))} became ${q.map((n) => n.toFixed(2))}`);

    check(!(await view()).whole, 'a turn on a phone starts close to a hero');
    await button(a, 'See the whole board').tap();
    await calm();
    check((await view()).whole, 'one press shows the whole board');
    for (const [x, y] of [[-4.9, -5.9], [4.9, -5.9], [-4.9, 5.9], [4.9, 5.9]]) {
      const at = await a.evaluate(([x, z]) => { const v = stage.rig.view.at.clone().set(x, 0, z).project(stage.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; }, [x, y]);
      const [top, bottom] = await a.evaluate(() => [document.querySelector('.hud-top').getBoundingClientRect().bottom, document.querySelector('.panel').getBoundingClientRect().top]);
      check(at[0] > 0 && at[0] < 390 && at[1] > top && at[1] < bottom, `corner ${x} ${y} of the board is in the open: ${at.map(Math.round)}`);
    }

    // Two fingers spread: closer, and the middle stays put.
    let was = await view();
    let spot = await ground(195, 330);
    await swipe([[165, 330], [225, 330]], [[95, 330], [295, 330]]);
    let now = await view();
    check(now.dist < was.dist * 0.5 && !now.whole, `spreading two fingers zooms in: ${was.dist.toFixed(1)} to ${now.dist.toFixed(1)}`);
    check(Math.abs(now.az - was.az) < 0.02, 'a plain pinch does not turn the board');
    near(spot, await ground(195, 330), 0.25, 'the middle of a pinch');
    await calm();

    // One finger: the board moves along with it.
    spot = await ground(150, 420);
    await swipe([[150, 420]], [[230, 330]]);
    near(spot, await ground(230, 330), 0.25, 'the square under a finger');
    await calm();
    check((await state(a)).file === 0, 'moving the board does not play the game');

    // Two fingers twist: the board turns with them.
    was = await view();
    await swipe([[130, 330], [260, 330]], [[195, 265], [195, 395]]);
    now = await view();
    check(Math.abs(Math.abs(now.az - was.az) - Math.PI / 2 + 0.17) < 0.25, `twisting two fingers turns the board: ${(now.az - was.az).toFixed(2)}`);
    await calm();

    // Two fingers up or down: tilt.
    was = await view();
    await swipe([[150, 300], [240, 300]], [[150, 390], [240, 390]]);
    now = await view();
    check(now.el > was.el + 0.2 && Math.abs(now.az - was.az) < 0.01, `two fingers together tilt the board: ${was.el.toFixed(2)} to ${now.el.toFixed(2)}`);
    await calm();

    // From straight above, hit points lie in the lower left corner of the square, however the board is turned.
    await a.evaluate(() => { stage.rig.tiltBy(-9); stage.rig.showAll(true); });
    await calm();
    await button(a, 'Look from above').tap();
    for (let turn = 0; turn < 4; turn++) {
      await calm();
      await a.waitForTimeout(150);
      const off = await a.evaluate(() => [...stage.actors.values()].map((h) => {
        const v = h.root.position.clone().project(stage.camera);
        const x = ((v.x + 1) / 2) * innerWidth, y = ((1 - v.y) / 2) * innerHeight, q = stage.rig.square;
        const r = h.tag.querySelector('em').getBoundingClientRect();
        return { left: (r.left - x) / q, bottom: (r.bottom - y) / q, right: (r.right - x) / q, top: (r.top - y) / q };
      }));
      for (const o of off) check(o.left > -0.53 && o.left < -0.4 && o.bottom > 0.4 && o.bottom < 0.56 && o.left + o.right < -0.2 && o.top + o.bottom > 0.2, `the number is in the lower left corner: ${JSON.stringify(o)}`);
      await button(a, 'Turn the board').tap();
    }
    await calm();
    await button(a, 'Look from the side').tap();
    await calm();

    // Double tap on empty floor goes close.
    check((await view()).whole, 'the whole board is still in view');
    const empty = await a.evaluate(() => {
      const s = director.state;
      for (let q = 54; q < 90; q++) {
        if (stage.prefer.has(q) || s.heroes.some((h) => h.sq === q)) continue;
        const v = stage.rig.view.at.clone().set((q % 10) - 4.5, 0, Math.floor(q / 10) - 5.5).project(stage.camera);
        const p = { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
        if (stage.pick(p.x, p.y).hero < 0) return p;
      }
    });
    for (let i = 0; i < 2; i++) await a.touchscreen.tap(empty.x, empty.y);
    await calm();
    check(!(await view()).whole, 'a double tap goes close');

    // A tap on a hero in the team bar finds them, and a tap on a blue square moves them.
    await a.locator('.roster li').first().locator('button').nth(2).tap();
    await calm();
    const me = await a.evaluate(() => { const h = director.state.heroes[2]; const v = stage.actors.get(h.id).root.position.clone().project(stage.camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; });
    check(me[0] > 40 && me[0] < 350 && me[1] > 110 && me[1] < 560, `the team bar brings a hero into view: ${me.map(Math.round)}`);
    const go = await a.evaluate(() => { const [q] = [...stage.prefer]; const v = stage.rig.view.at.clone().set((q % 10) - 4.5, 0, Math.floor(q / 10) - 5.5).project(stage.camera); return { q, x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; });
    await a.touchscreen.tap(go.x, go.y);
    await settled(a, 1);
    check(await a.evaluate((q) => director.state.heroes[2].sq === q, go.q), 'a tap on a blue square moves the hero there');
    await a.screenshot({ path: shots + 'touch.png' });
  },

  /** A tap on a square with things in it lists them all. Going there takes a second tap, or the button. */
  items: () => lookAtThings('items', { width: 390, height: 760 }, false),
  itemsTablet: () => lookAtThings('itemsTablet', { width: 1180, height: 820 }, true),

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
    await button(a, 'Play for me').click();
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

  /** Nobody plays. Watch, pause, step, change the speed, leave, come back, and see the end. */
  async watch() {
    const a = await open(await context(), 'watch');
    await button(a, 'Play with friends').click();
    for (const team of ['Cinders', 'Mossbacks', 'Tinkers', 'Jolts']) await a.getByLabel(`Who plays ${team}`).selectOption('bot');
    await button(a, 'Watch them play').click();
    await a.waitForFunction(() => director.watching && director.shown >= 1, null, { polling: 50 });
    await button(a, 'Pause').click();
    const at = () => a.evaluate(() => ({ n: director.shown, log: director.log.length, speed: stage.clock.speed }));
    const was = await at();
    await a.waitForTimeout(1500);
    const now = await at();
    check(now.speed === 0 && now.n === was.n && now.log === was.log, `a paused game stands still: ${JSON.stringify([was, now])}`);
    const stops = () => a.waitForFunction(() => director.still && director.gate, null, { polling: 50 });
    const seen = { card: 0, roll: 0 };
    await button(a, 'Slow').click();
    for (let i = 0; i < 70 && !(seen.card && seen.roll); i++) {
      await button(a, 'Next').click();
      // A second press cuts the scene short, but still stops at the next thing to look at.
      if (await a.evaluate(() => !director.gate)) await a.evaluate(() => director.next());
      await stops();
      if (await a.locator('.cardshow .rules').count()) seen.card++;
      if (await a.locator('.dice.hit, .dice.miss').count()) seen.roll++;
    }
    check(seen.card && seen.roll, `stepping stops at cards and rolls: ${JSON.stringify(seen)}`);
    await a.screenshot({ path: shots + 'watch-step.png' });
    // Things on the board can be looked at while the game is paused, even over a card or a roll.
    await a.evaluate(() => {
      const s = structuredClone(director.state);
      const i = s.items.find((x) => x.kind === 'gadget');
      i.holder = -1;
      i.sq = [...Array(120).keys()].find((q) => !s.heroes.some((h) => h.sq === q) && !s.items.some((x) => x.sq === q));
      director.state = s;
      director.onChange();
      window.lies = i.sq;
    });
    await a.waitForTimeout(100);
    await a.evaluate(() => stage.hooks.tap(window.lies, -1));
    await a.locator('.found .rules').waitFor();
    check(await a.evaluate(() => director.still), 'looking does not start the game again');
    await button(a, 'Close').click();
    check(await a.locator('.found').count() === 0, 'the list closes');
    // Every hand is open to a spectator, and closes again.
    await a.locator('.roster li').nth(1).locator('button').first().click();
    await a.locator('.card').first().waitFor();
    check(await a.locator('.face.back').count() === 0, 'no card is face down');
    check(await a.locator('.card.can').count() === 0, 'a spectator can use nothing');
    await button(a, 'Close').click();
    // Leave in the middle of a scene and come back: same place, and the list does not give the end away.
    await button(a, 'Fast').click();
    await button(a, 'Play').click();
    const { n } = await at();
    await a.waitForFunction((k) => director.shown > k + 2, n, { polling: 50 });
    await a.getByRole('button', { name: 'Menu' }).click();
    await button(a, 'Back to the title').click();
    check((await at()).speed === 40, 'other games keep their own speed');
    await a.getByText('Computers only, keep watching').click();
    await a.waitForFunction((k) => director.watching && director.shown > k + 2, n, { polling: 50 });
    check(await button(a, 'Fast').getAttribute('aria-pressed') === 'true', 'the speed is remembered');
    await a.getByRole('button', { name: 'Menu' }).click();
    await button(a, 'Skip to the end').click();
    await a.locator('.ending h1').waitFor({ timeout: 60_000 });
    check((await at()).n === (await state(a)).file, 'every action was shown');
    await button(a, 'Play again').click();
    await a.waitForFunction(() => director.watching && director.shown >= 1 && director.shown < 60, null, { polling: 50 });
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
