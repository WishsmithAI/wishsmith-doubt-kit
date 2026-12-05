# Wishsmith Mistake Museum

The **Mistake Museum** (`mistake-museum/`) is a self-expanding regression and chaos test suite for the Wishsmith AI Doubt Kit. Every time an AI agent or human discovers a new failure mode (floating props, sunk cameras, broken `res://` links, Godot 3 hallucinations, void falls), it is preserved here as a minimal reproducing fixture so `float-check`, `float-fix`, and `gatekeeper` never regress.

## Running the Museum

```bash
# Static regression + chaos repair check
node ./bin/wishsmith.mjs museum-test

# Full suite including Godot 4.4.1 live runtime probes (MM-008 + chaos repair boot)
node ./bin/wishsmith.mjs museum-test --godot /path/to/godot_4.4.1_console
```

## Recording a New Failure Case

Agents can add newly discovered defects directly with:

```bash
node ./bin/wishsmith.mjs museum-record \
  --id MM-009_my_new_bug \
  --title "Short description of the failure" \
  --code FC-FLOAT-01 \
  --fixture ./path/to/minimal_repro_dir \
  --auto-fixable true
```
