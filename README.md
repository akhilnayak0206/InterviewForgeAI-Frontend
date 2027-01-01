# InterviewForgeAI Frontend

An AI interview coach. Add your resume and a job description, answer the interviewer's questions, and get a score, feedback and a report. There is also a free chat with the interviewer.

## What it does

Every picture is the real app with the real backend and AI. Sam Sample and Acme are made up.

### 1. Add your resume and the job description

Upload a PDF resume, and a job description as PDF or text. The app reads each file, shows when it is ready, and lets you check the text it found.

![The Documents tab with a resume and a job description, both ready](docs/screenshots/desktop/01-documents.png)

### 2. Start the interview

The resume text is filled in for you. Check it, choose how many questions you want, and start.

![The start form with the resume text filled in](docs/screenshots/desktop/02-start-interview.png)

### 3. Answer the questions

The AI interviewer asks questions based on your resume. You see each step while it works, and you can leave the page and come back.

![The first question, with a field for the answer](docs/screenshots/desktop/03-question.png)

### 4. Get a score and feedback after each answer

What you did well, what you missed, and what to cover next time.

![Feedback on an answer, with a score out of 100](docs/screenshots/desktop/04-feedback.png)

### 5. Read your report

At the end you get an average score, your strengths, and what to practise.

![The final report with the average score](docs/screenshots/desktop/05-report.png)

### 6. Chat with the interviewer

Ask for hints, more questions or tips at any time. The reply appears while it is written, and you can stop it.

![A chat message and the interviewer's reply](docs/screenshots/desktop/06-chat.png)

### 7. Look back

History keeps the whole conversation, and the dashboard lists every session.

![The dashboard with a completed session and one in progress](docs/screenshots/desktop/08-dashboard.png)

### On a phone

| Question | Feedback | Chat | Dashboard |
|---|---|---|---|
| <img src="docs/screenshots/phone/03-question.png" alt="A question on a phone" width="200"> | <img src="docs/screenshots/phone/04-report.png" alt="Feedback and score on a phone" width="200"> | <img src="docs/screenshots/phone/05-chat.png" alt="The chat on a phone" width="200"> | <img src="docs/screenshots/phone/07-dashboard.png" alt="The dashboard on a phone" width="200"> |

## How it works

```mermaid
flowchart LR
  You([You]) --> App["This app<br/>Next.js"]
  App -->|"JSON, and replies streamed as they are written"| API["Backend<br/>FastAPI"]
  API --> DB[("PostgreSQL<br/>accounts, sessions, messages")]
  API -->|"questions, scores, report, chat"| AI["AI model"]
  API -->|"new document"| Worker["Worker<br/>prepares documents"]
  Worker --> DB
```

## Built with

Next.js 16, React 19, TypeScript, Tailwind 4, TanStack Query. The API is a separate repo: [InterviewForgeAI-Backend](https://github.com/akhilnayak0206/InterviewForgeAI-Backend).

## Run it

1. Start the backend on port 8000 (see [docs/RUNNING.md](docs/RUNNING.md)).
2. Create `.env.local` with `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api/v1`.
3. `npm ci`, then `npm run dev`, and open http://localhost:3000. The backend only accepts that address.

## Check it

| Command | What |
|---|---|
| `npm run lint` | lint |
| `npx next typegen && npx tsc --noEmit` | types |
| `npm test` | unit tests |
| `npm run test:e2e` | browser tests with a stubbed API |
| `npm run test:live` | browser tests against the real backend and AI |
| `npm run test:live -- readme` | the same, and takes the pictures above again (about 20 AI requests) |

## How it is made

Every change starts as a GitHub issue, is built by an AI agent and arrives as a pull request with screenshots. The owner approves and merges. See [docs/WORKFLOW.md](docs/WORKFLOW.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/API.md](docs/API.md).
