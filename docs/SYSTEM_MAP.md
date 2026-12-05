# SYSTEM MAP

機能 → ファイル → 主な関数。Roblox移植（P12）の依存関係の把握にも使う。

| 機能 | ファイル | 主な関数・型 | 依存 |
|---|---|---|---|
| 地形・島の形・開拓の張り出し | `src/world.ts` | `terrain`, `preset`, `random`, `lobeReach` | weathering |
| 風化・火山跡・積雪 | `src/weathering.ts` | `weatheredHeight`, `disasterMark`, `snowPack` | — |
| 季節・天気・風 | `src/environment.ts` | `environment`, `seasonalTemperature` | — |
| 生態系の本体（行動選択・移動・繁殖・死・集落・文明） | `src/ecosystem.ts` | `ecosystem().step`, `capacity`, `populationLimit`, `frontier`（内部） | ほぼ全モジュール |
| 移動の物理（加減速・旋回） | `src/steering.ts` | `nextSpeed`, `turnRate`, `gaitOf` | — |
| 経路探索 | `src/path.ts` | `makeGrid`, `findPath` | — |
| 性格・欲求・行動の重みづけ | `src/mind.ts` | `temperament`, `drives`, `weigh`, `reasonFor` | — |
| 感覚（視覚・聴覚・嗅覚） | `src/senses.ts` | `sees`, `hears`, `smells`, `notice` | environment |
| 経験・記憶 | `src/experience.ts` | `rememberSite`, `knownRisk` | — |
| 関係（絆） | `src/bonds.ts` | `touchBond`, `fadeBonds` | — |
| 縄張り・巣 | `src/territory.ts` | `claimNest`, `contestDamage` | — |
| 子育て・食料の運搬 | `src/provisioning.ts` | `feedFrom`, `canProvision` | — |
| 遺伝・突然変異 | `src/genetics.ts` | `inherit`, `geneticDistance` | — |
| 種の判定・名前 | `src/species.ts`, `species-archive.ts` | `speciesKey`, `speciesName`, `twoGroups` | genetics |
| 体の型・図鑑データ | `src/bestiary.ts`, `animal-shape.ts` | `bestiary`, `bodySize`, `bodyRadius` | — |
| 文明（狩り・家畜・畑） | `src/civilization.ts` | `livestockKind`, `humanLineage` | bestiary |
| 植物・木・災害 | `src/nature.ts` | `Tree`, `TREE_LIFE`, 災害 | world |
| 土・獣道・死骸 | `src/traces.ts` | `tread`, `enrich`, `fitTraces` | — |
| 家系 | `src/lineage.ts` | `addRecord`, `ancestors`, `descendants` | — |
| 世界の歴史 | `src/chronicle.ts` | `chronicle`, `describeEvent` | — |
| 3D描画（地形・植物・建物・天気） | `src/scene.ts`, `weather-view.ts`, `bake-mesh.ts` | `makeScene().build/sync/follow` | three |
| 生き物の見た目と動き | `src/creatures.ts` | `creatureView().update`（呼吸・瞬き・仕草・耳・尾・脚） | bestiary |
| 人の見た目と動き | `src/human-view.ts`, `human-motion.ts`, `human-appearance.ts` | `humanView`, `motionFrame` | three, GLB |
| カメラ | `src/camera-rig.ts`, `main.ts` | `homeView`, `eyeOf` | — |
| 画面・操作・図鑑・個体情報・歴史 | `src/main.ts`, `inspector.ts`, `species-guide.ts`, `index.html` | `inspector`, `speciesGuide` | DOM |
| 保存・読み込み・移行 | `src/save.ts`, `snapshot.ts` | `load/save/retire(…, space)`, `cloneToMaster`, `valid`, `migrate` | IndexedDB（`world`/`master`） |
| マスターモード（P13） | `src/main.ts`（`master`, `space`, `applyField`）, `save.ts`, `master-panel.ts` | `?master` で起動 | save |
| 速度・管理画面（P13-05/07） | `src/master-speed.ts`, `master-stats.ts`（純粋）, `master-dashboard.ts`, `master-panel.ts` | `islandStep`, `regionStep`, `speedMeter`, `worldStats`, `addHistory` | regions, environment |
| 世界の保存・分岐・書き出し（P13-08/09） | `src/save.ts`（`saveWorld` ほか）, `master-branch.ts`, `master-worlds.ts`, `export.ts`, `zip.ts` | `branchSnapshot`, `buildExport`, `makeZip` | 仕様 `docs/ROBLOX_EXPORT.md` |
| 生態系タイル（大規模世界 Phase 2） | `src/tile-land.ts`, `src/world-tiles.ts`, `outer-life.ts`（`livingView`）, `save.ts`（`saveTiles`） | `tileLand`, `makeWorldTiles().advance/near/census/adoptRegions/view/snapshot` | ecosystem, field |
| 地域個体群（P13-03） | `src/regions.ts`（純粋） | `makeRegions().advance/totals/density/near`, `validRegions`, `genesOf` | ecosystem（`emigrate`, `admit`, `registerSpecies`）, field, genetics |
| 広いフィールド（P13-02） | `src/field.ts`（純粋）, `src/field-view.ts`（three） | `makeField().height/surfaceAt/chunk/chunksAround`, `fieldView().update` | world |
| オフライン経過 | `src/catchup.ts` | `catchUpPlan` | ecosystem |
| 試験 | `scripts/test.mjs` | 段階ごとのブロック（約40分） | vite SSR |

## Roblox移植のための依存関係（P12）

- シミュレーション（`world`〜`chronicle`）は three/DOM に依存しない純粋なTS。決定的な乱数（`random(seed)`）と固定ステップ（0.075秒）で動く → Luauへ写しやすい層。
- 描画層（`scene`, `creatures`, `human-view`, `weather-view`）は three.js に依存 → Robloxでは作り直す層。
- 保存（`save`, `snapshot`）は IndexedDB + JSON → DataStore に置き換える層。`State` がそのまま保存形式。
