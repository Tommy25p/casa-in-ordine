"use strict";
/* Casa in ordine v0: household expenses by voice (Siri Shortcut opens ?add=<spoken text>).
   All data stays in this browser (localStorage). Nothing is sent anywhere. */

const TOOL = "casa_in_ordine";
const QUOTE_URL = "https://www.mamainsurance.it/?utm_source=mama_tools&utm_medium=" + TOOL + "&utm_campaign=albert_bdd";
const KEY = "cio_v1";
const MAMA_FROM = 4.99; // case brief: cheapest Mama product, tenants, per month

const CATS = [
  { id: "casa", label: "Casa", kw: ["affitto", "condominio", "mobili", "ikea", "mutuo", "pulizie"] },
  { id: "bollette", label: "Bollette", kw: ["luce", "gas", "bolletta", "bollette", "internet", "wifi", "telefono", "acqua", "tari", "fibra"] },
  { id: "fuori", label: "Fuori casa", kw: ["pizza", "pizzeria", "ristorante", "bar", "caffè", "caffe", "aperitivo", "cena", "pranzo", "sushi", "birra", "cocktail", "kebab", "gelato", "colazione", "panino", "trattoria"] },
  { id: "trasporti", label: "Trasporti", kw: ["benzina", "treno", "metro", "atm", "bus", "autobus", "taxi", "uber", "parcheggio", "biglietto", "trenitalia", "italo", "monopattino", "bici", "autostrada"] },
  { id: "salute", label: "Salute", kw: ["farmacia", "medico", "dentista", "visita", "medicine", "palestra", "ottico"] },
  { id: "svago", label: "Svago", kw: ["cinema", "concerto", "netflix", "spotify", "libro", "libri", "regalo", "vestiti", "shopping", "amazon", "viaggio", "scarpe"] },
  { id: "spesa", label: "Spesa", kw: ["supermercato", "spesa", "esselunga", "conad", "coop", "carrefour", "lidl", "eurospin", "pane", "frutta", "mercato", "pam"] },
  { id: "altro", label: "Altro", kw: [] }
];
const IN_KW = ["entrata", "entrate", "stipendio", "incasso", "rimborso", "ricevuto", "ricevuti", "guadagnato", "bonifico ricevuto"];
const FILLER = new Set(["ho", "speso", "spesi", "aggiungi", "aggiunto", "aggiungere", "una", "un", "uno", "di", "da", "per", "il", "la", "lo", "le", "i", "gli", "al", "alla", "allo", "ai", "alle", "e", "euro", "eur", "ieri", "oggi", "nuova", "nuovo"]);
const NUMW = { uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19, venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90, cento: 100 };
const TENS = [["novanta", 90], ["ottanta", 80], ["settanta", 70], ["sessanta", 60], ["cinquanta", 50], ["quaranta", 40], ["trenta", 30], ["venti", 20], ["novant", 90], ["ottant", 80], ["settant", 70], ["sessant", 60], ["cinquant", 50], ["quarant", 40], ["trent", 30], ["vent", 20]];

/* ---------- storage ---------- */
function fresh() {
  return { v: 1, setup: false, names: ["Io", "Partner"], income: 0, rent: 0, rentDay: 1, bills: [], entries: [], events: [], consent: null, cardHiddenUntil: 0, lastAdd: null };
}
function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && s.v === 1 ? Object.assign(fresh(), s) : null; } catch (e) { return null; } }
let S = load() || fresh();
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode: keep in memory */ } }
function track(n, data) { S.events.push(Object.assign({ n: n, t: new Date().toISOString() }, data || {})); if (S.events.length > 2000) S.events.shift(); save(); }
const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- formatting ---------- */
const EUR = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
const EUR0 = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const fmt = (n) => EUR.format(n || 0);
const fmt0 = (n) => EUR0.format(Math.round(n || 0));
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const catLabel = (id) => (CATS.find((c) => c.id === id) || CATS[CATS.length - 1]).label;
const DAY = 86400000;
function day0(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function daysIn(y, m) { return new Date(y, m + 1, 0).getDate(); }
function dateLabel(d) {
  const diff = Math.round((day0(d) - day0(new Date())) / DAY);
  if (diff === 0) return "oggi";
  if (diff === 1) return "domani";
  if (diff === -1) return "ieri";
  if (diff > 1) return "tra " + diff + " giorni";
  return new Date(d).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
}

/* ---------- voice parser ---------- */
function wordNum(w) {
  if (w in NUMW) return NUMW[w];
  for (const [p, v] of TENS) if (w.startsWith(p)) { const rest = w.slice(p.length); if (rest in NUMW && NUMW[rest] < 10) return v + NUMW[rest]; }
  const c = w.match(/^(due|tre|quattro|cinque|sei|sette|otto|nove)?cento(.*)$/);
  if (c) { const base = (c[1] ? NUMW[c[1]] : 1) * 100; if (!c[2]) return base; const r = wordNum(c[2]); return r != null ? base + r : null; }
  return null;
}
function parseSpoken(raw) {
  const original = String(raw || "").trim();
  let t = " " + original.toLowerCase().replace(/€/g, " euro ").replace(/[!?;:]/g, " ").replace(/\s+/g, " ") + " ";
  const date = new Date();
  if (/\bieri\b/.test(t)) date.setDate(date.getDate() - 1);
  let amount = null, numToken = null;
  let m = t.match(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?)/);
  if (m) { amount = parseFloat(m[1].replace(/\./g, "").replace(",", ".")); numToken = m[1]; }
  else if ((m = t.match(/(\d+(?:[.,]\d{1,2})?)/))) { amount = parseFloat(m[1].replace(",", ".")); numToken = m[1]; }
  const words = t.trim().split(" ");
  if (amount == null) {
    for (const w of words) { const n = wordNum(w); if (n != null) { amount = n; numToken = w; break; } }
  }
  const type = IN_KW.some((k) => t.includes(" " + k + " ") || t.includes(" " + k)) ? "in" : "out";
  let cat = "altro";
  if (type === "in") cat = "entrate";
  else { outer: for (const c of CATS) for (const k of c.kw) if (t.includes(" " + k + " ") || t.includes(" " + k)) { cat = c.id; break outer; } }
  const rest = words.filter((w) => w && w !== numToken && !FILLER.has(w) && !/^\d/.test(w) && wordNum(w) == null).join(" ");
  let note = rest || (type === "in" ? "Entrata" : catLabel(cat));
  note = note.charAt(0).toUpperCase() + note.slice(1);
  return { ok: amount != null && amount > 0, amount: amount ? Math.round(amount * 100) / 100 : 0, type, cat, note, date, original };
}

