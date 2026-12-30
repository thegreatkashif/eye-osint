"""Exercise the production UI against FastAPI with disposable records and deterministic sources.

Build the frontend for the default API URL first. Set EYE_TEST_BROWSER to a
Chromium executable. Run from the project root with python -m tests.browser_smoke.
"""
import io
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import threading
import time
from urllib.request import ProxyHandler, build_opener
from unittest.mock import patch

import uvicorn
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from websockets.sync.client import connect

os.environ["DATABASE_URL"] = "postgresql+psycopg://eye:test@127.0.0.1/eye"
from app.api import get_dns_lookup
from app.database import Base, get_db
from app.main import app


class Page:
    def __init__(self, websocket):
        self.websocket = websocket
        self.sequence = 0

    def call(self, method, params):
        self.sequence += 1
        self.websocket.send(json.dumps({"id": self.sequence, "method": method, "params": params}))
        while True:
            message = json.loads(self.websocket.recv(timeout=30))
            if message.get("id") == self.sequence:
                if "error" in message:
                    raise RuntimeError(message["error"])
                return message["result"]

    def evaluate(self, expression):
        result = self.call("Runtime.evaluate", {"expression": expression, "returnByValue": True})
        if "exceptionDetails" in result:
            raise RuntimeError(result["exceptionDetails"]["text"])
        return result["result"].get("value")

    def wait(self, predicate):
        deadline = time.monotonic() + 12
        while time.monotonic() < deadline:
            if self.evaluate(predicate):
                return
            time.sleep(.1)
        raise AssertionError(predicate)

    def see(self, value):
        self.wait("Boolean(document.body?.innerText.includes(" + json.dumps(value) + "))")

    def click(self, text):
        selector = "Array.from(document.querySelectorAll('button, a, summary')).find(el => el.textContent.trim() === " + json.dumps(text) + " && !el.disabled)"
        self.wait("Boolean(" + selector + ")")
        self.evaluate(selector + ".click()")

    def fill(self, selector, value):
        encoded = json.dumps(selector)
        self.wait("Boolean(document.querySelector(" + encoded + "))")
        self.evaluate("""(() => {
          const el = document.querySelector(%s);
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, %s);
          el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles: true}));
        })()""" % (encoded, json.dumps(value)))


def exercise(page, origin, downloads):
    page.call("Page.setDownloadBehavior", {"behavior": "allow", "downloadPath": str(downloads)})
    page.call("Page.navigate", {"url": origin})
    page.see("API online")
    page.click("Instagram")
    page.fill("[aria-label='Public query']", "@nasa")
    page.click("Build link")
    page.see("Unverified link")
    page.wait("!!document.querySelector('a[href=\"https://www.instagram.com/nasa/\"]')")
    page.click("Photo")
    page.see("Choose an image")
    page.evaluate("""(() => {
        const input = document.querySelector('input[type=file]');
        const transfer = new DataTransfer();
        const pixel = document.createElement('canvas');
        pixel.width = pixel.height = 2;
        pixel.toBlob(blob => {
          transfer.items.add(new File([blob], 'sample.png', {type:'image/png'}));
          input.files = transfer.files;
          input.dispatchEvent(new Event('change', {bubbles:true}));
        });
    })()""")
    page.see("2 × 2 px")
    page.click("Search workspace for this digest")
    page.see("No matching evidence.")
    page.click("Public sources")
    page.click("Ada Lovelace")
    page.click("Search ↗")
    page.see("Synthetic catalog entry")
    page.click("+ Save")
    page.click("Case #1 →")
    page.see("Unverified reference")
    page.evaluate("document.querySelector('nav a[href=\"/\"]').click()")
    page.see("Explore public sources")
    page.fill("[aria-label='Domain name']", "example.org")
    page.click("Start investigation")
    page.see("DNS records: example.org")
    page.click("Verify integrity")
    page.see("file matches its stored hash")
    page.click("Download artifact")
    page.click("Edit case details")
    page.fill("input[name=title]", "Field report")
    page.fill("textarea[name=description]", "Public sources")
    page.click("Save changes")
    page.wait("document.querySelector('h1').textContent.includes('Field report')")
    page.fill("#case-status", "paused")
    page.wait("document.querySelector('.badge').textContent === 'paused'")
    page.fill("section input[name=title]", "Observation")
    page.fill("textarea[name=summary]", "Archived statement")
    page.click("Save note")
    page.see("Archived statement")
    page.fill("section select", "capture")
    page.fill("input[name=url]", "https://example.org/article")
    page.click("Capture URL")
    page.see("Captured HTTP 200")
    page.fill("[aria-label='Domain name']", "example.net")
    page.click("Run lookup")
    page.see("DNS records: example.net")
    page.click("Download case report (JSON)")
    for _ in range(60):
        reports = list(downloads.glob("eye-case-*.json"))
        if reports and list(downloads.glob("dns-*.json")):
            break
        time.sleep(.1)
    report = json.loads(reports[0].read_bytes())
    assert report["case"]["title"] == "Field report" and report["case"]["status"] == "paused"
    assert len(report["evidence"]) == 4
    assert json.loads(next(downloads.glob("dns-*.json")).read_bytes())["domain"] == "example.org"
    page.fill("[aria-label='Filter evidence']", "Observation")
    page.see("Showing 1 of 4 evidence records")
    page.see("Archived statement")
    page.fill("[aria-label='Filter evidence']", "")
    page.see("Showing 4 of 4 evidence records")
    page.click("Download research brief (TXT)")
    for _ in range(60):
        briefs = list(downloads.glob("eye-brief-*.txt"))
        if briefs:
            break
        time.sleep(.1)
    assert briefs, "Research brief was not downloaded"
    brief = briefs[0].read_text(encoding="utf-8")
    assert "Field report" in brief and "EVIDENCE CHRONOLOGY" in brief
    assert "A recorded hash is not a completed integrity check" in brief
    page.evaluate("document.querySelector('nav a[href=\"/search\"]').click()")
    page.see("Workspace search")
    page.fill("#workspace-query", "Archived statement")
    page.click("Search workspace")
    page.see("Observation")
    page.click("Open evidence →")
    page.see("Field report")
    page.see("Archived statement")
    page.evaluate("document.querySelector('nav a[href=\"/cases\"]').click()")
    page.fill("[placeholder='Case title']", "Second case")
    page.click("Create case")
    page.see("Second case")
    page.click("paused")
    page.see("Field report")
    page.wait("!document.body.innerText.includes('Second case')")
    page.click("closed")
    page.see("No cases here.")
    page.call("Page.navigate", {"url": origin + "/cases/9999"})
    page.see("Case not found")
    page.call("Page.navigate", {"url": origin + "/about"})
    page.see("About EYE")
    page.see("not that a claim is true")
    page.see("Independently corroborate original sources.")
    page.wait("!!document.querySelector('footer a[href=\"https://github.com/thegreatkashif\"]')")
    page.see("Made by thegreatkashif")


