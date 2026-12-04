# 現在の作業状況

- 公開版：v0.17.0（main）。未マージ：PR #67 `claude/polish-p01`（P01、v0.17.1）、作業中 `claude/master-mode`（P13、P01の上に積んでいる）
- 今の作業：P13 MASTER MODE。P13-01〜04 完了
- 次の作業：P13-05 高速シミュレーション（地域の計算を大きな時間刻みで、Web Worker の検討）
- マスターモードの試験：`/home/claude/tools/master-test.mjs`・`field-shot.mjs`・`crowd-shot.mjs`・`tfield.mjs`・`treg.mjs`・`reg-run.mjs`（地域個体群の長時間実行）（ヘッドレスChrome、通常の保存が変わらないことを確認）
- 注意：テストは `npm run test` で約40分。テスト中は `src` を編集しない
