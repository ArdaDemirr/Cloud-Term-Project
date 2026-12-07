from functools import lru_cache
from typing import Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

from app.config import Settings, get_settings

JWKS_URL = "https://login.microsoftonline.com/common/discovery/v2.0/keys"
bearer_scheme = HTTPBearer(auto_error=False)


@lru_cache(maxsize=1)
def _get_jwk_client() -> PyJWKClient:
    return PyJWKClient(JWKS_URL, cache_keys=True)


def verify_entra_token(token: str, settings: Settings) -> dict[str, Any]:
    client_id = settings.entra_client_id
    valid_audiences = [client_id, f"api://{client_id}"]

    try:
        signing_key = _get_jwk_client().get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=valid_audiences,
            options={"verify_iss": False, "require": ["exp", "sub"]},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid Microsoft Entra token: {exc}",
        ) from exc

    issuer = claims.get("iss", "")
    if not (
        issuer.startswith("https://login.microsoftonline.com/")
        or issuer.startswith("https://sts.windows.net/")
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token issuer",
        )

    user_id = claims.get("oid") or claims.get("sub")
    return {
        "user_id": user_id,
        "name": claims.get("name") or claims.get("preferred_username") or "Arcade Player",
        "email": claims.get("preferred_username") or claims.get("email") or "",
    }


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer token",
        )
    return verify_entra_token(credentials.credentials, settings)
