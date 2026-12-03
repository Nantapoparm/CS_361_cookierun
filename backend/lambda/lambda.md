# Lambda Functions

โค้ดฝั่ง backend ของระบบเบิกค่าตอบแทนการสอน ทุกฟังก์ชันอยู่ใน Region `us-east-1` และใช้ Python

```
หน้าเว็บ ──► API Gateway (JWT Authorizer) ──► Lambda ──► RDS MySQL (cs361_compensation)
                                               │
                                               ├─► S3 cookierun-uploads (PDF, ไฟล์หลักฐาน)
                                               └─► cookierun-notify ──► SNS ──► อีเมลเจ้าหน้าที่
EventBridge (ปีละ 2 ครั้ง) ──► cookierun-syncHolidays ──► API วันหยุด ธปท. ──► ตาราง holidays
```

## โครงสร้างโฟลเดอร์

| ไฟล์ / โฟลเดอร์ | ใช้ทำอะไร |
|---|---|
| `cookierun-*.py` | โค้ดของ Lambda แต่ละตัว (1 ไฟล์ต่อ 1 ฟังก์ชัน ยกเว้น `cookierun-pdf.py` ที่เป็นโมดูลของ `cookierun-generatePdf`) |
| `DBVAL34layer/` | Layer `DBVAL34`: `db.py` (ต่อ DB, ตรวจ token, รูปแบบ response) และ `validation.py` (สถานะคำขอ, ตรวจข้อมูล, Audit Log) |
| `pysqllayer/` | Layer `pymysql` (driver MySQL) |
| `pdflayer/` | Layer `pdf-libs-py314` (fpdf2, pypdf, uharfbuzz ฯลฯ สำหรับสร้าง PDF) |
| `Asettslayer/` | Layer `Assets` (แบบฟอร์ม PDF เปล่าและฟอนต์ Sarabun) |
| `aws_lambda_configuration_guide.md` | คู่มือเดิมของ V3 (รายละเอียด route ฝั่งคำขอและ admin) |

## Lambda แต่ละตัว

ทุกตัวที่เป็น route ต้องมี token จาก Cognito API Gateway ตรวจ token ก่อน แล้ว Lambda หา `userId` จาก `sub` ในตาราง `user_information` อีกครั้ง

### คำขอเบิก (ผู้ใช้)

| Lambda | Route | หน้าที่ |
|---|---|---|
| `cookierun-getTerms` | `GET /terms` | รายการภาคการศึกษาและรอบเบิก ใช้ใน dropdown |
| `cookierun-getRates` | `GET /rates` | อัตราค่าตอบแทนต่อชั่วโมงและเพดานชั่วโมงของแต่ละบทบาท |
| `cookierun-getClaims` | `GET /claims` | รายการคำขอของผู้ใช้ กรองด้วย `term`, `status`, `statusId` ได้ |
| `cookierun-getClaimById` | `GET /claims/{id}` | รายละเอียดคำขอ 1 ใบ (เจ้าของหรือ admin เท่านั้น) |
| `cookierun-createClaim` | `POST /claims` | สร้างคำขอร่างแบบกรอกเอง |
| `cookierun-autofillClaim` | `POST /claims/autofill` | สร้างร่างคำขอจากคาบในปฏิทินของเดือน ไม่นับคาบปกติที่ตรงวันหยุด ตรวจเพดานชั่วโมง และกันสร้างซ้ำ (409) |
| `cookierun-updateClaim` | `PUT /claims/{id}` | แก้คำขอที่เป็นร่างหรือถูกส่งกลับ |
| `cookierun-deleteClaim` | `DELETE /claims/{id}` | ลบคำขอร่างของตนเอง |
| `cookierun-submitClaim` | `POST /claims/{id}/submit` | ยื่นคำขอ ตรวจเพดานและสัปดาห์ที่เบิกซ้ำ บันทึกประวัติ แล้วเรียก `cookierun-notify` แบบ async (อีเมลส่งไม่สำเร็จไม่ทำให้การยื่นล้ม) |
| `cookierun-claimWorkflow` | `PUT /claims/{id}/print-method`, `GET /claims/{id}/actions`, `POST /claims/{id}/cancel` | เปลี่ยนวิธียื่นเอกสาร, ดูประวัติการดำเนินการ, ผู้ขอยกเลิกคำขอที่ยื่นแล้ว (กลับเป็นร่าง) |
| `cookierun-generatePdf` | `GET /claims/{id}/pdf` | สร้าง PDF ภาษาไทย (`type=claim`, `makeup`, `blank`) เก็บใน S3 แล้วคืน Presigned URL อายุ 300 วินาที |
| `cookierun-getPresignedUrl` | `GET /uploads/presigned-url` | ออก Presigned URL (PUT) อายุ 300 วินาทีสำหรับอัปโหลดไฟล์หลักฐานเข้า S3 |

### ปฏิทินคาบสอน

