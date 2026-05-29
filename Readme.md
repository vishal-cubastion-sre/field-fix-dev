
# Field Fix Portal Website

A comprehensive field fix management system for tracking service campaigns, recalls, and vehicle fixes.

## Prerequisites

- Node.js 20+ installed
- PostgreSQL database (or access to a PostgreSQL instance)

## Setup


### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Database Connection

Update the `.env` file with your PostgreSQL database credentials:

```env
# API Configuration
VITE_API_URL=http://localhost:3001

# PostgreSQL Database Configuration
PG_HOST=your-database-host
PG_PORT=5432
PG_DATABASE=postgres
PG_USER=your-database-user
PG_PASSWORD=your-database-password
```

### 3. Test Database Connection

Verify your database credentials are correct:

```bash
npm run test:db
```

This will check:
- Database connectivity
- Existing tables
- Sample data presence

### 4. Run Database Migrations

The migrations will automatically run when using Docker. For manual setup:

```bash
cd migrations
bash run-migrations.sh
```

Or run migrations individually:

```bash
psql -h your-host -U your-user -d postgres -f migrations/001_create_field_fix_schema.sql
psql -h your-host -U your-user -d postgres -f migrations/002_insert_sample_data.sql
```

## Running the Application

### Development Mode

Start both frontend and backend servers together:

```bash
npm run dev
```

This will start:
- Backend API server on http://localhost:3001
- Frontend dev server on http://localhost:5173

### Production Mode

Build and run with Docker:

```bash
docker-compose up --build
```

The application will be available at http://localhost:3001

**Architecture:**
- Single container runs both frontend and backend
- Express server serves static frontend files and API
- Single port (3001) for all traffic
- Migrations run automatically on container startup

## Project Structure

```
├── migrations/          # Database schema and data migrations
├── server/              # Express backend API
│   ├── db.js           # PostgreSQL connection
│   ├── index.js        # API server entry point
│   └── routes/         # API route handlers
├── src/                # React frontend application
│   ├── app/            # Main application components
│   └── lib/            # API client and utilities
└── kubernetes/         # Kubernetes deployment configs
```

## API Endpoints

- `GET  /api/health` - Health check
- `GET  /api/master/regions` - Get all regions
- `GET  /api/master/vehicle-models` - Get vehicle models
- `GET  /api/master/aggregates` - Get aggregates
- `GET  /api/master/sub-aggregates` - Get sub-aggregates
- `POST /api/field-fixes` - Create field fix
- `GET  /api/field-fixes` - Get all field fixes
- `GET  /api/field-fixes/:id` - Get field fix by ID

## Troubleshooting

**Backend won't start:**
- Verify database credentials in `.env`
- Check database is accessible from your machine
- Check logs for connection errors

**Frontend shows "Connection Error":**
- Ensure backend is running on port 3001
- Check browser console for detailed error messages
- Verify VITE_API_URL in `.env`

**Database tables missing:**
- Run `npm run test:db` to check database status
- Run migrations manually using the commands above
- Check database user has CREATE TABLE permissions

**Need help getting started?**
- See SETUP.md for step-by-step instructions
- Run `npm run test:db` to diagnose connection issues

