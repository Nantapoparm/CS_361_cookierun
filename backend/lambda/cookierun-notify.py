import logging
import os
import re

import boto3

log = logging.getLogger(__name__)
log.setLevel(logging.INFO)  # Lambda root logger เริ่มที่ WARNING ต้องตั้งเองจึงจะเห็น log.info

_sns = None


def _client():
    global _sns
    if _sns is None:
        _sns = boto3.client("sns")
    return _sns


# ---------------------------------------------------------------- ตัวช่วยจัดรูปแบบ
def _s(value):
    return "" if value is None else str(value).strip()


def _fmt_hours(value):
    """'12.00' -> '12', '2.50' -> '2.5' (ไม่ได้ค่าเป็นตัวเลข -> '-')"""
    try:
        return f"{float(value):g}"
    except (TypeError, ValueError):
        return "-"


def _clean_subject(text):
    """Subject ของ SNS ต้องเป็น ASCII ที่พิมพ์ได้ ไม่เกิน 100 ตัวอักษร
    (ข้อความภาษาไทยทั้งหมดจึงอยู่ในเนื้ออีเมลแทน)"""
    text = re.sub(r"[^\x20-\x7e]", "", text).strip()
    return text[:100] or "Notification"


# ---------------------------------------------------------------- ตัวสร้างข้อความ
def _build_claim_submitted(e):
    claim_no = _s(e.get("claimNo")) or "-"
    resubmit = bool(e.get("isResubmit"))
    course_id = _s(e.get("courseId"))
    course = f"{course_id} {_s(e.get('courseName'))}".strip() or "-"

    subject = f"{'Resubmitted' if resubmit else 'New'} claim {claim_no}"
    if course_id:
        subject += f" - {course_id}"

    lines = [
        "มีคำขอเบิกค่าตอบแทนที่ยื่นใหม่หลังแก้ไข" if resubmit else "มีคำขอเบิกค่าตอบแทนใหม่",
        "",
        f"เลขที่คำขอ: {claim_no}",
        f"ผู้ยื่น: {_s(e.get('requesterName')) or '-'}",
        f"วิชา: {course}",
        f"ชั่วโมงรวม: {_fmt_hours(e.get('totalHours'))} ชม.",
        "",
        "กรุณาเข้าระบบเพื่อตรวจคำขอ",
    ]
    return _clean_subject(subject), "\n".join(lines)


_BUILDERS = {
    "claim_submitted": _build_claim_submitted,
}


# ---------------------------------------------------------------- handler
def lambda_handler(event, context):
    event = event if isinstance(event, dict) else {}
    kind = event.get("type")
    builder = _BUILDERS.get(kind)
    if builder is None:
        log.error("ไม่รู้จัก type=%r ข้ามการแจ้งเตือน", kind)
        return {"sent": False, "reason": "unknown_type"}

    topic_arn = os.environ.get("NEW_CLAIM_TOPIC_ARN")
    if not topic_arn:
        log.error("ยังไม่ได้ตั้งค่า env NEW_CLAIM_TOPIC_ARN")
        return {"sent": False, "reason": "no_topic"}

    subject, message = builder(event)
    # ถ้า publish พัง ปล่อย exception ออกไปให้ Lambda retry (async)
    resp = _client().publish(TopicArn=topic_arn, Subject=subject, Message=message)
    log.info("ส่งแจ้งเตือน %s แล้ว messageId=%s", subject, resp.get("MessageId"))
    return {"sent": True, "messageId": resp.get("MessageId")}