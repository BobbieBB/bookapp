-- Chapter-count notices (docs/DECISIONS.md, "Chapter-count notices"). In their own migration: a new enum value can't
-- be used in the transaction that adds it.
alter type public.notification_type add value if not exists 'count_missing';
alter type public.notification_type add value if not exists 'count_added';
