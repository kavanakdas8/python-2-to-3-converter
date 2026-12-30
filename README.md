# ModernizePy

**Modernize legacy Python 2 code into Python 3 with AI.**

ModernizePy is an AI code migration tool that helps developers migrate legacy Python 2 code to modern Python 3. Powered by Google Gemini, it supports pasted code and Python file uploads, generates structured FastAPI project output, highlights common syntax changes, and lets users download the generated project as a ZIP archive.

[Live application](https://python-2-to-3-converter.vercel.app/) 

![Next.js](https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)

## Features

- **AI-powered migration:** Convert legacy Python 2 syntax to Python 3.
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
    D -->|ZIP output| F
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
Keep the real API key private. Never commit the `.env` file or expose the key in code.

Start the backend:

```bash
uvicorn app.main:app --reload 
```

### 3. Set up the frontend

Open a separate terminal from the repository root:

```bash
cd twotothree
npm ci
npm run dev
```

For a typical generated project:

```text
converted-project.zip
├── app/
│   ├── main.py
│   ├── schemas.py
│   └── services.py
└── requirements.txt
```

## Deployment

### Backend — Render

- **Root directory:** Repository root
- **Build command:** `pip install -r requirements.txt`
- **Start command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`

### Frontend — Vercel

- **Framework preset:** Next.js
- **Root directory:** `twotothree`
- **Build command:** `npm run build`

