FROM node:22.22.0-bookworm AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit
COPY backend backend
COPY build.js .
COPY experiments experiments
COPY frontend frontend
COPY reports reports
RUN python3 backend/assets.py && npm run build
# Copy only current runtime assets. Keep developer output outside the runtime image.
RUN python3 -B -m backend.delivery stage dist /app/ready

FROM python:3.12-slim
WORKDIR /app
COPY --from=build /app/ready/ ./
COPY backend/serve.py backend/delivery.py backend/
USER 65534:65534
EXPOSE 8765
HEALTHCHECK --start-period=30s --timeout=4s CMD ["python", "-c", "import http.client,sys; c=http.client.HTTPConnection('127.0.0.1',8765,timeout=2); c.request('GET','/healthz'); sys.exit(c.getresponse().status != 200)"]
CMD ["python","-B","-m","backend.delivery","serve"]
