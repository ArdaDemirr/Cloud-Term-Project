terraform {
  required_version = ">= 1.10.0"

  backend "gcs" {
    bucket = "tfstate-cloud-retro-arcade-320457629238"
    prefix = "gcp/terraform.tfstate"
  }

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.14"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 6.14"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

provider "google-beta" {
  project = var.project_id
  region  = var.region
}
