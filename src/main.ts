import "./style.css";
import airportsJson from "../data/airports.json";
import flightsJson from "../data/flights.json";
import meta from "../data/meta.json";
import type { Airport, Direction, Flight, Mode } from "./types";
import { answer, dateKey, isLearned, isWeak } from "./srs";
import { airportChoices, applyFilter, currentFlights, flightChoices, keyOf, pickSession } from "./quiz";
import { PREFIXES, callsign, numberOf, prefixOf } from "./callsign";
import { defaults, load, parseProgress, save } from "./store";

const airports = airportsJson as Airport[];
const airportOf = new Map(airports.map((a) => [a.code, a]));
const nameOf = (code: string) => airportOf.get(code)?.name ?? code;
const icaoOf = (code: string) => airportOf.get(code)?.icao ?? code;
const HANEDA = "RJTT";
const regionOf = (code: string) => airportOf.get(code)?.region ?? "";

const MODES: Record<Mode, [string, string]> = {
  toAirport: ["便名 → 行き先", "4択"],
  toFlight: ["行き先 → 便名", "4択"],
  flash: ["フラッシュカード", "めくって自己採点"],
};
const DIR: Record<Direction, string> = { dep: `${HANEDA}発`, arr: `${HANEDA}着` };
const AIRLINE = { JL: "JAL", NH: "ANA" };
const OPERATOR: Record<string, string> = { JL: "JAL", NU: "JTA", NH: "ANA", HD: "AIRDO", "6J": "ソラシドエア", "7G": "スターフライヤー", BC: "スカイマーク" };

type Tab = "home" | "list" | "record" | "settings";
interface Session {
  mode: Mode; queue: Flight[]; pos: number; right: number; missed: Flight[];
  choices: string[]; picked: string | null; flipped: boolean;
}

let progress = load();
let tab: Tab = "home";
let session: Session | null = null;
let finished = false;
let listDir: Direction = "dep";
let search = "";
let timer = 0;

const app = document.getElementById("app")!;
const toastEl = document.getElementById("toast")!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const callsignOf = (flightNo: string, near: Flight) =>
  callsign(allFlights.find((x) => x.flightNo === flightNo && x.direction === near.direction)!);
const rec = (f: Flight) => progress.cards[keyOf(f)];
/** 出題範囲（data/meta.json の regions）に入る便だけを使う */
const allFlights = (flightsJson as Flight[]).filter((f) => meta.regions.includes(regionOf(f.airport)));
const airlines = (["JL", "NH"] as const).filter((al) => allFlights.some((f) => f.airline === al));
const lastDayOf = (al: string) => allFlights.reduce((d, f) => (f.airline === al && f.validTo > d ? f.validTo : d), "");
const today = () => dateKey();
// 日付をまたいで開きっぱなしでも正しいよう、使うたびに求める
const active = () => currentFlights(allFlights, today());
const operated = (f: Flight) => (f.operator === f.airline ? "" : `${OPERATOR[f.operator] ?? f.operator}運航（${AIRLINE[f.airline]}便名 ${f.flightNo}）`);
const timeText = (f: Flight) => `${f.time}${f.direction === "dep" ? "発" : "着"}`;
const route = (f: Flight) => `${f.direction === "dep" ? "→" : "←"} ${icaoOf(f.airport)}`;
const routeName = (f: Flight) => `${route(f)}（${nameOf(f.airport).replace(/（(.+)）/, "・$1")}）`;

let toastTimer = 0;
function toast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), 3200);
}
function persist() {
  if (!save(progress)) toast("記録を保存できませんでした。プライベートブラウズを解除するか、空き容量を確認してください");
}

/* ---------- 画面 ---------- */

function chips(name: string, label: string, value: string, opts: [string, string][]) {
  return `<div class="field"><span class="label" id="l-${name}">${label}</span><div class="seg" role="group" aria-labelledby="l-${name}">${opts
    .map(([v, t]) => `<button data-act="${name}" data-v="${v}" aria-pressed="${v === value}">${t}</button>`).join("")}</div></div>`;
}

const toggle = (act: string, label: string, on: boolean, note = "") =>
  `<button class="toggle" role="switch" aria-checked="${on}" data-act="${act}"><span>${label}${note ? `<small>${note}</small>` : ""}</span><i></i></button>`;

