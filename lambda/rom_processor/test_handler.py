import hashlib
import hmac
import io
import json
from unittest.mock import MagicMock, patch

from handler import (
    compute_hmac_signature,
    detect_platform,
    lambda_handler,
    parse_rom_header,
    parse_s3_key,
)


def test_detect_platform():
    assert detect_platform("Super Mario Bros (E).nes") == "NES"
    assert detect_platform("Super Mario World.smc") == "SNES"
    assert detect_platform("Bomberman4.sfc") == "SNES"
    assert detect_platform("Mario Kart 64.z64") == "N64"
    assert detect_platform("Dig Dug.a26") == "ATARI2600"
    assert detect_platform("readme.txt") == "UNKNOWN"


def test_parse_nes_ines_header():
    # iNES header: NES\x1a, 2 PRG banks (32KB), 1 CHR bank (8KB), flags6=0x11 (mapper 1, vertical)
    header = b"NES\x1a" + bytes([2, 1, 0x11, 0x00]) + b"\x00" * 8 + b"\xff" * 64
    info = parse_rom_header(header, "NES")
    assert info["valid_header"] is True
    assert info["format"] == "iNES"
    assert info["prg_rom_kb"] == 32
    assert info["chr_rom_kb"] == 8
    assert info["mapper"] == 1
    assert info["mirroring"] == "vertical"


def test_parse_n64_z64_header():
    rom = bytearray(64)
    rom[0:4] = b"\x80\x37\x12\x40"
    rom[0x20:0x2D] = b"MARIOKART64  "
    info = parse_rom_header(bytes(rom), "N64")
    assert info["valid_header"] is True
    assert info["format"] == "z64 (big-endian)"
    assert info["internal_title"] == "MARIOKART64"


def test_parse_atari_header():
    info = parse_rom_header(b"\x00" * 16384, "ATARI2600")
    assert info["valid_header"] is True
    assert info["rom_kb"] == 16.0


def test_parse_s3_key():
    uid, gid, fname = parse_s3_key("roms/user-123/game-456/Tetris (U).nes")
    assert uid == "user-123"
    assert gid == "game-456"
    assert fname == "Tetris (U).nes"


def test_hmac_signature():
    payload = b'{"game_id":"g1"}'
    sig = compute_hmac_signature(payload, "super-secret")
    expected = "sha256=" + hmac.new(b"super-secret", payload, hashlib.sha256).hexdigest()
    assert sig == expected


def test_lambda_handler_processes_s3_event_and_sends_callback(monkeypatch):
    rom_bytes = b"NES\x1a" + bytes([1, 1, 0x00, 0x00]) + b"\x00" * 8 + b"\xaa" * 32
    mock_s3 = MagicMock()
    mock_s3.get_object.return_value = {"Body": io.BytesIO(rom_bytes)}

    mock_secrets = MagicMock()
    mock_secrets.get_secret_value.return_value = {
        "SecretString": json.dumps(
            {
                "callback_url": "https://api.example.run.app",
                "webhook_secret": "test-secret",
            }
        )
    }

    monkeypatch.setenv("SECRET_ARN", "arn:aws:secretsmanager:eu-central-1:123:secret:test")

    with (
        patch("handler.get_s3_client", return_value=mock_s3),
        patch("handler.get_secrets_client", return_value=mock_secrets),
        patch("handler.send_callback", return_value=200) as mock_cb,
    ):
        event = {
            "Records": [
                {
                    "s3": {
                        "bucket": {"name": "vault-bucket"},
                        "object": {"key": "roms/u1/g1/Tetris+%28U%29.nes"},
                    }
                }
            ]
        }
        res = lambda_handler(event, None)

    assert res["processed"] == 1
    assert res["results"][0]["platform"] == "NES"
    assert res["results"][0]["callback_status"] == 200
    assert mock_cb.called
    cb_payload = mock_cb.call_args[0][2]
    assert cb_payload["sha256"] == hashlib.sha256(rom_bytes).hexdigest()
    assert cb_payload["header_info"]["valid_header"] is True
