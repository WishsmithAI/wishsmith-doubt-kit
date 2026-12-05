## Summary
- What changed and why?

## Verification Checklist
- [ ] Zero external npm dependencies added (`"dependencies": {}` in `package.json`)
- [ ] `node ./bin/wishsmith.mjs release-verify --godot "$GODOT"` passes **15/15** (0 decoupling/secret hits)
- [ ] `node ./bin/wishsmith.mjs museum-test --godot "$GODOT" --visual` passes with **0 failed, 0 skipped**
- [ ] If adding a new detector, a matching **Known-Good** false-positive guard was added and `CATALOG.html` regenerated via `wishsmith museum-catalog`
