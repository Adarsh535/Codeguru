# Code Guru Student Portal: Report aur Plan

Date: 4 Dec 2026
Base: `Code Guru Student Portal - System Plan.md` (Documents\Code Guru) + abhi ka code (`admin/`, `backend/`, `frontend/`)
Database: **MongoDB hi rahega** (Mongoose, abhi wala Atlas)

---

## Part A: Abhi ke code ki report

### Kya pehle se sahi kaam kar raha hai
- **Backend** (Express + MongoDB): admin login (JWT, lockout, tokenVersion), leads, courses, categories, banners, ads, team, placements, settings, Cloudinary upload, live updates (SSE), audit log model, rate limit, helmet, CSRF.
- **Admin panel**: dashboard, leads CRM, follow-ups, courses manager, banners/ads/team/placements CMS, visitors analytics, reports (CSV).
- **Frontend (live)**: home, courses, course detail, SEO pages (`/learn`, `/city`, Hindi), inquiry form → lead.
- Live database: 139 courses, 6 categories, 25 leads, 1 enrollment, 1 branch, 5 team members.

### Kya sirf dikhawa hai (asli kaam nahi karta)
| Jagah | Problem |
| --- | --- |
| Frontend "login" (BottomBarOtpSheet) | **Koi OTP nahi**, koi student ID nahi. Sirf lead banti hai aur browser ke localStorage mein `isLoggedIn: true` likh diya jaata hai. Koi bhi isse badal sakta hai. |
| `/login` page | Dummy form, submit par kuch nahi hota. |
| Profile / My Batch | Sab localStorage se. Backend se kuch nahi aata. |
| Batch enroll (UTR wala) | `POST /enrollments` login maangta hai, isliye **hamesha fail** hota hai, par student ko "submitted" dikha diya jaata hai. Enrollment database mein jaata hi nahi. |
| Admin: Batches, Attendance, Modules, Assessments, Progress | Hardcoded/nakli data, Save sirf `alert` hai. |
| Admin: Students | Nakli city, trainer, fees, 100% attendance dikhata hai. |
| Admin: Certificates | Sirf browser localStorage mein. |
| Admin: Roles & Permissions, Admin Users, Audit Logs | Sirf dikhane ke liye. **Koi role system nahi hai**, har admin ko sab dikhta hai. |
| Admin: Website Settings, SEO, Communication, Refunds | Save karne par kuch save nahi hota. |

### Bugs / khatre
1. **Secrets git mein hain (sabse zaroori):** `backend/.env.production` git mein commit hai aur usme asli MongoDB, JWT, Twilio, Cloudinary keys hain. Ye GitHub par push ho chuki hain. **Ye saari keys badalni (rotate) padengi**, aur file ko git se hatana hoga.
2. Admin leads ko **har 1.5 second** reload karta hai, upar se SSE bhi. Backend par bahut load.
3. Admin analytics stream mein JWT URL mein jaata hai.
4. **Course card par "Enroll" button kuch nahi karta** (`ClientShell` ka `cloneElement` App Router mein kaam nahi karta). Ye course wali files mein hai. Aapne course ko haath lagane se mana kiya hai, isliye **bina aapki permission ke nahi chhedunga**.
5. Frontend site khulte hi location maangti hai aur har 8 second heartbeat bhejti hai.
6. `NEXT_PUBLIC_API_SECRET_KEY` / `VITE_API_SECRET_KEY`: use nahi hote, aur public hote hain. Hata dene chahiye.

### WhatsApp API ke baare mein
- `WA_PHONE_NUMBER_ID` aur `WA_API_VERSION` mil gaye.
- `WA_TOKEN` jo diya hai wo placeholder hai (`EAAb...aapka_token`), asli token nahi. Asli token **chat mein mat bhejna**, seedha `backend/.env` mein daal dena (main jagah bana dunga).
- WhatsApp par OTP bhejne ke liye Meta mein ek **Authentication template** approve hona zaroori hai (jaise `codeguru_otp`). Uska naam chahiye hoga. Admission ke baad login details bhejne ke liye ek aur **Utility template** lagega.

---

## Part B: Kya hataunga (cleanup)

Sab kuch git mein hai, to zarurat padne par wapas aa sakta hai. **Course se juda kuch nahi hataunga.**

**Backend**
- `api/controllers/codeExecutionController.js`, `api/routes/codeRoutes.js` (band pada code-run feature, security risk)
- `userController` / `submissionController` ke "in-memory" test fallback
- `services/smsService.js` ke Twilio OTP functions (`sendOtpSMS`, `checkTwilioVerify`): WhatsApp OTP inki jagah lega
- `.env` se unused keys: `API_SECRET_KEY`, `TWILIO_VERIFY_SERVICE_SID`; `.env.example` se `MONGODB_DIRECT_URI`

**Admin**
- `.vite/` cache folder
- Kabhi import na hone wali files: `views/index.js`, `models/index.js`, `controllers/index.js`, `utils/sanitize.js`, `services/apiAdminService.js`, `MediaLibraryView`, `ProtectedRoute.jsx`
- Package: `react-easy-crop`
- `VITE_API_SECRET_KEY`

