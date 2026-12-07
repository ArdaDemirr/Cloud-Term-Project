import hashlib
import hmac
import json
import os
import urllib.parse
import urllib.request
from pathlib import PurePosixPath
from typing import Any

import boto3

EXTENSION_PLATFORM_MAP = {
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

_s3_client = None
_secrets_client = None


def get_s3_client():
    global _s3_client
    if _s3_client is None:
        _s3_client = boto3.client("s3")
    return _s3_client


def get_secrets_client():
    global _secrets_client
    if _secrets_client is None:
        _secrets_client = boto3.client("secretsmanager")
    return _secrets_client


def detect_platform(filename: str) -> str:
    ext = PurePosixPath(filename).suffix.lower()
    return EXTENSION_PLATFORM_MAP.get(ext, "UNKNOWN")


def parse_rom_header(data: bytes, platform: str) -> dict[str, Any]:
    """Extract lightweight platform-specific metadata from ROM header bytes."""
    info: dict[str, Any] = {"valid_header": False}

    if platform == "NES":
        if len(data) >= 16 and data[:4] == b"NES\x1a":
            prg_banks = data[4]
            chr_banks = data[5]
            flags6 = data[6]
            flags7 = data[7]
            mapper = (flags7 & 0xF0) | (flags6 >> 4)
            info = {
                "valid_header": True,
                "format": "iNES",
                "prg_rom_kb": prg_banks * 16,
                "chr_rom_kb": chr_banks * 8,
                "mapper": mapper,
                "mirroring": "vertical" if (flags6 & 0x01) else "horizontal",
            }
        return info

    if platform == "SNES":
        # Check LoROM (0x7FC0) and HiROM (0xFFC0), accounting for optional 512-byte SMC header
        offset_shift = 512 if (len(data) % 1024 == 512) else 0
        for base in (0x7FC0 + offset_shift, 0xFFC0 + offset_shift):
            if len(data) >= base + 32:
                title_raw = data[base : base + 21]
                printable = "".join(chr(b) for b in title_raw if 32 <= b <= 126).strip()
                if printable:
                    info = {
                        "valid_header": True,
                        "format": "SNES",
                        "internal_title": printable,
                        "has_copier_header": offset_shift == 512,
                    }
                    break
        return info

    if platform == "N64":
        if len(data) >= 64:
            magic = data[:4]
            endian = None
            raw_title = data[0x20:0x34]
            if magic == b"\x80\x37\x12\x40":
                endian = "z64 (big-endian)"
            elif magic == b"\x37\x80\x40\x12":
                endian = "v64 (byte-swapped)"
                swapped = bytearray(raw_title)
                swapped[0::2], swapped[1::2] = raw_title[1::2], raw_title[0::2]
                raw_title = bytes(swapped)
            elif magic == b"\x40\x12\x37\x80":
                endian = "n64 (little-endian)"
            if endian:
                title = raw_title.decode("ascii", errors="ignore").strip("\x00 ").strip()
                info = {
                    "valid_header": True,
                    "format": endian,
                    "internal_title": title or "N64 ROM",
                }
        return info

    if platform == "ATARI2600":
        valid_sizes = {2048, 4096, 8192, 16384, 32768, 65536}
        info = {
            "valid_header": len(data) in valid_sizes,
            "format": "Atari 2600 Cartridge",
            "rom_kb": round(len(data) / 1024, 2),
        }
        return info

    if platform == "GAMEBOY":
        if len(data) >= 0x150:
            title = data[0x134:0x143].decode("ascii", errors="ignore").strip("\x00 ").strip()
            info = {
                "valid_header": True,
                "format": "Game Boy",
                "internal_title": title or "GB ROM",
            }
        return info

    return info


def compute_hmac_signature(payload_bytes: bytes, secret: str) -> str:
    digest = hmac.new(secret.encode("utf-8"), payload_bytes, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def parse_s3_key(key: str) -> tuple[str, str, str]:
    """Expected key format: roms/{user_id}/{game_id}/{filename}."""
    parts = PurePosixPath(key).parts
    if len(parts) < 4 or parts[0] != "roms":
        raise ValueError(f"Unexpected S3 key format: {key}")
    user_id = parts[1]
    game_id = parts[2]
    filename = "/".join(parts[3:])
    return user_id, game_id, filename


def get_callback_config(secret_arn: str) -> dict[str, str]:
    resp = get_secrets_client().get_secret_value(SecretId=secret_arn)
    raw = resp.get("SecretString", "{}")
    return json.loads(raw)


def send_callback(callback_url: str, webhook_secret: str, payload: dict[str, Any]) -> int:
    url = callback_url.rstrip("/") + "/api/internal/rom-processed"
    body = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    signature = compute_hmac_signature(body, webhook_secret)
    req = urllib.request.Request(
        url=url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Webhook-Signature": signature,
        },
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.status


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    secret_arn = os.environ.get("SECRET_ARN", "")
    s3 = get_s3_client()
    results = []

    for record in event.get("Records", []):
        bucket = record["s3"]["bucket"]["name"]
        raw_key = record["s3"]["object"]["key"]
        key = urllib.parse.unquote_plus(raw_key)

        user_id, game_id, filename = parse_s3_key(key)
        obj = s3.get_object(Bucket=bucket, Key=key)
        data = obj["Body"].read()

        sha256 = hashlib.sha256(data).hexdigest()
        size_bytes = len(data)
        platform = detect_platform(filename)
        header_info = parse_rom_header(data, platform)

        payload = {
            "user_id": user_id,
            "game_id": game_id,
            "s3_key": key,
            "filename": filename,
            "platform": platform,
            "size_bytes": size_bytes,
            "sha256": sha256,
            "header_info": header_info,
        }

        callback_status = None
        if secret_arn:
            cfg = get_callback_config(secret_arn)
            callback_url = (cfg.get("callback_url") or "").strip()
            webhook_secret = cfg.get("webhook_secret") or ""
            if callback_url and webhook_secret:
                callback_status = send_callback(callback_url, webhook_secret, payload)

        results.append(
            {
                "game_id": game_id,
                "platform": platform,
                "sha256": sha256,
                "callback_status": callback_status,
            }
        )

    return {"processed": len(results), "results": results}
