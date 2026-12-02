# MONSTER TERRARIUM 開発方針

生命を操作するゲームではなく、生命を観察する世界。

- 観察中はカメラ操作を許可する。オーナー指定の「隕石」は世界を終え、初期設定へ戻る専用操作。飼育や日常の生態系への介入につながるUIやAPIを追加しない。
- このリポジトリの外にあるプロジェクトを変更しない。保存キーは `monsterTerrarium.` で始める。
- 外部サービス不要の本番ビルドを維持し、地形・遺伝子・行動ロジックはシードと保存データを基準にする。
- 実装前に `docs/GAME_DESIGN.md` と該当分野の資料を読む。仕様と達成状況を `docs/ROADMAP.md` と `docs/DEVELOPMENT_LOG.md` に記録する。
- 変更後は `npm run test` と `npm run build` を実行する。iPhone実機、長時間計測、公開の結果は実施した場合だけ記録する。
- 共同開発（Codex × Claude Code）はIssue→作業ブランチ→PR→相互レビューで進める。詳しくは `docs/COLLABORATION.md`。