function notice(expired: string[]) {
  if (meta.sample) return `<p class="notice"><b>仮データで動作中</b>便名と行き先は実際の時刻表と異なります。まだ暗記には使わないでください。</p>`;
  if (expired.length) return `<p class="notice"><b>${expired.map((al) => AIRLINE[al as keyof typeof AIRLINE]).join("・")}の時刻表の期間が過ぎています</b>最新のデータに更新してください。</p>`;
  return "";
}

function home() {
  const { flights, expired } = active();
  const { mode, count, filter } = progress.settings;
  const pool = applyFilter(flights, filter, progress.cards, regionOf);
  const learned = flights.filter((f) => isLearned(rec(f))).length;
  const day = progress.days[today()] ?? { n: 0, right: 0 };
  const used = new Set(flights.map((f) => f.airport));
  const regions = [...new Set(airports.filter((a) => used.has(a.code)).map((a) => a.region))];
  const opt = (v: string, t: string) => `<option value="${v}"${v === filter.place ? " selected" : ""}>${t}</option>`;
  const n = Math.min(count, pool.length);
  return `<main class="page home">
    <h1>便名トレーニング</h1>
    ${notice(expired)}
    <div class="today">
      <div><b>${day.n}</b><span>今日の回答</span></div>
      <div><b>${pct(day.right, day.n)}</b><span>今日の正答率</span></div>
      <div><b>${learned}<small> / ${flights.length}</small></b><span>覚えた便</span></div>
    </div>
    <div class="bar"><i style="width:${(learned / flights.length) * 100}%"></i></div>
    <div class="modes" role="group" aria-label="学習モード">${(Object.keys(MODES) as Mode[]).map((m) =>
      `<button data-act="mode" data-v="${m}" aria-pressed="${m === mode}"><b>${MODES[m][0]}</b><span>${MODES[m][1]}</span></button>`).join("")}</div>
    ${airlines.length > 1 ? chips("airline", "航空会社", filter.airline, [["all", "全部"], ["JL", "JAL"], ["NH", "ANA"]]) : ""}
    ${chips("direction", "方向", filter.direction, [["all", "両方"], ["dep", DIR.dep], ["arr", DIR.arr]])}
    <label class="field"><span class="label">就航地</span><select data-act="place">${opt("all", "すべて")}${regions.map((r) =>
      `<optgroup label="${r}">${opt(`r:${r}`, `${r}ぜんぶ`)}${airports.filter((a) => a.region === r && used.has(a.code)).map((a) => opt(`a:${a.code}`, `${a.icao}　${a.name}`)).join("")}</optgroup>`).join("")}</select></label>
    ${toggle("weak", "苦手だけ出す", filter.weakOnly)}
  </main>
  <div class="dock"><button class="primary" data-act="start"${n ? "" : " disabled"}>${n ? `はじめる（${n}問）` : filter.weakOnly ? "この範囲に苦手な便はありません" : "この範囲に便がありません"}</button></div>`;
}

function study(s: Session) {
  const f = s.queue[s.pos];
  const head = `<header class="top"><button class="icon" data-act="quit" aria-label="学習をやめる">✕</button>
    <div class="bar"><i style="width:${((s.pos + (s.picked || s.flipped ? 1 : 0)) / s.queue.length) * 100}%"></i></div>
    <span class="num">${s.pos + 1} / ${s.queue.length}</span></header>`;
  const tag = `<p class="tags"><span class="tag">${DIR[f.direction]}</span></p>`;
  const no = `<p class="flight ${prefixOf(f)}">${callsign(f)}</p>`;
  const ask = f.direction === "dep" ? "この便の行き先は？" : "どこから来る便？";
  const detail = [timeText(f), operated(f)].filter(Boolean).join("　");

  if (s.mode === "flash") {
    return `${head}<main class="study"><button class="card${s.flipped ? " back" : ""}" data-act="flip"${s.flipped ? " disabled" : ""}>
      ${tag}${no}${s.flipped
        ? `<hr><p class="place mono">${route(f)}</p><p class="code">${nameOf(f.airport)}</p><p class="sub">${detail}</p>`
        : `<p class="ask">${ask}</p>`}</button></main>
      <div class="dock answer">${s.flipped
        ? `<div class="pair"><button class="no" data-act="self" data-v="0">まだ</button><button class="yes" data-act="self" data-v="1">覚えた</button></div>`
        : `<button class="primary" data-act="flip">めくる</button>`}</div>`;
  }

  const toAirport = s.mode === "toAirport";
  const correct = toAirport ? f.airport : f.flightNo;
  const question = toAirport
    ? `${no}<p class="ask">${ask}</p>`
    : `<p class="place big mono">${icaoOf(f.airport)}</p><p class="ask"><span class="mono">${f.direction === "dep" ? `${HANEDA} → ${icaoOf(f.airport)}` : `${icaoOf(f.airport)} → ${HANEDA}`}</span> の便は？</p>`;
  const done = s.picked !== null;
  const opts = s.choices.map((c) => {
    const state = !done ? "" : c === correct ? "right" : c === s.picked ? "wrong" : "dim";
    const label = toAirport ? `<span class="mono">${icaoOf(c)}</span>${done ? `<small>${nameOf(c)}</small>` : ""}` : `<span class="mono">${callsignOf(c, f)}</span>`;
    const mark = state === "right" ? `<em>✓ 正解</em>` : state === "wrong" ? `<em>✕ あなたの回答</em>` : "";
    return `<button class="opt ${state}" data-act="pick" data-v="${c}"${done ? " disabled" : ""}>${label}${mark}</button>`;
  }).join("");
  const ok = s.picked === correct;
  const last = s.pos + 1 === s.queue.length;
  return `${head}<main class="study"><section class="question">${tag}${question}</section></main>
    <div class="dock answer"><div class="opts">${opts}</div>
    <div class="feedback" role="status">${done ? `<b class="${ok ? "ok" : "ng"}">${ok ? "正解" : "不正解"}</b> <span class="mono">${callsign(f)}</span> ${routeName(f)}<small>${detail}${ok ? "" : "　苦手に追加しました"}</small>` : ""}</div>
    <button class="primary" data-act="next"${done ? "" : " disabled"}>${last ? "結果を見る" : "次へ"}</button></div>`;
}

