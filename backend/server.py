"""
AI Customer Service Support Agent - FastAPI backend
Integrates: OpenAI (GPT chat + Whisper STT + TTS), Twilio Voice (TwiML),
            MongoDB (motor), JWT auth.
"""
from fastapi import FastAPI, APIRouter, Depends, HTTPException, Request, Response, Form, UploadFile, File, Header
from fastapi.responses import StreamingResponse, PlainTextResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import io
import json
import logging
import uuid
import bcrypt
import jwt as pyjwt
from pathlib import Path
from datetime import datetime, timezone, timedelta, date, time as dtime
from typing import List, Optional, Annotated, Dict, Any
from pydantic import BaseModel, Field, EmailStr, ConfigDict
from openai import AsyncOpenAI
from twilio.twiml.voice_response import VoiceResponse, Gather

# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger("ai-support")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
OPENAI_API_KEY = os.environ["OPENAI_API_KEY"]
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
TWILIO_PHONE_NUMBER = os.environ.get("TWILIO_PHONE_NUMBER", "")
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALG = os.environ.get("JWT_ALG", "HS256")
ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@aisupport.com")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "Admin@12345")
PUBLIC_BASE_URL = os.environ.get("PUBLIC_BASE_URL", "")

mongo_client = AsyncIOMotorClient(MONGO_URL)
db = mongo_client[DB_NAME]
openai_client = AsyncOpenAI(api_key=OPENAI_API_KEY)

app = FastAPI(title="AI Customer Service Support Agent")
api_router = APIRouter(prefix="/api")

# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------
class LoginIn(BaseModel):
    email: EmailStr
    password: str

class TokenOut(BaseModel):
    token: str
    user: Dict[str, Any]

class UserOut(BaseModel):
    id: str
    email: EmailStr
    name: str
    role: str

class AppointmentIn(BaseModel):
    customer_name: str
    customer_email: EmailStr
    customer_phone: str
    reason: str
    slot_start: str  # ISO datetime
    duration_minutes: int = 30

class AppointmentStatusUpdate(BaseModel):
    status: str  # scheduled, completed, cancelled

class ComplaintReplyIn(BaseModel):
    reply: str
    status: Optional[str] = None  # in_progress, resolved

class SlotConfigIn(BaseModel):
    business_hours_start: str = "09:00"
    business_hours_end: str = "17:00"
    slot_duration_minutes: int = 30
    working_days: List[int] = [0, 1, 2, 3, 4]  # Mon-Fri (Python weekday)

class DemoChatIn(BaseModel):
    transcript: str

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()

def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False

def make_token(user: Dict[str, Any]) -> str:
    payload = {
        "sub": user["id"],
        "email": user["email"],
        "role": user["role"],
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
    }
    return pyjwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)

