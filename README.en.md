<div align="center">
  <img src="docs/logo.webp" width="140" height="140" alt="ZmiennikPrawny logo" />
  <h1>ZmiennikPrawny</h1>
  <p>New Polish laws and regulations from the Journal of Laws (Dziennik Ustaw), in one place, in plain language.</p>
  <p>
    <a href="https://app.zmiennikprawny.pl/"><b>Open the app</b></a> ·
    <a href="https://zmiennikprawny.pl"><b>Website</b></a> ·
    <a href="https://zmiennikprawny.pl/jak-powstal"><b>Case study (PL)</b></a> ·
    <a href="README.md">🇵🇱 Wersja polska</a>
  </p>
  <p>
    <img alt="React 18" src="docs/odznaki/react.svg" />
    <img alt="TypeScript" src="docs/odznaki/typescript.svg" />
    <img alt="JavaScript (Node.js)" src="docs/odznaki/javascript.svg" />
    <img alt="Tailwind CSS v4" src="docs/odznaki/tailwind.svg" />
    <img alt="Vite" src="docs/odznaki/vite.svg" />
    <img alt="Cloudflare Workers AI" src="docs/odznaki/cloudflare.svg" />
    <img alt="Data: Polish Sejm API" src="docs/odznaki/data.svg" />
  </p>

  <img src="docs/screenshot-mobile-list.webp" width="23%" alt="ZmiennikPrawny on a phone: the list of new acts, each with one sentence on what changes" />
  &nbsp;
  <img src="docs/screenshot-mobile-watch.webp" width="23%" alt="Watched topics and push notifications" />
  &nbsp;
  <img src="docs/screenshot-mobile-ai.webp" width="23%" alt="An act with its entry-into-force date and an AI explanation" />
  &nbsp;
  <img src="docs/screenshot-mobile-projects.webp" width="23%" alt="Bills in progress" />

  <br><br>
  <img src="docs/screenshot-porownanie.webp" width="96%" alt="Comparison of provisions: the current wording on the left, the wording after the change on the right, differences highlighted" />
</div>

---

**ZmiennikPrawny** is a Polish LegalTech web app (PWA) that tracks new legal acts published in the *Dziennik Ustaw* – Poland's official journal of laws. It shows statutes, regulations and notices with their entry-into-force dates, issuing body and topics, explains recent and upcoming acts in plain Polish with AI, and follows bills still going through Parliament. Free, no account, no cookies.

Built and maintained by **Piotr Werbowy**, a law student at Nicolaus Copernicus University in Toruń, Poland – from the idea and the code to the terms of service and privacy policy.

> The interface and content are in Polish. The name is a pun: *zmiennik* means a "relief / shift partner" – someone who keeps you up to date with what has changed (*zmiana* = change), not a law teacher.

## The problem

More than 1,700 acts were published in the Journal of Laws in 2026 by 22 December – several every working day. Official databases are built for looking up a specific document, not for answering the everyday questions: *does this affect me, what changes, and from when?* Commercial legal information systems answer them, but they are paid and designed for law firms.

## What it does

- **Latest acts** from the last 30 days, grouped by day; statutes start with one sentence on what they change. Search understands common code abbreviations (KSH, KC, KPC, VAT, GDPR/RODO) and falls back to the whole Journal of Laws by title or citation, e.g. "2024 poz. 1061"
- **Date first** – every act opens with a green board showing when it takes effect; the Calendar tab has a 14-day chart where one square is one act
- **Calendar** – everything taking effect in the next 14 days, including acts published months earlier with a long *vacatio legis*
- **Watched topics** with push notifications and an optional **weekly digest**; one-tap topic presets (Business owner, Employee, Tenant & landlord, Driver, Parent, Patient)
- **AI explanations** – what the act is about, who it affects, the key changes and answers to common questions, each with a reference to the provision; for amending acts the model also gets the previous wording of the amended provisions; a second pass and plain code check each sentence, amount and provision against the act; dates always come from official data, never from the model; available for acts from the last 90 days and those not yet in force, with a "report an error" e-mail link under each explanation
- **Statute pages** (`/ustawy`) – 37 key statutes, each with its next change (dates shown on the list), a chart of all past amendments, recent and upcoming amendments and the current text
- **Old and new wording side by side** (`/ustawa/pit/porownanie`) – a word-by-word diff of every pending change to a key statute, with its effective date. It parses the change marks in the Sejm Chancellery's unified PDF and applies newer amending acts itself by executing their instructions (“the following wording”, “replace the words”); in a test on 841 changes, 97% matched the Chancellery's version exactly. Instructions it cannot execute with certainty are quoted instead of guessed
- **How it is checked** (`/jak-sprawdzamy`) – where the data comes from, how AI explanations are verified and a public list of corrected errors
- **Bills in progress** – draft laws in the Sejm, Senate and with the President, with the full legislative timeline
- **Public act and bill pages for search engines** (`/akt/2026/1586`, `/projekt/10/3157`) with `schema.org/Legislation` structured data, monthly and topic archives, a sitemap, **RSS feeds** and an embeddable **"New laws" widget** for law firm or student society websites
- **Add to calendar** – an `.ics` event on the entry-into-force date with a reminder the day before
- **Entry-into-force calendar** (`/kalendarz`) – a subscribable calendar for Google, Apple or Outlook that updates itself, filterable by topic and act type; each day also has its own list, e.g. `/kalendarz/2027-01-01`
- **Vacatio legis monitor** (`/vacatio-legis`) – month by month: how many statutes and regulations entered into force sooner than the standard 14 days after publication, by issuing body, with CSV data
- **Bar exam practice** (`/egzamin`) – 450 official questions from the 2024–2026 entrance exams for advocate and attorney-at-law training, with the legal basis for each answer, a timed mock exam and progress saved in the browser