function flightRow(f: Flight, right = "") {
  return `<li><span class="mono ${prefixOf(f)}">${callsign(f)}</span><span class="grow">${routeName(f)}<small>${DIR[f.direction]} ${timeText(f)}</small></span>${right}</li>`;
}

function result(s: Session) {
  return `<main class="page"><h1>結果</h1>
    <p class="score"><b>${s.right}</b> / ${s.queue.length}問<span>正答率 ${pct(s.right, s.queue.length)}</span></p>
    ${s.missed.length ? `<h2>間違えた便</h2><ul class="rows">${s.missed.map((f) => flightRow(f)).join("")}</ul>` : `<p class="empty">全問正解です。</p>`}
  </main><div class="dock"><div class="pair"><button data-act="home">ホームへ</button>${s.missed.length
    ? `<button class="primary" data-act="retry">間違いをもう一度</button>`
    : `<button class="primary" data-act="start">次の問題へ</button>`}</div></div>`;
}

function listBody() {
  const q = search.normalize("NFKC").replace(/\s/g, "").toUpperCase();
  const hit = active().flights.filter((f) => f.direction === listDir && (!q || callsign(f).includes(q) || f.flightNo.includes(q) || nameOf(f.airport).normalize("NFKC").includes(q) || icaoOf(f.airport).includes(q)));
  const blocks = airports.map((a) => {
    const fs = hit.filter((f) => f.airport === a.code);
    if (!fs.length) return "";
    return `<section class="block"><h2><span class="mono">${a.icao}</span><small>${a.name}</small></h2>${PREFIXES.map((al) => {
      const xs = fs.filter((f) => prefixOf(f) === al).sort((x, y) => numberOf(x) - numberOf(y));
      if (!xs.length) return "";
      // 番号が大きく飛ぶところで区切り、番号帯ごとに見せる
      const bands: Flight[][] = [];
      for (const f of xs) {
        const last = bands[bands.length - 1];
        if (last && numberOf(f) - numberOf(last[last.length - 1]) <= 20) last.push(f);
        else bands.push([f]);
      }
      return bands.map((b) => `<p class="range ${al}"><span class="mono">${al} ${b.length > 1 ? `${numberOf(b[0])}〜${numberOf(b[b.length - 1])}` : numberOf(b[0])}</span></p><div class="flights">${b.map((f) =>
        `<button class="chip ${al}" data-act="detail" data-v="${keyOf(f)}">${callsign(f)}${isLearned(rec(f)) ? `<i aria-label="覚えた">✓</i>` : ""}</button>`).join("")}</div>`).join("");
    }).join("")}</section>`;
  }).join("");
  return blocks || `<p class="empty">「${esc(search)}」に合う便はありません。</p>`;
}

