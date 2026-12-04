// Noteline – Oberfläche (Zustand, Rendering, Ereignisse).
// Reine Logik liegt in logic.js (window.NL), die Kennungen verweisen auf specs/specification.md.
'use strict';
const NL = window.NL;

// ---------- Brücke zum Hauptprozess (Fallback: normaler Browser zum Ansehen der Oberfläche) ----------
const bridge = window.api || (() => {
  const KEY = 'noteline-daten';
  const lesen = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const schreiben = (j) => { try { localStorage.setItem(KEY, j); } catch { /* nur Vorschau im Browser */ } return true; };
  const keineUpdates = { zustand: 'dev', text: 'Im Browser gibt es keine Updates.' };
  return {
    laden: async () => ({ status: lesen() ? 'ok' : 'neu', daten: lesen(), ordner: 'Browser (localStorage)' }),
    speichern: async (j) => schreiben(j), speichernSofort: (j) => ({ ok: schreiben(j) }),
    einstellungen: async () => ({ theme: 'dunkel', themaAktiv: 'dark', uhr: false, ticketLink: '' }),
    einstellungSetzen: async (k, v) => { if (k === 'theme') document.documentElement.dataset.theme = v === 'hell' ? 'light' : 'dark'; return true; },
    immerVorne: async (an) => an, istImmerVorne: async () => false,
    autostart: async () => ({ an: false, moeglich: false }),
    ordnerOeffnen: async () => {}, linkOeffnen: async (u) => window.open(u, '_blank', 'noopener'),
    erinnern: async ({ titel, text }) => { try { if (Notification.permission === 'granted') new Notification(titel, { body: text }); } catch { /* nur Vorschau im Browser */ } },
    notizOffen: async () => {}, version: async () => 'Browser',
    updateSuchen: async () => keineUpdates, updateStatus: async () => keineUpdates, updateInstallieren: async () => {},
    beiNotizOeffnen: () => {}, beiUpdateStatus: () => {}, beiTheme: () => {},
    statusDaten: async () => ({ aktiv: false, intervall: 15, quellen: [], ergebnisse: [], gesamt: { zustand: 'aus' }, vorlagen: [] }),
    statusPruefen: async () => null, statusEinstellungen: async () => null, statusQuelleTesten: async () => ({ ok: false, fehler: 'Im Browser nicht verfügbar' }),
    beiStatus: () => {}, beiStatusOeffnen: () => {},
  };
})();

// ---------- Zustand ----------
let D = NL.normalize(null);
const BREIT = window.matchMedia('(min-width: 760px)'); // L-1
const S = {
  tab: 'hotline', q: '', openId: null, settingsOpen: false, rrOpen: false, breit: BREIT.matches,
  copied: null, editW: null, wDraft: null, focusForm: false, wNeu: '', firstRender: true,
  todoOpen: false, schutz: null, ordner: '', datei: 'daten.json', verschluesselt: false, version: '', update: { zustand: 'idle' }, autostart: { an: false, moeglich: false }, immerVorne: false,
  einst: { theme: 'dunkel', uhr: false, ticketLink: '' }, ticketEntwurf: null, ticketFehler: '',
  status: { aktiv: false, intervall: 15, quellen: [], ergebnisse: [], gesamt: { zustand: 'aus' }, vorlagen: [] },
  statusOpen: false, statusNeu: { name: '', url: '' }, statusFehler: '', statusTestet: false,
};
let saveTimer = null;

function datenJson() { return JSON.stringify(D, null, 1); }

/** Speichern: verzögert (Standard), sofort asynchron (true) oder synchron beim Beenden ('sync'). D-3, D-4 */
function save(modus) {
  if (S.schutz) return;
  clearTimeout(saveTimer); saveTimer = null;
  if (modus === 'sync') { const r = bridge.speichernSofort(datenJson()); if (r && !r.ok) console.error(r.fehler); return; }
  const run = () => { saveTimer = null; bridge.speichern(datenJson()).catch(() => toast('Speichern fehlgeschlagen')); };
  if (modus) return run();
  saveTimer = setTimeout(run, 250);
}
function schreibgeschuetzt() {
  if (!S.schutz) return false;
  toast('Schutzmodus: Speichern ist gesperrt');
  return true;
}

// ---------- Hilfen ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nowIso = () => new Date().toISOString();
const fTime = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const fDay = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });
const fDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });
const fFull = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fClock = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });

function relDate(iso) {
  if (!iso) return '';
  const d = new Date(iso), diff = NL.tageZwischen(d, new Date());
  if (diff === 0) return fTime.format(d);
  if (diff === 1) return 'Gestern';
  if (diff > 1 && diff < 7) return fDay.format(d).replace('.', '');
  return fDate.format(d);
}
function rrLabel(iso) {
  const d = new Date(iso), diff = NL.tageZwischen(new Date(), d);
  if (diff === 0) return fTime.format(d);
  if (diff === 1) return 'morgen ' + fTime.format(d);
  if (diff > 1 && diff < 7) return fDay.format(d).replace('.', '') + ' ' + fTime.format(d);
  return fDate.format(d) + ' ' + fTime.format(d);
}
const ticketUrl = (ticket) => NL.ticketUrl(S.einst.ticketLink, ticket);

