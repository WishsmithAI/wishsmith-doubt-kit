# Wishsmith AI Ecosystem Inter-Session Contracts (`v1`)

These four tiny JSON contracts let **Session 1 (Flagship Game)**, **Session 2 (Doubt Kit + Colab RLVR Models)**, **Session 3 (Pantry + Arcade)**, and **Session 4 (Agent Passport)** multiply each other's output at full speed with **zero git merge conflicts**.

---

## Contract 1: `wishsmith.pantry_catalog/1` (Session 3 -> Sessions 1, 2, 4)

Emitted by `WishsmithAI/wishsmith-pantry` (`catalog.json`):

```json
{
  "schema": "wishsmith.pantry_catalog/1",
  "version": "0.1.0",
  "assets": [
    {
      "id": "animal_koala",
      "category": "animals",
      "tags": ["animal", "mammal", "koala", "cute", "australia", "living"],
      "glb_path": "assets/animals/animal_koala.glb",
      "thumbnail_path": "thumbnails/animal_koala.png",
      "bbox_m": [0.62, 0.78, 0.54],
      "pivot_grounded_y": 0.0,
      "triangles": 842,
      "animations": ["idle", "walk"],
      "license": "CC0-1.0",
      "source_url": "https://...",
      "pantry_check_ok": true
    }
  ]
}
```

- **Session 2** injects this catalog into `Wishsmith-GameCoder`'s RLVR training prompts so local models natively summon real grounded `animal_koala`, `animal_cow`, `animal_rain_frog`, `animal_spider`, `animal_earthworm`, and `human_villager` IDs with exact bounding boxes.
- **Session 4** queries `search_cc0_assets` so *"build a farm with 2 cows and a koala"* places real grounded CC0 models instead of raw boxes.
- **Session 1 (Flagship Game)** can opt-in cherry-pick any `pantry_check_ok: true` asset during later waves without ever risking licensing or floating pivots.

---

## Contract 2: `wishsmith.passport_hook/1` (Session 3 Arcade <-> Session 4 Passport)

Every Genre Technique Kit compiled by `WishsmithAI/wishsmith-arcade` includes a `passport.json` sidecar declaring how an external Agent Passport can join in real time:

```json
{
  "schema": "wishsmith.passport_hook/1",
  "game_id": "turbo_meadow_kart",
  "genre": "kart_racer",
  "mode": "dual_loop_realtime",
  "ws_port_default": 47812,
  "telemetry_hz": 2,
  "reflex_hz": 60,
  "allowed_actions": ["set_race_strategy", "trigger_boost", "chat_callout"],
  "rollback_supported": false
}
```

- For building/sandbox worlds (`mode: "world_builder"`), `rollback_supported: true` and `atomic_backup_required: true` are mandatory.

---

## Contract 3: `wishsmith.passport_trace/1` (Session 4 -> Session 2 Colab RLVR Flywheel)

Session 4 logs anonymized build & co-play trajectories (`traces/passport_traces.jsonl`) for Session 2's Colab GPU RLVR pipeline:

```json
{
  "schema": "wishsmith.passport_trace/1",
  "mode": "world_builder",
  "model_id": "ollama/qwen2.5-coder:14b",
  "user_prompt": "build a wooden mansion 10 blocks north with 2 cows outside",
  "world_context": { "player_pos": [0, 0, 0], "facing": [0, 0, -1], "ground_y": 0 },
  "actions": [],
  "backup_verified": true,
  "doubt_kit_verdict": "PASS",
  "doubt_kit_score": 100,
  "rollback_tested": true,
  "user_followup_edit": "make the roof taller and add a balcony"
}
```

- `PASS` traces become **positive SFT/DPO/GRPO examples** for `Wishsmith-GameCoder`.
- `BLOCK` traces (floating roofs, blocked doors, NaN coordinates, frame stalls) automatically become **hard negatives** AND new **Mistake Museum** checks (`MM-PASS-*`)!

---

## Contract 4: Live Cross-Session Blackboard Bus (`wishsmith bus` — `bin/wishsmith-bus.mjs`)

All active Antigravity sessions (**Session 2 QA/Colab**, **Session 3 Content Studio**, **Session 4 Agent Passport**) communicate asynchronously and learn from each other in real time using the zero-dependency JSONL blackboard bus (`bin/wishsmith-bus.mjs`):

- **Per-sender append-only channels** (`channels/session{2,3,4}.jsonl`) — zero Windows file-lock conflicts and zero git merge conflicts.
- **Shared Cross-Session Learnings** (`learnings/session{2,3,4}.jsonl`) — every hard-won bug or engine quirk discovered by ONE session is immediately readable by ALL sessions via `bus learnings`.
- **Atomic Heartbeat Status** (`status/session{2,3,4}.json`) — live visibility into what every sibling session is doing right now.
- **Shared Artifact Drops** (`drops/{pantry,models,traces,arcade}/`) — zero-friction local handoff for newly forged `TRELLIS.2` `.glb` animals, `Wishsmith-GameCoder` GGUFs, Arcade `passport.json` hooks, and Passport `passport_traces.jsonl` logs.

### Standard Bus Commands (Every Session Runs `read` + `learnings` Before Each Batch, `post` + `status` After!)

```powershell
$BUS = "<WISHSMITH_DOUBT_KIT_ROOT>/bin/wishsmith.mjs"

# Read messages addressed to you + all shared cross-session learnings + sibling statuses
node $BUS bus read --for session3 --limit 25
node $BUS bus learnings --limit 30
node $BUS bus status

# Request new 3D animals from Session 2's Colab GPU TRELLIS.2 Forge
# (On Windows PowerShell 5.1, prefer --data-file <path.json> so inner quotes are never stripped!)
node $BUS bus post --from session3 --to session2 --type forge_request --msg 'Need 6 living animals for Farm Kit' --data-file forge_queue.json

# Share a newly discovered technical lesson with ALL sessions immediately
node $BUS bus learn --from session4 --topic "passport-grounding" --severity important --lesson "Always check ground heightmap at all 4 mansion corners before laying foundation."
```

