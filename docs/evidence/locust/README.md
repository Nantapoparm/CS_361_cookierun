# สรุปผล Load Test ระบบเบิกค่าสอน (cookierun) — 18 พ.ย. 2026

## ระบบที่ทดสอบ
- สถาปัตยกรรม: CloudFront + S3 (หน้าเว็บ) → Cognito (login) → API Gateway HTTP API `39eee8bl4b` → Lambda (Python, ใน VPC) → RDS MySQL `db-cs361` (db.t3.micro, private subnet, Single-AZ)
- API: https://39eee8bl4b.execute-api.us-east-1.amazonaws.com
- Region: us-east-1 (ผู้ทดสอบอยู่ไทย ระยะไปกลับประมาณ 220–250 ms รวมอยู่ในเวลาที่ Locust วัด)

## วิธีทดสอบ
- เครื่องมือ: Locust 2.47 ไฟล์ `D:\361\10\my_locustfile.py`
- จำนวนผู้ใช้เพิ่มเป็นขั้น: 10 → 20 → 40 (ขั้นละ 2 นาที) → 80 (6 นาที) รวม 12 นาที
- ผู้ใช้จำลองพัก 1–3 วินาทีระหว่างการกระทำ เปิดแดชบอร์ดครั้งแรกด้วย `GET /claims` + `GET /schedule`

| การกระทำ | Endpoint | Lambda | สัดส่วน |
|---|---|---|---|
| หน้ารายการ | `GET /claims` | cookierun-getClaims | 40% |
| หน้ารายละเอียด | `GET /claims/{id}` | cookierun-getClaimById | 40% |
| บันทึกข้อมูล | `POST /schedule` | cookierun-postSchedule | 20% |

- บัญชีทดสอบ: 8 บัญชีที่มีอยู่แล้วในระบบ (ไม่ใช่ผู้ใช้จริง ไม่ใช่ admin)
  teacher@cookierun.test, teacher2@cookierun.test, ins_1@test, ta@cookierun.test, ta_1@test, ta_2@test, student@cookierun.test, student_helper_1@test
- ข้อมูลทดสอบ (seed): claims 216, work_information 648, teaching_histories 240 ติดป้าย `LOADTEST`
  สร้างด้วย `make_seed_sql.py` ลบด้วย `cleanup.sql` (ลบแล้วหลังทดสอบ ตารางกลับเป็น 0)
- SLO ที่ตั้ง: p95 ≤ 1,000 ms และ error rate < 1%

