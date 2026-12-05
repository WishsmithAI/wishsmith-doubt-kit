# Wishsmith Starter Pantry — Asset Licenses & Provenance

Every `.glb` model inside `assets/pantry/models/` is licensed strictly under **CC0 1.0 Universal (Public Domain Dedication)** (`SPDX-License-Identifier: CC0-1.0`).

## Attribution & Source Provenance (No Attribution Required, Gratefully Credited)
- **Creator:** Kenney (`kenney.nl`)
- **Verified Source Repositories:**
  - `KenneyNL/Starter-Kit-3D-Platformer` (`README.md`: *"Assets included in this package (2D sprites, 3D models and sound effects) are CC0 licensed"*)
  - `KenneyNL/Starter-Kit-City-Builder` (`README.md`: *"Sprites and 3D Models (CC0 licensed)"*)
  - `KenneyNL/Starter-Kit-FPS` (`README.md`: *"Sprites and 3D Models (CC0 licensed)"*)
- **License Text:** https://creativecommons.org/publicdomain/zero/1.0/

## Automated Ingest Gate
Every asset in `index.json` is verified offline by `doubt-kit/float-check/checks/pantry_check.mjs` (`node ./bin/wishsmith.mjs pantry-check`):
1. Strict `license === "CC0-1.0"` SPDX tag.
2. Valid binary glTF 2.0 (`glTF` header + JSON chunk).
3. Triangle count `<= 2,500` triangles per asset for smooth WebGL 2.0 performance.
4. Verified bottom-pivot `min_y + pivot_y_offset` within `±0.15 m` (unless `allow_float: true`).

## Replacing Scaffolding With Your Own Bespoke Art
These 25 CC0 models are **instant scaffolding — never a creative cage**. See `../custom/README.md` for dropping your own hand-sculpted Blender `.glb` models, custom textures, and custom audio into any recipe with zero GDScript edits.
