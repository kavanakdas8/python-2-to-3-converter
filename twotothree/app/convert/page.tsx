"use client";

import { useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Copy, Download, Loader2, RotateCcw, Upload, X } from "lucide-react";
import { LogoIcon } from "@/components/hero/logo-icon";

// Set NEXT_PUBLIC_API_URL to override. Otherwise `npm run dev` uses the local
// backend and production builds use Render, so the live site never calls localhost.
const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development"
    ? "http://localhost:8000"
    : "https://python-2-to-3-converter.onrender.com");

const SLOW_REQUEST_MS = 5000;

const DEMO_CODE = `print "Welcome to Python 2"

for i in xrange(5):
    result = i / 2
    print "Result is:", result
`;

type Change = { name: string; old: string; new: string };
type OutputFile = { path: string; content: string };
type Job = { type: "paste" } | { type: "file"; file: File };
type ConvertError = { message: string; retry: Job | null };

class RequestError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

function detectChanges(oldCode: string, newCode: string): Change[] {
  const changes: Change[] = [];
  if (oldCode.match(/print\s+["'].*["']/) && newCode.includes("print(")) {
    changes.push({ name: "print statement", old: 'print "x"', new: 'print("x")' });
  }
  if (oldCode.includes("xrange(") && newCode.includes("range(")) {
    changes.push({ name: "xrange()", old: "xrange()", new: "range()" });
  }
  if (oldCode.includes("raw_input(") && newCode.includes("input(")) {
    changes.push({ name: "raw_input()", old: "raw_input()", new: "input()" });
  }
  if (oldCode.includes(".iteritems()") && newCode.includes(".items()")) {
    changes.push({ name: "dict iteration", old: ".iteritems()", new: ".items()" });
  }
  if (oldCode.match(/\s+\/\s+/) && newCode.match(/\s+\/\/\s+/)) {
    changes.push({ name: "integer division", old: "/", new: "//" });
  }
  return changes;
}

/** Removes a Markdown code fence wrapped around a section, even if one end is already gone. */
function stripFence(text: string) {
  const lines = text.trim().split("\n");
  const isFence = (line: string) => line.trim().startsWith("```");
  const fenceCount = lines.filter(isFence).length;
  const opened = isFence(lines[0]);
  if (opened) lines.shift();
  if (lines.length && isFence(lines[lines.length - 1]) && (opened || fenceCount % 2 === 1)) {
    lines.pop();
  }
  return lines.join("\n").replace(/^\n+/, "").trimEnd();
}

/** Splits the "directory tree, then ### path headings" response into one entry per file. */
function parseOutput(output: string): OutputFile[] {
  const heading = /^###[ \t]+[`*]*([\w./-]*\w\.\w+|[\w./-]*(?:Dockerfile|\.env[\w.]*|\.gitignore))[`*]*[ \t]*$/gm;
  const matches = [...output.matchAll(heading)];
  if (matches.length === 0) {
    return output.trim() ? [{ path: "converted.py", content: stripFence(output) }] : [];
  }

  const files = matches.map((match, i) => ({
    path: match[1],
    content: stripFence(output.slice(match.index + match[0].length, matches[i + 1]?.index)),
  }));
  const tree = stripFence(output.slice(0, matches[0].index));
  return tree ? [...files, { path: "Project structure", content: tree }] : files;
}

const PYTHON_TOKENS =
  /(#.*)|([rbfuRBFU]{0,2}(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'))|\b(and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield|True|False|None)\b|\b(\d[\d_.]*)\b/g;

function highlightPython(code: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of code.matchAll(PYTHON_TOKENS)) {
    if (match.index > last) nodes.push(code.slice(last, match.index));
    const className = match[1]
      ? "text-neutral-500"
      : match[2]
        ? "text-amber-200/90"
        : match[3]
          ? "text-violet-300"
          : "text-sky-300";
    nodes.push(
      <span key={match.index} className={className}>
        {match[0]}
      </span>,
    );
    last = match.index + match[0].length;
  }
  nodes.push(code.slice(last));
  return nodes;
}

async function requestConversion(path: string, init: RequestInit): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new RequestError("Couldn't reach the converter. Your code is still here, so you can try again.", true);
  }

  if (response.status === 503 || response.status === 429) {
    throw new RequestError("The converter is busy right now. Wait a few seconds, then try again.", true);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const isServerError = response.status >= 500;
    const detail = !isServerError && typeof data?.detail === "string" ? data.detail : null;
    throw new RequestError(detail ?? "The conversion failed. Please try again.", isServerError);
  }
  if (typeof data?.converted_code !== "string" || !data.converted_code.trim()) {
    throw new RequestError("The converter returned an empty result. Please try again.", true);
  }
  return data.converted_code;
}