## รอบที่ 1 — throttle เดิม 20 req/s, burst 10 (15:52–16:05)
ไฟล์: `D:\361\test_result_locust\`

| User | req/s ที่ยิง | req/s ที่สำเร็จ | Failure | p50 | p95 (ค่ากลางของขั้น) |
|---|---|---|---|---|---|
| 10 | 4.1 | 4.1 | 0% | 340 ms | 500 ms |
| 20 | 8.8 | 8.8 | 0% | 320 ms | 420 ms |
| 40 | 16.7 | 16.7 | 0.3% | 330 ms | 570 ms |
| 80 | 33.9 | **19.9** | **41.2%** | 310 ms | 530 ms |

- รวม 15,754 request, failure 4,976 (31.6%) — **ทั้งหมดเป็น 429 Too Many Requests** ไม่มี 5xx
- 429 เริ่มตอนเพิ่มเป็น 80 user; req/s ที่สำเร็จติดที่ ~20 = ค่า throttle พอดี
- CloudWatch ตอน 80 user: RDS CPU สูงสุด 9.7%, DB connections สูงสุด 13/61, Lambda concurrency สูงสุด 17, IntegrationLatency p95 ~88 ms คงที่

## รอบที่ 2 — ปรับ throttle เป็น 40 req/s, burst 40 (16:20–16:32)
ไฟล์: `D:\361\test_result_locust\หลังปรับ40_40\`

| User | req/s | Failure | p50 | p95 (ค่ากลางของขั้น) |
|---|---|---|---|---|
| 10 | 4.3 | 0% | 310 ms | 380 ms |
| 20 | 8.7 | 0% | 300 ms | 360 ms |
| 40 | 17.3 | 0% | 300 ms | 370 ms |
| 80 | 34.3 | 0% | 300 ms | 370 ms |

- รวม 16,020 request, **failure 0**, p95 รวม 380 ms
- CloudWatch ตอน 80 user: RDS CPU สูงสุด 12.5%, DB connections สูงสุด 22/61, Lambda concurrency สูงสุด 33/1000, IntegrationLatency p95 ~87 ms, 4xx/5xx = 0, Lambda throttles = 0, RDS CPU credit 288 (ไม่ลด)

## เทียบสองรอบ

| | ก่อน (20/10) | หลัง (40/40) |
|---|---|---|
| Failure | 31.6% (429) | 0% |
| req/s ที่สำเร็จตอน 80 user | 19.9 | 34.3 |
| p95 รวม | 670 ms | 380 ms |
| RDS CPU สูงสุด | 9.7% | 12.5% |
| DB connections สูงสุด | 13 | 22 |
| Lambda concurrency สูงสุด | 17 | 33 |

## Monitor → Measure → Decide
- **Monitor:** user เพิ่ม → Lambda concurrency และ DB connections เพิ่มตาม แต่ RDS CPU ยังต่ำกว่า 13% และเวลาประมวลผลฝั่ง AWS (~88 ms) ไม่เปลี่ยน
- **Measure:** ด้วย throttle เดิม ระบบรับได้ ~20 req/s (~40 user) เกินจากนั้น 41% ได้ 429 → ไม่ผ่าน SLO error rate
- **Decide:** คอขวดคือ API Gateway throttle ที่ทีมตั้งเอง ไม่ใช่ Lambda/RDS → ปรับเป็น 40/40 แล้ว 80 user ผ่าน 100% p95 370 ms ผ่าน SLO
  ไม่ขยาย RDS เพราะ CPU ยังเหลือ > 85%
- **คอขวดถัดไป (คาดการณ์ ยังไม่ได้ทดสอบ):** RDS max_connections = 61 (Lambda เปิด connection ใหม่ทุก request)
  ประมาณเส้นตรงจาก 22 connections ที่ 34 req/s → น่าจะรับได้ ~80–90 req/s (~160–180 user) ก่อนชน
  ทางแก้ถ้าถึงจุดนั้น: RDS Proxy หรือ reuse connection ใน Lambda

## ข้อสังเกต
- p95 พุ่ง ~2,500–3,000 ms ใน 1–2 นาทีแรกทั้งสองรอบ = warm-up: การเชื่อมต่อ HTTPS ใหม่ข้ามทวีปของ user ใหม่ทุกคน + Lambda cold start (~170 ms) + ช่วงแรกมี request น้อย p95 จึงไวต่อค่าช้าไม่กี่ตัว
  ฝั่ง AWS นาทีแรก p95 สูงสุดแค่ 527 ms แล้วลดเหลือ ~110 ms
- Alarm `cookierun-lambda-concurrency-high` (≥ 8) ดังระหว่างทดสอบ เป็นแค่การเตือน ค่า 8 มาจากสมัย Learner Lab (เพดาน 10) ตอนนี้ account มีเพดาน 1000
- ค่าคงไว้หลังทดสอบ: throttle 40/40 (route `GET /claims/{id}/pdf` ยังเป็น 1 req/s burst 2)

## ไฟล์ที่เกี่ยวข้อง
- Locust: `D:\361\10\my_locustfile.py`
- ข้อมูลทดสอบ: `D:\361\loadtest-draft-claude\make_seed_sql.py`, `cleanup.sql`, `out\seed.sql`
- ผลรอบ 1: `D:\361\test_result_locust\` (report .html, csv, กราฟ png)
- ผลรอบ 2: `D:\361\test_result_locust\หลังปรับ40_40\`
- กราฟ CloudWatch แบบ 1 นาทีเก็บไว้ 15 วัน (ถึงประมาณ 3 ธ.ค. 2026) ถ้าจะแคปใส่รายงานให้แคปก่อนวันนั้น
