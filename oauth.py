"""MCP public clients, pinned callbacks and one-use PKCE codes."""
import base64
import hashlib
import hmac
import os
import re
import secrets
import time
from urllib.parse import urlencode, urlsplit
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from store import ORIGIN, uid, db, digest, space, Input

RESOURCE = ORIGIN+"/mcp/"
SCOPES = ["notes:read","notes:write"]
CALLBACKS = {v.strip() for v in os.getenv("OAUTH_REDIRECTS","").split(",") if v.strip()}


def valid(uri):
    parts = urlsplit(uri)
    return (uri in CALLBACKS and parts.scheme=="https" and parts.hostname
            and not parts.fragment and not parts.username and not parts.password and not parts.query)


class Registration(BaseModel):
    redirect_uris: list[str] = Field(min_length=1,max_length=1)
    token_endpoint_auth_method: str = "none"


class Consent(Input):
    client_id: str
    redirect_uri: str
    scope: str = "notes:read"
    code_challenge: str = Field(pattern=r"^[a-zA-Z0-9_-]{43}$")
    code_challenge_method: str = Field(pattern="^S256$")
    response_type: str = Field(pattern="^code$")
    resource: str
    state: str = Field(max_length=2048,default="")
    space: str


def challenge(verifier):
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")


def routes(owner):
    router = APIRouter()

    @router.get("/.well-known/oauth-protected-resource")
    @router.get("/.well-known/oauth-protected-resource/mcp/")
    def resource():
        return dict(resource=RESOURCE,authorization_servers=[ORIGIN],scopes_supported=SCOPES,
                    bearer_methods_supported=["header"])

    @router.get("/.well-known/oauth-authorization-server")
    def metadata():
        return dict(issuer=ORIGIN,authorization_endpoint=ORIGIN+"/oauth/authorize",
                    token_endpoint=ORIGIN+"/oauth/token",registration_endpoint=ORIGIN+"/oauth/register",
                    response_types_supported=["code"],grant_types_supported=["authorization_code"],
                    code_challenge_methods_supported=["S256"],scopes_supported=SCOPES,
                    token_endpoint_auth_methods_supported=["none"])

    @router.post("/oauth/register",status_code=201)
    def register(data:Registration):
        redirect = data.redirect_uris[0]
        if not valid(redirect) or data.token_endpoint_auth_method!="none":
            return JSONResponse({"error":"invalid_client_metadata"},400)
        with db(True) as c:
            c.execute("insert into oauth_clients values(?,?) on conflict(redirect) do nothing",
                      (uid(),redirect))
            cid = c.execute("select id from oauth_clients where redirect=?",(redirect,)).fetchone()["id"]
        return dict(client_id=cid,redirect_uris=[redirect],token_endpoint_auth_method="none",
                    grant_types=["authorization_code"],response_types=["code"])

    @router.get("/oauth/authorize")
    def authorize(request:Request):
        # Fragment keeps the request out of subsequent app requests and referrers.
        return RedirectResponse("/#authorize?"+urlencode(dict(request.query_params)),303)

    @router.post("/api/v1/consent")
    def consent(data:Consent,u=Depends(owner)):
        wanted = set(data.scope.split())
        if (not wanted or not wanted.issubset(SCOPES) or data.resource!=RESOURCE
                or not valid(data.redirect_uri)):
            raise HTTPException(400,"Unknown callback, resource or permissions")
        code = secrets.token_urlsafe(36)
        with db(True) as c:
            space(c,u,data.space)
            if not c.execute("select id from oauth_clients where id=? and redirect=?",
                             (data.client_id,data.redirect_uri)).fetchone():
                raise HTTPException(400,"Unregistered client")
            c.execute("delete from oauth_codes where expires<?",(time.time(),))
            c.execute("insert into oauth_codes values(?,?,?,?,?,?,?)",
                      (digest(code),data.client_id,u,data.space," ".join(sorted(wanted)),
                       data.code_challenge,time.time()+120))
        return {"redirect":data.redirect_uri+"?"+urlencode({"code":code,"state":data.state})}

    @router.post("/oauth/token")
    async def exchange(request:Request):
        invalid = JSONResponse({"error":"invalid_grant"},400)
        if not request.headers.get("content-type","").startswith("application/x-www-form-urlencoded"):
            return invalid
        form = await request.form()
        verifier = form.get("code_verifier","")
        uri = form.get("redirect_uri","")
        if (form.get("grant_type")!="authorization_code" or not valid(uri)
                or form.get("resource")!=RESOURCE or not re.fullmatch(r"[a-zA-Z0-9._~-]{43,128}",verifier)):
            return invalid
        token = secrets.token_urlsafe(36)
        with db(True) as c:
            key = digest(form.get("code",""))
            r = c.execute("""select a.* from oauth_codes a join oauth_clients b on a.client=b.id
                          where a.hash=? and a.client=? and b.redirect=? and a.expires>?""",
                          (key,form.get("client_id",""),uri,time.time())).fetchone()
            if not r or not hmac.compare_digest(challenge(verifier),r["challenge"]):
                return invalid
            c.execute("delete from oauth_codes where hash=?",(key,))
            scope = {"notes:read":"read","notes:write":"write"}.get(r["scope"],"both")
            c.execute("insert into grants values(?,?,?,?,?,?)",
                      (digest(token),uid(),r["owner"],r["space"],scope,time.time()+3600))
        return dict(access_token=token,token_type="Bearer",scope=r["scope"],expires_in=3600)

    return router
