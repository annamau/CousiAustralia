# voices/

Cloned-voice audio (🟨) — the in-game MC and Pablo's own self-incriminating voice.

- `_refs/` — the 10–20s **Castilian, in-character** reference clip per person (input to cloning). ⚠️ Record in Castilian Spanish or the clone drifts to Latin-American and loses the /θ/.
- `VOZ_PABLO/`, `VOZ_<friend>/` — per-line generated OGG clips.

**Pipeline:** reference → VoiceBox + Qwen3-TTS 1.7B (fallback: Chatterbox Multilingual es-ES) → Spanish script w/ per-line emotion tags → batch-generate (2–3 takes on punchlines) → `ffmpeg -i in.wav -c:a libvorbis -q:a 4 out.ogg`. All offline, pre-party. See [ASSET_MANIFEST.md §7b](../ASSET_MANIFEST.md) and [EXPERIENCE_PLAN_v2.md §6](../plan/EXPERIENCE_PLAN_v2.md).

**Placeholder:** a single neutral voice (or silent text) until clones exist.
