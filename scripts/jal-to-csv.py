#!/usr/bin/env python3
"""JALの国内線時刻表 → data/flights.csv の JL 便を差し替える。

使い方: python3 scripts/jal-to-csv.py 2027-01-20 2026-12-27 2027-03-15 [ページの保存先フォルダ]
最初の日付の時刻を代表として使うので、年末年始などの特別ダイヤを避けた日にする。
残りの日付は、時期の違う便の取りこぼしを防ぎ、有効期間を求めるために使う。
出典: 日本航空／公共交通オープンデータセンター（timetable.flight-mile.info の掲載データ）
"""
import csv, html, json, pathlib, re, sys, time, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = "https://timetable.flight-mile.info/route/hnd-{}/?date={}"
ROUTES = "itm kix shm okj hij izo ubj tak tks myj kcz fuk kkj ngs kmj oit kmi koj asj oka mmy isg".split()
# 通年JTA運航だが注記からは判定できない便（駅探の表示で確認）。更新時は見直すこと
JTA_EXTRA = {"JL237"}
COLS = ["flightNo", "direction", "airport", "time", "operator", "validFrom", "validTo"]


def clean(s):
    return re.sub(r"<[^>]+>|\s", "", s)


def fetch(route, date, cache):
    f = cache / f"{route}-{date}.html" if cache else None
    if f and f.exists():
        return f.read_text(encoding="utf-8")
    page = urllib.request.urlopen(URL.format(route, date), timeout=30).read().decode()
    time.sleep(1)  # 相手のサーバーに負担をかけない
    if f:
        f.write_text(page, encoding="utf-8")
    return page


def main():
    dates = [a for a in sys.argv[1:] if re.fullmatch(r"\d{4}-\d\d-\d\d", a)]
    cache = next((pathlib.Path(a) for a in sys.argv[1:] if a not in dates), None)
    if not dates:
        raise SystemExit(__doc__)
    flights = {}
    airports = {a["code"] for a in json.loads((ROOT / "data/airports.json").read_text())}
    for date in dates:
        for r in ROUTES:
            page = fetch(r, date, cache)
            # 表示対象期間は路線・日付ごとに区切られている（例: 10/25〜1/4 と 1/5〜3/27）
            start, end = re.search(r"(20\d\d-\d\d-\d\d) ～ (20\d\d-\d\d-\d\d)", re.sub(r"<[^>]+>|\s+", " ", page)).groups()
            tables = re.findall(r"(?s)<table>(.*?)</table>", page)
            if len(tables) != 2 or r.upper() not in airports or not start <= date <= end:
                raise SystemExit(f"{r} {date}: ページの形が想定と違います")
            for direction, table in zip(("dep", "arr"), tables):
                for tr in re.findall(r"(?s)<tr>(.*?)</tr>", table):
                    td = re.findall(r"(?s)<td[^>]*>(.*?)</td>", tr)
                    if not td:
                        continue
                    no = re.match(r"JL\d+", clean(td[0]))[0]
                    note = re.search(r'title="([^"]*)"', td[5])
                    note = html.unescape(note[1]) if note else ""
                    # 「…・JAL・767J運航」は、普段はJAL以外が飛ばす便が期間中だけJALになるという注記。
                    # ジェイエア機(E90/E70)はJALのコールサインを使うので、それ以外をJTAとする
                    jta = no in JTA_EXTRA or ("・JAL・" in note and not clean(td[2]).startswith("E"))
                    new = [no, direction, r.upper(), clean(td[3 if direction == "dep" else 4]), "NU" if jta else "JL", start, end]
                    # 先に指定した日付の時刻・運航会社を代表とし、有効期間だけ広げる
                    row = flights.setdefault((no, direction, r), new)
                    row[5], row[6] = min(row[5], start), max(row[6], end)
    rows = list(flights.values())
    path = ROOT / "data/flights.csv"
    keep = [x for x in list(csv.reader(path.open(encoding="utf-8-sig")))[1:] if x and not x[0].startswith("JL")]
    rows.sort(key=lambda x: (x[1] != "dep", int(x[0][2:])))
    with path.open("w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(COLS)
        w.writerows(rows + keep)
    print(f"JL {len(rows)}便 / JTA運航 {[x[0] for x in rows if x[4] == 'NU']} / 期間 {min(x[5] for x in rows)}〜{max(x[6] for x in rows)}")


main()
