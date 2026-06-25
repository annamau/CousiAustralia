// Juice constants — the single source, mirrored from the juice-spec APPENDIX.
// (TV_ENGINE_SPEC §14) Do not redesign; these are normative.
export const DRUMROLL_MIN_SEC = 2.0; // drumroll floor, non-skippable
export const REVEAL_HOLD_SEC = 1.5; // hold after every reveal slam
export const PORTAL_SEC = 7.0; // home-base interstitial
export const WIPE_SEC = 0.5; // black theme-swap wipe floor
export const MAX_STATIC_SEC = 3.0; // no frame static longer than this

export const SHAKE_MAX_OFFSET = 40.0; // px ceiling (design space)
export const SHAKE_TRAUMA_BIG = 0.8; // crown / super split / peak reveal
export const SHAKE_TRAUMA_SMALL = 0.3; // answer slam / close-race tick
export const TRAUMA_DECAY = 1.8; // trauma units/sec

export const CONFETTI_COUNT = 200; // crown / super split
export const ACCENT_PUFF_COUNT = 24; // vote land / answer lock

// font minimums @1080p (design space)
export const FONT_BODY_MIN = 28;
export const FONT_HERO_MIN = 48;
export const FONT_SCORE_MIN = 56;
