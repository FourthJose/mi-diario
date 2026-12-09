#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="$(gcloud config get-value project 2>/dev/null | tr -d '\r\n')"
if [ -z "$PROJECT_ID" ]; then
  echo "Error: No hay un proyecto activo en gcloud. Ejecuta: gcloud config set project TU_PROJECT_ID"
  exit 1
fi

echo "Proyecto activo: $PROJECT_ID"
echo "Limpiando versiÃ³n anterior en Artifact Registry y fuentes previas en Cloud Storage..."

gcloud artifacts docker images delete \
  "us-central1-docker.pkg.dev/${PROJECT_ID}/cloud-run-source-deploy/tectonic-pdf" \
  --delete-tags --quiet || true

gcloud storage rm --recursive \
  "gs://run-sources-${PROJECT_ID}-us-central1/services/tectonic-pdf/**" || true

echo "Desplegando tectonic-pdf en Cloud Run (us-central1)..."
gcloud run deploy tectonic-pdf \
  --source . \
  --region us-central1 \
  --memory 512Mi \
  --allow-unauthenticated
