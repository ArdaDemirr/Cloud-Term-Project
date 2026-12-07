import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    entra_client_id: str
    aws_region: str
    s3_bucket_name: str
    gcp_project_id: str
    allowed_origins: list[str]
    aws_s3_access_key_id: str
    aws_s3_secret_access_key: str
    webhook_shared_secret: str


def get_settings() -> Settings:
    raw_origins = os.environ.get(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,https://project-1d672cc6-fad9-4ed4-a0e.web.app,https://project-1d672cc6-fad9-4ed4-a0e.firebaseapp.com",
    )
    origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
    return Settings(
        entra_client_id=os.environ.get(
            "ENTRA_CLIENT_ID", "40d2a777-1f91-4ec9-b4df-432468496662"
        ),
        aws_region=os.environ.get("AWS_REGION", "eu-central-1"),
        s3_bucket_name=os.environ.get("S3_BUCKET_NAME", ""),
        gcp_project_id=os.environ.get(
            "GCP_PROJECT_ID", "project-1d672cc6-fad9-4ed4-a0e"
        ),
        allowed_origins=origins,
        aws_s3_access_key_id=os.environ.get("AWS_S3_ACCESS_KEY_ID", ""),
        aws_s3_secret_access_key=os.environ.get("AWS_S3_SECRET_ACCESS_KEY", ""),
        webhook_shared_secret=os.environ.get("WEBHOOK_SHARED_SECRET", ""),
    )
