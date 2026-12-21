/* Wygląd: nowoczesny (domyślny) albo klasyczny.
   Wczytywany w <head>, zanim strona się narysuje, więc nie ma mignięcia nowoczesnego wyglądu.
   Wybór zostaje w localStorage pod kluczem zp:wyglad (bez cookies). Strona zmiennikprawny.pl
   przekazuje go w adresie (?motyw=klasyczny), bo to inna domena z osobną pamięcią przeglądarki.
   W aplikacji (React) przełącznik rysuje sam App.tsx; na stronach z serwera ten skrypt dokłada go do stopki. */
(function () {
  var KEY = 'zp:wyglad', root = document.documentElement, v = null;
  try {
    var params = new URLSearchParams(location.search), q = params.get('motyw');
    if (q === 'klasyczny' || q === 'nowoczesny') {
      localStorage.setItem(KEY, JSON.stringify(q));
      params.delete('motyw');
      var rest = params.toString();
      history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    }
    v = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (e) {}
  if (v === 'klasyczny') root.classList.add('klasyczny');

  function current() { return root.classList.contains('klasyczny') ? 'klasyczny' : 'nowoczesny'; }
  function sync() {
    var c = current();
    document.querySelectorAll('.wyglad-sw button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-wyglad') === c ? 'true' : 'false');
    });
  }
  function set(val) {
    try { localStorage.setItem(KEY, JSON.stringify(val)); } catch (e) {}
    root.classList.toggle('klasyczny', val === 'klasyczny');
    sync();
  }
  function mount() {
    var host = document.querySelector('footer .wrap');
    if (!host || host.querySelector('.wyglad-sw')) return;
    var row = document.createElement('div');
    row.className = 'wyglad-row';
    row.innerHTML = '<span id="wyglad-l">Wygląd:</span>' +
      '<div class="wyglad-sw" role="group" aria-labelledby="wyglad-l">' +
      '<button type="button" data-wyglad="nowoczesny">Nowoczesny</button>' +
      '<button type="button" data-wyglad="klasyczny">Klasyczny</button></div>';
    host.appendChild(row);
    row.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-wyglad]');
      if (b) set(b.getAttribute('data-wyglad'));
    });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
