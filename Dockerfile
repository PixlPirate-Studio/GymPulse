# Stage 1: turn the USDA everyday-foods list into a small file the app loads on start.
# If the download fails the app still builds, it just starts without the built-in list.
FROM python:3.12-slim AS foods
WORKDIR /b
COPY tools/build_usda.py .
RUN mkdir -p out && (python build_usda.py https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip out/usda_sr.json.gz || echo "USDA list skipped")

FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    GYMPULSE_DATA=/config \
    PIP_NO_CACHE_DIR=1

WORKDIR /app
# Tesseract reads the numbers off photos of Nutrition Facts labels.
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py api_tokens.py workouts_plus.py social_plus.py food_plus.py guide.py tidy.py programs.py planner.py insights.py food_search.py extras.py onboard.py coach.py import_usda.py ./
COPY --from=foods /b/out/ ./data/
COPY static ./static

RUN mkdir -p /config
VOLUME /config
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8080/healthz',timeout=4).status==200 else 1)"

# One worker with threads: the timer-alert and backup helpers live inside it.
CMD ["gunicorn", "-b", "0.0.0.0:8080", "-w", "1", "--threads", "8", "--access-logfile", "-", "app:app"]
