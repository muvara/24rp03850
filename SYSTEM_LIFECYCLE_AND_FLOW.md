# RP Musanze FYP Portal (`24rp03850`) — System Function Flow, Role Lifecycle & Real Programs

## 1. RP-Musanze College Departments & Options
- **Agricultural Engineering (`AGR`):** Crop Production (`CRP` — Diploma, Adv. Diploma, B.Tech), Irrigation and Drainage Technology (`IDT` — Diploma, Adv. Diploma, B.Tech), Food Processing / Food Technology (`FPT` — Diploma, Adv. Diploma, B.Tech)
- **Civil Engineering (`CEE`):** Construction Technology (`CST` — Diploma, Adv. Diploma, B.Tech), Highway Technology (`HWT` — Diploma, Adv. Diploma, B.Tech), Water and Sanitation Technology (`WST` — Diploma, Adv. Diploma, B.Tech)
- **Electrical and Electronics Engineering (`EEE`):** Electrical Automation (`ELA` — Diploma, Adv. Diploma), Electrical Technology (`ELT` — B.Tech)
- **Hospitality Management (`HM`):** Culinary Arts (`CUL` — Diploma, Adv. Diploma), Food and Beverage Operations (`FBO` — Diploma, Adv. Diploma), Room Division Management (`RDM` — Diploma, Adv. Diploma)
- **Information and Communication Technology (`ICT`):** Information Technology (`IT` — Diploma, Adv. Diploma, B.Tech), E-Commerce (`EC` — Diploma, Adv. Diploma)

---

## 2. Unified Email Login & Role Routing Flow

```mermaid
flowchart TD
    Visitor(["Visitor at /"]) -->|/register| StuReg["Student Self-Registration"]
    Visitor -->|/login| UnifiedLogin["Unified Email Login (/api/auth/login)"]

    UnifiedLogin -->|SupervisorEmail: MIS_Admin| MISDesk["/mis (Completed Projects & Past Archive Upload)"]
    MISDesk -->|POST /api/mis/staff| CreateStaff["Admin Registers Coordinator / HOD & Supervisor"]
    UnifiedLogin -->|SupervisorEmail: Coordinator| CoordDesk["/coordinator (Review Queue) & /coordinator/publish"]
    UnifiedLogin -->|SupervisorEmail: Supervisor| SupDesk["/supervision (Assigned Projects)"]
    UnifiedLogin -->|StudentEmail: Student| StuDash["/dashboard (Finished Projects Search)"]

    StuDash -->|Submit Proposal| DupEngine{"NLP TF-IDF Cosine Check"}
    DupEngine -->|Any Similarity| Pending["Pending (Saved for HOD Side-by-Side Review)"]

    CoordDesk -->|Approve + Assign Supervisor| Approved["Approved (Student Edits Locked 403)"]
    Approved --> SupDesk
    SupDesk -->|Chat + Upload PDF/ZIP (< 60% SHA-256) + Approve| ReadyDefense["Ready_For_Defense (Sent to HOD)"]
    ReadyDefense --> PublishQueue["/coordinator/publish (Defense & Publish)"]
    PublishQueue -->|HOD Confirms Defense & Publishes| Completed["Completed (Published Directly to Repository)"]
    Completed --> MISDesk
    MISDesk -->|Export Completed| ExportCSV["GET /api/mis/export-completed"]
```

---

## 3. Role Lifecycle & Responsibilities

| Role | Account Creation | Login & Redirect | Core Responsibilities | Restrictions (`403`) |
| :--- | :--- | :--- | :--- | :--- |
| **Student** | Self-registers at `/register` (`@stud.rp.ac.rw`) | Email + Password at `/login` &rarr; `/dashboard` | Search finished (`Completed`) projects; submit proposals; edit/delete while `Pending`; message supervisor & upload `.pdf`/`.zip` after approval | Cannot register staff; cannot edit/delete once approved/rejected |
| **Coordinator / HOD** | Registered by MIS Admin at `/admin/staff/new` | Email + Password at `/login` &rarr; `/coordinator` | Compare `Pending` proposals side-by-side against similar projects; approve & assign supervisor or reject; confirm successful defense & publish (`Completed`) at `/coordinator/publish` | Cannot register staff |
| **Supervisor** | Registered by MIS Admin at `/admin/staff/new` | Email + Password at `/login` &rarr; `/supervision` | Communicate with assigned students; verify `.pdf` & `.zip` deliverables; click **Approve & Ready for Defense** (`Ready_For_Defense`) | Cannot approve initial proposals, publish directly, or register staff |
| **MIS_Admin** | Seeded system admin | Email + Password at `/login` &rarr; `/mis` | Register `Coordinator / HOD` & `Supervisor` accounts; upload past/historical projects at `/admin/projects/upload`; view & export `Completed` projects CSV | Cannot submit or modify student proposals |
