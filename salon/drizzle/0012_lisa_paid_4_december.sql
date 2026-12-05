-- 4 December 2026: Lisa received everything she was owed that day, 1 125 of commission and 100 of tips.
UPDATE cash_movements SET amount_cents = -122500 WHERE id = '02cea2e8-97c6-4507-81fe-0cb5c5556912' AND amount_cents = -117500;
--> statement-breakpoint
-- The drawer should then have held 250 + 1 750 + 50 - 1 225 = 825; 875 were counted.
UPDATE cash_sessions SET expected_cents = 82500 WHERE id = 'aa4d29ae-530b-4ac4-aeb7-dac45de7a2dd' AND expected_cents = 87500 AND counted_cents = 87500
  AND (SELECT COUNT(*) FROM cash_movements m WHERE m.id = '02cea2e8-97c6-4507-81fe-0cb5c5556912' AND m.amount_cents = -122500) = 1;