/* ---------- budget maths ---------- */
function nextOn(dayOfMonth, from) {
  const f = day0(from); let y = f.getFullYear(), mo = f.getMonth();
  let d = new Date(y, mo, Math.min(dayOfMonth, daysIn(y, mo)));
  if (d < f) { mo++; if (mo > 11) { mo = 0; y++; } d = new Date(y, mo, Math.min(dayOfMonth, daysIn(y, mo))); }
  return d;
}
function prevOf(next, dayOfMonth) {
  let y = next.getFullYear(), mo = next.getMonth() - 1; if (mo < 0) { mo = 11; y--; }
  return new Date(y, mo, Math.min(dayOfMonth, daysIn(y, mo)));
}
function nextYearly(month, dayOfMonth, from) {
  const f = day0(from); let y = f.getFullYear();
  let d = new Date(y, month - 1, Math.min(dayOfMonth, daysIn(y, month - 1)));
  if (d < f) { y++; d = new Date(y, month - 1, Math.min(dayOfMonth, daysIn(y, month - 1))); }
  return d;
}
function itemNext(b, from) { return b.month ? nextYearly(Number(b.month), Number(b.day) || 1, from) : nextOn(Number(b.day) || 1, from); }
function amountLabel(b) { return Number(b.amount) > 0 ? fmt(Number(b.amount)) : '<span class="chip">promemoria</span>'; }
function fixedMonthly() { return (S.rent || 0) + S.bills.filter((b) => !b.month && !b.reminder).reduce((a, b) => a + (Number(b.amount) || 0), 0); }
function cycle() {
  const today = day0(new Date());
  const next = nextOn(S.rentDay || 1, today);
  const start = prevOf(next, S.rentDay || 1);
  const inCycle = S.entries.filter((e) => new Date(e.t) >= start);
  const spent = inCycle.filter((e) => e.type === "out").reduce((a, e) => a + e.amount, 0);
  const extraIn = inCycle.filter((e) => e.type === "in").reduce((a, e) => a + e.amount, 0);
  const budget = (S.income || 0) - fixedMonthly() + extraIn;
  const left = budget - spent;
  const days = Math.round((next - today) / DAY);
  const weeks = Math.max(1, days / 7);
  const weekly = Math.max(0, Math.floor(left / weeks));
  return { next, start, spent, budget, left, days, weekly, inCycle };
}
function upcoming(limitDays) {
  const today = day0(new Date());
  const items = [];
  if (S.rent) items.push({ name: "Affitto", amount: S.rent, day: S.rentDay, cat: "casa" });
  S.bills.forEach((b) => items.push(b));
  return items.map((b) => ({ ...b, when: itemNext(b, today) }))
    .filter((b) => (b.when - today) / DAY <= limitDays)
    .sort((a, b) => a.when - b.when);
}

/* ---------- adding ---------- */
function addEntry(p, src, who) {
  const e = { id: uid(), t: p.date.toISOString(), amount: p.amount, type: p.type, cat: p.cat, note: p.note, who: who || 0, src: src };
  S.entries.unshift(e); S.lastAdd = { text: p.original, at: Date.now() }; save();
  track("expense_added", { src: src, type: p.type, cat: p.cat });
  return e;
}
function undo(id) { S.entries = S.entries.filter((e) => e.id !== id); save(); track("expense_undone"); render(); }

let toastTimer = null;
function toast(html, undoId) {
  const el = document.getElementById("toast");
  el.innerHTML = '<span class="msg">' + html + "</span>" + (undoId ? '<button type="button" id="undoBtn">Annulla</button>' : "");
  el.hidden = false;
  if (undoId) document.getElementById("undoBtn").onclick = () => { undo(undoId); el.hidden = true; };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
}

