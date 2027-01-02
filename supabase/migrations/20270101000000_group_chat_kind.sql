-- A reading group's chat (docs/DECISIONS.md, "Group chat"): a new kind of room. In its own migration: a new enum value
-- can't be used in the transaction that adds it.
alter type public.discussion_kind add value if not exists 'club';
