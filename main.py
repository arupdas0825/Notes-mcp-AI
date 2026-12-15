import asyncio
import os
import study
import oauth
from store import PROVIDERS
import hashlib
import hmac
import secrets
import sqlite3
import time
from collections import Counter
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request, Depends, APIRouter
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field
from typing import Literal

from store import (db, migrate, one, uid, digest, now, space, note, ingest, search,
                   update, Input, Space, Settings, Import, Edit, ORIGIN, AI)
from processing import worker
from bridge import mcp, auth_hash

secure = ORIGIN.startswith("https://")
if not secure and urlsplit(ORIGIN).hostname not in ("localhost","127.0.0.1"):
    raise RuntimeError("Set an HTTPS origin")


@asynccontextmanager
async def lifespan(app):
    migrate()
    async with mcp.session_manager.run():
        job = app.state.worker = asyncio.create_task(worker())
        try:
            yield
        finally:
            job.cancel()
            await asyncio.gather(job,return_exceptions=True)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
api = APIRouter(prefix="/api/v1")
rates = Counter()


@app.middleware("http")
async def guard(request: Request, call_next):
    headers = request.headers
    path = request.url.path
    if headers.get("host") != urlsplit(ORIGIN).netloc or headers.get("origin",ORIGIN)!=ORIGIN:
        return JSONResponse({"detail":"Origin denied"},403)
    if request.method not in ("GET","HEAD") and path not in ("/oauth/token","/oauth/register") and not path.startswith("/mcp") and headers.get("x-notebridge")!="1":
        return JSONResponse({"detail":"Request denied"},403)
    if request.method in ("POST","PATCH","PUT"):
        size = headers.get("content-length","")
        if not size.isdecimal() or int(size)>600000 or "transfer-encoding" in headers:
            return JSONResponse({"detail":"Invalid size"},413)
    window = int(time.time()/60)
    key = (request.client.host,window,path.endswith("/auth"))
    if len(rates)>500:
        for old in list(rates):
            if old[1]!=window:
                del rates[old]
    rates[key]+=1
    if rates[key] > (15 if key[2] else 300):
        return JSONResponse({"detail":"Try again in a minute"},429)
    if path.startswith("/mcp"):
        with db() as c:
            if not c.execute("select 1 from grants where hash=? and expires>?",
                             (auth_hash(request),time.time())).fetchone():
                return JSONResponse({"detail":"Bearer token required"},401,headers={"WWW-Authenticate":f'Bearer resource_metadata="{ORIGIN}/.well-known/oauth-protected-resource/mcp/"'})
    response = await call_next(request)
    response.headers.update({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
        "Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"})
    response.headers["Permissions-Policy"]="microphone=(self), camera=(), geolocation=()"
    if secure:
        response.headers["Strict-Transport-Security"]="max-age=31536000"
    return response


@app.exception_handler(sqlite3.IntegrityError)
async def duplicate(request, exc):
    return JSONResponse({"detail":"Name or account unavailable"},409)


def owner(request: Request):
    with db() as c:
        row = c.execute("select owner from sessions where hash=? and expires>?",
                        (digest(request.cookies.get("nb","")),time.time())).fetchone()
        if not row:
            raise HTTPException(401,"Sign in again")
        return row["owner"]


class Login(Input):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$",max_length=254)
    password: str = Field(min_length=10,max_length=256)
    signup: bool
    invite: str = ""
    timezone: str = "UTC"


def password(value, salt):
    return hashlib.scrypt(value.encode(),salt=salt.encode(),n=32768,r=8,p=2,maxmem=67108864).hex()


@api.post("/auth")
def login(data: Login):
    email = data.email.lower()
    with db() as c:
        user = c.execute("select * from users where email=?", (email,)).fetchone()
    ident = user["id"] if user else uid()
    hashed = password(data.password,ident)
    token = secrets.token_urlsafe(36)
    with db(True) as c:
        if data.signup:
            invite = os.getenv("SIGNUP_CODE","")
            if (secure and not invite) or (invite and not hmac.compare_digest(invite.encode(),data.invite.encode())):
                raise HTTPException(403,"Registration requires a valid invitation")
            if user:
                raise HTTPException(409,"Account unavailable")
            try:
                Settings(timezone=data.timezone,language="English",retain=False)
            except ValueError:
                raise HTTPException(422,"Invalid timezone")
            c.execute("insert into users(id,email,password,timezone) values(?,?,?,?)",(ident,email,hashed,data.timezone))
        elif not user or not hmac.compare_digest(hashed,user["password"]):
            raise HTTPException(401,"Check your email and password")
        c.execute("delete from sessions where expires<=?",(time.time(),))
        c.execute("insert into sessions values(?,?,?)",(digest(token),ident,time.time()+86400))
    res = JSONResponse({"ok":True})
    res.set_cookie("nb",token,httponly=True,secure=secure,samesite="strict",max_age=86400)
    return res


@api.delete("/session")
def logout(request: Request):
    with db(True) as c:
        c.execute("delete from sessions where hash=?",(digest(request.cookies.get("nb","")),))
    res = JSONResponse({})
    res.delete_cookie("nb")
    return res


