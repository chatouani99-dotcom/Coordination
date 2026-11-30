# Velours de Moscou — salon system

Agenda, caisse with 80 mm receipt, clients, stock, cash drawer and team accounts for the salon.
One web app (Next.js + MySQL): the caisse and every phone open the same address and see the same data.
This folder is independent from `../app` (CHATTAL Project Control) and can be moved to its own repository as is.

## Who sees what

| Account | Screens |
|---|---|
| Owner, Manager | everything: agenda, caisse, clients, day report, stock, services and prices, team and PINs, ticket cancellation |
| Caisse | agenda, caisse, clients, day report and cash drawer, stock movements. Fixed prices; discount above 10 % asks for an admin PIN |
| Master | her own column of the agenda (no phone numbers), "arrived / finished", extras added from the chair, her own earnings |

Sign-in: the salon code once per device (`SALON_CODE`), then a name and a PIN. Five wrong PINs block the account for five minutes.

## Rules enforced on the server

- A master is never double-booked; a paid appointment can no longer be changed.
- A paid ticket is never edited, only cancelled by an admin with a reason; cancelling puts the products back in stock.
- Stock changes only through recorded movements. Prices are checked against the price list when the ticket is paid.
- Amounts are stored in centimes; days and hours are salon-local (Morocco, GMT all year since 20 September 2026).

## Run

```sh
npm install
cp .env.example .env.local      # DATABASE_URL, SALON_CODE, SETUP_SECRET
npm run build && npm start
curl -H "Authorization: Bearer $SETUP_SECRET" http://localhost:3000/api/setup
```

`/api/setup` applies the migrations and, on an empty database, creates the team, the printed price list and example stock.
It answers once with each person's starting PIN: note them, then change them in Team.

`npm test` checks money, dates, the discount limit and overlap rules. Interface texts (French, English, Russian) live in `scripts/dict.py`.
After a schema change: `npm run db:generate`.

## Online

Live on `https://immense-mediumblue-raven-64.hostingersite.com` (Hostinger Business, Node.js 22, database `u552693503_velours`).
New version: upload `git archive --format=zip -o app.zip HEAD:salon` to the site's `public_html`, start a Node.js build (type `next`), then call `GET /api/setup` with `SETUP_SECRET` to apply pending migrations.

## Receipt printer (WDLink WD8280, 80 mm)

- **Android tablet (the caisse):** the browser cannot reach a receipt printer by itself. Install the RawBT app, connect the printer in it (USB cable with an OTG adapter, or Bluetooth / network if the printer has it), then on any receipt open the line under the buttons and choose "receipt printer from a tablet". The device remembers it; receipts then print straight after payment and a cash sale opens the drawer.
- **Computer:** install the printer driver, paper 80 mm, no margins; the receipt prints through the normal print window (`chrome --kiosk-printing` skips the window).

## Not built yet

Lash services (price list not received), WhatsApp reminders, online booking, gift cards and packages, month-end pay sheets, offline mode.
