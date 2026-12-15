"""Integration coverage on a temporary SQLite DB or isolated CI Postgres."""
import io
import os
import sys
import secrets
import tempfile
from pathlib import Path
from unittest.mock import patch, AsyncMock

from docx import Document
from fastapi.testclient import TestClient

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
folder = tempfile.TemporaryDirectory()
# Never touch a developer's configured production database.
os.environ.pop("DATABASE_URL",None)
os.environ.update(DATABASE=os.environ.get("TEST_POSTGRES") or folder.name+"/app.sqlite",
                  APP_ORIGIN="http://127.0.0.1:8127",OAUTH_REDIRECTS="https://example.org/callback",
                  SIGNUP_CODE="",OPENAI_API_KEY="fixture",OPENAI_MODEL="fixture",
                  EMBEDDING_MODEL="fixture",GEMINI_API_KEY="fixture",GEMINI_MODEL="fixture",
                  ANTHROPIC_API_KEY="fixture",ANTHROPIC_MODEL="fixture")
import main
import oauth
import store
import processing
import asyncio


async def models():
    for engine in store.PROVIDERS:
        text='{"items":[{"heading":"Vocabulary","text":"Hallo","evidence":"Hallo"}]}'
        answer={"content":[{"type":"text","text":text}]} if engine=="ANTHROPIC" else {
            "choices":[{"message":{"content":text}}]}
        with patch("providers.post",AsyncMock(return_value=answer)) as request:
            body,model = await processing.generate(store.Import(space="s",title="Test",body="Hallo",
                ai=True,template="Language",engine=engine),"English")
            assert "Hallo" in body and engine in model
            assert request.await_count==1
            assert request.await_args.args[2]["model"]=="fixture"


def run(t):
    def post(path,data,status=200):
        r=t.post("/api/v1/"+path,json=data)
        assert r.status_code==status,(r.status_code,r.text)
        return r.json()

    def register():
        post("auth",dict(email=secrets.token_hex(8)+"@example.org",
                         password=secrets.token_hex(20),signup=True))
        return post("workspaces",dict(name="Study",template="Language"))["id"]

    assert t.get("/healthz").status_code==200
    sid=register()
    session=dict(space=sid,title="Speaking",body="Hallo")
    result=post("practice",session)
    session.update(id=result["id"],version=1,body="Hallo\nGuten Tag")
    post("practice",session)
    post("practice",session,409)
    nid=result["note"]
    doc=Document(io.BytesIO(t.get("/api/v1/notes/"+nid+"/docx").content))
    assert doc.paragraphs[-1].text=="Guten Tag"
    card=dict(space=sid,category="Grammar",front="ich bin lernen",back="ich lerne",note=nid)
    kid=post("cards",card)["id"]
    grade=dict(grade="again",version=1)
    post("cards/"+kid+"/review",grade)
    post("cards/"+kid+"/review",grade,409)
    post("cards/"+kid+"/review",dict(grade="good",version=2))
    report=t.get("/api/v1/study/"+sid).json()
    assert report["due"]==0 and report["reviewed"]==2 and report["focus"][0]["misses"]==1
    assert report["streak"]==1 and report["lessons"]==1
    uri="https://example.org/callback"
    assert t.post("/oauth/register",json={"redirect_uris":[uri+"/other"]}).status_code==400
    client=t.post("/oauth/register",json={"redirect_uris":[uri]}).json()["client_id"]
    verifier=secrets.token_urlsafe(56)
    params=dict(client_id=client,redirect_uri=uri,resource=oauth.RESOURCE)
    grant=dict(**params,space=sid,scope="notes:read",state="abc",response_type="code",
               code_challenge_method="S256",code_challenge=oauth.challenge(verifier))
    post("consent",dict(grant,resource="https://example.org/"),400)
    link=post("consent",grant)["redirect"]
    code=link.split("code=")[1].split("&")[0]
    token=dict(**params,code=code,code_verifier=verifier,grant_type="authorization_code")
    assert t.post("/oauth/token",data=dict(token,code_verifier="x"*55)).status_code==400
    assert t.post("/oauth/token",data=token).json()["scope"]=="notes:read"
    assert t.post("/oauth/token",data=token).status_code==400
    ask=dict(space=sid,engine="GEMINI",text="Greetings")
    with patch("study.embeddings",AsyncMock(return_value=[[1,0],[1,0]])),patch(
            "study.complete",AsyncMock(return_value="Hallo [1]")):
        assert post("semantic",ask)["matches"][0]["id"]==nid
        assert post("tutor",ask)["reply"]=="Hallo [1]"
    other=register()
    post("cards",dict(card,space=other),404)
    post("cards/"+kid+"/review",grade,404)
    post("practice",session,404)
    post("semantic",ask,404)
    post("consent",grant,404)
    assert t.get("/api/v1/notes/"+nid+"/docx").status_code==404
    assert not t.get("/api/v1/export").json()["reviews"]


asyncio.run(models())
with TestClient(main.app,base_url=store.ORIGIN,headers={"x-notebridge":"1"}) as t:
    store.migrate()
    run(t)
print("Study, provider fixtures, OAuth, isolation, practice, retrieval and DOCX passed")
