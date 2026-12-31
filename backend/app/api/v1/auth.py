"""Entrar, criar conta, sair, trocar senha e apagar a conta."""

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_user
from app.core.config import get_settings
from app.db.session import get_db
from app.models.domain import User
from app.services import auth

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterIn(BaseModel):
    nome: str = Field(max_length=200)
    email: str = Field(max_length=320)
    senha: str = Field(max_length=500)
    convite: str = Field(default="", max_length=200)


class LoginIn(BaseModel):
    email: str = Field(max_length=320)
    senha: str = Field(max_length=500)


class PasswordIn(BaseModel):
    atual: str = Field(max_length=500)
    nova: str = Field(max_length=500)


class DeleteIn(BaseModel):
    senha: str = Field(max_length=500)
    confirmacao: str = Field(max_length=50)


def _client_ip(request: Request) -> str:
    # No Fly.io o IP real vem neste cabeçalho; localmente, do próprio socket.
    return request.headers.get("fly-client-ip") or (request.client.host if request.client else "?")


def _set_cookie(response: Response, token: str) -> None:
    s = get_settings()
    response.set_cookie(auth.COOKIE_NAME, token, max_age=s.session_days * 86400, httponly=True, secure=s.secure_cookies, samesite="lax", path="/")


def _me(user: User) -> dict:
    return {"id": user.id, "nome": user.full_name, "email": user.email, "admin": user.is_admin}


def _fail(exc: auth.AuthError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=exc.message)


@router.get("/config")
def signup_config(db: Session = Depends(get_db)) -> dict:
    """Público: diz à tela de entrada se o cadastro está aberto e se pede convite."""
    return auth.signup_info(db, get_settings())


@router.post("/register")
def register(body: RegisterIn, response: Response, db: Session = Depends(get_db)) -> dict:
    s = get_settings()
    try:
        user = auth.register(db, s, body.email, body.senha, body.nome, body.convite)
    except auth.AuthError as exc:
        raise _fail(exc) from exc
    _set_cookie(response, auth.create_session(db, user, s))
    return _me(user)


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    try:
        user = auth.login(db, body.email, body.senha, _client_ip(request))
    except auth.AuthError as exc:
        raise _fail(exc) from exc
    _set_cookie(response, auth.create_session(db, user, get_settings()))
    return _me(user)


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    auth.end_session(db, request.cookies.get(auth.COOKIE_NAME))
    response.delete_cookie(auth.COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_user)) -> dict:
    return {**_me(user), "banner": get_settings().app_banner}


@router.post("/password")
def change_password(body: PasswordIn, request: Request, user: User = Depends(get_user), db: Session = Depends(get_db)) -> dict:
    try:
        auth.change_password(db, user, body.atual, body.nova)
    except auth.AuthError as exc:
        raise _fail(exc) from exc
    # Quem tiver a senha antiga aberta em outro aparelho precisa entrar de novo
    auth.end_other_sessions(db, user.id, request.cookies.get(auth.COOKIE_NAME))
    return {"ok": True}


@router.post("/delete-account")
def delete_account(body: DeleteIn, response: Response, user: User = Depends(get_user), db: Session = Depends(get_db)) -> dict:
    if body.confirmacao.strip().upper() != "APAGAR":
        raise HTTPException(status_code=400, detail='Digite APAGAR para confirmar.')
    try:
        auth.delete_account(db, user, body.senha, get_settings())
    except auth.AuthError as exc:
        raise _fail(exc) from exc
    response.delete_cookie(auth.COOKIE_NAME, path="/")
    return {"ok": True}
