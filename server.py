"""Zero-dependency Python + SQLite backend for Shobhit's portfolio and HR dashboard."""

from __future__ import annotations

import csv
import io
import json
import os
import re
import secrets
import smtplib
import sqlite3
from datetime import datetime, timezone
from email.message import EmailMessage
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "inquiries.db"
ENV_PATH = BASE_DIR / ".env"

VALID_STATUSES = ("new", "reviewed", "replied", "archived")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

STATIC_FILES: dict[str, tuple[str, str]] = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/admin": ("admin.html", "text/html; charset=utf-8"),
    "/admin.html": ("admin.html", "text/html; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/script.js": ("script.js", "application/javascript; charset=utf-8"),
    "/admin.js": ("admin.js", "application/javascript; charset=utf-8"),
}


def load_dotenv_file(path: Path) -> None:
    """Load KEY=VALUE pairs from .env into os.environ if not already set."""
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


load_dotenv_file(ENV_PATH)


def get_config() -> dict[str, str]:
    """Read runtime settings from environment variables."""
    return {
        "admin_password": os.environ.get("ADMIN_PASSWORD", "shobhit2026"),
        "gmail_user": os.environ.get("GMAIL_USER", "shobhitkushwah12345@gmail.com"),
        "gmail_app_password": os.environ.get("GMAIL_APP_PASSWORD", "").replace(" ", ""),
    }


def get_db() -> sqlite3.Connection:
    """Open a SQLite connection with dictionary-style row access."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Initialize the SQLite inquiries table if it does not exist."""
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS inquiries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                inquiry_type TEXT NOT NULL,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                company TEXT NOT NULL DEFAULT '',
                role TEXT NOT NULL DEFAULT '',
                message TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'new',
                email_sent INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def send_gmail_alert(data: dict[str, str], inquiry_id: int) -> bool:
    """Send an instant email alert to Shobhit's Gmail if GMAIL_APP_PASSWORD is configured."""
    cfg = get_config()
    app_pw = cfg["gmail_app_password"]
    gmail_user = cfg["gmail_user"]
    if not app_pw or not gmail_user:
        return False

    is_hire = data["inquiry_type"].lower().startswith("hire")
    tag = "[HR Hiring]" if is_hire else "[Portfolio]"
    role_part = f" {data['role']}" if data["role"] else ""
    company_part = f" at {data['company']}" if data["company"] else ""
    subject = f"{tag}{role_part}{company_part} — {data['name']}"

    body = (
        f"New inquiry #{inquiry_id} from your portfolio:\n\n"
        f"Type:    {data['inquiry_type']}\n"
        f"Name:    {data['name']}\n"
        f"Email:   {data['email']}\n"
        f"Company: {data['company'] or 'Not specified'}\n"
        f"Role:    {data['role'] or 'Not specified'}\n\n"
        f"Message:\n{data['message']}\n"
    )

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = gmail_user
    msg["To"] = gmail_user
    msg["Reply-To"] = data["email"]
    msg.set_content(body)

    try:
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=10) as smtp:
            smtp.login(gmail_user, app_pw)
            smtp.send_message(msg)
        return True
    except Exception as exc:
        print(f"[Gmail SMTP warning] Inquiry #{inquiry_id} email failed: {exc}")
        return False