let welcome = false;
/* Siri entry point: ?add=12%20euro%20pizza&who=1 · tax landing page sends ?benvenuto=1 */
function handleIncoming() {
  const q = new URLSearchParams(location.search);
  if (q.has("benvenuto")) { welcome = true; history.replaceState(null, "", location.pathname + (location.hash || "#home")); return; }
  if (q.has("demo")) { loadDemo(); save(); history.replaceState(null, "", location.pathname + (location.hash || "#home")); return; }
  const text = q.get("add");
  if (text == null) return;
  const who = q.get("who") === "2" ? 1 : 0;
  history.replaceState(null, "", location.pathname + (location.hash || "#home"));
  const dup = S.lastAdd && S.lastAdd.text === text && Date.now() - S.lastAdd.at < 15000;
  if (dup) return;
  const p = parseSpoken(text);
  if (!p.ok) { track("voice_failed"); setTimeout(() => toast("Non ho capito l'importo in «" + esc(text) + "». Riprova dicendo per esempio «12 euro pizza»."), 50); return; }
  const e = addEntry(p, "voice", who);
  const label = e.type === "in" ? "Entrata" : catLabel(e.cat);
  setTimeout(() => toast("Aggiunta con la voce: <b>" + (e.type === "in" ? "+" : "") + fmt(e.amount) + "</b> · " + esc(label) + " · " + esc(e.note), e.id), 50);
}

/* ---------- views ---------- */
const app = document.getElementById("app");
const legal = '<footer class="legal">Prototipo studentesco, Albert School BDD 4. Non è un servizio ufficiale di Mama Insurance. I conti sono una stima semplice: informazioni generali, non consulenza finanziaria. I dati restano su questo telefono.</footer>';

function viewSetup() {
  return `
  <h1>Le spese di casa, con la voce</h1>
  <p class="muted">Dici a Siri «12 euro pizza» e la spesa è salvata. Qui vedi quanto puoi spendere ogni settimana fino all'affitto. Niente registrazione: i dati restano sul tuo telefono.</p>
  <form id="setupForm" class="panel" autocomplete="off">
    <div class="grid2">
      <div><label for="n1">Il tuo nome</label><input id="n1" type="text" value="${esc(S.names[0])}" maxlength="20"></div>
      <div><label for="n2">Con chi vivi</label><input id="n2" type="text" value="${esc(S.names[1])}" maxlength="20"></div>
    </div>
    <label for="inc">Entrate mensili della casa (stipendi, in euro)</label>
    <input id="inc" type="number" inputmode="decimal" min="0" step="1" placeholder="Es. 2600">
    <div class="grid2">
      <div><label for="rent">Affitto al mese</label><input id="rent" type="number" inputmode="decimal" min="0" step="1" placeholder="Es. 950"></div>
      <div><label for="rday">Giorno di pagamento</label><input id="rday" type="number" inputmode="numeric" min="1" max="31" step="1" placeholder="Es. 5"></div>
    </div>
    <p class="small muted">Tutti i campi sono facoltativi. Servono solo per calcolare quanto puoi spendere a settimana.</p>
    <div class="actions"><button class="btn block" type="submit">Inizia</button></div>
  </form>
  <button class="btn plain block" type="button" id="demoBtn">Prova con dati di esempio</button>
  <p class="small muted" style="margin-top:12px">Puoi aggiungere bollette e altre scadenze dopo, nella sezione Scadenze.</p>
  ${legal}`;
}

function heroHtml(c) {
  if (!S.income) return `<div class="hero empty"><div class="lbl">Manca un dato</div><p>Inserisci le entrate mensili in <a href="#dati">Dati</a> per vedere quanto puoi spendere a settimana.</p></div>`;
  const pct = c.budget > 0 ? Math.min(100, Math.max(0, (c.spent / c.budget) * 100)) : 100;
  const rentWhen = c.days === 0 ? "L'affitto scade oggi" : c.days === 1 ? "Affitto domani" : "Affitto tra " + c.days + " giorni";
  const over = c.left < 0;
  return `<section class="hero" aria-label="Quanto puoi spendere">
    <div class="lbl">${rentWhen} · ${c.next.toLocaleDateString("it-IT", { day: "numeric", month: "long" })}</div>
    <div class="big">${fmt0(c.weekly)}</div>
    <div class="sub">${over ? "Hai superato il budget di " + fmt0(-c.left) + " in questo mese." : "al massimo a settimana, fino all'affitto. Restano " + fmt0(c.left) + " in totale."}</div>
    <div class="bar" role="img" aria-label="Speso ${Math.round(pct)}% del budget del mese"><i style="width:${pct}%"></i></div>
    <div class="sub small" style="margin-top:6px">Speso ${fmt0(c.spent)} di ${fmt0(Math.max(0, c.budget))} disponibili dopo affitto e bollette</div>
  </section>`;
}

function upcomingHtml() {
  const up = upcoming(35);
  if (!up.length) return `<p class="muted small">Nessuna scadenza. Aggiungile in <a href="#bollette">Scadenze</a>.</p>`;
  return '<ul class="list">' + up.map((b) => {
    const d = Math.round((b.when - day0(new Date())) / DAY);
    return `<li class="row"><div class="badge">${b.when.getDate()}</div><div class="main"><div class="t">${esc(b.name)}</div><div class="s"><span class="chip ${d <= 7 ? "soon" : ""}">${dateLabel(b.when)}</span></div></div><div class="amt">${amountLabel(b)}</div></li>`;
  }).join("") + "</ul>";
}

