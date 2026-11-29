# Google Cloud Run + Cloud Storage (GCS) デプロイ手順（個人利用専用）

本ドキュメントは、`totoEdge AI` を Google Cloud（Cloud Run + Cloud Storage + Secret Manager）へデプロイし、GitHub Actions（Workload Identity Federation）で自動デプロイするための初期セットアップ手順です。

## 1. 前提変数（環境に合わせて置換）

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

GitHub リポジトリの **Settings → Secrets and variables → Actions → Variables** に以下を登録すると、`.github/workflows/deploy.yml` が `main` マージ時に自動実行されます。

| GitHub Repository Variable | 内容 |
| :--- | :--- |
| `GCP_PROJECT_ID` | GCP プロジェクト ID |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | WIF プロバイダーのフルリソース名 |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | デプロイ用サービスアカウントメール |
| `GCP_RUNTIME_SERVICE_ACCOUNT` | `toto-edge-runtime@<PROJECT_ID>.iam.gserviceaccount.com` |
| `GCS_BUCKET_NAME` | 作成した GCS バケット名 |
| `ARTIFACT_REGISTRY_REPO` | `toto-edge`（省略可） |

## 7. 個人利用向けアクセス制御

第三者からのアクセスを遮断するため、Cloud Run サービスは `--no-allow-unauthenticated`（IAM 認証必須）または Identity-Aware Proxy (IAP) の背後で公開してください。

```bash
# 自分の Google アカウントのみに Cloud Run 起動権限を付与する例
gcloud run services add-iam-policy-binding "$SERVICE_NAME" \
  --region="$REGION" \
  --member="user:your-email@gmail.com" \
  --role="roles/run.invoker"
```
