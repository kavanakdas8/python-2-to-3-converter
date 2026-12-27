import os
import asyncio
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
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
)

SYSTEM_PROMPT = """
You are an expert Python migration tool. 
Your sole responsibility is to convert legacy Python 2 code into clean, idiomatic, and valid Python 3 code.
Requirements:
1. Handle differences like print statements, integer division, xrange/range, dict methods (.iteritems(), .keys()), exception handling syntax, unicode/str changes, and renamed modules (e.g., ConfigParser -> configparser, urllib2 -> urllib.request).
2. Output ONLY the translated Python 3 code. Do not wrap in conversational text.
3. Do not include markdown formatting or backticks (e.g. no ```python or ```) unless explicitly asked; output strictly raw code.
"""

MODELS = ["gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"]


class ConversionRequest(BaseModel):
    code: str = Field(..., description="Legacy Python 2 source code")


class ConversionResponse(BaseModel):
    converted_code: str


@app.post("/convert", response_model=ConversionResponse)
async def convert_python2_to_python3(request: ConversionRequest):
    if not request.code.strip():
        raise HTTPException(status_code=400, detail="Input code cannot be empty.")

    last_error = None

    for model_name in MODELS:
        for attempt in range(2):
            try:
                response = await client.aio.models.generate_content(
                    model=model_name,
                    contents=request.code,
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

                return ConversionResponse(converted_code=result_text.strip())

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


@app.get("/health")
def health_check():
    return {"status": "ok"}