def run(folder):
    opener = build_opener(ProxyHandler({}))
    api_port = 8000
    origin = "http://127.0.0.1:13852"
    browser = os.environ["EYE_TEST_BROWSER"]
    os.environ["EYE_ARTIFACT_DIR"] = str(folder / "artifacts")
    downloads = folder / "downloads"
    downloads.mkdir()
    engine = create_engine("sqlite:///" + (folder / "test.db").as_posix())
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    def db():
        with sessions() as session:
            yield session
    app.dependency_overrides[get_db] = db
    app.dependency_overrides[get_dns_lookup] = lambda: lambda domain: {
        "domain": domain, "exists": True, "records": {"A": ["192.0.2.1"]}, "errors": {},
    }
    app.add_middleware(CORSMiddleware, allow_origins=[origin], allow_methods=["*"], allow_headers=["*"])
    class Source(io.BytesIO):
        def getheader(self, key):
            return None
    def source(*args):
        return 200, None, "text/plain", Source(b"Sample public statement")
    async def catalog(client, name, endpoint, lang):
        hit = {"title": "Synthetic catalog entry", "summary": "Sample",
               "url": "https://example.org/record"}
        return dict(name=name, available=True, hits=[hit] if name == "Wikipedia" else [])

    server = uvicorn.Server(uvicorn.Config(app, log_level="error"))
    processes = []
    with patch("app.discovery.lookup", catalog), patch("app.main.engine", engine), socket.socket() as listener, patch("app.capture._request_once", source), (folder / "process.log").open("w") as log:
        if os.name == "posix":
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        listener.bind(("127.0.0.1", api_port))
        listener.listen()
        thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            def launch(args, cwd=None):
                processes.append(subprocess.Popen(args, cwd=cwd, stdin=subprocess.DEVNULL, stdout=log, stderr=log))
            launch([shutil.which("node"), "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "13852"], "frontend")
            launch([
                browser, "--headless", "--no-first-run", "--no-proxy-server",
                *(["--disable-crashpad-for-testing"] if os.name == "nt" else []),
                "--remote-debugging-port=19267",
                "--user-data-dir=" + str(folder / "browser"), "about:blank",
            ])
            for _ in range(80):
                if any(process.poll() is not None for process in processes):
                    raise RuntimeError("Browser or frontend exited before the test started")
                try:
                    with opener.open(origin, timeout=1), opener.open("http://127.0.0.1:19267/json/list", timeout=1) as response:
                        target = next(t for t in json.load(response) if t["type"] == "page")
                    break
                except OSError:
                    time.sleep(.2)
            else:
                raise RuntimeError("Browser or production server did not start")
            with connect(target["webSocketDebuggerUrl"], proxy=None) as ws:
                exercise(Page(ws), origin, downloads)
            print("Browser workflow passed: dashboard, navigation, case edits, filters, notes, capture, DNS, verification, workspace search, evidence link, artifact and report downloads.")
        except Exception:
            log.flush()
            print((folder / "process.log").read_text(errors="replace")[-2000:])
            raise
        finally:
            server.should_exit = True
            for process in reversed(processes):
                process.terminate()
                process.wait(timeout=8)
            thread.join(timeout=5)
            engine.dispose()


if __name__ == "__main__":
    Path(".pytest_cache").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=".pytest_cache", ignore_cleanup_errors=True) as work:
        run(Path(work).resolve())
