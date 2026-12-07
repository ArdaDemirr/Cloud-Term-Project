from datetime import datetime, timezone
from typing import Any

from google.cloud import firestore

from app.config import Settings


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class FirestoreGamesStore:
    def __init__(self, settings: Settings):
        self._db = firestore.Client(project=settings.gcp_project_id)

    def _games_col(self, user_id: str):
        return self._db.collection("users").document(user_id).collection("games")

    def list_games(self, user_id: str) -> list[dict[str, Any]]:
        docs = self._games_col(user_id).order_by(
            "created_at", direction=firestore.Query.DESCENDING
        ).stream()
        return [d.to_dict() for d in docs]

    def get_game(self, user_id: str, game_id: str) -> dict[str, Any] | None:
        snap = self._games_col(user_id).document(game_id).get()
        return snap.to_dict() if snap.exists else None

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
        self._games_col(user_id).document(game_id).set(record)
        return record

    def update_game(self, user_id: str, game_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        doc_ref = self._games_col(user_id).document(game_id)
        snap = doc_ref.get()
        if not snap.exists:
            return None
        updates["updated_at"] = _utc_now_iso()
        doc_ref.update(updates)
        return doc_ref.get().to_dict()

    def delete_game(self, user_id: str, game_id: str) -> bool:
        doc_ref = self._games_col(user_id).document(game_id)
        snap = doc_ref.get()
        if not snap.exists:
            return False
        doc_ref.delete()
        return True