function chartHtml(c) {
  const by = {};
  c.inCycle.filter((e) => e.type === "out").forEach((e) => { by[e.cat] = (by[e.cat] || 0) + e.amount; });
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '<p class="muted small">Ancora nessuna spesa in questo mese.</p>';
  const max = rows[0][1];
  return '<div class="bars">' + rows.map(([k, v]) => `<div class="b"><span>${esc(catLabel(k))}</span><span class="track"><span class="fill" style="display:block;width:${(v / max) * 100}%"></span></span><span class="v">${fmt0(v)}</span></div>`).join("") + "</div>";
}

function entriesHtml(list, withDelete) {
  if (!list.length) return '<p class="muted small">Nessun movimento. Prova a dire a Siri «aggiungi spesa».</p>';
  return '<ul class="list">' + list.map((e) => `<li class="row">
      <div class="badge">${e.src === "voice" ? "🎙" : "✎"}</div>
      <div class="main"><div class="t">${esc(e.note)}</div><div class="s">${esc(e.type === "in" ? "Entrata" : catLabel(e.cat))} · ${dateLabel(e.t)} · ${esc(S.names[e.who] || "")}</div></div>
      <div class="amt ${e.type === "in" ? "in" : ""}">${e.type === "in" ? "+" : "−"}${fmt(e.amount)}</div>
      ${withDelete ? `<button class="del" type="button" data-del="${e.id}" aria-label="Elimina ${esc(e.note)}">×</button>` : ""}
    </li>`).join("") + "</ul>";
}

function mamaCardHtml() {
  if (Date.now() < (S.cardHiddenUntil || 0)) return "";
  const share = S.rent > 0 ? (MAMA_FROM / S.rent) * 100 : null;
  const shareTxt = share != null ? ` È circa lo ${share.toLocaleString("it-IT", { maximumFractionDigits: 1 })}% del tuo affitto.` : "";
  return `<aside class="ad" aria-label="Pubblicità" id="mamaCard">
    <div class="tag">Pubblicità · Mama Insurance</div>
    <h3>Assicurazione casa per chi è in affitto, da ${fmt(MAMA_FROM)} al mese</h3>
    <p class="small">${shareTxt.trim()} Fai un preventivo con Mia, l'assistente AI di Mama: scegli tu cosa includere.</p>
    <p class="small" style="margin-top:8px"><b>Incluso con la polizza, in Casa in ordine:</b> promemoria su WhatsApp con Mia e avvisi prima di ogni scadenza.</p>
    <div class="actions">
      <a class="btn ghost" id="quoteBtn" href="${QUOTE_URL}" target="_blank" rel="noopener">Fai un preventivo</a>
      <button class="btn ghost" type="button" id="noThanks">No grazie</button>
    </div>
    <p class="why"><b>Perché questa app è gratis?</b> Mama vende assicurazioni casa: guadagna solo se un giorno scegli una sua polizza. Non vendiamo i tuoi dati. Prima della sottoscrizione leggere il set informativo. <a href="#chiaro" id="clearLink">Hai dubbi? Leggi tutto in chiaro</a></p>
  </aside>`;
}

function viewClear() {
  const qa = [
    ["Perché Casa in ordine è gratis?", "Perché la offre Mama, che vende assicurazioni casa. Mama guadagna solo se un giorno scegli una sua polizza. Non vendiamo i tuoi dati e l'app funziona anche senza polizza, per sempre."],
    ["Quanto costa una polizza?", "Per chi è in affitto si parte da 4,99 € al mese. Il prezzo finale dipende da cosa scegli di includere: lo vedi nel preventivo prima di decidere, senza impegno."],
    ["Cosa copre, esattamente?", "Lo trovi nel set informativo di Mama, il documento che ogni polizza deve avere: cosa è coperto, cosa no, fino a quale cifra. Leggilo prima di firmare. In questo prototipo non riportiamo le coperture: aspettiamo i documenti ufficiali per non dirti nulla di impreciso."],
    ["Chi paga se, per esempio, l'acqua dal mio bagno bagna il vicino?", "Di solito i danni che causi ad altri sono a carico tuo. Esistono coperture pensate per questo, chiamate responsabilità civile. Nel set informativo vedi se e come una polizza le include. È un esempio generale, non una consulenza."],
    ["Ho già la polizza della banca o del condominio. Non basta?", "Spesso la polizza incendio della banca protegge i muri, non le tue cose né i danni ad altri. Quella del condominio copre le parti comuni. Per sapere cosa hai davvero, leggi le condizioni della tua polizza."],
    ["E se poi non pagano?", "Un sinistro viene pagato secondo le condizioni scritte nel contratto: per questo conta leggerle prima. Se non sei d'accordo con una decisione puoi fare reclamo alla compagnia e, se serve, rivolgerti all'IVASS o all'Arbitro Assicurativo."],
    ["Chi è Mia?", "Mia è l'assistente AI di Mama. Ti aiuta a fare il preventivo e controlla che la polizza sia adatta a te prima di proporla."],
    ["Devo decidere adesso?", "No. Puoi ignorare la proposta, nasconderla con «No grazie» o tornarci quando vuoi. L'app resta tutta tua comunque."]
  ];
  return `
  <h1>Tutto in chiaro</h1>
  <p class="muted">Le domande che ci fanno più spesso su Mama e su questa app. Risposte brevi, senza giri di parole.</p>
  ${qa.map(([q, a]) => `<details class="panel"><summary style="font-weight:700;cursor:pointer">${esc(q)}</summary><p class="small" style="margin-top:8px">${esc(a)}</p></details>`).join("")}
  <div class="actions"><a class="btn ghost" href="${QUOTE_URL}" target="_blank" rel="noopener" id="quoteBtn2">Fai un preventivo</a><a class="btn plain" href="#home">Torna alla casa</a></div>
  <p class="small muted" style="margin-top:12px">Pubblicità · Mama Insurance. Prima della sottoscrizione leggere il set informativo.</p>
  ${legal}`;
}

