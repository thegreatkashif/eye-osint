"""Shared test setup.

Sets a throwaway DATABASE_URL before any app module is imported, so the test
suite runs on a fresh clone with no .env file and can never touch a real
database (tests use in-memory SQLite via dependency overrides).
"""

import os

os.environ["DATABASE_URL"] = "postgresql+psycopg://eye:test@127.0.0.1:5432/eye"
os.environ.setdefault("EYE_ENV", "test")
