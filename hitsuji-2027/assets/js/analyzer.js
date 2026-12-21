/*!
 * 羊度判定 2027 - 音声解析・採点・鳴き声判別
 * 画面操作は main.js。ここは計算だけを行う（ブラウザとNodeの両方で動く）。
 */
(function (root) {
  'use strict';

  // =====================================================================
  //  羊の参照プロファイル
  //  ?calibrate=1 で本物の羊の録音から作った値に差し替えられる
  // =====================================================================
  // 2026-12-11 本物の羊の鳴き声（audiostockのサンプル4本・26鳴き）から計測した値
  //   羊ごとの差が大きい（大人の羊〜子羊）ため、本物の羊の20〜80%の範囲に入っていれば満点、外れた分だけ減点
  var SHEEP_REF = {
    duration: 0.76,  // 鳴き声の長さ（秒・中央値）
    f0: 178,         // 声の高さ（中央値・Hz）
    f0Lo: 169,       // 声の高さの範囲（20%）
    f0Hi: 351,       // 声の高さの範囲（80%）
    vibrato: 0.22,   // 音程のふるえ（細かい揺れの標準偏差・半音・中央値）
    tremolo: 1.0,    // 音量のふるえ（細かい揺れの標準偏差・dB・中央値）
    centroid: 1336,  // 音色の明るさ（スペクトル重心・Hz・中央値）
    cenLo: 1029,     // 音色の範囲（20%）
    cenHi: 2479,     // 音色の範囲（80%）
    voiced: 0.23,    // 伸び（声が途切れずに出ている割合・10%。これ以上なら満点）
    slope: -0.54,    // 抑揚（後半30%と前半30%の音程差・半音・中央値）
    // 本物の羊の20〜80%の範囲（この中なら満点）
    durLo: 0.53, durHi: 1.23,
    vibLo: 0.11, vibHi: 0.30,
    tremLo: 0.63, tremHi: 1.60,
    slopeLo: -1.16, slopeHi: 0.28
  };
  var E_VOWEL_THRESHOLD = -4; // （旧）「エ」の母音らしさのしきい値（dB）。参考値として残す
  // 羊以外の声をはじく基準（音声認識が使えない時。iPhoneなど）
  //   羊の声と認めるのは「エ」の響きが声の半分以上を占め、0.12秒以上続いた時だけ。それ以外は結果に進めない
  var E_FRAC_MIN = 0.35, E_RUN_MIN = 0.10; // 2026-12-21 スタッフの試用で厳しすぎたため緩めた（旧 0.5 / 0.12、範囲も少し広げた）
  var FFT_N = 2048;
  var FRAME_RATE = 60;

  // ---------------- 基本関数 ----------------
  function mean(a) { var s = 0, i; for (i = 0; i < a.length; i++) { s += a[i]; } return s / Math.max(a.length, 1); }
  function median(a) {
    var b = a.slice().sort(function (x, y) { return x - y; }), h = b.length >> 1;
    if (!b.length) { return 0; }
    return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2;
  }
  function std(a) {
    var m = mean(a), s = 0, i;
    for (i = 0; i < a.length; i++) { s += (a[i] - m) * (a[i] - m); }
    return Math.sqrt(s / Math.max(a.length, 1));
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function movingAvg(v, t, half) {
    var out = [], i, j, s, c;
    for (i = 0; i < v.length; i++) {
      s = 0; c = 0;
      for (j = 0; j < v.length; j++) { if (Math.abs(t[j] - t[i]) <= half) { s += v[j]; c++; } }
      out.push(s / c);
    }
    return out;
  }

  // ---------------- FFT ----------------
  function makeFFT(N) {
    var bits = Math.log(N) / Math.LN2, rev = new Uint32Array(N), i, b, r, x;
    for (i = 0; i < N; i++) { r = 0; x = i; for (b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
    var cs = new Float32Array(N / 2), sn = new Float32Array(N / 2), win = new Float32Array(N);
    for (i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); }
    for (i = 0; i < N; i++) { win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)); }
    var re = new Float32Array(N), im = new Float32Array(N), pow = new Float32Array(N / 2);
    return function (input) {
      var size, half, step, j, k, a, bb, tr, ti;
      for (i = 0; i < N; i++) { re[rev[i]] = input[i] * win[i]; im[rev[i]] = 0; }
      for (size = 2; size <= N; size <<= 1) {
        half = size >> 1; step = N / size;
        for (i = 0; i < N; i += size) {
          for (j = 0; j < half; j++) {
            k = j * step; a = i + j; bb = a + half;
            tr = re[bb] * cs[k] + im[bb] * sn[k]; ti = -re[bb] * sn[k] + im[bb] * cs[k];
            re[bb] = re[a] - tr; im[bb] = im[a] - ti; re[a] += tr; im[a] += ti;
          }
        }
      }
      for (k = 0; k < N / 2; k++) { pow[k] = re[k] * re[k] + im[k] * im[k]; }
      return pow;
    };
  }
  var fft = makeFFT(FFT_N);

  // 正規化自己相関によるピッチ検出（70〜1000Hz）
  function detectPitch(buf, sr) {
    var x = buf, rate = sr, n, i, m, y, minLag, maxLag, W, e0, r, lag, c, e1, bb, best, L, a, b, cc, d, shift;
    if (sr > 32000) {
      n = buf.length >> 1; x = new Float32Array(n);
      for (i = 0; i < n; i++) { x[i] = (buf[2 * i] + buf[2 * i + 1]) * 0.5; }
      rate = sr / 2;
    }
    n = x.length; m = 0;
    for (i = 0; i < n; i++) { m += x[i]; }
    m /= n;
    y = new Float32Array(n);
    for (i = 0; i < n; i++) { y[i] = x[i] - m; }
    minLag = Math.max(2, Math.floor(rate / 1000)); maxLag = Math.min(Math.floor(rate / 70), (n >> 1) - 2);
    W = n - maxLag - 1; e0 = 0;
    for (i = 0; i < W; i++) { e0 += y[i] * y[i]; }
    if (e0 <= 1e-10) { return { f0: 0, clarity: 0 }; }
    r = new Float32Array(maxLag + 2);
    for (lag = minLag; lag <= maxLag + 1; lag++) {
      c = 0; e1 = 0;
      for (i = 0; i < W; i++) { bb = y[i + lag]; c += y[i] * bb; e1 += bb * bb; }
      r[lag] = c / Math.sqrt(e0 * e1 + 1e-12);
    }
    best = -1;
    for (lag = minLag + 1; lag <= maxLag; lag++) { if (r[lag] > best) { best = r[lag]; } }
    if (best < 0.5) { return { f0: 0, clarity: Math.max(best, 0) }; }
    L = -1;
    for (lag = minLag + 1; lag <= maxLag; lag++) {
      if (r[lag] >= 0.9 * best && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) { L = lag; break; }
    }
    if (L < 0) { return { f0: 0, clarity: best }; }
    a = r[L - 1]; b = r[L]; cc = r[L + 1]; d = a - 2 * b + cc;
    shift = d !== 0 ? 0.5 * (a - cc) / d : 0;
    return { f0: rate / (L + shift), clarity: b };
  }

  // 声の響き（フォルマント）をLPCで求める。第1・第2フォルマントの組み合わせで母音（ア・イ・ウ・エ・オ）がわかる
  function lpcFormants(buf, sr) {
    var step = Math.max(1, Math.round(sr / 12000)), fs = sr / step, n = Math.floor(buf.length / step), x = new Float64Array(n), i, j, k, s, prev = 0, v;
    for (i = 0; i < n; i++) { s = 0; for (j = 0; j < step; j++) { s += buf[i * step + j]; } v = s / step; x[i] = v - 0.97 * prev; prev = v; }
    for (i = 0; i < n; i++) { x[i] *= 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (n - 1)); }
    var P = 12, r = new Float64Array(P + 1);
    for (k = 0; k <= P; k++) { s = 0; for (i = k; i < n; i++) { s += x[i] * x[i - k]; } r[k] = s; }
    if (r[0] <= 0) { return null; }
    r[0] *= 1.0001;
    var a = new Float64Array(P + 1), tmp = new Float64Array(P + 1), e = r[0], kk;
    a[0] = 1;
    for (i = 1; i <= P; i++) {
      s = r[i]; for (j = 1; j < i; j++) { s += a[j] * r[i - j]; }
      kk = -s / e; tmp.set(a);
      for (j = 1; j < i; j++) { a[j] = tmp[j] + kk * tmp[i - j]; }
      a[i] = kk; e *= 1 - kk * kk; if (e <= 0) { return null; }
    }
    // Durand-Kerner で多項式 z^P + a1 z^(P-1) + ... + aP の根
    var re = [], im = [], it, nr, ni, dr, di, qr, qi, pr, pi, tr, ti;
    for (i = 0; i < P; i++) { re.push(0.9 * Math.cos(2 * Math.PI * i / P + 0.4)); im.push(0.9 * Math.sin(2 * Math.PI * i / P + 0.4)); }
    for (it = 0; it < 120; it++) {
      var moved = 0;
      for (i = 0; i < P; i++) {
        pr = 1; pi = 0; // Horner
        for (j = 1; j <= P; j++) { tr = pr * re[i] - pi * im[i] + a[j]; ti = pr * im[i] + pi * re[i]; pr = tr; pi = ti; }
        dr = 1; di = 0;
        for (j = 0; j < P; j++) { if (j === i) { continue; } qr = re[i] - re[j]; qi = im[i] - im[j]; tr = dr * qr - di * qi; ti = dr * qi + di * qr; dr = tr; di = ti; }
        v = dr * dr + di * di; if (v < 1e-30) { continue; }
        nr = (pr * dr + pi * di) / v; ni = (pi * dr - pr * di) / v;
        re[i] -= nr; im[i] -= ni; moved += Math.abs(nr) + Math.abs(ni);
      }
      if (moved < 1e-9) { break; }
    }
    var fm = [];
    for (i = 0; i < P; i++) {
      if (im[i] <= 0) { continue; }
      var f = Math.atan2(im[i], re[i]) * fs / (2 * Math.PI), bw = -Math.log(Math.sqrt(re[i] * re[i] + im[i] * im[i])) * fs / Math.PI;
      if (f > 180 && f < fs / 2 - 200 && bw < 500) { fm.push(f); }
    }
    fm.sort(function (p, q) { return p - q; });
    return fm.length >= 2 ? { f1: fm[0], f2: fm[1], f3: fm[2] || 0 } : null;
  }

  // 「エ」の母音らしいフレームか。男女で声の響きの高さが違うため、F2/F1の比と範囲で見る
  //   エ：F1 中くらい・F2 高い（比 3.0〜5.6）／ア：比が小さい／オ：F2が低い／イ：F1が低く比が大きい
  function isEVowel(f1, f2) { var r = f2 / f1; return f1 >= 350 && f1 <= 950 && f2 >= 1650 && f2 <= 3200 && r >= 2.7 && r <= 6.0; }

  // 1フレーム（2048サンプル）の特徴
  function analyzeFrame(buf, sr) {
    var N = buf.length, s = 0, i, k, f, v;
    for (i = 0; i < N; i++) { s += buf[i] * buf[i]; }
    var rms = Math.sqrt(s / N);
    var p = rms > 0.002 ? detectPitch(buf, sr) : { f0: 0, clarity: 0 };
    var pow = fft(buf), binHz = sr / N;
    var num = 0, den = 0, mid = 0, nMid = 0, hi = 0, nHi = 0;
    for (k = 1; k < N / 2; k++) {
      f = k * binHz; v = pow[k];
      if (f >= 100 && f <= 8000) { num += f * v; den += v; }
      if (f >= 650 && f < 1400) { mid += v; nMid++; } else if (f >= 1600 && f < 2800) { hi += v; nHi++; }
    }
    var fm = p.f0 > 0 && p.clarity > 0.7 ? lpcFormants(buf, sr) : null;
    return { rms: rms, f0: p.f0, clarity: p.clarity, centroid: den > 0 ? num / den : 0, mid: mid / Math.max(nMid, 1), hi: hi / Math.max(nHi, 1), f1: fm ? fm.f1 : 0, f2: fm ? fm.f2 : 0 };
  }

  // 録音データ全体 → フレーム列（約60fps）
  function analyzeChannel(ch, sr) {
    var frames = [], hop = Math.round(sr / FRAME_RATE), s, fr;
    for (s = 0; s + FFT_N <= ch.length; s += hop) {
      fr = analyzeFrame(ch.subarray(s, s + FFT_N), sr);
      fr.t = s / sr;
      frames.push(fr);
    }
    return frames;
  }

  // フレーム列 → 特徴量
  function extractFeatures(frames) {
    var i, maxR = 0, thr, a = -1, b = -1, seg, duration, voiced, semisAll, med, keep, st, ts, sm, vib, db, dbs, trem, n3, slope, eIndex;
    if (!frames.length) { return { status: 'silent', duration: 0 }; }
    for (i = 0; i < frames.length; i++) { if (frames[i].rms > maxR) { maxR = frames[i].rms; } }
    if (maxR < 0.006) { return { status: 'silent', duration: 0, peak: maxR }; }
    thr = Math.max(0.004, maxR * 0.12);
    for (i = 0; i < frames.length; i++) { if (frames[i].rms > thr) { if (a < 0) { a = i; } b = i; } }
    seg = frames.slice(a, b + 1);
    duration = seg[seg.length - 1].t - seg[0].t + 1 / FRAME_RATE;
    voiced = seg.filter(function (f) { return f.f0 > 0 && f.clarity > 0.7 && f.rms > thr; });
    if (voiced.length < 5) { return { status: 'unvoiced', duration: duration, peak: maxR }; }
    semisAll = voiced.map(function (f) { return 12 * Math.log(f.f0 / 440) / Math.LN2; });
    med = median(semisAll);
    keep = voiced.filter(function (f, j) { return Math.abs(semisAll[j] - med) < 4; }); // オクターブ誤検出を除外
    st = keep.map(function (f) { return 12 * Math.log(f.f0 / 440) / Math.LN2; });
    ts = keep.map(function (f) { return f.t; });
    sm = movingAvg(st, ts, 0.08);
    vib = std(st.map(function (v, j) { return v - sm[j]; }));
    db = keep.map(function (f) { return 20 * Math.log(f.rms + 1e-9) / Math.LN10; });
    dbs = movingAvg(db, ts, 0.08);
    trem = std(db.map(function (v, j) { return v - dbs[j]; }));
    n3 = Math.max(1, Math.floor(st.length * 0.3));
    slope = mean(st.slice(-n3)) - mean(st.slice(0, n3));
    eIndex = mean(keep.map(function (f) { return 10 * Math.log((f.hi + 1e-14) / (f.mid + 1e-14)) / Math.LN10; }));
    // 「エ」の母音らしさ：大きめの声のフレームで、前後5フレームの中央値の響きがエになっている割合と、エが続いた最長時間
    var isLoudV = function (f) { return f && f.f0 > 0 && f.clarity > 0.7 && f.rms > thr && f.rms >= maxR * 0.3 && f.f1 > 0; };
    var nV = 0, nE = 0, eRunN = 0, eRunBest = 0, f1s = [], f2s = [], w1, w2, k, m1, m2;
    for (i = 0; i < frames.length; i++) {
      if (!isLoudV(frames[i])) { continue; }
      w1 = []; w2 = [];
      for (k = i - 2; k <= i + 2; k++) { if (isLoudV(frames[k])) { w1.push(frames[k].f1); w2.push(frames[k].f2); } }
      m1 = median(w1); m2 = median(w2); f1s.push(m1); f2s.push(m2); nV++;
      if (isEVowel(m1, m2)) { nE++; eRunN++; if (eRunN > eRunBest) { eRunBest = eRunN; } } else { eRunN = 0; }
    }
    var eFrac = nV ? nE / nV : 0, eRun = eRunBest / FRAME_RATE;
    return {
      status: 'ok', duration: duration, f0: 440 * Math.pow(2, median(st) / 12), vibrato: vib, tremolo: trem,
      centroid: median(keep.map(function (f) { return f.centroid; })), voiced: keep.length / seg.length,
      slope: slope, eIndex: eIndex, eFrac: eFrac, eRun: eRun, f1: f1s.length ? median(f1s) : 0, f2: f2s.length ? median(f2s) : 0,
      eLike: eFrac >= E_FRAC_MIN && eRun >= E_RUN_MIN, peak: maxR,
      // 伸び：鳴いている間、最大音量の半分以上を保っている割合
      sustain: seg.filter(function (f) { return f.rms >= maxR * 0.5; }).length / seg.length
    };
  }

  // =====================================================================
  //  採点（超シビア）
  //  ・各項目は「羊の値からのずれ」に対する釣鐘型の点数。許容幅を参考サイトの約半分に絞っている
  //  ・総合点は加重「幾何」平均。1項目でも低いと全体が大きく下がる
  //  ・100点は全項目97点以上、かつ総合99.5以上のときだけ
  // =====================================================================
  function gauss(d, s) { return 100 * Math.exp(-0.5 * (d / s) * (d / s)); }
  function ratioScore(v, ref, sLow, sHigh) { var r = Math.log(Math.max(v, 1e-3) / ref); return gauss(r, r < 0 ? sLow : sHigh); }
  function log2(v) { return Math.log(v) / Math.LN2; }
  // 範囲[lo, hi]からどれだけ外れているか（オクターブ単位）。範囲内なら0
  function bandDist(v, lo, hi) { v = Math.max(v, 1e-3); return v < lo ? log2(lo / v) : (v > hi ? log2(v / hi) : 0); }

  // ---------------------------------------------------------------------
  //  本物の羊の鳴き声（2026-12-11 audiostockサンプル4本から切り出した26鳴き）
  //  [長さ(秒), 高さ(Hz), 音程のふるえ(半音), 音量のふるえ(dB), 音色(Hz), 伸び(割合), 抑揚(半音)]
  //  羊は大人と子羊で声が大きく違うため、平均とは比べず
  //  「いちばん近い本物の羊」との近さで採点する（全項目が同じ羊に近くないと高得点にならない）
  // ---------------------------------------------------------------------
  var SHEEP_SAMPLES = [
    [0.983,351.5,0.071,0.346,2479,0.542,-0.89],[1.283,175,0.082,0.838,1312,0.364,-0.996],[0.75,169.2,0.043,0.679,1322,0.756,-0.355],
    [0.633,208.3,0.265,0.471,1296,0.763,-0.697],[1.617,176.8,0.219,1.427,1350,0.66,1.12],[1.233,171.5,0.057,0.432,1978,0.676,-0.504],
    [1.133,169.4,0.033,0.7,1446,0.765,-0.672],[1.617,171.4,0.208,1.46,1142,0.443,0.28],[0.783,217.6,0.274,0.893,1626,0.83,-0.577],
    [1.133,324.9,0.193,0.632,1099,0.632,0.009],[0.433,267.1,0.387,1.935,946,0.385,0.401],[0.517,163,0.217,0.7,872,0.839,-1.836],
    [0.467,166.4,0.184,1.294,936,0.714,-1.155],[0.45,178.4,0.262,2.167,1029,0.444,-0.169],[0.533,170.3,0.3,1.974,936,0.625,0.491],
    [0.683,171.5,0.234,1.517,1129,0.488,-1.989],[0.733,144.6,0.208,1.604,578,0.182,-4.186],[0.767,180.8,0.113,0.859,1450,0.957,-0.688],
    [0.583,412.1,0.34,2.075,2977,0.457,0.655],[0.533,389.6,0.134,0.984,3007,0.625,-0.061],[1.817,306.2,0.735,1.154,1042,0.183,-0.312],
    [0.85,386.5,0.533,1.07,2714,0.373,-2.28],[0.4,375.9,0.675,1.791,2836,0.542,-3.629],[0.867,394.5,0.286,1.038,2958,0.308,-1.059],
    [0.633,158.6,0.201,0.354,1830,0.789,0.003],[1.567,161.2,0.288,0.528,1727,0.404,2.51]
  ];
  // 各項目の「羊どうしのばらつき」（20〜80%の幅の半分。長さ・高さ・ふるえ・音色は対数）。この幅だけずれると約60点
  var SCALE = { duration: 0.419, f0: 0.366, vibrato: 0.488, tremolo: 0.466, centroid: 0.44, sustain: 0.189, slope: 0.717 };
  function lg(v) { return Math.log(Math.max(v, 1e-3)); }
  function near(a, b, sc) { return gauss((a - b) / sc, 1); }
  var AXES = [
    { key: 'length', label: '長さ', w: 0.15, score: function (f, r) { return near(lg(f.duration), lg(r[0]), SCALE.duration); } },
    { key: 'pitch', label: '高さ', w: 0.15, score: function (f, r) { return near(lg(f.f0), lg(r[1]), SCALE.f0); } },
    { key: 'quaver', label: 'ふるえ', w: 0.25, score: function (f, r) { return 0.6 * near(lg(f.vibrato), lg(r[2]), SCALE.vibrato) + 0.4 * near(lg(f.tremolo), lg(r[3]), SCALE.tremolo); } },
    { key: 'tone', label: '音色', w: 0.15, score: function (f, r) { return near(lg(f.centroid), lg(r[4]), SCALE.centroid); } },
    { key: 'sustain', label: '伸び', w: 0.15, score: function (f, r) { return near(f.sustain == null ? 0.6 : f.sustain, r[5], SCALE.sustain); } },
    { key: 'contour', label: '抑揚', w: 0.15, score: function (f, r) { return near(f.slope, r[6], SCALE.slope); } }
  ];

  function scoreAgainst(f, r) {
    var axes = [], logSum = 0, wSum = 0, i, s, total, minAxis = 100;
    for (i = 0; i < AXES.length; i++) {
      s = clamp(AXES[i].score(f, r), 0, 100);
      axes.push({ key: AXES[i].key, label: AXES[i].label, s: Math.round(s), raw: s });
      logSum += AXES[i].w * Math.log(Math.max(s, 0.5) / 100);
      wSum += AXES[i].w;
      if (s < minAxis) { minAxis = s; }
    }
    total = Math.round(100 * Math.exp(logSum / wSum));
    if (total >= 100 && !(minAxis >= 97)) { total = 99; }
    return { axes: axes, total: clamp(total, 0, 100) };
  }
  // いちばん近い本物の羊を探して採点する（skip：検証用に自分自身を除く番号）
  function scoreFeatures(f, skip) {
    var best = null, i, r;
    for (i = 0; i < SHEEP_SAMPLES.length; i++) {
      if (i === skip) { continue; }
      r = scoreAgainst(f, SHEEP_SAMPLES[i]);
      if (!best || r.total > best.total) { best = r; best.match = i; }
    }
    return best;
  }

  // 点数ごとのコメント
  function comment(p) {
    if (p >= 100) { return ['あなたが羊です！', 'もはや判定の必要がありませんでした。']; }
    if (p >= 90) { return ['ほぼ羊です。', '群れに混ざっても、おそらく誰も気づきません。']; }
    if (p >= 80) { return ['羊の才能があります。', '羊飼いが振り向くレベルです。']; }
    if (p >= 70) { return ['羊の素質があります。', 'あと一声で、群れがざわつきます。']; }
    if (p >= 60) { return ['羊寄りの人間です。', '遠目には羊に見える日が来るかもしれません。']; }
    if (p >= 50) { return ['半分羊、半分人間。', '心は羊、体は人間のままのようです。']; }
    if (p >= 40) { return ['羊に憧れる人間です。', '気持ちは伝わりました。声が追いついていません。']; }
    if (p >= 30) { return ['まだ人間です。', 'もう少し羊になりきってみてください。']; }
    if (p >= 20) { return ['しっかり人間です。', '羊はまだ遠いですが、声は素敵でした。']; }
    if (p >= 10) { return ['羊度はほぼ検出されません。', 'それはそれで立派な人間です。']; }
    return ['完全に人間です。', '来年も人間としてお会いしましょう。'];
  }

  // =====================================================================
  //  鳴き声の判別（音声認識の結果の文字で判定）
  // =====================================================================
  function normText(s) {
    s = String(s).toLowerCase().replace(/[ァ-ヶ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); });
    s = s.replace(/[ぁぃぅぇぉ]/g, function (c) { return { 'ぁ': 'あ', 'ぃ': 'い', 'ぅ': 'う', 'ぇ': 'え', 'ぉ': 'お' }[c]; });
    s = s.replace(/[\sー〜～~、。・!！?？,.「」『』…\-]/g, '');
    return s.replace(/(.)\1+/g, '$1'); // 「めええ」→「めえ」
  }
  var SHEEP_RE = [/めえ|めあ|んめ|まあ|べえ|ばあ|めー|まー/, /^(め|めい|目|芽|姪|べ|ば|ま|me|meh|ba|bah|baa|maa|may|mei)+$/];
  var ANIMALS = [
    { name: '猫', re: [/にゃ|みゃあ|みゃお|meow|nya|猫|ねこ/, /^(みゃ|mew)+$/] },
    { name: '犬', re: [/わん|ばう|woof|wof|bow|犬|いぬ/, /^(わう|wan)+$/] },
    { name: '牛', re: [/^(も|もう|もお|mo|mu)+$/, /牛/] },
    { name: '豚', re: [/ぶひ|ぶう|oink|豚|ぶた/, /^(ぶ|bu)+$/] },
    { name: 'ニワトリ', re: [/こけこ|こけっこ|こっけ|鶏|にわとり|cockadoodle/] },
    { name: 'カラス', re: [/^(か|かあ|かっ|ka|caw)+$/, /からす|烏/] },
    { name: 'アヒル', re: [/があ|ぐわ|くわっ|quack|あひる/, /^(が|ぐわ)+$/] },
    { name: '馬', re: [/ひ+い*ん$|ぶるる|馬|neigh/] },
    { name: 'カエル', re: [/けろ|げろ|蛙|かえる/] },
    { name: 'ネズミ', re: [/ちゅう|^ちゅ$|鼠|ねずみ|squeak/] },
    { name: 'ライオン', re: [/がお|がう|らいおん|roar/] },
    { name: 'ゾウ', re: [/ぱお/] },
    { name: 'サル', re: [/^うっ?き|猿|さる/] },
    { name: 'ゴリラ', re: [/うほ/] },
    { name: 'ハト', re: [/ぽっぽ|くるっぽ|鳩|はと/] },
    { name: 'ウグイス', re: [/ほけきょ|うぐいす/] },
    { name: 'フクロウ', re: [/^(ほう|ほ)+$/, /ふくろう/] }
  ];
  function anyMatch(list, t) { var i; for (i = 0; i < list.length; i++) { if (list[i].test(t)) { return true; } } return false; }

  // 返り値: {type:'sheep'|'animal'|'word', animal?, heard} | null
  function matchTexts(texts) {
    var i, j, t, first = null;
    for (i = 0; i < texts.length; i++) {
      t = normText(texts[i]);
      if (!t) { continue; }
      if (anyMatch(SHEEP_RE, t)) { return { type: 'sheep', heard: texts[i] }; }
      for (j = 0; j < ANIMALS.length; j++) {
        if (anyMatch(ANIMALS[j].re, t)) { return { type: 'animal', animal: ANIMALS[j], heard: texts[i] }; }
      }
    }
    for (i = 0; i < texts.length; i++) { if (normText(texts[i])) { first = texts[i]; break; } }
    return first ? { type: 'word', heard: first } : null;
  }

  // =====================================================================
  //  総合判定：音声認識の文字と音の特徴から、結果の種類を決める
  //  返り値 kind: 'silent' | 'short' | 'score' | 'ng'
  // =====================================================================
  function judge(texts, feat) {
    var voicedOK = feat.status === 'ok', m, sc;
    if (feat.status === 'silent' && !texts.length) { return { kind: 'silent' }; }
    if (feat.duration < 0.25 && !texts.length) { return { kind: 'short' }; }
    m = texts.length ? matchTexts(texts) : null;
    // 羊以外の動物 → 録音画面のお知らせ
    if (m && m.type === 'animal') { return { kind: 'animal', animal: m.animal.name, heard: m.heard }; }
    if (m && m.type === 'sheep') {
      if (voicedOK) { return { kind: 'score', result: scoreFeatures(feat) }; }
      return { kind: 'ng', reason: 'unanalyzable', heard: m.heard };
    }
    if (!voicedOK) { return { kind: 'ng', reason: 'unknown' }; }
    // 文字が取れない（iPhoneなど）、または羊・動物以外の言葉の時は、声の響きで羊の声かを見る
    sc = scoreFeatures(feat);
    if (feat.eLike) { return { kind: 'score', result: sc }; }
    if (m && m.type === 'word') { return { kind: 'word', heard: m.heard }; }
    return { kind: 'notsheep' };
  }

  root.SheepAnalyzer = {
    SHEEP_REF: SHEEP_REF,
    SHEEP_SAMPLES: SHEEP_SAMPLES,
    FFT_N: FFT_N,
    AXES: AXES,
    analyzeFrame: analyzeFrame,
    analyzeChannel: analyzeChannel,
    extractFeatures: extractFeatures,
    scoreFeatures: scoreFeatures,
    comment: comment,
    matchTexts: matchTexts,
    normText: normText,
    judge: judge,
    lpcFormants: lpcFormants,
    isEVowel: isEVowel,
    mean: mean
  };
})(typeof window !== 'undefined' ? window : globalThis);
