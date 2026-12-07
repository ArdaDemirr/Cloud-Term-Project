# ---------------------------------------------------------
# Artifact Registry (Backend Container Images)
# ---------------------------------------------------------
resource "google_artifact_registry_repository" "arcade" {
  location      = var.region
  repository_id = "cloud-retro-arcade"
  description   = "Container images for Cloud Retro Arcade FastAPI backend"
  format        = "DOCKER"

  cleanup_policies {
    id     = "keep-recent"
    action = "KEEP"
    most_recent_versions {
      keep_count = 2
    }
  }
}

# ---------------------------------------------------------
# Cloud Firestore (Free Tier Native Database)
# ---------------------------------------------------------
resource "google_firestore_database" "default" {
  project                           = var.project_id
  name                              = "(default)"
  location_id                       = "eur3"
  type                              = "FIRESTORE_NATIVE"
  concurrency_mode                  = "OPTIMISTIC"
  app_engine_integration_mode       = "DISABLED"
  point_in_time_recovery_enablement = "POINT_IN_TIME_RECOVERY_DISABLED"
  delete_protection_state           = "DELETE_PROTECTION_DISABLED"
  deletion_policy                   = "DELETE"
}

# ---------------------------------------------------------
# Google Secret Manager (Cross-Cloud AWS Keys & HMAC Secret)
# ---------------------------------------------------------
locals {
  secrets = {
    "aws-s3-access-key-id"     = var.aws_s3_access_key_id != "" ? var.aws_s3_access_key_id : "unset"
    "aws-s3-secret-access-key" = var.aws_s3_secret_access_key != "" ? var.aws_s3_secret_access_key : "unset"
    "webhook-shared-secret"    = var.webhook_shared_secret != "" ? var.webhook_shared_secret : "unset"
  }
}

resource "google_secret_manager_secret" "app_secrets" {
  for_each  = local.secrets
  secret_id = each.key

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "app_secret_versions" {
  for_each    = local.secrets
  secret      = google_secret_manager_secret.app_secrets[each.key].id
  secret_data = each.value
}

# ---------------------------------------------------------
# Cloud Run Service Account & Least-Privilege IAM
# ---------------------------------------------------------
resource "google_service_account" "api_sa" {
  account_id   = "cloud-retro-arcade-api-sa"
  display_name = "Cloud Retro Arcade API Service Account"
}

resource "google_project_iam_member" "api_firestore" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = "serviceAccount:${google_service_account.api_sa.email}"
}

resource "google_secret_manager_secret_iam_member" "api_secret_access" {
  for_each  = local.secrets
  secret_id = google_secret_manager_secret.app_secrets[each.key].secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api_sa.email}"
}

# ---------------------------------------------------------
# Google Cloud Run (Scale-to-Zero Backend API)
# ---------------------------------------------------------
resource "google_cloud_run_v2_service" "api" {
  name                = "cloud-retro-arcade-api"
  location            = var.region
  deletion_protection = false

  template {
    service_account = google_service_account.api_sa.email

    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }

    containers {
      image = var.container_image

      resources {
        cpu_idle = true
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }

      env {
        name  = "ENTRA_CLIENT_ID"
        value = var.entra_client_id
      }
      env {
        name  = "AWS_REGION"
        value = var.aws_region
      }
      env {
        name  = "S3_BUCKET_NAME"
        value = var.s3_bucket_name
      }
      env {
        name  = "GCP_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "ALLOWED_ORIGINS"
        value = "http://localhost:5173,https://${var.project_id}.web.app,https://${var.project_id}.firebaseapp.com"
      }
      env {
        name = "AWS_S3_ACCESS_KEY_ID"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.app_secrets["aws-s3-access-key-id"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "AWS_S3_SECRET_ACCESS_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.app_secrets["aws-s3-secret-access-key"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "WEBHOOK_SHARED_SECRET"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.app_secrets["webhook-shared-secret"].secret_id
            version = "latest"
          }
        }
      }
    }
  }

  depends_on = [
    google_secret_manager_secret_version.app_secret_versions,
    google_secret_manager_secret_iam_member.api_secret_access,
  ]
}

# Public HTTPS invocation; FastAPI enforces Microsoft Entra JWT & HMAC signatures
resource "google_cloud_run_v2_service_iam_member" "public_invoker" {
  name     = google_cloud_run_v2_service.api.name
  location = google_cloud_run_v2_service.api.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# ---------------------------------------------------------
# Firebase Hosting (Static Web Frontend)
# ---------------------------------------------------------
resource "google_firebase_project" "default" {
  provider = google-beta
  project  = var.project_id
}

resource "google_firebase_hosting_site" "default" {
  provider = google-beta
  project  = var.project_id
  site_id  = var.project_id

  depends_on = [google_firebase_project.default]
}

# ---------------------------------------------------------
# Workload Identity Federation (GitHub Actions OIDC)
# ---------------------------------------------------------
resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github-actions-pool"
  display_name              = "GitHub Actions Pool"
  description               = "OIDC identity pool for GitHub Actions CI/CD"
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-provider"
  display_name                       = "GitHub Actions Provider"

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.actor"      = "assertion.actor"
    "attribute.repository" = "assertion.repository"
  }

  attribute_condition = "assertion.repository == '${var.github_repo}'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "github_actions" {
  account_id   = "github-actions-deployer"
  display_name = "GitHub Actions CI/CD Deployer"
}

resource "google_service_account_iam_member" "github_wif_binding" {
  service_account_id = google_service_account.github_actions.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repo}"
}

locals {
  deployer_roles = [
    "roles/editor",
    "roles/secretmanager.admin",
    "roles/resourcemanager.projectIamAdmin",
    "roles/iam.workloadIdentityPoolAdmin",
    "roles/firebasehosting.admin",
    "roles/run.admin",
  ]
}

resource "google_project_iam_member" "github_deployer_roles" {
  for_each = toset(local.deployer_roles)
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.github_actions.email}"
}