async def get_current_user(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing token")
    token = authorization.split(" ", 1)[1]
    try:
        payload = pyjwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user

def now_utc() -> datetime:
    return datetime.now(timezone.utc)

def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()

# ---------------------------------------------------------------------------
# Startup: seed admin + default slot config
# ---------------------------------------------------------------------------
@app.on_event("startup")
async def on_startup():
    # Seed admin user (idempotent)
    existing = await db.users.find_one({"email": ADMIN_EMAIL})
    if not existing:
        admin = {
            "id": str(uuid.uuid4()),
            "email": ADMIN_EMAIL,
            "name": "Admin",
            "role": "admin",
            "password_hash": hash_password(ADMIN_PASSWORD),
            "created_at": iso(now_utc()),
        }
        await db.users.insert_one(admin)
        logger.info("Seeded admin user")
    # Seed default slot config
    cfg = await db.settings.find_one({"_key": "slot_config"})
    if not cfg:
        await db.settings.insert_one({
            "_key": "slot_config",
            "business_hours_start": "09:00",
            "business_hours_end": "17:00",
            "slot_duration_minutes": 30,
            "working_days": [0, 1, 2, 3, 4],
        })
    # Indexes
    await db.appointments.create_index("slot_start")
    await db.calls.create_index("call_sid", unique=True)
    await db.complaints.create_index("created_at")

@app.on_event("shutdown")
async def on_shutdown():
    mongo_client.close()

# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------
@api_router.post("/auth/login", response_model=TokenOut)
async def login(body: LoginIn):
    user = await db.users.find_one({"email": body.email})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    user_pub = {"id": user["id"], "email": user["email"], "name": user["name"], "role": user["role"]}
    return {"token": make_token(user_pub), "user": user_pub}

@api_router.get("/auth/me", response_model=UserOut)
async def me(user: Dict[str, Any] = Depends(get_current_user)):
    return user

# ---------------------------------------------------------------------------
# Slot configuration & availability
# ---------------------------------------------------------------------------
async def get_slot_config() -> Dict[str, Any]:
    cfg = await db.settings.find_one({"_key": "slot_config"}, {"_id": 0})
    return cfg or {
        "business_hours_start": "09:00",
        "business_hours_end": "17:00",
        "slot_duration_minutes": 30,
        "working_days": [0, 1, 2, 3, 4],
    }

@api_router.get("/settings/slots")
async def get_settings_slots(user: Dict[str, Any] = Depends(get_current_user)):
    return await get_slot_config()

@api_router.put("/settings/slots")
async def update_settings_slots(body: SlotConfigIn, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in ("admin", "manager"):
        raise HTTPException(status_code=403, detail="Forbidden")
    update = body.model_dump()
    await db.settings.update_one({"_key": "slot_config"}, {"$set": update}, upsert=True)
    return {"ok": True, **update}

@api_router.get("/slots/available")
async def slots_available(date_str: str):
    """date_str format YYYY-MM-DD. Returns list of available slot start ISO strings."""
    try:
        d = date.fromisoformat(date_str)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid date format, use YYYY-MM-DD")
    cfg = await get_slot_config()
    if d.weekday() not in cfg["working_days"]:
        return {"date": date_str, "slots": []}
    sh, sm = map(int, cfg["business_hours_start"].split(":"))
    eh, em = map(int, cfg["business_hours_end"].split(":"))
    duration = int(cfg["slot_duration_minutes"])
    start_dt = datetime.combine(d, dtime(sh, sm), tzinfo=timezone.utc)
    end_dt = datetime.combine(d, dtime(eh, em), tzinfo=timezone.utc)
    # Existing appointments for that day
    day_start = datetime.combine(d, dtime(0, 0), tzinfo=timezone.utc)
    day_end = day_start + timedelta(days=1)
    booked = await db.appointments.find(
        {"slot_start_dt": {"$gte": day_start, "$lt": day_end}, "status": {"$in": ["scheduled"]}},
        {"_id": 0, "slot_start_dt": 1},
    ).to_list(length=200)
    booked_set = {b["slot_start_dt"].isoformat() for b in booked}
    slots = []
    cur = start_dt
    now = now_utc()
    while cur + timedelta(minutes=duration) <= end_dt:
        if cur > now and cur.isoformat() not in booked_set:
            slots.append(cur.isoformat())
        cur += timedelta(minutes=duration)
    return {"date": date_str, "slots": slots}

# ---------------------------------------------------------------------------
# Appointments
# ---------------------------------------------------------------------------
@api_router.post("/appointments")
async def create_appointment(body: AppointmentIn):
    try:
        slot_dt = datetime.fromisoformat(body.slot_start.replace("Z", "+00:00"))
        if slot_dt.tzinfo is None:
            slot_dt = slot_dt.replace(tzinfo=timezone.utc)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid slot_start")
    # Conflict check
    conflict = await db.appointments.find_one({"slot_start_dt": slot_dt, "status": "scheduled"})
    if conflict:
        raise HTTPException(status_code=409, detail="Slot no longer available")
    appt = {
        "id": str(uuid.uuid4()),
        "customer_name": body.customer_name,
        "customer_email": body.customer_email,
        "customer_phone": body.customer_phone,
        "reason": body.reason,
        "slot_start": iso(slot_dt),
        "slot_start_dt": slot_dt,
        "duration_minutes": body.duration_minutes,
        "status": "scheduled",
        "created_at": iso(now_utc()),
        "confirmation_code": "APT-" + uuid.uuid4().hex[:8].upper(),
    }
    await db.appointments.insert_one(appt)
    appt.pop("slot_start_dt", None)
    appt.pop("_id", None)
    return appt

@api_router.get("/appointments")
async def list_appointments(
    user: Dict[str, Any] = Depends(get_current_user),
    status: Optional[str] = None,
    date_str: Optional[str] = None,
):
    q: Dict[str, Any] = {}
    if status:
        q["status"] = status
    if date_str:
        try:
            d = date.fromisoformat(date_str)
            ds = datetime.combine(d, dtime(0, 0), tzinfo=timezone.utc)
            de = ds + timedelta(days=1)
            q["slot_start_dt"] = {"$gte": ds, "$lt": de}
        except Exception:
            pass
    docs = await db.appointments.find(q, {"_id": 0, "slot_start_dt": 0}).sort("slot_start", 1).to_list(length=500)
    return docs

@api_router.patch("/appointments/{appt_id}")
async def update_appointment(appt_id: str, body: AppointmentStatusUpdate, user: Dict[str, Any] = Depends(get_current_user)):
    res = await db.appointments.update_one({"id": appt_id}, {"$set": {"status": body.status}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"ok": True}

# ---------------------------------------------------------------------------
# Twilio voice webhooks
# ---------------------------------------------------------------------------
SYSTEM_PROMPT = (
    "You are Aria, a friendly and professional AI customer service representative for the company. "
    "You help customers with two things: (1) booking appointments by collecting their name, email, "
    "phone number, and preferred date/time, then confirming; (2) recording complaints or support "
    "issues, asking for their name, contact info, and a clear description of the problem. "
    "Keep every response under 30 words, conversational, and end with a clear question. "
    "Never read URLs aloud. If the caller asks for a human, acknowledge and tell them a manager will reach out."
)

async def _ai_reply(call_sid: str, user_text: str) -> str:
    """Append user message, call OpenAI, append assistant message, return reply."""
    call_doc = await db.calls.find_one({"call_sid": call_sid}, {"_id": 0})
    history = (call_doc or {}).get("messages", [])
    messages = [{"role": "system", "content": SYSTEM_PROMPT}] + [
        {"role": m["role"], "content": m["content"]} for m in history
    ] + [{"role": "user", "content": user_text}]
    try:
        resp = await openai_client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=messages,
            max_tokens=120,
            temperature=0.6,
        )
        reply = resp.choices[0].message.content.strip()
    except Exception as e:
        logger.exception("OpenAI error: %s", e)
        reply = "I'm sorry, I'm having trouble right now. Could you please repeat that?"
    new_messages = history + [
        {"role": "user", "content": user_text, "ts": iso(now_utc())},
        {"role": "assistant", "content": reply, "ts": iso(now_utc())},
    ]
    await db.calls.update_one(
        {"call_sid": call_sid},
        {"$set": {"messages": new_messages, "updated_at": iso(now_utc())}},
        upsert=True,
    )
    return reply

@api_router.post("/voice/incoming")
async def voice_incoming(request: Request):
    form = await request.form()
    call_sid = form.get("CallSid", "")
    from_num = form.get("From", "")
    to_num = form.get("To", "")
    logger.info("Incoming call %s from %s", call_sid, from_num)

    await db.calls.update_one(
        {"call_sid": call_sid},
        {
            "$setOnInsert": {
                "call_sid": call_sid,
                "from_number": from_num,
                "to_number": to_num,
                "started_at": iso(now_utc()),
                "messages": [],
                "status": "in_progress",
                "recording_url": None,
            }
        },
        upsert=True,
    )

    greeting = "Hello! Thanks for calling. I'm Aria, your A I assistant. I can help you book an appointment or take down a support request. How can I help you today?"
    # Save greeting into history
    await db.calls.update_one(
        {"call_sid": call_sid},
        {"$push": {"messages": {"role": "assistant", "content": greeting, "ts": iso(now_utc())}}},
    )

    vr = VoiceResponse()
    vr.say(greeting, voice="Polly.Joanna")
    gather = Gather(
        input="speech",
        action=f"{PUBLIC_BASE_URL}/api/voice/process",
        method="POST",
        speech_timeout="auto",
        timeout=6,
        language="en-US",
    )
    vr.append(gather)
    vr.redirect(f"{PUBLIC_BASE_URL}/api/voice/incoming")
    # NOTE: recording is configured via Twilio number "Record" setting; recording URL also delivered via /voice/status
    return Response(content=str(vr), media_type="application/xml")

@api_router.post("/voice/process")
async def voice_process(request: Request):
    form = await request.form()
    call_sid = form.get("CallSid", "")
    speech = (form.get("SpeechResult") or "").strip()

    vr = VoiceResponse()

    if not speech:
        vr.say("I didn't catch that. Could you please repeat?", voice="Polly.Joanna")
        gather = Gather(
            input="speech",
            action=f"{PUBLIC_BASE_URL}/api/voice/process",
            method="POST",
            speech_timeout="auto",
            timeout=6,
            language="en-US",
        )
        vr.append(gather)
        vr.redirect(f"{PUBLIC_BASE_URL}/api/voice/incoming")
        return Response(content=str(vr), media_type="application/xml")

    reply = await _ai_reply(call_sid, speech)

    # Detect goodbye
    lowered = speech.lower()
    end_now = any(w in lowered for w in ["goodbye", "bye bye", "that's all", "thats all", "thank you bye", "hang up"])

    vr.say(reply, voice="Polly.Joanna")
    if end_now:
        vr.say("Thank you for calling. Have a great day!", voice="Polly.Joanna")
        vr.hangup()
    else:
        gather = Gather(
            input="speech",
            action=f"{PUBLIC_BASE_URL}/api/voice/process",
            method="POST",
            speech_timeout="auto",
            timeout=6,
            language="en-US",
        )
        vr.append(gather)
        vr.redirect(f"{PUBLIC_BASE_URL}/api/voice/incoming")
    return Response(content=str(vr), media_type="application/xml")

@api_router.post("/voice/status")
async def voice_status(request: Request):
    form = await request.form()
    call_sid = form.get("CallSid", "")
    call_status = form.get("CallStatus", "")
    duration = form.get("CallDuration", "0")
    recording_url = form.get("RecordingUrl") or form.get("RecordingUri")
    update: Dict[str, Any] = {"status": call_status, "duration_seconds": int(duration or 0), "ended_at": iso(now_utc())}
    if recording_url:
        update["recording_url"] = recording_url
    await db.calls.update_one({"call_sid": call_sid}, {"$set": update}, upsert=False)

    # Auto-extract complaint if call had any user messages mentioning issue keywords
    call_doc = await db.calls.find_one({"call_sid": call_sid}, {"_id": 0})
    if call_doc and call_doc.get("messages"):
        await _maybe_create_complaint(call_doc)
    return PlainTextResponse("ok")

@api_router.post("/voice/recording")
async def voice_recording(request: Request):
    """Optional Twilio recording-status callback."""
    form = await request.form()
    call_sid = form.get("CallSid", "")
    recording_url = form.get("RecordingUrl", "")
    if call_sid and recording_url:
        await db.calls.update_one({"call_sid": call_sid}, {"$set": {"recording_url": recording_url}})
    return PlainTextResponse("ok")

async def _maybe_create_complaint(call_doc: Dict[str, Any]):
    """Use OpenAI to summarise the call and create a complaint record if the caller raised an issue."""
    transcript_lines = []
    for m in call_doc["messages"]:
        role = "Customer" if m["role"] == "user" else "Aria"
        transcript_lines.append(f"{role}: {m['content']}")
    transcript = "\n".join(transcript_lines)
    if not transcript.strip():
        return
    try:
        resp = await openai_client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[
                {"role": "system", "content": (
                    "You analyse customer service call transcripts. Reply ONLY with a JSON object with keys: "
                    "is_complaint (boolean), category (string: appointment|billing|product|service|other), "
                    "severity (string: low|medium|high), customer_name (string or empty), "
                    "summary (string, <= 200 chars)."
                )},
                {"role": "user", "content": transcript},
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=200,
        )
        data = json.loads(resp.choices[0].message.content)
    except Exception as e:
        logger.warning("Complaint extraction failed: %s", e)
        return
    if not data.get("is_complaint"):
        return
    complaint = {
        "id": str(uuid.uuid4()),
        "call_sid": call_doc["call_sid"],
        "customer_name": data.get("customer_name") or "Unknown",
        "customer_phone": call_doc.get("from_number", ""),
        "category": data.get("category", "other"),
        "severity": data.get("severity", "medium"),
        "summary": data.get("summary", ""),
        "transcript": transcript,
        "status": "open",
        "reply": None,
        "replied_at": None,
        "replied_by": None,
        "created_at": iso(now_utc()),
    }
    await db.complaints.insert_one(complaint)

# ---------------------------------------------------------------------------
# Calls (admin)
# ---------------------------------------------------------------------------
@api_router.get("/calls")
async def list_calls(user: Dict[str, Any] = Depends(get_current_user), limit: int = 100):
    docs = await db.calls.find({}, {"_id": 0}).sort("started_at", -1).to_list(length=limit)
    return docs

@api_router.get("/calls/{call_sid}")
async def get_call(call_sid: str, user: Dict[str, Any] = Depends(get_current_user)):
    doc = await db.calls.find_one({"call_sid": call_sid}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Not found")
    return doc

# ---------------------------------------------------------------------------
# Complaints (admin)
# ---------------------------------------------------------------------------
@api_router.get("/complaints")
async def list_complaints(user: Dict[str, Any] = Depends(get_current_user), status: Optional[str] = None):
    q: Dict[str, Any] = {}
    if status:
        q["status"] = status
    docs = await db.complaints.find(q, {"_id": 0}).sort("created_at", -1).to_list(length=300)
    return docs

@api_router.patch("/complaints/{cid}")
async def update_complaint(cid: str, body: ComplaintReplyIn, user: Dict[str, Any] = Depends(get_current_user)):
    update: Dict[str, Any] = {}
    if body.reply:
        update["reply"] = body.reply
        update["replied_at"] = iso(now_utc())
        update["replied_by"] = user["email"]
    if body.status:
        update["status"] = body.status
    if not update:
        raise HTTPException(status_code=400, detail="Nothing to update")
    res = await db.complaints.update_one({"id": cid}, {"$set": update})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    doc = await db.complaints.find_one({"id": cid}, {"_id": 0})
    return doc

# ---------------------------------------------------------------------------
# Stats (admin)
# ---------------------------------------------------------------------------
@api_router.get("/stats")
async def stats(user: Dict[str, Any] = Depends(get_current_user)):
    today = datetime.combine(now_utc().date(), dtime(0, 0), tzinfo=timezone.utc)
    tomorrow = today + timedelta(days=1)
    total_calls = await db.calls.count_documents({})
    appts_today = await db.appointments.count_documents({"slot_start_dt": {"$gte": today, "$lt": tomorrow}})
    open_complaints = await db.complaints.count_documents({"status": "open"})
    total_appts = await db.appointments.count_documents({})
    return {
        "total_calls": total_calls,
        "appointments_today": appts_today,
        "open_complaints": open_complaints,
        "total_appointments": total_appts,
        "phone_number": TWILIO_PHONE_NUMBER,
    }

# ---------------------------------------------------------------------------
# Browser Demo: Whisper STT + GPT + TTS
# ---------------------------------------------------------------------------
@api_router.post("/demo/transcribe")
async def demo_transcribe(audio: UploadFile = File(...)):
    raw = await audio.read()
    bio = io.BytesIO(raw)
    bio.name = audio.filename or "audio.webm"
    try:
        tr = await openai_client.audio.transcriptions.create(
            model="whisper-1",
            file=(bio.name, bio, audio.content_type or "audio/webm"),
        )
        return {"transcript": tr.text}
    except Exception as e:
        logger.exception("Whisper error")
        raise HTTPException(status_code=500, detail=f"Transcription failed: {e}")

@api_router.post("/demo/chat")
async def demo_chat(body: DemoChatIn):
    try:
        resp = await openai_client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": body.transcript},
            ],
            max_tokens=120,
            temperature=0.6,
        )
        return {"reply": resp.choices[0].message.content.strip()}
    except Exception as e:
        logger.exception("Chat error")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/demo/tts")
async def demo_tts(body: DemoChatIn):
    """Returns audio/mpeg bytes for the given text (using `transcript` field)."""
    try:
        speech = await openai_client.audio.speech.create(
            model="tts-1",
            voice="alloy",
            input=body.transcript,
            response_format="mp3",
        )
        audio_bytes = speech.read() if hasattr(speech, "read") else speech.content
        return StreamingResponse(io.BytesIO(audio_bytes), media_type="audio/mpeg")
    except Exception as e:
        logger.exception("TTS error")
        raise HTTPException(status_code=500, detail=str(e))

# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
@api_router.get("/")
async def root():
    return {"service": "AI Customer Service Support Agent", "status": "ok"}

# Mount router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
