// Room-code + token generators. Unambiguous alphabet (no O/0, I/1) — drunk people
// type room codes on phones. (SERVER_PHONE_SPEC §3.2)
import { randomInt, randomUUID } from "node:crypto";
import { LIMITS } from "../src/shared/protocol.js";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeRoomCode() {
  let s = "";
  for (let i = 0; i < LIMITS.ROOM_CODE_LEN; i++) {
    s += ALPHABET[randomInt(ALPHABET.length)];
  }
  return s;
}

export function makeToken() {
  return randomUUID();
}
