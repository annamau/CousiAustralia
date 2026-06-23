# 📦 content/banks — Bancos de Contenido / Content Banks

**ES:** Aquí están los 6 bancos de contenido (uno por juego) en JSON. Son DRAFTS en español con *tokens* que el partner rellena antes de la fiesta. Todo va de picar a Pablo Couso por su mudanza a Australia. 18+/NSFW a propósito.

**EN:** These are the 6 content banks (one per game) in JSON. They are Spanish DRAFTS with *tokens* the partner fills in before the party. Everything roasts Pablo Couso over his move to Australia. Intentionally 18+/NSFW.

---

## 📂 Ficheros / Files

| Fichero | Juego | Qué consume |
|---|---|---|
| `split_the_room.json` | Split the Room | Dilemas sí/no con hueco `{{BLANK}}`. |
| `quixort.json` | Quixort | Listas para ordenar (con orden correcto). |
| `survive_the_internet.json` | Survive the Internet | Prompts iniciales + instrucciones de caption por plataforma. |
| `fibbage.json` | Fibbage | Preguntas con respuesta verdadera + mentiras señuelo. |
| `bracketeering.json` | Bracketeering | Superlativos "el/la mejor/peor ___" + respuestas de relleno. |
| `tee_ko.json` | Tee K.O. | Banco de ideas para dibujar/eslóganes. |

---

## 🏷️ Tokens — cómo funcionan / how they work

**ES:**
- Un *token* es `{ASI}`. Donde aparezca, sustitúyelo por el dato REAL (ej. `{PABLO_EX}` → "Marta").
- El glosario completo está en `../TOKENS.md` y lo que hay que recopilar en `../PABLO_FACTS_CHECKLIST.md`.
- `{{BLANK}}` (doble llave) = hueco que rellena **el autor EN DIRECTO** durante la partida, no el partner.
- En el JSON, `"FILL_FROM_PARTNER": true` marca un campo (respuesta verdadera, orden correcto…) cuyo valor real **debe** aportar el partner. Los drafts dejan ese campo vacío o con un placeholder.

**EN:**
- A *token* looks like `{THIS}`. Replace it with the REAL value (e.g. `{PABLO_EX}` → "Marta").
- Full glossary in `../TOKENS.md`; what to collect in `../PABLO_FACTS_CHECKLIST.md`.
- `{{BLANK}}` (double brace) = a slot the **author fills LIVE** during play, not the partner.
- In JSON, `"FILL_FROM_PARTNER": true` marks a field (true answer, correct order…) whose real value the partner **must** supply. Drafts leave it empty or with a placeholder.

---

## 🧱 Esquema común / Common schema

Cada fichero tiene:
```json
{
  "game": "<nombre del juego>",
  "language": "es",
  "nsfw": true,
  "description": "<qué consume el juego>",
  "tokens_used": ["{PABLO}", "..."],
  "items": [ /* ver el schema específico de cada juego dentro del fichero */ ]
}
```
El `items[]` cambia de forma según el juego (cada fichero documenta su propio sub-schema en el campo `_schema`).

## ⚠️ Nota de tono / Tone note
Roast = crueldad cariñosa entre colegas. Guarro y explícito SÍ. Odio real, racismo, slurs contra grupos protegidos, o sacar a terceros sin consentimiento (sobre todo fotos de exes) **NO**.
