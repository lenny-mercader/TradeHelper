"""Clerk session verification (the `__session` cookie, sent automatically on same-origin /api calls)."""

import logging
import threading
import time
from typing import Annotated

import httpx
import jwt
from clerk_backend_api.security import authenticate_request
from clerk_backend_api.security.types import (
    AuthenticateRequestOptions,
    TokenType,
    TokenVerificationErrorReason,
)
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi import Depends, HTTPException, Request, status

from app.config import Settings, get_settings

log = logging.getLogger(__name__)


class SigningKeys:
    """Clerk's public keys, which check a session without asking Clerk.

    Left to itself, Clerk's library asks for them again at every session signed by an unknown key:
    made-up sessions would use up our calls to Clerk, then nobody could sign in. Here they are asked
    for every KEEP seconds, sooner for an unknown signature (Clerk may have changed its keys) but
    never twice within RETRY seconds; while Clerk does not answer, the known ones stand."""

    KEEP = 3600
    RETRY = 60

    def __init__(self) -> None:
        self.keys: list[str] = []
        self.asked_at = float("-inf")
        self.lock = threading.Lock()

    def get(self, issuer: str, *, unknown: bool = False) -> list[str]:
        asked_at = self.asked_at
        wait = 5 if not self.keys else self.RETRY if unknown else self.KEEP
        # Without any key yet, wait for the request that is fetching them; otherwise go on with these.
        if time.monotonic() - asked_at > wait and self.lock.acquire(blocking=not self.keys):
            try:
                if self.asked_at == asked_at:  # nobody did while we waited
                    self._fetch(issuer)
            finally:
                self.lock.release()
        return self.keys

    def _fetch(self, issuer: str) -> None:
        try:
            answer = httpx.get(f"{issuer}/.well-known/jwks.json", timeout=5).raise_for_status()
            self.keys = [
                key.key.public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo).decode()
                for key in jwt.PyJWKSet.from_dict(answer.json()).keys
                if key.key_type == "RSA"
            ] or self.keys
        except (httpx.HTTPError, ValueError, jwt.PyJWTError) as exc:
            log.warning("Clerk's keys could not be read: %s", type(exc).__name__)
        self.asked_at = time.monotonic()


signing_keys = SigningKeys()


# Users just deleted: their last session still passes the check above for a minute, and must not write
# anything back after their data was erased. {user id: until when}
_deleted: dict[str, float] = {}


def forget(user_id: str) -> None:
    now = time.monotonic()
    for known in [u for u, until in _deleted.items() if until < now]:
        del _deleted[known]
    _deleted[user_id] = now + 600


def is_deleted(user_id: str) -> bool:
    return time.monotonic() < _deleted.get(user_id, 0)


def _session(request: Request, settings: Settings, keys: list[str]):
    """The session, checked with each key in turn; the last refusal otherwise."""
    state = None
    for key in keys:
        state = authenticate_request(
            request,
            AuthenticateRequestOptions(
                jwt_key=key,
                # Only tokens issued for our own front-end origins (CSRF protection recommended by Clerk).
                authorized_parties=settings.authorized_parties,
                # Never an access given to another application (OAuth, API key): those only open the
                # portfolios the user chose, through mcp_server.py.
                accepts_token=[TokenType.SESSION_TOKEN.value],
            ),
        )
        if state.is_signed_in or state.reason != TokenVerificationErrorReason.TOKEN_INVALID_SIGNATURE:
            return state
    return state


def optional_user(
    request: Request, settings: Annotated[Settings, Depends(get_settings)]
) -> str | None:
    """Clerk user id of the caller, or None for anonymous visitors."""
    if not settings.clerk_secret_key:
        return None
    if "authorization" not in request.headers and "__session" not in request.headers.get("cookie", ""):
        return None
    keys = signing_keys.get(settings.clerk_issuer)
    state = _session(request, settings, keys)
    if state is not None and state.reason == TokenVerificationErrorReason.TOKEN_INVALID_SIGNATURE:
        newer = signing_keys.get(settings.clerk_issuer, unknown=True)
        if newer != keys:
            state = _session(request, settings, newer)
    if state is None or not state.is_signed_in or not state.payload:
        return None
    user_id = state.payload.get("sub")
    return None if user_id and is_deleted(user_id) else user_id


def require_user(
    user_id: Annotated[str | None, Depends(optional_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> str:
    if not settings.clerk_secret_key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Authentication not configured")
    if user_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in required")
    return user_id


OptionalUser = Annotated[str | None, Depends(optional_user)]
CurrentUser = Annotated[str, Depends(require_user)]
