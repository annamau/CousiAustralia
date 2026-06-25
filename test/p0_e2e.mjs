import WebSocket from "ws";
import { msg, parse, C2S, S2C, ROLE } from "../src/shared/protocol.js";

const URL = "ws://127.0.0.1:8080/ws";
const wait = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗ FAIL:", m); } };

// A tiny client helper
function client() {
  const ws = new WebSocket(URL);
  const inbox = [];
  ws.on("message", (r) => { const m = parse(r.toString()); if (m) inbox.push(m); });
  const send = (t, d) => ws.send(msg(t, d));
  const next = async (type, timeout = 2000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const i = inbox.findIndex(m => m.t === type);
      if (i >= 0) return inbox.splice(i, 1)[0];
      await wait(20);
    }
    return null;
  };
  const until = async (type, pred, timeout = 2000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      let i;
      while ((i = inbox.findIndex(m => m.t === type)) >= 0) {
        const m = inbox.splice(i, 1)[0];
        if (pred(m)) return m;
      }
      await wait(20);
    }
    return null;
  };
  const open = () => new Promise(r => ws.on("open", r));
  return { ws, send, next, until, open, inbox };
}

console.log("\n=== P0 E2E: lifecycle over real sockets ===\n");

// 1. TV connects
const tv = client(); await tv.open();
tv.send(C2S.HELLO, { role: ROLE.TV });
const tvWelcome = await tv.next(S2C.WELCOME);
ok(tvWelcome && tvWelcome.d.role === ROLE.TV, "TV gets WELCOME with role tv");
ok(tvWelcome && /^[A-Z0-9]{4}$/.test(tvWelcome.d.roomCode), "TV gets a 4-char room code: " + tvWelcome?.d.roomCode);
const CODE = tvWelcome.d.roomCode;
const tvLobby = await tv.next(S2C.TV);
ok(tvLobby && tvLobby.d.scene === "lobby" && tvLobby.d.data.qr?.startsWith("data:image"), "TV gets lobby scene with a QR data-url");

// 2. Phone HELLO → WELCOME (not joined) → JOIN → WELCOME (you) + roster
const p1 = client(); await p1.open();
p1.send(C2S.HELLO, { role: ROLE.PLAYER });
const w1 = await p1.next(S2C.WELCOME);
ok(w1 && w1.d.you === null && w1.d.token, "phone HELLO → WELCOME with token, you=null (must JOIN)");
const TOKEN = w1.d.token;

p1.send(C2S.JOIN, { name: "Javi", roomCode: CODE });
const w2 = await p1.next(S2C.WELCOME);
ok(w2 && w2.d.you && w2.d.you.name === "Javi", "phone JOIN → WELCOME with you=Javi");
ok(w2.d.you.color && /^#/.test(w2.d.you.color), "Javi has a stable color: " + w2?.d.you.color);
const JAVI_ID = w2.d.you.id;
const JAVI_TOKEN = w2.d.token;

// TV should see the roster update (drain to the latest roster containing Javi)
const rosterAfterJoin = await tv.until(S2C.ROSTER, m => m.d.players.some(p => p.name === "Javi"));
ok(rosterAfterJoin, "TV roster now includes Javi");

// 3. heartbeat ack
p1.send(C2S.HEARTBEAT, {});
const ack = await p1.next(S2C.HEARTBEAT_ACK);
ok(ack && typeof ack.d.t === "number", "phone HEARTBEAT → HEARTBEAT_ACK");

// 4. second player + name collision + room_full not triggered
const p2 = client(); await p2.open();
p2.send(C2S.HELLO, { role: ROLE.PLAYER }); await p2.next(S2C.WELCOME);
p2.send(C2S.JOIN, { name: "javi", roomCode: CODE }); // case-insensitive collision
const e1 = await p2.next(S2C.ERROR);
ok(e1 && e1.d.code === "name_taken", "duplicate name (case-insensitive) → ERROR name_taken");
p2.send(C2S.JOIN, { name: "Marta", roomCode: "ZZZZ" });
const e2 = await p2.next(S2C.ERROR);
ok(e2 && e2.d.code === "bad_room", "wrong room code → ERROR bad_room");
p2.send(C2S.JOIN, { name: "Marta", roomCode: CODE });
const w3 = await p2.next(S2C.WELCOME);
ok(w3 && w3.d.you.name === "Marta", "Marta joins ok");

// 5. host sets Pablo
tv.send(C2S.HOST, { action: "set_pablo", payload: { playerId: JAVI_ID } });
const rosterPablo = await tv.until(S2C.ROSTER, m => m.d.players.find(p => p.id === JAVI_ID)?.isPablo === true);
ok(rosterPablo, "host set_pablo → Javi.isPablo true");

// 6. RECONNECT: Javi's socket dies, new socket RESUMEs same slot (id/color/score/Pablo)
p1.ws.close();
await wait(300);
const p1b = client(); await p1b.open();
p1b.send(C2S.HELLO, { role: ROLE.PLAYER, token: JAVI_TOKEN }); // HELLO with token → RESUME
const wR = await p1b.next(S2C.WELCOME);
ok(wR && wR.d.you && wR.d.you.id === JAVI_ID, "RESUME → SAME slot id (" + JAVI_ID + ")");
ok(wR.d.you.isPablo === true, "RESUME preserves Pablo flag");
ok(wR.d.you.color === w2.d.you.color, "RESUME preserves color");
ok(wR.d.you.name === "Javi", "RESUME preserves name (no re-type)");

// 7. bad token → bad_token error
const p3 = client(); await p3.open();
p3.send(C2S.RESUME, { token: "not-a-real-token" });
const eBad = await p3.next(S2C.ERROR);
ok(eBad && eBad.d.code === "bad_token", "unknown token → ERROR bad_token");

console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===\n`);
process.exit(fail ? 1 : 0);
