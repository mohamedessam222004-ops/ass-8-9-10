BEGIN;

INSERT INTO transit_station_catalog
    (catalog_id, mode, line, branch, seq, name_en, name_ar, status, interchange_with, notes,
     latitude, longitude, coordinate_source, coordinate_accuracy_m, station_id)
SELECT (SELECT MAX(catalog_id) FROM transit_station_catalog) + ROW_NUMBER() OVER (ORDER BY b.branch),
       k.mode, k.line, b.branch, k.seq, k.name_en, k.name_ar, k.status, k.interchange_with,
       'Branch start: shared junction with main (same station as catalog_id ' || k.catalog_id || ')',
       k.latitude, k.longitude, k.coordinate_source, k.coordinate_accuracy_m, k.station_id
  FROM transit_station_catalog k
 CROSS JOIN (VALUES ('rod_el_farag'), ('cairo_university')) AS b(branch)
 WHERE k.mode = 'Metro' AND k.line = 'Line 3' AND k.branch = 'main' AND k.name_en = 'Kit Kat'
   AND NOT EXISTS (
       SELECT 1 FROM transit_station_catalog x
        WHERE x.mode = k.mode AND x.line = k.line AND x.branch = b.branch AND x.seq = k.seq
   );

COMMIT;
