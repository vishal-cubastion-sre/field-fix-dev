/*
  Field Fix Portal 2.0 - Sample Data Migration

  This migration inserts sample data for testing and development purposes.

  Data Inserted:
  1. Countries (13 countries across 6 regions)
     - NAFTA (C10): US, CA, MX
     - New Zealand (C11): NZ
     - Malaysia (C12): MY
     - Taiwan (C13): TW
     - Turkey (C14): TR
     - Others (C00): IN, TH, ID, PH, VN, SG, BD

  2. Sub-Aggregates (50+ sub-components)
     - Engine: Cylinder Head, Piston Assembly, Crankshaft, Camshaft, Oil Pump, Turbocharger
     - Transmission: Gearbox, Clutch Assembly, Torque Converter, Drive Shaft, Differential
     - Brake System: Disc Brakes, Drum Brakes, ABS Module, Brake Master Cylinder, Parking Brake
     - Steering: Power Steering Pump, Steering Rack, Tie Rods, Steering Column, Steering Wheel
     - Electrical: Battery, Alternator, Starter Motor, Wiring Harness, ECU
     - Suspension: Shock Absorbers, Coil Springs, Control Arms, Ball Joints, Sway Bars
     - Exhaust: Exhaust Manifold, Catalytic Converter, Muffler, Exhaust Pipe, DPF
     - Fuel System: Fuel Pump, Fuel Filter, Fuel Injectors, Fuel Tank, Fuel Lines
     - Cooling System: Radiator, Water Pump, Thermostat, Cooling Fan, Hoses
     - Body: Doors, Windows, Mirrors, Bumpers, Panels

  3. Sample Field Fixes (6 field fixes with different statuses)
     - Turbocharger Oil Seal Leakage (Recall, High, Released)
     - ABS Module Software Update (Service, Medium, Draft)
     - Main Wiring Harness Connector Replacement (Service, Low, Pending QM L4)
     - Clutch Pressure Plate Upgrade (Service, Medium, Pending CS-HQ)
     - Front Shock Absorber Replacement (Service, Medium, Released)
     - Fuel Filter Pre-Delivery Inspection (Fix Before Registration, High, Released)

  4. Parts (19 parts with realistic part numbers)
     - Parts are associated with their respective field fixes
     - Include quantities, order types (FOC/Billable), and descriptions

  5. VINs (29 sample VINs with various completion statuses)
     - Statuses: completed, in_progress, pending
     - Associated with different dealers
     - Completion dates where applicable

  6. Sequence Updates
     - Updated WSC sequences for all regions
     - Updated kit part sequences for all models
*/

-- =============================================================================
-- 1. INSERT COUNTRIES
-- =============================================================================

INSERT INTO countries (region_id, code, name) VALUES
  ((SELECT id FROM regions WHERE code = 'C10'), 'US', 'United States'),
  ((SELECT id FROM regions WHERE code = 'C10'), 'CA', 'Canada'),
  ((SELECT id FROM regions WHERE code = 'C10'), 'MX', 'Mexico'),
  ((SELECT id FROM regions WHERE code = 'C11'), 'NZ', 'New Zealand'),
  ((SELECT id FROM regions WHERE code = 'C12'), 'MY', 'Malaysia'),
  ((SELECT id FROM regions WHERE code = 'C13'), 'TW', 'Taiwan'),
  ((SELECT id FROM regions WHERE code = 'C14'), 'TR', 'Turkey'),
  ((SELECT id FROM regions WHERE code = 'C00'), 'IN', 'India'),
  ((SELECT id FROM regions WHERE code = 'C00'), 'TH', 'Thailand'),
  ((SELECT id FROM regions WHERE code = 'C00'), 'ID', 'Indonesia'),
  ((SELECT id FROM regions WHERE code = 'C00'), 'PH', 'Philippines'),
  ((SELECT id FROM regions WHERE code = 'C00'), 'VN', 'Vietnam'),
  ((SELECT id FROM regions WHERE code = 'C00'), 'SG', 'Singapore'),
  ((SELECT id FROM regions WHERE code = 'C00'), 'BD', 'Bangladesh')
ON CONFLICT (region_id, code) DO NOTHING;

-- =============================================================================
-- 2. INSERT SUB-AGGREGATES
-- =============================================================================

