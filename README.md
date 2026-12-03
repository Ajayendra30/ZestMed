# ZESTMED – Premium Healthcare Platform

**Your Health, Our Priority.**

A modern, responsive healthcare platform designed to simplify medicine ordering, diagnostic test booking, prescription management, and doorstep healthcare services.

---

## 🌟 Project Overview

**ZESTMED** is a healthcare web platform that brings pharmacy services, diagnostic testing, and patient healthcare management together in one place.

The platform provides an intuitive user experience with a clean medical design, responsive layouts, interactive components, and dedicated dashboards for patients, lab executives, and administrators.

### Key Highlights

- Online medicine browsing and ordering
- Diagnostic test discovery and booking
- Prescription upload workflow
- Home sample collection scheduling
- Patient health dashboard
- Lab executive operations dashboard
- Centralized administrative dashboard
- Responsive design for desktop, tablet, and mobile devices

### Design Identity

| Element | Specification |
|---|---|
| Primary Blue | `#1677C8` |
| Secondary Teal | `#14B8A6` |
| Background | `#F8FAFC` |
| Typography | Inter & Plus Jakarta Sans |
| Icon Library | Lucide React |
| Design Style | Modern, clean, premium healthcare UI |

---



## 🛠️ Technology Stack

### Frontend

- **Framework:** React.js 18.3.1
- **Build Tool:** Vite 6.0.1
- **Styling:** Tailwind CSS 3.4.16
- **Routing:** React Router DOM 6.28.0
- **Icons:** Lucide React
- **State Management:** React Context API
- **Persistence:** Browser LocalStorage (demo session persistence)

### React Context Providers

- `CartContext` – Shopping cart management
- `AuthContext` – Demo authentication and user session
- `LocationContext` – Location and PIN code management
- `ToastContext` – Application notifications and feedback

### Database & Backend Architecture

**Node.js and Express.js MVC API with the existing SQLite database.**

The React frontend keeps its existing pages and connects to REST endpoints served by Express. The backend reuses the current SQLite file, connection settings, tables, and records:

- **Database Engine:** SQLite (`node:sqlite`)
- **Database file:** `data/zestmed.sqlite` by default; override with `SQLITE_DATABASE_PATH`
- **Data service layer:** `src/lib/databaseClient.js` and `src/services/databaseService.js`
- **Express entry points:** `server.js` for standalone API hosting and `server/app.js` for Express configuration
- **MVC layout:** `server/routes/`, `server/controllers/`, `server/models/`, `server/middleware/`, and `server/config/`
- **SQLite persistence and bookings:** `server/sqliteStore.js`, `server/config/database.js`, and `server/bookingApiService.js`
- **Razorpay:** `server/razorpayService.js` verifies gateway signatures and `server/controllers/paymentController.js` persists verified payments and updates bookings
- **Record format:** Existing logical tables are stored as JSON rows in SQLite; the server applies the existing field filters and unique business-key indexes.
- **Tables:**
  - `profiles` – Patient and administrator user accounts with phone, full name, email, age, gender, blood group, address
  - `roles` & `user_roles` – Access control roles (`PATIENT`, `LAB_EXECUTIVE`, `ADMIN`)
  - `addresses` – Patient delivery and sample collection addresses
  - `medicines` & `medicine_categories` – Complete pharmacy catalog
  - `orders` & `order_items` – Medicine orders placed by patients
  - `diagnostic_tests` & `health_packages` – NABL-accredited diagnostic tests and health packages
  - `test_bookings` – Home collection lab test bookings
  - `doctor_appointments` – Doctor consultation appointments
  - `physiotherapy_bookings` – Physiotherapy session bookings
  - `surgery_bookings` – Surgery package bookings
  - `wellness_bookings` – Preventive health and wellness package bookings
  - `lab_executives` – Phlebotomists and field diagnostic team
  - `inquiries` – Contact and customer support messages
- **Patient data access:** The server applies account ownership checks to patient records.
- **Local files:** `data/uploads` by default; override with `SQLITE_STORAGE_PATH`.

### Admin and Lab Staff Sign-In

- Protected portals redirect to `/admin/login` and `/lab/login` and require an active SQLite staff account plus a server-verified 6-digit OTP.
- Admin identities must have an `Admin` role in `profiles` (or an assigned admin role in `user_roles`); lab identities must be active in `lab_executives` or have a lab role in `profiles`.
- OTPs expire after 5 minutes, allow 4 attempts, and are rate limited. Successful sign-in issues an 8-hour HS256 JWT backed by a revocable SQLite session; logout revokes it.
- Local Vite development displays the server-generated, random staff OTP with a clear development-only label (and logs it in the API terminal) when SMS is not configured; it still uses server-side expiry and OTP verification. Standalone local API development requires `NODE_ENV=development` and `OTP_DEV_MODE=true`. Production never returns a test OTP and fails closed without `OTP_DELIVERY_URL` (plus optional `OTP_DELIVERY_TOKEN`); configure `JWT_SECRET` in production.
- Provision an initial local staff account with `npm run provision:staff`. This is a local operator command; it does not expose a public account-creation endpoint.

