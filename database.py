"""One DB transaction per unit of work for both storage engines."""
import sqlite3
from contextlib import contextmanager


class Postgres:
    def __init__(self, conn):
        self.conn = conn

    def execute(self, sql, args=()):
        try:
            return self.conn.execute(sql.replace("?", "%s"), args or None)
        except self.conn.IntegrityError as exc:
            raise sqlite3.IntegrityError("Constraint violation") from exc


@contextmanager
def transaction(url, write):
    if url.startswith(("postgresql://", "postgres://")):
        import psycopg
        from psycopg.rows import dict_row
        with psycopg.connect(url, row_factory=dict_row, connect_timeout=8,
                             options="-c statement_timeout=15000") as conn:
            # Serialize writes just like SQLite, including job claim and revision checks.
            if write:
                conn.execute("SELECT pg_advisory_xact_lock(7419832)")
            yield Postgres(conn)
        return
    conn = sqlite3.connect(url, timeout=8)
    conn.row_factory = lambda cur, row: dict(zip([d[0] for d in cur.description], row))
    try:
        conn.execute("pragma foreign_keys=on")
        conn.execute("pragma secure_delete=on")
        conn.execute("begin immediate" if write else "begin")
        yield conn
        conn.commit()
    finally:
        conn.close()


def apply(c, script):
    for statement in script.split(";"):
        if statement.strip():
            c.execute(statement.replace(" REAL", " DOUBLE PRECISION"))


V2 = """
CREATE TABLE cards(
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, space TEXT NOT NULL,
 note TEXT REFERENCES notes(id) ON DELETE CASCADE, category TEXT NOT NULL,
 front TEXT NOT NULL, back TEXT NOT NULL, due TEXT NOT NULL,
 gap INTEGER DEFAULT 0, misses INTEGER DEFAULT 0, version INTEGER DEFAULT 1,
 FOREIGN KEY(owner,space) REFERENCES spaces(owner,id) ON DELETE CASCADE,
 UNIQUE(space,category,front));
CREATE INDEX due_cards ON cards(owner,space,due);
CREATE TABLE reviews(
 id TEXT PRIMARY KEY, card TEXT REFERENCES cards(id) ON DELETE CASCADE,
 grade TEXT NOT NULL, day TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE oauth_clients(id TEXT PRIMARY KEY, redirect TEXT UNIQUE NOT NULL);
CREATE TABLE oauth_codes(
 hash TEXT PRIMARY KEY, client TEXT REFERENCES oauth_clients(id),
 owner TEXT, space TEXT, scope TEXT, challenge TEXT, expires DOUBLE PRECISION,
 FOREIGN KEY(owner,space) REFERENCES spaces(owner,id) ON DELETE CASCADE);
CREATE TABLE usage_counts(
 owner TEXT REFERENCES users(id) ON DELETE CASCADE, day TEXT, kind TEXT,
 calls INTEGER DEFAULT 0, PRIMARY KEY(owner,day,kind));
CREATE TABLE practice(
 id TEXT PRIMARY KEY, owner TEXT, space TEXT, version INTEGER,
 created TEXT, updated TEXT, note TEXT REFERENCES notes(id) ON DELETE CASCADE,
 FOREIGN KEY(owner,space) REFERENCES spaces(owner,id) ON DELETE CASCADE);
"""