-- Engine sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Engine'), 'Cylinder Head', 'Cylinder head assembly and components'),
  ((SELECT id FROM aggregates WHERE name = 'Engine'), 'Piston Assembly', 'Pistons, rings, and connecting rods'),
  ((SELECT id FROM aggregates WHERE name = 'Engine'), 'Crankshaft', 'Crankshaft and main bearings'),
  ((SELECT id FROM aggregates WHERE name = 'Engine'), 'Camshaft', 'Camshaft and timing components'),
  ((SELECT id FROM aggregates WHERE name = 'Engine'), 'Oil Pump', 'Engine oil pump and lubrication system'),
  ((SELECT id FROM aggregates WHERE name = 'Engine'), 'Turbocharger', 'Turbocharger and intercooler system')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- Transmission sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Transmission'), 'Gearbox', 'Main gearbox assembly'),
  ((SELECT id FROM aggregates WHERE name = 'Transmission'), 'Clutch Assembly', 'Clutch disc, pressure plate, and bearings'),
  ((SELECT id FROM aggregates WHERE name = 'Transmission'), 'Torque Converter', 'Automatic transmission torque converter'),
  ((SELECT id FROM aggregates WHERE name = 'Transmission'), 'Drive Shaft', 'Propeller shaft and universal joints'),
  ((SELECT id FROM aggregates WHERE name = 'Transmission'), 'Differential', 'Rear axle differential assembly')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- Brake System sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Brake System'), 'Disc Brakes', 'Brake discs and calipers'),
  ((SELECT id FROM aggregates WHERE name = 'Brake System'), 'Drum Brakes', 'Brake drums and shoes'),
  ((SELECT id FROM aggregates WHERE name = 'Brake System'), 'ABS Module', 'Anti-lock braking system control module'),
  ((SELECT id FROM aggregates WHERE name = 'Brake System'), 'Brake Master Cylinder', 'Hydraulic brake master cylinder'),
  ((SELECT id FROM aggregates WHERE name = 'Brake System'), 'Parking Brake', 'Parking brake system and cables')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- Steering sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Steering'), 'Power Steering Pump', 'Hydraulic power steering pump'),
  ((SELECT id FROM aggregates WHERE name = 'Steering'), 'Steering Rack', 'Rack and pinion steering assembly'),
  ((SELECT id FROM aggregates WHERE name = 'Steering'), 'Tie Rods', 'Steering tie rods and ends'),
  ((SELECT id FROM aggregates WHERE name = 'Steering'), 'Steering Column', 'Steering column and shaft'),
  ((SELECT id FROM aggregates WHERE name = 'Steering'), 'Steering Wheel', 'Steering wheel and controls')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- Electrical sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Electrical'), 'Battery', 'Main vehicle battery'),
  ((SELECT id FROM aggregates WHERE name = 'Electrical'), 'Alternator', 'Charging system alternator'),
  ((SELECT id FROM aggregates WHERE name = 'Electrical'), 'Starter Motor', 'Engine starter motor'),
  ((SELECT id FROM aggregates WHERE name = 'Electrical'), 'Wiring Harness', 'Main wiring harness and connectors'),
  ((SELECT id FROM aggregates WHERE name = 'Electrical'), 'ECU', 'Engine control unit')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- Suspension sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Suspension'), 'Shock Absorbers', 'Front and rear shock absorbers'),
  ((SELECT id FROM aggregates WHERE name = 'Suspension'), 'Coil Springs', 'Suspension coil springs'),
  ((SELECT id FROM aggregates WHERE name = 'Suspension'), 'Control Arms', 'Upper and lower control arms'),
  ((SELECT id FROM aggregates WHERE name = 'Suspension'), 'Ball Joints', 'Ball joints and bushings'),
  ((SELECT id FROM aggregates WHERE name = 'Suspension'), 'Sway Bars', 'Anti-roll bars and links')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- Exhaust sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Exhaust'), 'Exhaust Manifold', 'Engine exhaust manifold'),
  ((SELECT id FROM aggregates WHERE name = 'Exhaust'), 'Catalytic Converter', 'Catalytic converter assembly'),
  ((SELECT id FROM aggregates WHERE name = 'Exhaust'), 'Muffler', 'Exhaust muffler and silencer'),
  ((SELECT id FROM aggregates WHERE name = 'Exhaust'), 'Exhaust Pipe', 'Exhaust piping system'),
  ((SELECT id FROM aggregates WHERE name = 'Exhaust'), 'DPF', 'Diesel particulate filter')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- Fuel System sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Fuel System'), 'Fuel Pump', 'Electric fuel pump'),
  ((SELECT id FROM aggregates WHERE name = 'Fuel System'), 'Fuel Filter', 'Fuel filter assembly'),
  ((SELECT id FROM aggregates WHERE name = 'Fuel System'), 'Fuel Injectors', 'Fuel injection system'),
  ((SELECT id FROM aggregates WHERE name = 'Fuel System'), 'Fuel Tank', 'Main fuel tank'),
  ((SELECT id FROM aggregates WHERE name = 'Fuel System'), 'Fuel Lines', 'Fuel lines and hoses')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- Cooling System sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Cooling System'), 'Radiator', 'Engine radiator'),
  ((SELECT id FROM aggregates WHERE name = 'Cooling System'), 'Water Pump', 'Coolant circulation pump'),
  ((SELECT id FROM aggregates WHERE name = 'Cooling System'), 'Thermostat', 'Coolant thermostat'),
  ((SELECT id FROM aggregates WHERE name = 'Cooling System'), 'Cooling Fan', 'Electric cooling fan'),
  ((SELECT id FROM aggregates WHERE name = 'Cooling System'), 'Hoses', 'Coolant hoses and clamps')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- Body sub-aggregates
