"""Checks the pass a browser shows before it may watch the camera.

The website makes the pass (web/src/lib/stream-pass.ts) and both sides know STREAM_SECRET.
Format: "<expiry in seconds>.<signature of the expiry>"
"""

import hashlib
import hmac
import time


def is_valid(token: str, secret: str, now: float | None = None) -> bool:
    expiry, _, signature = token.partition(".")
    if not expiry.isdecimal() or not signature.isascii():
        return False
    expected = hmac.new(secret.encode(), expiry.encode(), hashlib.sha256).hexdigest()
    # compare_digest takes the same time for any wrong answer, so nobody can guess letter by letter.
    return hmac.compare_digest(signature, expected) and int(expiry) > (now or time.time())
