"""The one check before every delivery: build, then every test.

    python tests/check.py                    everything; fails if anything fails
                                             or could not run
    python tests/check.py --without-browser  the same, without the tests that
                                             need Chromium; says so at the end

Run from anywhere. Needs Rust, Node (with `npm ci` done once in tests/dom),
and for the browser tests Python's Playwright with its Chromium
(`python -m playwright install chromium`) or $CHROMIUM.
The tests make their own profile in a temporary folder and never touch
%APPDATA%\\Iyun of the person running them.
"""
import os, subprocess, sys, time
from pathlib import Path

root = Path(__file__).resolve().parents[1]
tests = root / "tests"
results = []


def step(name, cmd, cwd=root):
    print(f"\n=== {name}: {' '.join(map(str, cmd))}", flush=True)
    start = time.time()
    try:
        code = subprocess.call(cmd, cwd=cwd, timeout=30 * 60)
    except subprocess.TimeoutExpired:
        code = "timeout"
    took = time.time() - start
    results.append((name, "passed" if code == 0 else f"FAILED ({code})", took))
    return code == 0


def not_run(name, why):
    print(f"\n=== {name}: NOT RUN, {why}", flush=True)
    results.append((name, "NOT RUN: " + why, 0))


def browser_ready():
    """Whether Playwright is installed and a Chromium can be started."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return "Python's playwright is not installed"
    sys.path.insert(0, str(tests))
    import sample
    try:
        with sync_playwright() as p:
            sample.launch(p).close()
    except Exception as e:
        return "Chromium could not be started: " + str(e).splitlines()[0]
    return None


def main():
    without_browser = "--without-browser" in sys.argv
    # The code is kept as `cargo fmt` writes it, so that a change shows only
    # what it changes.
    step("Rust formatting", ["cargo", "fmt", "--check"])
    built = step("Rust tests", ["cargo", "test", "--locked"])
    built = step("debug build", ["cargo", "build", "--locked"]) and built
    if not built:
        not_run("interface tests", "the build failed")
    else:
        if (tests / "dom" / "node_modules").is_dir():
            step("interface tests, simulated page", ["node", str(tests / "dom" / "run.js")])
        else:
            not_run("interface tests, simulated page", "run `npm ci` in tests/dom first")
        why = browser_ready()
        if why:
            not_run("interface tests, Chromium", why)
        else:
            for name in ["regressions.py", "interface.py", "reading.py", "columns.py", "quiet.py", "views.py", "trail.py", "notes.py"]:
                step("Chromium: " + name, [sys.executable, str(tests / name)], cwd=tests)
    print("\n=== Summary")
    for name, outcome, took in results:
        print(f"{name:<36} {outcome}" + (f"  ({took:.0f}s)" if took else ""))
    failed = [r for r in results if r[1].startswith("FAILED")]
    missing = [r for r in results if r[1].startswith("NOT RUN")]
    allowed = without_browser and all("Chromium" in r[0] for r in missing)
    if failed or (missing and not allowed):
        print("\nThe check did not pass." + (" Some tests did not run." if missing else ""))
        return 1
    print("\nThe check passed." + (" The Chromium tests did not run." if missing else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