INSERT INTO sub_aggregates (aggregate_id, name, description) VALUES
  ((SELECT id FROM aggregates WHERE name = 'Body'), 'Doors', 'Vehicle doors and hinges'),
  ((SELECT id FROM aggregates WHERE name = 'Body'), 'Windows', 'Window glass and regulators'),
  ((SELECT id FROM aggregates WHERE name = 'Body'), 'Mirrors', 'Side and rear view mirrors'),
  ((SELECT id FROM aggregates WHERE name = 'Body'), 'Bumpers', 'Front and rear bumpers'),
  ((SELECT id FROM aggregates WHERE name = 'Body'), 'Panels', 'Body panels and trim')
ON CONFLICT (aggregate_id, name) DO NOTHING;

-- =============================================================================
-- 3. INSERT SAMPLE FIELD FIXES
-- =============================================================================

-- Field Fix 1: Turbocharger Oil Seal Leakage (Released Recall)
INSERT INTO field_fixes (
  name, wsc_code, kit_part_number, mftbc_accounting_order,
  campaign_type, severity, status,
  region_id, country_id, vehicle_model_id, aggregate_id, sub_aggregate_id,
  pqr_trp_number, qm_release_date, target_end_date,
  labor_hours, total_vins, completed_vins, parts_not_applicable,
  version, remarks
) VALUES (
  'Turbocharger Oil Seal Leakage',
  'C10-001',
  'HDT001A01EX',
  'RC-US-20250115143000',
  'Recall',
  'High',
  'released',
  (SELECT id FROM regions WHERE code = 'C10'),
  (SELECT id FROM countries WHERE code = 'US'),
  (SELECT id FROM vehicle_models WHERE model_code = 'HDT'),
  (SELECT id FROM aggregates WHERE name = 'Engine'),
  (SELECT id FROM sub_aggregates WHERE name = 'Turbocharger'),
  'PQR-2024-1234',
  '2025-01-15',
  '2026-01-15',
  2.5,
  850,
  320,
  false,
  'Original',
  'Critical safety issue requiring immediate attention. Turbocharger oil seal failure causing oil leakage and potential fire hazard.'
)
ON CONFLICT (wsc_code) DO NOTHING;

-- Field Fix 2: ABS Module Software Update (Draft Service)
INSERT INTO field_fixes (
  name, wsc_code, kit_part_number, mftbc_accounting_order,
  campaign_type, severity, status,
  region_id, country_id, vehicle_model_id, aggregate_id, sub_aggregate_id,
  pqr_trp_number, qm_release_date, target_end_date,
  labor_hours, total_vins, completed_vins, parts_not_applicable,
  version, remarks
) VALUES (
  'ABS Module Software Update',
  'C11-001',
  'MDT001A01EX',
  'SV-NZ-20250116090000',
  'Service',
  'Medium',
  'draft',
  (SELECT id FROM regions WHERE code = 'C11'),
  (SELECT id FROM countries WHERE code = 'NZ'),
  (SELECT id FROM vehicle_models WHERE model_code = 'MDT'),
  (SELECT id FROM aggregates WHERE name = 'Brake System'),
  (SELECT id FROM sub_aggregates WHERE name = 'ABS Module'),
  'PQR-2024-5678',
  '2025-02-01',
  '2028-02-01',
  1.0,
  450,
  0,
  true,
  'Original',
  'Software update to improve ABS performance in wet conditions. No physical parts required.'
)
ON CONFLICT (wsc_code) DO NOTHING;

