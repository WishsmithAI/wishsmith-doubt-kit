# Security Policy

## Scope & Architecture Guarantees
- **Offline-First & Zero Telemetry:** `wishsmith-doubt-kit` runs locally with zero runtime npm dependencies (`"dependencies": {}`), zero external API calls, and zero analytics.
- **Kid-Safe / COPPA-Minimal Enforcement:** Automated gates (`FC-PRIV-01`, `RC-KS-01`, `RC-NC-01`, `FC-GD-02`) block `OS.execute`, `eval` / `new Function`, `Process.Start`, path traversal, and third-party tracking scripts in kid-safe games.
- **Isolated Execution:** Godot checks run with isolated short `APPDATA` paths; headless Chrome CDP probes run with ephemeral temporary `--user-data-dir` profiles and bind strictly to `127.0.0.1`.

## Reporting a Vulnerability
If you discover a security issue (such as a path-traversal bypass in `handoff.mjs`, an `RC-NC-01` recipe injection bypass, or an unsafe auto-fix mutation), please **do not** disclose exploits publicly before a fix is ready. Open a private GitHub Security Advisory on the repository with:
1. Affected file/command and version (`node ./bin/wishsmith.mjs --help`).
2. Minimal offline reproduction steps.
3. Suggested mitigation (if known).
