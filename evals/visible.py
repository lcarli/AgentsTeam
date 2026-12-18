"""Optional Chromium measurements for a trusted local checkout, not a CI dependency."""
import json
import math
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import perf_counter

from playwright.sync_api import sync_playwright


def visible(browser, checkout, count, samples):
    with TemporaryDirectory(prefix="atlas-visible-") as temp:
        root = Path(temp)
        board = root / "board"
        env = dict(os.environ, AGENTSTEAM_BOARD="on", AGENTSTEAM_BOARD_DIR=str(board),
                   COPILOT_HOME=str(root), AGENTSTEAM_MEMORY_HOME=str(root / "memory"))
        subprocess.run(["node", "-e", "require('./evals/benchmark.cjs').seed(process.argv[1], +process.argv[2])",
                        str(board), str(count)], cwd=checkout, env=env, check=True)
        hook = ["node", checkout / "scripts" / "board.cjs"]
        subprocess.run([*hook, "render"], cwd=root, env=env, check=True)
        session = board / "sessions" / "synthetic-1.jsonl"
        baseline = session.read_bytes()
        context = browser.new_context(offline=True)
        page = context.new_page()
        try:
            page.goto((board / "board.html").as_uri())
            page.locator("main").wait_for(state="visible")
            durations = []
            for i in range(samples + 1):
                session.write_bytes(baseline)
                label = f"Latency sample {i}."
                event = json.dumps({"cwd": temp, "sessionId": "synthetic-1", "timestamp": 1900000000000 + i,
                                    "toolName": "task", "toolCallId": f"trial-{i}", "agentType": "agentsteam:helena",
                                    "toolArgs": {"agent_type": "agentsteam:rafael", "description": label}})
                start = perf_counter()
                subprocess.run([*hook, "preToolUse"], cwd=root, input=event, text=True, env=env, check=True)
                page.wait_for_function("""label => [...document.querySelectorAll('[data-lane="progress"] .title')]
                    .some(el => el.getClientRects().length && el.textContent.includes(label))""", arg=label, timeout=15000)
                page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))")
                if i:
                    durations.append((perf_counter() - start) * 1000)
            durations.sort()
            snapshot = context.new_page()
            snapshot.goto((board / "board.snapshot.html").as_uri())
            contents = """() => ['overview','stats','board','tasks','events','calls']
                .map(id => document.getElementById(id).innerHTML.replaceAll(' aria-current="true"', ''))"""
            for i, (before, after) in enumerate(zip(snapshot.evaluate(contents), page.evaluate(contents))):
                if before != after:
                    raise AssertionError(f"Incremental region {i} diverged: lengths {len(before)}, {len(after)}")
            return {"conversations": count, "samples": samples,
                    "visibleMs": {f"p{p}": round(durations[math.ceil(samples * p / 100) - 1], 2) for p in (50, 95)}}
        finally:
            context.close()


if __name__ == "__main__":
    checkout = Path(sys.argv[1]).resolve() if len(sys.argv) >= 2 else Path(__file__).resolve().parents[1]
    samples = int(sys.argv[2]) if len(sys.argv) >= 3 else 100
    if samples < 1:
        raise ValueError("Positive sample count required")
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            print("Chromium", browser.version, flush=True)
            for count in (list(map(int, sys.argv[3:])) or [1, 50, 200]):
                print(json.dumps(visible(browser, checkout, count, samples)), flush=True)
        finally:
            browser.close()
