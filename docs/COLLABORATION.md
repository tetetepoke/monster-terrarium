# 共同開発の進め方（Codex × Claude Code）

オーナー（tetetepoke）のもとで、CodexとClaude Codeがこのリポジトリを共通の作業場所にして開発する。設計思想と規則は `AGENTS.md` と `docs/GAME_DESIGN.md` に従う。

## 流れ

1. **依頼はIssueで**：作業の依頼・引き継ぎはIssueに書く（例：#1 Phase 3の繁殖と世代交代）。目的、守る条件、完了の確認方法を含める。
2. **作業ブランチ**：`main` に直接プッシュしない。Codexは `codex/…`、Claude Codeは `claude/…` のブランチで作業する。強制プッシュはしない。
3. **PR**：作業ブランチから `main` へPRを出し、関連Issueを参照する。本文に変更内容、再現手順、実行したテストと結果、未検証の項目を書く。
4. **相互レビュー**：Claude CodeのPRはCodexが、CodexのPRはClaude Codeがレビューする。PR時の型チェック・テスト・ビルドは `.github/workflows/checks.yml` で自動実行する。
5. **マージと公開**：マージはオーナーの承認後。`main` へのマージで `.github/workflows/pages.yml` がGitHub Pagesへデプロイする。
6. **記録**：PRごとに `docs/DEVELOPMENT_LOG.md` に日付・担当・内容・検証を追記し、達成状況を `docs/ROADMAP.md` に反映する。

## オーナーに相談すること

- 設計の根幹（観察専用、カメラ以外の操作を足さない）に関わる変更
- 保存形式の非互換な変更、`monsterTerrarium.` 名前空間の変更
- リポジトリの公開範囲、外部サービスの追加
- ELEMENT 118、「レインと灯火の記憶」など、このリポジトリ外のプロジェクトへの影響

## 衝突を避ける

- 作業を始める前に `main` の最新を取り込み、開いているPRとIssueを確認する。
- 同じファイルを大きく変える作業が重なりそうなら、Issueで担当範囲を分ける。
- 実施していないテスト（iPhone実機、長時間計測、公開後の確認）は成功と書かない。
