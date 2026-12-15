FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATABASE=/data/notes.sqlite
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -u 10001 -m journal && mkdir /data && chown journal /data
COPY *.py ./
COPY web/ ./web/
USER journal
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=8s CMD python -c "import os,urllib.request;print(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:'+os.getenv('PORT','8000')+'/healthz',headers={'Host':os.getenv('APP_ORIGIN','http://127.0.0.1:8000').split('//')[1].rstrip('/')})).status)"
CMD ["sh","-c","exec python -m uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log"]
