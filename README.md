# ModernizePy

**Modernize legacy Python 2 code into Python 3 with AI.**

ModernizePy is a full-stack web application that helps developers migrate legacy Python 2 code to modern Python 3. Powered by Google Gemini, it supports pasted code and Python file uploads, generates structured FastAPI project output, highlights common syntax changes, and lets users download the generated project as a ZIP archive.

[Live application](https://python-2-to-3-converter.vercel.app/) · [Backend health check](https://python-2-to-3-converter.onrender.com/health)

![Next.js](https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Google_Gemini-4285F4?logo=googlegemini&logoColor=white)

## Features

- **AI-powered migration:** Convert legacy Python 2 syntax to Python 3 using Google Gemini.
- **Paste or upload:** Submit source code directly or upload a `.py` file.
- **Structured output:** Generate a suggested FastAPI directory tree and associated file contents.
- **Change detection:** Identify common migrations such as `print`, `xrange()`, `raw_input()`, dictionary methods and integer division.
- **Built-in example:** Load a sample Python 2 snippet to try the converter.
- **File previews and syntax highlighting:** Browse generated file sections and review highlighted Python output.
- **Clipboard support:** Copy the selected generated file with a single action.
- **Project downloads:** Download the generated FastAPI project as an in-memory ZIP archive, preserving its relative file paths. Standalone, valid Python output can be returned as `.py`; unstructured output can be returned as `.txt`.
- **Resilient AI integration:** Retry transient errors and fall back to alternative configured Gemini models.
- **Minimal interface:** A dark, developer-focused workspace with dedicated input and output panels.

## How it works

1. Open the application and navigate to the converter.
2. Paste Python 2 source code, load the demo, or upload a Python file.
3. Submit the source code to the FastAPI backend.
4. The backend sends the migration request to Gemini and returns the generated result.
5. Review the suggested changes, browse generated files, and copy code or download the generated project.
6. Extract the ZIP archive, inspect the files, and test the migrated code before running it.

```mermaid
flowchart LR
    U[User] --> F[Next.js Frontend]
    F -->|JSON or file upload| B[FastAPI Backend]
    B -->|Migration prompt| G[Google Gemini]
    G -->|Generated Python 3 output| B
    B -->|JSON response| F
    F -->|Review and copy| U
    F -->|POST /download| D[In-memory file packaging]
    D -->|ZIP or supported single-file output| F
```

## Example migration

**Python 2**

```python
print "Welcome to Python 2"

for i in xrange(5):
    result = i / 2
    print "Result is:", result
```

**Python 3**

```python
print("Welcome to Python 3")

for i in range(5):
    result = i // 2
    print("Result is:", result)
```

This is an illustrative syntax migration. Actual generated output may include a directory tree and multiple project files.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js (App Router), React, TypeScript |
| Styling | Tailwind CSS, Inter, Geist Mono |
| UI and animation | Motion, Framer Motion, Lucide React |
| Backend | Python, FastAPI, Uvicorn |
| AI | Google Gemini, Google Gen AI SDK |
| Validation and configuration | Pydantic, python-multipart, python-dotenv |
| Deployment | Vercel (frontend), Render (backend) |

## Project structure

```text
python-2-to-3-converter/
├── app/
│   └── main.py                  # Conversion API, Gemini fallback and ZIP packaging
├── requirements.txt             # Backend dependencies
├── .gitignore
├── README.md
└── twotothree/
    ├── app/
    │   ├── layout.tsx            # Root layout
    │   ├── page.tsx              # Landing page
    │   ├── globals.css
    │   └── convert/
    │       └── page.tsx          # Converter workspace
    ├── components/
    │   ├── landing-nav.tsx
    │   ├── features.tsx
    │   ├── footer.tsx
    │   └── hero/
    ├── lib/
    │   └── utils.ts
    ├── public/
    ├── package.json
    └── next.config.ts
```

## Getting started

### Prerequisites

- Python 3.10 or later (a version compatible with the installed dependencies)
- Node.js 20 or later (a version supported by the frontend dependencies)
- npm
- Git
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/)

### 1. Clone the repository

```bash
git clone https://github.com/kavanakdas8/python-2-to-3-converter.git
cd python-2-to-3-converter
```

### 2. Set up the backend

Create a virtual environment:

```bash
python -m venv .venv
```

Activate it on Windows (PowerShell):

```powershell
.\.venv\Scripts\Activate.ps1
```

On macOS or Linux:

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Create a `.env` file in the repository root:

```dotenv
GEMINI_API_KEY=your_gemini_api_key
```

Keep the real API key private. Never commit the `.env` file or expose the key in frontend code.

Start the backend:

```bash
uvicorn app.main:app --reload --port 8000
```

