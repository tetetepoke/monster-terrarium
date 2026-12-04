# 現在の作業状況

- 公開版：v0.17.0（main）。未マージ：PR #67 `claude/polish-p01`（P01、v0.17.1）、作業中 `claude/master-mode`（P13、P01の上に積んでいる）
- 今の作業：P13 MASTER MODE。P13-01〜05・07〜10 完了
- 次の作業：P13-06 時間指定実行（ユーザーの返事待ち：A 長い時間は島も統計 / B 島は詳しいまま / C 両方）。P13-06 時間指定実行は、島の詳細な計算が速度の上限（約16倍）なので、長い時間（100年〜）の進め方をユーザーに確認中
- マスターモードの試験：`/home/claude/tools/master-test.mjs`・`field-shot.mjs`・`crowd-shot.mjs`・`tfield.mjs`・`treg.mjs`・`reg-run.mjs`（地域個体群の長時間実行）・`dash-shot.mjs`・`worlds-test.mjs`（保存と分岐）・`export-test.mjs`（書き出し）（ヘッドレスChrome、通常の保存が変わらないことを確認）
- 注意：テストは `npm run test` で約40分。テスト中は `src` を編集しない
