output "api_url" {
  value = google_cloud_run_v2_service.api.uri
}

output "artifact_registry_url" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.arcade.repository_id}"
}

output "firebase_hosting_url" {
  value = "https://${google_firebase_hosting_site.default.site_id}.web.app"
}

output "workload_identity_provider" {
  value = google_iam_workload_identity_pool_provider.github.name
}

output "github_actions_service_account" {
  value = google_service_account.github_actions.email
}