-- Field Fix 3: Main Wiring Harness Connector Replacement (Pending QM L4)
INSERT INTO field_fixes (
  name, wsc_code, kit_part_number, mftbc_accounting_order,
  campaign_type, severity, status,
  region_id, country_id, vehicle_model_id, aggregate_id, sub_aggregate_id,
  pqr_trp_number, qm_release_date, target_end_date,
  labor_hours, total_vins, completed_vins, parts_not_applicable,
  version, remarks
) VALUES (
  'Main Wiring Harness Connector Replacement',
  'C12-001',
  'LDT001A01EX',
  'SV-MY-20250116100000',
  'Service',
  'Low',
  'pending_qm_l4',
  (SELECT id FROM regions WHERE code = 'C12'),
  (SELECT id FROM countries WHERE code = 'MY'),
  (SELECT id FROM vehicle_models WHERE model_code = 'LDT'),
  (SELECT id FROM aggregates WHERE name = 'Electrical'),
  (SELECT id FROM sub_aggregates WHERE name = 'Wiring Harness'),
  'PQR-2025-0012',
  '2025-02-15',
  '2028-02-15',
  1.5,
  200,
  0,
  false,
  'Original',
  'Replace main harness connector to prevent intermittent electrical issues in humid conditions.'
)
ON CONFLICT (wsc_code) DO NOTHING;

-- Field Fix 4: Clutch Pressure Plate Upgrade (Pending CS-HQ)
INSERT INTO field_fixes (
  name, wsc_code, kit_part_number, mftbc_accounting_order,
  campaign_type, severity, status,
  region_id, country_id, vehicle_model_id, aggregate_id, sub_aggregate_id,
  pqr_trp_number, qm_release_date, target_end_date,
  labor_hours, total_vins, completed_vins, parts_not_applicable,
  version, remarks
) VALUES (
  'Clutch Pressure Plate Upgrade',
  'C13-001',
  'MDB001A01EX',
  'SV-TW-20250116110000',
  'Service',
  'Medium',
  'pending_cshq',
  (SELECT id FROM regions WHERE code = 'C13'),
  (SELECT id FROM countries WHERE code = 'TW'),
  (SELECT id FROM vehicle_models WHERE model_code = 'MDB'),
  (SELECT id FROM aggregates WHERE name = 'Transmission'),
  (SELECT id FROM sub_aggregates WHERE name = 'Clutch Assembly'),
  'PQR-2024-8901',
  '2025-03-01',
  '2028-03-01',
  3.0,
  120,
  0,
  false,
  'Original',
  'Upgrade clutch pressure plate to improved design for better durability in heavy-duty applications.'
)
ON CONFLICT (wsc_code) DO NOTHING;

-- Field Fix 5: Front Shock Absorber Replacement (Released Service)
INSERT INTO field_fixes (
  name, wsc_code, kit_part_number, mftbc_accounting_order,
  campaign_type, severity, status,
  region_id, country_id, vehicle_model_id, aggregate_id, sub_aggregate_id,
  pqr_trp_number, qm_release_date, target_end_date,
  labor_hours, total_vins, completed_vins, parts_not_applicable,
  version, remarks
) VALUES (
  'Front Shock Absorber Replacement',
  'C14-001',
  'HDB001A01EX',
  'SV-TR-20250116120000',
  'Service',
  'Medium',
  'released',
  (SELECT id FROM regions WHERE code = 'C14'),
  (SELECT id FROM countries WHERE code = 'TR'),
  (SELECT id FROM vehicle_models WHERE model_code = 'HDB'),
  (SELECT id FROM aggregates WHERE name = 'Suspension'),
  (SELECT id FROM sub_aggregates WHERE name = 'Shock Absorbers'),
  'PQR-2024-3456',
  '2025-01-10',
  '2028-01-10',
  2.0,
  300,
  180,
  false,
  'Original',
  'Replace front shock absorbers with improved design for better ride quality and longevity.'
)
ON CONFLICT (wsc_code) DO NOTHING;

