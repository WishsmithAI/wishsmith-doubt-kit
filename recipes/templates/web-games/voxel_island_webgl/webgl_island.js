// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR CC0-1.0
(() => {
  const canvas = document.getElementById('gl-canvas');
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: true });
  const posHud = document.getElementById('hdr-right');
  if (!gl) throw new Error('WebGL context unavailable');

  const vsSrc = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    uniform mat4 uProj;
    uniform mat4 uView;
    uniform mat4 uModel;
    varying vec3 vNorm;
    void main() {
      vNorm = mat3(uModel) * aNorm;
      gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);
    }
  `;
  const fsSrc = `
    precision mediump float;
    uniform vec3 uColor;
    varying vec3 vNorm;
    void main() {
      vec3 n = normalize(vNorm);
      vec3 sun = normalize(vec3(0.55, 0.85, 0.45));
      float diff = max(dot(n, sun), 0.0) * 0.75 + 0.28;
      gl_FragColor = vec4(uColor * diff, 1.0);
    }
  `;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  // Unit cube positions + face normals
  const faces = [
    [[0, 0, 1], [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]],
    [[0, 0, -1], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]],
    [[1, 0, 0], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]],
    [[-1, 0, 0], [-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]],
    [[0, 1, 0], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]],
    [[0, -1, 0], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]],
  ];
  const posData = [];
  const normData = [];
  const idxData = [];
  let vi = 0;
  for (const [n, a, b, c, d] of faces) {
    posData.push(...a, ...b, ...c, ...d);
    normData.push(...n, ...n, ...n, ...n);
    idxData.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    vi += 4;
  }

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(posData), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normData), gl.STATIC_DRAW);
  const aNorm = gl.getAttribLocation(prog, 'aNorm');
  gl.enableVertexAttribArray(aNorm);
  gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);

  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idxData), gl.STATIC_DRAW);

  const uProj = gl.getUniformLocation(prog, 'uProj');
  const uView = gl.getUniformLocation(prog, 'uView');
  const uModel = gl.getUniformLocation(prog, 'uModel');
  const uColor = gl.getUniformLocation(prog, 'uColor');

  function matPerspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }

  function matLookAt(eye, target) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    let xx = 0 * zz - 1 * zy, xy = 1 * zx - 0 * zz, xz = 0 * zy - 0 * zx;
    // Cross(UP=(0,1,0), z)
    xx = zz; xy = 0; xz = -zx;
    let xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ]);
  }

  function matTRS(tx, ty, tz, ry, sx, sy, sz) {
    const c = Math.cos(ry), s = Math.sin(ry);
    return new Float32Array([
      c * sx, 0, -s * sx, 0,
      0, sy, 0, 0,
      s * sz, 0, c * sz, 0,
      tx, ty, tz, 1,
    ]);
  }

  const keys = new Set();
  window.addEventListener('keydown', (e) => { keys.add(e.code); keys.add(e.key); });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); keys.delete(e.key); });

  let px = 0, pz = 1.6, spin = 0;
  let lastT = performance.now();

  gl.enable(gl.DEPTH_TEST);
  gl.viewport(0, 0, canvas.width, canvas.height);

  function drawCube(tx, ty, tz, ry, sx, sy, sz, rgb) {
    gl.uniformMatrix4fv(uModel, false, matTRS(tx, ty, tz, ry, sx, sy, sz));
    gl.uniform3fv(uColor, rgb);
    gl.drawElements(gl.TRIANGLES, idxData.length, gl.UNSIGNED_SHORT, 0);
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    if (keys.has('ArrowRight') || keys.has('KeyD') || keys.has('d')) px = Math.min(3.5, px + 3.2 * dt);
    if (keys.has('ArrowLeft') || keys.has('KeyA') || keys.has('a')) px = Math.max(-3.5, px - 3.2 * dt);
    if (keys.has('ArrowUp') || keys.has('KeyW') || keys.has('w')) pz = Math.max(-3.0, pz - 3.2 * dt);
    if (keys.has('ArrowDown') || keys.has('KeyS') || keys.has('s')) pz = Math.min(3.5, pz + 3.2 * dt);
    spin += (keys.has('Space') || keys.has(' ') ? 3.5 : 0.9) * dt;
    posHud.textContent = `WebGL 3D · Pos: (${px.toFixed(1)}, ${pz.toFixed(1)})`;

    gl.clearColor(0.24, 0.52, 0.78, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(uProj, false, matPerspective(Math.PI / 3.2, canvas.width / canvas.height, 0.1, 80));
    gl.uniformMatrix4fv(uView, false, matLookAt([0, 4.8, 8.8], [0, 0.6, -0.5]));

    // Ground island & stone plaza
    drawCube(0, -0.5, 0, 0, 10.5, 1.0, 10.5, [0.34, 0.69, 0.42]);
    drawCube(0, 0.04, 0, 0, 5.8, 0.08, 5.8, [0.82, 0.74, 0.62]);

    // Terracotta cottage & emerald pine tree
    drawCube(-3.2, 0.9, -2.6, 0, 1.9, 1.8, 1.8, [0.91, 0.48, 0.37]);
    drawCube(-3.2, 2.05, -2.6, 0, 2.2, 0.55, 2.1, [0.24, 0.25, 0.36]);
    drawCube(3.3, 0.6, -2.4, 0, 0.45, 1.2, 0.45, [0.49, 0.33, 0.22]);
    drawCube(3.3, 1.8, -2.4, 0, 1.6, 1.6, 1.6, [0.18, 0.56, 0.38]);

    // Rotating golden center crystal spire
    drawCube(0, 1.35, -1.6, spin, 0.9, 2.2, 0.9, [0.96, 0.78, 0.26]);

    // Player-steerable explorer avatar
    drawCube(px, 0.55, pz, 0, 0.8, 1.1, 0.8, [0.18, 0.77, 0.72]);
    drawCube(px, 1.30, pz, 0, 0.58, 0.58, 0.58, [0.99, 0.92, 0.72]);

    requestAnimationFrame(frame);
  }

  frame(performance.now());
  requestAnimationFrame(frame);
})();