**Frontend** (course files ko chhod ke)
- Kabhi use na hone wale: `controllers/useBannersController.js`, `useBatchController.js`, `useCoursesController.js`, `useTeamController.js`, barrel `index.js` files, `utils/sanitize.js`, `services/realtimeService.js`
- `frontend/README.md` (purana, galat), `public/images/code-gurru-3d-logo.png`
- Packages: `clsx`, `tailwind-merge`, `qrcode`
- `NEXT_PUBLIC_API_SECRET_KEY`
- Dummy `/login` page: naye OTP login se badal dunga

**Root**
- `scratch/` folder (course import ki purani scripts aur logos; courses DB mein aa chuke hain). Git mein nahi hai, isliye delete karne se pehle aapse poochhunga.
- `ENV_REPORT.md` → nayi env report mein mila dunga

Nakli admin screens (Batches, Attendance waghera) delete nahi hongi, **asli wali se badli jayengi**.

---

## Part C: Plan (phase by phase)

Har phase ke baad aapko dikhaunga, phir agla.

### Phase 1: Student registration + WhatsApp OTP + Student ID (sabse pehle)
- **Backend**
  - `Student` model naya banega: mobile (unique, main pehchaan), legal name, email (optional), address, aadhaar ke last 4, branch, **studentId**, status (`registered → admitted → active → completed`), access valid-till.
  - **Student ID** apne aap: `CG-AYD-0001` (branch code + counter).
  - `POST /auth/student/send-otp`: 6 digit OTP, hash karke Mongo mein 5 minute ke liye, rate limit (ek number par 1 minute mein 1, din mein 5).
  - `POST /auth/student/verify-otp`: sahi OTP par student mil jaye to login, warna naya student + ID bane. Login httpOnly cookie (JWT) se.
  - `services/whatsappService.js`: Meta Cloud API (`WA_TOKEN`, `WA_PHONE_NUMBER_ID`, `WA_API_VERSION`).
  - Jo lead pehle se hai uska student se link ho jayega.
  - Purane email/password student routes hatenge.
- **Frontend**
  - Register/Login sheet: mobile → WhatsApp OTP → naam → **Student ID dikhega**.
  - localStorage wala nakli login hatega. `/profile` aur `/my-batch` backend se data layenge.
- **Admin**
  - Asli **Students** screen: list, search, student ID, status, branch.

### Phase 2: Branch + Roles + Access
- `Branch` model mein badhega: code (AYD/LKO), GST no, bill series, manager.
- Naya `Role` model: har module par view/add/edit/delete. `Admin` model ki jagah **Staff** (naam, mobile, branch, role, kisne banaya, "aage access dene ki power").
- Backend middleware: `requirePermission('fees','edit')` + har query branch ke hisaab se filter. Malik ko sab branch.
- Manager apne se zyada access nahi de sakta. Kisi ka access band hone par uske neeche diya gaya access bhi band.
- Admin: Roles & Access screen (UI design wala), sidebar sirf allowed modules dikhaye.
- Har badlav audit log mein, aur Audit Logs screen asli banegi.

### Phase 3: Calling → Counselling → Admission
- Lead model mein: assigned caller, call status (ruchi hai / baad mein / nahi uthaya / ruchi nahi / counselling ready), follow-up date, call history.
- Auto-assign (bari-bari), caller ki daily report.
- Counsellor form: course, fees, kishtein, duration, batch, notes, free/scholarship course.
- Approve hone par student `admitted`, aur WhatsApp par login details.

### Phase 4: Batch + roz ka topic + Student dashboard
- `Batch` model (course, teacher, timing, start/end). Student ko batch mein jodna, badalna, hatana.
- Teacher roz ka topic/update daale, aur batch ko notification jaaye.
- Student dashboard (UI `index.html` jaisa): ID card, course, bacha hua samay, aaj ka topic.

### Phase 5: Attendance + Audit
- Punch in/out: GPS (lat/long), branch ka geofence, live selfie (Cloudinary), device binding, consent (DPDP).
- Teacher/admin daily audit: approve / sawal / absent. Approve ke baad hi student ko dikhe. Chhutti ki arzi.

### Phase 6: Fees + Finance + GST
- Fee plan, kishtein, jama, baki, reminder (WhatsApp). GST bill/rasid (PDF), kharche, reports. Online payment (Razorpay) baad mein.

### Phase 7: Chat + Notifications
- Student ↔ teacher/counsellor/admin, batch group, file/photo/voice, read ticks. Live notifications. Zaroori wale WhatsApp par bhi.

### Phase 8: Certificate + Verification + Placement
- Eligibility check (75% attendance, poori fees), PDF certificate + QR + unique no., public `/verify` page.
- Placement list, interviews, industry visits.

### Saath mein chhote fixes
- Leads ka 1.5 second polling hata ke sirf SSE.
- Analytics stream se JWT URL se hatana.
- Site khulte hi location maangna band (sirf form bharte waqt).

---

## Part D: Aapse kya chahiye
1. **Asli WA_TOKEN**: khud `backend/.env` mein daalna (chat mein nahi). Permanent (System User) token ho to best.
2. Meta mein approved **OTP template ka naam** (aur language, jaise `en` / `hi`).
3. Pehli branch ka **code** (jaise Ayodhya = `AYD`).
4. Secrets rotate karne ki permission/plan (MongoDB password, JWT secret, Twilio, Cloudinary). Ye aapke accounts mein hota hai.
5. Course card ka "Enroll" bug theek karna hai ya nahi (course files mein hai).
