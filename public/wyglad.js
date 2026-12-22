/* Wygląd: nowoczesny (domyślny) albo klasyczny.
   Wczytywany w <head>, zanim strona się narysuje, więc nie ma mignięcia nowoczesnego wyglądu.
   Wybór zostaje w localStorage pod kluczem zp:wyglad (bez cookies). Strona zmiennikprawny.pl
   przekazuje go w adresie (?motyw=klasyczny), bo to inna domena z osobną pamięcią przeglądarki.
   W aplikacji (React) przełącznik rysuje sam App.tsx; na stronach z serwera ten skrypt dokłada go do stopki.
   Wygląd klasyczny działa tylko na szerokich ekranach (komputer); na telefonie zawsze nowoczesny, bez przełącznika.
   NA RAZIE UKRYTE: działa tylko w przeglądarce otwartej z ?motyw-test=1 (wyłączenie: ?motyw-test=0),
   App.tsx czyta tę samą flagę (zp:wyglad-test). Dla pozostałych aplikacja wygląda jak dotąd. */
(function () {
  var KEY = 'zp:wyglad', DEV = 'zp:wyglad-test', root = document.documentElement, v = null, dev = false;
  // Adresy testowe (?motyw=…, ?motyw-test=…) i wygląd klasyczny: na razie noindex, Google indeksuje tylko wersję nowoczesną.
  function noindex() {
    var m = document.querySelector('meta[name="robots"]');
    if (!m) { m = document.createElement('meta'); m.name = 'robots'; document.head.appendChild(m); }
    m.content = 'noindex, nofollow';
  }
  var wide = window.matchMedia ? window.matchMedia('(min-width: 900px)') : { matches: true };
  try {
    var params = new URLSearchParams(location.search), q = params.get('motyw'), t = params.get('motyw-test');
    if (q !== null || t !== null) noindex();
    if (t === '1') localStorage.setItem(DEV, 'true');
    if (t === '0') localStorage.removeItem(DEV);
    dev = localStorage.getItem(DEV) === 'true';
    if (dev && (q === 'klasyczny' || q === 'nowoczesny')) localStorage.setItem(KEY, JSON.stringify(q));
    if (q !== null || t !== null) {
      params.delete('motyw'); params.delete('motyw-test');
      var rest = params.toString();
      history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    }
    v = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch (e) {}
  function apply() { root.classList.toggle('klasyczny', dev && v === 'klasyczny' && wide.matches); }
  // Wygląd klasyczny ma na razie noindex – także gdy włączy go App.tsx (obserwacja klasy na <html>).
  if (window.MutationObserver) new MutationObserver(function () { if (root.classList.contains('klasyczny')) noindex(); })
    .observe(root, { attributes: true, attributeFilter: ['class'] });
  apply();
  if (root.classList.contains('klasyczny')) noindex();
  // Na stronach z serwera wygląd przełącza się przy zmianie szerokości okna; w aplikacji robi to App.tsx.
  if (wide.addEventListener && !document.getElementById('root')) wide.addEventListener('change', apply);

  function current() { return v === 'klasyczny' ? 'klasyczny' : 'nowoczesny'; }
  function sync() {
    var c = current();
    document.querySelectorAll('.wyglad-sw button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-wyglad') === c ? 'true' : 'false');
    });
  }
  function set(val) {
    v = val;
    try { localStorage.setItem(KEY, JSON.stringify(val)); } catch (e) {}
    apply();
    sync();
  }
  function mount() {
    if (!dev) return;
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
      if (!b) return;
      set(b.getAttribute('data-wyglad'));
      // Przełącznik jest w stopce, a nowy wygląd najlepiej widać od góry strony
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
