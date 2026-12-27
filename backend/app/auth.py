from __future__ import annotations

import logging
from dataclasses import dataclass
from fastapi import Depends, HTTPException, Header, status
from supabase import Client, create_client

from app.config import settings

logger = logging.getLogger("cafescape.ai.auth")
_supabase_client: Client | None = None


def get_supabase_client() -> Client:
    global _supabase_client
    if not settings.is_supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase backend credentials are not configured.",
        )
    if _supabase_client is None:
        _supabase_client = create_client(settings.supabase_url, settings.supabase_service_role_key)
    return _supabase_client


@dataclass(frozen=True)
class AuthenticatedUser:
    id: str
    email: str
    role: str


def _extract_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def get_optional_user(
    authorization: str | None = Header(default=None),
) -> AuthenticatedUser | None:
    token = _extract_bearer(authorization)
    if not token or not settings.is_supabase_configured:
        return None
    try:
        sb = get_supabase_client()
        auth_res = sb.auth.get_user(token)
        if not auth_res or not auth_res.user:
            return None
        uid = auth_res.user.id
        prof = (
            sb.table("profiles")
            .select("role, is_active, email")
            .eq("id", uid)
            .maybe_single()
            .execute()
        )
        if not prof.data or not prof.data.get("is_active", False):
            return None
        return AuthenticatedUser(
            id=uid,
            email=str(prof.data.get("email", "")),
            role=str(prof.data.get("role", "customer")),
        )
    except Exception as exc:
        logger.warning("Auth lookup failed (%s)", type(exc).__name__)
        return None


def require_authenticated_user(
    authorization: str | None = Header(default=None),
) -> AuthenticatedUser:
    token = _extract_bearer(authorization)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    user = get_optional_user(authorization=authorization)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or inactive user session.",
        )
    return user


def assert_owner_or_admin(cafe_id: str, user: AuthenticatedUser, sb: Client) -> dict:
    """Server-side authorization check: caller must own the café or hold server role 'admin'."""
    res = (
        sb.table("cafes")
        .select("id, owner_id, name, locality, verification_status, rejection_reason, rating_avg, review_count")
        .eq("id", cafe_id)
        .maybe_single()
        .execute()
    )
    if not res.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Café not found.")
    cafe = res.data
    if user.role != "admin" and str(cafe.get("owner_id")) != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: you can only access AI insights for cafés you own.",
        )
    return cafe
