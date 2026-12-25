// Projekty ustaw: opis ma się zgadzać z etapem. Przebiegi prac są prawdziwe (druki X kadencji).

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { renderProject } from '../api/projekt.js';
import { projectQuestion, projectState, stageInfo, vetoStands } from '../src/shared/etapy.js';

const etap = (name, date, decision = null, type = null) => ({ name, date, decision, type });
const SEJM = [etap('Projekt wpłynął do Sejmu', '2026-11-06'), etap('Skierowano do I czytania w komisjach', '2026-11-16')];
const SENAT = [...SEJM, etap('III czytanie na posiedzeniu Sejmu', '2026-12-04', 'uchwalono')];
const PREZYDENT = [...SENAT, etap('Stanowisko Senatu', '2026-12-17', 'nie wniósł poprawek'), etap('Ustawę przekazano Prezydentowi do podpisu', '2026-12-18', null, 'ToPresident')];
const PODPIS = [...PREZYDENT, etap('Prezydent podpisał ustawę', '2026-12-22')];
const WETO = [...PREZYDENT, etap('Wniosek Prezydenta (weto)', '2026-12-20')];
const PONOWNIE = d => [...WETO, etap('Rozpatrywanie na forum Sejmu wniosku Prezydenta', '2026-12-23', d)];
const projekt = (phase, stages, reszta = {}) => ({
  term: 10, number: '3413', title: 'Projekt ustawy zmieniającej ustawę o ochronie zabytków', author: 'Poselski', description: 'dotyczy zabytków',
  phase, stages, lastStage: stages.at(-1).name, lastDate: stages.at(-1).date, started: '2026-11-06', urgent: false, eu: false, rcl: null, eli: null, closed: false, closureDate: null, ...reszta,
});
const MOZE_SIE_ZMIENIC = /może się jeszcze zmienić/;
const URL = 'https://www.sejm.gov.pl/x';
const wszystko = p => `${renderProject(p, '2026-12-26').replace(/<style[\s\S]*?<\/style>/g, '')} ${projectQuestion(p, URL, '26 grudnia 2026')}`;

describe('projekt na każdym etapie', () => {
  test('w Sejmie to projekt i jego treść może się zmienić', () => {
    const p = projekt('sejm', SEJM);
    assert.equal(projectState(p).law, false);
    assert.match(projectQuestion(p, URL, 'dziś'), /^Wyjaśnij prostym językiem projekt ustawy .*to projekt i jego treść może się jeszcze zmienić\.$/s);
    assert.match(wszystko(p), /O czym jest projekt/);
  });
  test('podpisana ustawa nie jest już projektem, a jej treść się nie zmieni', () => {
    const p = projekt('signed', PODPIS);
    assert.doesNotMatch(wszystko(p), MOZE_SIE_ZMIENIC);
    assert.match(projectQuestion(p, URL, '26 grudnia 2026'), /^Wyjaśnij prostym językiem ustawę .*Stan na 26 grudnia 2026: Podpisana przez Prezydenta/s);
    assert.match(wszystko(p), /O czym jest ustawa/);
  });
  test('u Prezydenta treść jest już ostateczna', () => {
    assert.doesNotMatch(wszystko(projekt('president', PREZYDENT)), MOZE_SIE_ZMIENIC);
  });
  test('przed Senatem i po nim to dwa różne stany', () => {
    assert.match(projectState(projekt('senate', SENAT)).hint, /Senat ma 30 dni/);
    const zPoprawkami = projekt('senate', [...SENAT, etap('Stanowisko Senatu', '2026-12-17', 'wniósł poprawki')]);
    assert.equal(projectState(zPoprawkami).label, 'Z powrotem w Sejmie');
    assert.doesNotMatch(wszystko(zPoprawkami), /Senat ma 30 dni\.|Stanowisko Senatu orientacyjnie/);
    assert.match(projectState(projekt('senate', [...SENAT, etap('Stanowisko Senatu', '2026-12-17', 'nie wniósł poprawek')])).hint, /przekazanie Prezydentowi/);
    assert.match(projectState(projekt('senate', [...SENAT, etap('Stanowisko Senatu', '2026-12-17')])).hint, /^Jeśli Senat wniósł poprawki/);
  });
  test('weto: Sejm może głosować, ale tylko raz', () => {
    assert.match(projectState(projekt('veto', WETO)).hint, /Sejm może uchwalić ustawę ponownie/);
    const nie = projekt('veto', PONOWNIE('nie uchwalona ponownie'));
    assert.ok(vetoStands(nie));
    assert.match(projectState(nie).hint, /nie wejdzie/);
    assert.match(projectState({ ...nie, closed: true }).hint, /nie wejdzie/);
    assert.doesNotMatch(wszystko(nie), /Sejm może uchwalić|Obowiązuje dopiero/);
    const tak = projekt('veto', PONOWNIE('uchwalona ponownie'));
    assert.ok(!vetoStands(tak));
    assert.match(projectState(tak).hint, /7 dni na podpis/);
  });
  test('ogłoszona i odrzucona', () => {
    const ogloszona = projekt('signed', PODPIS, { eli: 'DU/2026/1800' });
    assert.doesNotMatch(wszystko(ogloszona), /czeka na ogłoszenie|jeszcze nie obowiązuje|może się jeszcze zmienić/i);
    assert.match(wszystko(projekt('sejm', SEJM, { closed: true, closureDate: '2026-12-01' })), /nie stał się ustawą/);
  });
  test('minął termin Prezydenta: strona nie udaje, że zna decyzję', () => {
    const p = projekt('president', [...SENAT, etap('Ustawę przekazano Prezydentowi do podpisu', '2026-12-04', null, 'ToPresident')]);
    assert.match(renderProject(p, '2026-12-26'), /minął 25\.12\.2026, a API Sejmu nie podaje jeszcze decyzji/);
  });
});

test('objaśnienia dawnych etapów nie zapowiadają niczego, co już było', () => {
  for (const { name, decision } of [...PONOWNIE('nie uchwalona ponownie'), ...PODPIS, etap('Skierowano do I czytania na posiedzeniu Sejmu'), etap('I czytanie na posiedzeniu Sejmu', null, 'niedokończone I czytanie')]) {
    const i = stageInfo(name, decision);
    assert.ok(i, name);
    assert.doesNotMatch(`${i.hint} ${i.decisionHint ?? ''}`, /odbędzie się|będzie kontynuowane|czeka na ogłoszenie/, name);
  }
});
