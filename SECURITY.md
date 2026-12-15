# Bezpieczeństwo

## Zgłaszanie podatności

Jeśli znajdziesz lukę w zabezpieczeniach ZmiennikaPrawnego, zgłoś ją prywatnie przez
[formularz zgłoszenia podatności](https://github.com/piowerb/ZmiennikPrawny/security/advisories/new)
na GitHubie. Nie zakładaj publicznego zgłoszenia (issue), dopóki problem nie zostanie naprawiony.

W zgłoszeniu opisz, czego dotyczy problem, jak go odtworzyć i jakie może mieć skutki.
Odpowiem najszybciej, jak to możliwe, zwykle w ciągu kilku dni.

## Zakres

- aplikacja: [app.zmiennikprawny.pl](https://app.zmiennikprawny.pl)
- backend (Cloudflare Worker): `ai.zmiennikprawny.pl`
- strona: [zmiennikprawny.pl](https://zmiennikprawny.pl)

Poza zakresem są usługi zewnętrzne, z których korzysta projekt, m.in. API Sejmu RP,
Cloudflare i Vercel. Problemy z nimi zgłaszaj bezpośrednio ich operatorom.

## Dane

Aplikacja nie ma kont użytkowników i nie zbiera danych osobowych. Po włączeniu powiadomień
na serwerze zapisywany jest wyłącznie adres subskrypcji wygenerowany przez przeglądarkę
i lista obserwowanych tematów.

## Zabezpieczenia

- połączenia tylko przez HTTPS (HSTS), domena z DNSSEC, SPF i DMARC,
- Content-Security-Policy: skrypty wyłącznie z własnej domeny (i analityki Cloudflare w aplikacji); skrypty wbudowane w strony publiczne są dopuszczane po skrócie SHA-256,
- zakaz osadzania stron w ramkach (`X-Frame-Options: DENY`, `frame-ancestors 'none'`) – poza widżetem, który jest do tego przeznaczony,
- wszystkie dane z API Sejmu i z adresu strony są escapowane przed wstawieniem do HTML,
- Worker przyjmuje tylko poprawne identyfikatory aktów i wysyła powiadomienia wyłącznie do usług push przeglądarek; dzienne limity chronią przed nadużyciem.
