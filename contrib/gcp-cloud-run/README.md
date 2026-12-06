# Wishsmith Studio — One-Command Google Cloud Run Deployment (`$300` GCP Credits)

Deploy the unified **3D Wishsmith Studio + Live DoubtKitGuard API** globally on Google Cloud Run in one command (scales to zero when idle — pennies/month on GCP free credits):

```bash
# Run from the repository root (`wishsmith-doubt-kit/`)
cp contrib/gcp-cloud-run/Dockerfile ./Dockerfile
gcloud run deploy wishsmith-studio \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --memory 512Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 5 \
  --set-env-vars "WISHSMITH_STUDIO_MODEL=wishsmith-gamecoder:14b"
```

### Optional: Connect a Live GPU Ollama / vLLM Inference Endpoint
Point `WISHSMITH_OLLAMA_URL` to a Cloud Run GPU (`L4`) or GCE GPU instance serving `wishsmith-gamecoder:14b` or `wishsmith-gamecoder:3b`:

```bash
gcloud run services update wishsmith-studio \
  --region us-central1 \
  --set-env-vars "WISHSMITH_OLLAMA_URL=https://YOUR-GPU-ENDPOINT,WISHSMITH_STUDIO_MODEL=wishsmith-gamecoder:14b"
```

Without a GPU endpoint configured, Wishsmith Studio automatically runs 100% offline with its built-in 3D interactive sandbox, 6 playable genres, deterministic spatial builder, and automatic pre-edit backup snapshots.
