-- Read together (docs/DECISIONS.md, "Read together"): two notification kinds. In their own migration: a new enum value
-- can't be used in the transaction that adds it.
alter type public.notification_type add value if not exists 'group_invite';
alter type public.notification_type add value if not exists 'group_comment';
