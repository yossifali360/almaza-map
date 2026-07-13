<?php

$db = new PDO('sqlite:' . __DIR__ . '/database/database.sqlite');

echo 'features_before=' . $db->query('select count(*) from map_features')->fetchColumn() . PHP_EOL;
echo 'dxf_before=' . $db->query('select count(*) from dxf_imports')->fetchColumn() . PHP_EOL;

$db->exec('DELETE FROM map_features');
$db->exec('DELETE FROM dxf_imports');

echo 'features_after=' . $db->query('select count(*) from map_features')->fetchColumn() . PHP_EOL;
echo 'dxf_after=' . $db->query('select count(*) from dxf_imports')->fetchColumn() . PHP_EOL;
echo "Done. Hard-refresh http://localhost:5173/\n";