const list = () => `<main class="page"><h1>一覧</h1>
  ${chips("listdir", "方向", listDir, [["dep", DIR.dep], ["arr", DIR.arr]])}
  <input type="search" id="search" placeholder="検索（例：32、RJFT、熊本）" aria-label="便名・行き先で検索" value="${esc(search)}" autocomplete="off">
  <div id="listbody">${listBody()}</div></main>`;

function record() {
  const { flights } = active();
  const line = (label: string, fs: Flight[]) => {
    const n = fs.filter((f) => isLearned(rec(f))).length;
    return `<div class="stat"><span>${label}</span><div class="bar"><i style="width:${fs.length ? (n / fs.length) * 100 : 0}%"></i></div><span class="num">${n} / ${fs.length}</span></div>`;
  };
  const weak = flights.filter((f) => isWeak(rec(f))).sort((a, b) => rec(b).wrong - rec(a).wrong);
  const total = Object.values(progress.days).reduce((t, d) => ({ n: t.n + d.n, right: t.right + d.right }), { n: 0, right: 0 });
  return `<main class="page"><h1>記録</h1>
    <p class="score"><b>${total.n}</b> 問回答<span>通算の正答率 ${pct(total.right, total.n)}</span></p>
    <h2>覚えた便</h2>
    ${PREFIXES.map((al) => flights.filter((f) => prefixOf(f) === al)).filter((fs) => fs.length).map((fs) => line(prefixOf(fs[0]), fs)).join("")}
    ${line(DIR.dep, flights.filter((f) => f.direction === "dep"))}${line(DIR.arr, flights.filter((f) => f.direction === "arr"))}
    <p class="hint">日をあけて3回正解すると「覚えた」になります。</p>
    <h2>苦手な便</h2>${weak.length
      ? `<ul class="rows">${weak.slice(0, 50).map((f) => flightRow(f, `<span class="num">誤答 ${rec(f).wrong}回</span>`)).join("")}</ul>`
      : `<p class="empty">まだありません。間違えた便がここに並びます。</p>`}</main>`;
}

const settings = () => `<main class="page"><h1>設定</h1>
  ${chips("count", "出題数", String(progress.settings.count), [["10", "10問"], ["20", "20問"], ["50", "50問"]])}
  ${toggle("auto", "正解したら自動で次へ", progress.settings.autoNext, "4択のときだけ働きます")}
  <h2>学習記録</h2>
  <p class="hint">記録はこの端末のブラウザの中だけに保存されます。閲覧データを消すと記録も消えるので、ときどき書き出しておくと安心です。</p>
  <p class="hint">iPhoneでは、Safariで開いた画面とホーム画面に追加したアプリの記録は別々になります。どちらか一方で使ってください。</p>
  <div class="stack"><button data-act="export">記録を書き出す</button><button data-act="import">記録を読み込む</button><button class="danger" data-act="reset">記録をすべて消す</button></div>
  <input type="file" id="file" accept="application/json,.json" hidden>
  <h2>時刻表データ</h2><p class="hint">${meta.sources.map(esc).join("<br>")}<br>範囲：羽田（RJTT）発着の${meta.regions.join("・")}方面<br>この日まで使えます：${airlines.map((al) => `${AIRLINE[al]} ${lastDayOf(al)}`).join("、")}<br>取り込み日：${esc(meta.updated)}<br>時刻と運航会社が日によって変わる便は、通常の日のものを表示しています。</p></main>`;

function render() {
  clearTimeout(timer);
  if (session) app.innerHTML = finished ? result(session) : study(session);
  else {
    const body = { home, list, record, settings }[tab]();
    const tabs: [Tab, string][] = [["home", "ホーム"], ["list", "一覧"], ["record", "記録"], ["settings", "設定"]];
    app.innerHTML = `${body}<nav>${tabs.map(([t, l]) => `<button data-act="tab" data-v="${t}"${t === tab ? ` aria-current="page"` : ""}>${l}</button>`).join("")}</nav>`;
  }
}

/* ---------- 学習の進行 ---------- */

function begin(queue: Flight[]) {
  session = { mode: progress.settings.mode, queue, pos: 0, right: 0, missed: [], choices: [], picked: null, flipped: false };
  finished = false;
  prepare();
}
function prepare() {
  const s = session!;
  const all = active().flights;
  const f = s.queue[s.pos];
  s.picked = null;
  s.flipped = false;
  s.choices = s.mode === "toAirport" ? airportChoices(f, all) : s.mode === "toFlight" ? flightChoices(f, all) : [];
  render();
  scrollTo(0, 0);
}
function grade(ok: boolean) {
  const s = session!;
  const f = s.queue[s.pos];
  const day = (progress.days[today()] ??= { n: 0, right: 0 });
  progress.cards[keyOf(f)] = answer(rec(f), ok, today());
  day.n++;
  if (ok) { s.right++; day.right++; } else s.missed.push(f);
  persist();
}
function next() {
  const s = session!;
  if (++s.pos < s.queue.length) return prepare();
  finished = true;
  render();
  scrollTo(0, 0);
}

