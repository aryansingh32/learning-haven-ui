-- =============================================================================
-- W2: Built-in institutional role enum values
--
-- Split into its own migration file because Postgres forbids referencing newly
-- added enum values inside the same transaction that executes ALTER TYPE ... ADD VALUE.
-- =============================================================================

alter type campus.org_role add value if not exists 'principal';
alter type campus.org_role add value if not exists 'exam_controller';
alter type campus.org_role add value if not exists 'hod';
alter type campus.org_role add value if not exists 'auditor';
