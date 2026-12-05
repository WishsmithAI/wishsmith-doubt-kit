const c = document.getElementById('c');
const ctx = c.getContext('2d');
let x = 60, jumpY = 0;
window.addEventListener('keydown', () => { x += 18; jumpY = 36; });
function draw() {
  ctx.fillStyle = '#f7f7f7';
  ctx.fillRect(0, 0, 600, 180);
  ctx.fillStyle = '#535353';
  ctx.fillRect(0, 148, 600, 4);
  ctx.fillRect(x, 100 - jumpY, 34, 48);
  ctx.fillRect(360, 108, 22, 40);
  ctx.fillRect(480, 114, 18, 34);
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