async function exportFile() {
  const file = new File([JSON.stringify(progress)], `便名トレーニング記録_${today()}.json`, { type: "application/json" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if ((e as Error).name === "AbortError") return; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

app.addEventListener("click", (e) => {
  const el = (e.target as Element).closest<HTMLElement>("[data-act]");
  if (!el || el.tagName === "SELECT") return;
  const v = el.dataset.v ?? "";
  const st = progress.settings;
  const s = session;
  const update = () => {
    persist();
    render();
    app.querySelector<HTMLElement>(`[data-act="${el.dataset.act}"]${v ? `[data-v="${v}"]` : ""}`)?.focus({ preventScroll: true });
  };
  switch (el.dataset.act) {
    case "tab": tab = v as Tab; render(); scrollTo(0, 0); break;
    case "mode": st.mode = v as Mode; update(); break;
    case "airline": st.filter.airline = v as typeof st.filter.airline; update(); break;
    case "direction": st.filter.direction = v as typeof st.filter.direction; update(); break;
    case "weak": st.filter.weakOnly = !st.filter.weakOnly; update(); break;
    case "count": st.count = Number(v); update(); break;
    case "auto": st.autoNext = !st.autoNext; update(); break;
    case "listdir": listDir = v as Direction; render(); break;
    case "start": {
      const pool = applyFilter(active().flights, st.filter, progress.cards, regionOf);
      if (pool.length) begin(pickSession(pool, progress.cards, st.count, today()));
      else { session = null; tab = "home"; render(); }
      break;
    }
    case "retry": begin([...s!.missed]); break;
    case "quit": case "home": session = null; tab = "home"; render(); scrollTo(0, 0); break;
    case "flip": s!.flipped = true; render(); break;
    case "self": grade(v === "1"); next(); break;
    case "pick": {
      if (s!.picked !== null) break;
      const f = s!.queue[s!.pos];
      const ok = v === (s!.mode === "toAirport" ? f.airport : f.flightNo);
      s!.picked = v;
      grade(ok);
      render();
      if (ok && st.autoNext) timer = window.setTimeout(next, 1100);
      else app.querySelector<HTMLElement>('[data-act="next"]')?.focus({ preventScroll: true });
      break;
    }
    case "next": next(); break;
    case "detail": {
      const f = active().flights.find((x) => keyOf(x) === v);
      if (f) toast([`${callsign(f)} ${routeName(f)}`, timeText(f), operated(f)].filter(Boolean).join("　"));
      break;
    }
    case "export": void exportFile(); break;
    case "import": document.getElementById("file")!.click(); break;
    case "reset":
      if (confirm("学習記録をすべて消します。元に戻せません。消してよいですか？")) {
        progress = { ...defaults(), settings: st };
        update();
        toast("記録を消しました");
      }
  }
});

app.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id !== "search") return;
  search = el.value;
  document.getElementById("listbody")!.innerHTML = listBody();
});

app.addEventListener("change", async (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.act === "place") {
    progress.settings.filter.place = el.value;
    persist();
    render();
  } else if (el.id === "file" && el.files?.[0]) {
    const p = parseProgress(await el.files[0].text());
    el.value = "";
    if (!p) return toast("このアプリの記録ファイルではないため、読み込めませんでした");
    if (!confirm(`${Object.keys(p.cards).length}便分の記録を読み込みます。今の記録は置き換わります。よいですか？`)) return;
    progress = p;
    persist();
    render();
    toast("記録を読み込みました");
  }
});

if (airlines.length === 1) progress.settings.filter.airline = "all";
// 就航地がデータ更新でなくなっていたら絞り込みを戻す
const place = progress.settings.filter.place;
if (place !== "all" && !active().flights.some((f) => place === `a:${f.airport}` || place === `r:${regionOf(f.airport)}`)) progress.settings.filter.place = "all";

render();
void navigator.storage?.persist?.().catch(() => {});
if (import.meta.env.PROD && "serviceWorker" in navigator) void navigator.serviceWorker.register("./sw.js").catch(() => {});
