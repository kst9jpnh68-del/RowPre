"""Server checks use synthetic files and mocked AI; they never bill an API."""

import base64
import hashlib
import hmac
import io
import json
import time
import unittest
from urllib.parse import urlencode
from unittest.mock import patch

from PIL import Image

import server


PRIVATE_TOKEN = "test-access-token-at-least-24-characters"
BOT_TOKEN = "123456789:test-only-not-a-real-telegram-bot-token"


def image_bytes(fmt="PNG", *, size=(64, 64)):
    buffer = io.BytesIO()
    Image.new("RGB", size, "green").save(buffer, format=fmt)
    return buffer.getvalue()


def signed_init_data(*, user_id=12345, timestamp=None, extra=None):
    fields = {
        "auth_date": str(int(time.time()) if timestamp is None else timestamp),
        "user": json.dumps({"id": user_id, "first_name": "Test"}, separators=(",", ":")),
        "query_id": "test-query-id",
    }
    fields.update(extra or {})
    checked = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
    secret = hmac.new(b"WebAppData", BOT_TOKEN.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, checked.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def sample_result():
    return {
        "dish": "Яблоко",
        "items": [{"name": "Яблоко", "grams": 150, "kcal": 78, "protein": 0.4, "fat": 0.2, "carbs": 20.7}],
        "kcal_low": 60,
        "kcal_high": 100,
        "assumptions": "Масса порции оценена по фото.",
        "clarification": "Уточните массу, если она известна.",
    }


class ApiTest(unittest.TestCase):
    def setUp(self):
        self.app = server.create_app({
            "TESTING": True,
            "OPENAI_API_KEY": "test-key-not-real",
            "TELEGRAM_BOT_TOKEN": BOT_TOKEN,
            "CALORIA_ACCESS_TOKEN": PRIVATE_TOKEN,
            "TELEGRAM_ALLOWED_IDS": set(),
        })
        self.client = self.app.test_client()

    def upload(self, photo=None, headers=None, context=""):
        return self.client.post("/api/analyze", data={
            "photo": (io.BytesIO(image_bytes() if photo is None else photo), "photo.png"),
            "context": context,
        }, headers=headers or {"Authorization": "Bearer " + PRIVATE_TOKEN})

    def test_unconfigured_has_honest_status_and_no_ai_calls(self):
        for overrides in ({"OPENAI_API_KEY": ""}, {"TELEGRAM_BOT_TOKEN": "", "CALORIA_ACCESS_TOKEN": ""}):
            with self.subTest(overrides=overrides):
                app = server.create_app({"TESTING": True, **overrides})
                with patch("server.call_vision_model") as model:
                    client = app.test_client()
                    self.assertEqual(client.get("/api/status").json, {"analysisAvailable": False})
                    self.assertEqual(client.post("/api/analyze").status_code, 503)
                    model.assert_not_called()

    def test_missing_auth_is_rejected_before_model(self):
        with patch("server.call_vision_model") as model:
            response = self.client.post("/api/analyze")
        self.assertEqual(response.status_code, 401)
        model.assert_not_called()

    def test_invalid_unicode_authorization_does_not_crash(self):
        with patch("server.call_vision_model") as model:
            response = self.client.post("/api/analyze", headers={"Authorization": "Bearer café"})
        self.assertEqual(response.status_code, 401)
        model.assert_not_called()

    def test_private_token_valid_photo_and_portion_totals(self):
        with patch("server.call_vision_model", return_value=sample_result()) as model:
            response = self.upload()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["items"][0]["kcal"], 78)
        model.assert_called_once()
        self.assertTrue(model.call_args.args[0].startswith("data:image/jpeg;base64,"))
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_telegram_signature_is_accepted(self):
        with patch("server.call_vision_model", return_value=sample_result()):
            response = self.upload(headers={"X-Telegram-Init-Data": signed_init_data()})
        self.assertEqual(response.status_code, 200)

    def test_telegram_allowlist_rejects_other_accounts(self):
        self.app.config["TELEGRAM_ALLOWED_IDS"] = {"100"}
        with patch("server.call_vision_model") as model:
            response = self.upload(headers={"X-Telegram-Init-Data": signed_init_data(user_id=101)})
        self.assertEqual(response.status_code, 401)
        model.assert_not_called()

    def test_expired_or_tampered_telegram_data_is_rejected(self):
        for raw in (signed_init_data(timestamp=int(time.time()) - 3601), signed_init_data().replace("Test", "Changed")):
            with self.subTest(raw=raw[-20:]):
                with patch("server.call_vision_model") as model:
                    response = self.upload(headers={"X-Telegram-Init-Data": raw})
                self.assertEqual(response.status_code, 401)
                model.assert_not_called()

    def test_non_image_and_unsupported_image_are_rejected(self):
        for data in (b"not an image", image_bytes("GIF")):
            with self.subTest(length=len(data)):
                with patch("server.call_vision_model") as model:
                    response = self.upload(photo=data)
                self.assertEqual(response.status_code, 415)
                model.assert_not_called()

    def test_missing_photo_and_long_context(self):
        auth = {"Authorization": "Bearer " + PRIVATE_TOKEN}
        self.assertEqual(self.client.post("/api/analyze", headers=auth).status_code, 400)
        self.assertEqual(self.upload(context="x" * 1001).status_code, 400)

    def test_decoded_image_limit(self):
        with patch("server.MAX_IMAGE_PIXELS", 1000), patch("server.call_vision_model") as model:
            response = self.upload()
        self.assertEqual(response.status_code, 413)
        model.assert_not_called()

    def test_request_limit_is_json(self):
        self.app.config["MAX_CONTENT_LENGTH"] = 100
        response = self.upload()
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.json["code"], "PHOTO_TOO_LARGE")

    def test_repeated_requests_are_limited_before_model(self):
        self.app.extensions["caloria_rate_limiter"].per_minute = 1
        with patch("server.call_vision_model", return_value=sample_result()) as model:
            self.assertEqual(self.upload().status_code, 200)
            response = self.upload()
        self.assertEqual(response.status_code, 429)
        self.assertIn("Retry-After", response.headers)
        self.assertEqual(model.call_count, 1)

    def test_invalid_or_failed_ai_result_never_returns_fake_calories(self):
        invalid = sample_result()
        invalid["items"][0]["grams"] = -1
        with patch("server.call_vision_model", return_value=invalid):
            response = self.upload()
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("items", response.json)
        with patch("server.call_vision_model", side_effect=TimeoutError("do not leak provider details")):
            response = self.upload()
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("provider details", response.get_data(as_text=True))

    def test_source_and_credentials_not_served(self):
        for path in ("/server.py", "/requirements.txt", "/.env", "/.env.example", "/static/server.py", "/assets/../server.py", "/assets/%2e%2e/server.py"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 404)
        with self.client.get("/") as response:
            self.assertEqual(response.status_code, 200)