## Legal design

Being a law student, I treated the legal side of the product as seriously as the code:

- **Information, not legal advice** – every AI explanation is labelled as AI-generated and links to the official text, the only legally binding source.
- **Privacy by design (Art. 25 GDPR)** – no accounts, no cookies, settings stay in the browser. For notifications the server stores only the browser's push subscription URL and the topic list; the push itself is empty and the device fetches what to display.
- **Terms of service under the Polish Act on Providing Services by Electronic Means** – list of services, technical requirements, complaints procedure, changes announced at least 7 days in advance.
- **Copyright** – normative acts are not protected by copyright (Art. 4 of the Polish Copyright Act); third-party materials are used under their licences (MIT, ISC, CC BY-SA).
- **Constrained AI** – the model receives only the public text of the act, is instructed not to guess and to cite provisions, and gets extra hints for codes where article numbers alone are ambiguous. A second pass compares every sentence with the act and drops the doubtful ones, and plain code checks each cited provision.

## Architecture

| Layer | Technology |
|---|---|
| Front end | React 18, TypeScript, Tailwind CSS v4, Vite 6, installable PWA |
| Act pages, RSS, widget, sitemap | Static HTML pre-rendered by the Node.js programs in `api/`; GitHub Actions rebuilds it every 2 hours during the day and hosts it on GitHub Pages |
| Back end | Cloudflare Worker (free plan): AI summaries, bills, upcoming acts, Web Push, Cron Trigger every 15 min |
| AI | Cloudflare Workers AI (Gemma 4 26B, GLM-4.7 Flash as fallback); every act is summarised once and cached in Workers KV, with a daily cap |
| Notifications | Web Push with VAPID signatures implemented on Web Crypto – no third-party libraries or services |
| Data | Official Polish Sejm API (ELI and legislative process) |
| Analytics | Cloudflare Web Analytics (cookieless) |
| Monitoring | a separate Cloudflare Worker (`worker/zp-kontrola.js`): daily checks of the website, the app, data freshness, AI summaries and domain expiry, with an e-mail only when something breaks |

```text
Browser / PWA ──► api.sejm.gov.pl (latest acts)
      │
      ├──► ai.zmiennikprawny.pl (Cloudflare Worker) ──► Workers AI + KV cache
      │         └── cron: bills, upcoming acts, push notifications, weekly digest
      │
Google ──► app.zmiennikprawny.pl/akt/… (GitHub Pages, static files)
              ▲
              └── GitHub Actions every 2 h: Sejm API + cached AI summaries only
```

Search-engine visits never trigger new AI summaries: act pages only read summaries that are already cached (`/summary?…&cached=1`), so crawling costs nothing.

## Run locally

```bash
npm ci
npm run dev     # http://localhost:5173
npm test
npm run build
```

Requires Node.js 22 or newer. The public pages are built with `node skrypty/statyczna.mjs dist strona` after `npm run build`.

## Tests

`npm test` runs on Node's built-in test runner, and GitHub Actions repeats it on every push. The tests cover applying amending acts to the text of a statute, entry-into-force dates and wrong dates in the API, checking provision numbers in AI explanations, retries when the Sejm API is slow or refuses, page titles, calendar files and HTML injection. Expected results are written by hand from the Polish rules of legislative drafting, not copied from the program's output.

If the Sejm API is down for longer, the server returns the last good version of a page for one more day. Otherwise no page is cached past midnight, so "tomorrow" and "in 5 days" are always right.

## Licence

All rights reserved. The code is public for reference and review only; reuse requires the author's permission. Normative acts are public domain under Polish law.

---

<p align="center">Piotr Werbowy · <a href="https://github.com/piowerb">@piowerb</a> · <a href="https://www.linkedin.com/in/piotrwerbowy">LinkedIn</a></p>
