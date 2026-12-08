// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR CC0-1.0
(() => {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score-badge');

  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    keys.add(e.key);
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    keys.delete(e.key);
  });

  const stars = Array.from({ length: 90 }, (_, i) => ({
    x: (i * 197) % 1280,
    y: (i * 313) % 720,
    r: 1.2 + (i % 3) * 0.9,
    speed: 18 + (i % 4) * 14,
  }));

  const rings = [
    { x: 460, y: 260, label: '2/4', valid: true, collected: false, col: '#4ade80' },
    { x: 640, y: 450, label: '3/6', valid: true, collected: false, col: '#38bdf8' },
    { x: 840, y: 240, label: '4/8', valid: true, collected: false, col: '#fbbf24' },
    { x: 980, y: 460, label: '5/10', valid: true, collected: false, col: '#f472b6' },
    { x: 1120, y: 310, label: '6/12', valid: true, collected: false, col: '#a78bfa' },
  ];

  const player = { x: 240, y: 360, vx: 0, vy: 0, boost: 0, score: 0, trail: [] };
  let lastT = performance.now();

  function step(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    let ax = 0;
    let ay = 0;
    if (keys.has('ArrowRight') || keys.has('KeyD') || keys.has('d')) ax += 1;
    if (keys.has('ArrowLeft') || keys.has('KeyA') || keys.has('a')) ax -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS') || keys.has('s')) ay += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW') || keys.has('w')) ay -= 1;
    if (keys.has('Space') || keys.has(' ')) player.boost = 0.25;

    const speed = player.boost > 0 ? 480 : 300;
    if (player.boost > 0) player.boost = Math.max(0, player.boost - dt);

    player.vx = ax * speed;
    player.vy = ay * speed;
    player.x = Math.max(60, Math.min(1220, player.x + player.vx * dt));
    player.y = Math.max(85, Math.min(635, player.y + player.vy * dt));

    player.trail.push({ x: player.x - 24, y: player.y, life: 1.0 });
    if (player.trail.length > 26) player.trail.shift();
    for (const p of player.trail) p.life = Math.max(0, p.life - dt * 2.2);

    for (const s of stars) {
      s.x -= s.speed * dt;
      if (s.x < 0) s.x = 1280;
    }

    for (const rg of rings) {
      if (!rg.collected && Math.hypot(player.x - rg.x, player.y - rg.y) < 56) {
        rg.collected = true;
        player.score++;
        scoreEl.textContent = `Rings: ${player.score} / ${rings.length} · Goal: 1/2`;
      }
    }

    render(now / 1000);
    requestAnimationFrame(step);
  }

  function render(t) {
    // Rich cosmic twilight gradient
    const bg = ctx.createLinearGradient(0, 0, 1280, 720);
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(0.55, '#1e293b');
    bg.addColorStop(1, '#312e81');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1280, 720);

    // Warm nebula arcs
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.beginPath();
    ctx.arc(380, 520, 240, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(244, 114, 182, 0.12)';
    ctx.beginPath();
    ctx.arc(960, 210, 210, 0, Math.PI * 2);
    ctx.fill();

    // Stars
    ctx.fillStyle = '#e2e8f0';
    for (const s of stars) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing fraction rings
    for (const rg of rings) {
      if (rg.collected) continue;
      const bobY = rg.y + Math.sin(t * 2.6 + rg.x * 0.01) * 8;
      ctx.strokeStyle = rg.col;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(rg.x, bobY, 42, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.arc(rg.x, bobY, 34, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rg.label, rg.x, bobY);
    }

    // Glider exhaust trail
    for (const pt of player.trail) {
      ctx.fillStyle = `rgba(251, 191, 36, ${pt.life * 0.65})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 10 * pt.life, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player Starlight Glider
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(34, 0);
    ctx.lineTo(-22, -20);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-22, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(4, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  render(0);
  requestAnimationFrame(step);
})();
