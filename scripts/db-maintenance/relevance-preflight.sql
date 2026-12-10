-- Read only. Inspect the selected database before any cleanup.
SELECT name, type, tbl_name FROM sqlite_master
WHERE type IN ('table','view','trigger','index') ORDER BY type,name;
SELECT m.name AS table_name,p.name AS column_name,p.type,p.pk
FROM sqlite_master m JOIN pragma_table_info(m.name) p
WHERE m.type='table' ORDER BY m.name,p.cid;
SELECT key FROM meta ORDER BY key;
