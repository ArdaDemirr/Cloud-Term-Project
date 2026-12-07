import hashlib
import hmac
import json
from typing import Any

from fastapi.testclient import TestClient

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.main import app, get_s3, get_store


class FakeStore:
    def __init__(self):
        self.db: dict[tuple[str, str], dict[str, Any]] = {}

    def list_games(self, user_id: str):
        return [v for (u, _), v in self.db.items() if u == user_id]

    def get_game(self, user_id: str, game_id: str):
        return self.db.get((user_id, game_id))

    def create_game(self, user_id: str, game_id: str, data: dict[str, Any]):
        record = {
            "game_id": game_id,
            "user_id": user_id,
            "play_time_seconds": 0,
            "high_score": 0,
            "recent_scores": [],
            "has_save_state": False,
            **data,
        }
        self.db[(user_id, game_id)] = record
        return record

    def update_game(self, user_id: str, game_id: str, updates: dict[str, Any]):
        key = (user_id, game_id)
        if key not in self.db:
            return None
        self.db[key].update(updates)
        return self.db[key]

    def delete_game(self, user_id: str, game_id: str):
        return self.db.pop((user_id, game_id), None) is not None


class FakeS3:
    def __init__(self):
        self.deleted: list[str] = []

    def create_presigned_put(self, key: str, content_type: str = "application/octet-stream"):
        return f"https://s3.example.com/put/{key}"

    def create_presigned_get(self, key: str):
        return f"https://s3.example.com/get/{key}"

    def delete_objects(self, keys: list[str]):
        self.deleted.extend(keys)


def _test_settings():
    return Settings(
        entra_client_id="client-id",
        aws_region="eu-central-1",
        s3_bucket_name="vault-bucket",
        gcp_project_id="proj-1",
        allowed_origins=["http://localhost:5173"],
        aws_s3_access_key_id="ak",
        aws_s3_secret_access_key="sk",
        webhook_shared_secret="test-webhook-secret",
    )


def test_health():
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_auth_required_without_bearer():
    app.dependency_overrides.clear()
    client = TestClient(app)
    resp = client.get("/api/games")
    assert resp.status_code == 401


def test_upload_webhook_and_session_flow():
    fake_store = FakeStore()
    fake_s3 = FakeS3()
    app.dependency_overrides[get_current_user] = lambda: {
        "user_id": "user-1",
        "name": "Arda",
        "email": "arda@example.com",
    }
    app.dependency_overrides[get_store] = lambda: fake_store
    app.dependency_overrides[get_s3] = lambda: fake_s3
    app.dependency_overrides[get_settings] = _test_settings

    client = TestClient(app)

    # 1. Create upload URL
    resp = client.post(
        "/api/games/upload-url",
        json={"title": "Tetris", "filename": "Tetris (U).nes"},
    )
    assert resp.status_code == 201
    game = resp.json()["game"]
    assert game["status"] == "PROCESSING"
    assert game["platform"] == "NES"
    assert "https://s3.example.com/put/roms/user-1/" in resp.json()["upload_url"]

    # 2. Invalid webhook signature rejected
    payload = {
        "user_id": "user-1",
        "game_id": game["game_id"],
        "s3_key": game["s3_key"],
        "filename": game["filename"],
        "platform": "NES",
        "size_bytes": 49168,
        "sha256": "abc123",
        "header_info": {"valid_header": True, "mapper": 1},
    }
    raw = json.dumps(payload).encode("utf-8")
    bad = client.post(
        "/api/internal/rom-processed",
        content=raw,
        headers={"X-Webhook-Signature": "sha256=deadbeef"},
    )
    assert bad.status_code == 401

    # 3. Valid webhook signature marks READY
    sig = "sha256=" + hmac.new(b"test-webhook-secret", raw, hashlib.sha256).hexdigest()
    ok = client.post(
        "/api/internal/rom-processed",
        content=raw,
        headers={"X-Webhook-Signature": sig},
    )
    assert ok.status_code == 200
    assert ok.json()["status"] == "READY"

    # 4. Update session play time & score
    sess = client.patch(
        f"/api/games/{game['game_id']}/session",
        json={"play_time_delta_seconds": 120, "score": 4500, "note": "PB"},
    )
    assert sess.status_code == 200
    updated = sess.json()["game"]
    assert updated["play_time_seconds"] == 120
    assert updated["high_score"] == 4500

    app.dependency_overrides.clear()
