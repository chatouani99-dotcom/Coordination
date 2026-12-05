-- 4 December 2026, corrected at the owner's request. Every statement names the rows it expects and does nothing a second time.
-- Client "Ritz" is Rita.
UPDATE clients SET name = 'Rita' WHERE id = '1d17a9aa-8806-4ef3-a49d-25f92e79a145' AND name = 'Ritz';
--> statement-breakpoint
UPDATE tickets SET client_name = 'Rita' WHERE client_id = '1d17a9aa-8806-4ef3-a49d-25f92e79a145' AND client_name = 'Ritz';
--> statement-breakpoint
UPDATE appointments SET client_name = 'Rita' WHERE client_id = '1d17a9aa-8806-4ef3-a49d-25f92e79a145' AND client_name = 'Ritz';
--> statement-breakpoint
-- Rita paid 550 by one transfer: 500 for the service and 50 for Lisa. Sandra paid 600 in cash: 550 and 50 for Lisa.
INSERT INTO tips (id, ticket_id, staff_id, amount_cents, method, drawer_cents, created_at)
  SELECT '7f0b6c1e-4a52-4d0e-9a13-0d1204000013', k.id, 'b5e5eadb-395f-4957-b6c4-4978e09e49a2', 5000, 'transfer', 0, k.created_at FROM tickets k
  WHERE k.id = 13 AND k.day = '2026-12-04' AND k.total_cents = 50000 AND k.status = 'paid' AND NOT EXISTS (SELECT 1 FROM tips x WHERE x.ticket_id = 13);
--> statement-breakpoint
INSERT INTO tips (id, ticket_id, staff_id, amount_cents, method, drawer_cents, created_at)
  SELECT '7f0b6c1e-4a52-4d0e-9a13-0d1204000016', k.id, 'b5e5eadb-395f-4957-b6c4-4978e09e49a2', 5000, 'cash', 5000, k.created_at FROM tickets k
  WHERE k.id = 16 AND k.day = '2026-12-04' AND k.total_cents = 55000 AND k.status = 'paid' AND NOT EXISTS (SELECT 1 FROM tips x WHERE x.ticket_id = 16);
--> statement-breakpoint
-- A paid appointment shows the services that were really done and paid: those of its ticket.
UPDATE appointments SET items = '[{"serviceId":"cb1ed555-b41e-4cae-b588-91a1144b17ab","name":"Refill S (0-3)","priceCents":40000,"durationMin":90},{"serviceId":"fe0522a4-681a-4a8e-aa68-4ea3568455c2","name":"Chrome Finish","priceCents":10000,"durationMin":15},{"serviceId":"0e337269-cd3e-4f23-845a-2a77bb55d652","name":"Removal of Our Work","priceCents":5000,"durationMin":20}]' WHERE id = '8dc47212-67fd-4fac-bf31-1aa7e49ecf31' AND ticket_id = 16;
--> statement-breakpoint

UPDATE appointments SET items = '[{"serviceId":"3f28741a-6005-41a6-b089-12cf25d9faa3","name":"Russian Pedicure with Gel Polish","priceCents":40000,"durationMin":90},{"serviceId":"cb1ed555-b41e-4cae-b588-91a1144b17ab","name":"Refill S (0-3)","priceCents":40000,"durationMin":90}]' WHERE id = 'a749bb22-791a-4ef7-958a-8e5c49ed2eb7' AND ticket_id = 15;
--> statement-breakpoint

UPDATE appointments SET items = '[{"serviceId":"3f28741a-6005-41a6-b089-12cf25d9faa3","name":"Russian Pedicure with Gel Polish","priceCents":40000,"durationMin":90},{"serviceId":"cb1ed555-b41e-4cae-b588-91a1144b17ab","name":"Refill S (0-3)","priceCents":40000,"durationMin":90},{"serviceId":"0e337269-cd3e-4f23-845a-2a77bb55d652","name":"Removal of Our Work","priceCents":5000,"durationMin":20},{"serviceId":"0e337269-cd3e-4f23-845a-2a77bb55d652","name":"Removal of Our Work","priceCents":5000,"durationMin":20}]' WHERE id = 'c45392e1-4059-4a83-8e80-fe297fc08ac9' AND ticket_id = 3;
--> statement-breakpoint

