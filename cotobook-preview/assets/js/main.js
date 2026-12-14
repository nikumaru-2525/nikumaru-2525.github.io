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
     ページ内アンカー：なめらかに移動（移動中も行き先の位置を追いかける）
     ------------------------------------------------------------------ */
  function initAnchor() {
    var raf = null;
    function stop() { if (raf) { cancelAnimationFrame(raf); raf = null; } $win.off('.anchor'); }
    function targetY(el) {
      var mt = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      return Math.max(0, Math.min(max, el.getBoundingClientRect().top + window.pageYOffset - mt));
    }
    function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function go(el) {
      stop();
      var from = window.pageYOffset;
      var dist = Math.abs(targetY(el) - from);
      if (reduced || dist < 2) { window.scrollTo(0, targetY(el)); return; }
      var dur = Math.min(1400, Math.max(650, 450 + dist * .12));
      var t0 = null;
      // 利用者がスクロール操作をしたらそこで止める
      $win.on('wheel.anchor touchstart.anchor keydown.anchor', stop);
      function step(now) {
        if (t0 === null) { t0 = now; }
        var p = Math.min(1, (now - t0) / dur);
        window.scrollTo(0, from + (targetY(el) - from) * ease(p));
        if (p < 1) { raf = requestAnimationFrame(step); } else { raf = null; $win.off('.anchor'); }
      }
      raf = requestAnimationFrame(step);
    }
    $(document).on('click', 'a[href*="#"]', function (e) {
      var a = this;
      if (e.isDefaultPrevented() || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { return; }
      if (a.pathname !== location.pathname || a.hostname !== location.hostname || !a.hash || a.hash === '#') { return; }
      var el = document.getElementById(decodeURIComponent(a.hash.slice(1)));
      if (!el) { return; }
      e.preventDefault();
      if (history.pushState) { history.pushState(null, '', a.hash); }
      go(el);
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
    if (!('IntersectionObserver' in window) || reduced) { return; }
    // デザインに合わせ 0 は英字 O で表示
    function ch(d) { return String(d); }
    // 最終の文字幅のまま、各桁が1周だけ縦に送られて止まる（左の桁から少しずつ遅らせて着地）
    function build(el) {
      var final = el.textContent;
      var digits = final.replace(/[^0-9O]/g, '').length;
      var k = 0, html = '';
      for (var i = 0; i < final.length; i++) {
        var c = final.charAt(i);
        if (!/[0-9O]/.test(c)) { html += '<span class="c-odo__sep">' + c + '</span>'; continue; }
        var to = c === 'O' ? 0 : parseInt(c, 10);
        var spins = 1;
        var items = '';
        for (var n = 0; n <= spins * 10 + to; n++) { items += '<span>' + ch(n % 10) + '</span>'; }
        html += '<span class="c-odo"><span class="c-odo__ghost">' + c + '</span><span class="c-odo__win"><span class="c-odo__strip" style="transition-delay:' + (k * .09).toFixed(2) + 's" data-n="' + (spins * 10 + to) + '">' + items + '</span></span></span>';
        k++;
      }
      el.setAttribute('data-final', final);
      el.innerHTML = '<span aria-hidden="true">' + html + '</span>';
      el.classList.add('is-odo');
    }
    function run(el) {
      var strips = el.querySelectorAll('.c-odo__strip');
      for (var i = 0; i < strips.length; i++) {
        strips[i].style.transform = 'translate3d(0,' + (-2 * parseInt(strips[i].getAttribute('data-n'), 10)) + 'em,0)';
      }
      var last = strips[strips.length - 1];
      var done = false;
      function finish() { if (done) { return; } done = true; el.textContent = el.getAttribute('data-final'); el.classList.remove('is-odo'); }
      if (last) { last.addEventListener('transitionend', finish); }
      window.setTimeout(finish, 3000);
    }
    for (var i = 0; i < els.length; i++) { build(els[i]); }
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) {
          io.unobserve(entries[i].target);
          // 初期位置を確定させてから回す
          (function (t) { t.offsetHeight; window.requestAnimationFrame(function () { run(t); }); })(entries[i].target);
        }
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
    setTimeout(function () { $h.addClass('is-start'); $(document).trigger('hero:start'); }, 250);
  }

  /* ------------------------------------------------------------------
     FV キャッチの金の箱：写真と「差の絶対値」（mix-blend-mode: difference）で重ねる
     箱は文字ブロック（重なり順が写真と別）の外に置かないと写真と合成されないため、
     .p-hero 直下に箱を作り、キャッチの各行の位置・大きさに合わせて配置する（全ブラウザ共通）
     ------------------------------------------------------------------ */
  function initHeroDiff() {
    var hero = document.getElementById('js-hero');
    if (!hero) { return; }
    var body = hero.querySelector('.p-hero__body');
    var marks = hero.querySelectorAll('.p-hero__catch .c-mark');
    if (!body || !marks.length) { return; }
    var boxes = [];
    for (var i = 0; i < marks.length; i++) {
      var d = document.createElement('div');
      d.className = 'p-hero__diff p-hero__diff--' + (i + 1);
      d.setAttribute('aria-hidden', 'true');
      hero.insertBefore(d, body);
      boxes.push(d);
    }
    function place() {
      var hr = hero.getBoundingClientRect();
      for (var j = 0; j < marks.length; j++) {
        var r = marks[j].getBoundingClientRect();
        var st = boxes[j].style;
        st.left = (r.left - hr.left) + 'px';
        st.top = (r.top - hr.top) + 'px';
        st.width = r.width + 'px';
        st.height = r.height + 'px';
      }
    }
    hero.classList.add('has-diffbox');
    place();
    $win.on('resize load', place);
    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(place); }
    if (window.ResizeObserver) { new ResizeObserver(place).observe(body); }
    $(hero).find('img').on('load', place);
  }

  /* ------------------------------------------------------------------
     FV スライド（6枚想定）
     ------------------------------------------------------------------ */
  function initHeroSlides() {
    initHeroDiff();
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
      if ($dots.length) {
        $dots.removeClass('is-active');
        void $dots[0].offsetWidth;
        $dots.eq(cur).addClass('is-active');
      }
    }
    function start() {
      if (timer || reduced) { return; }
      timer = setInterval(function () { go(cur + 1); }, INTERVAL);
    }
    function stop() { clearInterval(timer); timer = null; }
    $(document).on('hero:start', start);
    document.addEventListener('visibilitychange', function () { if (document.hidden) { stop(); } else if ($('#js-hero, #js-lhero').hasClass('is-start')) { start(); } });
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
     文字ボックスの下の写真をくり抜く
     文字ボックス自体は透明にし、写真と重なる部分だけ写真を抜く。
     後ろで動く煙の背景がそのまま見えるので、ボックスと背景が完全に一致する
     ------------------------------------------------------------------ */
  function initCutout() {
    var pairs = [['.p-svc__box', '.p-svc__photo'], ['.p-point__body', '.p-point__photo']];
    var list = [];
    pairs.forEach(function (pr) {
      document.querySelectorAll(pr[0]).forEach(function (box) {
        var photo = box.parentElement.querySelector(pr[1]);
        if (photo) { list.push([box, photo]); }
      });
    });
    if (!list.length) { return; }
    // offsetParent 基準の位置（スクロールイン中の transform の影響を受けない）
    function pos(el, base) {
      var x = 0, y = 0, e = el;
      while (e && e !== base) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
      return [x, y];
    }
    function update() {
      list.forEach(function (it) {
        var box = it[0], photo = it[1], base = box.offsetParent;
        var b = pos(box, base), f = pos(photo, base);
        var fw = photo.offsetWidth, fh = photo.offsetHeight;
        var x1 = Math.max(0, b[0] - f[0]), y1 = Math.max(0, b[1] - f[1]);
        var x2 = Math.min(fw, b[0] + box.offsetWidth - f[0]), y2 = Math.min(fh, b[1] + box.offsetHeight - f[1]);
        if (x2 - x1 < 1 || y2 - y1 < 1) { photo.style.clipPath = ''; return; }
        photo.style.clipPath = 'path(evenodd, "M0 0H' + fw + 'V' + fh + 'H0Z M' + x1 + ' ' + y1 + 'H' + x2 + 'V' + y2 + 'H' + x1 + 'Z")';
      });
    }
    update();
    $win.on('resize load', update);
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(update);
      list.forEach(function (it) { ro.observe(it[0]); ro.observe(it[1]); });
    }
    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(update); }
  }

  /* ------------------------------------------------------------------
     アコーディオン（ケーススタディ）
     ------------------------------------------------------------------ */
  function initAccordion() {
    $('.js-acc').each(function () {
      var $acc = $(this);
      var $btn = $acc.find('.c-case__head, .c-q__head');
      // PC・スマホとも閉じた状態から始める（初期表示では開閉の動きは出さない）
      $acc.addClass('is-closed is-init');
      $btn.attr('aria-expanded', 'false');
      setTimeout(function () { $acc.removeClass('is-init'); }, 50);
      $btn.on('click', function () {
        var closed = $acc.toggleClass('is-closed').hasClass('is-closed');
        $btn.attr('aria-expanded', closed ? 'false' : 'true');
      });
    });
  }

  /* ------------------------------------------------------------------
     セレクトボックス：OS標準のプルダウンの代わりにサイトのデザインで表示
     （値は元の select に入れるので、送信・入力チェックはそのまま）
     ------------------------------------------------------------------ */
  function initSelect() {
    $('.p-form__select').each(function (n) {
      var sel = this;
      var $sel = $(sel);
      var id = sel.id || ('sel' + n);
      var $wrap = $('<div class="c-select"></div>');
      var $btn = $('<button type="button" class="c-select__btn" aria-haspopup="listbox" aria-expanded="false"></button>').attr('id', id + '-btn');
      var $val = $('<span class="c-select__val"></span>');
      var $list = $('<ul class="c-select__list" role="listbox" tabindex="-1"></ul>').attr('id', id + '-list');
      var $label = $('label[for="' + id + '"]');
      $btn.append($val).append('<span class="c-select__icon" aria-hidden="true"></span>').attr('aria-controls', id + '-list');
      if ($label.length) {
        $label.attr('id', id + '-label').attr('for', id + '-btn');
        $btn.attr('aria-labelledby', id + '-label ' + id + '-btn');
        $list.attr('aria-labelledby', id + '-label');
      }
      $sel.wrap($wrap);
      $wrap = $sel.parent();
      $sel.addClass('c-select__native').attr({ tabindex: -1, 'aria-hidden': 'true' });
      $wrap.append($btn).append($list);

      var $opts = $();
      $sel.find('option').each(function (i) {
        if (this.value === '') { return; }
        var $li = $('<li class="c-select__opt" role="option"></li>').attr({ id: id + '-opt' + i, 'data-value': this.value, 'aria-selected': 'false' }).text(this.text);
        $list.append($li);
      });
      $opts = $list.children();
      var placeholder = $sel.find('option[value=""]').text() || '選択してください';
      var active = -1;

      function render() {
        var v = $sel.val();
        $val.text(v || placeholder).toggleClass('is-empty', !v);
        $opts.each(function () { $(this).attr('aria-selected', $(this).attr('data-value') === v ? 'true' : 'false'); });
      }
      function setActive(i) {
        if (i < 0 || i >= $opts.length) { return; }
        active = i;
        $opts.removeClass('is-active').eq(i).addClass('is-active');
        $list.attr('aria-activedescendant', $opts.eq(i).attr('id'));
      }
      function open() {
        if ($wrap.hasClass('is-open')) { return; }
        $wrap.addClass('is-open');
        $btn.attr('aria-expanded', 'true');
        var cur = $opts.index($opts.filter('[aria-selected="true"]'));
        setActive(cur < 0 ? 0 : cur);
        $list.focus();
        $(document).on('pointerdown.cselect' + n, function (e) { if (!$.contains($wrap[0], e.target)) { close(false); } });
      }
      function close(focusBtn) {
        if (!$wrap.hasClass('is-open')) { return; }
        $wrap.removeClass('is-open');
        $btn.attr('aria-expanded', 'false');
        $(document).off('pointerdown.cselect' + n);
        if (focusBtn) { $btn.focus(); }
      }
      function choose(i) {
        var v = $opts.eq(i).attr('data-value');
        $sel.val(v).trigger('change');
        render();
        close(true);
      }
      $btn.on('click', function () { if ($wrap.hasClass('is-open')) { close(true); } else { open(); } });
      $btn.on('keydown', function (e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
      $list.on('keydown', function (e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(active + 1, $opts.length - 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(active - 1, 0)); }
        else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
        else if (e.key === 'End') { e.preventDefault(); setActive($opts.length - 1); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
        else if (e.key === 'Escape') { e.preventDefault(); close(true); }
        else if (e.key === 'Tab') { close(false); }
      });
      $list.on('mousemove', '.c-select__opt', function () { setActive($opts.index(this)); });
      $list.on('click', '.c-select__opt', function () { choose($opts.index(this)); });
      $sel.on('change', render);
      render();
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
    var $alert = $('#js-form-alert');
    function clearAlert() { if (!$form.find('.is-error').length && $('#f-agree').prop('checked')) { $alert.removeClass('is-show'); } }
    $form.on('change', '#f-agree', function () { $(this).closest('.p-form__agree').css('color', ''); clearAlert(); });
    $form.on('input change', '.p-form__input, .p-form__select, .p-form__textarea', clearAlert);
    $form.on('submit', function (e) {
      e.preventDefault();
      var ok = true;
      $form.find('[required]').not('[type=checkbox]').each(function () { if (!check($(this))) { ok = false; } });
      var $agree = $('#f-agree');
      if (!$agree.prop('checked')) { ok = false; $agree.closest('.p-form__agree').css('color', '#e58a7a'); }
      else { $agree.closest('.p-form__agree').css('color', ''); }
      $alert.toggleClass('is-show', !ok);
      if (!ok) {
        var $first = $form.find('.is-error').first();
        if ($first.length) { $('html, body').animate({ scrollTop: $first.offset().top - 140 }, 600); $first.find('.c-select__btn, input, textarea').first().focus(); }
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
    var INTRO = .6;   // 固定後、見出し（Message）だけを見せておく距離（画面高に対する比率）
    var SP_HOLD = .5; // SP：本文が出てから、キャッチを動かさずに止めておく距離（画面高に対する比率）
    var pin = sec.querySelector('.p-message__pin');
    var layer = sec.querySelector('.p-message__layer');
    var body = sec.querySelector('.p-message__body');
    var ttl = sec.querySelector('.p-message__ttl');
    var text = sec.querySelector('.p-message__text');
    var prof = sec.querySelector('.p-message__profile');
    var img = sec.querySelector('.p-message__photo img');
    var win = sec.querySelector('.p-message__win') || pin;
    var shift = 0, mh = 0, lastW = 0, reveal = 0, hold = 0, intro = 0, start = 0, over = 0, textH = 0, textTop = 0, winH = 0, soft = 0, pc = false, ticking = false;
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
      intro = reduced ? 0 : mh * INTRO;
      start = (reduced || pc) ? 0 : mh * SP_HOLD;
      sec.style.height = (mh + intro + start + reveal + hold) + 'px';
      body.style.transform = layer.style.transform = '';
      mover = pc ? body : layer;
      textH = text.offsetHeight;
      textTop = text.getBoundingClientRect().top - layer.getBoundingClientRect().top;
      winH = win.clientHeight;
      soft = parseFloat(getComputedStyle(text).getPropertyValue('--soft')) * rem() || 200;
      var bottom = pc ? body.offsetTop + body.offsetHeight + rem() * 7 : layer.offsetHeight + rem() * 6;
      // SP は本文を画面下半分の窓（.p-message__win）の中だけで動かす
      over = Math.max(0, bottom - (pc ? mh : win.clientHeight));
      // PC：読み終わったとき、本文の最終行の下端（仮想ボディ）をプロフィールの黒い箱の下端にぴったり合わせる
      if (pc && prof) {
        var lastP = text.lastElementChild || text;
        var rg = document.createRange();
        rg.selectNodeContents(lastP);
        var rs = rg.getClientRects();
        if (rs.length) {
          var fs = parseFloat(getComputedStyle(lastP).fontSize) || 16;
          var emBottom = rs[rs.length - 1].bottom - fs * .166;
          over = emBottom - prof.getBoundingClientRect().bottom;
        }
      }
      // 画面が縦に長く、本文が最初から箱の下端より上で終わるときは、動かさずにその分だけ下げて置く
      shift = 0;
      if (over < 0) { shift = -over; over = 0; }
      update();
    }
    function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function update() {
      ticking = false;
      var top0 = sec.getBoundingClientRect().top;
      if (top0 > mh * 1.2 || top0 < -(intro + start + reveal + hold + mh)) { return; }
      // 見出しを見せる区間（intro）のぶん、本文の進み具合を後ろへずらす
      var top = top0 + intro;
      // 見出し：写真が画面に入ってきたら出し、固定後 intro ぶんスクロールしたら消す（そこから本文）
      sec.classList.toggle('is-intro', !reduced && top0 < mh * .5 && top > 1);
      // 見出しと本文は、画面に固定されてから（セクションの上端が画面の上端に着いてから）現れる
      var pinned = top <= 1;
      var tm = reduced ? 1 : clamp(-top / reveal);
      // 固定中だけ本文を押し上げる（画面に収まらない分）
      // SP は本文が出てからしばらく（start）キャッチと本文を止めておき、そのあと押し上げる
      var tt = reduced ? 1 : clamp((-top - start) / reveal);
      // PC：時間で上から順に表示／SP：下半分の窓に入ってきた行から表示（流れる位置に合わせる）
      var f = pc ? -soft * .5 + tm * (textH + soft * .5) : over * tt + winH * .82 - textTop - soft * .4;
      // SP も固定されるまでは本文を出さず、固定後に画面の3割ぶんのスクロールでふわっと出す
      if (!pc && !reduced) { f = -soft * .5 + clamp(-top / (mh * .3)) * (f + soft * .5); }
      text.style.setProperty('--f', f.toFixed(1));
      var my = shift - over * tt;
      mover.style.transform = my ? 'translate3d(0,' + my.toFixed(1) + 'px,0)' : '';
      if (!reduced) {
        var tz = clamp((mh - top0) / (mh + intro + start + reveal + hold));
        img.style.transform = 'scale(' + (1.1 - .1 * tz).toFixed(4) + ')';
      }
      ttl.classList.toggle('is-visible', reduced || pinned);
      sec.classList.toggle('is-pinned', reduced || pinned);
      prof.classList.toggle('is-show', pc ? tm > .78 : tt > .7);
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
    initAnchor();
    initHeader();
    initMenu();
    initScrollin();
    initCount();
    initParallax();
    initCta();
    initLowerHero();
    initHeroSlides();
    // オープニング演出のないページ（採用情報）は、読み込み後にFVを開始
    if ($('#js-hero[data-noopening]').length) {
      setTimeout(function () { $('#js-hero').addClass('is-start'); $(document).trigger('hero:start'); }, 250);
    }
    initCardsBar();
    initAccordion();
    initCutout();
    initSelect();
    initForm();
    initMessage();
  });
})(jQuery);
