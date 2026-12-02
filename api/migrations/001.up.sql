CREATE TABLE schools (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    district_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (district_id, name)
);

CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name text NOT NULL CHECK (btrim(full_name) <> ''),
    email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('teacher', 'school_admin', 'district_admin')),
    school_id uuid REFERENCES schools,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated')),
    verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (school_id IS NOT NULL OR role = 'district_admin')
);

CREATE TABLE consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users,
    policy_version text NOT NULL,
    accepted_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, policy_version)
);

CREATE TABLE email_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users,
    token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
    expires_at timestamptz NOT NULL,
    used_at timestamptz
);

CREATE TABLE sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users,
    token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
    created_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    CHECK (last_seen_at >= created_at)
);

CREATE TABLE categories (
    id integer PRIMARY KEY,
    name text NOT NULL UNIQUE,
    sort_order integer NOT NULL UNIQUE
);
CREATE TABLE subjects (LIKE categories INCLUDING ALL);
CREATE TABLE grade_levels (LIKE categories INCLUDING ALL);

CREATE TYPE file_status AS ENUM ('published', 'flagged_for_revision', 'taken_down');

CREATE TABLE version_groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES users,
    school_id uuid NOT NULL REFERENCES schools,
    normalized_filename text NOT NULL CHECK (
        normalized_filename <> '' AND normalized_filename = lower(btrim(normalized_filename))
    ),
    UNIQUE (owner_id, school_id, normalized_filename),
    UNIQUE (id, owner_id, school_id, normalized_filename)
);

CREATE TABLE files (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_group_id uuid NOT NULL,
    version integer NOT NULL CHECK (version > 0),
    is_current boolean NOT NULL DEFAULT true,
    owner_id uuid NOT NULL,
    school_id uuid NOT NULL,
    category_id integer NOT NULL REFERENCES categories,
    subject_id integer NOT NULL REFERENCES subjects,
    grade_level_id integer NOT NULL REFERENCES grade_levels,
    quarter smallint CHECK (quarter BETWEEN 1 AND 4),
    title text NOT NULL CHECK (btrim(title) <> ''),
    description varchar(160) NOT NULL CHECK (btrim(description) <> ''),
    original_filename text NOT NULL,
    normalized_filename text GENERATED ALWAYS AS (lower(btrim(original_filename))) STORED,
    mime_type text NOT NULL,
    file_size bigint NOT NULL CHECK (file_size > 0),
    onedrive_item_id text NOT NULL UNIQUE,
    status file_status NOT NULL DEFAULT 'published',
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (version_group_id, version),
    FOREIGN KEY (version_group_id, owner_id, school_id, normalized_filename)
        REFERENCES version_groups (id, owner_id, school_id, normalized_filename)
);
CREATE UNIQUE INDEX files_one_current ON files (version_group_id) WHERE is_current;
CREATE INDEX files_school_current ON files (school_id, uploaded_at DESC, id) WHERE is_current;

CREATE TABLE file_flags (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id uuid NOT NULL REFERENCES files,
    flagged_by uuid NOT NULL REFERENCES users,
    reason text NOT NULL CHECK (btrim(reason) <> ''),
    flagged_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz
);
CREATE UNIQUE INDEX file_flags_one_open ON file_flags (file_id) WHERE resolved_at IS NULL;

CREATE TABLE shared_references (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id uuid NOT NULL REFERENCES files,
    user_id uuid NOT NULL REFERENCES users,
    added_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (file_id, user_id)
);

CREATE TABLE audit_log (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id uuid REFERENCES users,
    action text NOT NULL,
    target_type text NOT NULL,
    target_id text NOT NULL,
    at timestamptz NOT NULL DEFAULT now(),
    meta jsonb NOT NULL DEFAULT '{}'
);

INSERT INTO categories VALUES
    (1, 'Contextualized Learning Materials', 1),
    (2, 'Lesson Plan (Contextualized)', 2),
    (3, 'Programs and Interventions', 3),
    (4, 'Assessment', 4),
    (5, 'Reading Materials', 5);

INSERT INTO subjects VALUES
    (1, 'Araling Panlipunan', 1), (2, 'English', 2), (3, 'Filipino', 3),
    (4, 'Mathematics', 4), (5, 'Science', 5), (6, 'MAPEH', 6),
    (7, 'TLE', 7), (8, 'Values Education', 8);

INSERT INTO grade_levels
SELECT grade, CASE WHEN grade = 0 THEN 'Kinder' ELSE 'Grade ' || grade END, grade
FROM generate_series(0, 12) AS grade;

-- TODO(JM): replace placeholder names with the approved SF2 school list.
INSERT INTO schools (id, name, district_id) VALUES
    ('00000000-0000-4000-8000-000000000001', 'Placeholder School A', '00000000-0000-4000-8000-000000000000'),
    ('00000000-0000-4000-8000-000000000002', 'Placeholder School B', '00000000-0000-4000-8000-000000000000');