function welcomeHtml() {
  if (!welcome) return "";
  const today = day0(new Date());
  const year = S.bills.filter((b) => b.month || b.reminder).concat(S.rent ? [{ name: "Affitto", day: S.rentDay }] : []).concat(S.bills.filter((b) => !b.month && !b.reminder));
  const n = year.length;
  return `<section class="panel" aria-label="Fatto" style="border:1.5px solid var(--orange);background:#fff">
    <p style="margin:0;font-weight:700;font-size:1.1rem">Fatto. ${n} ${n === 1 ? "scadenza" : "scadenze"} sotto controllo.</p>
    <p class="small muted" style="margin:.3rem 0 0">Ti ricordiamo tutto qualche giorno prima. Niente registrazione, i dati restano sul tuo telefono.</p>
  </section>`;
}

function viewHome() {
  const c = cycle();
  return `
  ${welcomeHtml()}
  ${heroHtml(c)}
  <h2>Prossime scadenze</h2>
  ${upcomingHtml()}
  <h2>Dove vanno i soldi questo mese</h2>
  ${chartHtml(c)}
  ${mamaCardHtml()}
  <h2>Ultimi movimenti</h2>
  ${entriesHtml(S.entries.slice(0, 8), false)}
  <p class="small"><a href="#aggiungi">Vedi tutti e modifica</a></p>
  ${legal}`;
}

let draftWho = 0, draftType = null;
function viewAdd() {
  return `
  <h1>Aggiungi</h1>
  <p class="muted">Scrivi come lo diresti a Siri. Per esempio «12 euro pizza», «45,50 spesa Esselunga» o «entrata 200 rimborso».</p>
  <form id="addForm" class="panel" autocomplete="off">
    <label for="addText">Spesa o entrata</label>
    <input id="addText" type="text" placeholder="Es. 12 euro pizza" enterkeyhint="done" required>
    <div class="preview" id="addPreview" aria-live="polite"></div>
    <label for="addCat">Categoria</label>
    <select id="addCat">${CATS.map((c) => `<option value="${c.id}">${c.label}</option>`).join("")}<option value="entrate">Entrata</option></select>
    <label>Chi ha pagato</label>
    <div class="seg" role="group" aria-label="Chi ha pagato">
      <button type="button" data-who="0" aria-pressed="${draftWho === 0}">${esc(S.names[0])}</button>
      <button type="button" data-who="1" aria-pressed="${draftWho === 1}">${esc(S.names[1])}</button>
    </div>
    <div class="actions"><button class="btn block" type="submit">Aggiungi</button></div>
  </form>
  <h2>Tutti i movimenti</h2>
  ${entriesHtml(S.entries, true)}
  ${legal}`;
}

