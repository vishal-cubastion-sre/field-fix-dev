# Quick Setup Guide

## Step 1: Get Your Database Password

You need to get your PostgreSQL database password from your database provider.

### For this project (pmwofzvfjrtinaxaxify database):

1. Log in to your database provider dashboard
2. Navigate to **Database Settings** or **Connection Info**
3. Look for the **Password** field or **Connection String**
4. Copy the password

## Step 2: Update .env File

Open the `.env` file in the project root and update the `PG_PASSWORD` line:

```env
PG_PASSWORD=your_actual_password_here
```

Replace `YOUR_DATABASE_PASSWORD_HERE` with the password you copied in Step 1.

## Step 3: Run Database Migrations

The database tables need to be created. When using Docker, migrations run automatically.

For manual setup:

```bash
# Using psql directly
export PGPASSWORD=your_password
psql -h db.pmwofzvfjrtinaxaxify.supabase.co -U postgres -d postgres -f migrations/001_create_field_fix_schema.sql
psql -h db.pmwofzvfjrtinaxaxify.supabase.co -U postgres -d postgres -f migrations/002_insert_sample_data.sql
```

Or use the migration script:
```bash
cd migrations
bash run-migrations.sh
```

## Step 4: Start the Application

```bash
npm run dev
```

This will start:
- Backend API on http://localhost:3001
- Frontend on http://localhost:5173

## Verify Everything Works

1. Open http://localhost:5173 in your browser
2. Click "Create Field Fix" button
3. The form should load with dropdowns populated:
   - **Region**: Should show 6 regions (NAFTA, New Zealand, Malaysia, etc.)
   - **Vehicle Category**: Truck/Bus
   - **Vehicle Model**: Should show models after selecting category
   - **Aggregate**: Should show 10 aggregates (Engine, Transmission, etc.)

## Troubleshooting

### Error: "password authentication failed"
- Double-check the password in `.env` file
- Ensure you copied the password correctly (no extra spaces)
- Try connecting with psql manually to verify credentials

### Error: "Cannot connect to backend server"
- Make sure backend is running (you should see "API server running on port 3001")
- Check that VITE_API_URL in .env is set to http://localhost:3001
- Verify no other service is using port 3001

### Form dropdowns are empty
- Check browser console (F12) for error messages
- Verify migrations ran successfully
- Check backend logs for database query errors
- Run: `npm run server` to see detailed backend logs

### Connection Error displayed in form
- Click the "Retry" button to attempt reconnection
- Check that backend database connection is successful
- Look for "✓ Database connected successfully" in backend logs

## Sample Data Included

After running migrations, you'll have:
- 6 regions with 13 countries
- 50+ sub-aggregates across 10 aggregates
- 6 sample field fixes with different statuses
- 19 sample parts
- 29 sample VINs

## Next Steps

Once everything is running:
1. Create a new field fix using the form
2. Fill in campaign details
3. Add parts (or mark as N/A)
4. Upload VIN list
5. Submit to save

The form includes:
- Auto-save every 2 seconds
- Auto-generation of WSC codes, Kit Part Numbers
- Cascade dropdowns (Aggregate → Sub-Aggregate)
- File upload for VINs and QM documents
