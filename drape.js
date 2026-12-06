/* Last Word: one velour drape hung straight behind the page.
   It is drawn once and holds still. Scrolling stirs the air behind it:
   a damped spring takes the push and lets the cloth settle back. */
(() => {
  const canvas = document.getElementById('drape');
  const gl = canvas && canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return;
  const root = document.documentElement;

  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}';
  const FRAG = `
precision highp float;
uniform vec2 uView;     // css px
uniform float uPx;      // render px per css px
uniform float uBillow;  // spring displacement, css px of fold depth
uniform float uPhase;   // where the stirred air is across the cloth
uniform float uSwing;   // hem swing, css px
uniform float uLam;     // pleat width, css px, narrower on small screens
uniform vec3 uCol;      // velour, linear
uniform vec3 uTint;     // the colour the pile turns as it catches light, linear

float hash(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float hash2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

// Pleats sewn at the batten and hanging plumb: the profile depends on x only.
// Width and depth wander smoothly along the batten, so the drape never reads as a pattern.
float n1(float x){ float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
float pleat(float x){
  float lam = uLam;
  float s = x / lam + 0.55 * n1(x / 420.0) + 0.25 * n1(x / 170.0 + 7.0);
  float d = 0.65 + 0.7 * n1(x / 300.0 + 3.0);
  float main = 0.5 - 0.5 * cos(6.2831853 * s);          // round, soft folds, no creases
  float soft = 0.22 * (0.5 - 0.5 * cos(6.2831853 * (x / 61.0 + n1(x / 90.0 + 5.0))));
  return 22.0 * d * main + 5.0 * soft;
}

float heightAt(vec2 q){
  float v = clamp(q.y / uView.y, 0.0, 1.2);            // 0 at the batten above, 1 at the foot of the screen
  float x = q.x - uSwing * pow(v, 1.6);                 // the hem swings, the top stays put
  float h = pleat(x);
  // air moving behind the cloth: a slow swell travelling across, growing toward the hem
  h += uBillow * sin(q.x / 360.0 - uPhase) * (0.35 + 0.65 * v);
  return h;
}

void main(){
  vec2 q = vec2(gl_FragCoord.x, uView.y * uPx - gl_FragCoord.y) / uPx;
  float e = 1.2;
  float hx = (heightAt(q + vec2(e, 0.0)) - heightAt(q - vec2(e, 0.0))) / (2.0 * e);
  float hy = (heightAt(q + vec2(0.0, e)) - heightAt(q - vec2(0.0, e))) / (2.0 * e);
  vec3 n = normalize(vec3(-hx, -hy, 1.0));
  float h = heightAt(q);

  // one broad front light from high stage left, even across the whole drape
  vec3 L = normalize(vec3(-0.35, -0.45, 0.82));
  float diff = clamp(dot(n, L), 0.0, 1.0);
  float ao = mix(0.62, 1.0, smoothstep(0.0, 14.0, h));

  // velour: the pile reads dark face on and catches light where the fold turns away
  float graze = 1.0 - n.z;
  vec3 col = mix(uCol, uCol * 0.55 + uTint * 0.08, graze);
  col *= (0.62 + 1.9 * pow(graze, 0.85)) * mix(0.82, 1.08, diff) * ao;
  col *= 0.96 + 0.08 * hash2(floor(q * 1.5));          // the nap is never perfectly even

  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col += (hash2(gl_FragCoord.xy) - 0.5) / 255.0;        // dither the dark greens
  gl_FragColor = vec4(col, 1.0);
}`;

  function shader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  // everything that lives on the GPU, rebuilt if the context is lost and restored
  const U = {};
  function init() {
    try {
      const prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'a');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      ['uView', 'uPx', 'uBillow', 'uPhase', 'uSwing', 'uLam', 'uCol', 'uTint'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
      gl.uniform3f(U.uCol, 0.0, 0.0356, 0.0141);
      gl.uniform3f(U.uTint, 0.8718, 0.818, 0.6651);
      return true;
    } catch (err) { return false; }
  }

  let W = 0, H = 0, PX = 1, LAM = 150;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    PX = Math.min(window.devicePixelRatio || 1, 1.5);
    LAM = Math.max(90, Math.min(150, W / 9));
    canvas.width = Math.round(W * PX); canvas.height = Math.round(H * PX);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  // the spring: displacement and velocity. Scrolling pushes; the cloth settles.
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const K = 9.0;        // stiffness: a slow, heavy cloth
  const C = 2.2;        // damping: two or three soft swings, then still
  const REST = 0.25;    // below this nothing visibly moves, so stop drawing
  let billow = 0, billowV = 0, swing = 0, swingV = 0, phase = 0;
  let lastY = window.scrollY, lastT = performance.now(), raf = 0, prevT = 0, lost = false;

  function draw() {
    if (lost) return;
    gl.uniform2f(U.uView, W, H);
    gl.uniform1f(U.uPx, PX);
    gl.uniform1f(U.uLam, LAM);
    gl.uniform1f(U.uBillow, billow);
    gl.uniform1f(U.uPhase, phase);
    gl.uniform1f(U.uSwing, swing);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function settle() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; prevT = 0;
    billow = billowV = swing = swingV = 0;
    draw();
  }

  function step(t) {
    const dt = Math.min(0.05, (t - (prevT || t)) / 1000);
    prevT = t;
    billowV += (-K * billow - C * billowV) * dt; billow += billowV * dt;
    swingV += (-K * 0.6 * swing - C * 0.8 * swingV) * dt; swing += swingV * dt;
    phase += dt * 0.9;
    const moving = Math.abs(billow) + Math.abs(billowV) * 0.2 + Math.abs(swing) + Math.abs(swingV) * 0.2;
    if (moving < REST || document.hidden) { settle(); return; }
    draw();
    raf = requestAnimationFrame(step);
  }

  function onScroll() {
    const now = performance.now();
    const dy = window.scrollY - lastY;
    const dt = Math.max(16, now - lastT);
    lastY = window.scrollY; lastT = now;
    if (still.matches || lost || document.hidden) return;
    const speed = Math.max(-4, Math.min(4, dy / dt));       // css px per ms
    // a push, never a jolt: impulses add to the spring's velocity and are capped
    billowV = Math.max(-40, Math.min(40, billowV + speed * 6));
    swingV = Math.max(-30, Math.min(30, swingV + speed * 3.5));
    if (!raf) raf = requestAnimationFrame(step);
  }

  if (!init()) return;
  resize(); draw();
  root.classList.add('drawn');

  let resizeQueued = false;
  addEventListener('resize', () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => { resizeQueued = false; resize(); draw(); });
  });
  addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); });
  still.addEventListener('change', () => { if (still.matches) settle(); });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    root.classList.remove('drawn');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    if (!init()) return;
    resize(); settle();
    root.classList.add('drawn');
  });
})();
