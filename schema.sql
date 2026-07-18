-- ============================================================================
--  GO SCHOOL HOMEWORK WEBSITE — GBSSS NO. 2 UTTAM NAGAR
--  PostgreSQL Schema (v1.0)
--  Engine notes: UUID PKs, ENUMs for closed vocabularies, JSONB for flexible
--  target-filter arrays, generated/trigger columns for audit trails.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";      -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS "citext";        -- case-insensitive usernames

-- ----------------------------------------------------------------------------
-- ENUM TYPES
-- ----------------------------------------------------------------------------
CREATE TYPE user_role      AS ENUM ('SUPER_ADMIN', 'TEACHER', 'STUDENT', 'PARENT');
CREATE TYPE medium_type    AS ENUM ('ENGLISH', 'HINDI');
CREATE TYPE work_type      AS ENUM ('HOMEWORK', 'CLASSWORK');
CREATE TYPE notice_target  AS ENUM ('ALL', 'CLASS', 'SECTION', 'MEDIUM');
CREATE TYPE flag_severity  AS ENUM ('NONE', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE session_state  AS ENUM ('ACTIVE', 'TERMINATED', 'EXPIRED');

-- ----------------------------------------------------------------------------
-- 1. USERS  (all four roles share one identity table; role-specific detail
--            lives in thin child tables so we never duplicate auth logic)
-- ----------------------------------------------------------------------------
CREATE TABLE users (
    user_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username           CITEXT UNIQUE NOT NULL,        -- e.g. Aarav10B4829
    full_name          VARCHAR(120) NOT NULL,
    role               user_role NOT NULL,
    password_hash      TEXT NOT NULL,                 -- bcrypt/argon2 hash, never plaintext
    medium             medium_type,                   -- NULL for admin
    date_of_birth      DATE,                           -- used to derive default password
    phone              VARCHAR(20),
    email              CITEXT,
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    must_reset_password BOOLEAN NOT NULL DEFAULT TRUE, -- forces change from default DOB pwd
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_users_role ON users(role);

-- Single Concurrent Session Lock — one live session per user (esp. Principal)
CREATE TABLE user_sessions (
    session_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    device_fingerprint TEXT NOT NULL,
    ip_address     INET,
    user_agent     TEXT,
    state          session_state NOT NULL DEFAULT 'ACTIVE',
    issued_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    terminated_at  TIMESTAMPTZ
);

-- Only one ACTIVE session per user is allowed; enforced in application layer
-- (see backend/routes/auth.js) plus this partial unique index as a DB-level backstop.
CREATE UNIQUE INDEX one_active_session_per_user
    ON user_sessions(user_id) WHERE state = 'ACTIVE';

-- Parent <-> Student linkage (many parents can watch one student; rare reverse case supported too)
CREATE TABLE parent_student_links (
    link_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    student_id   UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    relationship VARCHAR(30) DEFAULT 'Guardian',
    UNIQUE(parent_id, student_id)
);

-- ----------------------------------------------------------------------------
-- 2. CLASSES & SECTIONS  (medium-aware; each row is one teachable "wall")
-- ----------------------------------------------------------------------------
CREATE TABLE classes_sections (
    class_section_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_name       VARCHAR(10) NOT NULL,     -- '6','7',...,'12'
    section          VARCHAR(5)  NOT NULL,     -- 'A','B','C'
    medium           medium_type NOT NULL,
    class_teacher_id UUID REFERENCES users(user_id),
    UNIQUE(class_name, section, medium)
);

-- Students belong to exactly one class-section
CREATE TABLE student_enrollments (
    enrollment_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id       UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    class_section_id UUID NOT NULL REFERENCES classes_sections(class_section_id),
    roll_number      INT,
    academic_year    VARCHAR(9) NOT NULL DEFAULT '2026-2027',
    UNIQUE(student_id, academic_year)
);

-- Teachers can be assigned to teach multiple class-sections & subjects
CREATE TABLE teacher_assignments (
    assignment_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id       UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    class_section_id UUID NOT NULL REFERENCES classes_sections(class_section_id) ON DELETE CASCADE,
    subject          VARCHAR(60) NOT NULL,
    UNIQUE(teacher_id, class_section_id, subject)
);

-- Daily Unique Class Access Code — double-layer lock on HW/CW areas
CREATE TABLE class_access_codes (
    code_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_section_id UUID NOT NULL REFERENCES classes_sections(class_section_id) ON DELETE CASCADE,
    access_code      VARCHAR(8) NOT NULL,
    valid_date       DATE NOT NULL DEFAULT CURRENT_DATE,
    generated_by     UUID NOT NULL REFERENCES users(user_id),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(class_section_id, valid_date)
);

-- ----------------------------------------------------------------------------
-- 3. TIMETABLES & SUBSTITUTIONS
-- ----------------------------------------------------------------------------
CREATE TABLE timetable_slots (
    slot_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_section_id UUID NOT NULL REFERENCES classes_sections(class_section_id) ON DELETE CASCADE,
    day_of_week      SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 6), -- Mon..Sat
    period_number    SMALLINT NOT NULL CHECK (period_number BETWEEN 1 AND 10),
    subject          VARCHAR(60) NOT NULL,
    regular_teacher_id UUID NOT NULL REFERENCES users(user_id),
    UNIQUE(class_section_id, day_of_week, period_number)
);

CREATE TABLE substitutions (
    substitution_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slot_id             UUID NOT NULL REFERENCES timetable_slots(slot_id) ON DELETE CASCADE,
    substitution_date   DATE NOT NULL,
    absent_teacher_id   UUID NOT NULL REFERENCES users(user_id),
    substitute_teacher_id UUID NOT NULL REFERENCES users(user_id),
    reason              VARCHAR(120),
    created_by          UUID NOT NULL REFERENCES users(user_id), -- Principal/HOD
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(slot_id, substitution_date)
);

-- ----------------------------------------------------------------------------
-- 4. ASSIGNMENTS  (Homework / Classwork blocks)
-- ----------------------------------------------------------------------------
CREATE TABLE assignments (
    assignment_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_section_id UUID NOT NULL REFERENCES classes_sections(class_section_id) ON DELETE CASCADE,
    subject          VARCHAR(60) NOT NULL,
    work_type        work_type NOT NULL,
    chapter          VARCHAR(120),
    topic            VARCHAR(200),
    instructions     TEXT,
    attachment_url   TEXT,                 -- scanned/OCR'd PDF or markdown doc
    due_date         DATE,
    created_by       UUID NOT NULL REFERENCES users(user_id), -- teacher
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_assignments_class_date ON assignments(class_section_id, due_date);

-- Student submissions (supports offline-drafted answers synced later)
CREATE TABLE submissions (
    submission_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id    UUID NOT NULL REFERENCES assignments(assignment_id) ON DELETE CASCADE,
    student_id       UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    content_markdown TEXT,
    attachment_url   TEXT,
    drafted_offline  BOOLEAN NOT NULL DEFAULT FALSE,
    synced_at        TIMESTAMPTZ,
    submitted_at     TIMESTAMPTZ,
    UNIQUE(assignment_id, student_id)
);

-- ----------------------------------------------------------------------------
-- 5. HOLIDAYS & NOTICES  (Principal's targeted broadcast system)
-- ----------------------------------------------------------------------------
CREATE TABLE holidays (
    holiday_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title        VARCHAR(150) NOT NULL,
    description  TEXT,
    start_date   DATE NOT NULL,
    end_date     DATE NOT NULL,
    icon         VARCHAR(30) DEFAULT 'celebration', -- maps to a festive icon set client-side
    created_by   UUID NOT NULL REFERENCES users(user_id),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notices (
    notice_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title           VARCHAR(150) NOT NULL,
    body            TEXT NOT NULL,
    target_scope    notice_target NOT NULL DEFAULT 'ALL',
    -- target_filters holds the checked class/section/medium combinations, e.g.
    -- [{"class":"10","section":"B","medium":"ENGLISH"}, {"class":"9","section":"A","medium":"HINDI"}]
    target_filters  JSONB NOT NULL DEFAULT '[]',
    is_urgent       BOOLEAN NOT NULL DEFAULT FALSE,
    posted_by       UUID NOT NULL REFERENCES users(user_id),
    posted_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at      TIMESTAMPTZ
);

-- ----------------------------------------------------------------------------
-- 6. CHATBOT AUDIT  (Gemini moderation trail — every prompt logged)
-- ----------------------------------------------------------------------------
CREATE TABLE chatbot_audit (
    audit_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    prompt_text    TEXT NOT NULL,
    response_text  TEXT,
    was_blocked    BOOLEAN NOT NULL DEFAULT FALSE,
    flag_severity  flag_severity NOT NULL DEFAULT 'NONE',
    flag_reason    VARCHAR(200),
    flagged_to_principal BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_chatbot_audit_flags ON chatbot_audit(flag_severity) WHERE was_blocked = TRUE;

-- ----------------------------------------------------------------------------
-- 7. OFFLINE SYNC QUEUE (server-side mirror of IndexedDB outbox, for conflict
--    resolution & audit when the PWA reconnects)
-- ----------------------------------------------------------------------------
CREATE TABLE sync_log (
    sync_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    entity_type   VARCHAR(40) NOT NULL,     -- 'submission' | 'notice_read' | ...
    entity_id     UUID NOT NULL,
    client_ts     TIMESTAMPTZ NOT NULL,
    server_ts     TIMESTAMPTZ NOT NULL DEFAULT now(),
    status        VARCHAR(20) NOT NULL DEFAULT 'SYNCED'
);

-- ----------------------------------------------------------------------------
-- updated_at trigger helper (attach to any table with an updated_at column)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_assignments_updated_at BEFORE UPDATE ON assignments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
