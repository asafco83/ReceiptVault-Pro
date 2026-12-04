<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Access-Token');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

require_once __DIR__ . '/auth.php';

// The user id and email come from Google's verification of the access token;
// only the display name is taken from the request body.
$caller = rv_require_google_user();
$input = json_decode(file_get_contents('php://input'), true) ?: [];

$googleId = $caller['google_id'];
$email = $caller['email'];
$name = trim((string) ($input['name'] ?? ''));
$name = function_exists('mb_substr') ? mb_substr($name, 0, 100) : substr($name, 0, 100);

if (!file_exists($DATA_FILE)) {
    file_put_contents($DATA_FILE, json_encode(['users' => []], JSON_PRETTY_PRINT));
}

$data = json_decode(file_get_contents($DATA_FILE), true);
if (!$data || !isset($data['users'])) {
    $data = ['users' => []];
}

$found = false;
foreach ($data['users'] as &$user) {
    if ($user['google_id'] === $googleId) {
        $found = true;
        $user['last_login'] = date('Y-m-d H:i:s');
        $user['name'] = $name;
        $user['email'] = $email;

        if ($user['status'] === 'banned') {
            file_put_contents($DATA_FILE, json_encode($data, JSON_PRETTY_PRINT));
            echo json_encode(['status' => 'banned']);
            exit;
        }

        file_put_contents($DATA_FILE, json_encode($data, JSON_PRETTY_PRINT));
        echo json_encode([
            'status' => $user['status'],
            'is_admin' => $user['is_admin'] ?? false,
        ]);
        exit;
    }
}
unset($user);

if (!$found) {
    $newUser = [
        'google_id' => $googleId,
        'email' => $email,
        'name' => $name,
        'status' => 'active',
        'is_admin' => false,
        'date_joined' => date('Y-m-d H:i:s'),
        'last_login' => date('Y-m-d H:i:s'),
    ];
    $data['users'][] = $newUser;
    file_put_contents($DATA_FILE, json_encode($data, JSON_PRETTY_PRINT));
    echo json_encode([
        'status' => 'active',
        'is_admin' => false,
    ]);
}
