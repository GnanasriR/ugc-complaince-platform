# Dockerfile for Python Flask AI & ML Service Engine (distilbert_ugc_ner_v4 + XGBoost)
FROM python:3.10-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Run model setup script to verify distilbert_ugc_ner_v4 config
RUN python setup_model.py

ENV PORT=5000
EXPOSE 5000 8000

CMD ["python", "app.py"]
