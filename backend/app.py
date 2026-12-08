import hashlib
import math
import re
import secrets
import time
import uuid
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import APIKeyCookie
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, field_validator
from pwdlib import PasswordHash
from sqlalchemy import JSON, ForeignKey, Integer, String, create_engine, delete, event, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker
from starlette.staticfiles import StaticFiles

from .config import ROOT, Settings

COOKIE = "asl_session"
MAX_BODY = 1_500_000
PASSWORDS = PasswordHash.recommended()
DUMMY_HASH = PASSWORDS.hash(secrets.token_urlsafe(32))


def now():
    return int(time.time())


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    username: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(256))
    created_at: Mapped[int] = mapped_column(Integer)


class LoginSession(Base):
    __tablename__ = "login_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[int] = mapped_column(Integer, index=True)


class UserState(Base):
    __tablename__ = "user_states"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    calibration: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    speak_matches: Mapped[bool] = mapped_column(default=True)
    revision: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[int] = mapped_column(Integer)


class RateBucket(Base):
    __tablename__ = "auth_rate_buckets"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    count: Mapped[int] = mapped_column(Integer)
    expires_at: Mapped[int] = mapped_column(Integer, index=True)


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Login(Payload):
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=12, max_length=128)

    @field_validator("username")
    @classmethod
    def clean_username(cls, value):
        value = value.strip().lower()
        if not re.fullmatch(r"[a-z0-9._-]{3,32}", value):
            raise ValueError("Username: 3–32 letters, numbers, dots, underscores or hyphens.")
        return value


class Registration(Login):
    name: str = Field(min_length=1, max_length=80)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Enter your name.")
        return value


class Calibration(Payload):
    schemaVersion: Literal[1]
    featureVersion: Literal["one-hand-body-v1"]
    signs: dict

    @field_validator("schemaVersion", mode="before")
    @classmethod
    def strict_version(cls, value):
        if type(value) is not int:
            raise ValueError("Invalid calibration version.")
        return value

    @field_validator("signs")
    @classmethod
    def validate_signs(cls, signs):
        if set(signs) != {"hello", "please", "thank-you"}:
            raise ValueError("Calibration must contain Hello, Please and Thank you.")
        for sequences in signs.values():
            if not isinstance(sequences, list) or len(sequences) > 8:
                raise ValueError("Each sign accepts at most eight examples.")
            for sequence in sequences:
                if not isinstance(sequence, list) or len(sequence) != 32:
                    raise ValueError("Each example must have 32 frames.")
                for frame in sequence:
                    if not isinstance(frame, list) or len(frame) != 62:
                        raise ValueError("Each frame must have 62 coordinates.")
                    if any(type(x) not in (int, float) or not math.isfinite(x) or abs(x) > 6 for x in frame):
                        raise ValueError("Invalid movement coordinates.")
        return signs


class StateUpdate(Payload):
    expectedRevision: StrictInt = Field(ge=0)
    calibration: Calibration | None
    speakMatches: StrictBool


def state_json(state):
    return {"calibration": state.calibration, "speakMatches": state.speak_matches,
            "revision": state.revision, "updatedAt": state.updated_at}


def account_json(db, user):
    return {"user": {"id": user.id, "name": user.name, "username": user.username},
            "state": state_json(db.get(UserState, user.id))}


class ApiBoundary:
    """Same-origin JSON API; bound body size before JSON parsing, including chunked bodies."""
    def __init__(self, app, origins):
        self.app, self.origins = app, origins

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            return await self.app(scope, receive, send)

        async def send_headers(message):
            if message["type"] == "http.response.start":
                message["headers"] = list(message.get("headers", [])) + [
                    (b"cache-control", b"no-store"), (b"x-content-type-options", b"nosniff"),
                    (b"referrer-policy", b"same-origin"),
                ]
            await send(message)

        async def reject(status, detail):
            await JSONResponse({"detail": detail}, status_code=status)(scope, receive, send_headers)

        if scope["method"] not in ("GET", "HEAD", "OPTIONS"):
            headers = dict(scope.get("headers", []))
            if headers.get(b"origin", b"").decode() not in self.origins or headers.get(b"x-asl-client") != b"1":
                return await reject(403, "This request did not come from the application.")
            if headers.get(b"content-type", b"").split(b";", 1)[0].strip() != b"application/json":
                return await reject(415, "Send application/json.")
            chunks, length = [], 0
            while True:
                message = await receive()
                if message["type"] == "http.disconnect":
                    return
                chunk = message.get("body", b"")
                length += len(chunk)
                if length > MAX_BODY:
                    return await reject(413, "This request is too large.")
                chunks.append(chunk)
                if not message.get("more_body"):
                    break
            sent = False

            async def replay():
                nonlocal sent
                if not sent:
                    sent = True
                    return {"type": "http.request", "body": b"".join(chunks), "more_body": False}
                return await receive()

            return await self.app(scope, replay, send_headers)
        return await self.app(scope, receive, send_headers)