| Lambda | Route | หน้าที่ |
|---|---|---|
| `cookierun-getSchedule` | `GET /schedule?month=YYYY-MM&sessionId=` | คาบของเดือน รายวิชาที่เลือกได้ และวันหยุดของเดือน (`holidays`) ต้องส่ง `sessionId` |
| `cookierun-postSchedule` | `POST /schedule` | เพิ่มคาบ (ครั้งเดียวหรือซ้ำรายสัปดาห์ไม่เกิน 26 สัปดาห์) คาบเดียวที่ตรงวันหยุดได้ 400 ถ้าซ้ำรายสัปดาห์จะข้ามสัปดาห์ที่เป็นวันหยุดและบอกใน `skippedHolidays` เวลาทับคาบเดิมได้ 409 คาบชดเชยต้องส่ง `cancelledHistoryId` |
| `cookierun-putSchedule` | `PUT /schedule/{id}` | แก้คาบของตนเอง ย้ายไปวันหยุดได้ 400 เวลาทับคาบอื่นได้ 409 |
| `cookierun-deleteSchedule` | `DELETE /schedule/{id}` | ลบคาบของตนเอง |

### เจ้าหน้าที่ (admin)

`cookierun-admin` ตัวเดียวรับทุก route ของ `/admin/*` ผู้ที่ไม่อยู่กลุ่ม `admin` ได้ 403

| Route | หน้าที่ |
|---|---|
| `GET /admin/claims` | รายการคำขอทั้งหมด กรองตามบทบาท สถานะ เดือน หรือคำค้น พร้อมจำนวนแยกสถานะ |
| `GET /admin/claims/{id}` | รายละเอียดคำขอสำหรับตรวจ |
| `POST /admin/claims/{id}/review` | `approve` / `reject` / `return` (ส่งกลับพร้อมหมายเหตุ) |
| `POST /admin/claims/{id}/printed` | บันทึกว่าพิมพ์เอกสารแล้ว |
| `POST /admin/claims/{id}/documents-received` | รับเอกสารที่ลงนามแล้ว |
| `POST /admin/claims/send-to-finance` | ส่งการเงินเป็นชุด |
| `POST /admin/claims/mark-paid` | บันทึกเงินเข้าแล้ว |
| `POST /admin/claims/{id}/cancel` | เจ้าหน้าที่ยกเลิกคำขอ (ต้องใส่หมายเหตุ) |

### ไม่ได้เรียกผ่าน API

| Lambda | ถูกเรียกโดย | หน้าที่ |
|---|---|---|
| `cookierun-notify` | `cookierun-submitClaim` (async) | ส่งอีเมล "มีคำขอเบิกค่าตอบแทนใหม่" ผ่าน SNS topic `cookierun-emailnoti` ไม่ต่อ DB และไม่อยู่ใน VPC |
| `cookierun-syncHolidays` | EventBridge rule `cookierun-syncHolidays-semiannual` (`cron(0 1 1 1,8 ? *)` = 1 ม.ค. และ 1 ส.ค. 08:00 เวลาไทย) | ดึงวันหยุดปีนี้และปีหน้าจาก API ธปท. (key อยู่ใน Parameter Store `/cookierun/bot-api-key`) แล้วแทนที่ข้อมูลทั้งปีในตาราง `holidays` |

## การตั้งค่าบน AWS

| ค่า | ที่ใช้อยู่ |
|---|---|
| IAM Role | `cookierun-lambda-role` (ใช้ร่วมกันทุกตัว) |
| VPC | ทุกตัวอยู่ private subnet ยกเว้น `cookierun-notify` |
| Memory | 512 MB ยกเว้น `cookierun-generatePdf` 1024 MB และ `cookierun-notify` 128 MB |
| Timeout | 30 วินาที ยกเว้น `cookierun-syncHolidays` 60 วินาที |
| Layers | ฟังก์ชันคำขอและ admin: `pymysql` + `DBVAL34` / ฟังก์ชันปฏิทินและ syncHolidays: `pymysql` + `dbvalidateV3` / generatePdf: `pymysql` + `dbvalidateV3` + `Assets` + `pdf-libs-py314` |

### Environment variables

ใส่ใน Console (Configuration → Environment variables) ห้าม commit ค่าจริงลง Git

| ตัวแปร | ใช้กับ | ความหมาย |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | ทุกตัวที่ต่อ DB | การเชื่อมต่อ RDS (`DB_NAME` ไม่ใส่ = `cs361_compensation`) |
| `ACADEMIC_YEAR_OFFSET` | คำขอและ admin | ส่วนต่างปี พ.ศ. กับ ค.ศ. |
| `CLAIM_ACTIONS_ENABLED` | คำขอและ admin | `1` = บันทึก Audit Log ลง `claims_histories` |
| `PRINT_STATUS_SIGN_WITH_STAFF_ID`, `PRINT_STATUS_SELF_PRINT_ID` | คำขอและ admin | `statusId` ของวิธียื่นเอกสาร |
| `UPLOADS_BUCKET`, `PDF_URL_EXPIRES` | generatePdf | bucket เก็บ PDF และอายุลิงก์ (วินาที) |
| `UPLOAD_BUCKET` | getPresignedUrl | bucket รับไฟล์หลักฐาน |
| `NOTIFY_FUNCTION_NAME` | submitClaim | ชื่อ Lambda ที่ใช้แจ้งเตือน (`cookierun-notify`) ไม่ใส่ = ไม่ส่งอีเมล |
| `NEW_CLAIM_TOPIC_ARN` | notify | ARN ของ SNS topic |
| `HOLIDAY_API_KEY_PARAM` | syncHolidays | ชื่อ parameter ที่เก็บ API key ของ ธปท. |

