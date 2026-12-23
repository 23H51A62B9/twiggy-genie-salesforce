"""Run from the Twiggy Genie root with Python 3.10+. No network or staging."""
import re
import subprocess
import sys
from pathlib import Path

def git(*args):
    return subprocess.check_output(["git", *args])

def paths(*args):
    return set(git("ls-files", "-z", *args).decode().strip("\0").split("\0")) - {""}

roots = {"frontend", "mcp", "salesforce", "scripts", "tests", "evals", "docs"}
top = {"package.json", "package-lock.json", "README.md", "ARCHITECTURE.md",
       "AGENTS.md", "CATALOG.md", ".gitignore", ".env.example", "vercel.json"}
extensions = set(".js .jsx .mjs .cjs .ts .mts .tsx .css .html .svg .md .py .json .xml .cls .resource .forceignore .apex .soql".split())
private = re.compile(r"(^|/)(\.env[^/]*|\.sf|\.sfdx|\.vercel|\.wrangler|\.git|node_modules|qa-screenshots|logs|coverage|dist|build|\.next)(/|$)|credential|secret[s]?\.|\.(key|pem|crt|pfx|p12|jks|log|har|keystore)$", re.I)
signals = [
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----",
    r"(?:gh[pousr]_|github_pat_|sk-|gsk_|AIza|xox[baprs]-)[a-zA-Z0-9_-]{18,}",
    r"(?i)bearer\s+[a-z0-9_.~-]{20,}",
    r"(?i)(?:password|client[_-]?secret|api[_-]?key|access[_-]?token|refresh[_-]?token)[\"']?\s*[:=]\s*[\"'][^\"'\r\n]{6,}",
    r"(?i)https?://[^/\s:@]+:[^/\s@]+@",
    r"00D[A-Za-z0-9]{12,15}![a-zA-Z0-9._-]{16,}",
]
def review():
    if git("rev-parse","--show-prefix").strip():
        sys.exit("Run from the repository root.")
    tracked = paths("--cached")
    files = tracked | paths("--others","--exclude-standard")
    findings = []
    candidates = []
    for f in sorted(files):
        path = Path(f)
        if f != ".env.example" and private.search(f):
            findings.append(("sensitive name" if f in tracked else "unignored private path", f))
            continue
        if f not in top and (f.split("/")[0] not in roots or path.suffix.lower() not in extensions and path.name != ".forceignore"):
            if f in tracked:
                findings.append(("outside allowlist", f))
            continue
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 5000000:
            findings.append(("manual file review", f))
            continue
        try:
            source = path.read_text(encoding="utf-8-sig")
        except (UnicodeError, OSError):
            findings.append(("unreadable or binary", f))
            continue
        if "\0" in source or any(re.search(pattern,source) for pattern in signals):
            findings.append(("possible secret or binary", f))
            continue
        candidates.append(f)
    for root in ("frontend/", "mcp/", "salesforce/"):
        if not any(f.startswith(root) for f in candidates):
            findings.append(("missing source", root))
    for f in (".env",".env.tls",".local-twiggy.key",".local-twiggy.pem",".sf/config.json","node_modules/test.js"):
        if subprocess.run(["git","check-ignore","-q","--",f]).returncode:
            findings.append(("ignore check failed", f))
    if git("diff","--cached","--name-only"):
        findings.append(("existing staged changes require separate review", "index"))
    for reason, f in findings[:20]:
        print("REVIEW", reason, ascii(f))
    print("Candidates:",len(candidates),"Review flags:",len(findings))
    print("Heuristic only. Review source, test fixtures, generated data and Git history before publishing.")
    print("Nothing staged, committed or uploaded.")
    return int(bool(findings))

if __name__ == "__main__":
    sys.exit(review())