-- Field Fix 6: Fuel Filter Pre-Delivery Inspection (Released FBR)
INSERT INTO field_fixes (
  name, wsc_code, kit_part_number, mftbc_accounting_order,
  campaign_type, severity, status,
  region_id, country_id, vehicle_model_id, aggregate_id, sub_aggregate_id,
  pqr_trp_number, qm_release_date, target_end_date,
  labor_hours, total_vins, completed_vins, parts_not_applicable,
  version, remarks
) VALUES (
  'Fuel Filter Pre-Delivery Inspection',
  'C00-001',
  'LDB001A01EX',
  'FBR-IN-20250116130000',
  'Fix Before Registration',
  'High',
  'released',
  (SELECT id FROM regions WHERE code = 'C00'),
  (SELECT id FROM countries WHERE code = 'IN'),
  (SELECT id FROM vehicle_models WHERE model_code = 'LDB'),
  (SELECT id FROM aggregates WHERE name = 'Fuel System'),
  (SELECT id FROM sub_aggregates WHERE name = 'Fuel Filter'),
  'PQR-2025-0099',
  '2025-01-20',
  '2028-01-20',
  0.5,
  500,
  450,
  false,
  'Original',
  'Pre-delivery inspection and fuel filter replacement to ensure optimal fuel system performance.'
)
ON CONFLICT (wsc_code) DO NOTHING;

-- =============================================================================
-- 4. INSERT PARTS FOR FIELD FIXES
-- =============================================================================

-- Parts for Field Fix 1: Turbocharger Oil Seal Leakage
INSERT INTO field_fix_parts (field_fix_id, part_number, description, quantity_per_vin, order_type, is_alternative) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), '28200-4X700', 'Turbocharger Oil Seal Kit', 1, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), '15208-65F0A', 'Engine Oil Filter', 1, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), '15010-53J00', 'Drain Plug Gasket', 2, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), '15208-65F0B', 'Engine Oil Filter (Alternative)', 1, 'FOC', true);

-- Parts for Field Fix 3: Wiring Harness Connector
INSERT INTO field_fix_parts (field_fix_id, part_number, description, quantity_per_vin, order_type, is_alternative) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C12-001'), '24079-3JA0A', 'Main Harness Connector', 1, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C12-001'), '24079-3JA0B', 'Connector Seal Kit', 1, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C12-001'), '24079-3JA0C', 'Terminal Kit', 1, 'FOC', false);

-- Parts for Field Fix 4: Clutch Pressure Plate
INSERT INTO field_fix_parts (field_fix_id, part_number, description, quantity_per_vin, order_type, is_alternative) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C13-001'), '30100-Z5007', 'Clutch Pressure Plate Assembly', 1, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C13-001'), '30502-Z5007', 'Clutch Disc', 1, 'Billable', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C13-001'), '30502-90001', 'Release Bearing', 1, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C13-001'), '30100-Z5008', 'Clutch Pressure Plate (Alternative)', 1, 'FOC', true);

-- Parts for Field Fix 5: Shock Absorbers
INSERT INTO field_fix_parts (field_fix_id, part_number, description, quantity_per_vin, order_type, is_alternative) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C14-001'), '54302-EB70A', 'Front Shock Absorber LH', 1, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C14-001'), '54303-EB70A', 'Front Shock Absorber RH', 1, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C14-001'), '54303-EB71A', 'Front Shock Absorber RH (Alternative)', 1, 'FOC', true);

-- Parts for Field Fix 6: Fuel Filter
INSERT INTO field_fix_parts (field_fix_id, part_number, description, quantity_per_vin, order_type, is_alternative) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C00-001'), '16400-VM00A', 'Fuel Filter Assembly', 1, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C00-001'), '16400-VM00B', 'Fuel Filter Gasket', 2, 'FOC', false),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C00-001'), '16400-VM01A', 'Fuel Filter Assembly (Alternative)', 1, 'FOC', true);

-- =============================================================================
-- 5. INSERT SAMPLE VINS
-- =============================================================================

