import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import Blueprint, g, jsonify

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from config import _resolve_cors_origins, _resolve_upload_folder  # noqa: E402
from database import db  # noqa: E402
from models import Plant, User, UserSession  # noqa: E402
from services.auth_service import login_required  # noqa: E402


class TestBackendAuthentication(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_auth.db"
        self.db_uri = f"sqlite:///{self.db_path.as_posix()}"
        self.app = create_app(
            test_config={
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": self.db_uri,
                "SECRET_KEY": "unit-test-secret-key-not-for-prod",
            },
            seed_on_init=True,
        )

        # Register test-only protected endpoints to verify @login_required and CSRF.
        test_bp = Blueprint("test_protected", __name__, url_prefix="/api/test-protected")

        @test_bp.get("/resource")
        @login_required
        def protected_get():
            return jsonify({"success": True, "user_id": g.current_user.id}), 200

        @test_bp.post("/action")
        @login_required
        def protected_post():
            return jsonify({"success": True, "user_id": g.current_user.id}), 200

        self.app.register_blueprint(test_bp)
        self.client = self.app.test_client()

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()
        self.tmp_dir.cleanup()

    def _register_sample_user(
        self,
        name: str = "Amina Patel",
        email: str = "  Amina.Patel@Example.COM ",
        password: str = "GardenPass123",
    ):
        return self.client.post(
            "/api/auth/register",
            json={
                "name": name,
                "email": email,
                "password": password,
                "temp_unit": "C",
                "space_type": "balcony",
                "growing_region": "Pacific Northwest",
                "id": 9999,
                "user_id": 9999,
            },
        )

    def test_01_registration_success_normalizes_email_and_hides_secrets(self):
        res = self._register_sample_user()
        self.assertEqual(res.status_code, 201)
        data = res.get_json()
        self.assertTrue(data["success"])
        self.assertIn("csrf_token", data)
        self.assertTrue(data["csrf_token"])

        user = data["user"]
        self.assertEqual(user["name"], "Amina Patel")
        self.assertEqual(user["email"], "amina.patel@example.com")
        self.assertNotEqual(user["id"], 9999)
        self.assertEqual(user["space_type"], "balcony")

        serialized = str(data)
        self.assertNotIn("password_hash", serialized)
        self.assertNotIn("GardenPass123", serialized)
        self.assertNotIn("unit-test-secret-key-not-for-prod", serialized)

        with self.app.app_context():
            stored = User.query.filter_by(email="amina.patel@example.com").first()
            self.assertIsNotNone(stored)
            self.assertNotEqual(stored.password_hash, "GardenPass123")
            self.assertTrue(stored.check_password("GardenPass123"))

    def test_02_duplicate_registration_rejected(self):
        first = self._register_sample_user(email="duplicate@example.com")
        self.assertEqual(first.status_code, 201)

        second_client = self.app.test_client()
        dup = second_client.post(
            "/api/auth/register",
            json={
                "name": "Duplicate User",
                "email": "DUPLICATE@EXAMPLE.COM",
                "password": "AnotherPass123",
            },
        )
        self.assertEqual(dup.status_code, 409)
        self.assertFalse(dup.get_json()["success"])

    def test_03_invalid_registration_data_rejected(self):
        invalid_payloads = [
            {"name": "", "email": "a@example.com", "password": "GardenPass123"},
            {"name": "Valid", "email": "not-an-email", "password": "GardenPass123"},
            {"name": "Valid", "email": "a@example.com", "password": "short1"},
            {"name": "Valid", "email": "a@example.com", "password": "onlyletters"},
            {"name": "Valid", "email": "a@example.com", "password": "12345678"},
            {"name": "Valid", "email": "a@example.com", "password": "        "},
            {
                "name": "Valid",
                "email": "a@example.com",
                "password": "GardenPass123",
                "temp_unit": "K",
            },
            {
                "name": "Valid",
                "email": "a@example.com",
                "password": "GardenPass123",
                "space_type": "spaceship",
            },
        ]
        for payload in invalid_payloads:
            res = self.client.post("/api/auth/register", json=payload)
            self.assertEqual(res.status_code, 400, f"Expected 400 for {payload}")
            self.assertFalse(res.get_json()["success"])

    def test_04_login_success_and_me_profile_isolation(self):
        self._register_sample_user(email="loginuser@example.com", password="LoginPass123")
        csrf_token = self.client.get("/api/auth/csrf").get_json()["csrf_token"]
        self.client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf_token})

        login_client = self.app.test_client()
        login_res = login_client.post(
            "/api/auth/login",
            json={"email": "  LOGINUSER@example.com ", "password": "LoginPass123"},
        )
        self.assertEqual(login_res.status_code, 200)
        login_data = login_res.get_json()
        self.assertTrue(login_data["success"])
        self.assertEqual(login_data["user"]["email"], "loginuser@example.com")
        self.assertNotIn("password_hash", str(login_data))

        me_res = login_client.get("/api/auth/me?user_id=999")
        self.assertEqual(me_res.status_code, 200)
        me_data = me_res.get_json()
        self.assertEqual(me_data["user"]["id"], login_data["user"]["id"])
        self.assertNotIn("password_hash", str(me_data))
        self.assertNotIn("SECRET_KEY", str(me_data))

    def test_05_login_incorrect_password_and_unknown_email_prevent_enumeration(self):
        self._register_sample_user(email="known@example.com", password="KnownPass123")

        fresh = self.app.test_client()
        wrong_pw = fresh.post(
            "/api/auth/login",
            json={"email": "known@example.com", "password": "WrongPassword1"},
        )
        unknown_email = fresh.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": "WrongPassword1"},
        )
        self.assertEqual(wrong_pw.status_code, 401)
        self.assertEqual(unknown_email.status_code, 401)
        self.assertEqual(wrong_pw.get_json()["error"], unknown_email.get_json()["error"])
        self.assertEqual(wrong_pw.get_json()["error"], "Invalid email or password.")

    def test_06_logout_invalidates_session_even_if_cookie_replayed(self):
        reg = self._register_sample_user(email="logout@example.com")
        csrf_token = reg.get_json()["csrf_token"]
        set_cookie_header = reg.headers.get("Set-Cookie", "")
        cookie_pair = set_cookie_header.split(";", 1)[0]
        self.assertTrue(cookie_pair.startswith("plant_care_session="))

        # Logout without CSRF token must be rejected
        no_csrf_logout = self.client.post("/api/auth/logout")
        self.assertEqual(no_csrf_logout.status_code, 403)

        # Logout with valid CSRF token succeeds
        ok_logout = self.client.post(
            "/api/auth/logout",
            headers={"X-CSRF-Token": csrf_token},
        )
        self.assertEqual(ok_logout.status_code, 200)
        self.assertTrue(ok_logout.get_json()["success"])

        # Subsequent /me fails
        after_me = self.client.get("/api/auth/me")
        self.assertEqual(after_me.status_code, 401)

        # Replaying the pre-logout cookie in a fresh client must also fail
        replay_client = self.app.test_client()
        replayed = replay_client.get(
            "/api/auth/me",
            headers={"Cookie": cookie_pair},
        )
        self.assertEqual(replayed.status_code, 401)

    def test_07_unauthenticated_access_to_protected_endpoints_rejected(self):
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.client.post("/api/auth/logout").status_code, 401)
        self.assertEqual(self.client.get("/api/test-protected/resource").status_code, 401)
        self.assertEqual(self.client.post("/api/test-protected/action").status_code, 401)

    def test_08_csrf_and_session_fixation_protection(self):
        # Simulate pre-login session cookie fixation attempt
        with self.client.session_transaction() as pre_sess:
            pre_sess["attacker_key"] = "fixed_value"
            pre_sess["uid"] = 999

        reg = self._register_sample_user(email="csrf@example.com")
        self.assertEqual(reg.status_code, 201)
        csrf_token = reg.get_json()["csrf_token"]

        with self.client.session_transaction() as post_sess:
            self.assertNotIn("attacker_key", post_sess)
            self.assertNotEqual(post_sess.get("uid"), 999)

        # Authenticated state-changing request without CSRF fails
        missing_csrf = self.client.post("/api/test-protected/action", json={})
        self.assertEqual(missing_csrf.status_code, 403)

        wrong_csrf = self.client.post(
            "/api/test-protected/action",
            headers={"X-CSRF-Token": "wrong-token"},
            json={},
        )
        self.assertEqual(wrong_csrf.status_code, 403)

        valid_csrf = self.client.post(
            "/api/test-protected/action",
            headers={"X-CSRF-Token": csrf_token},
            json={},
        )
        self.assertEqual(valid_csrf.status_code, 200)

        # Rotating session on login issues a new CSRF token and new session row
        login_res = self.client.post(
            "/api/auth/login",
            json={"email": "csrf@example.com", "password": "GardenPass123"},
        )
        self.assertEqual(login_res.status_code, 200)
        new_csrf = login_res.get_json()["csrf_token"]
        self.assertNotEqual(new_csrf, csrf_token)

    def test_09_expired_session_rejected(self):
        self._register_sample_user(email="expiry@example.com")
        with self.app.app_context():
            sess_row = UserSession.query.first()
            self.assertIsNotNone(sess_row)
            sess_row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=10)
            db.session.commit()

        me_res = self.client.get("/api/auth/me")
        self.assertEqual(me_res.status_code, 401)

    def test_10_cookie_security_flags_dev_vs_prod_and_cors_credentials(self):
        # Development mode: HttpOnly, SameSite=Lax, Secure omitted
        dev_res = self._register_sample_user(email="cookie_dev@example.com")
        dev_cookie = dev_res.headers.get("Set-Cookie", "")
        self.assertIn("HttpOnly", dev_cookie)
        self.assertIn("SameSite=Lax", dev_cookie)
        self.assertNotIn("; Secure", dev_cookie)

        # CORS credentialed request from allowed origin
        cors_ok = self.client.get(
            "/api/auth/csrf",
            headers={"Origin": "http://localhost:5173"},
        )
        self.assertEqual(cors_ok.headers.get("Access-Control-Allow-Origin"), "http://localhost:5173")
        self.assertEqual(cors_ok.headers.get("Access-Control-Allow-Credentials"), "true")

        # Disallowed origin must not receive CORS allow-origin
        cors_bad = self.client.get(
            "/api/auth/csrf",
            headers={"Origin": "https://evil.example"},
        )
        self.assertIsNone(cors_bad.headers.get("Access-Control-Allow-Origin"))

        # Production mode: Secure cookie flag enabled automatically
        prod_db = Path(self.tmp_dir.name) / "prod_auth.db"
        prod_app = create_app(
            test_config={
                "TESTING": True,
                "FLASK_ENV": "production",
                "SQLALCHEMY_DATABASE_URI": f"sqlite:///{prod_db.as_posix()}",
                "SECRET_KEY": "prod-unit-test-secret",
            },
            seed_on_init=False,
        )
        try:
            prod_client = prod_app.test_client()
            prod_res = prod_client.post(
                "/api/auth/register",
                json={
                    "name": "Prod User",
                    "email": "prod@example.com",
                    "password": "ProdPassword123",
                },
            )
            self.assertEqual(prod_res.status_code, 201)
            prod_cookie = prod_res.headers.get("Set-Cookie", "")
            self.assertIn("HttpOnly", prod_cookie)
            self.assertIn("SameSite=Lax", prod_cookie)
            self.assertIn("Secure", prod_cookie)
        finally:
            with prod_app.app_context():
                db.session.remove()
                db.engine.dispose()

    def test_11_migration_preserves_existing_demo_plants(self):
        with self.app.app_context():
            plants = Plant.query.order_by(Plant.id.asc()).all()
            self.assertEqual(len(plants), 6)
            names = [p.name for p in plants]
            self.assertIn("Monstera Deliciosa", names)

        # Re-initializing the app on the same SQLite DB must preserve all plants
        reopened = create_app(
            test_config={
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": self.db_uri,
                "SECRET_KEY": "unit-test-secret-key-not-for-prod",
            },
            seed_on_init=True,
        )
        try:
            with reopened.app_context():
                self.assertEqual(Plant.query.count(), 6)
        finally:
            with reopened.app_context():
                db.session.remove()
                db.engine.dispose()

    def test_12_pre_auth_csrf_survives_unauthenticated_me_probe(self):
        # 1. Browser loads login/register page and calls GET /api/auth/me (401) + GET /api/auth/csrf
        csrf_res = self.client.get("/api/auth/csrf")
        self.assertEqual(csrf_res.status_code, 200)
        csrf_data = csrf_res.get_json()
        self.assertTrue(csrf_data["success"])
        self.assertFalse(csrf_data["authenticated"])
        pre_token = csrf_data["csrf_token"]
        self.assertIsInstance(pre_token, str)
        self.assertGreater(len(pre_token), 16)

        # Unauthenticated /api/auth/me probe must NOT wipe the pre-auth CSRF cookie
        me_probe = self.client.get("/api/auth/me")
        self.assertEqual(me_probe.status_code, 401)

        csrf_again = self.client.get("/api/auth/csrf").get_json()
        self.assertFalse(csrf_again["authenticated"])
        self.assertEqual(csrf_again["csrf_token"], pre_token)

    def test_13_full_registration_onboarding_and_refresh_flow(self):
        # Step 1-2: Open registration page -> retrieve fresh CSRF token
        csrf_token = self.client.get("/api/auth/csrf").get_json()["csrf_token"]
        self.assertTrue(csrf_token)

        # Step 3-4: Submit registration with CSRF header + credentials
        reg_res = self.client.post(
            "/api/auth/register",
            headers={"X-CSRF-Token": csrf_token},
            json={
                "name": "Maya Gardener",
                "email": "maya.flow@example.com",
                "password": "GardenPass123",
                "temp_unit": "C",
            },
        )
        self.assertEqual(reg_res.status_code, 201)
        reg_data = reg_res.get_json()
        new_csrf = reg_data["csrf_token"]
        self.assertNotEqual(new_csrf, csrf_token)
        cookie_pair = reg_res.headers.get("Set-Cookie", "").split(";", 1)[0]
        self.assertTrue(cookie_pair.startswith("plant_care_session="))

        # Step 5: Verify session via /api/auth/me and complete starter onboarding
        me_res = self.client.get("/api/auth/me")
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.get_json()["user"]["email"], "maya.flow@example.com")

        onboard_res = self.client.post(
            "/api/garden/onboarding",
            headers={"X-CSRF-Token": new_csrf},
            json={"choice": "starter"},
        )
        self.assertEqual(onboard_res.status_code, 201)
        self.assertTrue(onboard_res.get_json()["user"]["onboarding_completed"])

        # Step 6: Simulate browser refresh in a new client carrying the persisted cookie
        cookie_name, cookie_val = cookie_pair.split("=", 1)
        refresh_client = self.app.test_client()
        refresh_client.set_cookie(cookie_name, cookie_val)
        refresh_me = refresh_client.get("/api/auth/me")
        self.assertEqual(refresh_me.status_code, 200)
        self.assertEqual(refresh_me.get_json()["user"]["email"], "maya.flow@example.com")
        self.assertEqual(refresh_me.get_json()["csrf_token"], new_csrf)

    def test_14_full_login_logout_relogin_and_garden_isolation_flow(self):
        # Register User A with starter garden
        reg_a = self.client.post(
            "/api/auth/register",
            json={
                "name": "User Alpha",
                "email": "alpha@example.com",
                "password": "AlphaPass123",
            },
        )
        self.assertEqual(reg_a.status_code, 201)
        csrf_a = reg_a.get_json()["csrf_token"]

        # Logout User A
        self.assertEqual(
            self.client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf_a}).status_code,
            200,
        )
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

        # Subsequent login flow for User A: fetch CSRF -> POST /login -> GET /csrf -> GET /me -> garden APIs
        login_client = self.app.test_client()
        pre_csrf = login_client.get("/api/auth/csrf").get_json()["csrf_token"]
        self.assertTrue(pre_csrf)

        bad_pw = login_client.post(
            "/api/auth/login",
            headers={"X-CSRF-Token": pre_csrf},
            json={"email": "alpha@example.com", "password": "WrongPassword9"},
        )
        self.assertEqual(bad_pw.status_code, 401)

        login_res = login_client.post(
            "/api/auth/login",
            headers={"X-CSRF-Token": pre_csrf},
            json={"email": "alpha@example.com", "password": "AlphaPass123"},
        )
        self.assertEqual(login_res.status_code, 200)
        rotated_csrf = login_res.get_json()["csrf_token"]
        self.assertNotEqual(rotated_csrf, pre_csrf)

        csrf_check = login_client.get("/api/auth/csrf").get_json()
        self.assertTrue(csrf_check["authenticated"])
        self.assertEqual(csrf_check["csrf_token"], rotated_csrf)

        me_check = login_client.get("/api/auth/me")
        self.assertEqual(me_check.status_code, 200)
        self.assertEqual(me_check.get_json()["user"]["email"], "alpha@example.com")

        # Expired/old pre-login CSRF token must be rejected on state-changing personal garden request
        stale_csrf_post = login_client.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": pre_csrf},
            json={"name": "Mint", "location": "Balcony"},
        )
        self.assertEqual(stale_csrf_post.status_code, 403)

        # Missing CSRF token rejected
        missing_csrf_post = login_client.post(
            "/api/garden/plants",
            json={"name": "Mint", "location": "Balcony"},
        )
        self.assertEqual(missing_csrf_post.status_code, 403)

        # Valid CSRF creates personal plant for User A and loads garden + monitoring
        created_a = login_client.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": rotated_csrf},
            json={"name": "Alpha Basil", "location": "Kitchen Window"},
        )
        self.assertEqual(created_a.status_code, 201)
        self.assertEqual(login_client.get("/api/garden/plants").get_json()["count"], 1)
        self.assertEqual(login_client.get("/api/garden/monitoring").status_code, 200)

        # Register User B in separate client and confirm gardens stay strictly isolated
        client_b = self.app.test_client()
        reg_b = client_b.post(
            "/api/auth/register",
            json={
                "name": "User Beta",
                "email": "beta@example.com",
                "password": "BetaPass123",
            },
        )
        self.assertEqual(reg_b.status_code, 201)
        csrf_b = reg_b.get_json()["csrf_token"]
        client_b.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": csrf_b},
            json={"name": "Beta Cactus", "location": "Desk"},
        )
        plants_b = client_b.get("/api/garden/plants").get_json()["plants"]
        self.assertEqual(len(plants_b), 1)
        self.assertEqual(plants_b[0]["name"], "Beta Cactus")

        plants_a = login_client.get("/api/garden/plants").get_json()["plants"]
        self.assertEqual(len(plants_a), 1)
        self.assertEqual(plants_a[0]["name"], "Alpha Basil")

        # Verify CORS allows local dev origins with credentials
        for origin in (
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ):
            cors_res = self.app.test_client().get(
                "/api/auth/csrf", headers={"Origin": origin}
            )
            self.assertEqual(cors_res.headers.get("Access-Control-Allow-Origin"), origin)
            self.assertEqual(
                cors_res.headers.get("Access-Control-Allow-Credentials"), "true"
            )

    def test_15_production_cors_and_upload_folder_configuration(self):
        # Production ignores localhost fallbacks when CORS_ORIGINS is empty and rejects wildcard *
        self.assertEqual(_resolve_cors_origins(is_production=True, raw_origins=""), [])
        self.assertEqual(
            _resolve_cors_origins(
                is_production=True,
                raw_origins="*, https://plant-care.vercel.app/",
            ),
            ["https://plant-care.vercel.app"],
        )

        # Upload folder resolves relative paths under backend/ and preserves absolute paths
        rel_upload = Path(_resolve_upload_folder("custom_uploads"))
        self.assertTrue(rel_upload.is_absolute())
        self.assertEqual(rel_upload.name, "custom_uploads")

        prod_db = Path(self.tmp_dir.name) / "prod_cors.db"
        prod_app = create_app(
            test_config={
                "TESTING": True,
                "FLASK_ENV": "production",
                "CORS_ORIGINS": _resolve_cors_origins(
                    is_production=True,
                    raw_origins="https://plant-care.vercel.app/",
                ),
                "SQLALCHEMY_DATABASE_URI": f"sqlite:///{prod_db.as_posix()}",
                "SECRET_KEY": "prod-unit-test-secret",
            },
            seed_on_init=False,
        )
        try:
            prod_client = prod_app.test_client()
            allowed_res = prod_client.get(
                "/api/health",
                headers={"Origin": "https://plant-care.vercel.app"},
            )
            self.assertEqual(
                allowed_res.headers.get("Access-Control-Allow-Origin"),
                "https://plant-care.vercel.app",
            )
            self.assertEqual(
                allowed_res.headers.get("Access-Control-Allow-Credentials"),
                "true",
            )

            blocked_local = prod_client.get(
                "/api/health",
                headers={"Origin": "http://localhost:5173"},
            )
            self.assertIsNone(blocked_local.headers.get("Access-Control-Allow-Origin"))
        finally:
            with prod_app.app_context():
                db.session.remove()
                db.engine.dispose()


if __name__ == "__main__":
    unittest.main(verbosity=2)
