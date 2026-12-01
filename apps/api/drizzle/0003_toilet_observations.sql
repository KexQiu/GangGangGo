ALTER TABLE "synced_toilet_sessions" ALTER COLUMN "bleeding" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "synced_toilet_sessions" ALTER COLUMN "bleeding" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "synced_toilet_sessions" ALTER COLUMN "discomfort" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "synced_toilet_sessions" ALTER COLUMN "discomfort" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "synced_toilet_sessions" ALTER COLUMN "duration_seconds" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "synced_toilet_sessions" ALTER COLUMN "feeling" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "synced_toilet_sessions" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "synced_toilet_sessions" ADD COLUMN "source" text;
--> statement-breakpoint
ALTER TABLE "synced_toilet_sessions" ADD COLUMN "time_precision" text DEFAULT 'minute' NOT NULL;
--> statement-breakpoint
-- Some older summaries only stored a median. Reconstruct the maximum from the complete day's records if available.
UPDATE daily_activity_summaries s SET summary = jsonb_set(s.summary, '{toilet,maxDurationSeconds}',
  COALESCE((SELECT to_jsonb(MAX(t.duration_seconds)) FROM synced_toilet_sessions t
            WHERE t.user_id = s.user_id AND t.local_date = s.local_date AND t.deleted_at IS NULL
            HAVING COUNT(*) = (s.summary #>> '{toilet,sessionCount}')::integer), 'null'::jsonb))
WHERE (s.summary #>> '{toilet,sessionCount}')::integer > 0
  AND COALESCE((s.summary #>> '{toilet,maxDurationSeconds}')::integer, 0) = 0;
--> statement-breakpoint
-- Legacy “normal” entries may be form defaults. Preserve raw observations and exclude ambiguous defaults in shared counts.
UPDATE daily_activity_summaries SET summary = summary #- '{toilet,feelingCounts,normal}'
WHERE summary #> '{toilet,feelingCounts,normal}' IS NOT NULL;
