-- 5 December 2026: the drawer was opened with 825 MAD, what was counted the evening before (owner's correction).
-- If it has already been closed, what it was expected to hold drops by the same 50.
UPDATE cash_sessions SET expected_cents = IF(expected_cents IS NULL, NULL, expected_cents - 5000), float_cents = 82500
  WHERE id = '9b8ff18e-3f52-4c44-9681-9056a4bb4df8' AND day = '2026-12-05' AND float_cents = 87500;
