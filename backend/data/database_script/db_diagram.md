# CookieRun DB — ER Diagram

Database schema only (no data). Generated from live MySQL `information_schema`.

```mermaid
erDiagram
    claims {
        bigint_unsigned claimId PK
        date dayClaim "NULL"
        varchar(50) userId FK
        int_unsigned statusId FK
        int printStatus FK "NULL"
    }
    claims_histories {
        int historyId PK
        bigint_unsigned claimId FK
        varchar(50) userId FK
        varchar(100) action
        int fromStatusId "NULL"
        int toStatusId "NULL"
        text note "NULL"
        timestamp createdAt "NULL"
    }
    compensation_rates {
        int_unsigned sessionId PK,FK
        int_unsigned roleId PK,FK
        decimal(10_2) compensationPerHour
    }
    compensation_rules {
        int_unsigned ruleId PK
        int_unsigned sessionId FK
        int_unsigned roleId FK
        decimal(8_2) maxHoursPerTerm "NULL"
        decimal(10_2) maxAmountPerDay "NULL"
        text description "NULL"
    }
    course_offerings {
        bigint_unsigned offeringId PK
        varchar(30) courseId FK
        smallint_unsigned academicYear
        tinyint_unsigned semester
        int_unsigned sessionId FK
    }
    courses_name {
        varchar(30) courseId PK
        varchar(255) courseName
    }
    holidays {
        int holidayId PK
        date holidayDate UK
        varchar(100) holidayName
    }
    print_status {
        int statusId PK
        varchar(20) description
    }
    session {
        int_unsigned sessionId PK
        varchar(50) sessionName UK
    }
    status {
        int_unsigned statusId PK
        varchar(100) statusName UK
    }
    table_types {
        int_unsigned tableId PK
        varchar(64) tableName UK
        text description "NULL"
    }
    teaching_histories {
        int historyId PK
        varchar(50) userId FK
        varchar(30) courseId FK
        datetime startTime
        datetime endTime
        varchar(50) description "NULL"
        int cancelledHistoryId FK "NULL"
        varchar(50) room "NULL"
        int_unsigned sessionId FK
    }
    user_information {
        varchar(50) userId PK
        varchar(100) name
        varchar(100) lastName
        varchar(25) phoneNumber "NULL"
        int_unsigned roleId FK
        char(36) cognitoSub UK "NULL"
        varchar(100) gmail
    }
    user_role {
        int_unsigned roleId PK
        varchar(100) roleName UK
    }
    work_information {
        bigint_unsigned workId PK
        varchar(50) userId FK
        int_unsigned sessionId FK
        bigint_unsigned offeringId FK "NULL"
        bigint_unsigned claimId FK "NULL"
        date workDate
        time startTime
        time endTime
        decimal(5_2) hours
        varchar(50) Remark "NULL"
    }
    claims |o--o{ work_information : "claimId"
    claims ||--o{ claims_histories : "claimId"
    course_offerings |o--o{ work_information : "offeringId"
    courses_name ||--o{ course_offerings : "courseId"
    courses_name ||--o{ teaching_histories : "courseId"
    print_status |o--o{ claims : "printStatus"
    session ||--o{ compensation_rates : "sessionId"
    session ||--o{ compensation_rules : "sessionId"
    session ||--o{ course_offerings : "sessionId"
    session ||--o{ teaching_histories : "sessionId"
    session ||--o{ work_information : "sessionId"
    status ||--o{ claims : "statusId"
    teaching_histories |o--o{ teaching_histories : "cancelledHistoryId"
    user_information ||--o{ claims : "userId"
    user_information ||--o{ claims_histories : "userId"
    user_information ||--o{ teaching_histories : "userId"
    user_information ||--o{ work_information : "userId"
    user_role ||--o{ compensation_rates : "roleId"
    user_role ||--o{ compensation_rules : "roleId"
    user_role ||--o{ user_information : "roleId"
```
