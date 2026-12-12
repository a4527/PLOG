BEGIN;

ALTER TABLE job_postings ADD COLUMN recruitment_round text;

COMMIT;
