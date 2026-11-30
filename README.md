# Pima Lita 254 — Fuel Consumption Management System

This project connects your supplied single-page HTML dashboard to an Express/SQLite backend. The original page structure, labels, navigation and styling are retained, while sample table rows and KPI values are populated from the database.

## Requirements
- Node.js 18 or later
- npm

## Run
1. Extract the ZIP.
2. Open a terminal in the extracted `pima_lita_254_fullstack` folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env` and change `JWT_SECRET` to a long random value.
5. Run `npm start`.
6. Open http://localhost:3000

## Demo login
- Role: System Administrator
- Staff ID: EMP-1042
- Password: PimaLita254!

The database creates these demo records on first startup. Change the demo password and JWT secret before using real information or deploying.

## Included
- Login with JWT-based session token
- Vehicle registry (create/list/search/update API; delete API restricted to admin)
- Drivers list and create API
- Fuel dispense logging and history
- Tank inventory and bulk delivery recording
- Dashboard KPIs
- Monthly consumption and vehicle efficiency reports
- CSV export from the reports page

## Important notes
- This is an educational development build, not a production-ready deployment.
- The login role is checked against the stored account. The demo database seeds one administrator account.
- Efficiency reports need at least two meaningful odometer readings per vehicle. The litres recorded between readings are treated as fuel consumed; full-tank-to-full-tank records give the most meaningful km/L estimate.
- Tank stock is reduced only when a dispense is linked to a tank.
- Currency is shown in KSh in the connected frontend.
- SQLite database file `fuel_management.db` is created automatically when the server starts.
