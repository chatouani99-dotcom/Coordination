#!/bin/sh
# Base locale de développement uniquement : efface tout, recrée les tables et les données de départ.
set -e
mariadb -e "drop database if exists chattal; create database chattal character set utf8mb4 collate utf8mb4_unicode_ci"
npx tsx scripts/migrate.ts >/dev/null
SEED_ADMIN_EMAIL=admin@example.com SEED_ADMIN_PASSWORD=chattal-dev-2026 npx tsx scripts/seed.ts
npx tsx scripts/patches.ts
npx tsx scripts/seed-dev.ts
