/* アクセスの地図：Snazzy Maps「Midnight Commander」スタイル（Google Maps JavaScript API）
   ・API_KEY に Google Maps JavaScript API のキーを入れると、iframe の地図をこのスタイルの地図に置き換えます。
   ・キーが空のあいだは iframe の地図（CSS で暗色に近づけた表示）のままです。 */
(function () {
  'use strict';
  var API_KEY = '';   // ← ここに API キー（1か所だけ）
  var ZOOM = 16;

  // Midnight Commander by Adam Krogh（snazzymaps.com）
  var STYLE = [
    { featureType: 'all', elementType: 'labels.text.fill', stylers: [{ color: '#ffffff' }] },
    { featureType: 'all', elementType: 'labels.text.stroke', stylers: [{ color: '#000000' }, { lightness: 13 }] },
    { featureType: 'administrative', elementType: 'geometry.fill', stylers: [{ color: '#000000' }] },
    { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#144b53' }, { lightness: 14 }, { weight: 1.4 }] },
    { featureType: 'landscape', elementType: 'all', stylers: [{ color: '#08304b' }] },
    { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#0c4152' }, { lightness: 5 }] },
    { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#000000' }] },
    { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#0b434f' }, { lightness: 25 }] },
    { featureType: 'road.arterial', elementType: 'geometry.fill', stylers: [{ color: '#000000' }] },
    { featureType: 'road.arterial', elementType: 'geometry.stroke', stylers: [{ color: '#0b3d51' }, { lightness: 16 }] },
    { featureType: 'road.local', elementType: 'geometry', stylers: [{ color: '#000000' }] },
    { featureType: 'transit', elementType: 'all', stylers: [{ color: '#146474' }] },
    { featureType: 'water', elementType: 'all', stylers: [{ color: '#021019' }] }
  ];

  // 赤い星のマーカー
  var PIN = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="40" viewBox="0 0 30 40">' +
    '<path d="M15 39C15 39 2 23.6 2 14a13 13 0 0 1 26 0c0 9.6-13 25-13 25z" fill="#e0322b" stroke="#a51e18" stroke-width="1.5"/>' +
    '<path d="M15 6.5l2.35 4.76 5.25.76-3.8 3.7.9 5.23L15 18.47l-4.7 2.48.9-5.23-3.8-3.7 5.25-.76z" fill="#fff"/></svg>');

  var maps = document.querySelectorAll('.p-access__map[data-title]');
  if (!API_KEY || !maps.length) { return; }

  window.__cotobookMapInit = function () {
    var g = window.google && window.google.maps;
    if (!g) { return; }
    Array.prototype.forEach.call(maps, function (box) {
      // 緯度経度があればそれを、なければ住所から位置を求める（Geocoding API が必要）
      if (box.getAttribute('data-lat')) {
        draw(box, { lat: parseFloat(box.getAttribute('data-lat')), lng: parseFloat(box.getAttribute('data-lng')) });
      } else if (box.getAttribute('data-address')) {
        new g.Geocoder().geocode({ address: box.getAttribute('data-address') }, function (r, st) {
          if (st === 'OK' && r[0]) { draw(box, r[0].geometry.location); }
        });
      }
    });
    function draw(box, pos) {
      var canvas = document.createElement('div');
      canvas.className = 'p-access__canvas';
      box.appendChild(canvas);
      var map = new g.Map(canvas, {
        center: pos, zoom: ZOOM, styles: STYLE, disableDefaultUI: true, zoomControl: true,
        gestureHandling: 'cooperative', clickableIcons: false, backgroundColor: '#08304b'
      });
      new g.Marker({ position: pos, map: map, title: box.getAttribute('data-title') || '',
        icon: { url: PIN, scaledSize: new g.Size(30, 40), anchor: new g.Point(15, 39) } });
      var frame = box.querySelector('iframe');
      if (frame) { frame.parentNode.removeChild(frame); }
      box.classList.add('is-styled');
    }
  };
  var s = document.createElement('script');
  s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(API_KEY) + '&callback=__cotobookMapInit&loading=async';
  s.async = true;
  document.head.appendChild(s);
})();
