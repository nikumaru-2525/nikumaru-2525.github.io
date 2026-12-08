/* ==========================================================================
   COTOBOOK main.js（jQuery 2.2.4 / ES5）
   ========================================================================== */
(function ($) {
  'use strict';

  var $win = $(window);
  var $html = $('html');
  var $body = $('body');
  var BP = 1024;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ブレイクポイント判定
  function descriminateBp() {
    return window.innerWidth >= BP ? 'pc' : 'sp';
  }
  window.descriminateBp = descriminateBp;

  /* ------------------------------------------------------------------
     ページ遷移（フェード）
     ------------------------------------------------------------------ */
  function initTransition() {
    window.requestAnimationFrame(function () { $body.addClass('is-loaded'); });
    $win.on('pageshow', function (e) {
      if (e.originalEvent && e.originalEvent.persisted) { $body.removeClass('is-leaving').addClass('is-loaded'); }
    });
    $(document).on('click', 'a[href]', function (e) {
      var a = this;
      var href = a.getAttribute('href');
      if (!href || href.charAt(0) === '#' || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { return; }
      if (/^(mailto:|tel:|javascript:)/.test(href)) { return; }
      if (a.hostname !== location.hostname || a.protocol !== location.protocol) { return; }
      // 同一ページ内アンカー
      if (a.pathname === location.pathname && a.hash) { return; }
      e.preventDefault();
      $body.addClass('is-leaving');
      setTimeout(function () { location.href = a.href; }, reduced ? 0 : 420);
    });
  }

  /* ------------------------------------------------------------------
     ヘッダー（スクロールで背景・下スクロールで隠す）
     ------------------------------------------------------------------ */
  function initHeader() {
    var $hd = $('#js-header');
    var lastY = 0;
    var ticking = false;
    function update() {
      var y = window.pageYOffset;
      $hd.toggleClass('is-scrolled', y > 40);
      if (!$html.hasClass('is-menu-open')) {
        if (y > lastY && y > 400) { $hd.addClass('is-hidden'); }
        else if (y < lastY - 4 || y < 400) { $hd.removeClass('is-hidden'); }
      }
      lastY = y;
      ticking = false;
    }
    $win.on('scroll', function () {
      if (!ticking) { window.requestAnimationFrame(update); ticking = true; }
    });
    update();
  }

  /* ------------------------------------------------------------------
     SPメニュー
     ------------------------------------------------------------------ */
  function initMenu() {
    var $btn = $('#js-menu-btn');
    var $menu = $('#js-menu');
    function close() {
      $html.removeClass('is-menu-open');
      $btn.attr('aria-expanded', 'false');
      $menu.attr('aria-hidden', 'true');
    }
    $btn.on('click', function () {
      var open = !$html.hasClass('is-menu-open');
      $html.toggleClass('is-menu-open', open);
      $btn.attr('aria-expanded', open ? 'true' : 'false');
      $menu.attr('aria-hidden', open ? 'false' : 'true');
      $('#js-header').removeClass('is-hidden');
    });
    $menu.on('click', 'a', function () { close(); });
    $(document).on('keydown', function (e) { if (e.keyCode === 27) { close(); } });
    $win.on('resize', function () { if (descriminateBp() === 'pc') { close(); } });
  }

  /* ------------------------------------------------------------------
     scrollin / is-visible
     ------------------------------------------------------------------ */
  function initScrollin() {
    var targets = document.querySelectorAll('.scrollin, .js-stagger');
    if (!('IntersectionObserver' in window) || reduced) {
      $(targets).addClass('is-visible');
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          entries[i].target.classList.add('is-visible');
          io.unobserve(entries[i].target);
        }
      }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0 });
    for (var i = 0; i < targets.length; i++) { io.observe(targets[i]); }
  }

  /* ------------------------------------------------------------------
     カウントアップ
     ------------------------------------------------------------------ */
  function initCount() {
    var els = document.querySelectorAll('.js-count');
    if (!els.length) { return; }
    // デザインに合わせ 0 は英字 O で表示
    function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',').replace(/0/g, 'O'); }
    function run(el) {
      var to = parseInt(el.getAttribute('data-to'), 10);
      var dur = 2000;
      var start = null;
      function step(ts) {
        if (!start) { start = ts; }
        var p = Math.min((ts - start) / dur, 1);
        var e = 1 - Math.pow(1 - p, 4);
        el.textContent = fmt(Math.round(to * e));
        if (p < 1) { window.requestAnimationFrame(step); }
      }
      window.requestAnimationFrame(step);
    }
    if (!('IntersectionObserver' in window) || reduced) { return; }
    for (var i = 0; i < els.length; i++) { els[i].textContent = 'O'; }
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) { run(entries[i].target); io.unobserve(entries[i].target); }
      }
    }, { threshold: .6 });
    for (var j = 0; j < els.length; j++) { io.observe(els[j]); }
  }

  /* ------------------------------------------------------------------
     パララックス / 透かし文字のドリフト
     ------------------------------------------------------------------ */
  function initParallax() {
    if (reduced) { return; }
    var items = [];
    $('.js-parallax').each(function () { items.push({ el: this, speed: parseFloat(this.getAttribute('data-speed')) || .1, type: 'y' }); });
    $('.js-drift').each(function () { items.push({ el: this, inner: this.querySelector('.c-wm__in'), speed: parseFloat(this.getAttribute('data-drift')) || .05, type: 'x' }); });
    if (!items.length) { return; }
    var ticking = false;
    var vh = window.innerHeight;
    function update() {
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var r = it.el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) { continue; }
        var center = r.top + r.height / 2 - vh / 2;
        if (it.type === 'y') {
          it.el.style.transform = 'translate3d(0,' + (center * -it.speed).toFixed(1) + 'px,0)';
        } else if (it.inner) {
          it.inner.style.transform = 'translate3d(' + (center * it.speed * 3).toFixed(1) + 'px,0,0)';
        }
      }
      ticking = false;
    }
    $win.on('scroll', function () { if (!ticking) { window.requestAnimationFrame(update); ticking = true; } });
    $win.on('resize', function () { vh = window.innerHeight; update(); });
    update();
  }

  /* ------------------------------------------------------------------
     固定CTA（PC：サイドタブ / SP：下部ボタン）
     ------------------------------------------------------------------ */
  function initCta() {
    var $side = $('#js-side-cta');
    var $sp = $('#js-sp-cta');
    var footer = document.getElementById('js-footer');
    var isContact = $body.hasClass('page-contact');
    if (isContact) { $side.remove(); $sp.remove(); return; }
    var ticking = false;
    function update() {
      var y = window.pageYOffset;
      var vh = window.innerHeight;
      var nearFooter = footer && footer.getBoundingClientRect().top < vh;
      // TOPはオープニングを抜けてから表示
      var opEl = document.getElementById('js-opening');
      var ready = !opEl || opEl.getBoundingClientRect().bottom < vh * .5;
      $side.toggleClass('is-show', ready && !nearFooter);
      $sp.toggleClass('is-show', ready && y > vh * .6 && !nearFooter);
      ticking = false;
    }
    $win.on('scroll resize', function () { if (!ticking) { window.requestAnimationFrame(update); ticking = true; } });
    $(document).on('opening:end', update);
    setTimeout(update, 600);
  }

  /* ------------------------------------------------------------------
     下層ヒーローの登場
     ------------------------------------------------------------------ */
  function initLowerHero() {
    var $h = $('#js-lhero');
    if (!$h.length) { return; }
    setTimeout(function () { $h.addClass('is-start'); }, 250);
  }

  /* ------------------------------------------------------------------
     FV スライド（6枚想定）
     ------------------------------------------------------------------ */
  function initHeroSlides() {
    var $slides = $('#js-hero-slides .p-hero__slide');
    var $dots = $('#js-hero-dots span');
    if ($slides.length < 2) { return; }
    var cur = 0;
    var INTERVAL = 6000;
    var timer = null;
    // 2枚目以降は先読み
    $slides.find('img').each(function () { this.loading = 'eager'; });
    function go(n) {
      var $prev = $slides.eq(cur);
      $slides.removeClass('is-prev');
      $prev.removeClass('is-active').addClass('is-prev');
      cur = n % $slides.length;
      var $next = $slides.eq(cur);
      // アニメーションを先頭から再生
      var img = $next.find('img')[0];
      $next.removeClass('is-active');
      void img.offsetWidth;
      $next.addClass('is-active');
      $dots.removeClass('is-active');
      void $dots[0].offsetWidth;
      $dots.eq(cur).addClass('is-active');
    }
    function start() {
      if (timer || reduced) { return; }
      timer = setInterval(function () { go(cur + 1); }, INTERVAL);
    }
    function stop() { clearInterval(timer); timer = null; }
    $(document).on('hero:start', start);
    document.addEventListener('visibilitychange', function () { if (document.hidden) { stop(); } else if ($('#js-hero').hasClass('is-start')) { start(); } });
  }

  /* ------------------------------------------------------------------
     SPサービスカード（スクロール位置バー）
     ------------------------------------------------------------------ */
  function initCardsBar() {
    var wrap = document.getElementById('js-scards');
    var bar = document.getElementById('js-scards-bar');
    if (!wrap || !bar) { return; }
    function update() {
      var max = wrap.scrollWidth - wrap.clientWidth;
      var p = max > 0 ? wrap.scrollLeft / max : 0;
      bar.style.transform = 'translateX(' + (p * 300) + '%)';
    }
    wrap.addEventListener('scroll', update, { passive: true });
    update();
  }

  /* ------------------------------------------------------------------
     アコーディオン（ケーススタディ）
     ------------------------------------------------------------------ */
  function initAccordion() {
    $('.js-acc').each(function () {
      var $acc = $(this);
      var $btn = $acc.find('.c-case__head');
      $btn.on('click', function () {
        var closed = $acc.toggleClass('is-closed').hasClass('is-closed');
        $btn.attr('aria-expanded', closed ? 'false' : 'true');
      });
    });
  }

  /* ------------------------------------------------------------------
     お問い合わせフォーム（入力チェック）
     ------------------------------------------------------------------ */
  function initForm() {
    var $form = $('#js-form');
    if (!$form.length) { return; }
    function check($el) {
      var v = $.trim($el.val());
      var ok = v !== '';
      if (ok && $el.attr('type') === 'email') { ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }
      if (ok && $el.is('[data-tel]')) { ok = /^[0-9０-９\-－\s()+]{10,}$/.test(v); }
      if (ok && $el.is('[data-kana]')) { ok = /^[ぁ-ゖー\s　]+$/.test(v); }
      $el.closest('.p-form__row').toggleClass('is-error', !ok);
      return ok;
    }
    // エラー表示中の項目は入力に合わせて再判定（クリック時のレイアウトずれを避けるため blur では判定しない）
    $form.on('input change', '.p-form__input, .p-form__select, .p-form__textarea', function () {
      var $el = $(this);
      if ($el.closest('.p-form__row').hasClass('is-error')) { check($el); }
    });
    $form.on('change', '#f-agree', function () { $(this).closest('.p-form__agree').css('color', ''); });
    $form.on('submit', function (e) {
      e.preventDefault();
      var ok = true;
      $form.find('[required]').not('[type=checkbox]').each(function () { if (!check($(this))) { ok = false; } });
      var $agree = $('#f-agree');
      if (!$agree.prop('checked')) { ok = false; $agree.closest('.p-form__agree').css('color', '#e58a7a'); }
      else { $agree.closest('.p-form__agree').css('color', ''); }
      if (!ok) {
        var $first = $form.find('.is-error').first();
        if ($first.length) { $('html, body').animate({ scrollTop: $first.offset().top - 140 }, 600); $first.find('input,select,textarea').focus(); }
        return;
      }
      // TODO: 送信処理（送信先未定）
      $form.addClass('is-done');
      $('html, body').animate({ scrollTop: $form.offset().top - 160 }, 600);
    });
  }

  // ------------------------------------------------------------
  // Message：写真をフルスクリーンで固定し、スクロールで本文をフェード表示
  //   表示区間（REVEAL）で本文が上から順に現れ、読み終わったあと
  //   固定区間（HOLD）だけ止まってから次のセクションへ進む
  // ------------------------------------------------------------
  function initMessage() {
    var sec = document.getElementById('message');
    if (!sec) { return; }
    var REVEAL = 1.5; // 画面高に対する比率
    var HOLD = .45;   // 読了後に固定しておく距離（マウスホイール3回ほど）
    var pin = sec.querySelector('.p-message__pin');
    var layer = sec.querySelector('.p-message__layer');
    var body = sec.querySelector('.p-message__body');
    var ttl = sec.querySelector('.p-message__ttl');
    var text = sec.querySelector('.p-message__text');
    var prof = sec.querySelector('.p-message__profile');
    var img = sec.querySelector('.p-message__photo img');
    var mh = 0, lastW = 0, reveal = 0, hold = 0, over = 0, textH = 0, soft = 0, pc = false, ticking = false;
    var mover = layer;

    function rem() { return parseFloat(getComputedStyle(document.documentElement).fontSize) || 10; }
    function layout(force) {
      var w = window.innerWidth;
      // スマホのアドレスバー伸縮では計算し直さない（ガタつき防止）
      if (!force && w === lastW) { return; }
      lastW = w;
      mh = window.innerHeight;
      pc = w >= BP;
      sec.style.setProperty('--mh', mh + 'px');
      reveal = mh * REVEAL;
      hold = mh * HOLD;
      sec.style.height = (mh + reveal + hold) + 'px';
      body.style.transform = layer.style.transform = '';
      mover = pc ? body : layer;
      textH = text.offsetHeight;
      soft = parseFloat(getComputedStyle(text).getPropertyValue('--soft')) * rem() || 200;
      var bottom = pc ? body.offsetTop + body.offsetHeight + rem() * 7 : layer.offsetHeight + rem() * 12;
      over = Math.max(0, bottom - mh);
      update();
    }
    function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function update() {
      ticking = false;
      var top = sec.getBoundingClientRect().top;
      if (top > mh * 1.2 || top < -(reveal + hold + mh)) { return; }
      // 本文のフェードは画面の6割まで来たところから始める
      var tm = reduced ? 1 : clamp((mh * .4 - top) / (reveal + mh * .4));
      // 固定中だけ本文を押し上げる（画面に収まらない分）
      var tt = reduced ? 1 : clamp(-top / reveal);
      var f = -soft * .5 + tm * (textH + soft * .5);
      text.style.setProperty('--f', f.toFixed(1));
      mover.style.transform = over ? 'translate3d(0,' + (-over * tt).toFixed(1) + 'px,0)' : '';
      if (!reduced) {
        var tz = clamp((mh - top) / (mh + reveal + hold));
        img.style.transform = 'scale(' + (1.1 - .1 * tz).toFixed(4) + ')';
      }
      if (top < mh * .6) { ttl.classList.add('is-visible'); }
      prof.classList.toggle('is-show', tm > .78);
    }
    sec.classList.add('is-ready');
    layout(true);
    $win.on('scroll', function () { if (!ticking) { window.requestAnimationFrame(update); ticking = true; } });
    $win.on('resize', function () { layout(false); });
    $win.on('load', function () { layout(true); });
    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(function () { layout(true); }); }
  }

  $(function () {
    initTransition();
    initHeader();
    initMenu();
    initScrollin();
    initCount();
    initParallax();
    initCta();
    initLowerHero();
    initHeroSlides();
    initCardsBar();
    initAccordion();
    initForm();
    initMessage();
  });
})(jQuery);
