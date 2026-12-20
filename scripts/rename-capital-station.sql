-- Arabic name of the New Administrative Capital stations: "العاصمة المركزية" -> "العاصمة الإدارية"
-- (LRT "Central Capital" and High-Speed Rail "Capital Central")
UPDATE transit_station_catalog
SET name_ar = REPLACE(name_ar, 'العاصمة المركزية', 'العاصمة الإدارية')
WHERE name_ar LIKE '%العاصمة المركزية%';