function getDownloadFilename(response: Response): string {
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="?([^";\r\n]+)"?/i);
  if (match?.[1]) {
    const cleaned = match[1].replace(/[\\/]/g, "").trim();
    if (cleaned) return cleaned;
  }
  const contentType = response.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/zip")) return "converted-project.zip";
  if (contentType.includes("text/x-python")) return "converted.py";
  return "converted.txt";
}

const toolbarButton =
  "text-xs px-2.5 py-1.5 text-white/60 hover:text-white hover:bg-white/[0.06] rounded-md transition-colors flex items-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-cyan-400";

export default function ConvertPage() {
  const [inputCode, setInputCode] = useState("");
  const [outputCode, setOutputCode] = useState("");
  const [sourceFilename, setSourceFilename] = useState<string | null>(null);
  const [activeFile, setActiveFile] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSlow, setIsSlow] = useState(false);
  const [error, setError] = useState<ConvertError | null>(null);
  const [copied, setCopied] = useState(false);
  const [changes, setChanges] = useState<Change[]>([]);

  const files = useMemo(() => parseOutput(outputCode), [outputCode]);
  const current = files[activeFile];

  const resetResult = () => {
    setOutputCode("");
    setActiveFile(0);
    setError(null);
    setChanges([]);
    setCopied(false);
  };

  const runJob = async (job: Job) => {
    resetResult();
    setIsBusy(true);
    const slowTimer = setTimeout(() => setIsSlow(true), SLOW_REQUEST_MS);

    try {
      let source = inputCode;
      let result: string;

      if (job.type === "file") {
        source = await job.file.text();
        setInputCode(source);
        setSourceFilename(job.file.name);
        const formData = new FormData();
        formData.append("file", job.file);
        result = await requestConversion("/convert-file", { method: "POST", body: formData });
      } else {
        setSourceFilename(null);
        result = await requestConversion("/convert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: source }),
        });
      }

      setOutputCode(result);
      setChanges(detectChanges(source, result));
    } catch (err) {
      const known = err instanceof RequestError;
      setError({
        message: known ? err.message : "Something went wrong. Please try again.",
        retry: !known || err.retryable ? job : null,
      });
    } finally {
      clearTimeout(slowTimer);
      setIsSlow(false);
      setIsBusy(false);
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.name.endsWith(".py")) {
      setError({ message: "Please choose a Python file ending in .py.", retry: null });
      return;
    }
    void runJob({ type: "file", file });
  };

  const handleCopy = async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError({ message: "Your browser blocked copying. Select the code and copy it manually.", retry: null });
    }
  };

  const handleDownload = async () => {
    if (!outputCode.trim() || isDownloading) return;
    setIsDownloading(true);
    setError(null);

    try {
      let response: Response;
      try {
        response = await fetch(`${API_URL}/download`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: outputCode,
            ...(sourceFilename ? { filename: sourceFilename } : {}),
          }),
        });
      } catch {
        throw new Error("Couldn't reach the server to prepare your download. Please try again.");
      }

      if (response.status === 503 || response.status === 429) {
        throw new Error("The server is busy right now. Wait a few seconds, then try again.");
      }
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const isServerError = response.status >= 500;
        const detail = !isServerError && typeof data?.detail === "string" ? data.detail : null;
        throw new Error(detail ?? "Failed to generate the download file. Please try again.");
      }

      const blob = await response.blob();
      if (!blob.size) {
        throw new Error("The server returned an empty file. Please try again.");
      }

      const filename = getDownloadFilename(response);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : "Failed to download code. Please try again.",
        retry: null,
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const replaceInput = (code: string) => {
    setInputCode(code);
    setSourceFilename(null);
    resetResult();
  };

  const panel =
    "w-full min-w-0 flex flex-col border border-white/[0.08] rounded-xl overflow-hidden h-[380px] lg:h-[calc(100vh-302px)] lg:min-h-[440px]";
  const panelHeader =
    "flex items-center justify-between gap-2 pl-4 pr-2 py-2 border-b border-white/[0.06] shrink-0";

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 font-sans flex flex-col selection:bg-white/20 relative">
      {/* Subtle Background Video */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-black">
        <video
          src="/mixkit-snow-overlay-of-snow-falling-softly-8468-hd-ready.mp4"
          autoPlay
          loop
          muted
          playsInline
          className="w-full h-full object-cover opacity-[0.03] motion-reduce:hidden"
        />
      </div>

      {/* Navigation */}
      <nav className="relative z-10 flex items-center gap-6 px-6 py-4 border-b border-white/[0.06] bg-[#050505]/90 backdrop-blur-md">
        <Link
          href="/"
          className="flex items-center gap-2 text-xs font-medium text-neutral-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to home
        </Link>

        <div className="flex items-center gap-3 border-l border-white/[0.08] pl-6">
          <Link href="/" aria-label="ModernizePy home" className="flex items-center gap-2 group">
            <LogoIcon className="w-6 h-6 text-white group-hover:text-neutral-300 transition-colors" />
            <span className="text-sm font-bold tracking-tight text-white hidden sm:block">ModernizePy</span>
          </Link>
          <span className="text-neutral-600 hidden sm:inline">/</span>
          <span className="text-sm text-neutral-400 font-medium">Converter</span>
        </div>
      </nav>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex flex-col max-w-[1400px] mx-auto w-full p-6">
        <div className="mb-6 lg:mb-3 pt-2">
          <h1 className="text-2xl sm:text-3xl font-semibold text-white mb-2 tracking-tight">Modernize your code.</h1>
          <p className="text-sm text-neutral-400">Paste your Python 2 code or upload a .py file.</p>
        </div>

        {/* On desktop the action row sits above both editors; on mobile, between them. */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Python 2 Editor */}
          <section aria-label="Python 2 input" className={`${panel} bg-[#0A0A0A] focus-within:border-white/20`}>
            <div className={panelHeader}>
              <span className="text-xs font-mono text-neutral-300 whitespace-nowrap">Python 2</span>
              <div className="flex items-center gap-1">
                <label
                  className={`text-xs px-2.5 py-1.5 rounded-md flex items-center gap-1.5 whitespace-nowrap text-cyan-300 hover:bg-cyan-500/10 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cyan-400 ${isBusy ? "opacity-40 pointer-events-none" : "cursor-pointer"
                    }`}
                >
                  <input
                    type="file"
                    accept=".py"
                    onChange={handleFileUpload}
                    disabled={isBusy}
                    className="sr-only"
                  />
                  <Upload className="w-3.5 h-3.5" />
                  Upload
                </label>
                <button
                  type="button"
                  onClick={() => replaceInput(DEMO_CODE)}
                  disabled={isBusy}
                  className={`${toolbarButton} whitespace-nowrap`}
                >
                  Load demo
                </button>
                <button
                  type="button"
                  onClick={() => replaceInput("")}
                  disabled={isBusy || (!inputCode && !outputCode)}
                  className={toolbarButton}
                >
                  Clear
                </button>
              </div>
            </div>
            <textarea
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value)}
              readOnly={isBusy}
              aria-label="Python 2 code"
              placeholder="Paste your Python 2 code here..."
              className="flex-1 w-full p-4 text-[13px] font-mono text-neutral-200 bg-transparent placeholder:text-white/40 focus:outline-none resize-none leading-relaxed whitespace-pre overflow-auto"
              spellCheck="false"
            />
          </section>

          {/* Convert Action */}
          <div className="lg:order-first lg:col-span-2 flex flex-col lg:flex-row lg:items-center lg:justify-end gap-4 lg:min-h-10">
            {error && (
              <div
                role="alert"
                className="flex-1 bg-red-500/5 border border-red-500/20 text-red-300 pl-3 pr-1.5 py-1.5 rounded-md text-sm flex items-center gap-2"
              >
                <span className="flex-1">{error.message}</span>
                {error.retry && (
                  <button
                    type="button"
                    onClick={() => error.retry && runJob(error.retry)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded text-white bg-white/10 hover:bg-white/15 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={() => setError(null)}
                  className="p-1.5 text-red-300/70 hover:text-red-200 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => runJob({ type: "paste" })}
              disabled={isBusy || !inputCode.trim()}
              className="group w-full lg:w-auto lg:min-w-36 justify-center whitespace-nowrap bg-white hover:bg-neutral-200 text-black font-medium text-sm px-5 py-3 lg:py-2.5 rounded-md flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Converting...
                </>
              ) : (
                <>
                  {outputCode ? "Convert again" : "Convert"}
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </>
              )}
            </button>
          </div>

          {/* Python 3 Output */}
          <section aria-label="Python 3 output" aria-busy={isBusy} className={`${panel} bg-[#070707]`}>
            <div className={panelHeader}>
              <span className="text-xs font-mono text-neutral-300 whitespace-nowrap">Python 3</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={!outputCode.trim() || isBusy || isDownloading}
                  className={`${toolbarButton} whitespace-nowrap`}
                >
                  {isDownloading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  {isDownloading ? "Downloading..." : "Download Code"}
                </button>
                <button type="button" onClick={handleCopy} disabled={!current} className={toolbarButton}>
                  {copied ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            {files.length > 1 && (
              <div
                aria-label="Converted files"
                role="group"
                className="flex overflow-x-auto border-b border-white/[0.06] shrink-0 px-2"
              >
                {files.map((file, i) => (
                  <button
                    key={`${file.path}-${i}`}
                    type="button"
                    aria-pressed={i === activeFile}
                    onClick={() => {
                      setActiveFile(i);
                      setCopied(false);
                    }}
                    className={`px-3 py-2 text-xs font-mono whitespace-nowrap border-b-2 transition-colors ${i === activeFile
                      ? "border-cyan-400 text-white"
                      : "border-transparent text-white/60 hover:text-white"
                      }`}
                  >
                    {file.path}
                  </button>
                ))}
              </div>
            )}

            {current ? (
              <div key={activeFile} tabIndex={0} aria-label={current.path} role="region" className="flex-1 overflow-auto focus:outline-none">
                <div className="flex min-w-max py-4 text-[13px] font-mono leading-relaxed">
                  <pre
                    aria-hidden="true"
                    className="sticky left-0 bg-[#070707] pl-4 pr-4 text-right text-white/30 select-none"
                  >
                    {current.content.split("\n").map((_, i) => i + 1).join("\n")}
                  </pre>
                  <pre className="pr-4 text-neutral-100">
                    {current.path.endsWith(".py") ? highlightPython(current.content) : current.content}
                  </pre>
                </div>
              </div>
            ) : (
              <div role="status" className="flex-1 p-4 text-[13px] font-mono leading-relaxed text-white/40">
                {isBusy ? (
                  <div className="text-white/60">
                    <p>Converting your code...</p>
                    {isSlow && <p className="mt-1">Still working. The server may be waking up.</p>}
                  </div>
                ) : (
                  "Your modernized code will appear here..."
                )}
              </div>
            )}
          </section>
        </div>

        {/* Detected Changes */}
        {outputCode && (
          <div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-neutral-400">
            <Check className="w-4 h-4" />
            <span className="mr-2">
              Conversion complete{changes.length > 0 && ". Detected changes:"}
            </span>
            {changes.map((change) => (
              <span
                key={change.name}
                title={change.name}
                className="flex items-center gap-2 border border-white/[0.08] rounded-md px-2.5 py-1 font-mono text-xs"
              >
                {change.old}
                <ArrowRight className="w-3 h-3 text-neutral-500" />
                <span className="text-neutral-100">{change.new}</span>
              </span>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}