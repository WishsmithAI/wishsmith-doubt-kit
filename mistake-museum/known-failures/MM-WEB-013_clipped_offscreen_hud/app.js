const c = document.getElementById('c');
const ctx = c.getContext('2d');
let px = 120;
window.addEventListener('keydown', () => { px += 25; });
function loop(t) {
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(40, 40, 220, 120);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(px + Math.sin(t / 150) * 18, 220, 28, 0, Math.PI * 2);
  ctx.fill();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
