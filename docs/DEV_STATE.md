# 現在の作業状況

- 公開版：v0.17.0（main）。未マージ：PR #67 `claude/polish-p01`（P01、v0.17.1）、作業中 `claude/master-mode`（P13、P01の上に積んでいる）
- 今の作業：P13 MASTER MODE。P13-01（`?master`、専用DB）・P13-02（広いフィールド）完了
- 次の作業：P13-03 生命活動と描画の分離（外側のフィールドに地域単位の個体群を置く）
- マスターモードの試験：`/home/claude/tools/master-test.mjs`・`field-shot.mjs`・`tfield.mjs`（ヘッドレスChrome、通常の保存が変わらないことを確認）
- 注意：テストは `npm run test` で約40分。テスト中は `src` を編集しない
