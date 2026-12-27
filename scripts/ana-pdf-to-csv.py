#!/usr/bin/env python3
"""ANAの国内線時刻表PDF → data/flights.csv の NH 便を差し替える。

使い方: pip install pdfplumber && python3 scripts/ana-pdf-to-csv.py 時刻表.pdf
PDFには同じ路線が「羽田発着」と「相手空港発着」に二重に載っているため、両者を照合する。
"""
import collections, csv, datetime as dt, json, logging, pathlib, re, sys, unicodedata
import pdfplumber

logging.getLogger("pdfminer").setLevel(logging.ERROR)
ROOT = pathlib.Path(__file__).resolve().parent.parent
HND = "東京(羽田)"
ALIAS = {"大阪(神戸)": "神戸"}
# AKX(ANAウイングス)はANAグループ。ANA便名の自社運航として扱う
OPERATORS = {"ANA": "NH", "AKX": "NH", "ADO": "HD", "SNA": "6J", "SFJ": "7G"}
COLS = ["flightNo", "direction", "airport", "time", "operator", "validFrom", "validTo"]


# NFKC で直らない部首用の文字
RADICALS = str.maketrans("⻄⻑⻘⻲⻩戶‧", "西長青亀黄戸・")


def norm(s):
    return re.sub(r"\s", "", unicodedata.normalize("NFKC", s or "")).translate(RADICALS)


def not_badge(o):
    """運航社ラベルの背景（約28×13pt）は罫線と誤認されるので除く"""
    return not (o["object_type"] == "rect" and 24 < o["width"] < 32 and 10 < o["height"] < 15)


def dates(note, start, end):
    """「10/25-31,11/2,5運航。」→ 運航日の集合。空欄は全期間"""
    if not note:
        return {start + dt.timedelta(i) for i in range((end - start).days + 1)}
    m = re.fullmatch(r"([\d/,\-]+)運航。", note)
    if not m:
        raise SystemExit(f"備考を解釈できません: {note}")
    out, month = set(), None
    for part in m[1].split(","):
        p = re.fullmatch(r"(?:(\d+)/)?(\d+)(?:-(\d+))?", part)
        if not p:
            raise SystemExit(f"備考を解釈できません: {note}")
        month = int(p[1]) if p[1] else month
        year = start.year if month >= start.month else end.year
        for d in range(int(p[2]), int(p[3] or p[2]) + 1):
            day = dt.date(year, month, d)
            if not start <= day <= end:
                raise SystemExit(f"期間外の日付です: {note}")
            out.add(day)
    return out


def read(pdf_path):
    with pdfplumber.open(pdf_path) as pdf:
        head = norm(pdf.pages[0].extract_text())
        m = re.search(r"(\d{4})/(\d+)/(\d+)~(\d{4})/(\d+)/(\d+)", head)
        g = list(map(int, m.groups()))
        start, end = dt.date(*g[:3]), dt.date(*g[3:])
        sections = {"hnd": collections.defaultdict(set), "other": collections.defaultdict(set)}
        section = None
        for page in pdf.pages:
            page = page.filter(not_badge)
            # 見出し「東京（羽田）発着」は文字サイズが混在するので、近い高さの語を左から順につなぐ
            words = page.extract_words()
            marks = []
            for w in words:
                if norm(w["text"]).endswith("発着"):
                    near = [v for v in words if abs(v["top"] - w["top"]) < 8 and v["x0"] <= w["x0"]]
                    marks.append((w["top"], norm("".join(v["text"] for v in sorted(near, key=lambda v: v["x0"])))[:-2]))
            marks.sort()
            for table in page.find_tables():
                rows = [[norm(c) for c in r] for r in table.extract()]
                title = re.fullmatch(r"(.+)→(.+)", rows[0][0])
                if not title:
                    raise SystemExit(f"{page.page_number}ページ: 見出しのない表があります {rows[0]}")
                for t, x in marks:
                    if t < table.bbox[1]:
                        section = x
                if HND not in title.groups():
                    continue
                if rows[1] != ["便名", "出発", "到着", "運航社", "備考"]:
                    raise SystemExit(f"{page.page_number}ページ: 列が想定と違います {rows[1]}")
                direction = "dep" if title[1] == HND else "arr"
                place = title[2] if direction == "dep" else title[1]
                no = None
                for r in rows[2:]:
                    no = r[0] or no
                    if not re.fullmatch(r"NH\d{4}", no) or not all(re.fullmatch(r"\d\d:\d\d", t) for t in r[1:3]):
                        raise SystemExit(f"{page.page_number}ページ: 読めない行 {r}")
                    key = (no, direction, ALIAS.get(place, place))
                    sections["hnd" if section == HND else "other"][key].add((r[1], r[2], r[3], r[4]))
        return start, end, sections


def main():
    start, end, s = read(sys.argv[1])
    if s["hnd"] != s["other"]:
        diff = [k for k in s["hnd"].keys() | s["other"].keys() if s["hnd"].get(k) != s["other"].get(k)]
        for k in diff:
            print("不一致", k, s["hnd"].get(k), s["other"].get(k), file=sys.stderr)
        raise SystemExit(f"羽田のページと相手空港のページが {len(diff)}便 で一致しません")
    codes = {norm(a["name"]): a["code"] for a in json.loads((ROOT / "data/airports.json").read_text())}
    rows = []
    for (no, direction, place), variants in s["hnd"].items():
        if place not in codes:
            raise SystemExit(f"airports.json にない空港: {place}")
        by_time, days, ops = collections.Counter(), set(), collections.Counter()
        for dep, arr, op, note in variants:
            d = dates(note, start, end)
            if days & d:
                raise SystemExit(f"{no}: 運航日が重複しています")
            days |= d
            by_time[dep if direction == "dep" else arr] += len(d)
            ops[OPERATORS[op]] += len(d)
        # 時刻や運航会社が日によって違う便は、日数の最も多いものを代表にする
        rows.append([f"NH{int(no[2:])}", direction, codes[place], by_time.most_common(1)[0][0],
                     ops.most_common(1)[0][0], min(days).isoformat(), max(days).isoformat()])
        if len(ops) > 1:
            print("運航会社が日で変わる便", no, dict(ops))
        if len(days) < 30:
            print(f"運航日が少ない便 {no} {direction} {place} {len(days)}日 {min(days)}〜{max(days)}")
    path = ROOT / "data/flights.csv"
    keep = [r for r in list(csv.reader(path.open(encoding="utf-8-sig")))[1:] if r and not r[0].startswith("NH")]
    rows.sort(key=lambda r: (r[1] != "dep", int(r[0][2:])))
    with path.open("w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(COLS)
        w.writerows(keep + rows)
    print(f"期間 {start}〜{end} / NH {len(rows)}便（羽田発 {sum(r[1] == 'dep' for r in rows)}・羽田着 {sum(r[1] == 'arr' for r in rows)}）/ 路線 {len({r[2] for r in rows})}")
    dup = collections.Counter((r[0], r[1]) for r in rows)
    print("行き先が複数ある便:", [k for k, n in dup.items() if n > 1] or "なし")


main()
