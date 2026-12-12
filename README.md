# 🧾 Invoice Autopilot — AI-Powered Billing & Cash-Flow Manager

**Live Demo:** [https://invoice-autopilot-orpin.vercel.app/](https://invoice-autopilot-orpin.vercel.app/)

**Invoice Autopilot** is a full-stack web application built for small businesses, clinics, freelancers, and local distributors to eliminate manual bookkeeping. Upload a photo or PDF of any printed or handwritten bill—AI extracts the structured financial data, organizes it into a cash-flow dashboard, flags overdue payments automatically, and drafts one-click WhatsApp and Email reminders without ever accessing your private accounts.

---

## 🎯 The Problem It Solves
Small businesses rarely struggle because of low sales—they struggle because of messy paper/WhatsApp bills, forgotten customer dues (*udhaar*), and hours wasted typing numbers into spreadsheets every month for tax and GST filing. Invoice Autopilot automates the entire workflow from bill capture to payment collection.

---

## ✨ Key Features

* **📸 Snap-to-Ledger (AI Bill Reader):** Upload a photo or PDF of any receipt or invoice. The Gemini Vision API extracts vendor/customer details, phone number, email, subtotal, GST/tax, grand total, and due date into strict JSON.
* **🔍 Side-by-Side Human Verification:** Displays the uploaded bill image next to editable form fields so you can verify and correct any AI extraction in seconds before saving.
* **💰 Dual Cash-Flow Tracking:** Tag and filter entries as **Income** (Receivables — money customers owe you) or **Expense** (Payables — bills you owe suppliers).
* **📊 Real-Time Dashboard:** View Total Billed, Pending Dues, and Overdue Counts at a glance with a fast, searchable invoice table and status badges (`Paid`, `Pending`, `Overdue`).
* **⏰ Automatic Overdue Flagging:** A scheduled daily database job (`pg_cron`) checks due dates every morning and automatically flags past-due invoices in an **Overdue Approval Queue**.
* **🛡️ Human-in-the-Loop Reminders (Zero Account Access):**
  * **One-Click WhatsApp Chaser:** Opens a pre-filled `https://wa.me/` message with the exact customer name, amount, and due date.
  * **One-Click Email Draft:** Opens a pre-filled `mailto:` draft in your default mail client.
  * *Nothing is ever sent automatically without your manual review and click.*
* **🚫 Duplicate Bill Blocker:** Detects matching vendor, amount, and due date entries to prevent accidental double-entry.
* **📥 One-Click Accountant Export:** Filter invoices by month and download a clean `.csv` file ready for GST and tax filing.

---

## 🛠️ Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React, Vite, Tailwind CSS | Fast, mobile-first UI with dark-mode glassmorphism design |
| **Backend & Database** | Supabase (PostgreSQL) | Structured financial tables, Auth, and private Receipt Storage |
| **Automation** | Supabase `pg_cron` | Native daily overdue checks without third-party subscription tools |
| **AI / OCR** | Google Gemini API | Multimodal receipt reading with enforced JSON Schema output |
| **Deployment** | Vercel | Continuous deployment directly from GitHub |

---

## 🔒 Security & Engineering Highlights
* **Row Level Security (RLS):** Database policies scoped to `auth.uid()` ensure every user can only read, write, and delete their own financial records and receipt images.
* **Strict JSON Schema Extraction:** Forces structured AI responses so unpredictable text or blurry receipts never crash the application.
* **Privacy-First Architecture:** Uses native `wa.me` and `mailto:` deep links instead of asking for Gmail OAuth tokens or WhatsApp Business API credentials.

---

## 🗺️ Roadmap
- [ ] Move Gemini API calls to Supabase Edge Functions for server-side key isolation
- [ ] Multi-currency support
- [ ] WhatsApp bot webhook integration for direct bill forwarding

---

## 📄 License
Copyright 2026 Omkar Vijay Dabhade.  
This project is licensed under the [Apache License 2.0](LICENSE) — see the `LICENSE` file for details.
