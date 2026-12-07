FROM python:3.12-slim
RUN pip install --no-cache-dir aiohttp==3.11.18
WORKDIR /app
COPY server.py /app/server.py
COPY static /app/static
RUN useradd -u 1000 -m notes && mkdir -p /data && chown notes /data
USER notes
ENV DATA_DIR=/data PORT=8080
CMD ["python3", "-u", "/app/server.py"]