SQLite is persistent for a local or single-server deployment. Use a host with a persistent disk when deploying this setup to production.

---

# 📱 Platform Features

## 1. Public Website & Homepage

The ZESTMED homepage provides a complete introduction to the healthcare platform.

### Sticky Header & Navigation

- ZESTMED branding with medical cross logo
- Navigation links: Home, Medicines, Lab Tests, Health Packages, About Us, and Contact
- Location selector with city and PIN code
- Quick prescription upload
- Shopping cart with dynamic quantity counter
- Demo authentication and patient profile dropdown
- Responsive mobile navigation drawer

### Hero Section

- Main tagline: "Your Health, Our Priority."
- Call-to-action buttons:
  - Book a Lab Test
  - Order Medicines
  - Upload Prescription
- Healthcare-themed doctor illustration
- Floating feature cards highlighting home collection, pharmacy authenticity, and ratings
- Trust metrics showcasing patients, medicine quality, and pickup services

### Smart Search

- Real-time frontend search across medicines, diagnostic tests, and health packages
- Category-based search filters
- Instant search suggestions
- Empty search state with guidance
- Direct navigation to product and test details

### Medicine & Diagnostic Discovery

- Medicine category shortcuts
- Diagnostic test categories
- Health package recommendations
- Interactive product and test detail modals
- Responsive product and diagnostic cards

### Home Collection

- PIN code serviceability checker
- Appointment scheduling modal
- Date and time slot selection
- Patient address entry
- Demo appointment reservation workflow

### Additional Homepage Sections

- How ZESTMED Works
- Why Choose ZESTMED
- Customer Testimonials
- Frequently Asked Questions
- Newsletter Subscription
- Professional Footer

---

## 2. Medicine Store – `/medicines`

A dedicated medicine shopping interface with product discovery and filtering.

### Features

- 16 demo medicine products
- 10 medicine categories
- Product manufacturer and pricing information
- Discount and prescription-required badges
- Product stock status and ratings
- Salt composition and dosage form information
- Product detail modal
- Dynamic sidebar filters:
  - Price
  - Dosage Form
  - Prescription Requirement
  - Categories
- Prescription upload shortcut
- Medicine refill reminder

---

## 3. Diagnostic Tests & Booking – `/diagnostics`

A dedicated diagnostic discovery and booking module.

### Features

- 16 individual diagnostic test listings
- 6 preventive health packages
- Diagnostic categories:
  - Full Body Checkup
  - Blood Tests
  - Diabetes
  - Thyroid
  - Liver
  - Kidney
  - Lipid Profile
  - Vitamins
  - Heart Health
- Test preparation instructions
- Fasting requirements
- Sample type information
- Turnaround Time (TAT)
- Detailed test and package inspection modals
- Multi-step booking workflow
- PIN code validation
- Date and time slot selection

---

## 4. Patient Dashboard – `/patient-dashboard`

A centralized patient portal for managing healthcare activities.

### Health Overview

- Blood Pressure
- Fasting Blood Sugar
- Total Cholesterol
- Body Mass Index (BMI)
- HbA1c
- SpO2

### Medicine Orders

- Order tracking interface
- Delivery status stepper
- Itemized order details
- GST invoice modal
- Medicine reorder functionality

### Diagnostic Reports

- Diagnostic report viewer
- NABL-style report presentation
- Test parameters and reference ranges
- Abnormal result indicators
- Demo PDF download

### Prescription Vault

- Saved prescription records
- Doctor details
- Prescription validity indicators
- One-click medicine reorder

### Family Health Profiles

- Self
- Spouse
- Parents
- Allergy information
- Chronic condition tracking

### Additional Features

- Saved addresses
- Assam PIN code validation (`78xxxx`)
- Notification preferences
- Demo data reset functionality

---

## 5. Lab Executive Dashboard – `/lab-dashboard`

A dedicated interface for managing laboratory and doorstep sample collection operations.

### Executive Station

- Active shift toggle
- Regional coverage monitoring
- On-time performance indicators
- Regional hubs:
  - Guwahati Central Hub
  - Jorhat
  - Dibrugarh
  - Silchar

### Phlebotomy Dispatch Queue

- Doorstep collection job listings
- District-based filters
- Job search
- Collection status management

### Specimen Intake & Barcoding

- Sample collection modal (`SampleCollectionModal.jsx`)
- Fasting verification
- Vacutainer checklist
- Automated demo barcode generation
- Barcode format: `AS-BC-781001-xxxx`
- Cooler box assignment

### Cold-Chain Logistics

- Simulated temperature readings (`3.9°C–4.8°C`)
- Battery health indicators
- Sample transit monitoring
- Route tracking interface

