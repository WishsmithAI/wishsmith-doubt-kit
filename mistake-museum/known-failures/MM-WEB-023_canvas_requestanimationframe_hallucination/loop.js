const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
function loop() {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  canvas.requestAnimationFrame(loop);
}
loop();
