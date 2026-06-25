// Tiny local view-state — NOT authoritative. (SERVER_PHONE_SPEC §11 / file tree)
export const store = {
  you: null, // your roster entry
  roster: { players: [], hostId: null },
  phase: null,
  game: null,
};
