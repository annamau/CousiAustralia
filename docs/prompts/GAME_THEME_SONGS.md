# Game Theme Songs — "The F.A.B.I.O of one Pablo: The Game"

7 full original songs: **1 LOBBY/menu theme** (background bed while players join — §0 below)
+ **6 per-game songs** (one each, Jackbox-style, played in the END-OF-GAME credits/scoreboard
while the scores count up). All about **Couso** (Pablo Couso, leaving for Australia) and the
game's idea — each a **different genre/instrumental vibe** matched to its mechanic + Couso's
personality/life.

**How to use:** each block below is a single self-contained **FlowMusic** prompt — paste the whole
thing (style tags + lyrics). Lyrics are **18+ Spanish roast** (Castilian, Gijón/Galician flavor)
with a few **English hooks**. Drop the rendered audio at `public/assets/audio/music/{game}.ogg`
(the engine's per-game music slot already loads this path) OR a dedicated credits track.

**Recurring Couso lore to keep consistent across all 6** (the in-jokes):
Australia (the universe's punchline) · Gijón / Galicia / asturiano · the personas
(El Cazatreintañeras, the moto crash "El Accidentado", Comunista, Viejoven, M de Mouso) ·
"meterse caballo" (horse double-meaning) · "yo tengo 2 puertas y tú no" · "ver senos en África" ·
the crew: Rancaño, Braña, Moris, su hermana Marta, Amandi, Pruden, Sanpedro · la Inmaculada
(school) · la Gueña (bar) · ex-novias / citas desastrosas · cubatas. Affectionate-but-savage.

> NOTE: FlowMusic/Suno-class tools may soften hard profanity (coño/cabrón/hijos de puta). If a
> word gets bleeped, regenerate or keep the instrumental + dub the line. Each chorus has a clean-ish
> English hook so the song still slaps even if a verse gets filtered.

---

## 0 · LOBBY / MAIN MENU THEME — plays while players join (before any game)
**Where:** the main lobby (QR + join screen), looping while people connect. **Design goal:** capture
the whole game's universe (Couso, Gijón→Australia, the cariñoso roast) but **stay in the BACKGROUND**
— a warm, hypnotic bed that doesn't fight for attention while you type your name + room code. Minimal,
LOOPABLE, mostly instrumental with one soft chantable hook; no shouting, no busy verses.

**Genre/vibe:** chill lo-fi hip-hop / "hub-world" lounge — boom-bap-soft drums, warm Rhodes/electric
piano, mellow upright bass, a little flamenco/Spanish-guitar lick for the Gijón flavor, vinyl crackle,
gentle "ooh" backing vocals. Sunset-before-the-party energy. Endless, head-nodding, friendly.

```
[Chill lo-fi hip-hop / hub-world lounge, soft boom-bap drums, warm Rhodes electric piano, mellow upright bass, a gentle Spanish nylon-guitar lick, vinyl crackle, soft "ooh" backing vocals, ~78 BPM, key F major, relaxed half-sung laid-back male vocal, warm and unintrusive, seamless loop, Spanish lyrics with a soft English hook]

[Intro - instrumental, just Rhodes + vinyl crackle + a soft guitar lick, ~8s no vocals]

[Verse 1 - soft, low energy, leaving space]
Ponte cómodo, coge tu cubata,
escanea el QR, que la noche arranca despacio.
Es la última de Couso antes de Australia,
sin prisa, mi rey… que aún falta gente en la sala.

[Pre - hummed, barely there]
(ooh-ooh-ooh) ve uniéndote,
(ooh-ooh-ooh) que esto es para él.

[Chorus - soft English hook, gentle]
Welcome to the Couso show,
take it easy, let it flow.
Esta noche es para Pablo, nada más,
de Gijón hasta Australia… ya verás.

[Verse 2 - still mellow]
Aquí están Rancaño, Braña y los demás,
Marta por ahí, y el cubata sin parar.
Nadie se va sin un buen homenaje,
seis juegos, un cabrón… y un billete de viaje.

[Bridge - mostly instrumental, soft guitar solo, a whisper]
(susurro) se nos va… pero esta noche es nuestra…
(ooh-ooh) Couso, Couso…

[Chorus - soft English hook]
Welcome to the Couso show,
take it easy, let it flow.
Únete tranquilo, sin correr,
que la despedida… va a doler de bien.

[Outro - fades back to instrumental loop, Rhodes + crackle, ready to repeat]
(ooh-ooh-ooh… Couso… ooh-ooh-ooh…)
```

> Tips: keep it **quiet in the mix** (it sits under name-entry), and ask FlowMusic for a **seamless
> loop / no hard ending** since it cycles while players trickle in. Render long (2–3 min) so it doesn't
> obviously repeat. Drop at `public/assets/audio/music/lobby.ogg` (the lobby already calls
> `AudioManager.music("lobby")`-style on the board; the main menu / join screen uses the same bed).
> If you want it auto-wired to the lobby/intro, that's a tiny engine hook — just ask.

---

## 1 · EL COUSÓN (Fibbage) — invent a lie, hide it among the false
**Genre/vibe:** sleazy lounge-funk / smooth con-man swing — a liar's smirk in music form. Walking
upright bass, wah guitar, brass stabs, finger snaps, a sly crooner. The sound of bluffing.

```
[Smooth lounge-funk, sleazy jazz-swing, walking upright bass, wah guitar, brass stabs, finger snaps, ~108 BPM, key C minor, con-man crooner vocal, playful, Spanish lyrics with an English hook]

[Intro - spoken sly]
Señoras, señores… esto que les cuento… es totalmente verdad. (guiño)

[Verse 1]
Couso te mira, te suelta una trola,
con esa sonrisa de "no pasa nada, hola".
Que si en África vio senos, que si entrena mañana,
miente más que respira, el rey de la patraña.

[Pre]
Tú te lo crees, picas como un pardillo,
y él se ríe en gallego con el cubata en el bolsillo.

[Chorus - English hook]
Liar, liar, Couso on fire,
everybody's guessing but the truth's a buyer.
Cuela la mentira, cuélala bien,
si pican todos, ¡ganas, también!

[Verse 2]
"Yo tengo dos puertas y tú no tienes ninguna",
otra trola de Couso bajo la misma luna.
Rancaño asiente, Braña ya no se fía,
y Marta jura que esto pasó… algún día.

[Bridge]
La verdad está escondida entre seis cabronazos,
y el que la pille se lleva los aplausos.
Pero ojo con Couso, que el muy ladino
te vende Australia… y te cobra el camino.

[Chorus - English hook]
Liar, liar, Couso on fire,
everybody's guessing but the truth's a buyer.
Miente como Couso, miente sin parar,
¡EL COUSÓN, nadie te va a pillar!

[Outro - spoken]
…¿lo de los senos? Verdad. Lo de entrenar… esa era falsa, cabrón.
```

---

## 2 · DIVIDE A COUSO (Split the Room) — impossible dilemma, win by splitting 50/50
**Genre/vibe:** anthemic protest-punk / football-terrace chant — two sides screaming SÍ vs NO,
gang vocals, stomping drums, distorted guitars, a divided crowd. Built to split a room in half.

```
[Anthemic punk-rock with football-terrace gang chants, stomping four-on-the-floor, distorted power chords, crowd "oi-oi", ~165 BPM, key E, shouted Spanish chorus with an English hook, riotous and fun]

[Intro - chant]
¡SÍ! ¡NO! ¡SÍ! ¡NO! — ¡DIVIDE A COUSO, CABRÓN!

[Verse 1]
Un dilema imposible, no hay respuesta sana,
la mitad dice sí, la otra mitad lo regaña.
¿Te meterías caballo… o te vas a Australia a pie?
Couso en el medio, sin saber qué hacer.

[Pre]
Elige bando, no hay vuelta atrás,
el que quede en minoría… ¡a beber de más!

[Chorus - English hook]
Split the room, Couso, split it down the middle,
yes or no, we'll fight about a riddle.
¡Mitad y mitad, parte la nación!
¡DIVIDE A COUSO, sin compasión!

[Verse 2]
Moris grita "sí", Amandi grita "no",
Pruden no se entera y Sanpedro ya cantó.
Por Pablo nos peleamos como en la Inmaculada,
y al final el que pierde… se traga la cubata.

[Bridge - half-time, gang vocals]
(lado izquierdo) ¡SÍ-SÍ-SÍ!
(lado derecho) ¡NO-NO-NO!
La sala partida por un cabrón de Gijón…
¡y se nos va, se nos va a Australia, joder!

[Chorus - English hook]
Split the room, Couso, split it down the middle,
yes or no, we'll fight about a riddle.
¡Que se parta la sala por la mitad!
¡DIVIDE A COUSO, esta es la verdad!
```

---

## 3 · COUS-ORDEN (Quixort) — drag-sort his life least→most, there's a real order
**Genre/vibe:** glitchy DnB / IDM "sorting algorithm" — a machine ranking the chaos of his life.
Fast breakbeats, arpeggiated synths snapping into place, blips, vaporwave pads. Order from disaster.

```
[Glitchy drum-and-bass / IDM, fast amen breaks, arpeggiated snapping synths, blips and data-bleeps, vaporwave pads, ~174 BPM, key A minor, half-sung half-deadpan Spanish vocal with a robotic English hook, sleek and frantic]

[Intro - robotic vocoder]
Cous… orden. Ordenando… la vida… de Couso. Error. Demasiado caos.

[Verse 1]
Sus ligues del peor al mejor, ponlos en fila,
de la cita en la Gueña a la que aún se perfila.
Sus momentos canónicos, su vida entera,
hay un orden correcto… y lo sabe cualquiera.

[Pre]
Arrastra el bloque, colócalo bien,
del desastre nace el orden, también.

[Chorus - robotic English hook]
Sort it out, Couso, least to most,
ranking every screw-up like a holy ghost.
¡Pon orden en su vida, bloque a bloque!
¡COUS-ORDEN, que nada se desboque!

[Verse 2]
Número uno: el día que conoció Australia,
número dos: la moto… y la subsiguiente hazaña.
Sube a Marta, baja a Braña, no, espera, al revés,
la vida de Couso no cabe en un Excel.

[Bridge - glitch breakdown]
[sorting… sorting… 2 puertas detected… reordering…]
caos, orden, caos, orden,
¡así es Pablo, un puto desorden!

[Chorus - robotic English hook]
Sort it out, Couso, least to most,
ranking every screw-up like a holy ghost.
¡De menos a más, esta es la verdad!
¡COUS-ORDEN, su vida en realidad!
```

---

## 4 · SOBREVIVE A COUSO (Survive the Internet) — twist his words into fake websites
**Genre/vibe:** Y2K eurodance / hyperpop internet-core — early-2000s web meets cursed pop-ups.
Cheesy supersaw trance stabs, dial-up modem, autotune, MIDI, a "you've got mail" energy. Terminally online.

```
[Y2K eurodance / hyperpop, cheesy supersaw trance stabs, dial-up modem sound, 4/4 dance beat, autotune, retro MIDI bells, ~138 BPM, key F minor, bubblegum Spanish vocal with an English internet hook, nostalgic and unhinged]

[Intro - dial-up + robotic]
*krrrr-psheeew* … conectando… Couso punto com… cargando humillación…

[Verse 1]
Dijiste algo inocente, una frase normal,
y alguien la convierte en una web brutal.
Captura de pantalla, sacada de contexto,
"Couso recomienda África para ver… cierto."

[Pre]
Comparten tu cara, te hacen meme sin piedad,
sobrevive a internet… o a la posteridad.

[Chorus - English internet hook]
Survive the internet, Couso, log it all,
every dumb thing screenshotted on the wall.
¡Te sacan de contexto, te dejan fatal!
¡SOBREVIVE A COUSO, hazte viral!

[Verse 2]
Una web dice "Pablo se va por las dos puertas",
otra que en Australia abrió cuentas abiertas.
Likes, comentarios, el ridículo total,
y la peor humillación… se lleva el pedestal.

[Bridge - autotune meltdown]
404, Couso not found,
pero el meme sigue dando la vuelta al mundo.
de Gijón a Sídney en un solo click,
¡el cabrón es trending, qué crack!

[Chorus - English internet hook]
Survive the internet, Couso, log it all,
every dumb thing screenshotted on the wall.
¡Vota la web más humillante de aquí!
¡SOBREVIVE A COUSO, sálvate, sí!
```

---

## 5 · LA COUSA MAYOR (Bracketeering) — answer a superlative, bracket + coin betting
**Genre/vibe:** epic reggaeton-trap arena banger / boxing-ring hype — the championship of Couso.
Booming 808s, dembow, brass fanfares, hype ad-libs, gambling-floor energy. A title fight, money on the line.

```
[Epic reggaeton-trap arena banger, booming 808 bass, dembow groove, triumphant brass fanfare, boxing-bell hits, hype ad-libs (eh! eh!), ~96 BPM, key G minor, swaggering Spanish flow with a big English hook, championship energy]

[Intro - announcer]
¡En la esquina roja… pesando lo que pesa su ego… PABLO "COUSO" GRACIA!

[Verse 1]
Esto es eliminatoria, cuadro de campeones,
respuestas que se pegan como dos cabrones.
¿Quién es el más Couso de todos los Cousos?
apuesta tus monedas, no seas tramposo.

[Pre]
Predice al ganador, mete tu fajo,
en LA COUSA MAYOR no hay nadie por debajo.

[Chorus - big English hook]
Bet it all on Couso, ring the bell,
he's the heavyweight champion of hell.
¡Apuesta, predice, que suba el campeón!
¡LA COUSA MAYOR, sin discusión!

[Verse 2]
Ronda contra ronda, Rancaño vs Braña,
quién la dice más gorda se lleva la hazaña.
El público apuesta, las monedas vuelan,
y el cubata del perdedor… ya se congela.

[Bridge - beat drop, half-time]
(brass fanfara)
campeón del mundo, campeón de Gijón,
se va pa' Australia con el cinturón.
¡eh! ¡eh! ¡que nadie le tosa!
¡es el más grande… LA COUSA!

[Chorus - big English hook]
Bet it all on Couso, ring the bell,
he's the heavyweight champion of hell.
¡Que gane el más bestia, que caiga el peón!
¡LA COUSA MAYOR, dale, campeón!
```

---

## 6 · COUSO K.O. (Tee K.O.) — draw shirts, gauntlet vote, the brutal finale
**Genre/vibe:** garage punk / skate-thrash screenprint anthem — DIY, loud, the grand finale.
Buzzsaw guitars, gang "hey!", crashy drums, a riotous singalong. The merch-table mosh pit. The send-off.

```
[Garage punk / skate-thrash anthem, buzzsaw distorted guitars, crashy fast drums, gang vocal "HEY!", singalong chorus, ~190 BPM, key D, raw shouted Spanish vocal with a chant English hook, riotous finale energy]

[Intro - count-in]
¡UNO, DOS, UNO-DOS-TRES-CUATRO!

[Verse 1]
Dibuja una chorrada, escribe un eslogan,
monta la camiseta más bestia que se oigan.
Couso en la pechera, ridículo total,
la prenda más brutal se lleva el dineral.

[Pre]
Ronda a ronda noqueamos sin parar,
la camiseta gana… ¡o se va a tomar!

[Chorus - chant English hook]
Couso K.O.! knock 'em out, hey!
print the dumbest shirt and walk away!
¡Dibuja, combina, noquea sin piedad!
¡COUSO K.O., la más bestia ganará!

[Verse 2]
Una camiseta dice "2 puertas, una salida",
otra lo dibuja con la moto destruida.
Marta no mira, Pruden no lo entiende,
pero el público vota… ¡y la sala se enciende!

[Bridge - breakdown, gang chant]
¡HEY! ¡HEY! ¡HEY! ¡HEY!
esta es la última, la traca final,
Couso en camiseta cruzando el charco a nadar.
de Gijón a Australia con la prenda peor,
¡buen viaje, cabrón, eres el campeón!

[Chorus - chant English hook]
Couso K.O.! knock 'em out, hey!
print the dumbest shirt and walk away!
¡La camiseta más bestia es la final!
¡COUSO K.O., a noquear sin igual!

[Outro - whole crowd]
(todos) ¡COU-SO! ¡COU-SO! ¡A AUSTRALIA, CABRÓN!
```

---

## Production notes
- **Length:** aim ~1:30–2:00 each so they cover the scoreboard count-up + a beat of credits. FlowMusic/
  Suno usually give ~2 min — trim to a clean loop or fade.
- **Consistency:** every song name-drops Couso + at least one running gag + Australia, so the whole pack
  feels like one universe (Jackbox does this — recurring motifs).
- **The English hooks** are deliberately simple/chantable so the room can shout them even drunk, and so
  the song survives if a Spanish verse gets filtered.
- **Where they play:** the post-game scoreboard ("TOTAL DE LA NOCHE")/credits. If you want them wired to
  auto-play there, that's a small engine hook (like the winner-video/preview hooks) — say the word and I'll add it.
- **Genre spread (so no two feel alike):** Fibbage=lounge-funk · Split=protest-punk · Quixort=glitch DnB ·
  Survive=Y2K eurodance · Bracket=reggaeton-trap · Tee K.O.=garage punk.
```
