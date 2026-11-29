# Google Cloud Run + Cloud Storage (GCS) デプロイ手順＆構築済みリソース一覧（個人利用専用）

本ドキュメントは、`totoEdge AI` の Google Cloud（Cloud Run + Cloud Storage + Secret Manager）構築済みリソース一覧と、GitHub Actions（Workload Identity Federation）による自動デプロイ設定・運用コマンドをまとめたものです。

## 0. 構築済み GCP リソース一覧（プロジェクト: `toto-adaptive`）

| 項目 | リソース名 / 値 | 備考 |
| :--- | :--- | :--- |
| **GCP Project ID** | `toto-adaptive` | Project Number: `746369967376` |
| **リージョン** | `asia-northeast1` (東京) | |
| **Cloud Run サービス** | `toto-edge-ai` | min `0` / max `3` / timeout `120s` |
| **本番 URL** | https://toto-edge-ai-746369967376.asia-northeast1.run.app | アプリ側パスフレーズ認証で保護 |
| **Cloud Storage (GCS)** | `gs://toto-adaptive-toto-edge-data` | 完全非公開・均一アクセス・バージョニング ON（オブジェクト: `toto-edge/state.json`） |
| **Artifact Registry** | `asia-northeast1-docker.pkg.dev/toto-adaptive/toto-edge` | Docker イメージ保管 |
| **Secret Manager** | `APP_ACCESS_PASSPHRASE` / `GEMINI_API_KEY` | 値は Secret Manager 管理（リポジトリ非保存） |
| **Runtime SA** | `toto-edge-runtime@toto-adaptive.iam.gserviceaccount.com` | 対象 GCS バケット `objectAdmin` ＋ 2シークレット `secretAccessor` のみ |
| **Deploy SA** | `toto-edge-deploy@toto-adaptive.iam.gserviceaccount.com` | `artifactregistry.writer`, `run.admin`, Runtime SA への `serviceAccountUser` |
| **WIF Pool / Provider** | `github-pool` / `github-provider` | `yrockfield/toto-adaptive` リポジトリ限定 |
| **WIF Provider リソース名** | `projects/746369967376/locations/global/workloadIdentityPools/github-pool/providers/github-provider` | GitHub Actions キーレス認証用 |

### シークレット更新コマンド（運用用）

```bash
# アクセスパスフレーズを変更する
printf '%s' "新しいパスフレーズ" | \
  gcloud secrets versions add APP_ACCESS_PASSPHRASE --data-file=- --project=toto-adaptive

# サーバー側 Gemini API キーを登録・更新する
printf '%s' "YOUR_GEMINI_API_KEY" | \
  gcloud secrets versions add GEMINI_API_KEY --data-file=- --project=toto-adaptive
```

---

## 1. 前提変数（再構築・再現用）

```bash
export PROJECT_ID="your-gcp-project-id"
export REGION="asia-northeast1"
export REPO_NAME="toto-edge"
export SERVICE_NAME="toto-edge-ai"
export BUCKET_NAME="${PROJECT_ID}-toto-edge-data"
export GITHUB_REPO="yrockfield/toto-adaptive"
```

## 2. 必要な API の有効化

```bash
gcloud config set project "$PROJECT_ID"
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  storage.googleapis.com \
  iamcredentials.googleapis.com
```

## 3. Artifact Registry & Cloud Storage (GCS) 作成

```bash
# コンテナ保管用 Artifact Registry
gcloud artifacts repositories create "$REPO_NAME" \
  --repository-format=docker \
  --location="$REGION"

# データ永続化用 GCS バケット（完全非公開 + バージョニング有効）
gcloud storage buckets create "gs://${BUCKET_NAME}" \
  --location="$REGION" \
  --uniform-bucket-level-access \
  --public-access-prevention

gcloud storage buckets update "gs://${BUCKET_NAME}" --versioning
```

## 4. Secret Manager へ GEMINI_API_KEY を登録

```bash
printf '%s' "YOUR_GEMINI_API_KEY" | \
  gcloud secrets create GEMINI_API_KEY --data-file=-
```

## 5. 実行用サービスアカウント（Cloud Run Runtime）の作成と最小権限付与

```bash
export RUNTIME_SA="toto-edge-runtime@${PROJECT_ID}.iam.gserviceaccount.com"

gcloud iam service-accounts create toto-edge-runtime \
  --display-name="totoEdge AI Cloud Run Runtime"

# 対象バケットのみ読み書き権限を付与
gcloud storage buckets add-iam-policy-binding "gs://${BUCKET_NAME}" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/storage.objectAdmin"

# GEMINI_API_KEY の参照権限のみ付与
gcloud secrets add-iam-policy-binding GEMINI_API_KEY \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor"
```

## 6. GitHub Actions 用 Workload Identity Federation (WIF) 設定

GitHub リポジトリの **Settings → Secrets and variables → Actions → Variables タブ → Repository variables**（Environment variables ではなく **Repository variables**）に以下を登録すると、`.github/workflows/deploy.yml` が `main` マージ時に自動実行されます。

| Repository Variable Name | 設定値 |
| :--- | :--- |
| `GCP_PROJECT_ID` | `toto-adaptive` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/746369967376/locations/global/workloadIdentityPools/github-pool/providers/github-provider` |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | `toto-edge-deploy@toto-adaptive.iam.gserviceaccount.com` |
| `GCP_RUNTIME_SERVICE_ACCOUNT` | `toto-edge-runtime@toto-adaptive.iam.gserviceaccount.com` |
| `GCS_BUCKET_NAME` | `toto-adaptive-toto-edge-data` |
| `ARTIFACT_REGISTRY_REPO` | `toto-edge` |

## 7. 個人利用向けアクセス制御

スマホ・PC 両方から追加コスト 0 円で利用できるよう、Cloud Run 自体は公開 URL（`--allow-unauthenticated`）とし、Next.js Middleware（`middleware.ts` + `/login` + `/api/auth`）による **パスフレーズ認証（HttpOnly Cookie）** で保護しています。
※パスフレーズ本体は Secret Manager（`APP_ACCESS_PASSPHRASE`）で管理しています。
