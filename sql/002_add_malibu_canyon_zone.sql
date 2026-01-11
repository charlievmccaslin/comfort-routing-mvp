-- Insert a temporary "canyon" geofence covering Malibu / Topanga / PCH area
-- This uses a rough polygon (lon lat / EPSG:4326). Adjust as needed.

INSERT INTO geofence_zones (type, name, geom, severity, active)
SELECT 'canyon', 'Malibu / PCH Canyon Zone',
  ST_Multi(ST_GeomFromText(
    'POLYGON((
      -118.9000 33.9500,
      -118.3700 33.9500,
      -118.3700 34.1200,
      -118.9000 34.1200,
      -118.9000 33.9500
    ))', 4326)),
  5, true
WHERE NOT EXISTS (SELECT 1 FROM geofence_zones WHERE name = 'Malibu / PCH Canyon Zone');
