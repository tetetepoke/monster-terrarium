# 現在の作業状況

- 公開版：v0.18.1（main、Codex のマスター生態系の修正を含む）。作業ブランチ：`claude/master-entry`（v0.18.2、未マージ）
- 直近：大規模世界育成計画 Phase 1（調査、`docs/WORLD_LIFE_PLAN.md`、ブランチ `claude/world-life`）
- 以前の作業：マスターモードの改善（同じURL・長押しで切り替え、始め方の選択、生命は島＋外の合計、フィールドの自動拡大、島の収容力で外へ出る）
- 次の作業：大規模世界育成計画 Phase 2（生態系タイル）。P13-06 時間指定実行（ユーザーの返事待ち：A 長い時間は島も統計 / B 島は詳しいまま / C 両方）
- 試験：`/home/claude/tools/entry-test.mjs`（入口と始め方）・`master-test.mjs`・`worlds-test.mjs`・`export-test.mjs`・`treg.mjs`・`auto-run.mjs`（自動フィールドの成長）
- 注意：テストは `npm run test` で約40分。テスト中は `src` を編集しない
