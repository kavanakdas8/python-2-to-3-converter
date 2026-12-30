import os
import io
import re
import ast
import asyncio
import zipfile
from pathlib import Path, PurePosixPath
from typing import Optional
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field
from google import genai
from google.genai import types

# Load .env from project root
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(dotenv_path=BASE_DIR / ".env")

api_key = os.getenv("GEMINI_API_KEY")
if not api_key:
    raise RuntimeError(f"GEMINI_API_KEY not found in {BASE_DIR / '.env'}.")

client = genai.Client(api_key=api_key)

app = FastAPI(title="Python 2 to 3 Migration API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://python-2-to-3-converter.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

SYSTEM_PROMPT = """
You are an expert Python migration and FastAPI architecture tool.
Your responsibility is to convert legacy Python 2 code into clean, idiomatic, and valid Python 3 code organized in a standard FastAPI project directory format.

Migration Requirements:
1. Handle Python 2-to-3 differences including print statements, integer division, xrange/range, dict methods (.iteritems(), .keys()), exception handling syntax, unicode/str changes, and renamed modules (e.g., ConfigParser -> configparser, urllib2 -> urllib.request).
2. Output strictly in this format:
   - A directory tree at the top (e.g., app/main.py, app/schemas.py, app/services.py, requirements.txt).
   - Each file's full converted Python 3 code clearly separated with its relative file path as a heading (e.g., ### app/main.py).
3. Do not include conversational text or introductory/closing commentary.
4. Do not wrap the entire output in outer markdown backticks; keep raw code cleanly separated under each file heading.
"""

MODELS = ["gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"]


class ConversionRequest(BaseModel):
    code: str = Field(..., description="Legacy Python 2 source code")


class ConversionResponse(BaseModel):
    converted_code: str


class DownloadRequest(BaseModel):
    code: str = Field(..., description="Converted Python 3 code or multi-file project output")
    filename: Optional[str] = Field(
        default=None, description="Optional filename for the downloaded file or archive"
    )


_HEADING_RE = re.compile(r"^###[ \t]+(.+?)[ \t]*$")
_PATH_LIKE_RE = re.compile(
    r"^(?:[A-Za-z]:[/\\]|[/\\]|.*\.\w+$|.*[/\\].+|(?:Dockerfile|Makefile|LICENSE|Procfile|\.gitignore|\.env[\w.]*)$)",
    re.IGNORECASE,
)
_WINDOWS_RESERVED_NAMES = {
    "CON", "PRN", "AUX", "NUL",
    *(f"COM{i}" for i in range(1, 10)),
    *(f"LPT{i}" for i in range(1, 10)),
}
_WINDOWS_INVALID_CHARS_RE = re.compile(r'[<>:"|?*\x00-\x1f]')


def sanitize_base_filename(raw_name: Optional[str], default: str = "converted") -> str:
    if not raw_name:
        return default
    name = raw_name.replace("\\", "/").split("/")[-1].strip()
    while True:
        lower = name.lower()
        if lower.endswith(".py"):
            name = name[:-3]
        elif lower.endswith(".zip") or lower.endswith(".txt"):
            name = name[:-4]
        else:
            break
    sanitized = re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("._- ")
    if not sanitized:
        return default
    return sanitized[:100]


def strip_code_fence(text: str) -> str:
    lines = text.strip().split("\n")
    if not lines or (len(lines) == 1 and not lines[0].strip()):
        return ""
    is_fence = lambda line: line.strip().startswith("```")
    fence_count = sum(1 for line in lines if is_fence(line))
    opened = is_fence(lines[0])
    if opened:
        lines.pop(0)
    if lines and is_fence(lines[-1]) and (opened or fence_count % 2 == 1):
        lines.pop()
    while lines and not lines[0].strip():
        lines.pop(0)
    return "\n".join(lines).rstrip()


def validate_zip_path(raw_path: str) -> str:
    if not raw_path or "\x00" in raw_path:
        raise HTTPException(status_code=400, detail="Unsafe file path detected in project output.")

    cleaned = raw_path.strip()
    if (
        cleaned.startswith("/")
        or cleaned.startswith("\\")
        or re.match(r"^[A-Za-z]:", cleaned)
    ):
        raise HTTPException(status_code=400, detail="Unsafe file path detected in project output.")

    normalized = cleaned.replace("\\", "/")
    if normalized.endswith("/"):
        raise HTTPException(status_code=400, detail="Invalid directory path in project output.")

    parts = normalized.split("/")
    if any(part == ".." for part in parts):
        raise HTTPException(status_code=400, detail="Unsafe file path detected in project output.")

    safe_parts = []
    for part in parts:
        if part in ("", "."):
            if part == "" and safe_parts:
                raise HTTPException(status_code=400, detail="Invalid file path in project output.")
            continue
        if _WINDOWS_INVALID_CHARS_RE.search(part):
            raise HTTPException(status_code=400, detail="Unsafe file path detected in project output.")
        stem = part.split(".")[0].upper()
        if stem in _WINDOWS_RESERVED_NAMES:
            raise HTTPException(status_code=400, detail="Unsafe file path detected in project output.")
        safe_parts.append(part)

    if not safe_parts:
        raise HTTPException(status_code=400, detail="Invalid file path in project output.")

    result = "/".join(safe_parts)
    if PurePosixPath(result).is_absolute() or ".." in PurePosixPath(result).parts:
        raise HTTPException(status_code=400, detail="Unsafe file path detected in project output.")
    return result


def parse_project_files(output: str) -> tuple[str, list[tuple[str, str]], bool, bool]:
    """Parse 'directory tree + ### path headings' output into (tree, files, reliable, had_headings)."""
    normalized = output.replace("\r\n", "\n").replace("\r", "\n")
    lines = normalized.split("\n")

    headings: list[tuple[int, str]] = []
    in_fence = False
    for idx, line in enumerate(lines):
        stripped = line.strip()
        if stripped.startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        match = _HEADING_RE.match(line)
        if not match:
            continue
        candidate = match.group(1).strip().strip("`*").strip()
        if candidate and _PATH_LIKE_RE.match(candidate):
            headings.append((idx, candidate))

    if not headings:
        return "", [], False, False

    tree = strip_code_fence("\n".join(lines[: headings[0][0]]))
    parsed: list[tuple[str, str]] = []
    seen_lower: set[str] = set()

    for i, (line_idx, raw_path) in enumerate(headings):
        safe_path = validate_zip_path(raw_path)
        key = safe_path.lower()
        if key in seen_lower:
            return tree, [], False, True
        seen_lower.add(key)

        end_idx = headings[i + 1][0] if i + 1 < len(headings) else len(lines)
        body = strip_code_fence("\n".join(lines[line_idx + 1 : end_idx]))
        if not body.strip():
            return tree, [], False, True
        parsed.append((safe_path, body))

    return tree, parsed, True, True


def is_valid_python_syntax(code: str) -> bool:
    try:
        ast.parse(code)
        return True
    except (SyntaxError, ValueError):
        return False


def build_download_response(content: bytes, media_type: str, filename: str) -> Response:
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def generate_with_fallback(prompt_content: str) -> str:
    last_error = None

    for model_name in MODELS:
        for attempt in range(2):
            try:
                response = await client.aio.models.generate_content(
                    model=model_name,
                    contents=prompt_content,
                    config=types.GenerateContentConfig(
                        system_instruction=SYSTEM_PROMPT,
                        temperature=0.1,
                    ),
                )

                result_text = response.text.strip()
                if result_text.startswith("```python"):
                    result_text = result_text[9:]
                elif result_text.startswith("```"):
                    result_text = result_text[3:]
                if result_text.endswith("```"):
                    result_text = result_text[:-3]

                return result_text.strip()

            except Exception as e:
                last_error = e
                err_str = str(e)
                if "503" in err_str or "UNAVAILABLE" in err_str or "429" in err_str:
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                if "404" in err_str or "NOT_FOUND" in err_str:
                    break
                raise HTTPException(status_code=500, detail=f"Gemini API error: {err_str}")

    raise HTTPException(
        status_code=503,
        detail=f"All models are currently busy. Last error: {last_error}",
    )


@app.post("/convert", response_model=ConversionResponse)
async def convert_python2_to_python3(request: ConversionRequest):
    if not request.code.strip():
        raise HTTPException(status_code=400, detail="Input code cannot be empty.")

    converted = await generate_with_fallback(request.code)
    return ConversionResponse(converted_code=converted)


@app.post("/convert-file")
async def convert_python2_file(file: UploadFile = File(...)):
    content = (await file.read()).decode("utf-8", errors="replace")
    if not content.strip():
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    converted = await generate_with_fallback(f"Filename: {file.filename}\n\n{content}")
    return {
        "filename": file.filename,
        "converted_code": converted,
    }


@app.post("/download")
def download_converted_code(request: DownloadRequest):
    normalized = request.code.replace("\r\n", "\n").replace("\r", "\n")
    if not normalized.strip():
        raise HTTPException(status_code=400, detail="Converted code cannot be empty.")

    tree, files, reliable, had_headings = parse_project_files(normalized)

    # Multi-file output (or single file accompanied by a directory tree) -> ZIP archive
    if files and reliable and (len(files) > 1 or bool(tree.strip())):
        zip_base = sanitize_base_filename(request.filename, default="converted-project")
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            for rel_path, file_content in files:
                zf.writestr(rel_path, (file_content + "\n").encode("utf-8"))
        return build_download_response(
            content=buffer.getvalue(),
            media_type="application/zip",
            filename=f"{zip_base}.zip",
        )

    # Single parsed file with no directory tree
    if len(files) == 1 and reliable and not tree.strip():
        rel_path, file_content = files[0]
        default_base = sanitize_base_filename(rel_path, default="converted")
        base_name = sanitize_base_filename(request.filename, default=default_base)
        if rel_path.lower().endswith(".py") and is_valid_python_syntax(file_content):
            return build_download_response(
                content=(file_content + "\n").encode("utf-8"),
                media_type="text/x-python; charset=utf-8",
                filename=f"{base_name}.py",
            )
        return build_download_response(
            content=(file_content + "\n").encode("utf-8"),
            media_type="text/plain; charset=utf-8",
            filename=f"{base_name}.txt",
        )

    # Headings existed but project output could not be parsed reliably -> raw .txt
    base_name = sanitize_base_filename(request.filename, default="converted")
    if had_headings and not reliable:
        return build_download_response(
            content=(normalized.strip() + "\n").encode("utf-8"),
            media_type="text/plain; charset=utf-8",
            filename=f"{base_name}.txt",
        )

    # Standalone output: validate Python syntax without executing it
    standalone = strip_code_fence(normalized)
    if standalone and is_valid_python_syntax(standalone):
        return build_download_response(
            content=(standalone + "\n").encode("utf-8"),
            media_type="text/x-python; charset=utf-8",
            filename=f"{base_name}.py",
        )

    return build_download_response(
        content=(normalized.strip() + "\n").encode("utf-8"),
        media_type="text/plain; charset=utf-8",
        filename=f"{base_name}.txt",
    )


@app.get("/health")
def health_check():
    return {"status": "ok"}
