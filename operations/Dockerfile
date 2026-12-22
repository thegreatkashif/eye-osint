FROM node:24-bookworm-slim AS build
WORKDIR /web
COPY web/package*.json ./
RUN npm ci --no-fund --no-audit
COPY web/ .
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv
ENV PYTHONDONTWRITEBYTECODE=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && mkdir /data && chown 10001:10001 /data
COPY server/ server/
COPY demo/ demo/
COPY --from=build /web/dist web/dist
USER 10001:10001
ENV EYE_DB=/data/history.sqlite
EXPOSE 8765
CMD ["python","-m","uvicorn","server.main:app","--host","0.0.0.0","--port","8765","--no-access-log"]
