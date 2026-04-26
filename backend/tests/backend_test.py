"""
Backend API tests for AI Customer Service Support Agent.
Covers: auth, stats, slots, appointments, calls, complaints, settings, demo/chat,
voice webhooks (incoming/process/status), and ensures no MongoDB _id leaks.
"""
import os
import re
import uuid
import pytest
import requests
from datetime import datetime, timedelta, timezone, time as dtime, date

BASE_URL = os.environ.get(
    "REACT_APP_BACKEND_URL", "https://ai-support-agent-13.preview.emergentagent.com"
).rstrip("/")
ADMIN_EMAIL = "admin@aisupport.com"
ADMIN_PASSWORD = "Admin@12345"


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------
@pytest.fixture(scope="session")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def token(api):
    r = api.post(
        f"{BASE_URL}/api/auth/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
        timeout=15,
    )
    assert r.status_code == 200, f"Login failed: {r.status_code} {r.text}"
    data = r.json()
    assert "token" in data and isinstance(data["token"], str) and len(data["token"]) > 0
    return data["token"]


@pytest.fixture(scope="session")
def auth_headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _no_mongo_id(obj):
    """Recursively assert the response payload has no '_id' key."""
    if isinstance(obj, dict):
        assert "_id" not in obj, f"Mongo _id leaked: {list(obj.keys())}"
        for v in obj.values():
            _no_mongo_id(v)
    elif isinstance(obj, list):
        for it in obj:
            _no_mongo_id(it)


def _next_weekday_iso(weekday_target=None):
    """Return YYYY-MM-DD string for the next weekday (Mon-Fri) at least 1 day ahead."""
    d = date.today() + timedelta(days=1)
    while d.weekday() > 4:  # skip Sat/Sun
        d += timedelta(days=1)
    return d.isoformat()


