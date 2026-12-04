# Roblox用エクスポート仕様（P13-09）

マスターモードの「世界」→「Roblox用に書き出す（ZIP）」で出力する。生成は `src/export.ts`（純粋な関数）、ZIP は `src/zip.ts`（圧縮なし）。
形式名 `monster-terrarium-world`、版 `1`（`manifest.json` の `format`・`version`）。

## 座標と単位

| 項目 | 決まり |
|---|---|
| 長さ・高さ | メートル（m） |
| 軸 | 右手系・Y が上（three.js と同じ）。原点は元の島の中心。X・Z が水平 |
| 時間 | シミュレーション秒。1年＝`manifest.yearSeconds` 秒（昼夜の長さ×16日） |
| 水面 | `manifest.field.waterLevel`（-0.14m）より低い地点は水 |
| Roblox への換算（推奨） | 1m ≒ 3.57 stud（1 stud ≒ 0.28m）。Roblox も Y が上なので、`Vector3.new(x*k, y*k, z*k)` でよい |

## ファイル

| ファイル | 中身 |
|---|---|
| `manifest.json` | ワールドID・版・シード・設定・経過時間・単位・フィールド半径・チャンクの索引・地表の種類の一覧・環境・件数 |
| `chunks/<cx>_<cz>.json` | 地形チャンク。`origin`＝左上の座標（m）、`heights`＝(16+1)²個の高さ（2m間隔、行が Z・列が X）、`surface`＝16²個の地表番号（`manifest.surfaces` の添字） |
| `species.json` | 種族：ID・名前・誕生・祖先・絶滅時刻・道具/武器/調理を覚えた時刻・遺伝子・能力・性格・`model` |
| `creatures.json` | 島の個体：ID・名前・お気に入り・種族・位置 `[x,y,z]`・向き・年齢・世代・親・家・遺伝子・能力・性格・`model` |
| `populations.json` | 島の外の個体群（64m 地域ごと）：地域の中心・種族・数（小数）・遺伝子の平均・`model` |
| `lineage.json` | 家系：個体ID→親・誕生・死亡・人生の出来事 |
| `settlements.json` | 集落（柵・城・畑などの状態を含む元のデータ）と `model` |
| `buildings.json` | 住居（`kind:"nest"`、段階は `paid`/`level`）と洞穴（`kind:"cave"`） |
| `civilization.json` | 文明：種族ごとの道具・武器・調理の時刻と集落の数 |
| `vegetation.json` | 島の木（位置・高さ・成長）と草花。外の植生はチャンクの地表（`forest` など）で表す |
| `history.json` | 世界の年表・出来事の記録・グラフの履歴・誕生/死亡の合計・最大世代 |

地表の種類（`surfaces`）：`island`（元の島。島の上は `creatures`・`vegetation` で詳しく表す）, `grass`, `forest`, `desert`, `snow`, `swamp`, `beach`, `rock`, `lake`, `sea`, `river`。

## 3Dモデルの参照ID

| ID | 対象 |
|---|---|
| `mt.creature.<図鑑ID>` | 図鑑（`src/bestiary.ts`）の型を持つ生き物。例：`mt.creature.103`（侍） |
| `mt.creature.motif.<脚>-<翼>-<ひれ>` | 図鑑の型を持たない生き物（体の基本形で代用） |
| `mt.tree.default` | 木 |
| `mt.building.house.<段階>` / `mt.building.cave` / `mt.building.settlement` / `mt.building.castle` / `mt.building.ruin` | 建物・集落 |

色や大きさは遺伝子（`hue`・`size`・`pattern` など）から付ける。遺伝子の意味と範囲は `docs/GENETICS.md` と `src/genetics.ts` の `numericGenes`。

## Roblox 側での読み込み（設計の想定）

- 全体を一度に読まない。まず `manifest.json` を読み、プレイヤーの位置から半径内のチャンクだけを `chunk.index` で探して読む（チャンクは32m四方）。
- 地形：`heights` から Terrain の高さ（`Terrain:FillBlock` や `WriteVoxels`）を作り、`surface` で素材（Grass・LeafyGrass・Sand・Snow・Mud・Rock・Water）を選ぶ。
- 生き物：近くの `creatures` は個体として出し、遠くは `populations` の数だけ簡易な群れとして扱う（ゲームと同じ LOD の考え方）。
- JSON は `HttpService:JSONDecode` で読める（数値・文字列・配列・連想配列のみ）。大きいファイルはチャンクに分けてあるので、1ファイルの大きさは小さい。

## 注意

- 書き出しは読み取りだけで、世界は変えない。
- 版を上げるときは `EXPORT_VERSION` を増やし、この文書に変更点を書く。
