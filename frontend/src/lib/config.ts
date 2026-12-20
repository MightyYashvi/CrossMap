// The ONE place the backend URL lives.
// Set NEXT_PUBLIC_API_URL in frontend/.env.local (locally) or in Vercel's project settings.
// Set NEXT_PUBLIC_API_URL (Vercel project settings, or .env.local) to the backend: https://crossmap-api.onrender.com.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
