/* ==========================================================================
   TOPオープニング（スクロールで進む）
   1. 教育業界専門のタレントファーム / COTOBOOK … 読み込み時に自動で表示
   2. スクロールで社名が手前へ抜け、リード文が奥から手前へ（被写界深度ぼかし）
   3. 続けて職種名が奥から手前へ流れてきて、カメラを通り過ぎる
   4. その下の FV（写真フェード）へ
   ========================================================================== */
(function ($) {
  'use strict';

  var $op = $('#js-opening');
  var $hero = $('#js-hero');
  var heroStarted = false;

  function startHero() {
    if (heroStarted) { return; }
    heroStarted = true;
    $hero.addClass('is-start');
    $(document).trigger('hero:start');
  }

  if (!$op.length) { $(function () { setTimeout(startHero, 150); }); return; }

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    $op.remove();
    $(function () { setTimeout(startHero, 150); });
    return;
  }

  // オープニングはサイトを訪れたとき（ブラウザのタブを開いている間）1回だけ。2回目以降はFVから始める
  var seen = false;
  try { seen = !!window.sessionStorage.getItem('cotobook-op'); window.sessionStorage.setItem('cotobook-op', '1'); } catch (e) {}
  if (seen) {
    $op.remove();
    $(function () { setTimeout(startHero, 150); });
    return;
  }

  var op = $op[0];
  var pin = document.getElementById('js-op-pin');
  var space = document.getElementById('js-op-space');
  var logo = document.getElementById('js-op-logo');
  var lead = document.getElementById('js-op-lead');
  var cue = document.getElementById('js-op-scroll');
  var $skip = $('#js-op-skip');

  // スクロール距離（画面高に対する倍率）
  var DIST = 4.2;

  /* ---------------- 3D 職種ワード ---------------- */
  var words = $op.find('.p-opening__word').get();
  var conf = [];
  // 配置（x,y は画面比 / z は奥行き px / s は文字サイズ倍率）
  var layout = [
    [-.20, -.30, -900, 1.1], [-.22, -.02, -700, 1.3], [.06, -.18, -1150, .8], [.02, .06, -1000, 1], [.24, -.02, -800, 1.2],
    [-.30, .14, -1300, 1], [.12, .26, -950, 1.15], [.0, -.36, -1500, .9], [-.18, .32, -1100, .95], [.30, .30, -1250, 1.1], [.30, -.30, -1700, 1],
    [-.36, -.22, -2900, 1.2], [.20, .10, -3100, 1.1], [-.06, .22, -3300, 1.3], [.36, .08, -3500, 1], [-.28, .02, -3700, 1.2], [.10, -.28, -3900, 1.15],
    [-.12, -.14, -4100, 1], [.26, -.20, -4300, 1.1], [-.34, .28, -4500, 1], [.04, .34, -4700, 1.2], [.18, .02, -4900, 1.3]
  ];
  for (var i = 0; i < words.length; i++) {
    var l = layout[i % layout.length];
    conf.push({ el: words[i], x: l[0], y: l[1], z: l[2], s: l[3] });
  }

  var vw = 0, vh = 0, pc = false, persp = 900, focus = -900, base = 30, lastW = -1;
  var start = 0, dist = 1;

  function layoutStage(force) {
    var w = window.innerWidth;
    // スマホのアドレスバー伸縮では計算し直さない
    if (!force && w === lastW) { return; }
    lastW = w;
    vw = w;
    vh = window.innerHeight;
    pc = vw >= 1024;
    persp = pc ? 900 : 600;
    base = pc ? Math.max(vw / 172.8 * 4.4, 30) : Math.max(vw / 375 * 19, 17);
    op.style.setProperty('--oh', vh + 'px');
    op.style.height = (vh * (1 + DIST)) + 'px';
    pin.style.perspective = persp + 'px';
    space.style.perspective = persp + 'px';
    dist = vh * DIST;
    start = $op.offset().top;
    cur = -1;
  }

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  // 被写界深度：ピント面（focus）から離れるほどぼかす
  function dof(z, f) { return Math.min(Math.abs(z - f) / 110, 14); }

  function setScene(el, z, f, opac) {
    if (opac <= .001) { el.style.opacity = 0; el.style.visibility = 'hidden'; return; }
    el.style.visibility = 'visible';
    // ピント面にあるとき原寸に見えるよう、奥行きぶん拡大して置く
    var k = (persp - f) / persp;
    el.style.transform = 'translate3d(0,0,' + z.toFixed(1) + 'px) scale(' + k.toFixed(4) + ')';
    el.style.filter = 'blur(' + dof(z, f).toFixed(1) + 'px)';
    el.style.opacity = opac.toFixed(3);
  }

  function renderWords(travel) {
    for (var i = 0; i < conf.length; i++) {
      var c = conf[i];
      var z = c.z + travel;
      var el = c.el;
      var o = 1;
      if (z < -1900) { o = Math.max(0, 1 - (-1900 - z) / 500); }
      if (z > 120) { o = Math.max(0, 1 - (z - 120) / (persp * .8 - 120)); }
      if (z > persp * .8 || o <= .001) { el.style.opacity = 0; el.style.visibility = 'hidden'; continue; }
      el.style.visibility = 'visible';
      var k = (persp - c.z) / persp;
      var xs = c.x * vw * (pc ? 1 : .72) * k;
      var ys = c.y * vh * k;
      el.style.fontSize = (base * c.s * k) + 'px';
      el.style.opacity = o.toFixed(3);
      el.style.filter = 'blur(' + dof(z, focus).toFixed(1) + 'px)';
      el.style.transform = 'translate(-50%,-50%) translate3d(' + (vw / 2 + xs).toFixed(1) + 'px,' + (vh / 2 + ys).toFixed(1) + 'px,' + z.toFixed(1) + 'px)';
    }
  }

  // p（0〜1）＝オープニング区間のスクロール進み具合
  function render(p) {
    // 社名：スクロールし始めると手前へ抜けていく
    var a = clamp(p / .1);
    var zl = easeInOut(a) * persp * .85;
    setScene(logo, zl, 0, 1 - clamp((a - .35) / .65));

    // リード文：奥から手前へ → ピント面で少し留まる → 手前へ抜ける
    var b = clamp((p - .06) / .44);
    var zd;
    if (b < .42) { zd = focus - 2600 * (1 - easeOut(b / .42)); }
    else if (b < .72) { zd = focus + 260 * ((b - .42) / .3); }
    else { zd = focus + 260 + (persp * .9 - focus - 260) * Math.pow((b - .72) / .28, 1.8); }
    var ol = 1;
    if (zd < focus - 1500) { ol = Math.max(0, 1 - (focus - 1500 - zd) / 900); }
    if (zd > 100) { ol = Math.max(0, 1 - (zd - 100) / (persp * .75 - 100)); }
    if (b <= 0 || b >= 1) { ol = 0; }
    setScene(lead, zd, focus, ol);

    // 職種名：リード文が抜けるころに奥から現れ、漂ってから一気に手前へ
    var c = clamp((p - .44) / .54);
    var t;
    if (c < .5) { t = -2600 + 3120 * easeOut(c / .5); }
    else { t = 520 + 5600 * Math.pow((c - .5) / .5, 2.4); }
    space.style.visibility = c > 0 ? 'visible' : 'hidden';
    renderWords(t);

    // 案内表示
    cue.classList.toggle('is-show', intro && p < .015);
    $skip.toggleClass('is-hide', p > .97);
  }

  /* ---------------- スクロールで進める（なめらかに追従） ---------------- */
  var cur = -1, target = 0, rafId = null, intro = false, ending = false, done = false;

  // 終わり際はスクロールを止める（勢いで FV を通り過ぎないように）
  var quietTimer = null, releaseAt = 0;
  function block(e) {
    e.preventDefault();
    // 止めた後は、操作が一度途切れるまで（勢いが収まるまで）解除しない
    if (releaseAt) { clearTimeout(quietTimer); quietTimer = setTimeout(release, Math.max(450, releaseAt - Date.now())); }
  }
  function blockKey(e) { if ([32, 33, 34, 35, 36, 38, 40].indexOf(e.keyCode) >= 0) { block(e); } }
  function release() { releaseAt = 0; lock(false); }
  function lock(on) {
    document.documentElement.style.overflow = on ? 'hidden' : '';
    var opt = { passive: false };
    if (on) { window.addEventListener('wheel', block, opt); window.addEventListener('touchmove', block, opt); window.addEventListener('keydown', blockKey, opt); }
    else { window.removeEventListener('wheel', block, opt); window.removeEventListener('touchmove', block, opt); window.removeEventListener('keydown', blockKey, opt); }
  }

  // オープニングを外して FV をページの先頭にする（上へスクロールしても戻らない）
  function finish(keep) {
    if (done) { return; }
    done = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    $(window).off('.opening');
    var y = window.pageYOffset || document.documentElement.scrollTop;
    var h = op.offsetHeight;
    $op.remove();
    window.scrollTo(0, keep ? Math.max(0, y - h) : 0);
    $(window).trigger('resize');
    startHero();
    if (!keep) { releaseAt = Date.now() + 800; quietTimer = setTimeout(release, 800); }
  }

  function readTarget() {
    var y = window.pageYOffset || document.documentElement.scrollTop;
    target = clamp((y - start) / dist);
    // スクロールバー等で一気に下まで飛んだときは、その位置のままオープニングだけ外す
    if (!ending && y > start + dist + vh * .5) { finish(true); return; }
    if (target >= 1 && !ending) {
      ending = true;
      lock(true);
      window.scrollTo(0, start + dist);
    }
  }
  function loop() {
    rafId = null;
    if (done) { return; }
    readTarget();
    if (done) { return; }
    if (cur < 0) { cur = target; }
    var d = target - cur;
    cur = Math.abs(d) < .0004 ? target : cur + d * .12;
    render(cur);
    if (ending && cur >= .995) { finish(false); return; }
    if (cur !== target || ending) { rafId = requestAnimationFrame(loop); }
  }
  function kick() { if (!rafId && !done) { rafId = requestAnimationFrame(loop); } }

  /* ---------------- スキップ：FV へ ---------------- */
  $skip.on('click', function () { lock(true); finish(false); });

  layoutStage(true);
  // アンカー付きで来たとき・オープニングより下で再読み込みしたときは出さない
  if (location.hash || (window.pageYOffset || 0) >= start + dist) { finish(!location.hash); return; }
  render(0);
  // 社名は読み込み時に自動で表示
  setTimeout(function () { $op.addClass('is-p1'); }, 150);
  setTimeout(function () { intro = true; kick(); render(cur < 0 ? 0 : cur); }, 2200);

  $(window).on('scroll.opening', kick);
  $(window).on('resize.opening', function () { layoutStage(false); kick(); });
  $(window).on('load.opening', function () {
    if (done) { return; }
    layoutStage(true);
    if ((window.pageYOffset || 0) >= start + dist) { finish(true); return; }
    kick();
  });
  kick();
})(jQuery);
