-- ลบข้อมูลทดสอบของ load test ทั้งหมด (ป้าย LOADTEST) รันซ้ำได้
--   คำขอ   = claims ที่ทุกรายการงานใน work_information มี Remark = 'LOADTEST'
--   คาบสอน = teaching_histories room = 'LOADTEST' (ทั้งที่ seed และที่ Locust POST /schedule สร้าง)
-- ไม่ลบบัญชี และไม่แตะข้อมูลอื่นของบัญชีเดียวกัน
SET NAMES utf8mb4;
USE cs361_compensation;
START TRANSACTION;

DROP TEMPORARY TABLE IF EXISTS lt_claims;
CREATE TEMPORARY TABLE lt_claims AS
  SELECT w.claimId FROM work_information w
  WHERE w.claimId IS NOT NULL
  GROUP BY w.claimId
  HAVING SUM(COALESCE(w.Remark, '') <> 'LOADTEST') = 0;

DELETE h FROM claims_histories h JOIN lt_claims l ON l.claimId = h.claimId;
DELETE w FROM work_information w JOIN lt_claims l ON l.claimId = w.claimId;
DELETE c FROM claims c           JOIN lt_claims l ON l.claimId = c.claimId;
DELETE FROM teaching_histories WHERE room = 'LOADTEST';

DROP TEMPORARY TABLE lt_claims;
COMMIT;

-- ควรได้ 0 ทั้งหมด
SELECT 'work_information' t, COUNT(*) n FROM work_information WHERE Remark = 'LOADTEST'
UNION ALL SELECT 'teaching_histories', COUNT(*) FROM teaching_histories WHERE room = 'LOADTEST';
