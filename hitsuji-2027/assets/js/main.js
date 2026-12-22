/*!
 * 羊度判定 2027 - 画面の動きと録音
 */
(function ($) {
  'use strict';

  // ---------------- 設定 ----------------
  var SHARE_URL = 'https://cubicdesign.co.jp/nyc/2027/'; // 本番URL
  var MAX_REC_MS = 6000;      // 録音の最長時間
  var MEASURE_MS = 2600;      // 測定中の演出の長さ
  var A = window.SheepAnalyzer;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // 検証用：?sr=0 で音声認識を使わない（iPhoneで録音が無音になる問題の切り分け）
  if (new URLSearchParams(location.search).get('sr') === '0') { SR = null; }
  var params = new URLSearchParams(location.search);
  var DEBUG = params.get('debug') === '1';
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var UA = navigator.userAgent;
  var IS_IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && 'ontouchend' in document);
  // iPhone・iPadは音声認識と録音を同時に使うと録音がほぼ無音になるため、音声認識を使わない（?sr=1 で強制的に使う）
  if (IS_IOS && new URLSearchParams(location.search).get('sr') !== '1') { SR = null; }

  // LINEのアプリ内ブラウザでは、外部ブラウザで開き直す（LINE公式のパラメータ）
  if (/\bLine\//i.test(UA) && params.get('openExternalBrowser') !== '1') {
    params.set('openExternalBrowser', '1');
    location.replace(location.pathname + '?' + params.toString() + location.hash);
    return;
  }
  var IN_APP = /\bLine\/|FBAN|FBAV|Instagram|Twitter|MicroMessenger|YJApp/i.test(UA);

  var $html = $('html');
  var $screens = $('.p-screen');
  var current = null;
  var timers = {};

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function remPx() { return parseFloat(getComputedStyle(document.documentElement).fontSize) || 10; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
  function easeInOut(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function vibrate(ms) { try { if (navigator.vibrate) { navigator.vibrate(ms); } } catch (e) { } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function tween(ms, fn, ease, done) {
    var t0 = performance.now(), over = false;
    if (REDUCED) { ms = 1; }
    function finish() {
      if (over) { return; }
      over = true;
      try { fn(1, 1); } catch (e) { }
      if (done) { done(); }
    }
    function step(now) {
      if (over) { return; }
      var p = clamp((now - t0) / ms, 0, 1);
      if (p >= 1) { finish(); return; }
      try { fn((ease || easeOutCubic)(p), p); } catch (e) { }
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
    // 端末の都合で requestAnimationFrame が止まっても、時間が来たら必ず最後の状態にして終える
    setTimeout(finish, ms + 300);
  }

  // =====================================================================
  //  画面の切り替え
  // =====================================================================
  function show(id, opt) {
    var $next = $('#' + id);
    var $prev = current ? $('#' + current) : $();
    opt = opt || {};
    clearTimeout(timers.idle);
    if ($prev.length && $prev[0] !== $next[0]) {
      $prev.removeClass('is-active is-enter is-idle').addClass('is-leaving');
      setTimeout(function () { $prev.removeClass('is-leaving'); }, 400);
    }
    if (id === 'result') { $html.removeClass('is-fixed').addClass('is-scroll'); } else { $html.removeClass('is-scroll').addClass('is-fixed'); }
    window.scrollTo(0, 0);
    $next.removeClass('is-enter is-idle is-leaving').addClass('is-active');
    void $next[0].offsetWidth; // アニメーションを最初から再生させる
    $next.addClass('is-enter');
    current = id;
    timers.idle = setTimeout(function () { $next.addClass('is-idle'); }, opt.idleDelay || 1300);
    $(document).trigger('screen:' + id);
  }

  // =====================================================================
  //  モーダル（共有・お知らせ）
  // =====================================================================
  var $modal = $('.js-modal');
  function openModal() {
    $modal.prop('hidden', false).removeClass('is-closing');
    void $modal[0].offsetWidth;
    $modal.addClass('is-open');
  }
  function closeModal() {
    if ($modal.prop('hidden')) { return; }
    $modal.removeClass('is-open').addClass('is-closing');
    setTimeout(function () { $modal.prop('hidden', true).removeClass('is-closing is-message'); }, 260);
  }
  function openShare() {
    $modal.removeClass('is-message');
    $('.js-modal-title').text(current === 'result' ? '結果を共有する' : '診断を共有する');
    $('.js-url').val(SHARE_URL);
    $('.js-copy').text('コピー').removeClass('is-done');
    prepareShareImage();
    openModal();
  }
  function showMessage(title, html) {
    $modal.addClass('is-message');
    $('.js-modal-title').text(title);
    $('.js-modal-msg').html(html);
    openModal();
  }
  function copyText(text) {
    var ok = false, $t;
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    function fallback() {
      $t = $('<textarea readonly>').val(text).css({ position: 'fixed', top: 0, left: 0, opacity: 0 }).appendTo('body');
      $t[0].select(); $t[0].setSelectionRange(0, text.length);
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      $t.remove();
      return ok;
    }
    return Promise.resolve(fallback());
  }
  // ---- 結果を画像にする（外部サービスは使わず、ブラウザのcanvasで描く。1080×1350px）----
  var shareData = null, shareImg = { file: null, url: '', busy: false };
  function loadImg(src) {
    return new Promise(function (resolve, reject) { var im = new Image(); im.onload = function () { resolve(im); }; im.onerror = reject; im.src = src; });
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r); ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r); ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.closePath();
  }
  // デザイン（261219 の1080×1350アートボード）から書き出した部品を重ね、レーダーとバーだけをここで描く
  //   部品：assets/img/share/ bg.png（変わらない部分）、comment_00〜10.png（11段階のコメント）、
  //         score_000〜100.png（羊度の数字）、val_000〜100.png（項目の数値）
  var SHARE = {
    dir: 'assets/img/share/',
    radar: { cx: 294.37, cy: 833.76, R: 122, fill: 'rgba(232,129,33,.6)', line: '#ea5504', lw: 2.416, dot: 3.45 },
    bar: { x: 598, w: 279, h: 14, r: 7, ys: [714, 760, 805, 850, 895, 940], color: '#e88121' },
    val: { x: 865.74, ys: [703.94, 749.68, 794.55, 839.43, 884.31, 929.18] },
    score: { x: 400, y: 180 },
    comment: { x: 100, y: 470 },
    // 羊度バッジは数字と一緒に動く（数字＋%の中心は固定、バッジは数字の左に付く）。100%の時からのずれ（px）
    badge: { x: 300, y: 255, shift: [82.5,82.5,82.5,82.5,82.5,82.5,82.5,82.5,82.5,82.5,46.75,46.75,46.75,46.75,46.75,46.75,46.75,46.75,46.75,46.75,35.5,46.75,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,46.75,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,46.75,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,46.75,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,46.75,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,46.75,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,46.75,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,46.75,35.5,35.5,35.5,35.5,35.5,35.5,35.5,35.5,0.0] }
  };
  function pad3(n) { return (n < 10 ? '00' : (n < 100 ? '0' : '')) + n; }
  function buildShareImage(d) {
    var dir = SHARE.dir, total = Math.max(0, Math.min(100, Math.round(d.total))), lv = total >= 100 ? 10 : Math.floor(total / 10);
    var srcs = [dir + 'bg.png', dir + 'comment_' + (lv < 10 ? '0' : '') + lv + '.png', dir + 'score_' + pad3(total) + '.png', dir + 'badge.png'];
    d.axes.forEach(function (a) { srcs.push(dir + 'val_' + pad3(Math.max(0, Math.min(100, Math.round(a.s)))) + '.png'); });
    return Promise.all(srcs.map(loadImg)).then(function (im) {
      var cv = document.createElement('canvas'), ctx = cv.getContext('2d'), k, a, p, w, R = SHARE.radar, B = SHARE.bar;
      cv.width = 1080; cv.height = 1350;
      ctx.drawImage(im[0], 0, 0);
      // レーダーチャート（外側の六角形＝100点。上から時計回りに 長さ・高さ・ふるえ・音色・伸び・抑揚）
      p = d.axes.map(function (ax, i) {
        var ang = -Math.PI / 2 + i * Math.PI / 3, v = Math.max(0, Math.min(100, ax.s)) / 100;
        return [R.cx + Math.cos(ang) * R.R * v, R.cy + Math.sin(ang) * R.R * v];
      });
      ctx.beginPath(); p.forEach(function (q, i) { if (i) { ctx.lineTo(q[0], q[1]); } else { ctx.moveTo(q[0], q[1]); } }); ctx.closePath();
      ctx.fillStyle = R.fill; ctx.fill();
      ctx.strokeStyle = R.line; ctx.lineWidth = R.lw; ctx.lineJoin = 'miter'; ctx.stroke();
      ctx.fillStyle = R.line; p.forEach(function (q) { ctx.beginPath(); ctx.arc(q[0], q[1], R.dot, 0, Math.PI * 2); ctx.fill(); });
      // 項目バー（中身の最大幅279px・高さ14px・両端丸）と数値
      ctx.fillStyle = B.color;
      for (k = 0; k < 6; k++) {
        a = Math.max(0, Math.min(100, d.axes[k].s)); w = B.w * a / 100;
        if (w > 0) { roundRect(ctx, B.x, B.ys[k], w, B.h, Math.min(B.r, w / 2)); ctx.fill(); }
        ctx.drawImage(im[4 + k], SHARE.val.x, SHARE.val.ys[k]);
      }
      ctx.drawImage(im[1], SHARE.comment.x, SHARE.comment.y);
      ctx.drawImage(im[3], SHARE.badge.x + SHARE.badge.shift[total], SHARE.badge.y);
      ctx.drawImage(im[2], SHARE.score.x, SHARE.score.y);
      return new Promise(function (resolve) { cv.toBlob(resolve, 'image/png'); });
    });
  }
  if (DEBUG) { window.__buildShareImage = buildShareImage; }
  function shareText(d) { return '私の羊度は' + d.total + '%！「' + d.head + '」 #羊度判定 #メェ演技 ' + SHARE_URL; }
  function prepareShareImage() {
    var $wrap = $('.js-shareimg'), d = shareData;
    if (!d || current !== 'result') { $wrap.prop('hidden', true); return; }
    $wrap.prop('hidden', false);
    if (shareImg.file && shareImg.total === d.total && shareImg.head === d.head) { return; }
    shareImg.busy = true; shareImg.file = null;
    $('.js-saveimg').prop('disabled', true).text('画像を作っています…');
    buildShareImage(d).then(function (blob) {
      if (shareImg.url) { URL.revokeObjectURL(shareImg.url); }
      shareImg.url = URL.createObjectURL(blob); shareImg.total = d.total; shareImg.head = d.head;
      try { shareImg.file = new File([blob], 'hitsuji-do-' + d.total + '.png', { type: 'image/png' }); } catch (e) { shareImg.file = blob; }
      shareImg.blob = blob;
      $('.js-shareimg-img').attr('src', shareImg.url);
      $('.js-saveimg').prop('disabled', false).text('画像で保存・シェアする');
    }, function () {
      $('.js-saveimg').prop('disabled', true).text('画像を作れませんでした');
    }).then(function () { shareImg.busy = false; });
  }
  $(document).on('click', '.js-saveimg', function () {
    if (!shareImg.blob) { return; }
    var f = shareImg.file, data = { files: [f], text: shareText(shareData) };
    // スマホ：共有シート（写真に保存・LINE・Instagram・Xなど）を開く
    if (f instanceof File && navigator.canShare && navigator.canShare({ files: [f] })) {
      if (!navigator.canShare(data)) { data = { files: [f] }; }
      navigator.share(data).catch(function () { });
      return;
    }
    // パソコンなど：画像をダウンロード
    var a = document.createElement('a'); a.href = shareImg.url; a.download = 'hitsuji-do-' + shareData.total + '.png';
    document.body.appendChild(a); a.click(); a.remove();
  });
  $(document).on('click', '.js-share', function () { openShare(); });
  $(document).on('click', '.js-modal-close', closeModal);
  $(document).on('keydown', function (e) { if (e.key === 'Escape') { closeModal(); } });
  $('.js-url').on('focus click', function () { this.select(); });
  $('.js-copy').on('click', function () {
    var $b = $(this);
    // コピー済み（完了）のときは、押すと閉じる
    if ($b.hasClass('is-done')) { closeModal(); return; }
    copyText(SHARE_URL).then(function (ok) {
      vibrate(10);
      if (ok) { $b.text('完了').addClass('is-done'); return; }
      $b.text('失敗');
      setTimeout(function () { $b.text('コピー'); }, 1800);
    });
  });

  // 押した感触（操作できる要素だけ）
  $(document).on('pointerdown', '.c-pill, .c-start', function () { $(this).addClass('is-pressed'); });
  $(document).on('pointerup pointercancel pointerleave', '.c-pill, .c-start', function () { $(this).removeClass('is-pressed'); });

  // =====================================================================
  //  マイクと音声認識
  // =====================================================================
  var audio = { ctx: null, stream: null, analyser: null, proc: null, td: null, gate: 0.006, noise: 0.002, pcm: [], recording: false };

  function secureEnough() { if (typeof window.isSecureContext === 'boolean') { return window.isSecureContext; } return location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1'; } // isSecureContext：https・localhost・パソコンで直接開いたファイル（Chromeなど）はマイクが使える
  function micErrorMessage(e) {
    var name = (e && e.name) || '', msg;
    if (!secureEnough()) { return 'マイクは https のページでしか使えません。'; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg = 'このブラウザではマイクが使えません。'; }
    else if (name === 'NotAllowedError' || name === 'SecurityError') { msg = 'マイクの使用が許可されていません。<br>ブラウザの設定で、このページのマイクを許可してください。'; }
    else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') { msg = '使えるマイクが見つかりませんでした。'; }
    else if (name === 'NotReadableError' || name === 'TrackStartError') { msg = 'ほかのアプリがマイクを使っている可能性があります。<br>通話や録音のアプリを閉じてから、もう一度お試しください。'; }
    else { msg = 'マイクを開始できませんでした。'; }
    if (IN_APP) { msg += '<br><br>アプリ内のブラウザではマイクが使えないことがあります。<br>右上のメニューから「ブラウザで開く」を選び、SafariまたはChromeで開いてください。'; }
    return msg;
  }

  function micAlive() {
    return audio.stream && audio.stream.getAudioTracks().some(function (t) { return t.readyState === 'live'; }) && audio.ctx && audio.ctx.state !== 'closed';
  }

  function initMic() {
    if (micAlive()) { return audio.ctx.resume(); }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !secureEnough()) { return Promise.reject(new Error('unsupported')); }
    var Ctx = window.AudioContext || window.webkitAudioContext;
    audio.ctx = audio.ctx && audio.ctx.state !== 'closed' ? audio.ctx : new Ctx({ latencyHint: 'interactive' });
    audio.ctx.resume();
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false }).then(function (stream) {
      var ctx = audio.ctx, src = ctx.createMediaStreamSource(stream), mute = ctx.createGain();
      audio.stream = stream;
      audio.analyser = ctx.createAnalyser();
      audio.analyser.fftSize = 2048;
      audio.analyser.smoothingTimeConstant = 0;
      audio.td = new Float32Array(audio.analyser.fftSize);
      audio.proc = ctx.createScriptProcessor(4096, 1, 1);
      mute.gain.value = 0;
      src.connect(audio.analyser);
      src.connect(audio.proc);
      audio.proc.connect(mute);
      mute.connect(ctx.destination);
      audio.proc.onaudioprocess = function (ev) {
        if (!audio.recording) { return; }
        var input = ev.inputBuffer.getChannelData(0), copy = new Float32Array(input.length);
        copy.set(input);
        audio.pcm.push(copy);
      };
      return ctx.resume().then(calibrate);
    });
  }

  function liveRms() {
    var td = audio.td, s = 0, i;
    audio.analyser.getFloatTimeDomainData(td);
    for (i = 0; i < td.length; i++) { s += td[i] * td[i]; }
    return Math.sqrt(s / td.length);
  }
  function dbFS(v) { return 20 * Math.log(Math.max(1e-8, v)) / Math.LN10; }

  // 周囲の雑音を測って、声とみなす音量の基準を決める
  function calibrate() {
    return new Promise(function (resolve) {
      var samples = [], t0 = performance.now();
      (function loop() {
        samples.push(liveRms());
        if (performance.now() - t0 < 600) { setTimeout(loop, 30); return; }
        samples.sort(function (a, b) { return a - b; });
        audio.noise = clamp(samples[Math.floor(samples.length / 2)] || 0.0015, 0.0005, 0.04);
        audio.gate = Math.pow(10, clamp(dbFS(audio.noise) + 9, -50, -28) / 20);
        resolve();
      })();
    });
  }

  // iPhoneは音声認識の許可を別に聞かれるので、録音前に一度だけ聞いておく
  var srWarmed = false;
  function warmSpeech() {
    if (!SR || srWarmed || !IS_IOS) { return; }
    srWarmed = true;
    try {
      var r = new SR(), done = false;
      r.lang = 'ja-JP';
      var stop = function () { if (done) { return; } done = true; try { r.abort(); } catch (e) { } };
      r.onstart = function () { setTimeout(stop, 150); };
      r.onerror = stop; r.onend = function () { done = true; };
      r.start();
      setTimeout(stop, 2500);
    } catch (e) { }
  }

  // 録音中の音声認識
  var speech = { recog: null, texts: [], interim: '', ended: true, onEnd: null };
  function startSpeech() {
    speech.texts = []; speech.interim = ''; speech.ended = true; speech.recog = null;
    if (!SR) { return; }
    try {
      var r = new SR();
      r.lang = 'ja-JP'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 5;
      r.onresult = function (e) {
        var i, res, alts, j;
        for (i = e.resultIndex; i < e.results.length; i++) {
          res = e.results[i]; alts = [];
          for (j = 0; j < res.length; j++) { alts.push(res[j].transcript); }
          if (res.isFinal) { speech.texts = speech.texts.concat(alts); } else { speech.interim = alts[0] || speech.interim; }
        }
      };
      r.onerror = function () { };
      r.onend = function () { speech.ended = true; if (speech.onEnd) { speech.onEnd(); } };
      speech.ended = false;
      r.start();
      speech.recog = r;
    } catch (e) { speech.ended = true; speech.recog = null; }
  }
  function stopSpeech(maxWait) {
    return new Promise(function (resolve) {
      var finish = function () { speech.onEnd = null; var t = speech.texts.slice(); if (speech.interim) { t.push(speech.interim); } resolve(t); };
      if (!speech.recog || speech.ended) { finish(); return; }
      speech.onEnd = finish;
      try { speech.recog.stop(); } catch (e) { finish(); return; }
      setTimeout(function () { if (speech.onEnd) { finish(); } }, maxWait || 1500);
    });
  }
  function abortSpeech() { try { if (speech.recog) { speech.recog.abort(); } } catch (e) { } speech.recog = null; speech.ended = true; }

  // =====================================================================
  //  01 TOP
  // =====================================================================
  var starting = false;
  $('.js-start').on('click', function () {
    if (starting) { return; }
    starting = true;
    vibrate(12);
    warmSpeech();
    initMic().then(function () {
      starting = false;
      show('rec');
    }, function (e) {
      starting = false;
      showMessage('マイクが使えません', micErrorMessage(e));
    });
  });

  // =====================================================================
  //  03 録音
  // =====================================================================
  var $rec = $('#rec'), $recBtn = $('.js-rec'), $toast = $('.js-toast'), $pulse = $('.js-pulse');
  var jumpImg = $('.js-sheep-jump img')[0];
  var wave = { canvas: $('.js-wave')[0], ctx: null, w: 0, h: 0, dpr: 1, raf: 0, level: 0, prev: null, t0: 0, decaying: false };
  var rec = { active: false, pointerId: null, startedAt: 0, maxTimer: 0, busy: false };

  function sizeWave() {
    var c = wave.canvas, r = c.getBoundingClientRect();
    wave.dpr = Math.min(window.devicePixelRatio || 1, 3);
    wave.w = r.width; wave.h = r.height;
    c.width = Math.round(r.width * wave.dpr); c.height = Math.round(r.height * wave.dpr);
    wave.ctx = c.getContext('2d');
    wave.ctx.setTransform(wave.dpr, 0, 0, wave.dpr, 0, 0);
    wave.ctx.clearRect(0, 0, wave.w, wave.h);
  }
  $(window).on('resize orientationchange', function () { if (current === 'rec') { sizeWave(); } });

  // 声の波を「オシロスコープ」のように描く：毎回同じ位相から描くので、波がその場でうねって見える
  var lp = new Float32Array(2048);
  function computeWavePoints(td, sr, n) {
    var i, k = 6, s = 0, len = td.length, idx = -1, period = 0, crosses = [], start, span, pts = [], peak = 1e-4, pos, a, f, v;
    for (i = 0; i < len; i++) { s += td[i]; if (i >= k) { s -= td[i - k]; } lp[i] = s / Math.min(i + 1, k); }
    for (i = 1; i < len; i++) { if (lp[i - 1] < 0 && lp[i] >= 0) { crosses.push(i); } }
    if (crosses.length >= 3) {
      var d = [];
      for (i = 1; i < crosses.length; i++) { d.push(crosses[i] - crosses[i - 1]); }
      d.sort(function (x, y) { return x - y; });
      period = d[d.length >> 1];
    }
    if (!period || period < sr / 1200 || period > sr / 60) { period = sr / 220; }
    // 倍音を落として、基本の波（うねり）だけを見せる
    k = Math.max(3, Math.round(period / 5)); s = 0;
    for (i = 0; i < len; i++) { s += td[i]; if (i >= k) { s -= td[i - k]; } lp[i] = s / Math.min(i + 1, k); }
    crosses = [];
    for (i = 1; i < len; i++) { if (lp[i - 1] < 0 && lp[i] >= 0) { crosses.push(i); } }
    span = Math.min(period * 3.2, len * 0.7);
    for (i = 0; i < crosses.length; i++) { if (crosses[i] + span < len) { idx = crosses[i]; break; } }
    if (idx < 0) { idx = 0; }
    start = idx;
    for (i = start; i < start + span; i++) { if (Math.abs(lp[i]) > peak) { peak = Math.abs(lp[i]); } }
    for (i = 0; i < n; i++) {
      pos = start + span * i / (n - 1); a = Math.floor(pos); f = pos - a;
      v = lp[a] * (1 - f) + lp[Math.min(a + 1, len - 1)] * f;
      pts.push(v / peak);
    }
    return pts;
  }

  function drawWave(pts, amp) {
    var c = wave.ctx, w = wave.w, h = wave.h, mid = h / 2, n = pts.length, r = remPx(), i;
    var x0 = (w - 37.5 * r) / 2 - 2 * r, x1 = w - x0; // 波はデザインの幅に、少しはみ出す程度に描く
    x0 = Math.max(0, x0); x1 = Math.min(w, x1);
    c.clearRect(0, 0, w, h);
    function path(dx, dy) {
      c.beginPath();
      for (i = 0; i < n; i++) {
        var t = i / (n - 1), x = x0 + (x1 - x0) * t;
        var env = Math.sin(Math.PI * t); // 端に向かって細くする
        env = Math.pow(env, 0.6);
        var y = mid - pts[i] * amp * env;
        if (i === 0) { c.moveTo(x + dx, y + dy); } else { c.lineTo(x + dx, y + dy); }
      }
    }
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.lineWidth = 0.3 * r;
    // 版ズレ（デザインの他の要素と同じ表現）
    c.globalAlpha = 0.55; c.strokeStyle = '#ff00ff'; path(0.22 * r, -0.16 * r); c.stroke();
    c.globalAlpha = 0.95; c.strokeStyle = '#fff100'; path(-0.24 * r, 0.24 * r); c.stroke();
    c.globalAlpha = 1; c.strokeStyle = '#e88121'; path(0, 0); c.stroke();
  }

  function waveLoop(now) {
    var td, rms, target, pts, i, amp, t;
    wave.raf = requestAnimationFrame(waveLoop);
    if (!audio.analyser) { return; }
    rms = liveRms();
    td = audio.td;
    target = rec.active ? clamp((dbFS(rms) - dbFS(audio.gate)) / 24, 0, 1) : 0;
    wave.level += (target - wave.level) * (target > wave.level ? 0.35 : 0.1);
    pts = computeWavePoints(td, audio.ctx.sampleRate, 140);
    if (wave.prev) { for (i = 0; i < pts.length; i++) { pts[i] = wave.prev[i] * 0.35 + pts[i] * 0.65; } }
    wave.prev = pts;
    amp = wave.h * 0.38 * wave.level;
    drawWave(pts, amp);
    // 羊と録音ボタンを音量に合わせて動かす
    t = (now - wave.t0) / 1000;
    shakeSheep(wave.level, target, t);
    $pulse[0].style.transform = 'scale(' + (1 + wave.level * 0.22) + ')';
    $pulse[0].style.opacity = String(wave.level * 0.8);
    if (!rec.active && wave.level < 0.01) {
      cancelAnimationFrame(wave.raf); wave.raf = 0;
      wave.ctx.clearRect(0, 0, wave.w, wave.h);
      $pulse[0].style.opacity = '0';
    }
  }

  // 羊を声に合わせて震わせる：波の振れ幅と同じ値（level）で揺れの大きさを決め、声の強弱（inst）で小刻みに震える
  function shakeSheep(level, inst, t) {
    if (!jumpImg) { return; }
    var j = level * (0.6 + inst * 0.8);
    var x = (Math.sin(t * 47) + Math.sin(t * 31 + 1.3) * 0.6) * 0.12 * j;
    var y = -level * 1.4 - Math.abs(Math.sin(t * 23)) * 0.35 * j;
    var r = -level * 5 + (Math.sin(t * 41 + 0.7) + Math.sin(t * 27) * 0.5) * 2.2 * j;
    jumpImg.style.transform = 'translate(' + x.toFixed(3) + 'rem,' + y.toFixed(3) + 'rem) rotate(' + r.toFixed(2) + 'deg)';
  }

  function resetRec() {
    rec.active = false; rec.busy = false;
    $rec.removeClass('is-recording');
    $recBtn.removeClass('is-holding');
    if (jumpImg) { jumpImg.style.transform = ''; }
    $pulse.css({ opacity: 0 });
    if (wave.ctx) { wave.ctx.clearRect(0, 0, wave.w, wave.h); }
    wave.prev = null; wave.level = 0;
  }

  var toastTimer = 0;
  function toast(html) {
    clearTimeout(toastTimer);
    $toast.html(html).removeClass('is-hide');
    void $toast[0].offsetWidth;
    $toast.addClass('is-show');
    vibrate([20, 60, 20]);
    toastTimer = setTimeout(hideToast, 2600);
  }
  function hideToast() {
    if (!$toast.hasClass('is-show')) { return; }
    $toast.removeClass('is-show').addClass('is-hide');
    setTimeout(function () { $toast.removeClass('is-hide'); }, 320);
  }

  // ---- 確認用（?debug=1）：判定の数値と、録音した声の保存 ----
  var lastRec = null;
  function judgeDbg(texts, feat) {
    var j = A.judge(texts, feat);
    if (DEBUG) { showRecDbg(j, feat); }
    return j;
  }
  function wavBlob(x, sr) {
    var n = x.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), i, s;
    function str(o, t) { for (var q = 0; q < t.length; q++) { v.setUint8(o + q, t.charCodeAt(q)); } }
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (i = 0; i < n; i++) { s = Math.max(-1, Math.min(1, x[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return new Blob([buf], { type: 'audio/wav' });
  }
  function showRecDbg(j, feat) {
    var $b = $('.js-recdbg'), r2 = function (v) { return typeof v === 'number' ? Math.round(v * 100) / 100 : v; };
    if (!$b.length) {
      $b = $('<div class="js-recdbg" style="position:fixed;left:8px;right:8px;bottom:8px;z-index:95;background:rgba(0,0,0,.8);color:#fff;font:11px/1.5 monospace;padding:8px 10px;border-radius:8px;white-space:pre-wrap"></div>').appendTo('body');
      $b.on('click', '.js-recsave', saveRec);
    }
    var txt = '判定: ' + j.kind + (j.heard ? '（' + j.heard + '）' : '') + (j.result ? '  ' + j.result.total + '点' : '') +
      '\nエの割合 ' + r2(feat.eFrac) + '（0.35以上で合格） エの連続 ' + r2(feat.eRun) + '秒（0.10以上）' +
      '\nF1 ' + Math.round(feat.f1 || 0) + 'Hz  F2 ' + Math.round(feat.f2 || 0) + 'Hz  高さ ' + Math.round(feat.f0 || 0) + 'Hz  長さ ' + r2(feat.duration) + '秒';
    $b.html('').text(txt).append('<br><button type="button" class="js-recsave" style="margin-top:6px;padding:6px 12px;border-radius:6px;border:0;background:#fff;color:#000;font:bold 12px sans-serif">この録音を保存</button>');
  }
  function saveRec() {
    if (!lastRec) { return; }
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    var name = 'hitsuji_' + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.wav';
    var blob = wavBlob(lastRec.samples, lastRec.sr), file = null;
    try { file = new File([blob], name, { type: 'audio/wav' }); } catch (e) { }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(function () { }); return; }
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  // 羊以外の声だった時の、録音画面のお知らせ
  var REJECT = { animal: 1, word: 1, notsheep: 1 };
  function rejectHtml(j) {
    if (j.kind === 'animal') { return 'それ、' + esc(j.animal) + 'では？<small>「' + esc(String(j.heard).slice(0, 14)) + '」に聞こえました。</small>'; }
    if (j.kind === 'word') { return 'それ、人間の言葉では？<small>「' + esc(String(j.heard).slice(0, 14)) + '」に聞こえました。</small>'; }
    return 'それ、本当に羊？<small>ボタンを押したまま「メェ～」と鳴いてください。</small>';
  }
  function toastOnRec(html) {
    $rec.removeClass('is-recording');
    rec.busy = false;
    if (jumpImg) { jumpImg.style.transform = ''; }
    toast(html);
  }

  function beginRec(e) {
    if (rec.active || rec.busy || current !== 'rec') { return; }
    if (e && e.cancelable) { e.preventDefault(); }
    if (!micAlive()) {
      // 他のアプリに戻った後などでマイクが止まっていたら、つなぎ直す
      initMic().then(function () { toast('準備ができました！<small>もう一度、ボタンを押しながら鳴いてください。</small>'); }, function (err) { showMessage('マイクが使えません', micErrorMessage(err)); });
      return;
    }
    hideToast();
    audio.ctx.resume();
    rec.active = true;
    rec.pointerId = e && e.pointerId != null ? e.pointerId : null;
    if (rec.pointerId != null) { try { $recBtn[0].setPointerCapture(rec.pointerId); } catch (err) { } }
    audio.pcm = [];
    audio.recording = true;
    startSpeech();
    rec.startedAt = performance.now();
    $rec.addClass('is-recording');
    $recBtn.addClass('is-holding');
    vibrate(15);
    if (!wave.ctx || !wave.w) { sizeWave(); }
    wave.t0 = performance.now();
    if (!wave.raf) { wave.raf = requestAnimationFrame(waveLoop); }
    rec.maxTimer = setTimeout(function () { endRec(); }, MAX_REC_MS);
  }

  function endRec(e) {
    if (!rec.active) { return; }
    if (e && rec.pointerId != null && e.pointerId != null && e.pointerId !== rec.pointerId) { return; }
    clearTimeout(rec.maxTimer);
    rec.active = false;
    rec.busy = true;
    audio.recording = false;
    $recBtn.removeClass('is-holding');
    vibrate(8);

    var chunks = audio.pcm, total = 0, i, samples, off = 0, feat, frames;
    audio.pcm = [];
    for (i = 0; i < chunks.length; i++) { total += chunks[i].length; }
    samples = new Float32Array(total);
    for (i = 0; i < chunks.length; i++) { samples.set(chunks[i], off); off += chunks[i].length; }
    frames = A.analyzeChannel(samples, audio.ctx.sampleRate);
    feat = A.extractFeatures(frames);
    if (DEBUG) { lastRec = { samples: samples, sr: audio.ctx.sampleRate }; }

    var maybeEmpty = (feat.status === 'silent' || feat.duration < 0.25) && !speech.interim && !speech.texts.length;
    if (maybeEmpty) {
      stopSpeech(700).then(function (texts) {
        var j = judgeDbg(texts, feat);
        if (j.kind === 'silent' || j.kind === 'short') {
          toastOnRec(j.kind === 'silent' ? 'あれ？ 声が聞こえませんでした。<small>ボタンを押したまま「メェ～」と鳴いてください。</small>' : 'ちょっと短すぎます。<small>ボタンを押したまま「メェ～」と伸ばしてください。</small>');
          return;
        }
        if (REJECT[j.kind]) { toastOnRec(rejectHtml(j)); return; }
        goMeasure(Promise.resolve(j), feat);
      });
      return;
    }
    // 音声認識が動いていない（iPhoneなど）時と、録音中に動物の名前がもう聞こえている時は、その場で判定してお知らせを出す
    var early = (!speech.recog || speech.ended) ? judgeDbg([], feat) : null;
    if (!early) {
      var heardNow = speech.texts.slice(); if (speech.interim) { heardNow.push(speech.interim); }
      var mm = heardNow.length ? A.matchTexts(heardNow) : null;
      if (mm && mm.type === 'animal') { abortSpeech(); early = { kind: 'animal', animal: mm.animal.name, heard: mm.heard }; }
    }
    if (early && REJECT[early.kind]) { toastOnRec(rejectHtml(early)); return; }
    goMeasure(early ? Promise.resolve(early) : stopSpeech(1500).then(function (texts) { return judgeDbg(texts, feat); }), feat, speech);
  }

  $recBtn.on('pointerdown', beginRec);
  $recBtn.on('pointerup pointercancel lostpointercapture', endRec);
  $recBtn.on('contextmenu', function (e) { e.preventDefault(); });
  // キーボードでも操作できるように（スペース／Enterを押している間だけ録音）
  $recBtn.on('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && !e.originalEvent.repeat) { e.preventDefault(); beginRec(); } });
  $recBtn.on('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); endRec(); } });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && rec.active) {
      clearTimeout(rec.maxTimer); audio.recording = false; abortSpeech(); resetRec();
    }
  });

  $(document).on('screen:rec', function () {
    resetRec();
    $toast.removeClass('is-show is-hide');
    setTimeout(sizeWave, 30);
  });

  // =====================================================================
  //  04 測定
  // =====================================================================
  var STEPS = ['鳴き声の長さを確認中...', '声の高さを測定中...', 'ふるえ具合を分析中...', '音色を照合中...', '羊の鳴き声と比較中...', '最終判定中...'];
  var arcEl = $('.js-arc')[0], CIRC = 2 * Math.PI * 100;
  function setRing(p) {
    arcEl.style.strokeDasharray = (CIRC * p / 100) + ' ' + CIRC;
    $('.p-measure__ring').attr('aria-valuenow', Math.round(p));
  }
  function goMeasure(judgePromise, feat) {
    var stepIdx = -1, $status = $('.js-status'), outcome = null, animDone = false, cancelled = false, finished = false;
    setRing(0);
    $status.text(STEPS[0]);
    setTimeout(function () { show('measure', { idleDelay: 700 }); rec.busy = false; resetRec(); }, 260);
    judgePromise.then(function (j) {
      if (finished || outcome) { return; }
      if (j && REJECT[j.kind]) {
        cancelled = true;
        show('rec');
        setTimeout(function () { toast(rejectHtml(j)); }, 450);
        return;
      }
      outcome = j || { kind: 'ng', reason: 'unknown' }; maybeFinish();
    }, function () { if (!outcome) { outcome = { kind: 'ng', reason: 'unknown' }; } maybeFinish(); });
    // 演出（requestAnimationFrame）が端末の都合で止まっても先へ進めるよう、演出の終わる時刻にタイマーでも完了扱いにする
    setTimeout(function () {
      if (finished || cancelled || animDone) { return; }
      setRing(100);
      animDone = true; maybeFinish();
    }, 600 + MEASURE_MS + 400);
    // 音声認識の終わりの合図が来ない時などに備え、演出が終わって少し待っても結果画面に進んでいなければ、声の響きだけで判定して先へ進む
    setTimeout(function () {
      if (finished || cancelled) { return; }
      if (!outcome) {
        abortSpeech();
        var j;
        try { j = A.judge([], feat); } catch (e) { j = { kind: 'ng', reason: 'unknown' }; }
        if (REJECT[j.kind]) { cancelled = true; show('rec'); setTimeout(function () { toast(rejectHtml(j)); }, 450); return; }
        outcome = j;
      }
      animDone = true; maybeFinish();
    }, 600 + MEASURE_MS + 1500);
    function maybeFinish() {
      if (finished || cancelled || !outcome || !animDone) { return; }
      finished = true;
      setTimeout(function () {
        try { renderResult(outcome, feat); } catch (e) {
          // 表示で万一エラーが出ても止まらないよう、測定不能として結果画面へ進む
          try { renderResult({ kind: 'ng', reason: 'unknown' }, null); } catch (e2) { }
        }
        try { show('result', { idleDelay: 2600 }); } catch (e3) { }
      }, 350);
    }
    setTimeout(function () {
      tween(MEASURE_MS, function (k) {
        var p = k * 100, s = Math.min(STEPS.length - 1, Math.floor(k * STEPS.length));
        setRing(p);
        if (s !== stepIdx) {
          stepIdx = s;
          $status.removeClass('is-swap').text(STEPS[s]);
          void $status[0].offsetWidth;
          $status.addClass('is-swap');
        }
      }, easeInOut, function () { if (cancelled) { return; } animDone = true; vibrate(20); maybeFinish(); });
    }, 600);
  }

  // =====================================================================
  //  05 結果
  // =====================================================================
  var $result = $('#result');
  var CATCH = [
    ['あ', 99.3, 109.3, 0.895, -0.447], ['な', 119.3, 99.1, 0.948, -0.318], ['た', 140.8, 91.8, 0.983, -0.185], ['の', 163.0, 87.5, 0.999, -0.049],
    ['羊', 186.5, 86.3, 0.996, 0.089], ['度', 210.3, 88.4, 0.974, 0.225], ['は', 232.7, 93.5, 0.935, 0.354], ['？', 252.6, 100.8, 0.883, 0.469]
  ];
  (function buildCatch() {
    var html = CATCH.map(function (c, i) {
      var deg = Math.atan2(c[4], c[3]) * 180 / Math.PI;
      return '<span aria-hidden="true" style="--i:' + i + ';left:' + (c[1] / 10) + 'rem;top:' + ((c[2] - 0.88 * 24.42) / 10) + 'rem;transform:rotate(' + deg.toFixed(1) + 'deg)">' + c[0] + '</span>';
    }).join('');
    $('.js-catch').html(html);
  })();

  // レーダーチャート（カード内の座標：幅320・高さ244.2、中心159.5,122.37）
  var RC = { x: 159.5, y: 122.37, R: 101.65, Ri: 100.98 };
  function hexPts(r, vals) {
    var out = [], i, ang, rr;
    for (i = 0; i < 6; i++) {
      ang = -Math.PI / 2 + i * Math.PI / 3;
      rr = vals ? r * vals[i] : r;
      out.push([RC.x + rr * Math.cos(ang), RC.y + rr * Math.sin(ang)]);
    }
    return out;
  }
  function ptsAttr(p) { return p.map(function (q) { return q[0].toFixed(2) + ',' + q[1].toFixed(2); }).join(' '); }
  function buildRadar(withData) {
    var s = '', i, a, b, outer = hexPts(RC.R), inner = hexPts(RC.Ri), ax = hexPts(95.5);
    s += '<polygon points="' + ptsAttr(outer) + '" fill="#ffce92"/>';
    s += '<polygon points="' + ptsAttr(inner) + '" fill="#fff"/>';
    for (i = 0; i < 3; i++) {
      a = ax[i]; b = ax[i + 3];
      s += '<line x1="' + a[0].toFixed(2) + '" y1="' + a[1].toFixed(2) + '" x2="' + b[0].toFixed(2) + '" y2="' + b[1].toFixed(2) + '" stroke="#ffce92" stroke-width="2" stroke-linecap="round" stroke-dasharray="0 5.026"/>';
    }
    if (withData) {
      s += '<polygon class="js-poly" points="' + ptsAttr(hexPts(0)) + '" fill="#e88121" fill-opacity=".62" stroke="#ea5504" stroke-width="1.4" stroke-linejoin="round"/>';
      for (i = 0; i < 6; i++) { s += '<circle class="js-vtx" cx="' + RC.x + '" cy="' + RC.y + '" r="2.5" fill="#ea5504"/>'; }
    }
    $('.js-radar').html(s);
  }
  function animateRadar(vals) {
    var poly = $('.js-poly')[0], dots = $('.js-vtx'), n = vals.length;
    tween(1400, function (k, p) {
      var v = [], i, local, pts;
      for (i = 0; i < n; i++) {
        local = clamp((p - i * 0.06) / (1 - 0.06 * (n - 1)), 0, 1);
        v.push(vals[i] * easeOutBack(local));
      }
      pts = hexPts(RC.Ri, v);
      poly.setAttribute('points', ptsAttr(pts));
      for (i = 0; i < n; i++) { dots[i].setAttribute('cx', pts[i][0].toFixed(2)); dots[i].setAttribute('cy', pts[i][1].toFixed(2)); }
    }, function (t) { return t; });
  }

  function confetti(big) {
    var $c = $('<div class="c-confetti" aria-hidden="true"></div>'), n = big ? 28 : 14, i, ang, d, col = ['#fff100', '#ff00ff', '#e88121', '#fff', '#0081cc'];
    var $num = $('.p-result__num b'), off = $num.offset(), inner = $('.p-result__inner').offset();
    $c.css({ left: off.left - inner.left + $num.outerWidth() / 2, top: off.top - inner.top + $num.outerHeight() / 2 });
    for (i = 0; i < n; i++) {
      ang = Math.random() * Math.PI * 2; d = 6 + Math.random() * (big ? 14 : 9);
      $c.append('<i style="background:' + col[i % col.length] + ';--tx:' + (Math.cos(ang) * d).toFixed(2) + 'rem;--ty:' + (Math.sin(ang) * d).toFixed(2) + 'rem;--r:' + Math.round(Math.random() * 360) + 'deg;animation-delay:' + (Math.random() * 0.15).toFixed(2) + 's;width:' + (0.5 + Math.random() * 0.7).toFixed(2) + 'rem;height:' + (0.5 + Math.random() * 0.7).toFixed(2) + 'rem"></i>');
    }
    $('.p-result__inner').append($c);
    setTimeout(function () { $c.remove(); }, 2000);
  }

  // 100点のときだけ：数字が「100」になった瞬間、100の中央から紙吹雪がバーンと放射状に飛び散り、重力でひらひら落ちていく
  function confettiRain() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }
    var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
    var box = $('.js-num')[0].getBoundingClientRect(), ox = box.left + box.width / 2, oy = box.top + box.height / 2;
    var col = ['#fff100', '#ff00ff', '#e88121', '#ffffff', '#0081cc', '#ffd24a'], html = '', ps = [], i, w, h, star, ang, sp;
    for (i = 0; i < 90; i++) {
      star = i % 5 === 0;                                   // 5枚に1枚はキラッと光る星
      w = star ? 1 + Math.random() * 0.6 : 0.55 + Math.random() * 0.6;
      h = star ? w : w * (1.4 + Math.random() * 0.8);
      html += '<i class="c-rain__p' + (star ? ' is-star' : '') + '" style="width:' + w.toFixed(2) + 'rem;height:' + h.toFixed(2) + 'rem;margin:' + (-h / 2).toFixed(2) + 'rem 0 0 ' + (-w / 2).toFixed(2) + 'rem;--c:' + col[i % col.length] + ';--f:' + (0.5 + Math.random() * 0.8).toFixed(2) + 's"><b></b></i>';
      ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 2;   // 全方向（やや上向きが多くなるよう速さで調整）
      sp = (26 + Math.random() * 42) * (0.75 + 0.25 * -Math.sin(ang)) * rem;
      ps.push({ x: 0, y: 0, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: Math.random() * 360, vr: (Math.random() - 0.5) * 720, sw: Math.random() * Math.PI * 2, sf: 2 + Math.random() * 3, sa: (0.6 + Math.random() * 1.2) * rem });
    }
    var $c = $('<div class="c-rain js-rain" aria-hidden="true"></div>').css({ left: ox, top: oy }).html(html).appendTo('body');
    var els = $c.children().get(), last = performance.now(), t = 0, LIFE = 6.5, G = 34 * rem, DRAG = 2.6, H = window.innerHeight;
    (function step(now) {
      if (!$c[0].parentNode) { return; }
      var dt = Math.min(0.05, (now - last) / 1000), k, p, alive = 0, op, f;
      last = now; t += dt;
      f = Math.exp(-DRAG * dt);
      for (k = 0; k < ps.length; k++) {
        p = ps[k];
        p.vx *= f; p.vy = p.vy * f + G * dt * (p.vy > 9 * rem ? 0.15 : 1);   // 空気抵抗。落ち始めたらゆっくりに
        p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; p.vr *= f;
        var sway = Math.sin(t * p.sf + p.sw) * p.sa * Math.min(1, t / 1.2);  // 落ちながら左右にひらひら
        if (oy + p.y < H + 40) { alive++; }
        els[k].style.transform = 'translate3d(' + (p.x + sway).toFixed(1) + 'px,' + p.y.toFixed(1) + 'px,0) rotate(' + p.r.toFixed(0) + 'deg)';
      }
      op = t > LIFE - 0.8 ? Math.max(0, (LIFE - t) / 0.8) : 1;
      if (op < 1) { $c[0].style.opacity = op; }
      if (t < LIFE && alive) { requestAnimationFrame(step); } else { $c.remove(); }
    })(last);
  }

  var resultTimers = [];
  function renderResult(j, feat) {
    var ng = j.kind !== 'score', head, sub, r, vals, $bars = $('.js-bars');
    resultTimers.forEach(clearTimeout); resultTimers = [];
    $('.js-rain').remove();
    $result.toggleClass('is-ng', ng).removeClass('is-final');
    buildRadar(!ng);
    if (ng) {
      shareData = null;
      if (j.reason === 'animal') { head = 'それ、' + j.animal + 'では？'; sub = '「' + j.heard.slice(0, 14) + '」に聞こえました。'; }
      else if (j.reason === 'word') { head = 'それ、人間の言葉では？'; sub = '「' + j.heard.slice(0, 14) + '」に聞こえました。'; }
      else if (j.reason === 'unanalyzable') { head = '惜しい、もう一声！'; sub = '「メェ」に聞こえたけど、声が遠かったかも・・・'; }
      else { head = 'それ、本当に羊？'; sub = '違う声に聞こえたけど・・・'; }
      $('.js-headline').text(head);
      $('.js-sub').text(sub);
      $bars.empty();
    } else {
      r = j.result;
      head = A.comment(r.total);
      shareData = { total: r.total, head: head[0], sub: head[1], axes: r.axes.map(function (a) { return { label: a.label, s: a.s }; }) };
      $('.js-headline').text(head[0]);
      $('.js-sub').text(head[1]);
      $('.js-num').text('0').attr('data-text', '0');
      $bars.html(r.axes.map(function (a) {
        return '<li class="p-result__bar"><span class="p-result__bar-name">' + esc(a.label) + '</span><span class="p-result__bar-track"><span class="p-result__bar-fill"></span></span><span class="p-result__bar-val">0</span></li>';
      }).join(''));
      vals = r.axes.map(function (a) { return a.s / 100; });
      // 数字・チャート・バーを順番に動かす
      resultTimers.push(setTimeout(function () {
        tween(1500, function (k) {
          var v = Math.round(r.total * k);
          $('.js-num').text(v).attr('data-text', v);
        }, easeOutCubic, function () {
          $result.addClass('is-final');
          vibrate(r.total >= 90 ? [30, 40, 30] : 18);
          if (r.total >= 100) { confettiRain(); } else if (r.total >= 90) { confetti(false); }
        });
      }, 800));
      resultTimers.push(setTimeout(function () { animateRadar(vals); }, 1000));
      $bars.find('.p-result__bar').each(function (i) {
        var $b = $(this), target = r.axes[i].s;
        resultTimers.push(setTimeout(function () {
          $b.find('.p-result__bar-fill').css({ transition: 'width .9s cubic-bezier(.22,1,.36,1)', width: 'calc((100% - .188rem) * ' + (target / 100) + ')' });
          tween(900, function (k) { $b.find('.p-result__bar-val').text(Math.round(target * k)); });
        }, 1300 + i * 110));
      });
    }
    if (DEBUG && feat) {
      $('.js-debug').prop('hidden', false).text(JSON.stringify({ judge: { kind: j.kind, reason: j.reason, heard: j.heard }, sr: !!SR, gate: audio.gate, noise: audio.noise, feat: feat }, function (k, v) { return typeof v === 'number' ? Math.round(v * 1000) / 1000 : v; }, 1));
    }
  }

  $('.js-retry').on('click', function () {
    initMic().then(function () { show('rec'); }, function (e) { showMessage('マイクが使えません', micErrorMessage(e)); });
  });
  $('.js-home').on('click', function () { show('top'); });

  // =====================================================================
  //  確認用（?demo=rec / recording / silent / short / measure / result / share / ng / 100）
  //  マイクを使わずに各画面の見た目を確認できる
  // =====================================================================
  function demo(kind) {
    var fake = function (v) { return { kind: 'score', result: { total: v, axes: A.AXES.map(function (a, i) { return { label: a.label, s: [92, 78, 64, 85, 100, 71][i] }; }) } }; };
    if (kind === 'rec') { show('rec'); return true; }
    if (kind === 'recording') {
      show('rec'); setTimeout(function () { $rec.addClass('is-recording'); $recBtn.addClass('is-holding'); sizeWave(); var pts = []; for (var i = 0; i < 140; i++) { pts.push(Math.sin(i / 139 * Math.PI * 2 * 3.2) * 0.8 + Math.sin(i / 139 * Math.PI * 2 * 9.6) * 0.2); } var t0 = performance.now(); (function demoLoop(now) { if (!$rec.hasClass('is-recording')) { return; } var t = (now - t0) / 1000, lv = clamp(0.62 + 0.22 * Math.sin(t * 2.3) + 0.12 * Math.sin(t * 13), 0, 1), p = [], k; for (k = 0; k < 140; k++) { p.push(Math.sin(k / 139 * Math.PI * 2 * 3.2 + t * 3) * 0.8 + Math.sin(k / 139 * Math.PI * 2 * 9.6 - t * 5) * 0.2); } drawWave(p, wave.h * 0.38 * lv); shakeSheep(lv, lv, t); requestAnimationFrame(demoLoop); })(t0); }, 900); return true;
    }
    // 録音画面のお知らせ（声が聞こえない／短すぎ）。確認しやすいよう出したままにする
    if (kind === 'silent' || kind === 'short') { show('rec'); setTimeout(function () { toast(kind === 'silent' ? 'あれ？ 声が聞こえませんでした。<small>ボタンを押したまま「メェ～」と鳴いてください。</small>' : 'ちょっと短すぎます。<small>ボタンを押したまま「メェ～」と伸ばしてください。</small>'); clearTimeout(toastTimer); }, 1200); return true; }
    if (kind === 'measure') { show('measure'); setRing(75); $('.js-status').text('声の高さを測定中...'); return true; }
    if (kind === 'rain') { kind = '100'; }
    if (kind === 'result' || kind === '100') { var f = fake(kind === '100' ? 100 : 80); if (kind === '100') { f.result.axes.forEach(function (a) { a.s = 100; }); } renderResult(f, null); show('result', { idleDelay: 2600 }); return true; }
    // 結果を共有するポップアップ（80点の結果の上に開く）
    if (kind === 'share') { renderResult(fake(80), null); show('result', { idleDelay: 2600 }); setTimeout(openShare, 1400); return true; }
    if (kind === 'ng') { renderResult({ kind: 'ng', reason: 'unknown' }, null); show('result', { idleDelay: 2600 }); return true; }
    if (kind === 'dog' || kind === 'notsheep') { show('rec'); setTimeout(function () { toast(rejectHtml(kind === 'dog' ? { kind: 'animal', animal: '犬', heard: 'ワンワン' } : { kind: 'notsheep' })); clearTimeout(toastTimer); }, 1200); return true; }
    return false;
  }

  // =====================================================================
  //  羊の基準値づくり（?calibrate=1）：本物の羊の録音ファイルから SHEEP_REF を作る
  // =====================================================================
  function calibrateMode() {
    showMessage('羊の基準値をつくる', '<input type="file" accept="audio/*" multiple class="js-calib-files"><pre class="js-calib-out" style="white-space:pre-wrap;font:1.1rem/1.5 ui-monospace,monospace;margin-top:1rem"></pre>');
    $(document).on('change', '.js-calib-files', function () {
      var files = this.files, Ctx = window.AudioContext || window.webkitAudioContext, ctx = new Ctx(), feats = [], idx = 0, $out = $('.js-calib-out').text('解析中…');
      (function next() {
        if (idx >= files.length) {
          if (!feats.length) { $out.text('有効な鳴き声が見つかりませんでした'); return; }
          var avg = function (k) { return Math.round(A.mean(feats.map(function (f) { return f[k]; })) * 100) / 100; };
          $out.text('// ' + feats.length + '件の録音から算出\nSHEEP_REF = ' + JSON.stringify({ duration: avg('duration'), f0: Math.round(avg('f0')), vibrato: avg('vibrato'), tremolo: avg('tremolo'), centroid: Math.round(avg('centroid')), voiced: Math.min(avg('voiced'), 1), slope: avg('slope') }, null, 2));
          return;
        }
        files[idx++].arrayBuffer().then(function (b) { return ctx.decodeAudioData(b); }).then(function (buf) {
          var f = A.extractFeatures(A.analyzeChannel(buf.getChannelData(0), buf.sampleRate));
          if (f.status === 'ok') { feats.push(f); }
          next();
        }, next);
      })();
    });
  }

  // ---------------- 開始 ----------------
  function boot() {
    var d = params.get('demo') || (location.hash.match(/^#demo-([a-z0-9]+)/) || [])[1];
    if (params.get('calibrate') === '1') { show('top'); calibrateMode(); return; }
    if (d && demo(d)) { return; }
    show('top');
  }
  $(window).on('pageshow', function (e) { if (e.originalEvent.persisted) { resetRec(); } });
  $('.p-screen').removeClass('is-active');
  boot();
})(jQuery);