UPDATE appointments SET items = '[{"serviceId":"29ba1d53-a5c7-469c-9bad-42a25928e38b","name":"Refill M (4-5)","priceCents":50000,"durationMin":105},{"serviceId":"3f28741a-6005-41a6-b089-12cf25d9faa3","name":"Russian Pedicure with Gel Polish","priceCents":40000,"durationMin":90},{"serviceId":"fe0522a4-681a-4a8e-aa68-4ea3568455c2","name":"Chrome Finish","priceCents":10000,"durationMin":15},{"serviceId":"fe0522a4-681a-4a8e-aa68-4ea3568455c2","name":"Chrome Finish","priceCents":10000,"durationMin":15}]' WHERE id = 'd8a53159-dfec-46e6-839a-3855879e1a42' AND ticket_id = 1;
--> statement-breakpoint

UPDATE appointments SET items = '[{"serviceId":"eedab395-6a82-432c-9a96-1faa7d1982fe","name":"Russian Manicure with Gel Polish","priceCents":40000,"durationMin":90},{"serviceId":"249348c9-6e78-4dbc-bf49-57a1214b1a5d","name":"Nail Repair","priceCents":5000,"durationMin":10},{"serviceId":"249348c9-6e78-4dbc-bf49-57a1214b1a5d","name":"Nail Repair","priceCents":5000,"durationMin":10}]' WHERE id = 'f868dd1e-61e8-45db-bf04-b799e1f24adb' AND ticket_id = 4;
--> statement-breakpoint
-- One drawer for the day: opened in the morning with 250 MAD, closed once at the last closing.
-- In it: 250 + 1 750 cash sales + 50 cash tip - 1 175 handed to Lisa (1 125 commission + the 50 cash tip) = 875, the amount counted.
UPDATE cash_movements SET amount_cents = -117500, reason = 'Commission + pourboires Lisa 04/12' WHERE id = '02cea2e8-97c6-4507-81fe-0cb5c5556912' AND amount_cents = -112500;
--> statement-breakpoint
DELETE FROM cash_sessions WHERE id = '2e235f58-3a56-4c78-8a46-43d56d56f20f' AND day = '2026-12-04' AND float_cents = 0 AND expected_cents = 0
  AND NOT EXISTS (SELECT 1 FROM tickets k WHERE k.cash_session_id = '2e235f58-3a56-4c78-8a46-43d56d56f20f') AND NOT EXISTS (SELECT 1 FROM cash_movements m WHERE m.session_id = '2e235f58-3a56-4c78-8a46-43d56d56f20f');
--> statement-breakpoint
UPDATE cash_sessions SET float_cents = 25000, closed_at = '2026-12-04 21:35:23', expected_cents = 87500, counted_cents = 87500
  WHERE id = 'aa4d29ae-530b-4ac4-aeb7-dac45de7a2dd' AND float_cents = 0 AND expected_cents = 62500 AND counted_cents = 137500;
--> statement-breakpoint
INSERT INTO audit_log (id, staff_id, action, entity, entity_id, data)
  SELECT UUID(), NULL, 'day.corrected', 'cash_session', 'aa4d29ae-530b-4ac4-aeb7-dac45de7a2dd', JSON_OBJECT('note', '4 December corrected at the owner''s request: float 250, one drawer, tips for Lisa on tickets 13 and 16, client Rita, appointments aligned with their tickets')
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.action = 'day.corrected' AND a.entity_id = 'aa4d29ae-530b-4ac4-aeb7-dac45de7a2dd');
