/* ==========================================================================
   背景：ノイズ（粒子感）＋ゆっくり形を変える光のムラ（WebGL）
   - 全ページ共通。画面に固定した canvas を本文の後ろに置く
   - WebGL が使えない環境では何もしない（黒背景のまま）
   - 動きを減らす設定の端末では 1 枚だけ描いて止める
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- FV の写真にも粒子を重ねる（正規分布のノイズ画像を作って並べる） ---------- */
  (function () {
    var hero = document.querySelector('.p-hero, .p-svch');
    // 下層ページの写真（ヒーローの写真・本文中の写真）にも同じ粒子を重ねる
    var photos = document.querySelectorAll('.p-svch__bg, .page-recruit figure.c-reveal');
    if (!hero && !photos.length) { return; }
    var N = 256, c = document.createElement('canvas');
    c.width = c.height = N;
    var x = c.getContext('2d');
    if (!x) { return; }
    var img = x.createImageData(N, N), d = img.data;
    for (var i = 0; i < N * N; i++) {
      var u1 = Math.max(Math.random(), 1e-6), u2 = Math.random();
      var g = Math.sqrt(-2 * Math.log(u1)) * Math.cos(6.2831853 * u2);
      var v = Math.max(0, Math.min(255, Math.round(128 + g * 34)));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
      d[i * 4 + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    var url = 'url(' + c.toDataURL('image/png') + ')';
    function grain(cls) {
      var el = document.createElement('div');
      el.className = cls;
      el.setAttribute('aria-hidden', 'true');
      el.style.backgroundImage = url;
      return el;
    }
    if (hero) { hero.insertBefore(grain('c-grain'), hero.querySelector('.p-hero__body, .p-svch__body')); }
    for (var k = 0; k < photos.length; k++) { photos[k].appendChild(grain('c-grain c-grain--in')); }
  })();

  var canvas = document.createElement('canvas');
  canvas.className = 'c-bg';
  canvas.setAttribute('aria-hidden', 'true');
  var gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, premultipliedAlpha: false, preserveDrawingBuffer: false }) ||
           canvas.getContext('experimental-webgl');
  if (!gl) { return; }

  var VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FS = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform vec2 r;uniform float t;uniform float g;uniform float fr;',
    // 粒子用の乱数（縞や格子の出ないハッシュ）
    'float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}',
    'float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);',
    ' return mix(mix(h(i),h(i+vec2(1.,0.)),u.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),u.x),u.y);}',
    'float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<4;i++){v+=a*n(p);p=m*p;a*=.5;}return v;}',
    'void main(){',
    ' vec2 uv=gl_FragCoord.xy/r;',
    ' vec2 p=(gl_FragCoord.xy-.5*r)/min(r.x,r.y)*.95;',
    // 2段の歪ませ（ドメインワープ）で、うねるように形を変える
    ' vec2 q=vec2(fbm(p+vec2(0.,t*.045)),fbm(p+vec2(5.2,1.3)-t*.035));',
    ' vec2 s=vec2(fbm(p+2.2*q+vec2(1.7,9.2)+t*.025),fbm(p+2.2*q+vec2(8.3,2.8)-t*.02));',
    ' float f=fbm(p+2.4*s);',
    ' float l=smoothstep(.20,.55,f);',
    ' l=pow(l,1.6);',
    ' vec3 c=mix(vec3(.045,.044,.043),vec3(.40,.395,.385),l);',
    // 画面の端は暗く
    ' float vg=smoothstep(1.15,.25,length(uv-.5)*1.35);',
    ' c*=.6+.4*vg;',
    // フィルムの粒子（毎フレーム変わる）
    // 正規分布（ガウス）の粒子：一様乱数2つから Box-Muller 法で作る
    ' float u1=max(h3(vec3(gl_FragCoord.xy,fr)),1e-4);',
    ' float u2=h3(vec3(gl_FragCoord.xy+vec2(17.31,43.7),fr+7.13));',
    ' float gn=sqrt(-2.*log(u1))*cos(6.2831853*u2);',
    ' c+=gn*g;',
    ' gl_FragColor=vec4(c,1.);',
    '}'
  ].join('\n');

  function sh(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  }
  var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) { return; }
  var pr = gl.createProgram();
  gl.attachShader(pr, vs);
  gl.attachShader(pr, fs);
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { return; }
  gl.useProgram(pr);
  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(pr, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  var uR = gl.getUniformLocation(pr, 'r'), uT = gl.getUniformLocation(pr, 't'), uG = gl.getUniformLocation(pr, 'g'), uF = gl.getUniformLocation(pr, 'fr');

  document.body.insertBefore(canvas, document.body.firstChild);

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var w = 0, h = 0, lastW = 0;
  function size() {
    // 背景はぼかしなので画面の画素数のままで十分（大画面は上限を設けて軽く）
    var cw = window.innerWidth, ch = window.innerHeight;
    if (cw === lastW && Math.abs(ch - h) < 120 && w) { return; }
    lastW = cw;
    var k = Math.min(1, 1920 / cw);
    w = Math.round(cw * k);
    h = Math.round(ch * k);
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(uR, w, h);
    gl.uniform1f(uG, w < 700 ? .022 : .026); // 粒子の強さ（標準偏差）
  }

  var t0 = Date.now() / 1000 % 1000, last = 0, frame = 0;
  function draw(now) {
    if (!reduced) { window.requestAnimationFrame(draw); }
    // 30fps 程度に間引く
    if (now && now - last < 32) { return; }
    last = now || 0;
    frame = (frame + 1) % 997;
    gl.uniform1f(uF, frame);
    gl.uniform1f(uT, t0 + (now || 0) / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  size();
  window.addEventListener('resize', function () { size(); if (reduced) { draw(0); } });
  if (reduced) { draw(0); } else { window.requestAnimationFrame(draw); }
})();