@api.get("/home")
def home(u=Depends(owner)):
    with db() as c:
        return dict(engines=PROVIDERS,semantic=bool(os.getenv("EMBEDDING_MODEL") and os.getenv("OPENAI_API_KEY")),
            account=u,profile=one(c,"select email,timezone,language,retain from users where id=?",u),ai=AI,
            spaces=c.execute("select s.*, (select count(*) from notes where space=s.id and status='active') total from spaces s where owner=? order by created",(u,)).fetchall(),
            grants=c.execute("select id,space,scope,expires from grants where owner=? and expires>?",(u,time.time())).fetchall(),
            jobs=c.execute("select id,state,space,note,attempts,created from jobs where owner=? order by created desc limit 50",(u,)).fetchall())


@api.patch("/settings")
def settings(data: Settings,u=Depends(owner)):
    with db(True) as c:
        c.execute("update users set timezone=?,language=?,retain=? where id=?",(data.timezone,data.language,int(data.retain),u))


@api.post("/workspaces")
def create(data: Space,u=Depends(owner)):
    sid = uid()
    with db(True) as c:
        c.execute("insert into spaces values(?,?,?,?,?,?)",(sid,u,data.name,data.template,data.policy,now()))
    return {"id":sid}


@api.patch("/workspaces/{sid}")
def rename(sid:str,data:Space,u=Depends(owner)):
    with db(True) as c:
        space(c,u,sid)
        c.execute("update spaces set name=?,template=?,policy=? where id=?",(data.name,data.template,data.policy,sid))


@api.post("/ingestions")
def save(data:Import,u=Depends(owner)):
    with db(True) as c:
        return ingest(c,u,data)


@api.get("/search")
def find(q:str="",status:str="active",sid:str|None=None,u=Depends(owner)):
    with db() as c:
        return search(c,u,sid,q,status)


@api.get("/notes/{nid}")
def read(nid:str,u=Depends(owner)):
    with db() as c:
        return dict(note(c,u,nid),history=c.execute("select * from history where note=? order by version desc",(nid,)).fetchall())


@api.patch("/notes/{nid}")
def edit(nid:str,data:Edit,u=Depends(owner)):
    with db(True) as c:
        return update(c,u,nid,data)


@api.delete("/notes/{nid}")
def purge(nid:str,u=Depends(owner)):
    with db(True) as c:
        if note(c,u,nid)["status"]!="trash":
            raise HTTPException(409,"Move to trash first")
        c.execute("delete from notes where id=?",(nid,))


@api.delete("/notes/{nid}/source")
def forget(nid:str,u=Depends(owner)):
    with db(True) as c:
        c.execute("update notes set source=null where id=? and owner=?",(nid,u))


class Grant(Input):
    space:str
    scope:Literal["read","write","both"]


@api.post("/integrations")
def issue(data:Grant,u=Depends(owner)):
    token = secrets.token_urlsafe(36)
    with db(True) as c:
        space(c,u,data.space)
        c.execute("insert into grants values(?,?,?,?,?,?)",(digest(token),uid(),u,data.space,data.scope,time.time()+86400))
    return {"token":token}


@api.delete("/integrations/{gid}")
def revoke(gid:str,u=Depends(owner)):
    with db(True) as c:
        c.execute("delete from grants where owner=? and id=?",(u,gid))


@api.post("/jobs/{jid}/retry")
def retry(jid:str,u=Depends(owner)):
    with db(True) as c:
        if not c.execute("update jobs set state='queued' where owner=? and id=? and state='failed' and attempts<3",(u,jid)).rowcount:
            raise HTTPException(409,"Retry unavailable")


@api.delete("/jobs/{jid}")
def discard(jid:str,u=Depends(owner)):
    with db(True) as c:
        c.execute("delete from jobs where owner=? and id=? and state='failed'",(u,jid))


@api.get("/export")
def export(u=Depends(owner)):
    with db() as c:
        return dict(profile=one(c,"select email,language,timezone,retain from users where id=?",u),
            cards=c.execute("select * from cards where owner=?",(u,)).fetchall(),
            reviews=c.execute("select * from reviews where card in (select id from cards where owner=?)",(u,)).fetchall(),
            workspaces=c.execute("select * from spaces where owner=?",(u,)).fetchall(),
            notes=c.execute("select * from notes where owner=?",(u,)).fetchall(),
            revisions=c.execute("select * from history where note in (select id from notes where owner=?)",(u,)).fetchall(),
            jobs=c.execute("select * from jobs where owner=?",(u,)).fetchall())


class Confirmation(Input):
    password:str = Field(max_length=256)


@api.post("/account/delete")
def delete(data:Confirmation,u=Depends(owner)):
    with db(True) as c:
        if not hmac.compare_digest(password(data.password,u),one(c,"select password from users where id=?",u)["password"]):
            raise HTTPException(403,"Incorrect password")
        c.execute("delete from users where id=?",(u,))


@app.get("/healthz")
def health():
    with db() as c:
        one(c,"select version from versions where version=2")
    if app.state.worker.done():
        raise HTTPException(503,"Worker offline")
    return {"status":"ready"}


api.include_router(study.routes(owner))
app.include_router(oauth.routes(owner))
app.include_router(api)
app.mount("/mcp",mcp.streamable_http_app())
app.mount("/",StaticFiles(directory="web",html=True))
