import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from backend.app import COOKIE, LoginSession, User, UserState, create_app, digest
from backend.config import Settings

PASSWORD = "a few memorable words"
ORIGIN = "http://localhost:5173"
HEADERS = {"origin": ORIGIN, "x-asl-client": "1"}


@pytest.fixture
def settings(tmp_path):
    return Settings(_env_file=None, database_url=f"sqlite:///{tmp_path / 'test.sqlite3'}")


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings), headers=HEADERS) as client:
        yield client


def signup(client, username="warren"):
    response = client.post("/api/auth/register", json={"name": "Warren", "username": username, "password": PASSWORD})
    assert response.status_code == 201, response.text
    client.headers["x-asl-user"] = response.json()["user"]["id"]
    return response.json()


def calibration():
    return {"schemaVersion": 1, "featureVersion": "one-hand-body-v1",
            "signs": {"hello": [[[0.1] * 62 for _ in range(32)]], "please": [], "thank-you": []}}


def save(client, revision=0, bank=None, speak=False):
    return client.put("/api/me/state", json={"expectedRevision": revision, "calibration": bank, "speakMatches": speak})


def test_registration_hash_and_private_cookie(client):
    data = signup(client, "WARREN")
    assert data["user"]["username"] == "warren"
    assert data["state"]["calibration"] is None
    token = client.cookies.get(COOKIE)
    with client.app.state.sessions() as db:
        user = db.get(User, data["user"]["id"])
        assert user.password_hash.startswith("$argon2id$") and PASSWORD not in user.password_hash
        session = db.scalar(select(LoginSession))
        assert session.token_hash == digest(token) and session.token_hash != token
    assert PASSWORD not in json.dumps(data) and "password_hash" not in json.dumps(data)
    response = client.post("/api/auth/login", json={"username": "warren", "password": PASSWORD})
    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie and "Path=/api" in cookie
    assert response.headers["cache-control"] == "no-store"


def test_duplicate_case_insensitive_and_login(client):
    signup(client)
    assert client.post("/api/auth/register", json={"name": "Other", "username": "Warren", "password": PASSWORD}).status_code == 409
    wrong = client.post("/api/auth/login", json={"username": "warren", "password": "wrong password here"})
    missing = client.post("/api/auth/login", json={"username": "absent", "password": "wrong password here"})
    assert wrong.status_code == missing.status_code == 401
    assert wrong.json() == missing.json()
    assert client.post("/api/auth/login", json={"username": "WARREN", "password": PASSWORD}).status_code == 200


@pytest.mark.parametrize("route,method", [("/api/auth/me", "get"), ("/api/me/state", "get"), ("/api/me/state", "put")])
def test_unauthorized(client, route, method):
    options = {"json": {"expectedRevision": 0, "calibration": None, "speakMatches": True}} if method == "put" else {}
    assert getattr(client, method)(route, **options).status_code == 401


def test_logout_revokes_token_and_expiry(client):
    signup(client)
    token = client.cookies.get(COOKIE)
    assert client.post("/api/auth/logout", json={}).status_code == 200
    assert client.get("/api/auth/me", headers={"cookie": f"{COOKIE}={token}"}).status_code == 401
    client.post("/api/auth/login", json={"username": "warren", "password": PASSWORD})
    with client.app.state.sessions() as db:
        db.execute(update(LoginSession).values(expires_at=0)); db.commit()
    assert client.get("/api/auth/me").status_code == 401


def test_two_accounts_are_isolated_and_cookie_switch_is_bound(client):
    alice = signup(client, "alice")
    assert save(client, bank=calibration()).status_code == 200
    old_user = client.headers["x-asl-user"]
    bob = signup(client, "bob")
    assert bob["state"]["calibration"] is None
    # A stale tab from Alice must not write into Bob's now-shared cookie session.
    client.headers["x-asl-user"] = old_user
    assert save(client, bank=calibration()).json()["detail"]["code"] == "account_changed"
    assert client.post("/api/auth/logout", json={}).status_code == 409
    client.headers["x-asl-user"] = bob["user"]["id"]
    assert client.get("/api/me/state").json()["calibration"] is None
    result = client.post("/api/auth/login", json={"username": "alice", "password": PASSWORD}).json()
    assert result["user"]["id"] == alice["user"]["id"]
    assert result["state"]["calibration"] == calibration()
    assert result["state"]["speakMatches"] is False


