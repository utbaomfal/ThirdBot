<?php
// Hämtar Roblox-assets åt webbläsaren (webbläsare får inte läsa Roblox CDN direkt – CORS) och cachar dem i cache/assets/.
//   asset.php?id=123456      -> råa bytes för asset 123456 (mesh, bild, ljud …) med rätt Content-Type
// Decal/Image-assets som egentligen är en liten XML-fil följs automatiskt till själva bilden.
// Bara publika assets går att hämta. Egna/privata assets: lägg ett Open Cloud-API-nyckel (asset:read) i config.php under 'roblox'.
$cfg = require __DIR__ . '/config.php';
const CACHE_DIR = __DIR__ . '/cache/assets';
const MAX_ASSET = 30 * 1024 * 1024;

function bail($code, $msg) { http_response_code($code); header('Content-Type: text/plain; charset=utf-8'); header('Cache-Control: no-store'); echo $msg; exit; }
function sniff($b) {
    if (strncmp($b, "\x89PNG", 4) === 0) return 'image/png';
    if (strncmp($b, "\xFF\xD8\xFF", 3) === 0) return 'image/jpeg';
    if (strncmp($b, 'GIF8', 4) === 0) return 'image/gif';
    if (strncmp($b, 'RIFF', 4) === 0 && substr($b, 8, 4) === 'WEBP') return 'image/webp';
    if (strncmp($b, 'OggS', 4) === 0) return 'audio/ogg';
    if (strncmp($b, 'ID3', 3) === 0 || (strlen($b) > 2 && ord($b[0]) === 0xFF && (ord($b[1]) & 0xE0) === 0xE0)) return 'audio/mpeg';
    if (strncmp($b, 'RIFF', 4) === 0 && substr($b, 8, 4) === 'WAVE') return 'audio/wav';
    if (strncmp($b, 'version ', 8) === 0) return 'application/octet-stream';   // mesh
    return 'application/octet-stream';
}
function http_get($url, $headers = []) {
    if (!preg_match('~^https://(?:[a-z0-9-]+\.)*(?:rbxcdn\.com|roblox\.com)/~i', $url)) return [0, ''];
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 4, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_HTTPHEADER => array_merge(['User-Agent: Mozilla/5.0 (compatible; StudioAssetProxy/1.0)', 'Accept: */*'], $headers),
            CURLOPT_MAXFILESIZE => MAX_ASSET, CURLOPT_ENCODING => '']);
        $body = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
        return [$code, is_string($body) ? $body : ''];
    }
    $ctx = stream_context_create(['http' => ['method' => 'GET', 'timeout' => 25, 'ignore_errors' => true, 'follow_location' => 1, 'max_redirects' => 4,
        'header' => implode("\r\n", array_merge(['User-Agent: Mozilla/5.0 (compatible; StudioAssetProxy/1.0)'], $headers))]]);
    $body = @file_get_contents($url, false, $ctx, 0, MAX_ASSET + 1);
    $code = 0; foreach (($http_response_header ?? []) as $h) if (preg_match('~^HTTP/\S+\s+(\d+)~', $h, $m)) $code = (int)$m[1];
    return [$code, is_string($body) ? $body : ''];
}
function fetch_asset($id, $depth = 0) {
    global $cfg;
    $key = $cfg['roblox']['apiKey'] ?? '';
    $loc = null;
    if ($key) {         // Open Cloud (egna assets)
        [$c, $j] = http_get('https://apis.roblox.com/asset-delivery-api/v1/assetId/' . $id, ['x-api-key: ' . $key]);
        $d = $c === 200 ? json_decode($j, true) : null; if (is_array($d) && !empty($d['location'])) $loc = $d['location'];
    }
    if (!$loc) {
        $hdr = []; if (!empty($cfg['roblox']['placeId'])) $hdr[] = 'Roblox-Place-Id: ' . (int)$cfg['roblox']['placeId'];
        [$c, $j] = http_get('https://assetdelivery.roblox.com/v2/assetId/' . $id, $hdr);
        $d = $c === 200 ? json_decode($j, true) : null;
        if (is_array($d) && !empty($d['locations'][0]['location'])) $loc = $d['locations'][0]['location'];
    }
    if (!$loc) { [$c, $b] = http_get('https://assetdelivery.roblox.com/v1/asset/?id=' . $id); if ($c === 200 && $b !== '') return finish($b, $id, $depth); return null; }
    [$c, $b] = http_get($loc);
    if ($c !== 200 || $b === '') return null;
    return finish($b, $id, $depth);
}
function finish($b, $id, $depth) {
    // Decal/Texture-asset = XML som pekar på bilden
    if ($depth < 3 && strncmp(ltrim($b), '<roblox', 7) === 0 && strncmp($b, '<roblox!', 8) !== 0) {
        if (preg_match('~<url>[^<]*?(?:id=|rbxassetid://)(\d{1,15})~i', $b, $m) && $m[1] !== (string)$id) return fetch_asset($m[1], $depth + 1);
    }
    return $b;
}

$id = (string)($_GET['id'] ?? '');
if (!preg_match('/^\d{1,15}$/', $id)) bail(400, 'Bad asset id');
if (!is_dir(CACHE_DIR)) { @mkdir(CACHE_DIR, 0755, true); @file_put_contents(dirname(CACHE_DIR) . '/.htaccess', "Options -Indexes\n<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n"); }
$file = CACHE_DIR . '/' . $id . '.bin';
$body = null;
if (is_file($file) && filesize($file) > 0) $body = file_get_contents($file);
else {
    $body = fetch_asset($id);
    if ($body === null || $body === '') bail(404, 'Asset ' . $id . ' could not be downloaded (private, moderated, or not an asset you can access).');
    if (strlen($body) > MAX_ASSET) bail(413, 'Asset too large');
    if (is_dir(CACHE_DIR) && is_writable(CACHE_DIR)) @file_put_contents($file, $body, LOCK_EX);
}
header('Content-Type: ' . sniff($body));
header('Cache-Control: public, max-age=86400');
header('X-Content-Type-Options: nosniff');
header('Content-Length: ' . strlen($body));
echo $body;
