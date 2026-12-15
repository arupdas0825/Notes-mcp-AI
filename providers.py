"""Explicit per-request model selection. Never fail over to another provider."""
import asyncio
import json
import os
import httpx

ENDPOINTS = {
    "OPENAI": "https://api.openai.com/v1/chat/completions",
    "GEMINI": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    "ANTHROPIC": "https://api.anthropic.com/v1/messages",
}


async def post(url, headers, payload):
    async with httpx.AsyncClient(timeout=60) as client:
        for attempt in range(2):
            r = await client.post(url, json=payload, headers=headers)
            if r.status_code != 429 and r.status_code < 500:
                break
            if not attempt:
                await asyncio.sleep(3)
        r.raise_for_status()
        return r.json()


async def complete(engine, system, data, schema=None):
    key = os.environ[engine+"_API_KEY"]
    model = os.environ[engine+"_MODEL"]
    messages = [{"role":"user","content":json.dumps(data, ensure_ascii=False)}]
    payload = dict(model=model, messages=messages)
    if engine == "ANTHROPIC":
        headers = {"x-api-key":key,"anthropic-version":"2023-06-01"}
        payload.update(system=system, max_tokens=3200)
        if schema:
            payload["output_config"] = {"format":{"type":"json_schema","schema":schema}}
    else:
        headers = {"Authorization":"Bearer "+key}
        messages.insert(0, {"role":"system","content":system})
        payload["max_completion_tokens" if engine=="OPENAI" else "max_tokens"] = 3200
        if schema:
            payload["response_format"] = {"type":"json_schema","json_schema":{
                "name":"notes_v1","strict":True,"schema":schema}}
    result = await post(ENDPOINTS[engine],headers,payload)
    if engine == "ANTHROPIC":
        return "".join(x["text"] for x in result["content"] if x["type"]=="text")
    return result["choices"][0]["message"]["content"]


async def embeddings(texts):
    result = await post("https://api.openai.com/v1/embeddings",
        {"Authorization":"Bearer "+os.environ["OPENAI_API_KEY"]},
        {"model":os.environ["EMBEDDING_MODEL"],"input":texts})
    rows = sorted(result["data"], key=lambda row:row["index"])
    if len(rows)!=len(texts):
        raise ValueError("Missing vectors")
    return [row["embedding"] for row in rows]
