# BrakeCheck — personal agent on a Fly.io Sprite

Fly.io Hack-mas 2026 entry by Lando (anggiatlandoo).

Live demo: https://brakecheck-capti.sprites.app

BrakeCheck is a personal spend-policy agent that lives on a Fly.io Sprite.
Other agents send it spend intents; it decides **ACCEPT** or a named
**REJECT** before money moves:

- daily spending cap → `REJECT_OVER_CAP`
- recipient whitelist → `REJECT_NON_WHITELIST`
- owner pause switch → `REJECT_PAUSED`

It then speaks the verdict out loud through the **Deepgram Sprites
connector** (Aura text-to-speech). The Deepgram API key is held by the
Sprites gateway and never enters the Sprite; the agent only calls
`sprite-env connectors find deepgram` to discover its gateway URL and
posts to `<gateway_base_url>/v1/speak?model=aura-2-thalia-en`.

## Endpoints

- `GET /` — judge tour page (no wallet, no login)
- `GET /health` — status + whether the Deepgram connector is granted
- `POST /api/evaluate` — one intent → one named verdict
- `POST /api/agent-run` — the agent processes four spend intents
- `POST /api/speak` — `{"text":"..."}` → Deepgram Aura audio via connector

## Run

```bash
node server.js   # http://localhost:8080, zero dependencies
```

On the Sprite it runs as the `http` service on port 8080. Without the
connector grant, `/api/speak` answers an honest 503 instead of faking a
voice.

No wallet, no funds, no secrets in the Sprite — a policy playground.