### Laboratory Analyzer Worklist

- Sample worklist
- Clinical findings entry
- Report preparation workflow
- Pathologist authorization interface (`PublishReportModal.jsx`)

### Phlebotomist Fleet Management

- Regional phlebotomist roster
- Contact dialer interface
- Vaccination audit information
- Collection kit inspection status

### Barcode Specimen Lookup

- Barcode search interface
- Patient specimen lookup
- Specimen lifecycle tracking

---

## 6. Admin Dashboard – `/admin-dashboard`

A centralized administrative control panel for managing platform operations.

### Super Admin Dashboard

- Platform revenue overview
- Medicine units dispensed
- Diagnostic assays conducted
- Registered patient statistics
- Administrative overview

### Demo Dashboard Metrics

| Metric | Demo Value |
|---|---:|
| Monthly Revenue | ₹4.82L |
| Medicine Units Dispensed | 2,410 |
| Diagnostic Assays | 1,840 |
| Registered Patients | 8,920 |

### Regional Performance Monitoring

Regional throughput monitoring for:

- Kamrup Metro (Guwahati)
- Dibrugarh
- Jorhat
- Silchar
- Nagaon / Tezpur

### Pharmacy Inventory Management

- Medicine inventory
- Batch number tracking
- Expiry date monitoring
- Warehouse rack locations
- Low-stock alerts
- Add medicine modal (`AddMedicineModal.jsx`)

### Prescription Verification

- Prescription verification queue
- Doctor registration information
- Medicine matching
- Prescription audit modal (`AuditPrescriptionModal.jsx`)

### Diagnostic Catalog Management

- Laboratory test listings
- Test turnaround times
- Specimen tube information
- Add diagnostic test modal (`AddDiagnosticTestModal.jsx`)

### Regional Hub Management

- Regional service status
- PIN code coverage management
- Coverage range: `781001–788999`
- Doorstep service response indicators

### Platform Governance

- Administrative activity logs
- Audit trail interface
- Demo data reset controls

---

## 🎨 UI/UX Design Principles

ZESTMED follows a modern healthcare design system focused on usability, accessibility, and trust.

- Clean and consistent layouts
- Responsive design across screen sizes
- Rounded cards and subtle shadows
- Consistent typography and spacing
- Clear call-to-action buttons
- Intuitive navigation
- Interactive modals and dropdowns
- Meaningful loading, empty, and feedback states
- No intentionally dead or non-functional UI controls

---

## 📂 Project Setup & Installation

### Prerequisites

Make sure the following tools are installed:

- Node.js
- npm
- Visual Studio Code (recommended)

### 1. Navigate to the Project Directory

```bash
cd ZESTMED
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Start the Development Server

```bash
npm run dev
```

Open the local URL displayed in your terminal, usually:

```text
http://localhost:5173
```

### 4. Create a Production Build

```bash
npm run build
```

### 5. Preview the Production Build

```bash
npm run preview
```

---

## 🧪 Testing & Verification

The current development milestone focuses on completing integration and end-to-end verification.

The following areas should be verified:

- All application routes load correctly
- Navigation links work as expected
- Medicine search and filters function correctly
- Cart operations update the quantity and totals
- Diagnostic test discovery and booking workflows work
- Prescription upload interactions work
- Patient dashboard components render correctly
- Lab executive operations work as expected
- Admin dashboard controls work as expected
- Responsive layouts work across devices
- No broken images or missing assets
- No critical console errors
- Production build completes successfully

---

## 🔮 Future Development

Further production work can introduce:

- Python FastAPI backend
- Secure patient authentication
- Role-based access control (Patient, Lab Executive, Admin)
- Real medicine inventory management
- Diagnostic booking and order management APIs
- Secure prescription and report storage
- Payment gateway integration
- SMS and email notifications
- Live order and sample tracking
- Flutter mobile application integration

---

## ⚠️ Important Project Disclaimer

ZESTMED now includes a local SQLite persistence service for application records. Patient sign-in and several catalog values still use demo behavior.

All displayed patient information, medicine listings, prices, orders, laboratory readings, revenue figures, testimonials, and operational metrics are demo data unless explicitly connected to verified production systems.

The application is not connected to a live pharmacy or diagnostic laboratory and should not be used as a substitute for professional medical advice or as a live healthcare service. The patient browser OTP flow remains a demonstration flow and is not sufficient to verify patient identity for production health data. Admin and lab staff sign-in uses the server-side OTP/JWT flow described above.

---

## 📌 Current Project Status

**Phase 1–6:** Completed & Verified
**Phase 7:** SQLite integration & end-to-end verification in progress

The next milestone is to complete integration testing and prepare the platform for backend development and production deployment.

---

## 👨‍💻 Project

**ZESTMED – Premium Healthcare Platform**

**Tagline:** Your Health, Our Priority.
