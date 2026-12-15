<?php
// HttpService-proxy: låter server-skript anropa andra webbplatser (HttpService:GetAsync/PostAsync/RequestAsync).
//   POST http.php?g=<spel-id>   { url, method?, headers?, body? }   ->  { ok, status, statusText, headers, body }
// Kräver att spelet har "Allow HTTP Requests" på (Game Settings ▸ Security). Studios testkörning (g=draft) kräver inloggning.
// Skydd: bara http/https på port 80/443, inga användare i URL:en, hosten slås upp och ALLA adresser måste vara publika
// (localhost, 10.x, 192.168.x, 169.254.x, IPv6 privata blockeras – skydd mot SSRF), IP:n fästs i anropet (DNS-rebinding),
// inga omdirigeringar, max 1 MB svar, 10 s timeout, 30 anrop/minut. Svaren är data – de körs aldrig.
require_once __DIR__ . '/games_lib.php';
header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store');
function out($d, $code = 200) { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE); exit; }
function fail($m, $code = 400) { out(['ok' => false, 'error' => $m], $code); }
const HTTP_MAX_REQ = 100000, HTTP_MAX_RESP = 1048576;

function http_ip_public($ip) {
    if (stripos($ip, '::ffff:') === 0 && filter_var(substr($ip, 7), FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) $ip = substr($ip, 7);      // IPv4 inpackat i IPv6
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) return false;
    if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {      // intervall som PHP:s flaggor inte alltid täcker
        $n = ip2long($ip);
        foreach ([['100.64.0.0', 10], ['192.0.0.0', 24], ['192.0.2.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4]] as [$base, $bits]) {
            $mask = -1 << (32 - $bits); if (($n & $mask) === (ip2long($base) & $mask)) return false;
        }
    } elseif (preg_match('/^(fe[89ab]|f[cd]|ff|2001:db8|64:ff9b)/i', $ip)) return false;      // IPv6: link-local, unique-local, multicast, dokumentation
    return true;
}
// Validerar URL:en och returnerar [fel|null, host, port, scheme, ip]
function http_check_url($url) {
    if (!is_string($url) || strlen($url) > 2000) return ['Invalid URL'];
    $p = parse_url($url);
    if (!$p || empty($p['host']) || empty($p['scheme'])) return ['Invalid URL'];
    $scheme = strtolower($p['scheme']); if ($scheme !== 'http' && $scheme !== 'https') return ['Only http and https URLs are allowed'];
    if (isset($p['user']) || isset($p['pass'])) return ['URLs with a username or password are not allowed'];
    $port = $p['port'] ?? ($scheme === 'https' ? 443 : 80); if (!in_array($port, [80, 443], true)) return ['Only ports 80 and 443 are allowed'];
    $host = strtolower(trim($p['host'], '[]')); if (!preg_match('/^[a-z0-9.\-:]+$/', $host)) return ['Invalid host name'];
    if (filter_var($host, FILTER_VALIDATE_IP)) $ips = [$host];
    else {
        if ($host === 'localhost' || substr($host, -6) === '.local' || substr($host, -9) === '.internal') return ['That address is not allowed'];
        $ips = gethostbynamel($host) ?: [];
        foreach ((@dns_get_record($host, DNS_AAAA) ?: []) as $r) if (!empty($r['ipv6'])) $ips[] = $r['ipv6'];
        if (!$ips) return ['Could not resolve the host name'];
    }
    foreach ($ips as $ip) if (!http_ip_public($ip)) return ['That address is not allowed (private or reserved network)'];
    return [null, $host, $port, $scheme, $ips[0]];
}

if (php_sapi_name() === 'cli' && !isset($_SERVER['REQUEST_METHOD'])) return;      // gör filen testbar (inkludera funktionerna)
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail('POST only', 405);
if (!acc_same_origin() || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'fetch') fail('Request blocked.', 403);
$g = (string)($_GET['g'] ?? '');
$me = auth_user();
if ($g === 'draft') { if (!$me) fail('Log in to use HttpService in test mode.', 401); }
elseif (gm_valid_id($g)) {
    if (!gm_meta($g)['settings']['allowHttp']) fail('Http requests are not enabled. Enable via Game Settings ▸ Security ▸ Allow HTTP Requests, then publish.', 403);
} else fail('HttpService is not available here.', 403);
if (!acc_rate('http:' . ($me ? $me['id'] : acc_ip()), 30, 60)) fail('Too many HTTP requests. Slow down.', 429);

$raw = file_get_contents('php://input', false, null, 0, HTTP_MAX_REQ + 1);
if ($raw === false || strlen($raw) > HTTP_MAX_REQ) fail('Request too large', 413);
$in = json_decode($raw, true); if (!is_array($in)) fail('Bad request');
$method = strtoupper((string)($in['method'] ?? 'GET'));
if (!in_array($method, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'], true)) fail('Unsupported method');
[$err, $host, $port, $scheme, $ip] = http_check_url($in['url'] ?? '');
if ($err) fail($err, 400);

$hdr = ['User-Agent: VortexHttpService/1.0', 'Accept: */*'];
$block = ['host', 'content-length', 'connection', 'transfer-encoding', 'proxy-authorization', 'te', 'upgrade', 'expect'];
foreach ((is_array($in['headers'] ?? null) ? $in['headers'] : []) as $k => $v) {
    if (!is_string($k) || !is_scalar($v) || !preg_match('/^[A-Za-z0-9\-]{1,60}$/', $k) || in_array(strtolower($k), $block, true)) continue;
    $v = (string)$v; if (preg_match('/[\r\n]/', $v) || strlen($v) > 1000) continue; $hdr[] = $k . ': ' . $v;
}
if (!function_exists('curl_init')) fail('The server has no cURL support, so HttpService cannot be used.', 501);
$body = ''; $respHeaders = []; $status = 0; $tooBig = false;
$ch = curl_init($in['url']);
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $hdr, CURLOPT_FOLLOWLOCATION => false, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 6,
    CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS, CURLOPT_RESOLVE => [$host . ':' . $port . ':' . $ip], CURLOPT_NOBODY => $method === 'HEAD', CURLOPT_ENCODING => '',
    CURLOPT_WRITEFUNCTION => function ($c, $d) use (&$body, &$tooBig) { if (strlen($body) + strlen($d) > HTTP_MAX_RESP) { $tooBig = true; return 0; } $body .= $d; return strlen($d); },
    CURLOPT_HEADERFUNCTION => function ($c, $l) use (&$respHeaders, &$status) { if (preg_match('~^HTTP/\S+\s+(\d+)~', $l, $m)) { $status = (int)$m[1]; $respHeaders = []; } elseif (strpos($l, ':') !== false) { [$k, $v] = explode(':', $l, 2); $respHeaders[trim($k)] = trim($v); } return strlen($l); },
]);
if (in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true) && isset($in['body']) && is_string($in['body'])) curl_setopt($ch, CURLOPT_POSTFIELDS, $in['body']);
curl_exec($ch); $cerr = curl_errno($ch) ? curl_error($ch) : ''; $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
if ($tooBig) fail('The response is larger than 1 MB.', 502);
if ($cerr && !$code) fail('Request failed: ' . $cerr, 502);
out(['ok' => true, 'status' => $code ?: $status, 'headers' => (object)$respHeaders, 'body' => $body]);