def test_conflict_does_not_overwrite(client):
    signup(client)
    assert save(client, bank=calibration()).json()["revision"] == 1
    conflict = save(client, revision=0, bank=None, speak=True)
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "state_conflict"
    assert conflict.json()["current"]["calibration"] == calibration()
    assert save(client, revision=1, bank=None, speak=True).json()["revision"] == 2


def test_storage_survives_server_restart(client, settings):
    signup(client)
    save(client, bank=calibration())
    token = client.cookies.get(COOKIE)
    with TestClient(create_app(settings)) as restarted:
        result = restarted.get("/api/auth/me", headers={"cookie": f"{COOKIE}={token}"})
        assert result.status_code == 200
        assert result.json()["state"]["calibration"] == calibration()


@pytest.mark.parametrize("header,value", [("origin", "https://evil.example"), ("origin", "null"), ("origin", ""), ("x-asl-client", "")])
def test_csrf_requires_origin_and_custom_header(client, header, value):
    response = client.post("/api/auth/register", json={"name": "Test", "username": "test", "password": PASSWORD}, headers={header: value})
    assert response.status_code == 403
    assert response.headers["cache-control"] == "no-store"


def test_content_type_and_body_limit(client):
    assert client.post("/api/auth/login", content="{}", headers={"content-type": "text/plain"}).status_code == 415
    chunks = iter([b'{"huge":"', b"x" * 800_000, b"y" * 800_000, b'"}'])
    assert client.put("/api/me/state", content=chunks, headers={"content-type": "application/json"}).status_code == 413


@pytest.mark.parametrize("mutation", ["unknown_sign", "extra_example", "bad_frame", "boolean", "nonfinite", "out_of_range", "version", "extra_field"])
def test_invalid_calibration_rejected(client, mutation):
    signup(client)
    bank = calibration()
    if mutation == "unknown_sign": bank["signs"]["other"] = []
    if mutation == "extra_example": bank["signs"]["hello"] *= 9
    if mutation == "bad_frame": bank["signs"]["hello"][0][0] = [1]
    if mutation == "boolean": bank["signs"]["hello"][0][0][0] = True
    if mutation == "nonfinite": bank["signs"]["hello"][0][0][0] = float("nan")
    if mutation == "out_of_range": bank["signs"]["hello"][0][0][0] = 7
    if mutation == "version": bank["schemaVersion"] = True
    if mutation == "extra_field": bank["ownerId"] = "someone-else"
    content = json.dumps({"expectedRevision": 0, "calibration": bank, "speakMatches": True})
    response = client.put("/api/me/state", content=content, headers={"content-type": "application/json"})
    assert response.status_code == 422
    assert client.get("/api/me/state").json()["revision"] == 0


def test_credentials_not_echoed_and_state_cannot_select_owner(client):
    secret = "bad-secret"
    response = client.post("/api/auth/register", json={"name": "Name", "username": "test", "password": secret})
    assert response.status_code == 422 and secret not in response.text
    signup(client)
    assert client.put("/api/me/state", json={"expectedRevision": 0, "calibration": None, "speakMatches": True, "userId": "other"}).status_code == 422


def test_rate_limit_is_database_backed(settings):
    settings.auth_rate_limit = 2
    with TestClient(create_app(settings), headers=HEADERS) as client:
        for _ in range(2):
            assert client.post("/api/auth/login", json={"username": "unknown", "password": PASSWORD}).status_code == 401
    with TestClient(create_app(settings), headers=HEADERS) as restarted:
        response = restarted.post("/api/auth/login", json={"username": "unknown", "password": PASSWORD})
        assert response.status_code == 429 and response.headers["retry-after"] == "600"


def test_production_settings_and_secure_cookie(settings):
    with pytest.raises(ValueError):
        Settings(_env_file=None, app_env="production")
    assert Settings(_env_file=None, database_url="postgresql://user:pass@host/db?sslmode=require").database_url.startswith("postgresql+psycopg://")
    settings.app_env = "production"
    settings.public_origin = "https://classroom.example"
    with TestClient(create_app(settings), base_url=settings.public_origin, headers={**HEADERS, "origin": settings.public_origin}) as client:
        response = client.post("/api/auth/register", json={"name": "Name", "username": "demo", "password": PASSWORD})
        assert response.status_code == 201 and "Secure" in response.headers["set-cookie"]
        assert client.get("/api/auth/me").status_code == 200
        assert client.post("/api/auth/logout", json={}, headers={"origin": ORIGIN}).status_code == 403


def test_unknown_api_is_not_spa_html(client):
    response = client.get("/api/no-such-route")
    assert response.status_code == 404
    assert response.headers["content-type"].startswith("application/json")
