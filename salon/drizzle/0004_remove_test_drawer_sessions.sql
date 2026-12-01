-- One-off, at the owner's request on 1 December 2026: removes the two cash-drawer sessions opened and closed
-- as a trial that night, and the single "Cafe" withdrawal recorded in one of them. Named by their ids, so nothing
-- else can match. The one (already cancelled) ticket made during the trial is kept and simply no longer points at a drawer.
UPDATE tickets SET cash_session_id = NULL WHERE cash_session_id IN ('1831e805-4fb5-4e02-8aa6-24f7294747e5', '7d6cbb49-2140-43bd-8c76-4ce691579540');
--> statement-breakpoint
DELETE FROM cash_movements WHERE session_id IN ('1831e805-4fb5-4e02-8aa6-24f7294747e5', '7d6cbb49-2140-43bd-8c76-4ce691579540');
--> statement-breakpoint
DELETE FROM cash_sessions WHERE id IN ('1831e805-4fb5-4e02-8aa6-24f7294747e5', '7d6cbb49-2140-43bd-8c76-4ce691579540') AND closed_at IS NOT NULL;
--> statement-breakpoint
DELETE FROM audit_log WHERE action = 'cash.close' AND entity_id IN ('1831e805-4fb5-4e02-8aa6-24f7294747e5', '7d6cbb49-2140-43bd-8c76-4ce691579540');
