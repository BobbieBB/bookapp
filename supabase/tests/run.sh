#!/usr/bin/env bash
# Applies all migrations to a throwaway database and runs the SQL tests.
# Usage: PGHOST=/tmp PGPORT=5432 PGUSER=postgres supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=bookapp_test
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -q -v ON_ERROR_STOP=1 -d $DB -f tests/auth_stub.sql
for f in migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d $DB -f "$f"; done
psql -v ON_ERROR_STOP=1 -d $DB -f tests/spoiler_rules.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/story_rules.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/book_chapters.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/discussions.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/discover.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/discover_complete_only.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/safety.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/home.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/covers.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/analytics.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/push.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/cover_sweep.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/account.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/moderation.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/moderation_email.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/moderation_notices.test.sql
bash tests/moderation_email_log.test.sh
psql -v ON_ERROR_STOP=1 -d $DB -f tests/terms_acceptance.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/private_library.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/library_order.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/story_readers.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/reading_goals.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/admin_story_tools.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/journal.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/biblioman.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/public_covers.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/readings.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/cover_reads.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/friends.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/read_together.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/locked_fics_friends.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/suspend.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/profile_privacy.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/account_cleanup.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/adult_confirmed.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/section_labels.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/missing_chapter_counts.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/fic_without_link.test.sql
psql -v ON_ERROR_STOP=1 -d $DB -f tests/locked_fics.test.sql
bash tests/account_race.test.sh
bash tests/bump_race.test.sh
bash tests/push_race.test.sh
bash tests/account_cleanup_race.test.sh
