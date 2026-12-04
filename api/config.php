<?php
/**
 * Backend configuration for ReceiptVault Pro
 * This file is used by the PHP API endpoints.
 *
 * Real values are NOT stored in the repo. `npm run build` writes them from
 * your .env (VITE_GOOGLE_CLIENT_ID, VITE_ADMIN_EMAIL) into
 * dist/api/config.local.php. For local PHP testing you can either set the
 * GOOGLE_CLIENT_ID / ADMIN_EMAIL environment variables or create
 * api/config.local.php yourself (it is git-ignored).
 */

$GOOGLE_CLIENT_ID = getenv('GOOGLE_CLIENT_ID') ?: '';
$ADMIN_EMAIL = getenv('ADMIN_EMAIL') ?: '';

if (file_exists(__DIR__ . '/config.local.php')) {
    require __DIR__ . '/config.local.php';
}

$ADMIN_EMAIL = strtolower(trim($ADMIN_EMAIL));
$DATA_FILE = __DIR__ . '/../data/users.json';
