"""No external calls. Check real queue state transitions against a temporary DB."""
import asyncio
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import store
import processing


async def wait_for(state):
    async with asyncio.timeout(6):
        while True:
            with store.db() as c:
                row=store.one(c,"select * from jobs")
                if row["state"]==state:
                    return row
            await asyncio.sleep(.1)


async def test():
    store.migrate()
    with store.db(True) as c:
        c.execute("insert into users values('u','me','unused','UTC','English',0)")
        c.execute("insert into spaces values('s','u','Study','Language','session','2026')")
        data=store.Import(space="s",body="Hallo",title="Greetings",ai=True)
        job=store.ingest(c,"u",data)
        assert job==store.ingest(c,"u",data)
    model=AsyncMock(side_effect=[ValueError("invalid response"),("## Vocabulary\nHallo","fixture")])
    with patch.object(processing,"generate",model):
        task=asyncio.create_task(processing.worker())
        try:
            failed=await wait_for("failed")
            assert failed["payload"] and failed["note"] is None
            with store.db(True) as c:
                c.execute("update jobs set state='queued'")
            done=await wait_for("completed")
            assert done["attempts"]==2 and done["payload"] is None
            with store.db(True) as c:
                assert store.note(c,"u",done["note"])["source"] is None
                assert store.ingest(c,"u",data)["duplicate"]
                for day,body in [("2024-01-01","A"),("2024-01-01","B")]:
                    store.ingest(c,"u",store.Import(space="s",title=body,body=body,day=day))
                assert [n["lesson"] for n in store.timeline(c,"u")]==[3,2,1]
                c.execute("update spaces set policy='calendar'")
                assert [n["lesson"] for n in store.timeline(c,"u")]==[2,1,1]
        finally:
            task.cancel()
            await asyncio.gather(task,return_exceptions=True)


with tempfile.TemporaryDirectory() as folder:
    store.DB=os.path.join(folder,"test.sqlite")
    store.AI=True
    asyncio.run(test())
    print("Queue recovery, transcript removal and day numbering passed")
