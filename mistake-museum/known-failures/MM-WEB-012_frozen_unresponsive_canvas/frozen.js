const ctx = document.getElementById('c').getContext('2d');
ctx.fillStyle = '#1e3a5f'; ctx.fillRect(0, 0, 1280, 720);
ctx.fillStyle = '#4ade80'; ctx.fillRect(0, 560, 1280, 160);
ctx.fillStyle = '#fbbf24'; ctx.fillRect(300, 400, 100, 100);
// Deliberate bug: never listens to input or animates!
