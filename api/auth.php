<?php
/**
 * Server-side verification of the caller's Google identity.
 *
 * The browser sends its Google OAuth access token in the `X-Access-Token`
 * header (`Authorization: Bearer <token>` is also accepted). We ask Google who the token belongs to
 * and only trust the email / user id that Google returns — never values the
 * client puts in headers or the request body.
 */

require_once __DIR__ . '/config.php';

function rv_fail($code, $message) {
    http_response_code($code);
    echo json_encode(['error' => $message]);
    exit;
}

/** Read the bearer token, tolerating hosts that move or strip the header. */
function rv_bearer_token() {
    // Preferred: custom header. Some hosts (e.g. InfinityFree) strip
    // Authorization before it reaches PHP, but pass X- headers through.
    $custom = trim($_SERVER['HTTP_X_ACCESS_TOKEN'] ?? '');
    if ($custom !== '') {
        return $custom;
    }
    $header = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? '';
    if ($header === '' && function_exists('getallheaders')) {
        foreach (getallheaders() as $name => $value) {
            if (strcasecmp($name, 'Authorization') === 0) {
                $header = $value;
                break;
            }
        }
    }
    if (preg_match('/^Bearer\s+(\S+)$/i', trim($header), $m)) {
        return $m[1];
    }
    return '';
}

function rv_http_get($url) {
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $body = curl_exec($ch);
        $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return [$status, $body === false ? '' : $body];
    }
    $ctx = stream_context_create(['http' => ['timeout' => 10, 'ignore_errors' => true]]);
    $body = @file_get_contents($url, false, $ctx);
    $status = 0;
    if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
        $status = (int) $m[1];
    }
    return [$status, $body === false ? '' : $body];
}

/**
 * Verify the request's Google access token and return
 * ['google_id' => ..., 'email' => ...], or stop with 401/500.
 */
function rv_require_google_user() {
    global $GOOGLE_CLIENT_ID;

    if (empty($GOOGLE_CLIENT_ID)) {
        rv_fail(500, 'Server is missing GOOGLE_CLIENT_ID configuration');
    }

    $token = rv_bearer_token();
    if ($token === '') {
        rv_fail(401, 'Missing access token');
    }

    [$status, $body] = rv_http_get(
        'https://oauth2.googleapis.com/tokeninfo?access_token=' . rawurlencode($token)
    );
    if ($status === 0) {
        rv_fail(502, 'Server could not reach Google to verify the token');
    }
    $info = json_decode($body, true);
    if ($status !== 200 || !is_array($info)) {
        rv_fail(401, 'Invalid or expired access token');
    }

    // The token must have been issued to THIS app, not some other Google app.
    $audience = $info['aud'] ?? ($info['azp'] ?? '');
    if ($audience !== $GOOGLE_CLIENT_ID) {
        rv_fail(401, 'Token was not issued for this application');
    }
    if ((int) ($info['expires_in'] ?? 0) <= 0) {
        rv_fail(401, 'Access token expired');
    }
    $verified = $info['email_verified'] ?? false;
    if (empty($info['sub']) || empty($info['email']) || !($verified === true || $verified === 'true')) {
        rv_fail(401, 'Token has no verified email');
    }

    return [
        'google_id' => (string) $info['sub'],
        'email' => strtolower((string) $info['email']),
    ];
}
