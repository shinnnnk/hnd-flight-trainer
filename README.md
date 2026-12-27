# 便名トレーニング

羽田空港と西日本（近畿・中国・四国・九州・沖縄）を結ぶ国内線の「便名 ⇔ 行き先」を覚えるアプリです。
学習記録はブラウザの中（localStorage）だけに保存されます。

現在のデータは **ANA便名のみ**（2026/10/25〜2027/1/31、2026年8月25日現在の時刻表）です。JALは未収録です。

便名は管制で使われるコールサインで表示します（ANA32 など）。共同運航便は実際に運航する会社のコールサインです（NH2411 → SNJ11、NH3873 → SFJ73）。対応の規則は `src/callsign.ts` にあります。

空港は4レターコード（ICAO）で表示し、日本語名は答え合わせで補足します。対応は `data/airports.json` の `icao` にあります。

データには羽田発着の全路線が入っていて、出題する地方は `data/meta.json` の `regions` で選びます。

## 時刻表データの更新

1. `data/flights.csv` を書き換える。ANAは時刻表PDFから自動で作れる（JALの行はそのまま残る）
   ```
   pip install pdfplumber
   python3 scripts/ana-pdf-to-csv.py 時刻表.pdf
   ```
   - `direction`: `dep`＝羽田発 / `arr`＝羽田着
   - `time`: 羽田を出発する時刻、または羽田に到着する時刻
   - `operator`: 実際に運航する会社（JL, NH, HD, 6J, 7G）。空欄なら便名の会社
2. `data/meta.json` の`updated`（取り込み日）と `source`（出典）を書き換える（本物のデータなら `sample` を `false` に）
3. `npm run data` で点検と `data/flights.json` への変換を行う
4. `main` に push すると GitHub Pages に反映される

## 開発

```
npm ci
npm run dev      # 手元で動かす
npm test         # テスト
npm run build    # データ点検・型検査・ビルド
```

GitHub Pages は、リポジトリの Settings → Pages → Source を「GitHub Actions」にして使います。
