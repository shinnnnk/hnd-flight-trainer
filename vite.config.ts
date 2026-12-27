import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/** ビルド結果の全ファイルを列挙した sw.js を作る（オフライン用） */
function offline(): Plugin {
  return {
    name: "offline-sw", apply: "build", enforce: "post",
    generateBundle(_, bundle) {
      const hash = createHash("sha256");
      const files = new Set<string>(["index.html"]);
      for (const [name, f] of Object.entries(bundle)) {
        files.add(name);
        hash.update(name).update(f.type === "chunk" ? f.code : f.source);
      }
      for (const name of readdirSync("public")) {
        files.add(name);
        hash.update(name).update(readFileSync(`public/${name}`));
      }
      const source = readFileSync("src/sw.js", "utf8")
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__FILES__", JSON.stringify([...files]));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

// 相対パスにして、どのリポジトリ名の GitHub Pages でも動くようにする
export default defineConfig({ base: "./", plugins: [offline()] });
