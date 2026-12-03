"""สร้าง out/seed.sql: ข้อมูลทดสอบสำหรับ load test ให้บัญชีทดสอบที่มีอยู่แล้วในระบบ

ใช้:  python make_seed_sql.py [--claims-per-user 27] [--periods-per-user 30]
แล้วรัน out/seed.sql กับ RDS (cs361_compensation)

บัญชีที่ใช้ (มีอยู่แล้วใน user_information และ Cognito ไม่ใช่ผู้ใช้จริง ไม่ใช่ admin): 8 บัญชี
ข้อมูลที่สร้าง (ค่าเริ่มต้น):
  claims             216 แถว  สถานะคละ (ร่าง / รอตรวจ / อนุมัติ / ส่งกลับ / ไม่อนุมัติ / จ่ายแล้ว)
  work_information   648 แถว  3 รายการต่อคำขอ  Remark = 'LOADTEST'
  teaching_histories 240 แถว  คาบสอนเดือน 2026-11 / 2026-12  room = 'LOADTEST'

ไม่สร้างหรือแก้ user_information และใช้รายวิชาที่มีอยู่แล้วใน course_offerings
ทุกแถวติดป้าย LOADTEST จึงลบออกได้ด้วย cleanup.sql โดยไม่แตะข้อมูลอื่นของบัญชีเดียวกัน
"""
import argparse
import pathlib
import sys

sys.stdout.reconfigure(encoding="utf-8")
HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "out"
TAG = "LOADTEST"

# userId ใน user_information -> อีเมลใน Cognito (ตรวจแล้ว 2026-11-18)
TEST_USERS = {
    "2": "teacher@cookierun.test",          # Instructor
    "5": "teacher2@cookierun.test",         # Instructor
    "6": "ins_1@test",                      # Instructor
    "1": "ta@cookierun.test",               # Teaching Assistant
    "7": "ta_1@test",                       # Teaching Assistant
    "8": "ta_2@test",                       # Teaching Assistant
    "3": "student@cookierun.test",          # Student Helper
    "9": "student_helper_1@test",           # Student Helper
}
# สัดส่วนสถานะ (ชื่อตามตาราง status) วนทุก 20 คำขอ
STATUS_CYCLE = (
    ["Draft"] * 4 + ["Pending Review"] * 6 + ["Approved"] * 5
    + ["Returned for Revision"] * 2 + ["Rejected"] * 1 + ["Paid"] * 2
)
MONTHS = ["2026-08", "2026-09", "2026-10", "2026-11"]  # ภาค 1 ปี 2569


def q(s):
    return "'" + str(s).replace("\\", "\\\\").replace("'", "''") + "'"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--claims-per-user", type=int, default=27)
    ap.add_argument("--periods-per-user", type=int, default=30)
    args = ap.parse_args()

    out = []
    w = out.append
    w("-- สร้างโดย make_seed_sql.py: ข้อมูลทดสอบ load test (ป้าย LOADTEST) ห้ามมีข้อมูลผู้ใช้จริง")
    w("SET NAMES utf8mb4;")
    w("USE cs361_compensation;")
    w("START TRANSACTION;")
    w("")
    w("-- รายวิชาภาค 1/2569 ภาคปกติ ใส่ลำดับ 0..n-1 เพื่อเลือกวนแบบคงที่")
    w("DROP TEMPORARY TABLE IF EXISTS lt_off;")
    w("""CREATE TEMPORARY TABLE lt_off AS
  SELECT ROW_NUMBER() OVER (ORDER BY offeringId) - 1 AS idx, offeringId, courseId, sessionId
  FROM course_offerings WHERE academicYear = 2569 AND semester = 1 AND sessionId = 1;""")
    w("SELECT COUNT(*) INTO @n FROM lt_off;")
    w("SELECT statusId INTO @st_approved FROM `status` WHERE statusName = 'Approved';")
    w("")

    k_global = 0
    for uid in TEST_USERS:
        w(f"-- คำขอของ userId {uid}")
        for k in range(args.claims_per_user):
            status = STATUS_CYCLE[k_global % len(STATUS_CYCLE)]
            k_global += 1
            month = MONTHS[k % len(MONTHS)]
            off_idx = k // len(MONTHS) + int(uid) * 7  # เดือนเดียวกันใช้คนละวิชา, แต่ละคนเริ่มคนละวิชา
            day_claim = "NULL" if status == "Draft" else q(f"{month}-28")
            w(f"INSERT INTO claims (dayClaim, userId, statusId) VALUES ({day_claim}, {q(uid)},"
              f" COALESCE((SELECT statusId FROM `status` WHERE statusName = {q(status)}), @st_approved));")
            w("SET @c = LAST_INSERT_ID();")
            w("INSERT INTO work_information (userId, sessionId, offeringId, claimId, workDate, startTime, endTime, hours, Remark)")
            w(f"  SELECT {q(uid)}, o.sessionId, o.offeringId, @c, d.workDate, '09:00:00', '12:00:00', 3.00, {q(TAG)}")
            w(f"  FROM lt_off o CROSS JOIN (SELECT {q(month + '-03')} AS workDate"
              f" UNION ALL SELECT {q(month + '-10')} UNION ALL SELECT {q(month + '-17')}) d")
            w(f"  WHERE o.idx = {off_idx} % @n;")
        w("")

    for uid in TEST_USERS:
        w(f"-- คาบสอนของ userId {uid} (13:00-16:00 วันละคาบ ไม่ทับกัน)")
        for p in range(args.periods_per_user):
            month = "2026-11" if p % 2 == 0 else "2026-12"
            day = 1 + (p // 2) % 28
            w("INSERT INTO teaching_histories (userId, courseId, startTime, endTime, description, room, sessionId)")
            w(f"  SELECT {q(uid)}, o.courseId, {q(f'{month}-{day:02d} 13:00:00')}, {q(f'{month}-{day:02d} 16:00:00')},"
              f" 'lecture', {q(TAG)}, o.sessionId FROM lt_off o WHERE o.idx = {p + int(uid) * 3} % @n;")
    w("")
    w("DROP TEMPORARY TABLE lt_off;")
    w("COMMIT;")
    w("")
    w("-- ตรวจจำนวนแถว (ควรได้ claims 216, work_information 648, teaching_histories 240)")
    w("SELECT 'claims' t, COUNT(DISTINCT claimId) n FROM work_information WHERE Remark = 'LOADTEST'")
    w("UNION ALL SELECT 'work_information', COUNT(*) FROM work_information WHERE Remark = 'LOADTEST'")
    w("UNION ALL SELECT 'teaching_histories', COUNT(*) FROM teaching_histories WHERE room = 'LOADTEST';")

    OUT.mkdir(exist_ok=True)
    path = OUT / "seed.sql"
    path.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"เขียน {path}  ({len(TEST_USERS)} บัญชี x {args.claims_per_user} คำขอ x 3 งาน"
          f" + {args.periods_per_user} คาบ/บัญชี)")


if __name__ == "__main__":
    main()
