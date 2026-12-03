# Evidence Index

ระบบเบิกค่าตอบแทนการสอน (CS361 cookierun)

| ลิงก์หลัก | URL |
|---|---|
| Git Repository | https://github.com/Nantapoparm/CS_361_cookierun |
| ระบบที่ใช้งานได้ | https://d2ye2fegyyx6ls.cloudfront.net |
| Evidence Index (ไฟล์นี้) | https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence-index.md |

ไฟล์ใน `docs/evidence/` คัดลอกมาจากผลรันจริงและภาพหน้าจอจริง ปิดเลขบัญชี AWS, ชื่อผู้ใช้ IAM และลิงก์ยกเลิกการรับอีเมลไว้

| ID | หมวด | หลักฐาน | ลิงก์ |
|---|---|---|---|
| E01 | Diagram | Architecture ฉบับสุดท้าย (PNG / drawio) | [png](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/aws-architecture-final.png) · [drawio](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/aws-architecture-final.drawio) |
| E02 | Diagram | Architecture V4 และ V2 (ใช้เทียบวิวัฒนาการ) | [V4 png](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/aws-architecture-v4.png) · [V4 drawio](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/aws-architecture-v4.drawio) · [V2 drawio](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/aws-architecture-v2.drawio) |
| E03 | Design Decision | เหตุผลการออกแบบ API, Auth และ Security | [api-design.md §2](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/api-design.md) · [auth-design.md](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/auth-design.md) · [security-v3.md](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/security-v3.md) |
| E04 | Deployment Run | GitHub Actions "Deploy Frontend" (deploy ซ้ำทุกครั้งที่ merge เข้า main) | [ประวัติการรัน](https://github.com/Nantapoparm/CS_361_cookierun/actions/workflows/deploy-frontend.yml) · [รันล่าสุด 2026-12-03](https://github.com/Nantapoparm/CS_361_cookierun/actions/runs/47126687595) |
| E05 | Automation Code | Workflow, คู่มือ deploy และสคริปต์ตั้งค่า API Gateway | [deploy-frontend.yml](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/.github/workflows/deploy-frontend.yml) · [deployment-guide.md](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/deployment-guide.md) · [backend/api/scripts](https://github.com/Nantapoparm/CS_361_cookierun/tree/main/backend/api/scripts) |
| E06 | Deployment Log | ผลรันตั้ง Throttling และ Alarm บน AWS (2026-12-03) | [set-throttling](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/set-throttling-20261203T1208Z.log) · [setup-alarms](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/setup-alarms-20261203T1208Z.log) |
| E07 | Test Script | Smoke test (CORS, Authorizer, ทุก route) และ Load test | [smoke-test.sh](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/backend/api/tests/smoke-test.sh) · [load-test.sh](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/backend/api/tests/load-test.sh) |
| E08 | Test Results | ทดสอบ Security/Access Control (ไม่มี Token ต้องได้ 401) และทดสอบทั้งระบบ V3 | [README หัวข้อการทดสอบ V3](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/README.md) · [Issue ทดสอบ V3](https://github.com/Nantapoparm/CS_361_cookierun/issues/78) |
| E09 | Test Results | Load test 2026-12-03: 10–60 พร้อมกัน, 800/800 ได้ 2xx, ไม่มี 429/5xx | [ผลรัน](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/load-test-20261203T1215Z.log) · [api-design.md §7.4](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/api-design.md) |
| E10 | Performance | CloudWatch ช่วง load test: Lambda พร้อมกันสูงสุด 7, RDS connection สูงสุด 12, Throttles 0, alarm ทั้ง 5 OK | [cloudwatch.txt](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/load-test-20261203T1215Z-cloudwatch.txt) |
| E11 | Performance | ก่อนปรับ (V4): ข้อจำกัดของระบบ, Throttling เดิม และผล load test | [api-design.md §7.1–7.3](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/api-design.md) · [Issue V4 รองรับผู้ใช้พร้อมกัน](https://github.com/Nantapoparm/CS_361_cookierun/issues/121) |
| E12 | Performance | Workload: 3 การกระทำที่ผู้ใช้ทำบ่อยที่สุด ใช้วางแผน load test | [load-test-top-actions.md](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/load-test-top-actions.md) |
| E13 | Issues | Milestone V4 และ V5–V7 | [V4](https://github.com/Nantapoparm/CS_361_cookierun/milestone/6) · [V5–V7](https://github.com/Nantapoparm/CS_361_cookierun/milestone/7) |
| E14 | Pull Requests | PR ทั้งหมดของทีม, PR ฝั่ง API รอบสุดท้าย และ V4 | [ทั้งหมด](https://github.com/Nantapoparm/CS_361_cookierun/pulls?q=is%3Apr) · [API รอบสุดท้าย](https://github.com/Nantapoparm/CS_361_cookierun/pull/142) · [API V4](https://github.com/Nantapoparm/CS_361_cookierun/pull/122) |
| E15 | Feedback | Feedback จากผู้ใช้จริงและสิ่งที่แก้ (issue ใน milestone V5–V7) และ requirement จากเจ้าหน้าที่/อาจารย์ | [Feedback รอบสุดท้าย](https://github.com/Nantapoparm/CS_361_cookierun/milestone/7?closed=1) · [Requirement V3](https://github.com/Nantapoparm/CS_361_cookierun/issues/67) |
| E16 | Team Contribution | การมีส่วนร่วมของสมาชิก | [Contributors](https://github.com/Nantapoparm/CS_361_cookierun/graphs/contributors) · [Commits](https://github.com/Nantapoparm/CS_361_cookierun/commits/main) |
| E17 | Test Results | อีเมลแจ้งเจ้าหน้าที่ผ่าน SNS หลังยื่นคำขอ (2026-12-03) | [ภาพอีเมล](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/sns-email-notification.png) |
| E18 | Performance | โควตา Lambda Concurrent executions 1,000 (ขอเมื่อ 2026-11-18, ปิดเคสแล้ว) | [Service Quotas](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/lambda-quota-1000.png) |
| E19 | Logs | Alarm ทั้ง 5 ตัวสถานะ OK พร้อมเงื่อนไข และกราฟ DB connections / Lambda concurrency | [รายการ alarm](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/cloudwatch-alarms.png) · [CloudWatch overview](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/cloudwatch-overview.png) |
| E20 | Cost | ค่าใช้จ่ายจริงไม่รวม credit (2026-08-01 ถึง 2026-12-03) รวม $72.77 สูงสุดคือ EC2-Other $34.52, RDS $28.92, VPC $7.46 | [กราฟรายเดือน](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/cost-explorer-graph.png) · [แยกตามบริการ](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/cost-explorer-breakdown.png) |
| E21 | Performance | Locust ก่อนและหลังปรับ Throttling (2026-11-18): 80 ผู้ใช้พร้อมกัน failure 41.2% เหลือ 0%, p95 670 ms เหลือ 380 ms พร้อม locustfile, seed/cleanup SQL, raw CSV, HTML report และกราฟ | [โฟลเดอร์ผลรัน](https://github.com/Nantapoparm/CS_361_cookierun/tree/main/docs/evidence/locust) · [สรุปผล](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/locust/README.md) |
| E22 | Cost | Cost Explorer ส่งออกเป็น CSV (2026-08-01 ถึง 2026-12-03 ไม่รวม credit) ตัวเลขเดียวกับ E20 | [โฟลเดอร์ cost](https://github.com/Nantapoparm/CS_361_cookierun/tree/main/docs/evidence/cost) · [CSV](https://github.com/Nantapoparm/CS_361_cookierun/blob/main/docs/evidence/cost/cost-explorer-2026-08-to-12.csv) |
| E23 | Requirement | บันทึกการสัมภาษณ์เจ้าหน้าที่ และการตัดสินใจด้านข้อมูล (RDS vs DynamoDB) | [สัมภาษณ์เจ้าหน้าที่](https://github.com/Nantapoparm/CS_361_cookierun/issues/65) · [Data Architecture Decision](https://github.com/Nantapoparm/CS_361_cookierun/issues/53) |
