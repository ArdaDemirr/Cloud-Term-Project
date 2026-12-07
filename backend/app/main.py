import hashlib
import hmac
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import PurePosixPath
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.config import Settings, get_settings
from app.firestore_client import FirestoreGamesStore
from app.s3_client import S3VaultClient

LOCAL_DEV_MODE = os.environ.get("LOCAL_DEV_MODE", "").lower() == "true"

ALLOWED_EXTENSIONS = {
    ".nes": "NES",
    ".smc": "SNES",
    ".sfc": "SNES",
    ".z64": "N64",
    ".n64": "N64",
    ".v64": "N64",
    ".a26": "ATARI2600",
    ".gb": "GAMEBOY",
    ".gbc": "GAMEBOY",
    ".gba": "GAMEBOY",
}

settings = get_settings()
app = FastAPI(title="Cloud Retro Arcade API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


_local_store = None
_local_vault = None


def get_store(cfg: Settings = Depends(get_settings)):
    if LOCAL_DEV_MODE:
        global _local_store
        if _local_store is None:
            from app.local_dev import LocalGamesStore

            _local_store = LocalGamesStore()
        return _local_store
    return FirestoreGamesStore(cfg)


def get_s3(cfg: Settings = Depends(get_settings)):
    if LOCAL_DEV_MODE:
        global _local_vault
        if _local_vault is None:
            from app.local_dev import LocalVaultClient

            _local_vault = LocalVaultClient()
        return _local_vault
    return S3VaultClient(cfg)


def _sanitize_filename(filename: str) -> str:
    base = PurePosixPath(filename.replace("\\", "/")).name
    cleaned = re.sub(r"[^A-Za-z0-9._() \-]", "_", base).strip()
    return cleaned or "rom.bin"


class UploadUrlRequest(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    filename: str = Field(min_length=1, max_length=160)
    platform: str | None = Field(default=None, max_length=24)


class SessionUpdateRequest(BaseModel):
    play_time_delta_seconds: int = Field(default=0, ge=0, le=86400)
    score: int | None = Field(default=None, ge=0)
    note: str | None = Field(default=None, max_length=120)


class RomProcessedWebhook(BaseModel):
    user_id: str
    game_id: str
    s3_key: str
    filename: str
    platform: str
    size_bytes: int
    sha256: str
    header_info: dict[str, Any] = Field(default_factory=dict)


@app.get("/health")
def health():
    return {"status": "ok", "service": "cloud-retro-arcade-api"}


@app.get("/api/me")
def get_me(user: dict[str, Any] = Depends(get_current_user)):
    return user


@app.get("/api/games")
def list_games(
    user: dict[str, Any] = Depends(get_current_user),
    store: FirestoreGamesStore = Depends(get_store),
):
    return {"games": store.list_games(user["user_id"])}


@app.post("/api/games/upload-url", status_code=status.HTTP_201_CREATED)
def create_upload_url(
    body: UploadUrlRequest,
    user: dict[str, Any] = Depends(get_current_user),
    store: FirestoreGamesStore = Depends(get_store),
    s3: S3VaultClient = Depends(get_s3),
):
    safe_name = _sanitize_filename(body.filename)
    ext = PurePosixPath(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported ROM extension '{ext}'. Allowed: {sorted(ALLOWED_EXTENSIONS.keys())}",
        )

    detected_platform = body.platform or ALLOWED_EXTENSIONS[ext]
    game_id = uuid.uuid4().hex[:12]
    s3_key = f"roms/{user['user_id']}/{game_id}/{safe_name}"

    game = store.create_game(
        user["user_id"],
        game_id,
        {
            "title": body.title.strip(),
            "filename": safe_name,
            "platform": detected_platform,
            "s3_key": s3_key,
            "save_state_key": f"saves/{user['user_id']}/{game_id}/latest.state",
            "status": "PROCESSING",
            "sha256": None,
            "size_bytes": None,
            "header_info": {},
        },
    )
    upload_url = s3.create_presigned_put(s3_key, content_type="application/octet-stream")
    return {"game": game, "upload_url": upload_url}


@app.get("/api/games/{game_id}/play-url")
def get_play_url(
    game_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    store: FirestoreGamesStore = Depends(get_store),
    s3: S3VaultClient = Depends(get_s3),
):
    game = store.get_game(user["user_id"], game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")

    rom_url = s3.create_presigned_get(game["s3_key"])
    save_state_url = None
    if game.get("has_save_state") and game.get("save_state_key"):
        save_state_url = s3.create_presigned_get(game["save_state_key"])

    return {"game": game, "rom_url": rom_url, "save_state_url": save_state_url}


@app.post("/api/games/{game_id}/save-state-url")
def create_save_state_url(
    game_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    store: FirestoreGamesStore = Depends(get_store),
    s3: S3VaultClient = Depends(get_s3),
):
    game = store.get_game(user["user_id"], game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")

    save_key = game.get("save_state_key") or f"saves/{user['user_id']}/{game_id}/latest.state"
    upload_url = s3.create_presigned_put(save_key, content_type="application/octet-stream")
    now_iso = datetime.now(timezone.utc).isoformat()
    updated = store.update_game(
        user["user_id"],
        game_id,
        {
            "save_state_key": save_key,
            "has_save_state": True,
            "save_state_updated_at": now_iso,
        },
    )
    return {"upload_url": upload_url, "game": updated}


@app.patch("/api/games/{game_id}/session")
def update_session(
    game_id: str,
    body: SessionUpdateRequest,
    user: dict[str, Any] = Depends(get_current_user),
    store: FirestoreGamesStore = Depends(get_store),
):
    game = store.get_game(user["user_id"], game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")

    now_iso = datetime.now(timezone.utc).isoformat()
    new_play_time = int(game.get("play_time_seconds", 0)) + body.play_time_delta_seconds
    updates: dict[str, Any] = {
        "play_time_seconds": new_play_time,
        "last_played_at": now_iso,
    }

    if body.score is not None:
        current_high = int(game.get("high_score", 0))
        if body.score > current_high:
            updates["high_score"] = body.score
        recent = list(game.get("recent_scores", []))
        recent.insert(
            0,
            {
                "score": body.score,
                "note": body.note or "",
                "recorded_at": now_iso,
            },
        )
        updates["recent_scores"] = recent[:10]

    updated = store.update_game(user["user_id"], game_id, updates)
    return {"game": updated}


@app.delete("/api/games/{game_id}")
def delete_game(
    game_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    store: FirestoreGamesStore = Depends(get_store),
    s3: S3VaultClient = Depends(get_s3),
):
    game = store.get_game(user["user_id"], game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")

    keys_to_delete = [game["s3_key"]]
    if game.get("has_save_state") and game.get("save_state_key"):
        keys_to_delete.append(game["save_state_key"])
    s3.delete_objects(keys_to_delete)
    store.delete_game(user["user_id"], game_id)
    return {"deleted": True, "game_id": game_id}


@app.post("/api/internal/rom-processed")
async def rom_processed_webhook(
    request: Request,
    x_webhook_signature: str | None = Header(default=None),
    cfg: Settings = Depends(get_settings),
    store: FirestoreGamesStore = Depends(get_store),
):
    if not cfg.webhook_shared_secret:
        raise HTTPException(status_code=500, detail="Webhook secret not configured")
    if not x_webhook_signature or not x_webhook_signature.startswith("sha256="):
        raise HTTPException(status_code=401, detail="Missing webhook signature")

    raw_body = await request.body()
    expected = "sha256=" + hmac.new(
        cfg.webhook_shared_secret.encode("utf-8"), raw_body, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(x_webhook_signature, expected):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    payload = RomProcessedWebhook.model_validate_json(raw_body)
    updated = store.update_game(
        payload.user_id,
        payload.game_id,
        {
            "status": "READY",
            "platform": payload.platform,
            "size_bytes": payload.size_bytes,
            "sha256": payload.sha256,
            "header_info": payload.header_info,
        },
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Target game record not found")

    return {"ok": True, "game_id": payload.game_id, "status": "READY"}


if LOCAL_DEV_MODE:

    @app.put("/api/local-storage/{file_path:path}")
    async def local_storage_put(file_path: str, request: Request):
        from app.local_dev import process_local_rom_bytes

        data = await request.body()
        vault = get_s3()
        vault.write_bytes(file_path, data)

        parts = PurePosixPath(file_path).parts
        if len(parts) >= 4 and parts[0] == "roms":
            user_id, game_id = parts[1], parts[2]
            filename = "/".join(parts[3:])
            meta = process_local_rom_bytes(filename, data)
            get_store().update_game(
                user_id,
                game_id,
                {
                    "status": "READY",
                    **meta,
                },
            )
        return Response(status_code=200)

    @app.get("/api/local-storage/{file_path:path}")
    def local_storage_get(file_path: str):
        data = get_s3().read_bytes(file_path)
        if data is None:
            raise HTTPException(status_code=404, detail="Object not found")
        return Response(content=data, media_type="application/octet-stream")

    @app.head("/api/local-storage/{file_path:path}")
    def local_storage_head(file_path: str):
        data = get_s3().read_bytes(file_path)
        if data is None:
            raise HTTPException(status_code=404, detail="Object not found")
        return Response(
            status_code=200,
            headers={
                "Content-Type": "application/octet-stream",
                "Content-Length": str(len(data)),
            },
        )
