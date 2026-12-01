# MONSTER TERRARIUM

生命を操作するゲームではなく、生命を観察する世界。

森林と水辺を中心にした、スマートフォン向け3D自律生態系の試作です。初回だけ環境を設定できます。世界を創造したあとは、カメラを動かして観察します。

## 起動

Node.js 22 以上で実行します。

```sh
npm ci
npm run dev
npm run test
npm run build
npm run preview -- --host 0.0.0.0 --port 3000
```

スマートフォンでは横向きでの観察を推奨します。WebGL 2 が必要です。指1本で回転と上下角度の変更、ピンチでズーム、2本指で平行移動ができます。PCではドラッグとホイールで観察できます。

HTTPSで提供した本番ビルドでは、初回読み込み後にService Workerがアプリ一式をキャッシュします。iPhoneのSafariの共有メニューから「ホーム画面に追加」で起動できます。世界は起動元のオリジンとブラウザのストレージに保存されます。

## GitHub Pages

リポジトリの Settings → Pages → Build and deployment → Source で **GitHub Actions** を選択します。main へのプッシュでビルドとデプロイが実行されます。Viteの相対ベースを使うため、リポジトリのサブパスでも動作します。

## 開発資料

[設計指示書](docs/GAME_DESIGN.md) · [アーキテクチャ](docs/ARCHITECTURE.md) · [ロードマップ](docs/ROADMAP.md) · [開発ログ](docs/DEVELOPMENT_LOG.md) · [共同開発の進め方](docs/COLLABORATION.md)