## วิธี deploy

ชื่อไฟล์ใน repo ไม่ตรงกับชื่อ handler บน AWS ตอน zip ต้องเปลี่ยนชื่อไฟล์ให้ตรงกับ Handler

| Lambda | Handler | ไฟล์ใน zip |
|---|---|---|
| admin | `admin.lambda_handler` | `admin.py` |
| autofillClaim | `autofill_claim.lambda_handler` | `autofill_claim.py` |
| claimWorkflow | `workflow_claim.lambda_handler` | `workflow_claim.py` |
| createClaim | `create_claim.lambda_handler` | `create_claim.py` |
| generatePdf | `gen_pdf.lambda_handler` | `gen_pdf.py` + `pdf.py` (จาก `cookierun-pdf.py`) |
| getClaimById | `get_status.lambda_handler` | `get_status.py` |
| getClaims | `get_list.lambda_handler` | `get_list.py` |
| getPresignedUrl | `get_url.lambda_handler` | `get_url.py` |
| getRates | `get_rates.lambda_handler` | `get_rates.py` |
| getTerms | `get_terms.lambda_handler` | `get_terms.py` |
| submitClaim | `submit_claim.lambda_handler` | `submit_claim.py` |
| updateClaim | `update_draft.lambda_handler` | `update_draft.py` |
| deleteClaim, deleteSchedule, getSchedule, postSchedule, putSchedule, notify, syncHolidays | `lambda_function.lambda_handler` | `lambda_function.py` |

ตัวอย่าง (Git Bash)

```bash
cd backend/lambda
cp cookierun-submitClaim.py /tmp/submit_claim.py
(cd /tmp && zip -j submit_claim.zip submit_claim.py)
aws lambda update-function-code --function-name cookierun-submitClaim \
  --zip-file fileb:///tmp/submit_claim.zip --region us-east-1
```

Layer ต้องมีโฟลเดอร์ `python/` อยู่ชั้นนอกสุดของ zip

```bash
mkdir -p /tmp/layer/python && cp DBVAL34layer/*.py /tmp/layer/python/
(cd /tmp/layer && zip -r ../dbval.zip python)
aws lambda publish-layer-version --layer-name DBVAL34 --zip-file fileb:///tmp/dbval.zip \
  --compatible-runtimes python3.14 --region us-east-1
# แล้วอัปเดตเลข version ของ Layer ในแต่ละฟังก์ชันที่ใช้
```

## วิธีทดสอบ

- ทุก route: `backend/api/tests/smoke-test.sh` (ดูวิธีรันใน `README.md` ที่ root)
- syncHolidays แบบไม่เขียน DB: `aws lambda invoke --function-name cookierun-syncHolidays --payload '{"dryRun":true}' --cli-binary-format raw-in-base64-out out.json --region us-east-1`
- notify: ยื่นคำขอจากหน้าเว็บ แล้วดูอีเมลของเจ้าหน้าที่ หรือดู log group `/aws/lambda/cookierun-notify`

## โค้ดใน repo เทียบกับที่ deploy (ตรวจ 2026-12-03)

ฟังก์ชันบางตัวแก้และ deploy ผ่าน Console โดยตรง โค้ดใน repo จึงยังไม่ตรงกับ AWS

| ไฟล์ | สถานะ |
|---|---|
| `cookierun-getSchedule.py`, `cookierun-postSchedule.py`, `cookierun-putSchedule.py` | ยังเป็นเวอร์ชันก่อนเพิ่มวันหยุด, เวลาทับ (409) และ `cancelledHistoryId` |
| `cookierun-autofillClaim.py` | ยังไม่ข้ามวันหยุด |
| `cookierun-createClaim.py`, `cookierun-submitClaim.py`, `cookierun-notify.py`, `cookierun-admin.py`, `cookierun-claimWorkflow.py`, `cookierun-deleteClaim.py`, `cookierun-generatePdf.py`, `cookierun-getRates.py` | ต่างจากที่ deploy เล็กน้อย |
| `cookierun-syncHolidays` | ยังไม่มีไฟล์ใน repo |
| `DBVAL34layer/validation.py` | ต่างจาก Layer `DBVAL34` version 4 (version 4 นับชั่วโมงแยกรายวิชาได้) |

วิธีนำโค้ดล่าสุดเข้า repo: เปิดฟังก์ชันใน Console → Actions → Export function → Download function code แล้วคัดลอกไฟล์ handler มาทับไฟล์ `cookierun-*.py` ที่ตรงกัน (ดูชื่อในตาราง "วิธี deploy") Layer ใช้ `aws lambda get-layer-version --layer-name DBVAL34 --version-number 4` เพื่อเอาลิงก์ดาวน์โหลด