-- VINs for Field Fix 1: Turbocharger (10 of 850 total)
INSERT INTO field_fix_vins (field_fix_id, vin, status, completion_date, dealer_code) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123456', 'completed', '2025-01-20', 'D001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123457', 'completed', '2025-01-21', 'D001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123458', 'completed', '2025-01-22', 'D002'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123459', 'completed', '2025-01-23', 'D002'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123460', 'in_progress', NULL, 'D003'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123461', 'in_progress', NULL, 'D003'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123462', 'pending', NULL, 'D004'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123463', 'pending', NULL, 'D004'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123464', 'pending', NULL, 'D005'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C10-001'), 'JNAAV41E0TZ123465', 'pending', NULL, 'D005')
ON CONFLICT (field_fix_id, vin) DO NOTHING;

-- VINs for Field Fix 3: Wiring Harness (5 of 200 total)
INSERT INTO field_fix_vins (field_fix_id, vin, status, completion_date, dealer_code) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C12-001'), 'JNDAV51E0MY456789', 'pending', NULL, 'M001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C12-001'), 'JNDAV51E0MY456790', 'pending', NULL, 'M001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C12-001'), 'JNDAV51E0MY456791', 'pending', NULL, 'M002'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C12-001'), 'JNDAV51E0MY456792', 'pending', NULL, 'M002'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C12-001'), 'JNDAV51E0MY456793', 'pending', NULL, 'M003')
ON CONFLICT (field_fix_id, vin) DO NOTHING;

-- VINs for Field Fix 4: Clutch (3 of 120 total)
INSERT INTO field_fix_vins (field_fix_id, vin, status, completion_date, dealer_code) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C13-001'), 'JNABC61E0TW789012', 'pending', NULL, 'T001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C13-001'), 'JNABC61E0TW789013', 'pending', NULL, 'T001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C13-001'), 'JNABC61E0TW789014', 'pending', NULL, 'T002')
ON CONFLICT (field_fix_id, vin) DO NOTHING;

-- VINs for Field Fix 5: Shock Absorbers (6 of 300 total)
INSERT INTO field_fix_vins (field_fix_id, vin, status, completion_date, dealer_code) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C14-001'), 'JNBHB71E0TR234567', 'completed', '2025-01-18', 'TR001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C14-001'), 'JNBHB71E0TR234568', 'completed', '2025-01-19', 'TR001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C14-001'), 'JNBHB71E0TR234569', 'completed', '2025-01-20', 'TR002'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C14-001'), 'JNBHB71E0TR234570', 'in_progress', NULL, 'TR002'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C14-001'), 'JNBHB71E0TR234571', 'pending', NULL, 'TR003'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C14-001'), 'JNBHB71E0TR234572', 'pending', NULL, 'TR003')
ON CONFLICT (field_fix_id, vin) DO NOTHING;

-- VINs for Field Fix 6: Fuel Filter (5 of 500 total)
INSERT INTO field_fix_vins (field_fix_id, vin, status, completion_date, dealer_code) VALUES
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C00-001'), 'JNCLB81E0IN567890', 'completed', '2025-01-21', 'IN001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C00-001'), 'JNCLB81E0IN567891', 'completed', '2025-01-22', 'IN001'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C00-001'), 'JNCLB81E0IN567892', 'completed', '2025-01-23', 'IN002'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C00-001'), 'JNCLB81E0IN567893', 'completed', '2025-01-24', 'IN002'),
  ((SELECT id FROM field_fixes WHERE wsc_code = 'C00-001'), 'JNCLB81E0IN567894', 'completed', '2025-01-25', 'IN003')
ON CONFLICT (field_fix_id, vin) DO NOTHING;

-- =============================================================================
-- 6. UPDATE SEQUENCES
-- =============================================================================

-- Update WSC sequences to reflect inserted field fixes
UPDATE wsc_sequences SET current_sequence = 1, updated_at = NOW()
WHERE region_id IN (
  SELECT id FROM regions WHERE code IN ('C10', 'C11', 'C12', 'C13', 'C14', 'C00')
);

-- Update kit part sequences to reflect inserted field fixes
UPDATE kit_part_sequences SET current_sequence = 1, updated_at = NOW()
WHERE model_code IN ('HDT', 'MDT', 'LDT', 'MDB', 'HDB', 'LDB');

-- =============================================================================
-- RECORD MIGRATION
-- =============================================================================

INSERT INTO schema_migrations (version) VALUES ('002_insert_sample_data')
ON CONFLICT (version) DO NOTHING;