function viewBills() {
  return `
  <h1>Scadenze</h1>
  <p class="muted">Affitto e bollette fisse. Servono per calcolare quanto puoi spendere ogni settimana.</p>
  <form id="rentForm" class="panel" autocomplete="off">
    <div class="grid2">
      <div><label for="rent2">Affitto al mese</label><input id="rent2" type="number" inputmode="decimal" min="0" step="1" value="${S.rent || ""}"></div>
      <div><label for="rday2">Giorno</label><input id="rday2" type="number" inputmode="numeric" min="1" max="31" value="${S.rentDay || ""}"></div>
    </div>
    <div class="actions"><button class="btn ghost block" type="submit">Salva affitto</button></div>
  </form>
  ${S.bills.some((b) => b.month || b.reminder) ? `<h2>Scadenze dell'anno e promemoria</h2>
  <ul class="list">${S.bills.filter((b) => b.month || b.reminder).map((b) => { const w = itemNext(b, new Date()); return `<li class="row"><div class="badge">${w.getDate()}</div><div class="main"><div class="t">${esc(b.name)}</div><div class="s">${b.month ? w.toLocaleDateString("it-IT", { day: "numeric", month: "long" }) + " · " + dateLabel(w) : "ogni mese, il giorno " + esc(b.day)}${b.hint ? " · " + esc(b.hint) : ""}</div></div><div class="amt">${amountLabel(b)}</div><button class="del" type="button" data-delbill="${b.id}" aria-label="Elimina ${esc(b.name)}">×</button></li>`; }).join("")}</ul>` : ""}
  <h2>Bollette e altre spese fisse</h2>
  <ul class="list">${S.bills.filter((b) => !b.month && !b.reminder).map((b) => `<li class="row"><div class="badge">${esc(b.day)}</div><div class="main"><div class="t">${esc(b.name)}</div><div class="s">ogni mese, il giorno ${esc(b.day)}</div></div><div class="amt">${fmt(Number(b.amount))}</div><button class="del" type="button" data-delbill="${b.id}" aria-label="Elimina ${esc(b.name)}">×</button></li>`).join("") || '<li class="muted small">Nessuna bolletta ancora.</li>'}</ul>
  <form id="billForm" class="panel" autocomplete="off">
    <label for="bName">Nome</label>
    <input id="bName" type="text" placeholder="Es. Luce, Internet, Palestra" required maxlength="30">
    <div class="grid2">
      <div><label for="bAmt">Importo al mese</label><input id="bAmt" type="number" inputmode="decimal" min="0" step="0.01" required></div>
      <div><label for="bDay">Giorno</label><input id="bDay" type="number" inputmode="numeric" min="1" max="31" required></div>
    </div>
    <div class="actions"><button class="btn block" type="submit">Aggiungi scadenza</button></div>
  </form>
  ${legal}`;
}

function viewSiri() {
  const base = location.origin + location.pathname;
  const tpl1 = base + "?who=1&add=";
  const tpl2 = base + "?who=2&add=";
  return `
  <h1>Aggiungi spese con Siri</h1>
  <p class="muted">Una volta sola, crea il comando su iPhone (circa 2 minuti). Poi basta la voce.</p>
  <div class="panel">
    <p class="say">«Ehi Siri, aggiungi spesa»</p>
    <p class="small muted">Siri chiede «Quanto e per cosa?». Rispondi per esempio «12 euro pizza». La spesa viene salvata qui.</p>
  </div>
  <h2>Come crearlo</h2>
  <ol class="steps">
    <li>Apri l'app <b>Comandi</b> (Shortcuts) e tocca <b>+</b>.</li>
    <li>Aggiungi l'azione <b>Richiedi input</b> (Ask for Input). Scrivi la domanda: <i>Quanto e per cosa?</i></li>
    <li>Aggiungi <b>Codifica URL</b> (URL Encode). Deve usare l'input appena ricevuto.</li>
    <li>Aggiungi <b>URL</b> e incolla questo indirizzo, poi inserisci alla fine la variabile <i>Testo codificato</i> (URL Encoded Text):
      <code class="code" id="tpl1">${esc(tpl1)}</code>
      <button class="btn plain" type="button" data-copy="tpl1" style="margin-top:8px">Copia indirizzo</button></li>
    <li>Aggiungi <b>Apri URL</b> (Open URLs).</li>
    <li>Rinomina il comando <b>Aggiungi spesa</b>. Fatto.</li>
  </ol>
  <h2>Per ${esc(S.names[1])}</h2>
  <p class="small muted">Sul suo iPhone, stesso comando con questo indirizzo. Così sai chi ha pagato.</p>
  <code class="code" id="tpl2">${esc(tpl2)}</code>
  <button class="btn plain" type="button" data-copy="tpl2" style="margin-top:8px">Copia indirizzo</button>
  <h2>Provalo senza Siri</h2>
  <p class="small muted">Questo pulsante fa esattamente quello che farà il comando.</p>
  <a class="btn ghost block" href="${esc(tpl1)}12%20euro%20pizza" id="tryVoice">Simula «12 euro pizza»</a>
  <p class="small muted" style="margin-top:14px">Apri sempre l'app da Safari: Siri salva le spese nel browser, quindi i dati restano lì.</p>
  ${legal}`;
}

