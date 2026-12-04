<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Access-Token');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/auth.php';

// Identity comes from Google, not from anything the client claims.
$caller = rv_require_google_user();
if ($ADMIN_EMAIL === '' || $caller['email'] !== $ADMIN_EMAIL) {
    rv_fail(403, 'Forbidden');
}

if (!file_exists($DATA_FILE)) {
    echo json_encode(['users' => []]);
    exit;
}

$data = json_decode(file_get_contents($DATA_FILE), true);
if (!$data || !isset($data['users'])) {
    $data = ['users' => []];
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    echo json_encode(['users' => $data['users']]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true);
    $action = $input['action'] ?? '';
    $targetId = $input['google_id'] ?? '';

    if (!$action || !$targetId) {
        http_response_code(400);
        echo json_encode(['error' => 'Missing action or google_id']);
        exit;
    }

    if (!in_array($action, ['ban', 'unban', 'purge'])) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid action']);
        exit;
    }

    $found = false;
    foreach ($data['users'] as $i => &$user) {
        if ($user['google_id'] === $targetId) {
            $found = true;
            if ($action === 'ban') {
                $user['status'] = 'banned';
            } elseif ($action === 'unban') {
                $user['status'] = 'active';
            } elseif ($action === 'purge') {
                array_splice($data['users'], $i, 1);
                break;
            }
        }
    }
    unset($user);

    if (!$found) {
        http_response_code(404);
        echo json_encode(['error' => 'User not found']);
        exit;
    }

    file_put_contents($DATA_FILE, json_encode($data, JSON_PRETTY_PRINT));
    echo json_encode(['success' => true, 'users' => $data['users']]);
}