class PureFunctionsTest(unittest.TestCase):
    def test_signed_telegram_fields_and_auth_date(self):
        now = int(time.time())
        self.assertEqual(server.verify_telegram_init_data(signed_init_data(timestamp=now), BOT_TOKEN, now=now), 12345)
        self.assertIsNone(server.verify_telegram_init_data(signed_init_data(timestamp=now + 60), BOT_TOKEN, now=now))
        self.assertIsNone(server.verify_telegram_init_data(signed_init_data() + "&user=duplicate", BOT_TOKEN, now=now))
        self.assertIsNone(server.verify_telegram_init_data(signed_init_data(), "wrong-token", now=now))
        self.assertEqual(server.verify_telegram_init_data(signed_init_data(extra={"signature": "signed-field"}), BOT_TOKEN, now=now), 12345)

    def test_image_metadata_and_dimensions_are_normalized(self):
        output = io.BytesIO()
        exif = Image.Exif()
        exif[274] = 6
        Image.new("RGB", (1600, 800), "green").save(output, format="JPEG", exif=exif)
        data_url = server.normalize_photo(output.getvalue())
        image = Image.open(io.BytesIO(base64.b64decode(data_url.split(",", 1)[1])))
        self.assertEqual(image.format, "JPEG")
        self.assertEqual(image.size, (600, 1200))
        self.assertEqual(len(image.getexif()), 0)

    def test_analysis_rejects_nan_boolean_and_wrong_totals(self):
        for key, value in (("kcal", float("nan")), ("grams", True), ("fat", 500), ("kcal", 100000)):
            data = sample_result()
            data["items"][0][key] = value
            with self.subTest(key=key, value=value), self.assertRaises(server.InvalidAnalysis):
                server.validate_analysis(data)
        data = sample_result()
        data["kcal_high"] = 50
        with self.assertRaises(server.InvalidAnalysis):
            server.validate_analysis(data)

    def test_nonfood_can_return_empty_items_only_with_zero_range(self):
        data = sample_result()
        data.update(items=[], kcal_low=0, kcal_high=0, dish="Еда не распознана")
        self.assertEqual(server.validate_analysis(data)["items"], [])
        data["kcal_high"] = 5
        with self.assertRaises(server.InvalidAnalysis):
            server.validate_analysis(data)


if __name__ == "__main__":
    unittest.main()
