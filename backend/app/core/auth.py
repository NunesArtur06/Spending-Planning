from dataclasses import dataclass
from typing import Protocol

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import Settings, get_settings

LOCAL_USER_ID = "00000000-0000-0000-0000-000000000001"
LOCAL_USER_EMAIL = "local@finance.local"

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class CurrentUser:
    id: str
    email: str


class AuthProvider(Protocol):
    def authenticate(
        self,
        credentials: HTTPAuthorizationCredentials | None,
    ) -> CurrentUser: ...


class LocalAuthProvider:
    def authenticate(
        self,
        credentials: HTTPAuthorizationCredentials | None,
    ) -> CurrentUser:
        return CurrentUser(id=LOCAL_USER_ID, email=LOCAL_USER_EMAIL)


class CloudJwtAuthProvider:
    def __init__(self, secret: str, algorithm: str = "HS256") -> None:
        self.secret = secret
        self.algorithm = algorithm

    def authenticate(
        self,
        credentials: HTTPAuthorizationCredentials | None,
    ) -> CurrentUser:
        if credentials is None or not credentials.credentials:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Autenticação necessária (Bearer token).",
                headers={"WWW-Authenticate": "Bearer"},
            )
        try:
            payload = jwt.decode(
                credentials.credentials,
                self.secret,
                algorithms=[self.algorithm],
                options={"verify_aud": False, "require": ["sub", "exp"]},
            )
        except jwt.PyJWTError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token inválido ou expirado.",
                headers={"WWW-Authenticate": "Bearer"},
            ) from exc

        user_id = payload.get("sub")
        if not user_id or not isinstance(user_id, str):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token sem o claim 'sub'.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        email = str(payload.get("email") or f"{user_id}@users.finance.local")
        return CurrentUser(id=user_id, email=email)


def get_auth_provider(settings: Settings = Depends(get_settings)) -> AuthProvider:
    if settings.app_mode == "cloud":
        return CloudJwtAuthProvider(
            secret=settings.supabase_jwt_secret,
            algorithm=settings.supabase_jwt_algorithm,
        )
    return LocalAuthProvider()


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    provider: AuthProvider = Depends(get_auth_provider),
) -> CurrentUser:
    return provider.authenticate(credentials)
