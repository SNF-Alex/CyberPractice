# Simple Contact Form (React + Vite + EmailJS)

This is a minimal contact form using React (Vite) on the frontend and a placeholder Express backend. The form sends emails via EmailJS directly from the browser.

## Prerequisites
- Node.js 18+
- EmailJS account (https://www.emailjs.com/)

## Setup
1. In the `frontend` folder, create a `.env.local` based on `.env.example`:
   - `VITE_EMAILJS_SERVICE_ID` – your EmailJS service ID
   - `VITE_EMAILJS_TEMPLATE_ID` – your EmailJS template ID
   - `VITE_EMAILJS_PUBLIC_KEY` – your EmailJS public key

2. Install dependencies:
   - Frontend:
     - `npm install`
   - Backend:
     - `npm install`

## Development
- Start backend (port 3000):
  - `npm run dev`
- Start frontend (port 5173 by default):
  - `npm run dev`

The frontend includes a health check request you can open manually at `http://localhost:3000/api/health` to verify the backend is running.

## Notes
- EmailJS sends emails from the client; no backend endpoint is required.
- You can extend the backend later for custom logic, rate limiting, or to proxy EmailJS if you prefer server-side sending.
