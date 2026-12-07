import hashlib
import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from threading import Lock
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / ".local_dev_data"
DB_PATH = DATA_DIR / "db.json"
FILES_DIR = DATA_DIR / "files"

_LAMBDA_HANDLER_PATH = (
    Path(__file__).resolve().parent.parent.parent / "lambda" / "rom_processor" / "handler.py"
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_lambda_helpers():
    if not _LAMBDA_HANDLER_PATH.exists():
        return None
    spec = importlib.util.spec_from_file_location("local_rom_handler", _LAMBDA_HANDLER_PATH)
    if spec is None or spec.loader is None:
        return None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def process_local_rom_bytes(filename: str, data: bytes) -> dict[str, Any]:
    sha256 = hashlib.sha256(data).hexdigest()
    size_bytes = len(data)
    ext = PurePosixPath(filename).suffix.lower()

    fallback_map = {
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

    mod = _load_lambda_helpers()
    if mod is not None:
        platform = mod.detect_platform(filename)
        header_info = mod.parse_rom_header(data, platform)
    else:
        platform = fallback_map.get(ext, "UNKNOWN")
        header_info = {"valid_header": True, "format": platform}

    return {
        "platform": platform,
        "size_bytes": size_bytes,
        "sha256": sha256,
        "header_info": header_info,
    }


class LocalGamesStore:
    def __init__(self) -> None:
        self._lock = Lock()
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        if not DB_PATH.exists():
            DB_PATH.write_text("{}", encoding="utf-8")

    def _read(self) -> dict[str, dict[str, dict[str, Any]]]:
        try:
            return json.loads(DB_PATH.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {}

    def _write(self, data: dict[str, dict[str, dict[str, Any]]]) -> None:
        DB_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def list_games(self, user_id: str) -> list[dict[str, Any]]:
        with self._lock:
            db = self._read()
            items = list(db.get(user_id, {}).values())
            items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
            return items

    def get_game(self, user_id: str, game_id: str) -> dict[str, Any] | None:
        with self._lock:
            db = self._read()
            return db.get(user_id, {}).get(game_id)

    def create_game(self, user_id: str, game_id: str, data: dict[str, Any]) -> dict[str, Any]:
        now = _utc_now_iso()
        record = {
            "game_id": game_id,
            "user_id": user_id,
            "created_at": now,
            "updated_at": now,
            "play_time_seconds": 0,
            "high_score": 0,
            "recent_scores": [],
            "has_save_state": False,
            "save_state_updated_at": None,
            "last_played_at": None,
            **data,
        }
        with self._lock:
            db = self._read()
            db.setdefault(user_id, {})[game_id] = record
            self._write(db)
        return record

    def update_game(self, user_id: str, game_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        with self._lock:
            db = self._read()
            user_games = db.get(user_id, {})
            if game_id not in user_games:
                return None
            updates["updated_at"] = _utc_now_iso()
            user_games[game_id].update(updates)
            self._write(db)
            return user_games[game_id]

    def delete_game(self, user_id: str, game_id: str) -> bool:
        with self._lock:
            db = self._read()
            user_games = db.get(user_id, {})
            if game_id not in user_games:
                return False
            del user_games[game_id]
            self._write(db)
            return True


class LocalVaultClient:
    def __init__(self, base_url: str = "http://localhost:8080") -> None:
        self.base_url = base_url.rstrip("/")
        FILES_DIR.mkdir(parents=True, exist_ok=True)

    def _safe_path(self, key: str) -> Path:
        clean = key.lstrip("/")
        target = (FILES_DIR / clean).resolve()
        if not str(target).startswith(str(FILES_DIR.resolve())):
            raise ValueError("Invalid storage key")
        return target

    def create_presigned_put(
        self, key: str, content_type: str = "application/octet-stream", expires_in: int = 900
    ) -> str:
        return f"{self.base_url}/api/local-storage/{key}"

    def create_presigned_get(self, key: str, expires_in: int = 900) -> str:
        return f"{self.base_url}/api/local-storage/{key}"

    def write_bytes(self, key: str, data: bytes) -> None:
        target = self._safe_path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def read_bytes(self, key: str) -> bytes | None:
        target = self._safe_path(key)
        if not target.exists():
            return None
        return target.read_bytes()

    def delete_objects(self, keys: list[str]) -> None:
        for key in keys:
            target = self._safe_path(key)
            if target.exists():
                target.unlink()
