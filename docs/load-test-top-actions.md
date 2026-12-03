# 3 การกระทำที่ผู้ใช้ทำบ่อยที่สุด (เตรียม Load Test คาบ Auto Scaling)

ระบบ: เบิกค่าตอบแทนการสอน (อาจารย์ / TA / นักศึกษาช่วยงาน)

- API Base URL: `https://39eee8bl4b.execute-api.us-east-1.amazonaws.com`
- ทุก request ต้องมี header `Authorization: Bearer <Cognito ID token>` (ดึงด้วย `backend/api/scripts/get-token.sh`)
- เส้นทางของทุก request: API Gateway (HTTP API) → Lambda (Python, 512 MB) → RDS MySQL `db-cs361` (private subnet)

| # | ประเภท | การกระทำของผู้ใช้ | หน้าเว็บ | Endpoint | Lambda |
|---|---|---|---|---|---|
| 1 | หน้ารายการ | เปิดดูรายการคำขอเบิกของตัวเอง | `dashboard.html` | `GET /claims` | `cookierun-getClaims` |
| 2 | หน้ารายละเอียด | เปิดดูรายละเอียดคำขอ 1 รายการ | `detail.html` | `GET /claims/{id}` | `cookierun-getClaimById` |
| 3 | บันทึกข้อมูล | เพิ่มคาบสอน / วันทำงานลงปฏิทิน | `calendar.html` | `POST /schedule` | `cookierun-postSchedule` |

## 1. หน้ารายการ: `GET /claims`

ผู้ใช้เข้าระบบแล้วเห็นหน้านี้ก่อน และกลับมาดูสถานะคำขอบ่อยที่สุด

```http
GET /claims?status=submitted
Authorization: Bearer <token>
```

- query ที่ใช้ได้: `term` (เช่น `1-2569`), `status` (`draft`, `submitted`, ...), `statusId`
- คืนคำขอทั้งหมดของผู้ใช้ เรียงจากใหม่ไปเก่า **ไม่มี pagination** ถ้าบัญชีทดสอบมีคำขอหลายร้อยรายการ response จะใหญ่และช้าลงตามจำนวนแถว

## 2. หน้ารายละเอียด: `GET /claims/{id}`

ผู้ใช้กดคำขอจากหน้ารายการเพื่อดูรายการคาบ ชั่วโมง จำนวนเงิน และสถานะ

```http
GET /claims/c003
Authorization: Bearer <token>
```

- `id` รับทั้ง `c003` และ `3`
- ผู้ใช้ทั่วไปดูได้เฉพาะคำขอของตัวเอง ถ้าเป็นของคนอื่นจะได้ 403 ใน Locust จึงต้องสุ่ม `id` จากผลของ `GET /claims` ของบัญชีเดียวกัน

## 3. บันทึกข้อมูล: `POST /schedule`

การเขียนที่เกิดบ่อยที่สุด เพราะอาจารย์ / TA บันทึกคาบสอนทุกสัปดาห์ ส่วนการสร้างคำขอเบิก (`POST /claims`) เกิดแค่ 1 ครั้งต่อวิชาต่อเดือน

```http
POST /schedule
Authorization: Bearer <token>
Content-Type: application/json

{
  "courseId": "CS361",
  "startTime": "2026-11-03T09:30:00",
  "endTime": "2026-11-03T12:30:00",
  "room": "LOADTEST"
}
```

- ไม่ส่ง `repeatUntil` = สร้างคาบเดียว (1 แถวใน `teaching_histories`)
- endpoint นี้ไม่ตรวจคาบซ้ำ ยิงซ้ำได้โดยไม่เจอ 409 จึงเหมาะกับ load test
- ใส่ `room: "LOADTEST"` ไว้ทุกแถวที่สร้างจาก load test เพื่อลบออกได้ภายหลัง

### การลบข้อมูลทดสอบ

ลบทีละคาบผ่าน API: `DELETE /schedule/{historyId}`

หรือลบทั้งหมดใน DB ครั้งเดียว (ต้องต่อจากในเครือข่ายที่เข้าถึง RDS ได้ เพราะ RDS เป็น private):

```sql
DELETE FROM teaching_histories WHERE room = 'LOADTEST';
```

## สัดส่วนที่แนะนำสำหรับ Locust

อาจารย์กำหนดให้ประมาณ 20% เป็นการเขียน

| Task | น้ำหนัก |
|---|---|
| `GET /claims` | 4 |
| `GET /claims/{id}` | 4 |
| `POST /schedule` | 2 |
