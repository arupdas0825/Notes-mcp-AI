"""Journal unit of work. Every caller supplies a verified owner."""
import hashlib
import json
import os
from database import transaction, apply, V2
import uuid

from datetime import UTC, date, datetime
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator

DB = os.getenv("DATABASE_URL") or os.getenv("DATABASE", "notes.sqlite")
ORIGIN = os.getenv("APP_ORIGIN", "http://127.0.0.1:8000").rstrip("/")
PROVIDERS = [p for p in ("OPENAI", "GEMINI", "ANTHROPIC")
             if os.getenv(p+"_API_KEY") and os.getenv(p+"_MODEL")]
AI = bool(PROVIDERS)


def charge(c, owner, kind, limit):
    day = now()[:10]
    row = c.execute("""insert into usage_counts(owner,day,kind,calls) values(?,?,?,1)
                    on conflict(owner,day,kind) do update set calls=usage_counts.calls+1
                    returning calls""", (owner,day,kind)).fetchone()
    if row["calls"] > limit:
        raise HTTPException(429,"Daily processing limit reached")


def uid():
    return uuid.uuid4().hex


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


def now():
    return datetime.now(UTC).isoformat()


def db(write=False):
    return transaction(DB, write)


def migrate():
    with db(True) as c:
        c.execute("create table if not exists versions (version integer primary key)")
        version = c.execute("select max(version) as v from versions").fetchone()["v"] or 0
        if not version:
            apply(c, """
            CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE, password TEXT,
                timezone TEXT, language TEXT DEFAULT 'English', retain INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, owner TEXT REFERENCES users ON DELETE CASCADE, expires REAL);
            CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY, owner TEXT REFERENCES users ON DELETE CASCADE,
                name TEXT, template TEXT, policy TEXT, created TEXT, UNIQUE(owner,name), UNIQUE(owner,id));
            CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, owner TEXT, space TEXT, title TEXT, body TEXT,
                tags TEXT, status TEXT, favorite INTEGER, version INTEGER, day TEXT, created TEXT,
                updated TEXT, provider TEXT, url TEXT, template TEXT, method TEXT, source TEXT,
                fingerprint TEXT, model TEXT, FOREIGN KEY(owner,space) REFERENCES spaces(owner,id) ON DELETE CASCADE,
                UNIQUE(space,fingerprint));
            CREATE INDEX IF NOT EXISTS timeline ON notes(owner,day,created);
            CREATE TABLE IF NOT EXISTS history(note TEXT REFERENCES notes ON DELETE CASCADE, version INTEGER,
                title TEXT, body TEXT, tags TEXT, updated TEXT, PRIMARY KEY(note,version));
            CREATE TABLE IF NOT EXISTS grants(hash TEXT PRIMARY KEY, id TEXT UNIQUE, owner TEXT, space TEXT,
                scope TEXT, expires REAL, FOREIGN KEY(owner,space) REFERENCES spaces(owner,id) ON DELETE CASCADE);
            CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, owner TEXT, space TEXT, fingerprint TEXT,
                payload TEXT, state TEXT, attempts INTEGER DEFAULT 0, created TEXT,
                note TEXT REFERENCES notes ON DELETE CASCADE,
                FOREIGN KEY(owner,space) REFERENCES spaces(owner,id) ON DELETE CASCADE, UNIQUE(space,fingerprint));
            """)
            c.execute("insert into versions values(1)")
        if version < 2:
            apply(c, V2)
            c.execute("insert into versions values(2)")


def one(c, sql, *args):
    row = c.execute(sql, args).fetchone()
    if row is None:
        raise HTTPException(404, "Item unavailable")
    return row


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("*")
    @classmethod
    def nonempty(cls, value, info):
        if isinstance(value,str) and "\x00" in value:
            raise ValueError("Embedded null characters are not supported")
        if info.field_name in {"title", "body", "name", "language"} and not value.strip():
            raise ValueError("Required")
        return value


class Settings(Input):
    timezone: str = Field(max_length=80)
    language: str = Field(max_length=48)
    retain: bool

    @field_validator("timezone")
    @classmethod
    def zone(cls, value):
        try:
            ZoneInfo(value)
        except (ValueError, ZoneInfoNotFoundError):
            raise ValueError("Invalid timezone")
        return value


class Space(Input):
    name: str = Field(max_length=80)
    template: Literal["Language", "General", "Technical"]
    policy: Literal["session", "calendar"] = "session"


