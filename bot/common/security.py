"""Cryptographic helpers for encrypting IG cookies and MTProto session strings."""
from __future__ import annotations

import base64
import hashlib
import os

from cryptography.fernet import Fernet, InvalidToken

_V2_PREFIX = "v2:"
_PBKDF2_ITERS = 200_000


def _derive_fernet_key(secret: str) -> bytes:
    """Legacy unsalted SHA-256 Fernet key derivation (kept for reading older ciphertext)."""
    digest = hashlib.sha256(secret.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def _derive_salted_fernet_key(secret: str, salt: bytes) -> bytes:
    """Salted PBKDF2-HMAC-SHA256 Fernet key derivation for newly encrypted secrets."""
    dk = hashlib.pbkdf2_hmac("sha256", secret.encode("utf-8"), salt, _PBKDF2_ITERS, dklen=32)
    return base64.urlsafe_b64encode(dk)


def encrypt_secret(plaintext: str, secret_key: str) -> str:
    """Encrypt sensitive session/cookie strings using salted PBKDF2 + Fernet."""
    salt = os.urandom(16)
    f = Fernet(_derive_salted_fernet_key(secret_key, salt))
    token = f.encrypt(plaintext.encode("utf-8")).decode("utf-8")
    salt_b64 = base64.urlsafe_b64encode(salt).decode("ascii")
    return f"{_V2_PREFIX}{salt_b64}:{token}"


def decrypt_secret(ciphertext: str, secret_key: str) -> str:
    """Decrypt v2 salted or legacy Fernet secrets; raises ValueError on invalid token."""
    try:
        if ciphertext.startswith(_V2_PREFIX):
            body = ciphertext[len(_V2_PREFIX) :]
            salt_b64, token = body.split(":", 1)
            salt = base64.urlsafe_b64decode(salt_b64.encode("ascii"))
            f = Fernet(_derive_salted_fernet_key(secret_key, salt))
            return f.decrypt(token.encode("utf-8")).decode("utf-8")
        f = Fernet(_derive_fernet_key(secret_key))
        return f.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except (InvalidToken, ValueError) as err:
        raise ValueError("Unable to decrypt secret with configured key") from err
