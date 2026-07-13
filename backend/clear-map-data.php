<?php

$db = new PDO('sqlite:' . __DIR__ . '/database/database.sqlite');

echo 'features_before=' . $db->query('select count(*) from map_features')->fetchColumn() . PHP_EOL;
echo 'dxf_before=' . $db->query('select count(*) from dxf_imports')->fetchColumn() . PHP_EOL;
echo 'stores_before=' . $db->query('select count(*) from stores')->fetchColumn() . PHP_EOL;
echo 'groups_before=' . $db->query('select count(*) from groups')->fetchColumn() . PHP_EOL;

$db->exec('DELETE FROM map_features');
$db->exec('DELETE FROM dxf_imports');
$db->exec('DELETE FROM stores');
$db->exec('DELETE FROM groups');

echo 'features_after=' . $db->query('select count(*) from map_features')->fetchColumn() . PHP_EOL;
echo 'dxf_after=' . $db->query('select count(*) from dxf_imports')->fetchColumn() . PHP_EOL;
echo 'stores_after=' . $db->query('select count(*) from stores')->fetchColumn() . PHP_EOL;
echo 'groups_after=' . $db->query('select count(*) from groups')->fetchColumn() . PHP_EOL;
echo "Done. Hard-refresh Map Studio / map.\n";
