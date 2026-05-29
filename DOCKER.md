# Docker Deployment Guide

This application runs both frontend and backend in a **single Docker container** for simplified deployment.

## Architecture

```
┌─────────────────────────────────────┐
│     Docker Container (Port 3001)    │
│                                     │
│  ┌──────────────────────────────┐  │
│  │    Node.js Express Server    │  │
│  │                              │  │
│  │  ┌────────────────────────┐  │  │
│  │  │  Static Frontend       │  │  │
│  │  │  (Built React App)     │  │  │
│  │  └────────────────────────┘  │  │
│  │                              │  │
│  │  ┌────────────────────────┐  │  │
│  │  │  Backend API           │  │  │
│  │  │  /api/*                │  │  │
│  │  └────────────────────────┘  │  │
│  └──────────────────────────────┘  │
└─────────────────────────────────────┘
```

## Prerequisites

- Docker installed on your system
- Docker Compose (optional, but recommended)
- PostgreSQL database accessible from container

## Building the Image

### Local Build

```bash
docker build -t field-fix-portal:latest .
```

### Build for Azure Container Registry

```bash
docker build -t cubappsacr.azurecr.io/field-fix-portal:latest .
docker push cubappsacr.azurecr.io/field-fix-portal:latest
```

## Running with Docker Compose

### 1. Configure Environment Variables

Update `.env` file with your database credentials:

```env
PG_HOST=your-database-host
PG_PORT=5432
PG_DATABASE=postgres
PG_USER=your-database-user
PG_PASSWORD=your-database-password
```

### 2. Start the Container

```bash
docker-compose up -d
```

### 3. Access the Application

- Application: http://localhost:3001
- Health Check: http://localhost:3001/api/health

### 4. View Logs

```bash
docker-compose logs -f
```

### 5. Stop the Container

```bash
docker-compose down
```

## Running with Docker Run

```bash
docker run -d \
  --name field-fix-portal \
  -p 3001:3001 \
  -e NODE_ENV=production \
  -e PG_HOST=your-database-host \
  -e PG_PORT=5432 \
  -e PG_DATABASE=postgres \
  -e PG_USER=your-database-user \
  -e PG_PASSWORD=your-database-password \
  field-fix-portal:latest
```

## Container Startup Process

When the container starts, it automatically:

1. Connects to PostgreSQL database
2. Runs all SQL migrations from `/app/migrations/`
3. Starts Express server on port 3001
4. Serves frontend static files for all non-API routes
5. Handles API requests at `/api/*` endpoints

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `NODE_ENV` | No | `production` | Node environment |
| `PORT` | No | `3001` | Server port |
| `PG_HOST` | Yes | - | PostgreSQL host |
| `PG_PORT` | No | `5432` | PostgreSQL port |
| `PG_DATABASE` | No | `postgres` | Database name |
| `PG_USER` | Yes | - | Database user |
| `PG_PASSWORD` | Yes | - | Database password |

## Health Checks

The container includes health check endpoints:

```bash
curl http://localhost:3001/api/health
```

Response:
```json
{
  "status": "ok",
  "timestamp": "2026-01-16T12:00:00.000Z",
  "database": "connected"
}
```

## Docker Image Details

- **Base Image**: Node 20 Alpine
- **Exposed Port**: 3001
- **Services**: Express server (frontend + API)
- **Image Size**: Optimized with multi-stage builds

## Troubleshooting

### Container won't start

Check logs:
```bash
docker-compose logs
```

Common issues:
- Database credentials incorrect
- Database not accessible from container
- Port 3001 already in use

### Database connection fails

Verify environment variables:
```bash
docker exec field-fix-portal env | grep PG_
```

Test database connectivity from container:
```bash
docker exec -it field-fix-portal sh
psql -h $PG_HOST -U $PG_USER -d $PG_DATABASE -c "SELECT NOW();"
```

### Frontend not loading

1. Check if build artifacts exist:
```bash
docker exec field-fix-portal ls -la /app/dist
```

2. Verify server is serving static files:
```bash
curl http://localhost:3001/
```

Should return HTML content.

## Kubernetes Deployment

See `kubernetes/` directory for Kubernetes manifests.

Quick deploy:
```bash
kubectl apply -k kubernetes/
```
