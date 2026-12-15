"""Cryptographic helpers for encrypting IG cookies and MTProto session strings."""
from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken


def _derive_fernet_key(secret: str) -> bytes:
    """Derive a valid 32-byte URL-safe base64 Fernet key from any secret string."""
    digest = hashlib.sha256(secret.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def encrypt_secret(plaintext: str, secret_key: str) -> str:
    """Encrypt sensitive session/cookie strings using Fernet."""
    f = Fernet(_derive_fernet_key(secret_key))
    return f.encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str, secret_key: str) -> str:
    """Decrypt sensitive session/cookie strings; raises ValueError on invalid token."""
    f = Fernet(_derive_fernet_key(secret_key))
    try:
        return f.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as err:
        raise ValueError("Unable to decrypt secret with configured key") from err