Open [http://localhost:8000/health](http://localhost:8000/health). The expected response is:

```json
{"status": "ok"}
```

Interactive API documentation is available at [http://localhost:8000/docs](http://localhost:8000/docs).

### 3. Set up the frontend

Open a separate terminal from the repository root:

```bash
cd twotothree
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

> **Local API configuration:** The frontend defaults to `http://localhost:8000` in development and the hosted Render service in production. Set `NEXT_PUBLIC_API_URL` in `twotothree/.env.local` to override this default. The same base URL is used by conversion and download requests.

## Environment variables

| Variable | Location | Required | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Root `.env` locally; Render environment in production | Yes | Authenticates backend requests to Google Gemini. |

| `NEXT_PUBLIC_API_URL` | Frontend `twotothree/.env.local` or Vercel environment | No | Overrides the default API base URL. |

### Planned provider expansion

Groq and NVIDIA NIM are proposed additional fallback providers. The GitHub backend inspected for this documentation still uses Gemini only. After implementing and testing the additional integrations, configure their keys on the backend:

```dotenv
GROQ_API_KEY=your_groq_api_key
NVIDIA_API_KEY=your_nvidia_api_key
```

The intended fallback order is Gemini → Groq → NVIDIA. These optional keys do not activate additional providers until the corresponding backend code and dependencies are added. Never put provider API keys in frontend environment variables.

## API reference

Production base URL: `https://python-2-to-3-converter.onrender.com`

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/health` | Check backend availability. |
| POST | `/convert` | Convert pasted Python 2 code. |
| POST | `/convert-file` | Convert an uploaded Python file. |
| POST | `/download` | Package converted output as a downloadable ZIP, Python file, or text file. |

### POST /convert

Request body (JSON):

```json
{
  "code": "print \"Hello, world!\""
}
```

Response body (JSON):

```json
{
  "converted_code": "<generated project tree and Python 3 file contents>"
}
```

### POST /convert-file

Submit a multipart form request with a `.py` file under the field name `file`.

```bash
curl -X POST http://localhost:8000/convert-file -F "file=@legacy.py"
```

Response body (JSON):

```json
{
  "filename": "legacy.py",
  "converted_code": "<generated project tree and Python 3 file contents>"
}
```

### POST /download

Request body (JSON):

```json
{
  "code": "<converted_code from the conversion response>",
  "filename": "legacy.py"
}
```

The optional `filename` field controls the download's base name. The endpoint returns a binary attachment, not a JSON response, with an appropriate Content-Type and Content-Disposition header.

| Converted output | Download format |
| --- | --- |
| Structured project with a directory tree or multiple files | `.zip` |
| Valid standalone Python code, or a single valid Python file without a directory tree | `.py` |
| Unparseable or non-Python output | `.txt` |

**Why ZIP is normally downloaded:** The conversion prompt instructs Gemini to generate a FastAPI project directory tree with file headings. This structured output is packaged into a ZIP archive by default, even when a project tree contains just one parsed file. A standalone `.py` response is only produced by the backend for eligible single-file output.

For a typical generated project:

```text
converted-project.zip
├── app/
│   ├── main.py
│   ├── schemas.py
│   └── services.py
└── requirements.txt
```

The exact files depend on the AI response. The server packages the parsed files in memory, rejects unsafe archive paths, sanitizes download filenames and validates standalone Python syntax without executing it. ZIP contents are not automatically tested for correctness. Downloading existing output does not require another AI request.

### Error handling

| Status | Meaning |
| --- | --- |
| 400 | Empty input, empty file or invalid/unsafe download paths. |
| 422 | Invalid request body or missing required fields. |
| 500 | Unexpected backend or AI provider error. |
| 503 | Configured AI models are temporarily unavailable or rate-limited. |

## Deployment

### Backend — Render

- **Root directory:** Repository root
- **Build command:** `pip install -r requirements.txt`
- **Start command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Environment variable:** `GEMINI_API_KEY`
- **Health check path:** `/health`

### Frontend — Vercel

- **Framework preset:** Next.js
- **Root directory:** `twotothree`
- **Build command:** `npm run build`
- **Environment variables:** Optional `NEXT_PUBLIC_API_URL` to override the production Render API URL.

Ensure the deployed frontend origin is allowed in the backend CORS configuration. Update the existing frontend API URLs if the Render service URL changes.

## Development commands

Run these inside `twotothree/`:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server. |
| `npm run build` | Build the production application. |
| `npm run start` | Start the production build. |
| `npm run lint` | Run ESLint. |

## Limitations

- AI-generated code can contain errors or behavioral differences. Review and test all output before using it in production.
- Conversion currently depends on Gemini availability, quotas, and the backend service. Groq and NVIDIA fallback support is planned but not yet present in the inspected GitHub backend.
- The frontend accepts `.py` uploads. Download format is determined by the shape of the generated output; a FastAPI project normally downloads as a ZIP.
- The converter's change detection covers common patterns rather than providing a complete semantic diff.
- Source code is transmitted to the backend and AI provider for processing. Future fallback integrations may transmit it to additional providers. Do not submit credentials, API keys, sensitive personal data, or proprietary source code without appropriate authorization.

## Contributing

1. Fork the repository.
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Make changes and test the affected components.
4. Commit your changes: `git commit -m "Add your feature"`
5. Push your branch: `git push origin feature/your-feature`
6. Open a pull request describing your changes.

Please keep credentials out of commits and preserve existing API contracts unless your change explicitly requires an update.

## License

MIT licensing is intended. A root `LICENSE` file must be added by the copyright holder before representing the project as MIT-licensed.

---

Built with Next.js, FastAPI and Google Gemini.
