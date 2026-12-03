import json
import logging
from decimal import Decimal
import os

import boto3
from botocore.config import Config

from db import run_auth, ok, parse_json_body, ApiError
from validation import (
    STATUS_RETURNED,
    path_claim_id,
    load_owned_claim,
    get_user,
    get_offering,
    get_rate,
    get_rule,
    find_already_claimed_week,
    term_hours_used,
    parse_print_method,
    print_status_id,
    apply_transition,
    build_claims,
)

log = logging.getLogger(__name__)

_lambda_client = None


def lambda_handler(event, context):
    return run_auth(event, lambda conn, auth: _submit(conn, auth, event))


def _submit(conn, auth, event):
    user_id = auth["userId"]
    claim_id = path_claim_id(event)
    body = parse_json_body(event)

    # 1. ตรวจสอบและรับค่า printMethod (sign_with_staff หรือ self_print)
    print_method = parse_print_method(body.get("printMethod"))
    p_status_id = print_status_id(print_method)

    # 2. ล็อกแถว claim และ user เพื่อป้องกัน Race Condition ตอนยื่นพร้อมกัน
    claim = load_owned_claim(conn, claim_id, user_id, for_update=True)
    user = get_user(conn, user_id, for_update=True)

    # จำสถานะก่อนเปลี่ยน: ใช้บอกเจ้าหน้าที่ว่าเป็นคำขอที่ยื่นใหม่หลังถูกตีกลับ (FB-06)
    is_resubmit = claim.get("statusId") == STATUS_RETURNED

    # 3. ตรวจสอบว่ามีรายการงานในคำขอนี้หรือไม่
    with conn.cursor() as cur:
        cur.execute(
            """SELECT DISTINCT offeringId, sessionId 
               FROM work_information 
               WHERE claimId = %s""",
            (claim_id,),
        )
        offering_rows = cur.fetchall()

    if not offering_rows:
        raise ApiError(400, "ยังไม่มีรายการงานในคำขอนี้ ไม่สามารถยื่นได้")

    offering_id = offering_rows[0]["offeringId"]
    session_id = offering_rows[0]["sessionId"]

    # 4. FIX-02: ตรวจสอบว่ามีการเบิกซ้ำสัปดาห์และวิชาเดียวกันในคำขออื่นหรือไม่
    duplicate_week_date = find_already_claimed_week(conn, claim_id, user_id)
    if duplicate_week_date:
        raise ApiError(
            409,
            f"สัปดาห์ของวันที่ {duplicate_week_date} ในวิชานี้เคยถูกยื่นเบิกไปแล้วในคำขออื่น",
        )

    # 5. FIX-01: ตรวจสอบอัตราค่าตอบแทนและกฎเพดานชั่วโมง/เงิน
    offering = get_offering(conn, offering_id)
    role_id = user["roleId"]

    rate_row = get_rate(conn, session_id, role_id)
    if not rate_row:
        raise ApiError(400, "ไม่พบอัตราค่าตอบแทนสำหรับบทบาทนี้ในโครงการที่เลือก")

    rate_per_hour = Decimal(str(rate_row["compensationPerHour"]))

    rule_row = get_rule(conn, session_id, role_id)
    max_hours = Decimal(str(rule_row["maxHoursPerTerm"])) if rule_row and rule_row.get("maxHoursPerTerm") else None
    max_amount_per_day = Decimal(str(rule_row["maxAmountPerDay"])) if rule_row and rule_row.get("maxAmountPerDay") else None

    # 6. คำนวณชั่วโมงและยอดเงินในคำขอนี้
    with conn.cursor() as cur:
        cur.execute(
            """SELECT workDate, hours
               FROM work_information
               WHERE claimId = %s""",
            (claim_id,),
        )
        items = cur.fetchall()

    claim_hours = sum(
        (Decimal(str(item["hours"])) for item in items),
        Decimal("0.00")
    )

    # 6.1 ตรวจเพดานชั่วโมงรวมต่อภาคการศึกษา "ของวิชานี้"
    if max_hours:
        used_hours = term_hours_used(
            conn,
            user_id,
            session_id,
            offering["semester"],
            offering["academicYear"],
            exclude_claim_id=claim_id,
            offering_id=offering_id,
        )
        if (used_hours + claim_hours) > max_hours:
            raise ApiError(
                400,
                f"จำนวนชั่วโมงเบิกรวมในวิชานี้ ({used_hours + claim_hours} ชม.) เกินเพดานสูงสุด ({max_hours} ชม.)",
            )

    # 6.2 ตรวจสอบยอดเงินต่อวัน
    if max_amount_per_day:
        daily_amounts = {}
        for item in items:
            w_date = item["workDate"]
            hrs = Decimal(str(item["hours"]))
            daily_amounts[w_date] = daily_amounts.get(
                w_date, Decimal("0.00")
            ) + (hrs * rate_per_hour)

            if daily_amounts[w_date] > max_amount_per_day:
                raise ApiError(
                    400,
                    f"ยอดเงินเบิกในวันที่ {w_date} เกินเพดานสูงสุดต่อวัน ({max_amount_per_day:,.2f} บาท)",
                )

    # 7. อัปเดตช่องทางยื่นเอกสาร (printStatus)
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE claims SET printStatus = %s WHERE claimId = %s",
            (p_status_id, claim_id),
        )

    # 8. เปลี่ยนสถานะเป็น submitted ผ่าน State Machine
    # บันทึก dayClaim (วันที่และเวลายื่น เวลาไทย) + Audit Log
    apply_transition(
        conn,
        claim_id=claim_id,
        action="submit",
        actor_user_id=user_id,
        actor_is_admin=auth["isAdmin"],
        stamp_day=True,
    )

    conn.commit()

    # 9. ดึงข้อมูลคำขอที่ยื่นเสร็จแล้วส่งกลับตามรูปแบบ Swagger
    data = build_claims(conn, [claim_id])[0]

    # 10. FB-06: แจ้งเจ้าหน้าที่ (หลัง commit เท่านั้น และห้ามทำให้การยื่นล้ม)
    _notify_submitted(claim_id, data, is_resubmit)

    return ok(200, data)


