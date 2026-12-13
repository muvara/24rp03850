# Postman Testing Guide — RP Musanze FYP Portal (`24rp03850`)

## Files Included
- `RP_Musanze_FYP_Portal.postman_collection.json` — Complete Postman v2.1 collection covering all **Use Cases (UC-01 through UC-10)** with built-in `pm.test(...)` assertions and automatic variable chaining (`projectCode`, `tempProjectCode`, `secondProjectCode`).
- `RP_Musanze_FYP_Portal.postman_environment.json` — Environment variables pre-configured for `http://localhost:3000` and the seeded RP Musanze accounts.

## How to Run in Postman
1. Ensure the MySQL/MariaDB server is running and the Node.js server is started (`npm start` in `24rp03850`).
2. In Postman, click **Import** and select both JSON files inside `postman/`.
3. Select the **RP Musanze FYP Portal - Local** environment in the top-right dropdown.
4. *(Optional for Deliverable Upload UC-06)*: Before running Folder `06 · Supervision & Deliverables`, open request **6.4 Upload Final Deliverables (PDF + ZIP)** -> **Body -> form-data** and attach any local `.pdf` file to `dissertation` and any `.zip` source archive to `sourceCodes`.
5. Click the collection -> **Run** (Collection Runner) to execute all folders in sequence. Postman automatically persists the `HttpOnly` `fyp_token` cookie between login switches.

> **Note on Re-running:** Request **1.1 Register New Student** uses `24RP88001` (or timestamp-safe `{{$timestamp}}` fallback if desired). If you already ran it once, either accept `409` or re-run `npm run seed` / update `newStudentRegNo`.
