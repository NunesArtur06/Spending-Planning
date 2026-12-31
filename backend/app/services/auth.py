"""
Contas e sessões.

- Senha guardada como hash scrypt (biblioteca padrão do Python), com sal próprio por senha.
- Sessão: token aleatório num cookie HttpOnly; o banco guarda só o SHA-256 do token,
  então quem lê o banco não consegue entrar como ninguém.
- Cadastro só com código de convite (INVITE_CODES). A primeira conta criada fica com os
  dados que já existiam no app (o antigo "Usuário Local") e vira administradora.
"""

import base64
import hashlib
import hmac
import json
import re
import secrets
import shutil
import threading
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.seed import ensure_user_seeded
from app.models.domain import Record, User, UserSession, new_uuid, utc_now
from app.services.store import (
    SETTINGS_ID,
    SETTINGS_KIND,
    ensure_defaults,
    validate_settings,
)

COOKIE_NAME = "sp_sessao"
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD = 8
_SCRYPT = {"n": 2**14, "r": 8, "p": 1}


class AuthError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.message, self.status = message, status


# ---------------------------------------------------------------------------
# Senhas
# ---------------------------------------------------------------------------


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, dklen=32, **_SCRYPT)
    b64 = lambda b: base64.b64encode(b).decode()
    return f"scrypt${_SCRYPT['n']}${_SCRYPT['r']}${_SCRYPT['p']}${b64(salt)}${b64(digest)}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored:
        return False
    try:
        algo, n, r, p, salt, digest = stored.split("$")
        if algo != "scrypt":
            return False
        expected = base64.b64decode(digest)
        got = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), dklen=len(expected), n=int(n), r=int(r), p=int(p))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(got, expected)


def _check_password(password: str) -> None:
    if len(password) < MIN_PASSWORD:
        raise AuthError(f"A senha precisa ter pelo menos {MIN_PASSWORD} caracteres.")
    if len(password) > 200:
        raise AuthError("A senha é longa demais.")


def normalize_email(email: str) -> str:
    e = (email or "").strip().lower()
    if not EMAIL_RE.match(e) or len(e) > 255:
        raise AuthError("Informe um e-mail válido.")
    return e


# ---------------------------------------------------------------------------
# Limite de tentativas de login (memória do processo: basta para uma máquina só)
# ---------------------------------------------------------------------------


class _Attempts:
    def __init__(self, limit: int = 8, window: int = 15 * 60) -> None:
        self.limit, self.window = limit, window
        self._fails: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: str) -> list[float]:
        now = time.monotonic()
        recent = [t for t in self._fails.get(key, []) if now - t < self.window]
        self._fails[key] = recent
        return recent

    def check(self, *keys: str) -> None:
        with self._lock:
            if any(len(self._recent(k)) >= self.limit for k in keys):
                raise AuthError("Muitas tentativas. Espere 15 minutos e tente de novo.", 429)

    def fail(self, *keys: str) -> None:
        with self._lock:
            for k in keys:
                self._recent(k).append(time.monotonic())

    def clear(self, *keys: str) -> None:
        with self._lock:
            for k in keys:
                self._fails.pop(k, None)


attempts = _Attempts()


# ---------------------------------------------------------------------------
# Sessões
# ---------------------------------------------------------------------------


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def create_session(db: Session, user: User, settings: Settings) -> str:
    token = secrets.token_urlsafe(32)
    now = utc_now()
    db.add(UserSession(token_hash=_token_hash(token), user_id=user.id, created_at=now, last_seen_at=now, expires_at=now + timedelta(days=settings.session_days)))
    user.last_login_at = now
    # Limpa sessões vencidas de vez em quando
    db.execute(delete(UserSession).where(UserSession.expires_at < now))
    db.commit()
    return token


def user_from_token(db: Session, token: str | None, settings: Settings) -> User | None:
    if not token:
        return None
    sess = db.get(UserSession, _token_hash(token))
    if sess is None:
        return None
    now = utc_now()
    if _aware(sess.expires_at) < now:
        db.delete(sess)
        db.commit()
        return None
    # Sessão deslizante: quem usa o app continua logado
    if now - _aware(sess.last_seen_at) > timedelta(hours=12):
        sess.last_seen_at = now
        sess.expires_at = now + timedelta(days=settings.session_days)
        db.commit()
    return db.get(User, sess.user_id)


