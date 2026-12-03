"""Load test ระบบเบิกค่าสอน (API Gateway + Lambda + Cognito) แบบผู้ใช้ทั่วไป

พฤติกรรมของผู้ใช้หนึ่งคน:
  เข้าสู่ระบบ -> เปิดแดชบอร์ด (GET /claims + GET /schedule?month&sessionId) ครั้งแรก
  จากนั้นวนทำ (พัก 1-3 วินาทีระหว่างคลิก):
    GET  /claims          ดูรายการคำขอของฉัน       40%
    GET  /claims/{id}     เปิดดูคำขอหนึ่งใบ          40%
    POST /schedule        เพิ่มคาบสอนในปฏิทิน       20%  (room = LOADTEST ลบด้วย cleanup.sql)

จำนวนผู้ใช้เพิ่มเองเป็นขั้น: 10 -> 20 -> 40 (ขั้นละ 2 นาที) -> 80 (6 นาที) รวม 12 นาที ไม่เกิน 80

รัน (PowerShell):
  $env:LT_PASSWORD = '...'          # รหัสของบัญชีทดสอบ (ทุกบัญชีใช้รหัสเดียวกัน)
  locust -f my_locustfile.py --host https://39eee8bl4b.execute-api.us-east-1.amazonaws.com --csv run1 --csv-full-history
  เปิด http://localhost:8089 แล้วกด Start (ไม่ต้องใส่จำนวนผู้ใช้)
"""
import datetime as dt
import itertools
import os
import random
import threading
import time

import requests
from locust import HttpUser, LoadTestShape, between, task

REGION = os.environ.get("REGION", "us-east-1")
CLIENT_ID = os.environ.get("CLIENT_ID", "5ikoqjohoavik8c91f3ph9qeck")
PASSWORD = os.environ.get("LT_PASSWORD")
TOKEN = os.environ.get("LT_TOKEN")  # ทางลัด: ID token ที่ copy มาจากเว็บ (ใช้ได้ 1 ชั่วโมง)
MONTH = os.environ.get("LT_MONTH", "2026-11")
SESSION_ID = int(os.environ.get("LT_SESSION_ID", "1"))  # 1 = ภาคปกติ
TAG = "LOADTEST"

# บัญชีทดสอบที่มีอยู่แล้วใน user_information (ไม่ใช่ผู้ใช้จริง ไม่ใช่ admin)
DEFAULT_ACCOUNTS = [
    "teacher@cookierun.test", "teacher2@cookierun.test", "ins_1@test",
    "ta@cookierun.test", "ta_1@test", "ta_2@test",
    "student@cookierun.test", "student_helper_1@test",
]


def _load_accounts():
    if TOKEN:
        return ["token-from-browser"]
    if os.environ.get("LT_EMAILS"):
        return [e.strip() for e in os.environ["LT_EMAILS"].split(",") if e.strip()]
    return DEFAULT_ACCOUNTS


ACCOUNTS = _load_accounts()
_next_account = itertools.cycle(ACCOUNTS)
_tokens = {}
_lock = threading.Lock()

# POST /schedule ตอบ 409 ถ้าเวลาทับคาบเดิมของบัญชีเดียวกัน จึงให้แต่ละบัญชีใช้ช่องเวลาไม่ซ้ำ:
# ช่องที่ n = วันที่ BASE + n//8 เวลา 08:00 + (n%8) ชั่วโมง ยาว 50 นาที
# BASE เลื่อนไป 60 วันทุกครั้งที่เริ่ม Locust ใหม่ รอบใหม่จึงไม่ชนกับรอบเก่าที่ยังไม่ได้ลบ
_RUN = int(time.time() // 60) % 1000
BASE = dt.datetime(2030, 1, 1, 8, 0) + dt.timedelta(days=60 * _RUN)
_slot_counters = {}


def next_slot(account):
    with _lock:
        n = _slot_counters.get(account, 0)
        _slot_counters[account] = n + 1
    start = BASE + dt.timedelta(days=n // 8, hours=n % 8)
    return start, start + dt.timedelta(minutes=50)


def id_token(email):
    """ขอ token จาก Cognito ครั้งเดียวต่อบัญชี แล้วใช้ซ้ำ (ไม่นับในสถิติของ Locust)"""
    if TOKEN:
        return TOKEN.removeprefix("Bearer ").strip()
    with _lock:
        if email in _tokens:
            return _tokens[email]
        if not PASSWORD:
            raise RuntimeError("ต้องตั้ง LT_PASSWORD ก่อนรัน")
        r = requests.post(
            f"https://cognito-idp.{REGION}.amazonaws.com/",
            headers={
                "Content-Type": "application/x-amz-json-1.1",
                "X-Amz-Target": "AWSCognitoIdentityProviderService.InitiateAuth",
            },
            json={
                "AuthFlow": "USER_PASSWORD_AUTH",
                "ClientId": CLIENT_ID,
                "AuthParameters": {"USERNAME": email, "PASSWORD": PASSWORD},
            },
            timeout=15,
        )
        if r.status_code != 200:
            raise RuntimeError(f"login {email} ไม่ผ่าน: {r.status_code} {r.text[:200]}")
        tok = r.json()["AuthenticationResult"]["IdToken"]
        _tokens[email] = tok
        return tok


class StaffUser(HttpUser):
    """อาจารย์ / TA / นักศึกษาช่วยงาน ที่เปิดดูคำขอและบันทึกคาบสอน"""

    wait_time = between(1, 3)

    def on_start(self):
        self.account = next(_next_account)
        self.client.headers["Authorization"] = f"Bearer {id_token(self.account)}"
        self.claim_ids = []
        self.courses = []
        # เปิดแดชบอร์ดครั้งแรก: หน้าเว็บโหลดรายการคำขอและปฏิทินของเดือนนี้
        self.list_claims()
        with self.client.get(f"/schedule?month={MONTH}&sessionId={SESSION_ID}",
                             name="GET /schedule", catch_response=True) as r:
            if r.ok:
                self.courses = r.json()["data"].get("allCourses") or []

    @task(4)
    def list_claims(self):
        with self.client.get("/claims", name="GET /claims", catch_response=True) as r:
            if r.ok:
                self.claim_ids = [c["claimId"] for c in r.json()["data"]]

    @task(4)
    def claim_detail(self):
        if not self.claim_ids:
            return self.list_claims()
        self.client.get(f"/claims/{random.choice(self.claim_ids)}", name="GET /claims/{id}")

    @task(2)
    def add_period(self):
        if not self.courses:
            return self.list_claims()
        c = random.choice(self.courses)
        start, end = next_slot(self.account)
        self.client.post(
            "/schedule",
            name="POST /schedule",
            json={
                "courseId": c["courseId"],
                "sessionId": c["sessionId"],
                "startTime": start.isoformat(timespec="seconds"),
                "endTime": end.isoformat(timespec="seconds"),
                "description": "lecture",
                "room": TAG,
            },
        )


class StepLoad(LoadTestShape):
    # (วินาทีที่ขั้นนี้จบ, จำนวนผู้ใช้): 10/20/40 ขั้นละ 2 นาที แล้ว 80 คนอีก 6 นาที รวม 12 นาที
    steps = [(120, 10), (240, 20), (360, 40), (720, 80)]
    spawn_rate = 5

    def tick(self):
        t = self.get_run_time()
        for end, users in self.steps:
            if t < end:
                return (users, self.spawn_rate)
        return None