function viewData() {
  const ev = S.events;
  const count = (n, f) => ev.filter((e) => e.n === n && (!f || f(e))).length;
  const consent = S.consent && S.consent.given;
  return `
  <h1>Dati e privacy</h1>
  <div class="panel">
    <p><b>Dove sono i tuoi dati?</b> Solo su questo telefono, nel browser. Non c'è un account e nulla viene inviato.</p>
    <p class="small muted">Perché è gratis: Mama vende assicurazioni casa e guadagna solo se un giorno scegli una sua polizza. Non vendiamo i tuoi dati.</p>
  </div>
  <form id="incForm" class="panel" autocomplete="off">
    <div class="grid2">
      <div><label for="n1b">Il tuo nome</label><input id="n1b" type="text" value="${esc(S.names[0])}" maxlength="20"></div>
      <div><label for="n2b">Con chi vivi</label><input id="n2b" type="text" value="${esc(S.names[1])}" maxlength="20"></div>
    </div>
    <label for="inc2">Entrate mensili della casa</label>
    <input id="inc2" type="number" inputmode="decimal" min="0" step="1" value="${S.income || ""}">
    <div class="actions"><button class="btn ghost block" type="submit">Salva</button></div>
  </form>

  <h2>Comunicazioni da Mama (facoltativo)</h2>
  <form id="consentForm" class="panel" autocomplete="off">
    <label class="check"><input type="checkbox" id="cEmail" ${consent ? "checked" : ""}> Voglio ricevere via email informazioni sull'assicurazione casa da Mama Insurance.</label>
    <label for="cAddr">Email</label>
    <input id="cAddr" type="email" value="${esc(consent ? S.consent.email : "")}" placeholder="nome@esempio.it">
    <p class="small muted">Puoi revocare quando vuoi, con un tocco. Prototipo: il consenso resta su questo telefono e non viene inviato.</p>
    <div class="actions"><button class="btn ghost" type="submit">Salva scelta</button>${consent ? '<button class="btn ghost" type="button" id="revoke">Revoca consenso</button>' : ""}</div>
  </form>

  <h2>Funnel (solo su questo telefono)</h2>
  <div class="panel stats">
    <span>Aperture</span><b>${count("open")}</b>
    <span>Attivazioni (configurazione fatta)</span><b>${count("setup_done")}</b>
    <span>Spese aggiunte con la voce</span><b>${count("expense_added", (e) => e.src === "voice")}</b>
    <span>Spese aggiunte a mano</span><b>${count("expense_added", (e) => e.src === "manual")}</b>
    <span>Card Mama vista</span><b>${count("card_seen")}</b>
    <span>Clic su preventivo</span><b>${count("quote_click")}</b>
    <span>Consensi marketing</span><b>${count("consent_given")}</b>
  </div>

  <h2>Cancella tutto</h2>
  <p class="small muted">Elimina spese, scadenze e impostazioni da questo telefono.</p>
  <div id="wipeBox"><button class="btn plain block" type="button" id="wipe">Cancella tutti i dati</button></div>
  ${legal}`;
}

/* ---------- demo data ---------- */
function loadDemo() {
  const today = day0(new Date());
  const rentDay = ((today.getDate() + 9 - 1) % 28) + 1; // rent about 9 days away
  S = Object.assign(fresh(), {
    setup: true, names: ["Giulia", "Marco"], income: 2600, rent: 950, rentDay: rentDay,
    bills: [
      { id: uid(), name: "Luce", amount: 48, day: ((today.getDate() + 3 - 1) % 28) + 1, cat: "bollette" },
      { id: uid(), name: "Gas", amount: 62, day: ((today.getDate() + 15 - 1) % 28) + 1, cat: "bollette" },
      { id: uid(), name: "Internet", amount: 27.9, day: ((today.getDate() + 6 - 1) % 28) + 1, cat: "bollette" }
    ],
    events: S.events
  });
  const start = prevOf(nextOn(rentDay, today), rentDay);
  const sample = [["45,80 spesa Esselunga", 0, 0], ["12 euro pizza", 1, 1], ["2 euro metro", 0, 2], ["38 euro farmacia", 1, 4], ["24 euro cena sushi", 0, 6], ["9,90 netflix", 1, 8], ["61,20 supermercato Conad", 0, 10], ["15 euro aperitivo", 1, 12], ["entrata 120 rimborso", 0, 13], ["18 euro benzina", 0, 15]];
  sample.forEach(([txt, who, daysAgo]) => {
    const p = parseSpoken(txt); const d = new Date(today.getTime() - daysAgo * DAY); d.setHours(13);
    if (d < start) return;
    p.date = d;
    S.entries.push({ id: uid(), t: d.toISOString(), amount: p.amount, type: p.type, cat: p.cat, note: p.note, who: who, src: daysAgo % 3 === 0 ? "manual" : "voice", demo: true });
  });
  S.entries.sort((a, b) => new Date(b.t) - new Date(a.t));
  track("setup_done", { demo: true });
}

