(() => {
  const c = document.getElementById('c');
  const ctx = c.getContext('2d');
  let x = 180;
  window.addEventListener('keydown', () => { x += 45; });
  function draw() {
    ctx.fillStyle = '#1e3a5f'; ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#4ade80'; ctx.fillRect(0, 560, 1280, 160);
    ctx.fillStyle = '#fbbf24'; ctx.fillRect(x, 420, 90, 90);
    ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.arc(900, 220, 70, 0, Math.PI * 2); ctx.fill();
    requestAnimationFrame(draw);
  }
  draw();
})();

console.error("Shader uniform uLight missing!");
