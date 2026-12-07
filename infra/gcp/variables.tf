variable "project_id" {
  description = "GCP Project ID"
  type        = string
  default     = "project-1d672cc6-fad9-4ed4-a0e"
}

variable "project_number" {
  description = "GCP Project Number"
  type        = string
  default     = "320457629238"
}

variable "region" {
  description = "GCP Region for Cloud Run and Artifact Registry"
  type        = string
  default     = "europe-west1"
}

variable "github_repo" {
  description = "GitHub repository allowed for Workload Identity Federation (owner/repo)"
  type        = string
  default     = "ArdaDemirr/Cloud-Term-Project"
}

variable "entra_client_id" {
  description = "Microsoft Entra ID Application (client) ID"
  type        = string
  default     = "40d2a777-1f91-4ec9-b4df-432468496662"
}

variable "aws_region" {
  description = "AWS region hosting the private S3 vault"
  type        = string
  default     = "eu-central-1"
}

variable "s3_bucket_name" {
  description = "Private AWS S3 bucket name for ROMs and save states"
  type        = string
  default     = "cloud-retro-arcade-vault-685527429900"
}

variable "container_image" {
  description = "Cloud Run backend container image URI"
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "aws_s3_access_key_id" {
  description = "Least-privilege AWS IAM Access Key ID stored in Google Secret Manager"
  type        = string
  sensitive   = true
  default     = ""
}

variable "aws_s3_secret_access_key" {
  description = "Least-privilege AWS IAM Secret Access Key stored in Google Secret Manager"
  type        = string
  sensitive   = true
  default     = ""
}

variable "webhook_shared_secret" {
  description = "Shared HMAC secret between AWS Lambda and GCP Cloud Run stored in Google Secret Manager"
  type        = string
  sensitive   = true
  default     = ""
}
