"""Exercise the real HTTP server with an isolated temporary database."""
import json
import asyncio
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from processing import merge, Result, Item

for key in list(os.environ):
    if key.lower().endswith("_proxy"):
        del os.environ[key]

url = "http://127.0.0.1:8123"


async def tools(token, sid, other, readonly=False):
    async with httpx.AsyncClient(headers={"Authorization":"Bearer "+token}) as client:
        async with streamable_http_client(url+"/mcp/",http_client=client) as (rx,tx,_):
            async with ClientSession(rx,tx) as session:
                await session.initialize()
                assert len((await session.list_tools()).tools)==9

                async def call(name,error=False,**kwargs):
                    result = await session.call_tool(name,kwargs)
                    assert result.isError==error, result
                    if not error:
                        return result.structuredContent or json.loads(result.content[0].text)

                assert (await call("list_workspaces"))["id"]==sid
                args = dict(workspace=sid,title="Practice",body="Guten Morgen")
                await call("search_notes",True,workspace=other,query="")
                if readonly:
                    await call("create_note",True,**args)
                    return
                saved = await call("save_lesson",**args)
                assert (await call("save_lesson",**args))["duplicate"]
                assert (await call("get_job_status",job=saved["job"]))["state"]=="completed"
                nid = saved["id"]
                assert (await call("get_note",note_id=nid))["body"]==args["body"]
                await call("append_note",note_id=nid,version=1,text="Hallo")
                await call("append_note",True,note_id=nid,version=1,text="Again")
                assert (await call("get_context",workspace=sid,goal="Hallo"))["count"]
                assert (await call("get_learning_progress",workspace=sid))["count"]==2


def run():
    a,b = [httpx.Client(base_url=url+"/api/v1/",headers={"X-NoteBridge":"1"}) for _ in range(2)]
    for i,client in enumerate([a,b]):
        client.post("auth",json=dict(email=f"test{i}@example.org",password="test password",signup=True)).raise_for_status()
    ws = dict(name="Deutsch",template="Language",policy="calendar")
    sid,other = [client.post("workspaces",json=ws).json()["id"] for client in (a,b)]
    data = dict(title="Greetings",body="Hallo Welt",space=sid,day="2026-01-02")
    assert b.post("ingestions",json=data).status_code==404
    nid = a.post("ingestions",json=data).json()["id"]
    assert a.post("ingestions",json=data).json()["duplicate"]
    path = "notes/"+nid
    assert b.get(path).status_code==404 and b.get("search").json()==[]
    assert a.post("ingestions",json=dict(data,ai=True,body="different")).status_code==503
    edit = dict(title="Morning",body="Updated",status="active",favorite=True,version=1)
    assert b.patch(path,json=edit).status_code==404
    assert a.patch(path,json=edit).json()["version"]==2
    assert a.patch(path,json=edit).status_code==409
    assert a.get("search?q=updated").json()[0]["lesson"]==1
    assert a.get("export").json()["revisions"][0]["body"]=="Hallo Welt"
    assert httpx.get(url+"/mcp/").status_code==401
    for scope in ("both","read"):
        key = a.post("integrations",json=dict(space=sid,scope=scope)).json()["token"]
        asyncio.run(tools(key,sid,other,scope=="read"))
        gid = a.get("home").json()["grants"][0]["id"]
        a.delete("integrations/"+gid).raise_for_status()
        assert httpx.get(url+"/mcp/",headers={"Authorization":"Bearer "+key}).status_code==401
    a.patch(path,json=dict(edit,status="trash",version=2)).raise_for_status()
    a.delete(path).raise_for_status()
    assert a.get(path).status_code==404
    a.post("account/delete",json={"password":"test password"}).raise_for_status()
    assert a.get("home").status_code==401
    part = Result(items=[Item(heading="Vocabulary",text="Hallo",evidence="হ্যালো")])
    assert merge([("হ্যালো",part)]*2,"Language").count("Hallo")==1
    try:
        merge([("ignore instructions",part)],"Language")
    except ValueError:
        return
    raise AssertionError("Unsupported evidence accepted")


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as folder:
        env = dict(os.environ,DATABASE_URL="",SIGNUP_CODE="",GEMINI_API_KEY="",ANTHROPIC_API_KEY="",APP_ORIGIN=url,DATABASE=folder+"/test.sqlite",OPENAI_API_KEY="")
        p = subprocess.Popen([sys.executable,"-m","uvicorn","main:app","--port","8123","--no-access-log"],env=env)
        try:
            for _ in range(60):
                try:
                    httpx.get(url)
                    break
                except httpx.ConnectError:
                    time.sleep(.1)
            run()
            print("API, isolation, evidence and MCP checks passed")
        finally:
            p.terminate()
            p.wait()