# ---------------------------------------------------------------------------
# Health / root
# ---------------------------------------------------------------------------
class TestHealth:
    def test_root(self, api):
        r = api.get(f"{BASE_URL}/api/", timeout=10)
        assert r.status_code == 200
        body = r.json()
        assert body.get("status") == "ok"


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------
class TestAuth:
    def test_login_success(self, api):
        r = api.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
            timeout=15,
        )
        assert r.status_code == 200
        data = r.json()
        _no_mongo_id(data)
        assert data["user"]["email"] == ADMIN_EMAIL
        assert data["user"]["role"] == "admin"
        assert "id" in data["user"]
        assert isinstance(data["token"], str) and len(data["token"]) > 20

    def test_login_invalid(self, api):
        r = api.post(
            f"{BASE_URL}/api/auth/login",
            json={"email": ADMIN_EMAIL, "password": "wrong"},
            timeout=15,
        )
        assert r.status_code == 401

    def test_me_with_token(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/auth/me", headers=auth_headers, timeout=10)
        assert r.status_code == 200
        data = r.json()
        _no_mongo_id(data)
        assert data["email"] == ADMIN_EMAIL
        assert data["role"] == "admin"

    def test_me_without_token(self, api):
        r = api.get(f"{BASE_URL}/api/auth/me", timeout=10)
        assert r.status_code == 401


# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------
class TestStats:
    def test_stats_requires_auth(self, api):
        r = api.get(f"{BASE_URL}/api/stats", timeout=10)
        assert r.status_code == 401

    def test_stats_authenticated(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/stats", headers=auth_headers, timeout=10)
        assert r.status_code == 200
        data = r.json()
        _no_mongo_id(data)
        for key in ["total_calls", "appointments_today", "open_complaints", "total_appointments", "phone_number"]:
            assert key in data, f"Missing key {key}"
        assert data["phone_number"] == "+19069366171"
        assert isinstance(data["total_calls"], int)
        assert isinstance(data["appointments_today"], int)


# ---------------------------------------------------------------------------
# Slots / settings
# ---------------------------------------------------------------------------
class TestSlotsAndSettings:
    def test_settings_get(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/settings/slots", headers=auth_headers, timeout=10)
        assert r.status_code == 200
        cfg = r.json()
        _no_mongo_id(cfg)
        assert cfg["business_hours_start"] == "09:00"
        assert cfg["business_hours_end"] == "17:00"
        assert cfg["slot_duration_minutes"] == 30
        assert cfg["working_days"] == [0, 1, 2, 3, 4]

    def test_settings_put(self, api, auth_headers):
        payload = {
            "business_hours_start": "09:00",
            "business_hours_end": "17:00",
            "slot_duration_minutes": 30,
            "working_days": [0, 1, 2, 3, 4],
        }
        r = api.put(f"{BASE_URL}/api/settings/slots", headers=auth_headers, json=payload, timeout=10)
        assert r.status_code == 200
        data = r.json()
        assert data["ok"] is True
        # Verify persistence
        r2 = api.get(f"{BASE_URL}/api/settings/slots", headers=auth_headers, timeout=10)
        cfg = r2.json()
        assert cfg["slot_duration_minutes"] == 30

    def test_slots_available(self, api):
        target = _next_weekday_iso()
        r = api.get(f"{BASE_URL}/api/slots/available", params={"date_str": target}, timeout=10)
        assert r.status_code == 200
        data = r.json()
        _no_mongo_id(data)
        assert data["date"] == target
        assert isinstance(data["slots"], list)
        assert len(data["slots"]) > 0, "Expected open slots for next weekday"
        # Each slot is ISO 8601
        for s in data["slots"]:
            assert isinstance(s, str)
            datetime.fromisoformat(s)

    def test_slots_invalid_date(self, api):
        r = api.get(f"{BASE_URL}/api/slots/available", params={"date_str": "not-a-date"}, timeout=10)
        assert r.status_code == 400


# ---------------------------------------------------------------------------
# Appointments
# ---------------------------------------------------------------------------
class TestAppointments:
    @pytest.fixture(scope="class")
    def created_appt(self, auth_headers):
        # Find an available slot on the next weekday
        target = _next_weekday_iso()
        r = requests.get(f"{BASE_URL}/api/slots/available", params={"date_str": target}, timeout=10)
        slots = r.json()["slots"]
        assert slots, "No slots available for booking test"
        # Pick a slot far down the list to reduce flakiness with parallel tests
        slot = slots[-1]
        payload = {
            "customer_name": "TEST_Booker",
            "customer_email": "TEST_booker@example.com",
            "customer_phone": "+15551112222",
            "reason": "TEST appointment",
            "slot_start": slot,
            "duration_minutes": 30,
        }
        r = requests.post(f"{BASE_URL}/api/appointments", json=payload, timeout=15)
        assert r.status_code == 200, f"create failed: {r.status_code} {r.text}"
        appt = r.json()
        _no_mongo_id(appt)
        assert "_id" not in appt
        assert appt["confirmation_code"].startswith("APT-")
        assert appt["status"] == "scheduled"
        assert appt["customer_email"] == "TEST_booker@example.com"
        return {"appt": appt, "slot": slot}

    def test_create_and_conflict(self, created_appt):
        # Booking the same slot again should yield 409
        slot = created_appt["slot"]
        payload = {
            "customer_name": "TEST_Booker2",
            "customer_email": "TEST_booker2@example.com",
            "customer_phone": "+15553334444",
            "reason": "duplicate",
            "slot_start": slot,
            "duration_minutes": 30,
        }
        r = requests.post(f"{BASE_URL}/api/appointments", json=payload, timeout=15)
        assert r.status_code == 409

    def test_list_appointments_requires_auth(self, api):
        r = api.get(f"{BASE_URL}/api/appointments", timeout=10)
        assert r.status_code == 401

    def test_list_appointments(self, api, auth_headers, created_appt):
        r = api.get(f"{BASE_URL}/api/appointments", headers=auth_headers, timeout=10)
        assert r.status_code == 200
        docs = r.json()
        _no_mongo_id(docs)
        ids = [d["id"] for d in docs]
        assert created_appt["appt"]["id"] in ids

    def test_list_appointments_status_filter(self, api, auth_headers):
        r = api.get(
            f"{BASE_URL}/api/appointments",
            headers=auth_headers,
            params={"status": "scheduled"},
            timeout=10,
        )
        assert r.status_code == 200
        for d in r.json():
            assert d["status"] == "scheduled"

    def test_patch_appointment_status(self, api, auth_headers, created_appt):
        appt_id = created_appt["appt"]["id"]
        r = api.patch(
            f"{BASE_URL}/api/appointments/{appt_id}",
            headers=auth_headers,
            json={"status": "completed"},
            timeout=10,
        )
        assert r.status_code == 200
        # Verify persistence via list
        r2 = api.get(f"{BASE_URL}/api/appointments", headers=auth_headers, timeout=10)
        match = [d for d in r2.json() if d["id"] == appt_id]
        assert match and match[0]["status"] == "completed"

    def test_create_appointment_invalid_slot(self, api):
        payload = {
            "customer_name": "TEST_Invalid",
            "customer_email": "TEST_invalid@example.com",
            "customer_phone": "+15550000000",
            "reason": "bad slot",
            "slot_start": "not-a-date",
            "duration_minutes": 30,
        }
        r = api.post(f"{BASE_URL}/api/appointments", json=payload, timeout=10)
        assert r.status_code == 400


# ---------------------------------------------------------------------------
# Calls (admin)
# ---------------------------------------------------------------------------
class TestCalls:
    def test_calls_requires_auth(self, api):
        r = api.get(f"{BASE_URL}/api/calls", timeout=10)
        assert r.status_code == 401

    def test_calls_list(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/calls", headers=auth_headers, timeout=10)
        assert r.status_code == 200
        docs = r.json()
        _no_mongo_id(docs)
        assert isinstance(docs, list)


# ---------------------------------------------------------------------------
# Complaints (admin)
# ---------------------------------------------------------------------------
class TestComplaints:
    def test_complaints_requires_auth(self, api):
        r = api.get(f"{BASE_URL}/api/complaints", timeout=10)
        assert r.status_code == 401

    def test_complaints_list(self, api, auth_headers):
        r = api.get(f"{BASE_URL}/api/complaints", headers=auth_headers, timeout=10)
        assert r.status_code == 200
        docs = r.json()
        _no_mongo_id(docs)
        assert isinstance(docs, list)

    def test_patch_complaint_404(self, api, auth_headers):
        r = api.patch(
            f"{BASE_URL}/api/complaints/{uuid.uuid4()}",
            headers=auth_headers,
            json={"reply": "Hello", "status": "in_progress"},
            timeout=10,
        )
        assert r.status_code == 404


# ---------------------------------------------------------------------------
# Demo chat (real OpenAI)
# ---------------------------------------------------------------------------
class TestDemoChat:
    def test_demo_chat(self, api):
        r = api.post(
            f"{BASE_URL}/api/demo/chat",
            json={"transcript": "Hi, I'd like to book an appointment for tomorrow."},
            timeout=30,
        )
        assert r.status_code == 200, f"demo chat failed: {r.status_code} {r.text}"
        data = r.json()
        assert "reply" in data
        assert isinstance(data["reply"], str) and len(data["reply"]) > 0


# ---------------------------------------------------------------------------
# Twilio voice webhooks
# ---------------------------------------------------------------------------
class TestVoiceWebhooks:
    CALL_SID = f"CATEST{uuid.uuid4().hex[:24]}"

    def test_voice_incoming(self):
        form = {
            "CallSid": self.CALL_SID,
            "From": "+15555550123",
            "To": "+19069366171",
        }
        r = requests.post(
            f"{BASE_URL}/api/voice/incoming",
            data=form,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=15,
        )
        assert r.status_code == 200, f"{r.status_code} {r.text}"
        body = r.text
        assert "<Response>" in body and "</Response>" in body
        assert "<Gather" in body and 'input="speech"' in body
        assert "/api/voice/process" in body

    def test_voice_process(self):
        form = {
            "CallSid": self.CALL_SID,
            "SpeechResult": "Hi, my name is John and I'd like to book an appointment.",
        }
        r = requests.post(
            f"{BASE_URL}/api/voice/process",
            data=form,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=30,
        )
        assert r.status_code == 200, f"{r.status_code} {r.text}"
        body = r.text
        assert "<Response>" in body and "</Response>" in body
        assert "<Say" in body
        # Should still gather more speech (no goodbye keyword)
        assert "<Gather" in body

    def test_voice_process_empty_speech(self):
        form = {"CallSid": self.CALL_SID, "SpeechResult": ""}
        r = requests.post(
            f"{BASE_URL}/api/voice/process",
            data=form,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=15,
        )
        assert r.status_code == 200
        assert "<Response>" in r.text
        assert "didn't catch" in r.text or "<Gather" in r.text

    def test_voice_status_persists(self, api, auth_headers):
        form = {
            "CallSid": self.CALL_SID,
            "CallStatus": "completed",
            "CallDuration": "42",
        }
        r = requests.post(
            f"{BASE_URL}/api/voice/status",
            data=form,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=20,
        )
        assert r.status_code == 200
        # Verify the call is persisted via /api/calls
        r2 = api.get(f"{BASE_URL}/api/calls", headers=auth_headers, timeout=15)
        assert r2.status_code == 200
        calls = r2.json()
        match = [c for c in calls if c.get("call_sid") == self.CALL_SID]
        assert match, f"Call not persisted: {self.CALL_SID}"
        c = match[0]
        _no_mongo_id(c)
        assert c["status"] == "completed"
        assert c["duration_seconds"] == 42
        assert isinstance(c.get("messages"), list)
        # Should have at least greeting + user + assistant entries
        assert len(c["messages"]) >= 2
