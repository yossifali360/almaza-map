<?php

return [
    'admin_token' => env('ADMIN_TOKEN', 'almaza-admin-temp'),
    'static_data_path' => env('MAP_STATIC_DATA_PATH', dirname(__DIR__, 2).'/public/data'),
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5173'),
    'admin_url' => env('ADMIN_URL', 'http://localhost:5174'),
];
