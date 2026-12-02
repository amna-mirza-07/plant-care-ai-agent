import io
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from config import _resolve_database_url, _resolve_photo_storage, _resolve_supabase_secret_key  # noqa: E402
from database import db  # noqa: E402
from database.db import _column_ddl  # noqa: E402
from models import PlantPhoto  # noqa: E402

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x0cIDATx\x9cc`\x00\x00\x00\x02\x00\x01H\xaf\xa4q"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)


class _FakeNotFoundError(Exception):
    pass


class TestDeploymentProviders(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_deploy.db"
        self.upload_dir = Path(self.tmp_dir.name) / "uploads"
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        self.db_uri = f"sqlite:///{self.db_path.as_posix()}"

        self.mock_bucket_api = MagicMock()
        self.mock_bucket_api.create_signed_url.return_value = {
            "signedURL": "https://demo-project.supabase.co/storage/v1/object/sign/plant-photos/test.png?token=signed-demo-token"
        }

        self.mock_storage = MagicMock()
        self.mock_storage.get_bucket.return_value = {"id": "plant-photos", "public": False}
        self.mock_storage.from_.return_value = self.mock_bucket_api

        self.mock_supabase = MagicMock()
        self.mock_supabase.storage = self.mock_storage

        self.app = create_app(
            test_config={
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": self.db_uri,
                "SECRET_KEY": "deploy-unit-test-secret",
                "UPLOAD_FOLDER": str(self.upload_dir),
                "PHOTO_STORAGE": "supabase",
                "SUPABASE_URL": "https://demo-project.supabase.co",
                "SUPABASE_SERVICE_ROLE_KEY": "sb_secret_unit_test_dummy_never_leak",
                "SUPABASE_STORAGE_BUCKET": "plant-photos",
                "SUPABASE_SIGNED_URL_TTL_SECONDS": 1800,
                "SUPABASE_CLIENT": self.mock_supabase,
            },
            seed_on_init=True,
        )

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()
        self.tmp_dir.cleanup()

    def _register_and_create_plant(self, email: str, plant_name: str = "Balcony Mint"):
        client = self.app.test_client()
        reg = client.post(
            "/api/auth/register",
            json={
                "name": "Garden Grower",
                "email": email,
                "password": "GardenPassword123",
            },
        )
        self.assertEqual(reg.status_code, 201)
        csrf = reg.get_json()["csrf_token"]
        plant_res = client.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": csrf},
            json={
                "name": plant_name,
                "location": "Balcony",
                "environment": "balcony",
            },
        )
        self.assertEqual(plant_res.status_code, 201)
        return client, csrf, plant_res.get_json()["plant"]["id"]

    def test_01_sqlite_and_supabase_session_pooler_postgresql_config(self):
        # Default empty DATABASE_URL keeps local SQLite under backend/
        default_url = _resolve_database_url(None)
        self.assertTrue(default_url.startswith("sqlite:///"))
        self.assertTrue(default_url.endswith("plant_care.db"))

        # postgres:// scheme is normalized to postgresql:// for SQLAlchemy 2.x
        normalized = _resolve_database_url("postgres://user:pass@db.internal:5432/postgres")
        self.assertEqual(normalized, "postgresql://user:pass@db.internal:5432/postgres")

        # Supabase Session Pooler connection string automatically receives sslmode=require
        pooler_raw = (
            "postgres://postgres.abcdproject:secretpw@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
        )
        pooler_resolved = _resolve_database_url(pooler_raw)
        self.assertTrue(pooler_resolved.startswith("postgresql://"))
        self.assertIn("pooler.supabase.com:5432/postgres", pooler_resolved)
        self.assertIn("sslmode=require", pooler_resolved)

        # Supabase direct DB host preserves explicit sslmode without duplicating it
        direct_existing = "postgresql://postgres:secret@db.abcdproject.supabase.co:5432/postgres?sslmode=verify-full"
        self.assertEqual(_resolve_database_url(direct_existing), direct_existing)

        # PostgreSQL app configuration enables resilient pooling for Supabase Session Pooler
        self.assertEqual(self.app.config["SQLALCHEMY_ENGINE_OPTIONS"], {})
        pg_ddl = _column_ddl("postgresql")
        self.assertEqual(pg_ddl["bool_false"], "BOOLEAN NOT NULL DEFAULT FALSE")
        self.assertEqual(pg_ddl["bool_true"], "BOOLEAN NOT NULL DEFAULT TRUE")
        self.assertEqual(pg_ddl["datetime"], "TIMESTAMP WITH TIME ZONE")

        # New sb_secret_ keys are accepted, placeholder defaults ignored, and publishable keys rejected
        self.assertEqual(
            _resolve_supabase_secret_key("  sb_secret_dummy_key_123  "),
            "sb_secret_dummy_key_123",
        )
        self.assertEqual(_resolve_supabase_secret_key("your_supabase_service_role_key_here"), "")
        with self.assertRaises(ValueError):
            _resolve_supabase_secret_key("sb_publishable_dummy_public_key")

        # Photo storage resolution defaults cleanly and rejects invalid providers
        self.assertEqual(_resolve_photo_storage(is_production=False, raw_provider=""), "local")
        self.assertEqual(
            _resolve_photo_storage(is_production=True, raw_provider="", supabase_configured=True),
            "supabase",
        )
        self.assertEqual(
            _resolve_photo_storage(is_production=True, raw_provider="local", supabase_configured=True),
            "local",
        )
        with self.assertRaises(ValueError):
            _resolve_photo_storage(is_production=True, raw_provider="unknown_bucket")

    def test_02_supabase_upload_private_bucket_signed_urls_and_ownership(self):
        client_a, csrf_a, plant_id = self._register_and_create_plant("supa_a@example.com")
        client_b, csrf_b, _other_pid = self._register_and_create_plant("supa_b@example.com", "Other Fern")

        # Invalid image bytes must fail magic-byte validation BEFORE touching Supabase Storage
        bad_upload = client_a.post(
            f"/api/garden/plants/{plant_id}/photos",
            headers={"X-CSRF-Token": csrf_a},
            data={"file": (io.BytesIO(b"not-a-real-png"), "fake.png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(bad_upload.status_code, 400)
        self.mock_bucket_api.upload.assert_not_called()

        # Bucket auto-creates privately if get_bucket reports missing
        self.mock_storage.get_bucket.side_effect = _FakeNotFoundError("Bucket not found (404)")
        ok_upload = client_a.post(
            f"/api/garden/plants/{plant_id}/photos",
            headers={"X-CSRF-Token": csrf_a},
            data={
                "file": (io.BytesIO(VALID_PNG_BYTES), "leaf.png"),
                "caption": "Morning moisture check",
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(ok_upload.status_code, 201)
        self.mock_storage.create_bucket.assert_called_once_with(
            "plant-photos", options={"public": False}
        )
        self.mock_bucket_api.upload.assert_called_once()

        body = ok_upload.get_json()
        self.assertFalse(body["vision_analyzed"])
        self.assertEqual(body["photo"]["storage_provider"], "supabase")
        self.assertTrue(body["photo"]["url"].startswith("/api/garden/uploads/"))
        self.assertIn("token=signed-demo-token", body["photo"]["signed_url"])

        # Secret key must never appear anywhere in API payloads
        self.assertNotIn("sb_secret_unit_test_dummy_never_leak", str(body))

        photo_id = body["photo"]["id"]
        photo_url = body["photo"]["url"]
        with self.app.app_context():
            db_photo = db.session.get(PlantPhoto, photo_id)
            self.assertEqual(db_photo.storage_provider, "supabase")
            self.assertEqual(db_photo.storage_bucket, "plant-photos")
            self.assertTrue(db_photo.storage_path.startswith(f"users/{db_photo.user_id}/plants/{plant_id}/"))

        # Owner gets signed URL when viewing via /api/garden/uploads/<filename>
        view_owner = client_a.get(photo_url)
        self.assertEqual(view_owner.status_code, 302)
        self.assertEqual(
            view_owner.headers.get("Location"),
            self.mock_bucket_api.create_signed_url.return_value["signedURL"],
        )
        self.assertEqual(view_owner.headers.get("Cache-Control"), "private, no-store")

        # Owner can explicitly request a fresh signed URL
        signed_res = client_a.get(f"/api/garden/plants/{plant_id}/photos/{photo_id}/signed-url")
        self.assertEqual(signed_res.status_code, 200)
        self.assertEqual(signed_res.get_json()["expires_in"], 1800)
        self.assertIn("token=signed-demo-token", signed_res.get_json()["signed_url"])

        # Unauthenticated requests and non-owners are strictly denied
        self.assertEqual(self.app.test_client().get(photo_url).status_code, 401)
        self.assertEqual(client_b.get(photo_url).status_code, 404)
        self.assertEqual(
            client_b.get(f"/api/garden/plants/{plant_id}/photos/{photo_id}/signed-url").status_code,
            404,
        )
        forbidden_del = client_b.delete(
            f"/api/garden/plants/{plant_id}/photos/{photo_id}",
            headers={"X-CSRF-Token": csrf_b},
        )
        self.assertEqual(forbidden_del.status_code, 404)
        self.mock_bucket_api.remove.assert_not_called()

        # Owner deletes photo cleanly and removes private Supabase object
        saved_path = self.mock_bucket_api.upload.call_args.kwargs["path"]
        ok_del = client_a.delete(
            f"/api/garden/plants/{plant_id}/photos/{photo_id}",
            headers={"X-CSRF-Token": csrf_a},
        )
        self.assertEqual(ok_del.status_code, 200)
        self.mock_bucket_api.remove.assert_called_once_with([saved_path])

        plant_after = client_a.get(f"/api/garden/plants/{plant_id}").get_json()["plant"]
        self.assertIsNone(plant_after["photo_url"])

    def test_03_supabase_plant_delete_cleanup_and_relative_signed_url_normalization(self):
        client_a, csrf_a, plant_id = self._register_and_create_plant("cleanup@example.com")

        # Relative signed path returned by SDK gets normalized with SUPABASE_URL
        self.mock_bucket_api.create_signed_url.return_value = {
            "signedURL": "/object/sign/plant-photos/users/1/leaf.png?token=rel-token"
        }
        up_res = client_a.post(
            f"/api/garden/plants/{plant_id}/photos",
            headers={"X-CSRF-Token": csrf_a},
            data={"file": (io.BytesIO(VALID_PNG_BYTES), "leaf.png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(up_res.status_code, 201)
        self.assertEqual(
            up_res.get_json()["photo"]["signed_url"],
            "https://demo-project.supabase.co/storage/v1/object/sign/plant-photos/users/1/leaf.png?token=rel-token",
        )

        # Deleting the entire plant cleans up private Supabase Storage objects
        saved_path = self.mock_bucket_api.upload.call_args.kwargs["path"]
        del_plant = client_a.delete(
            f"/api/garden/plants/{plant_id}",
            headers={"X-CSRF-Token": csrf_a},
        )
        self.assertEqual(del_plant.status_code, 200)
        self.mock_bucket_api.remove.assert_called_once_with([saved_path])

    def test_04_missing_supabase_credentials_and_legacy_photo_column_migration(self):
        # Missing Supabase credentials fail safely with 503 when attempting cloud upload
        no_creds_db = Path(self.tmp_dir.name) / "no_creds.db"
        no_creds_app = create_app(
            test_config={
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": f"sqlite:///{no_creds_db.as_posix()}",
                "SECRET_KEY": "deploy-unit-test-secret",
                "PHOTO_STORAGE": "supabase",
                "SUPABASE_URL": "",
                "SUPABASE_SERVICE_ROLE_KEY": "",
                "SUPABASE_STORAGE_BUCKET": "",
            },
            seed_on_init=False,
        )
        try:
            c = no_creds_app.test_client()
            reg = c.post(
                "/api/auth/register",
                json={"name": "User", "email": "nocreds@example.com", "password": "Password123"},
            )
            csrf = reg.get_json()["csrf_token"]
            p = c.post(
                "/api/garden/plants",
                headers={"X-CSRF-Token": csrf},
                json={"name": "Herb", "location": "Window"},
            ).get_json()["plant"]
            res = c.post(
                f"/api/garden/plants/{p['id']}/photos",
                headers={"X-CSRF-Token": csrf},
                data={"file": (io.BytesIO(VALID_PNG_BYTES), "herb.png")},
                content_type="multipart/form-data",
            )
            self.assertEqual(res.status_code, 503)
        finally:
            with no_creds_app.app_context():
                db.session.remove()
                db.engine.dispose()

        # Legacy plant_photos table without storage columns migrates cleanly
        legacy_db = Path(self.tmp_dir.name) / "legacy_photos.db"
        conn = sqlite3.connect(legacy_db)
        conn.execute(
            """
            CREATE TABLE plant_photos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                plant_id INTEGER NOT NULL,
                user_id INTEGER,
                filename VARCHAR(120) NOT NULL UNIQUE,
                original_name VARCHAR(255),
                mime_type VARCHAR(64) NOT NULL,
                file_size INTEGER NOT NULL,
                caption VARCHAR(300),
                plant_condition VARCHAR(40),
                analysis_type VARCHAR(32) NOT NULL DEFAULT 'none',
                taken_at DATETIME NOT NULL,
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.execute(
            """
            INSERT INTO plant_photos (
                plant_id, user_id, filename, mime_type, file_size,
                analysis_type, taken_at, created_at
            ) VALUES (1, 1, '0123456789abcdef0123456789abcdef.png', 'image/png', 100, 'none', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """
        )
        conn.commit()
        conn.close()

        migrated = create_app(
            test_config={
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": f"sqlite:///{legacy_db.as_posix()}",
                "SECRET_KEY": "migrate-secret",
            },
            seed_on_init=False,
        )
        with migrated.app_context():
            try:
                existing_photo = PlantPhoto.query.first()
                self.assertIsNotNone(existing_photo)
                self.assertEqual(existing_photo.storage_provider, "local")
                self.assertEqual(
                    existing_photo.to_dict()["url"],
                    "/api/garden/uploads/0123456789abcdef0123456789abcdef.png",
                )
            finally:
                db.session.remove()
                db.engine.dispose()


if __name__ == "__main__":
    unittest.main(verbosity=2)
