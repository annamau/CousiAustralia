// Showrunner Beat library A–F — built on our own Tweens engine (GSAP's ticker is
// frozen in this bundle). (TV_ENGINE_SPEC §4) Constants from juice.config.
import { Tweens } from "../core/tween.js";
import {
  DRUMROLL_MIN_SEC, REVEAL_HOLD_SEC, SHAKE_TRAUMA_SMALL, SHAKE_TRAUMA_BIG, CONFETTI_COUNT,
} from "../juice.config.js";
import { Shake } from "../core/Shake.js";
import { AudioManager } from "../audio/AudioManager.js";
import { CUE } from "../../shared/protocol.js";

// Beat A — title sting: overshoot slam + particle burst + small trauma + sting.
export function titleSting({ logo, particles, accent }) {
  logo.scale.set(1.35); logo.alpha = 0;
  Tweens.to(logo, { alpha: 1 }, { duration: 0.25 });
  return Tweens.to(logo.scale, { x: 1, y: 1 }, {
    duration: 0.5, ease: "back.out(2)",
    onComplete: () => {
      particles?.burst(logo.x, logo.y, 60, accent);
      Shake.add(SHAKE_TRAUMA_SMALL);
      AudioManager.cue(CUE.REVEAL_STING);
    },
  });
}

// Beat B — drumroll: NON-SKIPPABLE ≥2.0s. Jitter the target with rising amplitude.
export function drumroll({ target, duration = 2.2 }) {
  duration = Math.max(duration, DRUMROLL_MIN_SEC);
  AudioManager.cue(CUE.DRUMROLL);
  if (target._baseX === undefined) { target._baseX = target.x; target._baseY = target.y; }
  return Tweens.to({ amp: 1 }, { amp: 4 }, {
    duration, ease: "power2.in",
    onUpdate: (e) => {
      const amp = 1 + 3 * e;
      target.x = target._baseX + (Math.random() * 2 - 1) * amp;
      target.y = target._baseY + (Math.random() * 2 - 1) * amp;
    },
    onComplete: () => { target.x = target._baseX; target.y = target._baseY; },
  });
}

// Beat C — answer reveal: drumroll → text SLAM + trauma → HOLD ≥1.5s → attribution.
export async function answerReveal({ label, setText, attribution, particles, accent, roastHit }) {
  await drumroll({ target: label }).then();
  setText();
  label.scale.set(1.3);
  AudioManager.cue(CUE.REVEAL_STING);
  Shake.add(SHAKE_TRAUMA_SMALL);
  if (roastHit) AudioManager.cue(CUE.CROWD_OOH);
  await Tweens.to(label.scale, { x: 1, y: 1 }, { duration: 0.35, ease: "back.out(2)" }).then();
  if (particles) particles.burst(label.x, label.y, 24, accent);
  await Tweens.delay(REVEAL_HOLD_SEC).then(); // the held beat — nothing else moves
  if (attribution) {
    const y0 = attribution.y; attribution.alpha = 0; attribution.y = y0 + 30;
    await Tweens.to(attribution, { y: y0, alpha: 1 }, { duration: 0.4, ease: "back.out" }).then();
  }
}

// Beat D — count-up (the drama) + row reorder with leader-lands-last stagger.
export function countUp(textObj, from, to) {
  return Tweens.to({ v: from }, { v: to }, {
    duration: 0.8, ease: "power2.out",
    onUpdate: (e) => { textObj.text = String(Math.round(from + (to - from) * e)); },
  });
}
export function reorderRows(cards, rowH) {
  cards.forEach((c, i) => Tweens.to(c, { y: i * rowH }, { duration: 0.5, ease: "power2.inOut", delay: i * 0.18 }));
}

// Beat E — crown: 200-particle burst + bounce-drop crown + big trauma + fanfare.
export function crown({ x, y, crownSprite, particles, accent }) {
  particles?.burst(x, y - 40, CONFETTI_COUNT, accent);
  AudioManager.cue(CUE.WIN_FANFARE);
  Shake.add(SHAKE_TRAUMA_BIG);
  if (crownSprite) {
    crownSprite.y = y - 200; crownSprite.visible = true;
    return Tweens.to(crownSprite, { y: y - 96 }, { duration: 0.6, ease: "bounce.out" });
  }
  return Tweens.delay(0.01);
}

// Beat F — Pablo roast: dim others, pulse Pablo's card, crowd ooh. Keyed off isPablo.
export function pabloRoast({ cards, pabloCard }) {
  AudioManager.cue(CUE.CROWD_OOH);
  cards.filter((c) => c !== pabloCard).forEach((c) => Tweens.to(c, { alpha: 0.3 }, { duration: 0.3 }));
  if (pabloCard) {
    Tweens.to(pabloCard.scale, { x: 1.08, y: 1.08 }, { duration: 0.3, ease: "back.out",
      onComplete: () => {
        Tweens.to(pabloCard.scale, { x: 1, y: 1 }, { duration: 0.3, delay: 1.2 });
        cards.forEach((c) => Tweens.to(c, { alpha: 1 }, { duration: 0.3, delay: 1.2 }));
      },
    });
  }
}
