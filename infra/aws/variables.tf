variable "aws_region" {
  description = "AWS region for S3 vault, Lambda, and Secrets Manager"
  type        = string
  default     = "eu-central-1"
}

variable "vault_bucket_name" {
  description = "Globally unique private S3 bucket name for ROMs and cloud save states"
  type        = string
  default     = "cloud-retro-arcade-vault-685527429900"
}

variable "github_repo" {
  description = "GitHub repository allowed to assume the OIDC deploy role (owner/repo)"
  type        = string
  default     = "ArdaDemirr/Cloud-Term-Project"
}

variable "callback_url" {
  description = "GCP Cloud Run API base URL for Lambda callbacks"
  type        = string
  default     = ""
}

variable "allowed_origins" {
  description = "CORS origins allowed to upload/download directly via S3 presigned URLs"
  type        = list(string)
  default = [
    "http://localhost:5173",
    "https://project-1d672cc6-fad9-4ed4-a0e.web.app",
    "https://project-1d672cc6-fad9-4ed4-a0e.firebaseapp.com"
  ]
}
