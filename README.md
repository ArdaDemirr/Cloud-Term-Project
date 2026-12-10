# Cloud Retro Arcade

A multi-cloud web application where authenticated users upload personal retro ROM backups (`.nes`, `.smc`, `.sfc`, `.z64`, `.a26`, `.gba`) into a private vault, verify ROM headers asynchronously via event-driven serverless functions, and play them directly in the browser on a 3D floating box shelf with cloud save states and score tracking.

- **Live Web App (Firebase Hosting):** https://project-1d672cc6-fad9-4ed4-a0e.web.app
- **Backend API (Google Cloud Run):** https://cloud-retro-arcade-api-w7brororza-ew.a.run.app
- **Demo Video (<= 10 min):** [Cloud Term Project — Abdurrahman Arda Demir (YouTube)](https://youtu.be/LHZVU6lLK8U)

---

## Architecture Diagram

```mermaid
flowchart LR
    User["Browser (React 3D UI + EmulatorJS + GA4)"]
    Entra["Microsoft Entra ID (Auth & JWT Issuer)"]

    subgraph GCP["Google Cloud Platform (europe-west1 / eur3)"]
        Hosting["Firebase Hosting (Static SPA)"]
        Run["Google Cloud Run (FastAPI API, min=0)"]
        Firestore["Cloud Firestore (Native DB)"]
        GCPSecrets["Google Secret Manager"]
        AR["Artifact Registry"]
        WIF["Workload Identity Federation (OIDC)"]
    end

    subgraph AWS["Amazon Web Services (eu-central-1)"]
        S3["Private S3 Bucket (ROMs & Save States)"]
        Lambda["AWS Lambda (ROM Header + SHA-256)"]
        AWSSecrets["AWS Secrets Manager"]
        AWSOIDC["IAM OIDC Role (GitHub Actions)"]
    end

    User -- "1. Sign in (PKCE)" --> Entra
    User -- "2. Load App" --> Hosting
    User -- "3. API + Bearer JWT" --> Run
    User -. "Custom Events (gtag)" .-> GA4["Google Analytics 4"]
    Run -- "Verify RS256 JWT (JWKS)" --> Entra
    Run -- "Read/Write Metadata & Scores" --> Firestore
    Run -- "Read AWS Signer & HMAC Secrets" --> GCPSecrets
    Run -- "4. Presigned PUT/GET URLs" --> User
    User -- "5. Direct Upload/Download (ROM & .state)" --> S3
    S3 -- "6. ObjectCreated Event (roms/*)" --> Lambda
    Lambda -- "Read Callback URL & Secret" --> AWSSecrets
    Lambda -- "7. HMAC-Signed Webhook (READY)" --> Run
```

---

## Component Distribution & Cloud Rationale

| Component | Service & Cloud | Why This Cloud / Service? |
|---|---|---|
| **Authentication** | **Microsoft Entra ID** (App Registration) | Required OIDC/JWT identity provider (`RS256` tokens verified by FastAPI via Microsoft JWKS). |
| **Web Interface** | **Firebase Hosting** (GCP) | Zero-cost global CDN + HTTPS for the React/Vite 3D cartridge library and EmulatorJS frontend. |
| **Backend API** | **Google Cloud Run** (GCP, `europe-west1`) | True scale-to-zero (`min_instance_count = 0`, `cpu_idle = true`) serverless containers; handles JWT verification, Firestore CRUD, S3 presigned URL generation, and HMAC webhooks. |
| **Database** | **Cloud Firestore** (GCP, `eur3`) | Always-free NoSQL document store (`users/{user_id}/games/{game_id}`) with low latency next to Cloud Run for play time, high scores, cloud save flags, and verified ROM metadata. |
| **Private Object Storage** | **Amazon S3** (AWS, `eu-central-1`) | Industry-standard private storage (`Block All Public Access = ON`, AES-256 encryption) for ROMs and save states accessed strictly via 15-minute Presigned URLs. |
| **Event-Triggered Function** | **AWS Lambda** (AWS, Python 3.12) | Native `s3:ObjectCreated:*` trigger on `roms/` computes SHA-256, parses console headers (iNES/SNES/N64/Atari), and posts an HMAC-SHA256 webhook to Cloud Run. |
| **Secrets Management** | **Google Secret Manager** + **AWS Secrets Manager** | Zero secrets in code, repo, or plain app settings. Cloud Run mounts least-privilege S3 signer keys & shared HMAC secret from GCP Secret Manager; Lambda reads the callback config from AWS Secrets Manager. |
| **Analytics** | **Google Analytics 4** (`G-KWHH0PMKQB`) | Tracks page views and custom events: `upload_rom`, `launch_game`, `save_state`, and `submit_score`. |
| **Infrastructure as Code** | **Terraform** (`infra/aws/`, `infra/gcp/`) | Declarative provisioning with S3 (`use_lockfile = true`) and GCS remote state backends. |
| **CI/CD** | **GitHub Actions** (`.github/workflows/`) | Passwordless **OIDC** authentication to both AWS and GCP; runs tests + `terraform plan` on PRs and deploys on merge to `main`. |

---

## Manually Created Bootstrap Resources (Justified)

Only the minimal bootstrap prerequisites that cannot be self-provisioned inside the Terraform stacks were created manually:

1. **Terraform Remote State Buckets:**
   - AWS S3 `tfstate-cloud-retro-arcade-685527429900` (`eu-central-1`, public access blocked, versioning + AES-256 enabled) — required before `terraform init` can store `aws/terraform.tfstate`.
   - GCP GCS `gs://tfstate-cloud-retro-arcade-320457629238` (`europe-west1`, uniform access + versioning enabled) — required before `terraform init` can store `gcp/terraform.tfstate`.
2. **Billing Budget Alerts:**
   - AWS Zero-Spend Budget (`$1.00`) and GCP Billing Budget (`$5` / `~255 TL`) — created prior to provisioning any infrastructure.
3. **GCP API Enablement:**
   - Enabled `run`, `firestore`, `secretmanager`, `artifactregistry`, `iam`, `iamcredentials`, `cloudresourcemanager`, `firebase`, `firebasehosting`, and `serviceusage` APIs on project `project-1d672cc6-fad9-4ed4-a0e`.
4. **External Identity & Analytics Properties:**
   - Microsoft Entra ID App Registration (`cloud-retro-arcade`, Client ID `40d2a777-1f91-4ec9-b4df-432468496662`) with SPA redirect URIs (`http://localhost:5173` and `https://project-1d672cc6-fad9-4ed4-a0e.web.app`).
   - Google Analytics 4 Web Data Stream (`G-KWHH0PMKQB`).

---

## Repository Structure

```text
.
├── .github/workflows/
│   ├── pr.yml                # PR checks: pytest, Vite build, OIDC Terraform plan (AWS & GCP)
│   └── deploy.yml            # Main merge: OIDC Terraform apply, Docker push, Firebase deploy
├── backend/                  # Python FastAPI service + Dockerfile + pytest
├── frontend/                 # React + TypeScript + Tailwind 3D arcade UI + EmulatorJS
├── lambda/rom_processor/     # Event-triggered AWS Lambda (ROM header & SHA-256) + pytest
└── infra/
    ├── aws/                  # Private S3, Lambda, Secrets Manager, S3 Signer IAM, GitHub OIDC
    └── gcp/                  # Artifact Registry, Firestore, Secret Manager, Cloud Run, Firebase, WIF OIDC
```

---

## How to Deploy & Destroy

### Automated CI/CD (GitHub Actions + OIDC)
- **Pull Request (`main`):** Runs `lambda/rom_processor` & `backend` `pytest`, `frontend` production build, and `terraform fmt -check`, `validate`, `plan` for both `infra/aws` and `infra/gcp` using OIDC.
- **Merge to `main`:** Authenticates via OIDC (`aws-actions/configure-aws-credentials` + `google-github-actions/auth`), applies `infra/aws`, builds and pushes the backend container to GCP Artifact Registry, applies `infra/gcp`, syncs the Cloud Run callback URL to AWS Secrets Manager, and deploys the React build to Firebase Hosting.

### Manual CLI Deployment
```bash
# 1. Provision AWS stack
terraform -chdir=infra/aws init
terraform -chdir=infra/aws apply

# 2. Create Artifact Registry & push backend container
terraform -chdir=infra/gcp init
terraform -chdir=infra/gcp apply -target=google_artifact_registry_repository.arcade
gcloud auth configure-docker europe-west1-docker.pkg.dev --quiet
docker build -t europe-west1-docker.pkg.dev/project-1d672cc6-fad9-4ed4-a0e/cloud-retro-arcade/api:v1 ./backend
docker push europe-west1-docker.pkg.dev/project-1d672cc6-fad9-4ed4-a0e/cloud-retro-arcade/api:v1

# 3. Provision GCP stack (passing AWS outputs via env vars, never committed)
export TF_VAR_aws_s3_access_key_id=$(terraform -chdir=infra/aws output -raw s3_signer_access_key_id)
export TF_VAR_aws_s3_secret_access_key=$(terraform -chdir=infra/aws output -raw s3_signer_secret_access_key)
export TF_VAR_webhook_shared_secret=$(terraform -chdir=infra/aws output -raw webhook_shared_secret)
export TF_VAR_container_image="europe-west1-docker.pkg.dev/project-1d672cc6-fad9-4ed4-a0e/cloud-retro-arcade/api:v1"
terraform -chdir=infra/gcp apply

# 4. Sync Cloud Run callback URL into AWS Secrets Manager
API_URL=$(terraform -chdir=infra/gcp output -raw api_url)
terraform -chdir=infra/aws apply -var="callback_url=$API_URL"

# 5. Build & deploy frontend
cd frontend && npm install && VITE_API_URL=$API_URL npm run build
npx firebase-tools deploy --only hosting --project project-1d672cc6-fad9-4ed4-a0e
```

### Teardown (Zero Ongoing Cost)
```bash
terraform -chdir=infra/gcp destroy
terraform -chdir=infra/aws destroy
```

---

## Cost Estimate & Actual Cost

All services were chosen to scale to zero or stay within Free Tier / Student & Trial Credits (zero NAT gateways, zero Kubernetes clusters, zero always-on VMs):

| Service | Tier / Configuration | Estimated Cost (Demo Period) |
|---|---|---|
| Firebase Hosting | Spark / Free tier static CDN | $0.00 |
| Google Cloud Run | `min_instance_count = 0`, `cpu_idle = true` (Free grant) | $0.00 |
| Cloud Firestore | Always Free tier (1 GB, 50K reads/day) | $0.00 |
| Google Secret Manager | 3 secrets (< 6 free active versions) | $0.00 |
| GCP Artifact Registry | Minimal Docker image (< 0.5 GB free tier) | ~$0.00 - $0.05 |
| AWS S3 + AWS Lambda | Free tier (< 1M requests, MBs of ROMs) | $0.00 |
| AWS Secrets Manager | 1 secret ($0.40/month prorated for demo days) | ~$0.05 - $0.40 |
| **Total** | **Well below the $30 limit** | **< $1.00** |

### Actual Cost Screenshots
Both cloud accounts stayed at **$0.00 / ₺0.00** during development and demo recording, and `terraform destroy` is executed after recording to ensure zero ongoing charges.

#### AWS Billing / Zero-Spend Budget ($0.00 used)
![AWS Actual Cost](docs/aws-actual-cost.png)

#### Google Cloud Billing (₺0.00 total cost)
![GCP Actual Cost](docs/gcp-actual-cost.png)

---

## Contributors

- **Arda Demir** (`ArdaDemirr`) — Full-stack architecture, Terraform IaC (AWS & GCP), GitHub Actions OIDC CI/CD, FastAPI backend, AWS Lambda ROM processor, React 3D circular frontend, and demo presentation.