const PRIO = { hoch: { c: 'var(--pink)', l: 'Hoch' }, normal: { c: 'rgba(var(--fg),.5)', l: 'Normal' }, niedrig: { c: 'rgba(var(--fg),.16)', l: 'Niedrig' } };
const LANE_FARBE = { jetzt: 'var(--pink)', todo: 'var(--violet)', offen: 'var(--cyan)', wartet: 'var(--amber)', erledigt: 'var(--lime)' };
const svg = (w, sw, inner, stroke = 'currentColor') => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
// Symbole: Lucide (https://lucide.dev), ISC-Lizenz – siehe THIRD_PARTY_NOTICES.md
const ICON = {
  check: svg(15, 2.25, '<path d="M20 6 9 17l-5-5"/>'),
  todo: svg(15, 2, '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/>'), // Lucide „square-check“
  undo: svg(15, 2, '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  chev: svg(14, 2, '<path d="m9 18 6-6-6-6"/>').replace('<svg', '<svg class="chev"'),
  edit: svg(14, 1.75, '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  ext: svg(14, 1.75, '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
  saved: svg(13, 2.25, '<path d="M20 6 9 17l-5-5"/>', 'var(--lime-text)'),
  stern: svg(16, 1.75, '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>'),
  kopie: svg(14, 1.75, '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'),
  mail: svg(14, 1.75, '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>'),
};

let toastTimer, rueckgaengigAktion = null;
function toast(msg, mitRueckgaengig) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (mitRueckgaengig ? ' <button class="toast-btn" type="button" data-undo>Rückgängig</button>' : '');
  t.classList.remove('versteckt');
  if (!mitRueckgaengig) rueckgaengigAktion = null;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.add('versteckt'); rueckgaengigAktion = null; }, mitRueckgaengig ? 6000 : 1800);
}
/** Löschen ohne Nachfrage, dafür 6 s Rückgängig (A-4). */
function rueckgaengig(msg, wiederherstellen) { toast(msg, true); rueckgaengigAktion = wiederherstellen; }
function rueckgaengigAusfuehren() {
  const a = rueckgaengigAktion; rueckgaengigAktion = null;
  $('#toast').classList.add('versteckt');
  if (a) { a(); toast('Wiederhergestellt'); }
}
async function copyText(text, key) {
  try { if (window.api) await bridge.kopieren(text); else await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  S.copied = key; render();
  clearTimeout(copyText.t); copyText.t = setTimeout(() => { S.copied = null; render(); }, 1400);
}

// ---------- Hotline (H-1 – H-8) ----------
function rowHtml(n) {
  const st = NL.rrState(n);
  const done = n.status === 'erledigt';
  const todo = !done && n.todo.trim();
  const tl = NL.todoLabel(n);                                    // H-13: Rückruf hat rechts Vorrang
  const right = st ? 'Rückruf ' + rrLabel(n.rueckruf) : tl ? 'To-do ' + tl.text : relDate(n.erstellt);
  const rechtsKlasse = st || (tl ? tl.zustand : '');
  const aktiv = S.breit && n.id === S.openId;
  const url = ticketUrl(n.ticket);
  return `<li class="row${done ? ' done' : ''}${aktiv ? ' active' : ''}">
    <span class="bar" style="background:${PRIO[n.prio].c}" title="Priorität ${PRIO[n.prio].l}"></span>
    <button class="row-main" type="button" data-open="${esc(n.id)}"${aktiv ? ' aria-current="true"' : ''}>
      <span class="row-title"><span class="kunde">${esc(n.kunde || (n.ansprechpartner ? '' : 'Ohne Kunde'))}${n.ansprechpartner ? `<span class="ap">${n.kunde ? ' · ' : ''}${esc(n.ansprechpartner)}</span>` : ''}</span>${n.ticket ? `<span class="ticket" translate="no">${esc(n.ticket)}</span>` : ''}</span>
      ${todo ? `<span class="snippet todo">→ ${esc(n.todo)}</span>` : `<span class="snippet">${esc(NL.ersteZeile(n.text) || n.telefon || 'Keine Stichpunkte')}</span>`}
    </button>
    <span class="right num${rechtsKlasse ? ' ' + rechtsKlasse : ''}">${esc(right)}</span>
    <span class="quick">${todo ? `<button class="q-btn press todo" type="button" data-todoab="${esc(n.id)}" title="To-do abhaken"><span class="sr">To-do abhaken</span>${ICON.todo}</button>` : ''}${url ? `<button class="q-btn press" type="button" data-ticket="${esc(n.id)}" title="Ticket öffnen"><span class="sr">Ticket öffnen</span>${ICON.ext}</button>` : ''}<button class="q-btn press${done ? '' : ' ok'}" type="button" data-done="${esc(n.id)}" title="${done ? 'Wieder öffnen' : 'Erledigt'}"><span class="sr">${done ? 'Wieder öffnen' : 'Als erledigt markieren'}</span>${done ? ICON.undo : ICON.check}</button></span>
  </li>`;
}
function renderHotline(anim) {
  const ls = NL.lanes(D.notizen, S.q);
  if (!ls.length) {
    return S.q.trim()
      ? `<div class="empty${anim}"><strong>Keine Notiz gefunden</strong><span>Enter legt „${esc(S.q.trim())}“ als neue Notiz an.</span></div>`
      : `<div class="empty${anim}"><strong>Noch keine Notizen</strong><span>Oben lostippen und Enter drücken. Noteline erkennt dabei selbst:</span><div class="vs-chips erkennt"><span class="vs-chip an"><b>Kunde</b><span>PX …, Dr. …, KD …, … GmbH</span></span><span class="vs-chip an"><b>Ansprechpartner</b><span>Frau / Herr …, ASP …</span></span><span class="vs-chip an"><b>Telefon</b><span>Tel 0123 456789</span></span><span class="vs-chip an"><b>Ticket</b><span>#12345, Tkt 12345</span></span></div><span>Der Rest wird zum Stichpunkt. Zum Beispiel:</span><code class="beispiel">PX Sonnenschein, Frau Müller, Tel 123, Connector startet neu</code></div>`;
  }
  return ls.map((l, i) => {
    const open = !D.ui.closed[l.key] || !!S.q.trim();
    return `<section class="lane${anim}" style="animation-delay:${i * 50}ms">
      <button class="lane-head press" type="button" aria-expanded="${open}" data-lane="${l.key}">${ICON.chev}<span class="dot" style="background:${LANE_FARBE[l.key]}"></span><span class="lane-name">${l.name}</span><span class="count num">${l.items.length}</span></button>
      ${open ? `<ul class="rows">${l.items.map(rowHtml).join('')}</ul>` : ''}
    </section>`;
  }).join('');
}

// ---------- Wissen (W-1 – W-6) ----------
const ART_LABEL = { telefon: 'Telefonnummer', email: 'E-Mail', link: 'Link', ip: 'IP-Adresse', port: 'Port', befehl: 'Befehl / Text' };
const istUrlVorlage = (w) => NL.wissenTyp(w.wert) === 'link';
/** Fertiger Wert eines Eintrags: Platzhalter eingesetzt, in Links URL-sicher (W-4). */
const wissenWert = (w) => NL.fillTemplate(w.wert, D.ui.platzhalter[w.id], { url: istUrlVorlage(w) });
const genOutHtml = (w) => wissenWert(w).split(' ').map(x => `<b>${esc(x)}</b>`).join(' ');

// Vorschläge für den Wert mit neutralen Beispielen (W-1)
const WERT_VORSCHLAEGE = [
  ['Link', 'https://…'], ['IP-Adresse', '192.0.2.10'], ['Telefon', '0800 1234567'],
  ['E-Mail', 'name@example.org'], ['Port', '5938'], ['Befehl', 'ipconfig /all'], ['Text', 'Name: beliebiger Text'],
];
const ABSCHNITT = { telefon: 'Telefon und E-Mail', email: 'Telefon und E-Mail', link: 'Links', ip: 'IP-Adressen', port: 'Ports', befehl: 'Befehle und Texte' };

/** Live-Vorschau unter dem Eingabefeld: zwei Anzeigen Name und Wert, dazu Vorschläge und was Enter tut (W-1). */
function vorschauHtml(eingabe) {
  const v = NL.wissenVorschau(eingabe);
  const chip = (label, inhalt, an, platzhalter) => `<span class="vs-chip${an ? ' an' : ''}"><b>${esc(label)}</b><span>${inhalt ? esc(inhalt) : `<i>${platzhalter}</i>`}</span></span>`;
  const name = chip('Name', v.titel, !!v.titel, v.zustand === 'fertig' ? 'ohne Namen' : 'z. B. Fachdienst-IP');
  const wert = chip(v.typ ? ART_LABEL[v.typ] : 'Wert', v.wert, v.zustand === 'fertig', 'z. B. 192.0.2.10 oder https://…');
  let hinweis;
  if (v.zustand === 'leer') hinweis = 'Erst den Namen, dann ein Leerzeichen und den Wert.';
  else if (v.zustand === 'fertig') {
    const phs = NL.placeholders(v.wert);
    hinweis = `<span>Enter speichert unter <b>${esc(ABSCHNITT[v.typ])}</b>.</span>`
      + (phs.length ? `<span>${phs.map(n => `<code>&lt;${esc(n)}&gt;</code>`).join(' ')} ${phs.length > 1 ? 'bekommen' : 'bekommt'} ein Eingabefeld.</span>` : '');
  }
  else if (v.leerzeichen) hinweis = `<span class="vs-tipp">Als Wert passt:</span>${WERT_VORSCHLAEGE.map(([art, bsp]) => `<span class="vs-vorschlag"><b>${art}</b> ${esc(bsp)}</span>`).join('')}`;
  else hinweis = 'Jetzt ein Leerzeichen und den Wert eintippen. Oder Enter speichert alles als Text.';
  return `<div class="vs-chips">${name}${wert}</div><div class="vs-hinweis">${hinweis}</div>`;
}

function wissenZeile(w, favIndex) {
  if (S.editW === w.id) return wissenBearbeiten(w);
  const typ = NL.wissenTyp(w.wert);
  const phs = NL.placeholders(w.wert);
  const ok = S.copied === 'w' + w.id;
  const anzeige = phs.length ? w.wert : (typ === 'link' ? w.wert.replace(/^https?:\/\//i, '') : w.wert);
  const tool = (attr, titel, icon) => `<button class="w-tool press" type="button" ${attr}="${esc(w.id)}" title="${titel}"><span class="sr">${titel}</span>${icon}</button>`;
  const felder = phs.map(name => `<label><span translate="no">${esc(name)}</span><input class="field" type="text" autocomplete="off" spellcheck="false" data-ph="${esc(w.id)}" data-phname="${esc(name)}" value="${esc((D.ui.platzhalter[w.id] || {})[name] || '')}" placeholder="${esc(name)} …"></label>`).join('');
  return `<div class="w-eintrag">
    <div class="w-row">
      <button class="w-star press${w.favorit ? ' an' : ''}" type="button" data-wfav="${esc(w.id)}" title="${w.favorit ? 'Aus Favoriten entfernen' : 'Als Favorit anheften'}" aria-pressed="${!!w.favorit}"><span class="sr">Favorit</span>${ICON.stern}</button>
      <button class="w-main${w.titel ? '' : ' ohne-titel'}" type="button" data-wcopy="${esc(w.id)}" title="Kopieren">
        ${w.titel ? `<span class="w-titel">${esc(w.titel)}</span>` : ''}<span class="w-wert" translate="no">${esc(anzeige)}</span>
      </button>
      <span class="w-side">
        <span class="w-tools">${typ === 'link' ? tool('data-wopen', 'Im Browser öffnen', ICON.ext) : ''}${typ === 'email' ? tool('data-wmail', 'Mail schreiben', ICON.mail) : ''}${tool('data-wedit', 'Bearbeiten', ICON.edit)}</span>
        <span class="w-hint${ok ? ' ok' : ''}">${ok ? 'Kopiert' : 'Kopieren'}</span>
        ${favIndex >= 0 && favIndex < 9 ? `<span class="kbd" title="Mit Alt+${favIndex + 1} kopieren">Alt ${favIndex + 1}</span>` : ''}
      </span>
    </div>
    ${phs.length ? `<div class="w-ph">${felder}<code translate="no" data-genout="${esc(w.id)}">${genOutHtml(w)}</code></div>` : ''}
  </div>`;
}

function wissenBearbeiten(w) {
  const v = S.wDraft && S.wDraft.id === w.id ? S.wDraft : w; // angefangene Eingaben gehen nie verloren (W-3)
  return `<form class="w-edit" data-wform="${esc(w.id)}">
    <input class="field" name="titel" value="${esc(v.titel)}" autocomplete="off" placeholder="Name …" aria-label="Name">
    <input class="field mono" name="wert" value="${esc(v.wert)}" autocomplete="off" spellcheck="false" placeholder="Wert …" aria-label="Wert">
    <div class="actions"><button class="btn-ghost danger press" type="button" data-wdel="${esc(w.id)}">Löschen</button><span style="flex-grow:1"></span><button class="btn-ghost press" type="button" data-wcancel>Abbrechen</button><button class="btn-copy press" type="submit">Speichern</button></div>
  </form>`;
}

function renderWissen(anim) {
  const abschnitte = NL.wissenAbschnitte(D.wissen, S.q);
  const favs = NL.favoriten(D.wissen);
  const kopf = S.breit ? '<h2 class="sec-title w-kopf">Wissen</h2>' : '';
  const neu = `<div class="w-add${anim}">
      <input class="field" id="wNeu" type="text" autocomplete="off" spellcheck="false" placeholder="Neuer Eintrag …" value="${esc(S.wNeu)}" aria-label="Neuer Eintrag">
      <button class="btn-copy press" type="button" data-wneu>Hinzufügen</button>
    </div>
    <div class="w-vorschau" id="wVorschau">${vorschauHtml(S.wNeu)}</div>`;
  let liste;
  if (!D.wissen.length) {
    liste = `<div class="empty${anim}"><strong>Noch kein Wissen abgelegt</strong><span>Telefonnummern, E-Mails, Links, IPs, Ports und Befehle, die du oft brauchst.<br>Ein Klick kopiert sie, ein Stern heftet sie oben an.</span></div>`;
  } else if (!abschnitte.length) {
    liste = `<div class="empty"><strong>Kein Wissen gefunden</strong><span>Kein Eintrag passt zu „${esc(S.q.trim())}“.</span></div>`;
  } else {
    liste = abschnitte.map((a, i) => `<section class="w-sec${anim}" style="animation-delay:${i * 40}ms">
      <h2 class="sec-title">${esc(a.name)}<span class="count num">${a.items.length}</span></h2>
      ${a.items.map(w => wissenZeile(w, favs.indexOf(w))).join('')}
    </section>`).join('');
  }
  return `<div class="wissen">${kopf}${neu}${liste}</div>`;
}

function wissenNeu() {
  if (schreibgeschuetzt()) return;
  const p = NL.parseWissenEingabe(S.wNeu);
  if (!p.wert) return toast('Erst einen Wert eintippen');
  const w = NL.normalizeWissen({ ...p, id: NL.uid() });
  D.wissen.push(w);
  S.wNeu = ''; save(); render();
  $('#wNeu')?.focus({ preventScroll: true });
  toast(`Gespeichert unter „${NL.wissenAbschnitte([w])[0].name}“`);
}

/** Kopiert einen Wissens-Eintrag (Klick, Alt+1–9, Strg+Enter). */
function wissenKopieren(w, meldung) {
  copyText(wissenWert(w), 'w' + w.id);
  if (meldung) toast(`„${w.titel || w.wert}“ kopiert`);
}

function setEditW(id) { S.editW = id; S.wDraft = null; S.focusForm = !!id; }

// ---------- Rendering ----------
/** Sichert Formularentwurf und Fokus, damit Neuzeichnen im Hintergrund nichts zerstört (W-1). */
function zustandSichern(bereich) {
  const f = bereich.querySelector('.w-edit');
  if (f && f.dataset.wform === S.editW) { const fd = new FormData(f); S.wDraft = { id: f.dataset.wform, titel: fd.get('titel'), wert: fd.get('wert') }; }
  const a = document.activeElement;
  if (!a || !bereich.contains(a)) return null;
  let sel = null;
  if (a.dataset.ph) sel = `[data-ph="${CSS.escape(a.dataset.ph)}"][data-phname="${CSS.escape(a.dataset.phname)}"]`;
  else if (a.name && a.closest('.w-edit')) sel = `.w-edit [name="${a.name}"]`;
  else if (a.id === 'wNeu') sel = '#wNeu';
  return sel ? { sel, start: a.selectionStart, end: a.selectionEnd } : null;
}
function render() {
  const anim = S.firstRender ? ' enter' : '';
  S.firstRender = false;
  const main = $('main'), list = $('#colList'), side = $('#colSide');
  const fokus = zustandSichern(main);
  const stL = list.scrollTop, stS = side.scrollTop;
  if (S.breit) {
    list.innerHTML = renderHotline(anim);
    if (!S.openId) { side.classList.remove('mit-notiz'); side.innerHTML = renderWissen(anim); side.scrollTop = stS; }
  } else {
    list.innerHTML = S.tab === 'hotline' ? renderHotline(anim) : renderWissen(anim);
  }
  list.scrollTop = stL;
  if (S.focusForm) {
    const f = main.querySelector('.w-edit [name="titel"]');
    if (f) f.focus({ preventScroll: true });
    S.focusForm = false;
  } else if (fokus) {
    const el = main.querySelector(fokus.sel);
    if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(fokus.start, fokus.end); } catch { /* Feld ohne Textauswahl */ } }
  }
  const due = NL.anzahlFaellig(D.notizen);
  const b = $('#badge'); b.hidden = !due; b.textContent = due;
  const hotlineAktiv = S.breit || S.tab === 'hotline';
  $('#q').placeholder = S.breit ? 'Notieren oder in Notizen und Wissen suchen …' : (hotlineAktiv ? 'Notieren oder suchen …' : 'Port, IP oder Link suchen …');
  const hasQ = !!S.q.trim() && hotlineAktiv;
  $('#qCreate').hidden = !hasQ; $('#qKbd').hidden = hasQ;
  $('#pill').style.transform = S.tab === 'hotline' ? 'translateX(0)' : 'translateX(116px)';
  document.querySelectorAll('nav button').forEach(x => x.setAttribute('aria-current', x.dataset.tab === S.tab ? 'page' : 'false'));
}
function setTab(t) { if (S.tab === t) return; S.tab = t; S.q = ''; $('#q').value = ''; setEditW(null); S.firstRender = true; render(); notizVorschau(); }

function renderBanner() {
  let html = '';
  if (S.schutz) {
    html = `<div class="banner schutz" role="alert">
      <div><strong>Schutzmodus: Es wird nichts gespeichert.</strong><br>
      Die Datei ${esc(S.datei)} konnte nicht gelesen werden (${esc(S.schutz.fehler)}).
      Eine Sicherung aus dem Unterordner „Backups“ als ${esc(S.datei)} zurückkopieren, dann Noteline neu starten.
      ${S.schutz.kopie ? `<div class="b-mono">Sicherungskopie im Datenordner: ${esc(S.schutz.kopie.split(/[\\/]/).pop())}</div>` : ''}</div>
      <div class="b-actions"><button class="btn-ghost press" type="button" data-set="ordner">Datenordner öffnen</button></div>
    </div>`;
  } else if (S.update.zustand === 'bereit') {
    html = `<div class="banner update"><span class="b-text"><strong>Update ${esc(S.update.version)} bereit.</strong> Sonst wird es beim Beenden oder in einer Pause installiert.</span><button class="btn-copy press" type="button" data-set="install">Jetzt neu starten</button></div>`;
  }
  $('#banner').innerHTML = html;
  $('#setBadge').hidden = S.update.zustand !== 'bereit';
}

// ---------- Notizen ----------
function createNote(raw, instant) {
  if (schreibgeschuetzt()) return;
  const n = NL.neueNotiz(raw, new Date(), { kunden: bekannteKunden(), kennungen: D.notizen.map(x => x.kennung) });
  D.notizen.unshift(n); save();
  S.q = ''; $('#q').value = ''; notizVorschau();
  S.tab = 'hotline';
  openSheet(n.id, instant, !n.kunde);
}
const findN = (id) => D.notizen.find(n => n.id === id);
/** Kunden aus bisherigen Notizen, zuletzt bearbeitete zuerst (H-1, 1.4.0). Die gerade offene Notiz zählt nicht mit. */
function bekannteKunden() {
  const gesehen = new Set(), liste = [];
  for (const n of [...D.notizen].sort((a, b) => b.geaendert.localeCompare(a.geaendert))) {
    const k = n.kunde.trim().replace(/\s+/g, ' ');
    if (!k || n.id === S.openId || gesehen.has(k.toLowerCase())) continue;
    gesehen.add(k.toLowerCase()); liste.push(k);
    if (liste.length >= 300) break;
  }
  return liste;
}
function upd(id, patch) { const n = findN(id); if (!n) return; Object.assign(n, patch, { geaendert: nowIso() }); save(); render(); }

function notizHtml(n, imBlatt) {
  return `${imBlatt ? '<span class="grab" aria-hidden="true"></span>' : ''}
    <div class="s-head">
      <div class="s-titlewrap">
        <input class="s-kunde" id="sKunde" type="text" autocomplete="off" placeholder="Kunde …" value="${esc(n.kunde)}" aria-label="Kunde">
        <input class="s-ap" id="sAp" type="text" autocomplete="off" placeholder="Ansprechpartner …" value="${esc(n.ansprechpartner)}" aria-label="Ansprechpartner">
        <span class="s-metaline"><button class="s-kennung press" type="button" data-kennung title="Fall-Kennung kopieren, z. B. für die Suche in Claude" translate="no">${esc(n.kennung)}</button><span class="s-meta num" id="sMeta"></span></span>
      </div>
      <button class="btn-white press" type="button" data-close>Fertig</button>
    </div>
    <div class="s-body">
      <div class="chips" id="sChips"></div>
      <div id="sRR"></div>
      <div id="sTodoBox"></div>
      <div class="s-fields">
        <label>Ticket<span class="field-row"><input class="field" id="sTicket" type="text" autocomplete="off" spellcheck="false" placeholder="z. B. #12345 …" value="${esc(n.ticket)}"><button class="q-btn press" type="button" id="sTicketLink" title="Ticket öffnen" hidden><span class="sr">Ticket öffnen</span>${ICON.ext}</button></span></label>
        <label>Telefon<input class="field" id="sTel" type="tel" inputmode="tel" autocomplete="off" placeholder="Rückrufnummer …" value="${esc(n.telefon)}" style="font-family:var(--body)"></label>
        <label>TeamViewer-ID<span class="field-row"><input class="field mono" id="sTvId" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="123 456 789" value="${esc(NL.tvAnzeige(n.tvId))}"><button class="q-btn press" type="button" data-kopiere="tvId" title="ID kopieren"><span class="sr">TeamViewer-ID kopieren</span>${ICON.kopie}</button></span></label>
        <label>Passwort<span class="field-row"><input class="field mono" id="sTvPw" type="text" autocomplete="off" spellcheck="false" placeholder="TeamViewer-Passwort …" value="${esc(n.tvPw)}"><button class="q-btn press" type="button" data-kopiere="tvPw" title="Passwort kopieren"><span class="sr">Passwort kopieren</span>${ICON.kopie}</button></span></label>
      </div>
      <textarea class="s-text" id="sText" aria-label="Stichpunkte" placeholder="Stichpunkte zum Anruf …">${esc(n.text)}</textarea>
      <div class="s-foot"><span class="saved">${ICON.saved}<span>${S.schutz ? 'Schutzmodus: nicht gespeichert' : 'Automatisch gespeichert'}</span></span><button class="btn-ghost press" type="button" id="sClaude" title="Einstieg für einen neuen Claude-Chat kopieren: Fall-Kennung, Kunde, Ticket, Problem">Für Claude</button><button class="btn-ghost press" type="button" id="sKopie" title="Kunde, Ansprechpartner, Telefon, Ticket, Rückruf und Stichpunkte als Text kopieren">Als Text kopieren</button><button class="link-danger" type="button" id="sDel">Löschen</button></div>
    </div>`;
}

/** Öffnet eine Notiz: breit rechts im Seitenbereich, schmal als Blatt von unten (L-1). */
function openSheet(id, instant, focusKunde) {
  const n = findN(id); if (!n) return;
  if (S.settingsOpen) closeSheet();
  if (S.openId && S.openId !== id) notizSchliessen();
  S.openId = id; S.rrOpen = false; S.todoOpen = false; // H-13: „Nächster Schritt“ beim Öffnen immer zugeklappt
  if (S.breit) {
    $('#sheetHost').innerHTML = '';
    const side = $('#colSide');
    side.classList.add('mit-notiz');
    side.innerHTML = `<section class="panel" aria-label="Anrufnotiz">${notizHtml(n, false)}</section>`;
  } else {
    $('#sheetHost').innerHTML = `<div class="backdrop${instant ? ' instant' : ''}">
      <button class="closer" type="button" tabindex="-1" data-close><span class="sr">Schließen</span></button>
      <section class="sheet" role="dialog" aria-modal="true" aria-label="Anrufnotiz">${notizHtml(n, true)}</section>
    </div>`;
  }
  renderSheetBits();
  ticketLinkAnzeigen();
  const bind = (sel, key) => $(sel).addEventListener('input', (e) => {
    const x = findN(S.openId); if (!x) return;
    x[key] = key === 'tvId' ? e.target.value.replace(/\D/g, '') : e.target.value; x.geaendert = nowIso(); save(); renderSheetMeta(); scheduleListRefresh();
    if (key === 'ticket') ticketLinkAnzeigen();
  });
  bind('#sKunde', 'kunde'); bind('#sAp', 'ansprechpartner'); bind('#sTicket', 'ticket'); bind('#sTel', 'telefon'); bind('#sText', 'text');
  bind('#sTvId', 'tvId'); bind('#sTvPw', 'tvPw');
  bridge.notizOffen(true);
  render();
  (focusKunde ? $('#sKunde') : $('#sText')).focus({ preventScroll: true });
  if (!focusKunde) { const t = $('#sText'); t.setSelectionRange(t.value.length, t.value.length); }
}
function ticketLinkAnzeigen() {
  const btn = $('#sTicketLink'), n = findN(S.openId);
  if (btn && n) btn.hidden = !ticketUrl(n.ticket);
}
let listTimer;
function scheduleListRefresh() { clearTimeout(listTimer); listTimer = setTimeout(render, 300); }

/** Schließt die offene Notiz, verwirft sie, wenn sie leer ist (H-1). Zeichnet nicht neu. */
function notizSchliessen(loeschen) {
  const n = findN(S.openId);
  if (n && (loeschen || NL.istLeer(n))) D.notizen = D.notizen.filter(x => x !== n);
  S.openId = null;
  $('#sheetHost').innerHTML = '';
  const side = $('#colSide'); side.classList.remove('mit-notiz'); side.innerHTML = '';
  bridge.notizOffen(false);
  save(true);
}
function closeSheet() {
  if (S.statusOpen) { S.statusOpen = false; $('#sheetHost').innerHTML = ''; $('#q').focus({ preventScroll: true }); return; }
  if (S.settingsOpen) { S.settingsOpen = false; $('#sheetHost').innerHTML = ''; $('#q').focus({ preventScroll: true }); return; }
  if (!S.openId) return;
  notizSchliessen();
  render(); $('#q').focus({ preventScroll: true });
}
function renderSheetMeta() {
  const n = findN(S.openId); if (!n) return;
  const parts = ['Angelegt ' + fFull.format(new Date(n.erstellt))];
  if (n.geaendert !== n.erstellt) parts.push('geändert ' + relDate(n.geaendert));
  $('#sMeta').textContent = parts.join(' · ');
}
function renderSheetBits() {
  const n = findN(S.openId); if (!n) return;
  renderSheetMeta();
  renderChips(n);
  renderRR(n);
  renderTodoBox(n);
}
/** Feld „Nächster Schritt“: nur aufgeklappt sichtbar, auf- und zuklappen über den Knopf neben „Rückruf“ (H-13, 1.6.1). */
function renderTodoBox(n) {
  const box = $('#sTodoBox'); if (!box) return;
  if (!S.todoOpen) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="s-todo">
      <span class="field-row"><input class="field" id="sTodo" type="text" autocomplete="off" placeholder="Nächster Schritt: Was ist noch zu tun?" aria-label="Nächster Schritt" value="${esc(n.todo)}"><button class="q-btn press todo" type="button" data-act="td:ab" id="sTodoAb" title="To-do abhaken"><span class="sr">To-do abhaken</span>${ICON.todo}</button></span>
      <div class="s-todo-f" id="sTodoF"></div>
    </div>`;
  $('#sTodo').addEventListener('input', (e) => { // ohne Schritt keine Fälligkeit
    const x = findN(S.openId); if (!x) return;
    x.todo = e.target.value; if (!x.todo.trim()) x.todoFaellig = null;
    x.geaendert = nowIso(); save(); renderSheetMeta(); renderChips(x); renderTodo(x); scheduleListRefresh();
  });
  renderTodo(n);
}
/** Klappt das Feld auf und setzt den Cursor hinein. */
function todoFeldOeffnen() {
  const n = findN(S.openId); if (!n) return;
  S.todoOpen = true; renderChips(n); renderTodoBox(n);
  const f = $('#sTodo'); if (f) { f.focus({ preventScroll: true }); f.setSelectionRange(f.value.length, f.value.length); }
}
const morgenIso = () => { const x = new Date(); x.setDate(x.getDate() + 1); return NL.tagIso(x); };
/** Fälligkeit des nächsten Schritts: Heute, Morgen, Datum (H-13). Nur sichtbar, wenn ein Schritt eingetragen ist. */
function renderTodo(n) {
  const box = $('#sTodoF'), ab = $('#sTodoAb'); if (!box) return;
  const hat = !!n.todo.trim();
  if (ab) ab.hidden = !hat;
  const heute = NL.tagIso(new Date()), morgen = morgenIso();
  const knopf = (label, act, an) => `<button class="chip press" type="button" aria-pressed="${an}" data-act="${act}" style="--c:var(--violet)">${label}</button>`;
  const tl = NL.todoLabel(n);
  box.innerHTML = hat ? `${knopf('Heute', 'td:heute', n.todoFaellig === heute)}${knopf('Morgen', 'td:morgen', n.todoFaellig === morgen)}
    <input class="field rr-zeit" type="date" id="sTodoDatum" value="${esc(n.todoFaellig || '')}" aria-label="Fällig am">
    ${n.todoFaellig ? `<span class="s-todo-status ${tl ? tl.zustand : ''}">${esc(tl ? 'fällig ' + tl.text : '')}</span><button class="btn-ghost press" type="button" data-act="td:weg">Ohne Datum</button>` : '<span class="s-todo-status">ohne Fälligkeit</span>'}` : '';
  const d = $('#sTodoDatum');
  if (d) d.addEventListener('change', () => { const x = findN(S.openId); if (x) { upd(x.id, { todoFaellig: d.value || null }); renderChips(x); renderTodo(x); } });
}
/** Felder einer offenen Notiz nach einer Änderung von außen auffrischen (Abhaken, Rückgängig). */
function notizFelderAuffrischen() {
  const n = findN(S.openId); if (!n) return;
  const t = $('#sText'); if (t) t.value = n.text;
  const td = $('#sTodo'); if (td) td.value = n.todo;
  renderSheetBits();
}
/** Schritt abhaken: an die Stichpunkte hängen, Feld leeren, mit Rückgängig (H-13). `zusatz` z. B. { status: 'erledigt' }. */
function todoErledigen(id, zusatz = {}, meldung = 'To-do abgehakt') {
  const n = findN(id); if (!n || !n.todo.trim()) return false;
  const vorher = { text: n.text, todo: n.todo, todoFaellig: n.todoFaellig, status: n.status };
  upd(id, { ...NL.todoAbhaken(n), ...zusatz });
  if (S.openId === id) notizFelderAuffrischen();
  rueckgaengig(meldung, () => { upd(id, vorher); if (S.openId === id) notizFelderAuffrischen(); });
  return true;
}
function renderChips(n) {
  const chip =(label, pressed, act, c) => `<button class="chip press" type="button" aria-pressed="${pressed}" data-act="${act}"${c ? ` style="--c:${c}"` : ''}>${label}</button>`;
  const st = NL.rrState(n);
  $('#sChips').innerHTML = [
    chip('Offen', n.status === 'offen', 'st:offen', 'var(--cyan)'),
    chip('Wartet', n.status === 'wartet', 'st:wartet', 'var(--amber)'),
    chip('Erledigt', n.status === 'erledigt', 'st:erledigt', 'var(--lime)'),
    '<span class="chip-sep" aria-hidden="true"></span>',
    chip('Prio hoch', n.prio === 'hoch', 'pr:hoch', 'var(--pink)'),
    chip('Niedrig', n.prio === 'niedrig', 'pr:niedrig', '#c9ccd3'),
    '<span class="chip-sep" aria-hidden="true"></span>',
    chip(n.rueckruf ? 'Rückruf ' + esc(rrLabel(n.rueckruf)) : '+ Rückruf', !!n.rueckruf || S.rrOpen, 'rr', st === 'over' ? 'var(--pink)' : 'var(--amber)'),
    todoChip(n),
  ].join('');
}
/** Knopf „Nächster Schritt“ in der Knopfzeile: zeigt, ob ein Schritt da ist und wann er fällig ist (H-13). */
function todoChip(n) {
  const hat = !!n.todo.trim(), tl = NL.todoLabel(n);
  const label = hat ? 'To-do' + (tl ? ' ' + tl.text : '') : '+ Nächster Schritt';
  const farbe = tl && tl.zustand === 'over' ? 'var(--pink)' : 'var(--violet)';
  return `<button class="chip press" type="button" aria-pressed="${hat || !!S.todoOpen}" aria-expanded="${!!S.todoOpen}" data-act="td" style="--c:${farbe}" title="Nächster Schritt (Strg+T)">${esc(label)}</button>`;
}
/** Rückruf-Eingabe: Datum steht schon auf heute, nur die Uhrzeit fehlt (H-6). */
function renderRR(n) {
  $('#sRR').innerHTML = S.rrOpen ? `<div class="rr">
      <input class="field" type="date" id="rrDatum" value="${NL.rueckrufDatum(n.rueckruf)}" aria-label="Rückruf Datum">
      <input class="field rr-zeit" type="time" id="rrZeit" value="${NL.rueckrufZeit(n.rueckruf)}" aria-label="Rückruf Uhrzeit">
      <button class="btn-ghost press" type="button" data-act="rr:+1">+1 Std.</button>
      <button class="btn-ghost press" type="button" data-act="rr:morgen">Morgen 9:00</button>
      ${n.rueckruf ? '<button class="btn-ghost danger press" type="button" data-act="rr:weg">Entfernen</button>' : ''}
    </div>` : '';
  const uebernehmen = () => {
    const iso = NL.rueckrufAus($('#rrDatum').value, $('#rrZeit').value);
    if (iso && iso !== n.rueckruf) setRR(iso, true);
  };
  for (const id of ['#rrDatum', '#rrZeit']) { const el = $(id); if (el) el.addEventListener('change', uebernehmen); }
}
/** Rückruf setzen. `ausEingabe` = aus den Feldern, dann bleibt die Eingabe stehen und behält den Fokus. */
function setRR(iso, ausEingabe) {
  const n = findN(S.openId); if (!n) return;
  n.rueckruf = iso; n.erinnertFuer = null; n.geaendert = nowIso();
  save();
  if (ausEingabe) { renderSheetMeta(); renderChips(n); } else renderSheetBits();
  render();
}

/** Fensterbreite wechselt zwischen ein- und zweispaltig: offene Notiz umhängen, nichts verlieren (L-1). */
BREIT.addEventListener('change', (e) => {
  S.breit = e.matches;
  const offen = S.openId;
  if (offen) {
    S.openId = null;
    $('#sheetHost').innerHTML = ''; const side = $('#colSide'); side.classList.remove('mit-notiz'); side.innerHTML = '';
    openSheet(offen, true, false);
  } else render();
});

// ---------- Einstellungen (A-2, H-8, U-2) ----------
function updateText(s) {
  switch (s.zustand) {
    case 'dev': return { t: s.text };
    case 'suche': return { t: 'Wird gesucht …' };
    case 'aktuell': return { t: 'Aktuell' + (s.geprueft ? ' · geprüft ' + fTime.format(new Date(s.geprueft)) : ''), c: 'ok' };
    case 'laedt': return { t: `Version ${s.version} wird geladen (${s.prozent || 0} %)` };
    case 'bereit': return { t: `Version ${s.version} ist bereit`, c: 'ok' };
    case 'fehler': return { t: 'Fehler: ' + s.text, c: 'err' };
    default: return { t: 'Automatische Prüfung jede Stunde' };
  }
}
function openSettings() {
  if (S.openId) { notizSchliessen(); render(); }
  S.statusOpen = false;
  S.settingsOpen = true; S.ticketEntwurf = null; S.ticketFehler = '';
  $('#sheetHost').innerHTML = `<div class="backdrop">
    <button class="closer" type="button" tabindex="-1" data-close><span class="sr">Schließen</span></button>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="Einstellungen">
      <span class="grab" aria-hidden="true"></span>
      <div class="s-head">
        <div class="s-titlewrap"><h2 class="s-title">Einstellungen</h2><span class="s-meta num">Noteline ${esc(S.version)}</span></div>
        <button class="btn-white press" type="button" data-close>Fertig</button>
      </div>
      <div class="s-body" id="setBody"></div>
    </section>
  </div>`;
  renderSettings();
  $('#setBody button:not(:disabled)')?.focus({ preventScroll: true });
}
function renderSettings() {
  if (!S.settingsOpen) return;
  const body = $('#setBody');
  const aktivEl = document.activeElement;
  const fokusId = aktivEl && body.contains(aktivEl) && aktivEl.id && aktivEl.tagName === 'INPUT' ? aktivEl.id : null;
  const auswahl = fokusId ? [aktivEl.selectionStart, aktivEl.selectionEnd] : null;
  const scroll = body.scrollTop;
  const u = updateText(S.update);
  const busy = ['suche', 'laedt', 'dev'].includes(S.update.zustand);
  const updBtn = S.update.zustand === 'bereit'
    ? '<button class="btn-copy press" type="button" data-set="install">Jetzt neu starten</button>'
    : `<button class="btn-ghost press" type="button" data-set="check"${busy ? ' disabled' : ''}>Nach Updates suchen</button>`;
  const sw = (key, an, aus) => `<button class="switch" type="button" role="switch" aria-pressed="${!!an}" aria-checked="${!!an}" data-set="${key}"${aus ? ' disabled' : ''}><span class="sr">umschalten</span></button>`;
  const seg = (wert, label) => `<button type="button" class="press" data-thema="${wert}" aria-pressed="${S.einst.theme === wert}">${label}</button>`;
  const ticketWert = S.ticketEntwurf ?? S.einst.ticketLink;
  body.innerHTML = `<div class="set-list">
    <div class="set-row"><div class="set-label"><strong>Updates</strong><span class="${u.c || ''}" aria-live="polite">${esc(u.t)}</span></div>${updBtn}</div>
    <div class="set-row"><div class="set-label"><strong>Erscheinungsbild</strong></div><div class="seg" role="group" aria-label="Erscheinungsbild">${seg('dunkel', 'Dunkel')}${seg('hell', 'Hell')}${seg('system', 'Wie Windows')}</div></div>
    <div class="set-row"><div class="set-label"><strong>Uhr anzeigen</strong><span>Datum und Uhrzeit oben in der Titelleiste.</span></div>${sw('uhr', S.einst.uhr)}</div>
    <div class="set-row stack"><div class="set-label"><strong>Ticket-Link</strong><span>Adresse eures Ticketsystems mit &lt;TICKET&gt; als Platzhalter. Dann öffnet ein Klick das Ticket einer Notiz. Bleibt nur auf diesem Rechner.</span></div>
      <input class="field" id="setTicket" type="url" autocomplete="off" spellcheck="false" placeholder="https://support.example.org/tickets?id=<TICKET>" value="${esc(ticketWert)}">
      ${S.ticketFehler ? `<div class="set-label"><span class="err">${esc(S.ticketFehler)}</span></div>` : ''}</div>
    ${statusEinstellungenHtml(sw)}
    <div class="set-row"><div class="set-label"><strong>Mit Windows starten</strong><span>${S.autostart.moeglich ? 'Noteline öffnet sich beim Anmelden.' : 'Nur in der installierten Version.'}</span></div>${sw('autostart', S.autostart.an, !S.autostart.moeglich)}</div>
    <div class="set-row"><div class="set-label"><strong>Immer im Vordergrund</strong><span>Fenster bleibt über anderen Programmen.</span></div>${sw('pin', S.immerVorne)}</div>
    <div class="set-row"><div class="set-label"><strong>Speicherort</strong><button class="pfad press" type="button" data-set="ordner" title="Ordner im Explorer öffnen">${esc(S.ordner)}</button><span>${S.verschluesselt ? 'Notizen und Wissen verschlüsselt, nur auf diesem Rechner und nur für dein Windows-Konto lesbar.' : 'Notizen und Wissen als Datei, nur auf diesem Rechner. Die Verschlüsselung von Windows ist nicht verfügbar.'}</span></div></div>
    <div class="set-row"><div class="set-label"><strong>Im Hintergrund</strong><span>Noteline zeigt sich nur als Symbol unten rechts im Infobereich, nicht in der Taskleiste. Klick darauf oder Strg+Alt+H öffnet es, das Kreuz versteckt es wieder. Beenden über Rechtsklick auf das Symbol.</span></div></div>
    <div class="set-row stack"><div class="set-label"><strong>Tastenkürzel</strong></div>
      <div class="keys">
        <span class="kbd">Strg K</span><span>Suchen / notieren</span>
        <span class="kbd">Strg N</span><span>Neue Notiz</span>
        <span class="kbd">Strg T</span><span>In der Notiz zum Feld „Nächster Schritt“</span>
        <span class="kbd">Strg Enter</span><span>Besten Wissens-Treffer der Suche kopieren</span>
        <span class="kbd">Alt 1–9</span><span>Favoriten kopieren</span>
        <span class="kbd">Strg 1 / 2</span><span>Hotline / Wissen (schmales Fenster)</span>
        <span class="kbd">Strg Alt H</span><span>Noteline von überall nach vorne holen</span>
        <span class="kbd">Esc</span><span>Schließen / Suche leeren</span>
      </div>
    </div>
  </div>`;
  body.scrollTop = scroll;
  if (fokusId) { const el = document.getElementById(fokusId); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(...auswahl); } catch { /* Feld ohne Textauswahl */ } } }
}
async function ticketLinkSpeichern(wert) {
  const v = wert.trim();
  const fehler = NL.pruefeTicketVorlage(v);
  S.ticketFehler = fehler || '';
  if (!fehler && v !== S.einst.ticketLink) {
    await bridge.einstellungSetzen('ticketLink', v);
    S.einst.ticketLink = v; S.ticketEntwurf = null;
    toast(v ? 'Ticket-Link gespeichert' : 'Ticket-Link entfernt');
    render();
  }
  renderSettings();
}
async function setImmerVorne(an) {
  S.immerVorne = !!(await bridge.immerVorne(an));
  $('#pin').setAttribute('aria-pressed', String(S.immerVorne));
  renderSettings();
}
function uhrAnzeigen() { $('#clock').hidden = !S.einst.uhr; if (S.einst.uhr) tick(); }
async function settingAction(k, btn) {
  if (k === 'check') { S.update = { zustand: 'suche' }; renderSettings(); S.update = await bridge.updateSuchen(); renderSettings(); renderBanner(); return; }
  if (k === 'install') { save('sync'); return bridge.updateInstallieren(); }
  if (k === 'autostart') { S.autostart = await bridge.autostart(btn.getAttribute('aria-pressed') !== 'true'); return renderSettings(); }
  if (k === 'pin') return setImmerVorne(!S.immerVorne);
  if (k === 'uhr') { S.einst.uhr = !S.einst.uhr; await bridge.einstellungSetzen('uhr', S.einst.uhr); uhrAnzeigen(); return renderSettings(); }
  if (k === 'ordner') return bridge.ordnerOeffnen();
  if (k === 'status') { S.statusFehler = ''; return statusSetzen({ aktiv: !S.status.aktiv }); }
  if (k === 'quelleNeu') return statusQuelleHinzufuegen();
}

// ---------- Statusmonitor (S-1 – S-4) ----------
const ZUSTAND_TEXT = { ok: 'In Ordnung', wartung: 'Wartung', stoerung: 'Störung', ausfall: 'Ausfall', unbekannt: 'Unbekannt' };
const ART_TEXT = { ti: 'TI-Status-API', statuspage: 'Statusseite', erreichbar: 'Erreichbarkeit' };
const hostVon = (url) => { try { return new URL(url).host; } catch { return url; } };

async function statusSetzen(patch) {
  const d = await bridge.statusEinstellungen(patch);
  if (d) S.status = d;
  renderStatusPill(); renderSettings(); renderStatus();
}

/** Kleines Feld links neben der Uhr (S-3). */
function renderStatusPill() {
  const pill = $('#statusPill');
  pill.hidden = !S.status.aktiv;
  if (!S.status.aktiv) return;
  const g = S.status.gesamt || { zustand: 'unbekannt' };
  const erste = !S.status.ergebnisse.length;
  const text = erste ? (S.status.laeuft ? 'Prüfe …' : 'Status') : g.zustand === 'ok' ? 'Status ok'
    : g.zustand === 'unbekannt' ? 'Status ?' : `${ZUSTAND_TEXT[g.zustand]}${g.betroffen > 1 ? ' · ' + g.betroffen : ''}`;
  pill.dataset.zustand = erste ? 'unbekannt' : g.zustand;
  $('#statusText').textContent = text;
  pill.title = 'Dienst-Status' + (erste ? '' : ': ' + S.status.ergebnisse.map(e => `${e.name} ${ZUSTAND_TEXT[e.zustand].toLowerCase()}`).join(', '));
}

function openStatus() {
  if (S.openId) { notizSchliessen(); render(); }
  S.settingsOpen = false; S.statusOpen = true;
  $('#sheetHost').innerHTML = `<div class="backdrop">
    <button class="closer" type="button" tabindex="-1" data-close><span class="sr">Schließen</span></button>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="Dienst-Status">
      <span class="grab" aria-hidden="true"></span>
      <div class="s-head">
        <div class="s-titlewrap"><h2 class="s-title">Dienst-Status</h2><span class="s-meta num" id="statusMeta"></span></div>
        <button class="btn-ghost press" type="button" data-statuspruefen>Jetzt prüfen</button>
        <button class="btn-white press" type="button" data-close>Fertig</button>
      </div>
      <div class="s-body" id="statusBody"></div>
    </section>
  </div>`;
  renderStatus();
}

function renderStatus() {
  if (!S.statusOpen) return;
  const d = S.status;
  const zeiten = d.ergebnisse.map(e => e.geprueft).filter(Boolean).sort();
  $('#statusMeta').textContent = !d.aktiv ? 'Statusmonitor ist aus'
    : `Prüft alle ${d.intervall} Min.${zeiten.length ? ' · zuletzt ' + fTime.format(new Date(zeiten[zeiten.length - 1])) : ''}${d.laeuft ? ' · prüft gerade …' : ''}`;
  const knopf = $('[data-statuspruefen]'); if (knopf) knopf.disabled = !d.aktiv || !!d.laeuft;
  const body = $('#statusBody');
  if (!d.aktiv || !d.quellen.some(q => q.aktiv)) {
    body.innerHTML = `<div class="empty"><strong>Noch keine Dienste ausgewählt</strong><span>In den Einstellungen den Statusmonitor einschalten und Dienste anhaken, z. B. das TI-Lagebild.</span><button class="btn-copy press" type="button" data-statuseinst>Einstellungen öffnen</button></div>`;
    return;
  }
  if (!d.ergebnisse.length) { body.innerHTML = '<div class="empty"><strong>Wird geprüft …</strong></div>'; return; }
  body.innerHTML = d.ergebnisse.map(e => `<div class="st-dienst" data-zustand="${e.zustand}">
      <div class="st-kopf"><span class="st-dot" aria-hidden="true"></span><strong>${esc(e.name)}</strong><span class="st-zustand">${ZUSTAND_TEXT[e.zustand]}</span>
        <button class="w-tool press" type="button" data-statuslink="${esc(e.id)}" title="Originalseite öffnen"><span class="sr">Originalseite öffnen</span>${ICON.ext}</button></div>
      ${e.meldungen.map(m => `<div class="st-meldung"><div><b>${esc(m.titel)}</b>${m.seit ? ` <span class="st-seit">seit ${esc(relDate(m.seit))}${NL.tageZwischen(new Date(m.seit), new Date()) === 0 ? '' : ' ' + esc(fTime.format(new Date(m.seit)))}</span>` : ''}</div>${m.text ? `<p>${esc(m.text)}</p>` : ''}</div>`).join('')}
      ${e.fehler ? `<p class="st-fehler">Abruf fehlgeschlagen: ${esc(e.fehler)}</p>` : ''}
    </div>`).join('');
}

function statusEinstellungenHtml(sw) {
  const d = S.status;
  const kopf = `<div class="set-row-kopf"><div class="set-label"><strong>Statusmonitor</strong><span>Prüft öffentliche Statusseiten, z. B. das TI-Lagebild der gematik, und meldet Störungen sofort per Windows-Benachrichtigung. Es werden keine eigenen Daten gesendet.</span></div>${sw('status', d.aktiv)}</div>`;
  if (!d.aktiv) return `<div class="set-row stack">${kopf}</div>`;
  const quellen = d.quellen.map(q => `<div class="st-quelle">
      <button class="switch" type="button" role="switch" aria-pressed="${!!q.aktiv}" aria-checked="${!!q.aktiv}" data-quelle="${esc(q.id)}"><span class="sr">${esc(q.name)} prüfen</span></button>
      <div class="set-label"><strong>${esc(q.name)}</strong><span>${ART_TEXT[q.art]} · ${esc(hostVon(q.url))}</span></div>
      ${(d.vorlagen || []).includes(q.id) ? '' : `<button class="btn-ghost danger press" type="button" data-quelleweg="${esc(q.id)}">Entfernen</button>`}
    </div>`).join('');
  const intervall = [5, 15, 30].map(m => `<button type="button" class="press" data-intervall="${m}" aria-pressed="${d.intervall === m}">${m} Min.</button>`).join('');
  return `<div class="set-row stack">${kopf}
    <div class="set-row-kopf"><div class="set-label"><span>Prüfen alle</span></div><div class="seg" role="group" aria-label="Prüfabstand">${intervall}</div></div>
    <div class="st-quellen">${quellen}</div>
    <div class="st-neu">
      <input class="field" id="stName" type="text" autocomplete="off" placeholder="Name, z. B. Hosting" value="${esc(S.statusNeu.name)}" aria-label="Name des Dienstes">
      <input class="field" id="stUrl" type="url" autocomplete="off" spellcheck="false" placeholder="Statusseite oder Webseite, z. B. status.example.org" value="${esc(S.statusNeu.url)}" aria-label="Adresse">
      <button class="btn-ghost press" type="button" data-set="quelleNeu"${S.statusTestet ? ' disabled' : ''}>${S.statusTestet ? 'Prüfe …' : 'Hinzufügen'}</button>
    </div>
    ${S.statusFehler ? `<div class="set-label"><span class="err">${esc(S.statusFehler)}</span></div>` : ''}
  </div>`;
}

async function statusQuelleHinzufuegen() {
  const name = S.statusNeu.name.trim(), url = S.statusNeu.url.trim();
  if (!name || !url) { S.statusFehler = 'Bitte Name und Adresse eintragen.'; return renderSettings(); }
  S.statusTestet = true; S.statusFehler = ''; renderSettings();
  const t = await bridge.statusQuelleTesten(url);
  S.statusTestet = false;
  if (!t || !t.ok) { S.statusFehler = (t && t.fehler) || 'Adresse konnte nicht geprüft werden.'; return renderSettings(); }
  const quellen = [...S.status.quellen, { id: 'eigen-' + NL.uid(), name, art: t.art, url: t.url, link: /^https?:\/\//i.test(url) ? url : 'https://' + url, aktiv: true }];
  S.statusNeu = { name: '', url: '' };
  await statusSetzen({ quellen });
  toast(`„${name}“ hinzugefügt (${ART_TEXT[t.art]})${t.hinweis ? ' – ' + t.hinweis : ''}`);
}

// ---------- Erinnerungen (H-6) ----------
function checkReminders() {
  const faellig = NL.faelligeErinnerungen(D.notizen);
  for (const n of faellig) {
    bridge.erinnern({ titel: 'Rückruf: ' + (NL.kundeMitAnsprechpartner(n) || 'Ohne Kunde'), text: [n.telefon, NL.ersteZeile(n.text)].filter(Boolean).join(' · ') || 'Rückruf fällig', id: n.id });
    n.erinnertFuer = n.rueckruf;
  }
  if (faellig.length) { save(); render(); }
  // H-13: einmal am Tag ab 7 Uhr eine Sammel-Meldung für heute fällige oder überfällige Schritte
  const jetzt = new Date(), heute = NL.tagIso(jetzt);
  if (!S.schutz && jetzt.getHours() >= 7 && D.ui.todoMeldung !== heute) {
    const f = NL.faelligeTodos(D.notizen, jetzt);
    if (f.length) {
      const zeilen = f.slice(0, 3).map(n => `${NL.kundeMitAnsprechpartner(n) || 'Ohne Kunde'}: ${n.todo.trim()}`);
      if (f.length > 3) zeilen.push(`… und ${f.length - 3} weitere`);
      bridge.erinnern({ titel: f.length === 1 ? 'Ein To-do für heute' : `${f.length} To-dos für heute`, text: zeilen.join('\n'), id: f.length === 1 ? f[0].id : null });
    }
    D.ui.todoMeldung = heute; save();
  }
}

// ---------- Ereignisse ----------
document.addEventListener('click', (e) => {
  const t = e.target.closest('button, [data-open]'); if (!t) return;
  const d = t.dataset;
  if (d.open) return openSheet(d.open, e.detail === 0);
  if (d.set) return settingAction(d.set, t);
  if (d.thema) { S.einst.theme = d.thema; bridge.einstellungSetzen('theme', d.thema); return renderSettings(); }
  if (d.ticket) { const n = findN(d.ticket); const url = n && ticketUrl(n.ticket); return url && bridge.linkOeffnen(url); }
  if (t.id === 'sTicketLink') { const n = findN(S.openId); const url = n && ticketUrl(n.ticket); return url && bridge.linkOeffnen(url); }
  if (d.todoab) return todoErledigen(d.todoab);
  if (d.done) {
    const n = findN(d.done); if (!n) return;
    if (n.status !== 'erledigt' && todoErledigen(n.id, { status: 'erledigt' }, 'Erledigt – To-do mit abgehakt')) return;
    upd(d.done, { status: n.status === 'erledigt' ? 'offen' : 'erledigt' });
    if (S.openId === n.id) renderSheetBits();
    return toast(n.status === 'erledigt' ? 'Erledigt' : 'Wieder offen');
  }
  if (d.lane) { D.ui.closed[d.lane] = !D.ui.closed[d.lane]; save(); return render(); }
  if (d.tab) return setTab(d.tab);
  if ('close' in d) return closeSheet();
  if (d.act) {
    const n = findN(S.openId); if (!n) return;
    const [k, v] = d.act.split(':');
    if (k === 'st' && v === 'erledigt' && n.status !== 'erledigt' && todoErledigen(n.id, { status: 'erledigt' }, 'Erledigt – To-do mit abgehakt')) return;
    if (k === 'td') { // H-13: auf-/zuklappen, Fälligkeit und Abhaken
      if (!v) { if (S.todoOpen) { S.todoOpen = false; return renderSheetBits(); } return todoFeldOeffnen(); }
      if (v === 'ab') { todoErledigen(n.id); S.todoOpen = false; renderSheetBits(); return $('#q').focus({ preventScroll: true }); }
      const ziel = v === 'heute' ? NL.tagIso(new Date()) : v === 'morgen' ? morgenIso() : null;
      upd(n.id, { todoFaellig: n.todoFaellig === ziel ? null : ziel });
      renderChips(n);
      return renderTodo(n);
    }
    if (k === 'st') upd(n.id, { status: v });
    else if (k === 'pr') upd(n.id, { prio: n.prio === v ? 'normal' : v });
    else if (k === 'rr' && !v) { S.rrOpen = !S.rrOpen; }
    else if (k === 'rr' && v === '+1') { const base = n.rueckruf && new Date(n.rueckruf) > new Date() ? new Date(n.rueckruf) : new Date(); base.setHours(base.getHours() + 1); base.setSeconds(0, 0); return setRR(base.toISOString()); }
    else if (k === 'rr' && v === 'morgen') { const x = new Date(); x.setDate(x.getDate() + 1); x.setHours(9, 0, 0, 0); return setRR(x.toISOString()); }
    else if (k === 'rr' && v === 'weg') { S.rrOpen = false; return setRR(null); }
    return renderSheetBits();
  }
  if (t.id === 'sDel') { // A-4: sofort löschen, mit Rückgängig
    const n = findN(S.openId); if (!n) return;
    const index = D.notizen.indexOf(n), kopie = { ...n };
    notizSchliessen(true); render(); $('#q').focus({ preventScroll: true });
    return rueckgaengig('Notiz gelöscht', () => { D.notizen.splice(Math.min(index, D.notizen.length), 0, kopie); save(); render(); });
  }
  if (d.kopiere) { // TeamViewer-ID oder -Passwort kopieren (H-12)
    const n = findN(S.openId); if (!n || !n[d.kopiere]) return toast('Noch nichts eingetragen');
    copyText(n[d.kopiere], null); return toast(d.kopiere === 'tvId' ? 'TeamViewer-ID kopiert' : 'Passwort kopiert');
  }
  if ('kennung' in d) { const n = findN(S.openId); if (n) { copyText(n.kennung, null); toast(`Kennung ${n.kennung} kopiert`); } return; } // H-14
  if (t.id === 'sClaude') { const n = findN(S.openId); if (n) { copyText(NL.claudeEinstieg(n), null); toast('Für Claude kopiert – in einem neuen Chat einfügen'); } return; }
  if (t.id === 'sKopie') { const n = findN(S.openId); if (n) { copyText(NL.notizAlsText(n), null); toast('Notiz als Text kopiert'); } return; }
  if (d.undo !== undefined) return rueckgaengigAusfuehren();
  if (t.id === 'qCreate') return createNote(S.q, false);
  if (t.id === 'pin') return setImmerVorne(!S.immerVorne);
  if (t.id === 'settings') return S.settingsOpen ? closeSheet() : openSettings();
  if (t.id === 'statusPill') return S.statusOpen ? closeSheet() : openStatus();
  if ('statuspruefen' in d) { bridge.statusPruefen(); return; }
  if ('statuseinst' in d) return openSettings();
  if (d.statuslink) { const e = S.status.ergebnisse.find(x => x.id === d.statuslink); return e && bridge.linkOeffnen(e.link); }
  if (d.intervall) return statusSetzen({ intervall: Number(d.intervall) });
  if (d.quelle) return statusSetzen({ quellen: S.status.quellen.map(q => q.id === d.quelle ? { ...q, aktiv: !q.aktiv } : q) });
  if (d.quelleweg) return statusSetzen({ quellen: S.status.quellen.filter(q => q.id !== d.quelleweg) });
  if ('wneu' in d) return wissenNeu();
  const w = D.wissen.find(x => x.id === (d.wcopy || d.wopen || d.wmail || d.wfav || d.wdel));
  if (d.wcopy) return w && wissenKopieren(w);
  if (d.wopen) { const url = w && wissenWert(w).trim(); return url && bridge.linkOeffnen(url); }
  if (d.wmail) return w && bridge.linkOeffnen('mailto:' + w.wert.trim());
  if (d.wfav) { if (!w || schreibgeschuetzt()) return; w.favorit = !w.favorit; save(); render(); return toast(w.favorit ? 'Als Favorit angeheftet' : 'Aus Favoriten entfernt'); }
  if (d.wedit) { setEditW(S.editW === d.wedit ? null : d.wedit); return render(); }
  if ('wcancel' in d) { setEditW(null); return render(); }
  if (d.wdel) { // A-4
    if (!w) return;
    const index = D.wissen.indexOf(w), werte = D.ui.platzhalter[w.id];
    D.wissen = D.wissen.filter(x => x !== w); delete D.ui.platzhalter[w.id];
    setEditW(null); save(); render();
    return rueckgaengig('Eintrag gelöscht', () => { D.wissen.splice(Math.min(index, D.wissen.length), 0, w); if (werte) D.ui.platzhalter[w.id] = werte; save(); render(); });
  }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-wform]'); if (!f) return;
  e.preventDefault();
  if (schreibgeschuetzt()) return;
  const fd = new FormData(f);
  const titel = String(fd.get('titel') || '').trim(), wert = String(fd.get('wert') || '').trim();
  if (!wert) return toast('Der Wert darf nicht leer sein');
  const w = D.wissen.find(x => x.id === f.dataset.wform); if (w) Object.assign(w, { titel, wert });
  setEditW(null); save(); render(); toast('Gespeichert');
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'setTicket') { S.ticketEntwurf = e.target.value; return; }
  if (e.target.id === 'stName' || e.target.id === 'stUrl') { S.statusNeu[e.target.id === 'stName' ? 'name' : 'url'] = e.target.value; S.statusFehler = ''; return; }
  if (e.target.id === 'wNeu') { S.wNeu = e.target.value; $('#wVorschau').innerHTML = vorschauHtml(S.wNeu); return; }
  const id = e.target.dataset && e.target.dataset.ph;
  if (!id) return;
  const w = D.wissen.find(x => x.id === id); if (!w) return;
  D.ui.platzhalter[id] = { ...(D.ui.platzhalter[id] || {}), [e.target.dataset.phname]: e.target.value };
  save();
  const out = $(`[data-genout="${CSS.escape(id)}"]`); if (out) out.innerHTML = genOutHtml(w);
});
document.addEventListener('change', (e) => { if (e.target.id === 'setTicket') ticketLinkSpeichern(e.target.value); });
document.addEventListener('keydown', (e) => {
  if (e.target.id === 'wNeu' && e.key === 'Enter') { e.preventDefault(); wissenNeu(); }
  if ((e.target.id === 'stUrl' || e.target.id === 'stName') && e.key === 'Enter') { e.preventDefault(); statusQuelleHinzufuegen(); }
  if (e.target.id === 'wNeu' && e.key === 'Escape' && S.wNeu) { e.preventDefault(); e.stopPropagation(); S.wNeu = ''; e.target.value = ''; $('#wVorschau').innerHTML = vorschauHtml(''); }
}, true);
/** Bester Wissens-Treffer zur aktuellen Suche (W-6). */
const ersterWissensTreffer = () => (NL.wissenAbschnitte(D.wissen, S.q)[0] || { items: [] }).items[0];
/** Live-Vorschau beim Anlegen einer Notiz (H-11): zeigt, welche Felder erkannt werden. */
function notizVorschau() {
  const box = $('#qVorschau');
  const aktiv = !!S.q.trim() && (S.breit || S.tab === 'hotline');
  box.hidden = !aktiv;
  if (!aktiv) return;
  const kunden = bekannteKunden();
  const p = NL.parseQuickInput(S.q, { kunden });
  S.kundenVorschlag = NL.kundenVorschlag(S.q, kunden);
  const chip = (label, wert) => `<span class="vs-chip${wert ? ' an' : ''}"><b>${label}</b><span>${wert ? esc(wert) : '<i>–</i>'}</span></span>`;
  const bekannt = p.kunde && kunden.some(k => k.toLowerCase() === p.kunde.toLowerCase());
  let tipp;
  if (S.kundenVorschlag) tipp = `<span class="vs-vorschlag-kunde">Bekannter Kunde: <b>${esc(S.kundenVorschlag.name)}</b> – <span class="kbd">Tab</span> übernimmt</span>`;
  else if (NL.nurKuerzel(S.q)) tipp = 'Jetzt den Namen eintippen, z. B. „PX Sonnenschein“ oder „KD Müller“.';
  else if (!p.kunde) tipp = 'Tipp: Kunde zuerst, z. B. „PX Sonnenschein, …“, „KD Muster GmbH …“, „Dr. Müller, …“ oder „Name: …“.';
  else if (p.kundeOffen) tipp = '<span class="kbd">,</span> Komma beendet den Namen, danach folgt der Stichpunkt.'; // H-1 (1.4.2)
  else if (!bekannt && !/[,:;]/.test(S.q) && /^[A-ZÄÖÜ]/.test(p.text)) tipp = `Name länger als „${esc(p.kunde)}“? Komma nach dem Namen setzen, z. B. „PX Sonnenschein am Park, …“. Danach kennt Noteline den Kunden.`;
  else tipp = bekannt ? 'Bekannter Kunde erkannt.' : '';
  const tv = p.tvId ? chip('TeamViewer', NL.tvAnzeige(p.tvId) + (p.tvPw ? ' · Passwort ✓' : '')) : '';
  box.innerHTML = `<div class="vs-chips">${chip('Kunde', p.kunde)}${chip('Ansprechpartner', p.ansprechpartner)}${chip('Telefon', p.telefon)}${chip('Ticket', p.ticket)}${tv}${chip('Stichpunkt', p.text)}${p.todo ? chip('To-do', p.todo + (p.todoFaellig ? ' · fällig ' + NL.todoLabel({ todo: p.todo, todoFaellig: p.todoFaellig, status: 'offen' }).text : '')) : ''}</div>
    <div class="vs-hinweis"><span>Enter legt die Notiz an, alles bleibt danach änderbar.</span>${tipp ? `<span>${tipp}</span>` : ''}</div>`;
}
$('#q').addEventListener('input', (e) => { S.q = e.target.value; render(); notizVorschau(); });
$('#q').addEventListener('keydown', (e) => {
  if (e.key === 'Tab' && !e.shiftKey && S.kundenVorschlag && (S.breit || S.tab === 'hotline')) {
    e.preventDefault();
    S.q = S.kundenVorschlag.eingabe; e.target.value = S.q;
    e.target.setSelectionRange(S.q.length, S.q.length);
    render(); notizVorschau();
    return;
  }
  const wissenTab = !S.breit && S.tab === 'wissen';
  if (e.key === 'Enter' && (e.ctrlKey || wissenTab) && S.q.trim()) {
    e.preventDefault();
    const w = ersterWissensTreffer();
    return w ? wissenKopieren(w, true) : toast('Kein Wissens-Eintrag gefunden');
  }
  if (e.key === 'Enter' && (S.breit || S.tab === 'hotline') && S.q.trim()) { e.preventDefault(); createNote(S.q, true); }
  if (e.key === 'Escape' && S.q) { e.preventDefault(); S.q = ''; e.target.value = ''; render(); notizVorschau(); }
});
document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (e.altKey && !e.ctrlKey && /^[1-9]$/.test(e.key)) { // W-5: Favoriten kopieren
    e.preventDefault();
    const w = NL.favoriten(D.wissen)[+e.key - 1];
    return w ? wissenKopieren(w, true) : toast(`Kein Favorit auf Alt+${e.key}`);
  }
  if (e.ctrlKey && !e.altKey && k === 'k') { e.preventDefault(); closeSheet(); $('#q').focus({ preventScroll: true }); $('#q').select(); }
  else if (e.ctrlKey && !e.altKey && k === 'n') { e.preventDefault(); closeSheet(); createNote('', true); }
  else if (e.ctrlKey && !e.altKey && k === 't' && S.openId) { e.preventDefault(); todoFeldOeffnen(); } // H-13
  else if (e.ctrlKey && !e.altKey && k === '1') { e.preventDefault(); setTab('hotline'); }
  else if (e.ctrlKey && !e.altKey && k === '2') { e.preventDefault(); setTab('wissen'); }
  else if (e.key === 'Escape' && (S.openId || S.settingsOpen || S.statusOpen)) { e.preventDefault(); closeSheet(); }
  else if (e.key === 'Escape' && S.editW) { setEditW(null); render(); }
});
// Dateien ins Fenster ziehen: nichts tun (A-1)
for (const typ of ['dragover', 'drop']) {
  document.addEventListener(typ, (e) => {
    if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; }
  });
}
window.addEventListener('beforeunload', () => save('sync')); // D-4
// Die Seite selbst darf nie verrutschen, sonst verschwindet die Titelleiste (A-1, 1.2.5)
const seiteZuruecksetzen = () => {
  for (const el of [document.documentElement, document.body, $('#app')]) if (el.scrollTop || el.scrollLeft) { el.scrollTop = 0; el.scrollLeft = 0; }
};
window.addEventListener('scroll', seiteZuruecksetzen, true);
window.addEventListener('resize', seiteZuruecksetzen);
bridge.beiNotizOeffnen((id) => { setTab('hotline'); openSheet(id, true); });
bridge.beiUpdateStatus((s) => { S.update = s; renderBanner(); renderSettings(); });
bridge.beiTheme((t) => { document.documentElement.dataset.theme = t; });
bridge.beiStatus((d) => { S.status = d; renderStatusPill(); renderStatus(); renderSettings(); });
bridge.beiStatusOeffnen(() => openStatus());

function tick() { const d = new Date(); $('#clock').textContent = fClock.format(d).replace(',', '') + ' · ' + fTime.format(d); }

// ---------- Start ----------
(async () => {
  const r = await bridge.laden();
  S.ordner = r.ordner || '';
  S.datei = r.datei || 'daten.json';
  S.verschluesselt = !!r.verschluesselt;
  if (r.status === 'defekt') S.schutz = r;
  else if (r.daten) {
    D = NL.normalize(r.daten);
    // H-14: neu vergebene Fall-Kennungen sofort festschreiben, sonst gäbe es nach einem Neustart ohne Änderung andere
    const roh = Array.isArray(r.daten.notizen) ? r.daten.notizen : [];
    if (roh.length !== D.notizen.length || D.notizen.some((n, i) => !roh[i] || roh[i].kennung !== n.kennung)) save();
  }
  // Fehlt eine Angabe, bleibt der Standardwert aus S stehen – die Oberfläche startet trotzdem.
  const optional = async (fn) => { try { await fn(); } catch { /* Standardwert bleibt */ } };
  await optional(async () => { S.einst = { ...S.einst, ...(await bridge.einstellungen()) }; });
  await optional(async () => { S.immerVorne = !!(await bridge.istImmerVorne()); $('#pin').setAttribute('aria-pressed', String(S.immerVorne)); });
  await optional(async () => { S.version = await bridge.version(); });
  await optional(async () => { S.autostart = await bridge.autostart(); });
  await optional(async () => { S.update = await bridge.updateStatus(); });
  await optional(async () => { S.status = await bridge.statusDaten(); });
  const start = new URLSearchParams(location.search).get('tab'); // nur für Screenshots
  if (start === 'wissen') S.tab = 'wissen';
  if (!window.api && 'Notification' in window && Notification.permission === 'default') { try { Notification.requestPermission(); } catch { /* nur Vorschau im Browser */ } }
  uhrAnzeigen(); setInterval(tick, 15000);
  renderBanner();
  render();
  renderStatusPill();
  if (start === 'einstellungen') openSettings();
  if (start === 'status') openStatus();
  if (start === 'notiz' && D.notizen[0]) openSheet(D.notizen[0].id, true, false);
  if (r.migriert) toast('Notizen aus „Hotline-Notizen“ übernommen');
  checkReminders(); setInterval(checkReminders, 20000);
  setInterval(render, 60000);
  if (!S.openId && !S.settingsOpen) $('#q').focus({ preventScroll: true });
})();
