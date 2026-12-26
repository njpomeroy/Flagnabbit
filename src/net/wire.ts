/** Ways for two copies of the page to talk. All of them just pass short messages around. */
import { inClaude } from './where';
export interface Hello { turn: string; seats: number[] }
export interface Wire {
  send(msg: Hello, to?: string): void;
  close(): void;
}
export interface WireEvents {
  message(msg: Hello, from: string): void;
  join(peer: string): void;
  leave(peer: string): void;
  trouble(text: string): void;
}

/** Tabs of the same browser. Costs nothing and needs no network. */
export function tabWire(room: string, on: WireEvents): Wire {
  const me = Math.random().toString(36).slice(2);
  const ch = new BroadcastChannel('flagnabbit:' + room);
  const known = new Set<string>();
  const meet = (id: string) => { if (!known.has(id)) { known.add(id); on.join(id); } };
  let shut = false;
  const post = (kind: string, to?: string, msg?: Hello) => { if (!shut) ch.postMessage({ kind, from: me, to, msg }); };
  ch.onmessage = ({ data }) => {
    if (shut) return;
    if (data.to && data.to !== me) return;
    if (data.kind === 'bye') { if (known.delete(data.from)) on.leave(data.from); return; }
    const isNew = !known.has(data.from);
    meet(data.from);
    if (data.kind === 'hi' && isNew) post('hi', data.from);
    if (data.kind === 'msg') on.message(data.msg, data.from);
  };
  const bye = () => post('bye');
  addEventListener('pagehide', bye);
  queueMicrotask(() => post('hi'));
  return {
    send: (msg, to) => post('msg', to, msg),
    close: () => { bye(); shut = true; removeEventListener('pagehide', bye); ch.close(); },
  };
}

/**
 * Browser to browser, with no game server. Public Nostr relays introduce the
 * players to each other; the game itself then goes directly between them.
 */
export function peerWire(room: string, on: WireEvents): Wire {
  let shut = false;
  let leave = () => {};
  let send: Wire['send'] = () => {};
  // For testing: ?relay=ws://localhost:1234
  const relay = new URLSearchParams(location.search).getAll('relay');
  void import('trystero').then(({ joinRoom }) => {
    if (shut) return;
    const r = joinRoom({
      appId: 'flagnabbit-1',
      password: room,
      ...(relay.length ? { relayConfig: { urls: relay } } : {}),
    }, room);
    const act = r.makeAction<string>('turn');
    act.onMessage((data, ctx) => {
      try { on.message(JSON.parse(data) as Hello, ctx.peerId); } catch { /* not ours */ }
    });
    r.onPeerJoin(({ peerId }) => on.join(peerId));
    r.onPeerLeave(({ peerId }) => on.leave(peerId));
    r.onError((e) => { if (e.code === 'relay-failed') on.trouble('Can’t reach the matchmaking servers. Check your connection, or play by link.'); });
    send = (msg, to) => { void act.send(JSON.stringify(msg), to ? { target: to } : undefined).catch(() => {}); };
    leave = () => { void r.leave(); };
  }).catch(() => on.trouble('Live play did not start. You can still play by link.'));
  return { send: (m, to) => send(m, to), close: () => { shut = true; leave(); } };
}

export const canGoLive = () => typeof RTCPeerConnection !== 'undefined' && !inClaude();