# ---------------------------------------------------------------- FB-06: แจ้งเตือนเจ้าหน้าที่
def _notify_client():
    """boto3 client สำหรับเรียก Lambda โดยตั้ง timeout สั้น ๆ
    ถ้า VPC Endpoint/NAT ยังไม่พร้อม จะได้ไม่ค้างจนผู้ใช้เห็น error ทั้งที่ยื่นสำเร็จไปแล้ว
    (worst case ~2 วินาที ไม่ retry)"""
    global _lambda_client
    if _lambda_client is None:
        _lambda_client = boto3.client(
            "lambda",
            config=Config(
                connect_timeout=2,
                read_timeout=2,
                retries={"max_attempts": 0},
            ),
        )
    return _lambda_client


def _notify_submitted(claim_id, data, is_resubmit):
    """เรียก cookierun-notify แบบ async (InvocationType=Event) ให้ส่งอีเมลแจ้งเจ้าหน้าที่
    ทำแบบ best-effort: ไม่ตั้ง env = ข้าม, เกิดข้อผิดพลาดอะไรก็แค่ log แล้วไปต่อ
    (ห้าม raise เพราะ run_auth จะ rollback และตอบ 500 ทั้งที่คำขอยื่นสำเร็จไปแล้ว)"""
    function_name = os.environ.get("NOTIFY_FUNCTION_NAME")
    if not function_name:
        return
    try:
        payload = {
            "type": "claim_submitted",
            "claimNo": data.get("id") or f"c{claim_id:03d}",
            "requesterName": data.get("requesterName"),
            "courseId": data.get("courseId"),
            "courseName": data.get("courseName"),
            "totalHours": str(data["totalHours"]) if data.get("totalHours") is not None else None,
            "isResubmit": bool(is_resubmit),
        }
        resp = _notify_client().invoke(
            FunctionName=function_name,
            InvocationType="Event",
            Payload=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        )
        if resp.get("StatusCode") != 202:
            log.warning("เรียก %s ได้สถานะ %s (คาดว่า 202)", function_name, resp.get("StatusCode"))
    except Exception:
        log.exception("แจ้งเตือนเจ้าหน้าที่ไม่สำเร็จ claim=%s (การยื่นสำเร็จตามปกติ)", claim_id)