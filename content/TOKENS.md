# 🏷️ TOKENS.md — Glosario Maestro de Tokens

Cada token es una etiqueta tipo `{TOKEN}` que aparece en los bancos de contenido (`content/banks/*.json`). Antes de la fiesta, el partner rellena el valor REAL de cada uno (ver `PABLO_FACTS_CHECKLIST.md`) y se sustituye en el texto.

> **Cómo se usa:** En cualquier texto, donde ponga `{PABLO_EX}` se reemplaza por el nombre real de la ex. Donde ponga `{{BLANK}}` (doble llave), es un hueco que rellena EL AUTOR en directo durante la partida (no el partner).

| Token | Qué valor real va aquí |
|---|---|
| `{PABLO}` | Cómo llamamos a Pablo (nombre o como salga en el grupo). |
| `{APODO}` | Su apodo/mote principal de toda la vida. |
| `{APODO_2}` | Otro mote secundario (el de borracho, el de la mili...). |
| `{CIUDAD}` | Ciudad donde vive / de donde es. |
| `{EQUIPO}` | Su equipo de fútbol. |
| `{PABLO_EX}` | Nombre de su ex-novia principal / la más sonada. |
| `{PABLO_EX_2}` | Nombre de otra ex importante. |
| `{PABLO_EX_3}` | Nombre de otra ex más. |
| `{LIGUE_RANDOM}` | El ligue random de una noche que es leyenda en el grupo. |
| `{CITA_DESASTRE}` | Resumen en una frase de su peor cita. |
| `{TRABAJO}` | El curro más sonado o el último que tuvo. |
| `{TRABAJO_2}` | Otro curro que tuvo. |
| `{TRABAJO_3}` | Otro curro más (o el primer curro cutre). |
| `{TRABAJO_SOÑADO}` | El curro que siempre dice que va a tener y nunca tiene. |
| `{BORRACHERA}` | La borrachera/noche más legendaria (nombre corto). |
| `{BORRACHERA_2}` | Otra noche épica. |
| `{BORRACHERA_3}` | Otra noche épica más. |
| `{VOMITO_LUGAR}` | El sitio más random donde ha potado. |
| `{DESPERTAR}` | El despertar más raro (dónde/con qué/con quién amaneció). |
| `{DECISION_TONTA}` | La decisión más tonta de su vida. |
| `{DECISION_TONTA_2}` | Otra decisión de bombero. |
| `{COMPRA_ABSURDA}` | La compra más absurda que ha hecho. |
| `{TATUAJE}` | Su tatuaje vergonzoso (si tiene). |
| `{MOMENTO_CRINGE}` | El momento más cringe en público. |
| `{MENTIRA}` | Una trola que cuenta siempre y nadie se cree. |
| `{VICIO}` | Su vicio principal. |
| `{VICIO_2}` | Otro vicio o mal hábito. |
| `{MANIA}` | Una manía rara que tiene. |
| `{COMIDA_GUARRA}` | La combinación de comida asquerosa que se come. |
| `{APP_MOVIL}` | La app en la que pierde la vida / la de citas que más usa. |
| `{TACAÑO}` | Su movida más tacaña (cómo escaquea pagar). |
| `{RAZON_AUSTRALIA}` | La razón OFICIAL que Pablo cuenta (la versión que le dice a su madre / la excusa pública). ⚠️ Es la VERSIÓN OFICIAL, no la real. |
| `{RAZON_FALSA_AUS}` | La razón REAL que todos sabemos (de qué/quién huye de verdad). ⚠️ Es la VERDAD del grupo, la que se contrapone a la oficial. |
| `{CIUDAD_AUS}` | A qué ciudad de Australia se va. |
| `{CURRO_AUS}` | Qué dice que va a hacer allí para currar. |
| `{PLAN_AUS}` | Lo que todos apostamos que acabará haciendo allí. |
| `{TIEMPO_AUS}` | Cuánto dice que se va vs. cuánto creemos que aguantará. |
| `{FRASE_PABLO}` | Su muletilla nº1. |
| `{FRASE_PABLO_2}` | La frase que suelta borracho. |
| `{FRASE_PABLO_3}` | La excusa que pone siempre. |
| `{FRASE_LIGAR}` | Su frase cutre para ligar. |
| `{AMIGO}` | El amigo que más se mete con Pablo / su compi de movidas. |
| `{AMIGO_2}` | Otro del grupo. |
| `{AMIGO_PAGANO}` | El que siempre acaba pagando. |
| `{AMIGO_MALA_INFLUENCIA}` | El que siempre lía a Pablo. |

## Tokens especiales

- `{{BLANK}}` — Hueco que rellena **el autor en directo** durante la partida (ej. en Split the Room o Fibbage). No lo rellena el partner.
- `FILL_FROM_PARTNER: true` — En el JSON, marca un campo (true answer, orden correcto...) cuyo valor real debe aportar el partner desde la checklist. No es texto visible, es metadato.
