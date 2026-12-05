# Bespoke Creator Art Overrides (`assets/custom/`)

Wishsmith's built-in 25 CC0 `.glb` models (`../pantry/`) exist purely so games boot cleanly in seconds. To turn any project into a **one-of-a-kind piece of bespoke art**, drop your own `.glb` meshes here or reference them in your recipe's `custom_assets` map:

```json
"custom_assets": {
  "quarry_block": "assets/custom/starlight_obelisk.glb"
}
```

## Live Working Example Included
- **Bespoke Model:** `assets/custom/starlight_obelisk.glb` (`52` triangles, original procedural CC0 amethyst-and-gold stepped obelisk, grounded at `minY = 0.0`, `maxY = 2.6`, self-contained PBR binary glTF 2.0).
- **Live Showcase Recipe:** `recipes/templates/showcase-games/lantern_keep_courtyard.recipe.json` swaps all three courtyard monuments from the pantry brick model to `starlight_obelisk.glb` and passes full visual Gatekeeper (`overall=100`).

## Fail-Fast Contract (`RC-AST-03`)
When you compile with `wishsmith compile`, any declared `custom_assets` entry is validated with our binary glTF 2.0 parser (`inspectGlbFile`):
- Missing files, corrupt GLB headers, or unembedded external image URIs fail fast with `RC-AST-03` (never silently falling back to the pantry).
- Valid `.glb` files are copied into `<build>/assets/models/`, auto-grounded from glTF `POSITION.min[1]`, and validated by **Doubt Kit v2** just like any built-in asset.
