# Deployment Guide - Single Container Architecture

## Overview

The Field Fix Portal now runs as a **single unified container** that serves both the frontend and backend API. This simplifies deployment, reduces complexity, and makes the application easier to manage.

## Architecture

### Single Container Design

```
┌─────────────────────────────────────────────────────┐
│           Docker Container (Port 3001)              │
│                                                     │
│  ┌───────────────────────────────────────────────┐ │
│  │         Node.js Express Server                │ │
│  │                                               │ │
│  │  Frontend (Static)        Backend (API)      │ │
│  │  ├── /index.html         ├── GET  /api/health│ │
│  │  ├── /assets/*           ├── GET  /api/master│ │
│  │  └── /* (SPA routes)     └── POST /api/field │ │
│  │                                               │ │
│  │  Served from: /app/dist                      │ │
│  └───────────────────────────────────────────────┘ │
│                                                     │
│  Database Migrations: Automatic on startup          │
└─────────────────────────────────────────────────────┘
```

## Development vs Production

### Development Mode (`npm run dev`)

- **Frontend**: Vite dev server on port 5173
- **Backend**: Express server on port 3001
- **Runs**: Two separate processes (concurrently)
- **Hot Reload**: Yes (for both frontend and backend)

### Production Mode (Docker)

- **Frontend + Backend**: Single Express server on port 3001
- **Frontend**: Pre-built static files served by Express
- **Backend**: API routes handled by Express
- **Runs**: Single process
- **Hot Reload**: No (production build)

## Deployment Options

### 1. Docker Compose (Recommended for Testing)

```bash
# Update .env with database credentials
docker-compose up --build
```

Access at: http://localhost:3001

### 2. Kubernetes (Recommended for Production)

```bash
# 1. Update ConfigMap with your settings
kubectl apply -f kubernetes/configMaps/configMaps.yaml

# 2. Create secret with database credentials
kubectl create secret generic field-fix-portal-secrets \
  --from-literal=PG_HOST=your-host \
  --from-literal=PG_USER=your-user \
  --from-literal=PG_PASSWORD=your-password \
  -n field-fix-portal

# 3. Deploy the application
kubectl apply -k kubernetes/

# 4. Check status
kubectl get pods -n field-fix-portal
kubectl logs -f deployment/field-fix-portal-app -n field-fix-portal
```

### 3. Azure Container Instances

```bash
az container create \
  --resource-group your-rg \
  --name field-fix-portal \
  --image cubappsacr.azurecr.io/field-fix-portal:latest \
  --ports 3001 \
  --environment-variables \
    NODE_ENV=production \
    PG_HOST=your-host \
    PG_PORT=5432 \
    PG_DATABASE=postgres \
    PG_USER=your-user \
  --secure-environment-variables \
    PG_PASSWORD=your-password
```

## Environment Configuration

### Required Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `PG_HOST` | PostgreSQL host | `db.example.supabase.co` |
| `PG_USER` | Database user | `postgres` |
| `PG_PASSWORD` | Database password | `your-secure-password` |

### Optional Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `NODE_ENV` | `production` | Node environment |
| `PORT` | `3001` | Server port |
| `PG_PORT` | `5432` | Database port |
| `PG_DATABASE` | `postgres` | Database name |

## Port Configuration

### Development
- Frontend: `5173` (Vite)
- Backend: `3001` (Express)

### Production
- Unified: `3001` (Express serves both)

### Kubernetes
- Container: `3001`
- Service: `80` → `3001`
- LoadBalancer: External IP on port `80`

## Health Checks

The application includes health check endpoints for monitoring:

```bash
# Basic health check
curl http://localhost:3001/api/health

# Response
{
  "status": "ok",
  "timestamp": "2026-01-16T12:00:00.000Z",
  "database": "connected"
}
```

**Kubernetes probes:**
- **Liveness**: Checks if container is running
- **Readiness**: Checks if app can serve traffic
- Both use `/api/health` endpoint

## Database Migrations

Migrations run automatically on container startup:

1. Container starts
2. Connects to PostgreSQL
3. Runs all `*.sql` files in `/app/migrations/`
4. Starts Express server

**Migration files:**
- `001_create_field_fix_schema.sql` - Creates tables
- `002_insert_sample_data.sql` - Adds sample data

**Note:** Migrations are idempotent (safe to run multiple times)

## Scaling Considerations

### Horizontal Scaling

The application is **stateless** and can be scaled horizontally:

```bash
# Kubernetes
kubectl scale statefulset field-fix-portal-app --replicas=3 -n field-fix-portal
```

### Database Connection Pooling

PostgreSQL connection pool is configured in `server/db.js`:
- Default pool size: 10 connections
- Automatic reconnection on failures

## Troubleshooting

### Container fails to start

**Check logs:**
```bash
docker logs field-fix-portal
# or
kubectl logs -f deployment/field-fix-portal-app -n field-fix-portal
```

**Common causes:**
1. Database credentials incorrect
2. Database unreachable
3. Port 3001 already in use

### Frontend not loading

**Verify static files exist:**
```bash
docker exec field-fix-portal ls -la /app/dist
```

**Should see:**
- `index.html`
- `assets/` directory with JS and CSS files

### Database connection fails

**Test from container:**
```bash
docker exec -it field-fix-portal sh
psql -h $PG_HOST -U $PG_USER -d $PG_DATABASE -c "SELECT version();"
```

### API returns 404

**Check routes:**
- API routes: `/api/*`
- Frontend routes: `/*` (fallback to index.html)

**Verify:**
```bash
curl http://localhost:3001/api/health
curl http://localhost:3001/
```

## Security Best Practices

1. **Never commit `.env` with real credentials**
2. **Use Kubernetes secrets** for sensitive data
3. **Enable HTTPS** in production (use ingress controller)
4. **Restrict database access** to application IPs only
5. **Regular security updates** of base images

## Monitoring

### Recommended Metrics

- Container CPU/Memory usage
- Database connection pool status
- API response times
- Error rates

### Log Aggregation

Logs are written to stdout/stderr and can be collected by:
- Docker logs
- Kubernetes logging (Fluentd, Loki)
- Azure Log Analytics
- CloudWatch (AWS)

## CI/CD Pipeline

Example GitHub Actions workflow:

```yaml
name: Build and Deploy

on:
  push:
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2

      - name: Build Docker image
        run: docker build -t field-fix-portal:${{ github.sha }} .

      - name: Push to registry
        run: |
          docker tag field-fix-portal:${{ github.sha }} cubappsacr.azurecr.io/field-fix-portal:latest
          docker push cubappsacr.azurecr.io/field-fix-portal:latest

      - name: Deploy to Kubernetes
        run: |
          kubectl set image statefulset/field-fix-portal-app \
            field-fix-portal=cubappsacr.azurecr.io/field-fix-portal:${{ github.sha }} \
            -n field-fix-portal
```

## Rollback Procedure

If deployment fails:

```bash
# Kubernetes
kubectl rollout undo statefulset/field-fix-portal-app -n field-fix-portal

# Docker Compose
docker-compose down
docker-compose up -d --build --force-recreate
```