/* ---------- router and events ---------- */
let cardSeenThisSession = false;
function route() { return (location.hash || "#home").slice(1).split("?")[0] || "home"; }
function render() {
  const r = S.setup ? route() : "setup";
  const views = { setup: viewSetup, home: viewHome, aggiungi: viewAdd, bollette: viewBills, siri: viewSiri, dati: viewData, chiaro: viewClear };
  if (r === "chiaro") track("clear_page_view");
  app.innerHTML = (views[r] || viewHome)();
  document.getElementById("tabs").hidden = !S.setup;
  document.querySelectorAll("#tabs a").forEach((a) => { if (a.dataset.tab === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  document.getElementById("whoLabel").textContent = S.setup ? S.names.filter(Boolean).join(" e ") : "";
  bind(r);
  if (r === "home" && document.getElementById("mamaCard") && !cardSeenThisSession) { cardSeenThisSession = true; track("card_seen"); }
}

function num(id) { const v = parseFloat(String(document.getElementById(id).value).replace(",", ".")); return isNaN(v) ? 0 : v; }

function bind(r) {
  const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  if (r === "setup") {
    on("setupForm", "submit", (e) => {
      e.preventDefault();
      S.names = [document.getElementById("n1").value.trim() || "Io", document.getElementById("n2").value.trim() || "Partner"];
      S.income = num("inc"); S.rent = num("rent"); S.rentDay = Math.min(31, Math.max(1, Math.round(num("rday")) || 1));
      S.setup = true; save(); track("setup_done", { demo: false }); location.hash = "#home"; render();
    });
    on("demoBtn", "click", () => { loadDemo(); save(); location.hash = "#home"; render(); });
  }
  if (r === "chiaro") on("quoteBtn2", "click", () => track("quote_click", { from: "clear_page" }));
  if (r === "home") {
    on("quoteBtn", "click", () => track("quote_click"));
    on("noThanks", "click", () => { S.cardHiddenUntil = Date.now() + 30 * DAY; save(); track("card_dismissed"); render(); });
  }
  if (r === "aggiungi") {
    const txt = document.getElementById("addText"), cat = document.getElementById("addCat"), prev = document.getElementById("addPreview");
    let catTouched = false;
    cat.addEventListener("change", () => { catTouched = true; });
    txt.addEventListener("input", () => {
      const p = parseSpoken(txt.value);
      if (!txt.value.trim()) { prev.innerHTML = ""; return; }
      if (!catTouched) cat.value = p.type === "in" ? "entrate" : p.cat;
      prev.innerHTML = p.ok ? `Capito: <b>${p.type === "in" ? "+" : "−"}${fmt(p.amount)}</b> · ${esc(p.note)}` : '<span class="muted">Scrivi anche l\'importo, per esempio 12.</span>';
    });
    document.querySelectorAll("[data-who]").forEach((b) => b.addEventListener("click", () => { draftWho = Number(b.dataset.who); document.querySelectorAll("[data-who]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }));
    on("addForm", "submit", (e) => {
      e.preventDefault();
      const p = parseSpoken(txt.value);
      if (!p.ok) { prev.innerHTML = '<span class="muted">Non trovo l\'importo. Prova «12 euro pizza».</span>'; return; }
      if (cat.value === "entrate") { p.type = "in"; p.cat = "entrate"; } else { p.type = "out"; p.cat = cat.value; }
      const en = addEntry(p, "manual", draftWho); render();
      toast("Aggiunta: <b>" + fmt(en.amount) + "</b> · " + esc(en.note), en.id);
    });
    document.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => { S.entries = S.entries.filter((x) => x.id !== b.dataset.del); save(); render(); }));
  }
  if (r === "bollette") {
    on("rentForm", "submit", (e) => { e.preventDefault(); S.rent = num("rent2"); S.rentDay = Math.min(31, Math.max(1, Math.round(num("rday2")) || 1)); save(); render(); toast("Affitto salvato"); });
    on("billForm", "submit", (e) => {
      e.preventDefault();
      S.bills.push({ id: uid(), name: document.getElementById("bName").value.trim(), amount: num("bAmt"), day: Math.min(31, Math.max(1, Math.round(num("bDay")) || 1)), cat: "bollette" });
      save(); track("bill_added"); render();
    });
    document.querySelectorAll("[data-delbill]").forEach((b) => b.addEventListener("click", () => { S.bills = S.bills.filter((x) => x.id !== b.dataset.delbill); save(); render(); }));
  }
  if (r === "siri") {
    document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => {
      const text = document.getElementById(b.dataset.copy).textContent;
      const done = () => toast("Indirizzo copiato");
      try { navigator.clipboard.writeText(text).then(done, () => selectText(b.dataset.copy)); } catch (err) { selectText(b.dataset.copy); }
    }));
  }
  if (r === "dati") {
    on("incForm", "submit", (e) => { e.preventDefault(); S.names = [document.getElementById("n1b").value.trim() || "Io", document.getElementById("n2b").value.trim() || "Partner"]; S.income = num("inc2"); save(); render(); toast("Salvato"); });
    on("consentForm", "submit", (e) => {
      e.preventDefault();
      const given = document.getElementById("cEmail").checked;
      const email = document.getElementById("cAddr").value.trim();
      if (given && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast("Inserisci un'email valida per dare il consenso."); return; }
      S.consent = { given: given, email: given ? email : "", channel: "email", t: new Date().toISOString(), text: "Voglio ricevere via email informazioni sull'assicurazione casa da Mama Insurance." };
      save(); if (given) track("consent_given", { channel: "email" }); render(); toast(given ? "Consenso salvato" : "Nessun consenso salvato");
    });
    on("revoke", "click", () => { S.consent = { given: false, email: "", channel: "email", t: new Date().toISOString(), revoked: true }; save(); track("consent_revoked"); render(); toast("Consenso revocato"); });
    on("wipe", "click", () => {
      document.getElementById("wipeBox").innerHTML = '<p class="small"><b>Sicuro?</b> Non si può annullare.</p><div class="actions"><button class="btn" type="button" id="wipeYes">Sì, cancella</button><button class="btn plain" type="button" id="wipeNo">No</button></div>';
      on("wipeYes", "click", () => { try { localStorage.removeItem(KEY); } catch (e2) { } S = fresh(); location.hash = ""; render(); });
      on("wipeNo", "click", () => render());
    });
  }
}
function selectText(id) { const r = document.createRange(); r.selectNodeContents(document.getElementById(id)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast("Indirizzo selezionato: copialo"); }

window.addEventListener("hashchange", render);
track("open", { voice: new URLSearchParams(location.search).has("add") });
handleIncoming();
render();
window.__cio = { parseSpoken, cycle, upcoming }; // for testing
