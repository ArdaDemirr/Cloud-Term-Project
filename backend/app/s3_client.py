import boto3
from botocore.config import Config

from app.config import Settings


class S3VaultClient:
    def __init__(self, settings: Settings):
        self.bucket = settings.s3_bucket_name
        self._client = boto3.client(
            "s3",
            region_name=settings.aws_region,
            endpoint_url=f"https://s3.{settings.aws_region}.amazonaws.com",
            aws_access_key_id=settings.aws_s3_access_key_id or None,
            aws_secret_access_key=settings.aws_s3_secret_access_key or None,
            config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
        )

    def create_presigned_put(self, key: str, content_type: str = "application/octet-stream", expires_in: int = 900) -> str:
        return self._client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self.bucket,
                "Key": key,
                "ContentType": content_type,
            },
            ExpiresIn=expires_in,
        )

    def create_presigned_get(self, key: str, expires_in: int = 900) -> str:
        return self._client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=expires_in,
        )

    def delete_objects(self, keys: list[str]) -> None:
        if not keys:
            return
        self._client.delete_objects(
            Bucket=self.bucket,
            Delete={"Objects": [{"Key": k} for k in keys], "Quiet": True},
        )