def create_app(settings=None):
    settings = settings or Settings()
    if settings.database_url.startswith("sqlite"):
        ROOT.joinpath("data").mkdir(exist_ok=True)
    engine = create_engine(settings.database_url, pool_pre_ping=True,
                           connect_args={"check_same_thread": False, "timeout": 15} if settings.database_url.startswith("sqlite") else {})
    if engine.dialect.name == "sqlite":
        @event.listens_for(engine, "connect")
        def foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")
    sessions = sessionmaker(engine, expire_on_commit=False)

    @asynccontextmanager
    async def lifespan(_):
        Base.metadata.create_all(engine)
        yield
        engine.dispose()

    app = FastAPI(title="ASL classroom accounts", lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None)
    app.state.engine, app.state.sessions = engine, sessions
    app.add_middleware(ApiBoundary, origins=settings.origins)
    cookie = APIKeyCookie(name=COOKIE, auto_error=False)

    def get_db():
        with sessions() as db:
            yield db

    def current_user(token: Annotated[str | None, Depends(cookie)], db=Depends(get_db)):
        session = db.get(LoginSession, digest(token)) if token and len(token) < 200 else None
        if not session or session.expires_at <= now():
            raise HTTPException(401, "Please sign in again.")
        user = db.get(User, session.user_id)
        if not user:
            raise HTTPException(401, "Please sign in again.")
        return user

    def bound_user(x_asl_user: Annotated[str | None, Header()] = None, user=Depends(current_user)):
        # A cookie is shared by tabs. Never save tab A's calibration into a newly logged-in account B.
        if x_asl_user != user.id:
            raise HTTPException(409, {"code": "account_changed", "message": "The signed-in account changed. Please sign in again."})
        return user

    def rate_limit(request, db, endpoint):
        timestamp = now()
        bucket_id = digest(f"{request.client.host if request.client else 'unknown'}:{endpoint}:{timestamp // 600}")
        insert = sqlite_insert if engine.dialect.name == "sqlite" else pg_insert
        statement = insert(RateBucket).values(id=bucket_id, count=1, expires_at=(timestamp // 600 + 1) * 600)
        statement = statement.on_conflict_do_update(index_elements=[RateBucket.id], set_={"count": RateBucket.count + 1}).returning(RateBucket.count)
        count = db.execute(statement).scalar_one()
        db.execute(delete(RateBucket).where(RateBucket.expires_at < timestamp))
        db.commit()
        if count > settings.auth_rate_limit:
            raise HTTPException(429, "Too many attempts. Try again in ten minutes.", headers={"Retry-After": "600"})

    def issue_session(db, user, response, old_token):
        if old_token:
            db.execute(delete(LoginSession).where(LoginSession.token_hash == digest(old_token)))
        db.execute(delete(LoginSession).where(LoginSession.expires_at < now()))
        token = secrets.token_urlsafe(32)
        ttl = settings.session_days * 86400
        db.add(LoginSession(token_hash=digest(token), user_id=user.id, expires_at=now() + ttl))
        db.commit()
        response.set_cookie(COOKIE, token, max_age=ttl, httponly=True, secure=settings.app_env == "production", samesite="lax", path="/api")

    @app.exception_handler(RequestValidationError)
    async def invalid_input(_, exc):
        # Do not echo passwords, calibration arrays or request bodies in validation errors.
        errors = [{"field": ".".join(str(x) for x in e["loc"][1:]), "message": e["msg"]} for e in exc.errors()[:4]]
        return JSONResponse({"detail": "Check the form or calibration format.", "errors": errors}, status_code=422)

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.post("/api/auth/register", status_code=201)
    def register(data: Registration, request: Request, response: Response, token=Depends(cookie), db=Depends(get_db)):
        rate_limit(request, db, "register")
        user = User(id=str(uuid.uuid4()), name=data.name, username=data.username,
                    password_hash=PASSWORDS.hash(data.password), created_at=now())
        db.add(user)
        try:
            db.flush()
            db.add(UserState(user_id=user.id, calibration=None, speak_matches=True, revision=0, updated_at=now()))
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "This username is already taken.") from None
        issue_session(db, user, response, token)
        return account_json(db, user)

    @app.post("/api/auth/login")
    def login(data: Login, request: Request, response: Response, token=Depends(cookie), db=Depends(get_db)):
        rate_limit(request, db, "login")
        user = db.scalar(select(User).where(User.username == data.username))
        valid, replacement = PASSWORDS.verify_and_update(data.password, user.password_hash if user else DUMMY_HASH)
        if not valid or not user:
            raise HTTPException(401, "Incorrect username or password.")
        if replacement:
            user.password_hash = replacement
        issue_session(db, user, response, token)
        return account_json(db, user)

    @app.get("/api/auth/me")
    def me(user=Depends(current_user), db=Depends(get_db)):
        return account_json(db, user)

    @app.post("/api/auth/logout")
    def logout(response: Response, user=Depends(bound_user), token=Depends(cookie), db=Depends(get_db)):
        db.execute(delete(LoginSession).where(LoginSession.token_hash == digest(token)))
        db.commit()
        response.delete_cookie(COOKIE, path="/api", secure=settings.app_env == "production", httponly=True, samesite="lax")
        return {"ok": True}

    @app.get("/api/me/state")
    def get_state(user=Depends(bound_user), db=Depends(get_db)):
        return state_json(db.get(UserState, user.id))

    @app.put("/api/me/state")
    def save_state(data: StateUpdate, user=Depends(bound_user), db=Depends(get_db)):
        result = db.execute(update(UserState).where(UserState.user_id == user.id, UserState.revision == data.expectedRevision).values(
            calibration=data.calibration.model_dump() if data.calibration else None,
            speak_matches=data.speakMatches, revision=UserState.revision + 1, updated_at=now()))
        db.commit()
        state = db.get(UserState, user.id)
        if result.rowcount != 1:
            return JSONResponse({"detail": "This account was updated in another tab or device.",
                                 "code": "state_conflict", "current": state_json(state)}, status_code=409)
        return state_json(state)

    @app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"])
    def api_not_found(path: str):
        raise HTTPException(404, "Unknown API endpoint.")

    # Optional one-origin production/local build: API and built frontend in one process.
    dist = ROOT.parent / "dist"
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
    else:
        @app.get("/")
        def no_build():
            return {"message": "API ready. Start npm run dev and open http://localhost:5173."}
    return app


app = create_app()
