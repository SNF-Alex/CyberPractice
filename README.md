# React Contact Form (EmailJS) with Backend/Frontend Structure

This workspace contains a simple React contact form that sends emails using EmailJS, plus a placeholder Express backend.

Structure:
- `frontend/` – Vite + React app with a contact form wired to EmailJS
- `backend/` – Express server with a basic health endpoint

## Prerequisites
- Node.js 18+
- EmailJS account: https://www.emailjs.com/

## Configure EmailJS (required)
1. Create a Service in EmailJS.
2. Create a Template with these variables:
   - `from_name`
   - `from_email`
   - `message`
3. Get your:
   - Service ID
   - Template ID
   - Public Key
4. Copy `frontend/.env.example` to `frontend/.env.local` and fill the values:
```
VITE_EMAILJS_SERVICE_ID=your_service_id
VITE_EMAILJS_TEMPLATE_ID=your_template_id
VITE_EMAILJS_PUBLIC_KEY=your_public_key
```

## Configure Neon Postgres (backend)
1. Create a Neon project and a database.
2. Get the connection string in the form:
   - postgresql://USER:PASSWORD@HOST/DB?sslmode=require
3. In `backend`, copy `.env.example` to `.env` and set `DATABASE_URL`.
4. Start the backend: `npm run dev`. On first run it will create the `keys` table.

### Manage keys via API (admin only)
Send `x-admin-token: <BACKEND_ADMIN_TOKEN>` or `Authorization: Bearer <BACKEND_ADMIN_TOKEN>`.
- List all: GET http://localhost:3000/api/keys
- Get one: GET http://localhost:3000/api/keys/<key_name>
- Upsert single: PUT http://localhost:3000/api/keys/<key_name> with JSON: { "key_value": "..." }

These keys are stored in the `keys` table and are encrypted at rest.

## Drizzle ORM setup (backend)
Drizzle is included for experimentation, but the encrypted keys path does not use Drizzle. You can still:
1. Install: `npm install drizzle-orm` and `npm install -D drizzle-kit`.
2. Configure `backend/drizzle.config.js` with `DATABASE_URL`.
3. Define schema in `backend/db/schema.js`.
4. Generate migrations: `npm run drizzle:generate`
5. Push to DB: `npm run drizzle:push`

Migrations will be stored in `backend/drizzle/`.

## Encrypted keys at rest (Option B: per-item AES-GCM with scrypt)
- Backend stores the three EmailJS values encrypted using AES-256-GCM per item.
- Each value has its own random salt (for key derivation) and nonce (IV). A key is derived from a single server secret using scrypt.
- Set `ENCRYPTION_KEY` in `backend/.env` to a strong random string (server secret). The derived keys are ephemeral and discarded after use.
- Table: `keys` with columns for each item: `<NAME>_CT`, `<NAME>_SALT`, `<NAME>_NONCE` where NAME is one of:
  - `VITE_EMAILJS_SERVICE_ID`
  - `VITE_EMAILJS_TEMPLATE_ID`
  - `VITE_EMAILJS_PUBLIC_KEY`

Migration from older pgcrypto scheme:
- On startup, the server detects legacy pgcrypto columns and migrates any existing values to the new AES-GCM format automatically, then nulls the legacy columns.

Generate a secret (PowerShell example):
- `[Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))`

Security notes:
- Do not send decrypted values to the public frontend if you want secrecy.
- Use HTTPS and restrict CORS.
- Rotate `ENCRYPTION_KEY` by re-encrypting values. With Option B you can implement rotation by reading each item, re-deriving from the new secret, and writing back.

## Install
- Frontend:
  - PowerShell:
    - `cd frontend`
    - `npm install`
- Backend:
  - PowerShell:
    - `cd backend`
    - `npm install`

## Run (two terminals)
- Backend:
  - PowerShell:
    - `cd backend`
    - `npm run dev`
  - Server starts at http://localhost:3000
- Frontend:
  - PowerShell:
    - `cd frontend`
    - `npm run dev`
  - App at http://localhost:5173

Open the app, fill the form, and click Send. If configured correctly, EmailJS will deliver the message.

Notes:
- Backend is not required for EmailJS but is included as a scaffold for future features (rate limiting, auditing, spam checks, etc.).
- Health endpoint: http://localhost:3000/api/health
