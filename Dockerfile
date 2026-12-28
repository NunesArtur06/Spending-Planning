# Imagem do app para o deploy (Fly.io). Backend FastAPI servindo também o site (pasta web).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt

COPY backend/ backend/
COPY web/ web/

# Banco, arquivos enviados e backups ficam no volume montado em /data (sobrevive aos deploys).
ENV DATABASE_URL=sqlite:////data/finance.db \
    FILES_DIR=/data/arquivos \
    BACKUP_DIR=/data/backups \
    WEB_DIR=/app/web \
    SECURE_COOKIES=true

WORKDIR /app/backend
EXPOSE 8080
# As migrações do banco rodam sozinhas quando o app inicia.
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080", "--proxy-headers", "--forwarded-allow-ips", "*"]