def end_session(db: Session, token: str | None) -> None:
    if token:
        db.execute(delete(UserSession).where(UserSession.token_hash == _token_hash(token)))
        db.commit()


def end_other_sessions(db: Session, user_id: str, keep_token: str | None) -> None:
    q = delete(UserSession).where(UserSession.user_id == user_id)
    if keep_token:
        q = q.where(UserSession.token_hash != _token_hash(keep_token))
    db.execute(q)
    db.commit()


# ---------------------------------------------------------------------------
# Cadastro, login, conta
# ---------------------------------------------------------------------------


def has_any_account(db: Session) -> bool:
    return db.scalar(select(User.id).where(User.password_hash.is_not(None)).limit(1)) is not None


def signup_info(db: Session, settings: Settings) -> dict:
    primeira = not has_any_account(db)
    codes = settings.invite_code_list
    return {
        "cadastro_aberto": bool(codes) or primeira,
        "precisa_convite": bool(codes),
        "primeira_conta": primeira,
        "banner": settings.app_banner,
    }


def _valid_invite(code: str, settings: Settings) -> bool:
    given = (code or "").strip().lower()
    return any(hmac.compare_digest(given.encode(), c.lower().encode()) for c in settings.invite_code_list)


def _set_profile(db: Session, user: User) -> None:
    """Leva nome e e-mail da conta para o perfil do site (Configurações > Perfil)."""
    row = db.get(Record, (user.id, SETTINGS_KIND, SETTINGS_ID))
    if row is None:
        return
    data = json.loads(row.data)
    if not data.get("nome") or data.get("nome") in ("Você", "Usuário Local"):
        data["nome"] = user.full_name
    if not data.get("email"):
        data["email"] = user.email
    row.data = validate_settings(data)


def register(db: Session, settings: Settings, email: str, password: str, name: str, invite: str) -> User:
    email = normalize_email(email)
    name = (name or "").strip()[:80]
    if not name:
        raise AuthError("Informe seu nome.")
    _check_password(password)
    first = not has_any_account(db)
    if settings.invite_code_list:
        if not _valid_invite(invite, settings):
            raise AuthError("Código de convite inválido.", 403)
    elif not first:
        raise AuthError("O cadastro está fechado. Peça um convite a quem administra o app.", 403)
    if db.scalar(select(User.id).where(User.email == email)):
        raise AuthError("Já existe uma conta com esse e-mail. Use Entrar.", 409)

    if first:
        # A primeira conta fica com o que já estava no app e administra o feedback
        user = ensure_user_seeded(db)
        ensure_defaults(db, user.id)  # banco antigo sem preferências salvas
        user.email, user.full_name, user.is_admin = email, name, True
    else:
        user = User(id=new_uuid(), email=email, full_name=name, currency_code="BRL")
        db.add(user)
        db.flush()
        ensure_defaults(db, user.id)
    user.password_hash = hash_password(password)
    _set_profile(db, user)
    db.commit()
    return user


def login(db: Session, email: str, password: str, ip: str) -> User:
    key_email = "e:" + (email or "").strip().lower()
    key_ip = "i:" + ip
    attempts.check(key_email, key_ip)
    try:
        e = normalize_email(email)
    except AuthError:
        e = ""
    user = db.scalar(select(User).where(User.email == e)) if e else None
    if user is None or not verify_password(password or "", user.password_hash):
        attempts.fail(key_email, key_ip)
        raise AuthError("E-mail ou senha incorretos.", 401)
    attempts.clear(key_email)
    return user


def change_password(db: Session, user: User, current: str, new: str) -> None:
    if not verify_password(current or "", user.password_hash):
        raise AuthError("A senha atual está incorreta.", 403)
    _check_password(new)
    user.password_hash = hash_password(new)
    db.commit()


def delete_account(db: Session, user: User, password: str, settings: Settings) -> None:
    if not verify_password(password or "", user.password_hash):
        raise AuthError("Senha incorreta.", 403)
    user_dir = settings.resolved_files_dir / user.id
    db.delete(user)  # registros, arquivos, sessões e feedback saem junto (ON DELETE CASCADE)
    db.commit()
    shutil.rmtree(user_dir, ignore_errors=True)
