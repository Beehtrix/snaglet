-- Docs carry no due date, assignee or priority: that data belongs to table
-- rows. Nothing reads or writes these columns.
ALTER TABLE public.docs
  DROP COLUMN IF EXISTS due_at,
  DROP COLUMN IF EXISTS assigned_to,
  DROP COLUMN IF EXISTS priority;
