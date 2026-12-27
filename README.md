# 便名トレーニング

羽田空港を発着する国内線（JAL・ANAの便名）の「便名 ⇔ 行き先」を覚えるアプリです。
学習記録はブラウザの中（localStorage）だけに保存されます。

現在のデータは **ANA便名のみ**（2026/10/25〜2027/1/31、2026年8月25日現在の時刻表）です。JALは未収録です。

## 時刻表データの更新

1. `data/flights.csv` を書き換える。ANAは時刻表PDFから自動で作れる（JALの行はそのまま残る）
   ```
   pip install pdfplumber
   python3 scripts/ana-pdf-to-csv.py 時刻表.pdf
   ```
   - `direction`: `dep`＝羽田発 / `arr`＝羽田着
   - `time`: 羽田を出発する時刻、または羽田に到着する時刻
   - `operator`: 実際に運航する会社（JL, NH, HD, 6J, 7G, BC）。空欄なら便名の会社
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
