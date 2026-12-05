# AI Study Platform

An AI-powered full-stack Computer Science study platform that collects faculty materials from **Year 1 to Year 4** in one place, extracts lecture text, generates grounded AI summaries and simple explanations, and creates auto-graded quizzes and timed practice exams.

---

## Architecture & Tech Stack

| Layer | Responsibility | Technology |
| --- | --- | --- |
| **Presentation** | Course library, search/filter, lecture reader, AI tools, timed exams, dashboard | React 18, Vite, Tailwind CSS, React Router, Axios |
| **Application** | Authentication (JWT + bcrypt), role checks, business logic, REST API | Node.js, Express.js |
| **Storage** | Material uploads (`PDF`, `PPTX`, `DOCX`, `TXT`) with optional Cloudinary | Multer, Cloudinary |
| **Data** | All 12 ERD collections (`User`, `Course`, `Enrollment`, `Material`, `SavedMaterial`, `Summary`, `Explanation`, `Assessment`, `Question`, `Attempt`, `Answer`, `WeakTopic`) | MongoDB, Mongoose |
| **AI Service** | Text extraction, section splitting, grounded summarization, explanations, question generation & short-answer grading (LLM API + local grounded fallback) | Python, FastAPI, pypdf, python-pptx, python-docx |

---

## Project Structure

```text
ai-study-platform/
├── ai-service/          # Python FastAPI AI microservice + unit tests
│   ├── app/
│   │   ├── main.py
│   │   ├── extractors.py
│   │   ├── grounding.py
│   │   ├── llm_client.py
│   │   └── fallback_engine.py
│   ├── tests/test_ai_engine.py
│   └── requirements.txt
├── server/              # Node.js + Express + Mongoose REST API
│   ├── src/
│   │   ├── config/db.js
│   │   ├── middleware/  (auth.js, upload.js)
│   │   ├── models/      (12 Mongoose models matching the ERD)
│   │   ├── routes/      (auth, courses, materials, ai, assessments, dashboard)
│   │   ├── services/aiClient.js
│   │   ├── seed.js
│   │   └── server.js
│   └── package.json
└── client/              # React + Vite + Tailwind CSS frontend
    ├── src/
    │   ├── api/client.js
    │   ├── context/AuthContext.jsx
    │   ├── components/  (Navbar, UploadMaterialModal)
    │   └── pages/       (Auth, Dashboard, Library, CourseDetail, MaterialStudy, Assessment)
    └── package.json
```

---

## Prerequisites

1. **Node.js (v18+ LTS)** and `npm`
2. **MongoDB** (local Community Server or MongoDB Atlas connection string)
3. **Python 3.10+**

---

## Setup & Running Locally

### 1. Backend API — Express + Mongoose (`http://localhost:5000`)

The Express server is **fully self-contained**: it handles authentication, MongoDB/Mongoose persistence, file uploads (`PDF`, `PPTX`, `DOCX`, `TXT`), text extraction, and AI summarization/explanation/quiz generation directly.

```powershell
cd server
npm install
copy .env.example .env
# Make sure MONGODB_URI points to your MongoDB instance
# Optional: add GEMINI_API_KEY or OPENAI_API_KEY in .env (or leave empty for local fallback)
npm run seed
npm run dev
```

Demo accounts created by `npm run seed`:
- **Student:** `student@cs.edu` / `Student123!`
- **Teaching Assistant:** `ta@cs.edu` / `Ta123456!`

### 2. Frontend Client (`http://localhost:5173`)

```powershell
cd client
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### 3. (Optional) Standalone Python AI Microservice (`http://127.0.0.1:8000`)

If you want to run the separate Python FastAPI service from the architecture diagram, set `AI_SERVICE_URL=http://127.0.0.1:8000` in `server/.env` and start:

```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

---

## Implemented User Stories & Use Cases

- **US-01 (Sign Up & Course Selection):** Register as Student or TA, hash passwords with `bcrypt`, pick Year 1–4 and initial courses.
- **US-02 & US-03 (Browse, Search & Filter):** Browse by Year (1–4) and Semester (1–2), search by keyword/topic, and combine course, type (`Lecture`, `Sheet`, `Exam`), and format (`PDF`, `PPTX`, `DOCX`, `TXT`) filters.
- **US-04 (Upload Material):** Upload validated `PDF`, `PPTX`, `DOCX`, or `TXT` files (up to 15 MB) with automatic text extraction via the Python AI service.
- **UC-01 / US-05 (AI Summary):** Splits lecture text into sections, generates a summary + key points, checks grounding against the source lecture, and lets students save summaries to their dashboard.
- **US-06 (AI Explainer):** Select any passage in the lecture reader to get a simple explanation + example, and click **Make Simpler** up to 3 levels.
- **UC-02 / US-07 (AI Quiz):** Generates grounded MCQ & True/False questions per lecture, grades immediately, shows feedback, and saves weak topics.
- **US-08 (Timed Practice Exam):** Course-wide exam with configurable duration, live countdown timer, auto-submit on timeout, score report, weak topics, and **Retake with New Questions**.
- **US-09 (Progress Dashboard):** Strictly scoped to the logged-in user via JWT; shows enrolled courses, saved materials, saved summaries, attempt history, average score, and weak topics with quick review links.