class Content(Input):
    title: str = Field(max_length=200)
    body: str = Field(max_length=80000)
    tags: str = Field(default="", max_length=300)


class Import(Content):
    space: str
    provider: str = Field(default="Manual", min_length=1, max_length=60)
    url: HttpUrl | None = None
    day: date | None = None
    retain: bool = False
    ai: bool = False
    engine: Literal["OPENAI","GEMINI","ANTHROPIC"] | None = None
    depth: Literal["brief", "detailed"] = "brief"
    template: Literal["Language", "General", "Technical"] | None = None


class Edit(Content):
    version: int
    favorite: bool
    status: Literal["active", "archive", "trash"]


def space(c, owner, sid):
    return one(c, "select * from spaces where owner=? and id=?", owner, sid)


def note(c, owner, nid):
    return one(c, "select * from notes where owner=? and id=?", owner, nid)


def timeline(c, owner, sid=None):
    rows = c.execute("""select n.id,n.space,n.title,n.tags,n.day,n.provider,n.status,n.favorite,
        n.version,n.updated,n.template,substr(n.body,1,145) snippet,
        case when n.template='Language' and n.status!='trash' then
        dense_rank() over(partition by n.space,n.template,n.status='trash' order by n.day,
        case when s.policy='session' then n.created else '' end) end lesson
        from notes n join spaces s on s.id=n.space where n.owner=? and (cast(? as text) is null or n.space=?)
        order by n.day desc,n.created desc""", (owner, sid, sid))
    return list(rows)


def search(c, owner, sid, query, status="active"):
    matches = {}
    for row in c.execute("select id,body,title,tags from notes where owner=? and status=? and (cast(? as text) is null or space=?)",
                         (owner, status, sid, sid)):
        pos = row["body"].casefold().find(query.casefold())
        if pos >= 0 or query.casefold() in (row["title"]+" "+row["tags"]).casefold():
            start = max(0, pos-45)
            matches[row["id"]] = row["body"][start:start+165]
    return [dict(n, snippet=matches[n["id"]]) for n in timeline(c, owner, sid) if n["id"] in matches]


def ingest(c, owner, data, method="web", generated=None, model=None):
    ws = space(c, owner, data.space)
    user = one(c, "select * from users where id=?", owner)
    data.day = data.day or datetime.now(ZoneInfo(user["timezone"])).date()
    data.template = data.template or ws["template"]
    key = digest(json.dumps([data.provider, data.body.strip().replace("\r\n","\n")]))
    params = (data.space, key)
    existing = c.execute("select id,status from notes where space=? and fingerprint=?", params).fetchone()
    if existing:
        return dict(existing, duplicate=True)
    if data.ai and generated is None:
        if not AI:
            raise HTTPException(503, "AI is disabled. Save as text instead.")
        job = c.execute("select id,state from jobs where space=? and fingerprint=?", params).fetchone()
        if job:
            return {"job": job["id"], "state": job["state"]}
        if data.engine and data.engine not in PROVIDERS:
            raise HTTPException(422,"Processor unavailable")
        if PROVIDERS:
            data.engine = data.engine or PROVIDERS[0]
        charge(c,owner,"notes",int(os.getenv("AI_DAILY_LIMIT","10")))
        jid = uid()
        payload = json.dumps([data.model_dump(mode="json"), user["language"], method])
        c.execute("insert into jobs(id,owner,space,fingerprint,payload,state,created) values(?,?,?,?,?,'queued',?)",
                  (jid, owner, data.space, key, payload, now()))
        return {"job": jid, "state": "queued"}
    nid, stamp = uid(), now()
    c.execute("""insert into notes values(?,?,?,?,?,?,'active',0,1,?,?,?,?,?,?,?,?,?,?)""",
              (nid,owner,data.space,data.title,generated or data.body,data.tags,str(data.day),stamp,stamp,
               data.provider,str(data.url or ""),data.template,method,data.body if data.retain else None,key,model))
    return {"id":nid,"status":"active","duplicate":False}


def update(c, owner, nid, data):
    old = note(c, owner, nid)
    if data.version != old["version"]:
        raise HTTPException(409, "Newer revision exists. Copy your draft before reloading.")
    c.execute("insert into history select id,version,title,body,tags,updated from notes where id=?", (nid,))
    c.execute("""update notes set title=?,body=?,tags=?,favorite=?,status=?,updated=?,version=version+1
                 where owner=? and id=?""",
              (data.title,data.body,data.tags,int(data.favorite),data.status,now(),owner,nid))
    return {"version":data.version+1}