class PortfolioHandler(BaseHTTPRequestHandler):
    """HTTP request handler serving static assets, contact API, and admin endpoints."""

    server_version = "PortfolioHTTP/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        print(f"[{self.address_string()}] {format % args}")

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_bytes(self, status: int, content_type: str, body: bytes, extra_headers: dict[str, str] | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > 65536:
            raise ValueError("Invalid request body size")
        raw = self.rfile.read(length)
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON body must be an object")
        return data

    def _is_authorized(self) -> bool:
        provided = self.headers.get("X-Admin-Password", "")
        expected = get_config()["admin_password"]
        return bool(provided) and secrets.compare_digest(provided, expected)

    def _parse_inquiry_id(self, path: str) -> int | None:
        prefix = "/api/admin/inquiries/"
        if not path.startswith(prefix):
            return None
        raw_id = path[len(prefix):].strip("/")
        if not raw_id.isdigit():
            return None
        return int(raw_id)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        # Explicitly mapped frontend files (.env and inquiries.db are never served)
        if path in STATIC_FILES:
            filename, content_type = STATIC_FILES[path]
            file_path = BASE_DIR / filename
            if not file_path.is_file():
                self._send_json(HTTPStatus.NOT_FOUND, {"detail": "File not found"})
                return
            self._send_bytes(HTTPStatus.OK, content_type, file_path.read_bytes())
            return

        if path == "/api/health":
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/admin/inquiries":
            if not self._is_authorized():
                self._send_json(HTTPStatus.UNAUTHORIZED, {"detail": "Invalid admin password"})
                return

            qs = parse_qs(parsed.query)
            status_filter = (qs.get("status") or [""])[0]
            intent_filter = (qs.get("intent") or [""])[0]

            clauses: list[str] = []
            params: list[str] = []
            if status_filter in VALID_STATUSES:
                clauses.append("status = ?")
                params.append(status_filter)
            if intent_filter == "hire":
                clauses.append("LOWER(inquiry_type) LIKE 'hire%'")
            elif intent_filter == "general":
                clauses.append("LOWER(inquiry_type) NOT LIKE 'hire%'")

            where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

            with get_db() as conn:
                rows = conn.execute(
                    f"SELECT * FROM inquiries {where_sql} ORDER BY id DESC",
                    params,
                ).fetchall()
                counts_row = conn.execute(
                    """
                    SELECT
                        COUNT(*) AS total,
                        SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS unread,
                        SUM(CASE WHEN LOWER(inquiry_type) LIKE 'hire%' THEN 1 ELSE 0 END) AS hire,
                        SUM(CASE WHEN status = 'replied' THEN 1 ELSE 0 END) AS replied
                    FROM inquiries
                    """
                ).fetchone()

            cfg = get_config()
            self._send_json(
                HTTPStatus.OK,
                {
                    "items": [dict(r) for r in rows],
                    "counts": {
                        "total": counts_row["total"] or 0,
                        "new": counts_row["unread"] or 0,
                        "hire": counts_row["hire"] or 0,
                        "replied": counts_row["replied"] or 0,
                    },
                    "smtp_configured": bool(cfg["gmail_app_password"]),
                    "gmail_user": cfg["gmail_user"],
                },
            )
            return

        if path == "/api/admin/export":
            if not self._is_authorized():
                self._send_json(HTTPStatus.UNAUTHORIZED, {"detail": "Invalid admin password"})
                return

            with get_db() as conn:
                rows = conn.execute("SELECT * FROM inquiries ORDER BY id DESC").fetchall()

            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(
                ["ID", "Type", "Name", "Email", "Company", "Role", "Message", "Status", "Email Sent", "Created At"]
            )
            for r in rows:
                writer.writerow(
                    [
                        r["id"],
                        r["inquiry_type"],
                        r["name"],
                        r["email"],
                        r["company"],
                        r["role"],
                        r["message"],
                        r["status"],
                        "Yes" if r["email_sent"] else "No",
                        r["created_at"],
                    ]
                )

            self._send_bytes(
                HTTPStatus.OK,
                "text/csv; charset=utf-8",
                buf.getvalue().encode("utf-8"),
                {"Content-Disposition": 'attachment; filename="portfolio-inquiries.csv"'},
            )
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"detail": "Not found"})

    def do_POST(self) -> None:
        path = urlparse(self.path).path

        if path == "/api/contact":
            try:
                raw = self._read_json_body()
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"detail": "Invalid JSON payload"})
                return

            honeypot = str(raw.get("_honey", "")).strip()
            if honeypot:
                self._send_json(HTTPStatus.OK, {"ok": True, "saved_to_db": False, "email_sent": False})
                return

            inquiry_type = str(raw.get("inquiry_type", "Hire / Interview")).strip()[:60] or "Hire / Interview"
            name = str(raw.get("name", "")).strip()[:120]
            email = str(raw.get("email", "")).strip()[:160]
            company = str(raw.get("company", "")).strip()[:140]
            role = str(raw.get("role", "")).strip()[:140]
            message = str(raw.get("message", "")).strip()[:4000]

            if not name or not message or not EMAIL_RE.match(email):
                self._send_json(
                    HTTPStatus.UNPROCESSABLE_ENTITY,
                    {"detail": "Please provide a valid name, email, and message."},
                )
                return

            created_at = datetime.now(timezone.utc).isoformat()
            with get_db() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO inquiries
                        (inquiry_type, name, email, company, role, message, status, email_sent, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, 'new', 0, ?)
                    """,
                    (inquiry_type, name, email, company, role, message, created_at),
                )
                inquiry_id = int(cur.lastrowid)
                conn.commit()

            email_sent = send_gmail_alert(
                {
                    "inquiry_type": inquiry_type,
                    "name": name,
                    "email": email,
                    "company": company,
                    "role": role,
                    "message": message,
                },
                inquiry_id,
            )
            if email_sent:
                with get_db() as conn:
                    conn.execute("UPDATE inquiries SET email_sent = 1 WHERE id = ?", (inquiry_id,))
                    conn.commit()

            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "id": inquiry_id,
                    "saved_to_db": True,
                    "email_sent": email_sent,
                },
            )
            return

        if path == "/api/admin/login":
            try:
                raw = self._read_json_body()
            except Exception:
                self._send_json(HTTPStatus.BAD_REQUEST, {"detail": "Invalid JSON payload"})
                return

            password = str(raw.get("password", ""))
            expected = get_config()["admin_password"]
            if not password or not secrets.compare_digest(password, expected):
                self._send_json(HTTPStatus.UNAUTHORIZED, {"detail": "Wrong password"})
                return

            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"detail": "Not found"})

    def do_PATCH(self) -> None:
        path = urlparse(self.path).path
        inquiry_id = self._parse_inquiry_id(path)
        if inquiry_id is None:
            self._send_json(HTTPStatus.NOT_FOUND, {"detail": "Not found"})
            return

        if not self._is_authorized():
            self._send_json(HTTPStatus.UNAUTHORIZED, {"detail": "Invalid admin password"})
            return

        try:
            raw = self._read_json_body()
        except Exception:
            self._send_json(HTTPStatus.BAD_REQUEST, {"detail": "Invalid JSON payload"})
            return

        new_status = str(raw.get("status", "")).strip()
        if new_status not in VALID_STATUSES:
            self._send_json(HTTPStatus.UNPROCESSABLE_ENTITY, {"detail": "Invalid status value"})
            return

        with get_db() as conn:
            cur = conn.execute(
                "UPDATE inquiries SET status = ? WHERE id = ?",
                (new_status, inquiry_id),
            )
            conn.commit()
            if cur.rowcount == 0:
                self._send_json(HTTPStatus.NOT_FOUND, {"detail": "Inquiry not found"})
                return

        self._send_json(HTTPStatus.OK, {"ok": True})

    def do_DELETE(self) -> None:
        path = urlparse(self.path).path
        inquiry_id = self._parse_inquiry_id(path)
        if inquiry_id is None:
            self._send_json(HTTPStatus.NOT_FOUND, {"detail": "Not found"})
            return

        if not self._is_authorized():
            self._send_json(HTTPStatus.UNAUTHORIZED, {"detail": "Invalid admin password"})
            return

        with get_db() as conn:
            cur = conn.execute("DELETE FROM inquiries WHERE id = ?", (inquiry_id,))
            conn.commit()
            if cur.rowcount == 0:
                self._send_json(HTTPStatus.NOT_FOUND, {"detail": "Inquiry not found"})
                return

        self._send_json(HTTPStatus.OK, {"ok": True})


def run() -> None:
    init_db()
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "0.0.0.0" if "PORT" in os.environ else "127.0.0.1")
    server = ThreadingHTTPServer((host, port), PortfolioHandler)
    print(f"Portfolio server running at http://{host}:{port}")
    print(f"Admin dashboard:         http://{host}:{port}/admin")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    run()
