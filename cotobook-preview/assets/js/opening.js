/* ==========================================================================
   TOPオープニング（1セッション1回 / ?op で強制再生）
   1. 教育業界専門のタレントファーム / COTOBOOK
   2. リード文
   3. 職種名が奥から手前へ流れてくる（被写界深度ぼかし）
   4. FV（写真フェード）
   ========================================================================== */
(function ($) {
  'use strict';

  var $html = $('html');
  var $op = $('#js-opening');
  var $hero = $('#js-hero');
  if (!$op.length) { return; }

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var KEY = 'cotobook_opening';
  var force = /[?&]op\b/.test(location.search);
  var played = false;
  try { played = sessionStorage.getItem(KEY) === '1'; } catch (e) {}

  var timers = [];
  var rafId = null;
  var finished = false;

  function startHero() {
    $hero.addClass('is-start');
    $(document).trigger('hero:start');
  }

  function finish(fast) {
    if (finished) { return; }
    finished = true;
    for (var i = 0; i < timers.length; i++) { clearTimeout(timers[i]); }
    if (rafId) { cancelAnimationFrame(rafId); }
    try { sessionStorage.setItem(KEY, '1'); } catch (e) {}
    if (fast) { $op.css('transition-duration', '.5s'); }
    $op.addClass('is-done');
    $html.removeClass('is-locked is-opening');
    startHero();
    $(document).trigger('opening:end');
    unbind();
    setTimeout(function () { $op.remove(); }, 1200);
  }

  // 再生しない場合
  if ((played && !force) || reduced) {
    $op.remove();
    $(function () { setTimeout(startHero, 150); });
    return;
  }

  $html.addClass('is-locked is-opening');
  window.scrollTo(0, 0);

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

  function renderWords(travel) {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var pc = vw >= 1024;
    var persp = pc ? 900 : 600;
    var base = pc ? Math.max(vw / 172.8 * 4.4, 30) : Math.max(vw / 375 * 19, 17);
    var focus = -900;
    $op.find('.p-opening__space').css('perspective', persp + 'px');
    for (var i = 0; i < conf.length; i++) {
      var c = conf[i];
      var z = c.z + travel;
      var el = c.el;
      if (z > persp * .8) { el.style.opacity = 0; continue; }
      var blur = Math.min(Math.abs(z - focus) / 110, 14);
      var op = 1;
      if (z < -1900) { op = Math.max(0, 1 - (-1900 - z) / 500); }
      if (z > 120) { op = Math.max(0, 1 - (z - 120) / (persp * .8 - 120)); }
      // 初期位置で画面上の配置・サイズになるよう、奥行きぶん拡大して置く
      var k = (persp - c.z) / persp;
      var xs = c.x * vw * (pc ? 1 : .72) * k;
      var ys = c.y * vh * k;
      el.style.fontSize = (base * c.s * k) + 'px';
      el.style.opacity = op.toFixed(3);
      el.style.filter = 'blur(' + blur.toFixed(1) + 'px)';
      el.style.transform = 'translate(-50%,-50%) translate3d(' + (vw / 2 + xs).toFixed(1) + 'px,' + (vh / 2 + ys).toFixed(1) + 'px,' + z.toFixed(1) + 'px)';
    }
  }

  // 位置(left/top)は 0 基準で translate3d に寄せる
  function runWords(duration) {
    var start = null;
    function travel(p) {
      // ゆっくり漂い → 終盤で一気に手前へ（カメラを通過）
      return p < .55 ? 520 * (p / .55) : 520 + 5600 * Math.pow((p - .55) / .45, 2.4);
    }
    function step(ts) {
      if (!start) { start = ts; }
      var p = Math.min((ts - start) / duration, 1);
      renderWords(travel(p));
      if (p < 1 && !finished) { rafId = requestAnimationFrame(step); }
    }
    rafId = requestAnimationFrame(step);
  }

  /* ---------------- タイムライン ---------------- */
  function at(ms, fn) { timers.push(setTimeout(fn, ms)); }

  renderWords(0);
  at(150, function () { $op.addClass('is-p1'); });
  at(2300, function () { $('#js-op-logo').addClass('is-out'); });
  at(2750, function () { $op.addClass('is-p2'); });
  at(4900, function () { $('#js-op-lead').addClass('is-out'); });
  at(5200, function () { $op.addClass('is-p3'); runWords(3600); });
  at(8500, function () { finish(false); });

  /* ---------------- スキップ ---------------- */
  function skip() { finish(true); }
  function onKey(e) { if (e.keyCode === 27 || e.keyCode === 13 || e.keyCode === 32) { e.preventDefault(); skip(); } }
  function onWheel() { skip(); }
  var touchY = null;
  function onTouchStart(e) { touchY = e.touches[0].clientY; }
  function onTouchMove(e) { if (touchY !== null && Math.abs(e.touches[0].clientY - touchY) > 30) { skip(); } }
  $('#js-op-skip').on('click', skip);
  $op.on('click', skip);
  window.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: true });
  document.addEventListener('keydown', onKey);
  function unbind() {
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('touchstart', onTouchStart);
    window.removeEventListener('touchmove', onTouchMove);
    document.removeEventListener('keydown', onKey);
  }
  $(window).on('resize.opening', function () { if (!finished) { renderWords(0); } });
})(jQuery);
