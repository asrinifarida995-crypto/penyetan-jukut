<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Jakarta');

require_once __DIR__ . '/config.php';

function sendJson(mixed $data, int $status = 200): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function getDb(): PDO {
    global $DB_HOST, $DB_NAME, $DB_USER, $DB_PASS;
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    try {
        $dsn = "mysql:host={$DB_HOST};dbname={$DB_NAME};charset=utf8mb4";
        $pdo = new PDO($dsn, $DB_USER, $DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        return $pdo;
    } catch (Throwable $e) {
        sendJson(['error' => 'Gagal terhubung ke database MySQL. Periksa config.php Anda.'], 500);
    }
}

function getAppSecret(PDO $pdo): string {
    static $secret = null;
    if (is_string($secret) && $secret !== '') {
        return $secret;
    }
    $stmt = $pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'session_secret' LIMIT 1");
    $stmt->execute();
    $row = $stmt->fetch();
    if ($row && !empty($row['setting_value'])) {
        $secret = (string) $row['setting_value'];
        return $secret;
    }
    $secret = bin2hex(random_bytes(32));
    $ins = $pdo->prepare(
        "INSERT INTO app_settings (setting_key, setting_value) VALUES ('session_secret', ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)"
    );
    $ins->execute([$secret]);
    return $secret;
}

function base64UrlEncode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string|false {
    $pad = strlen($data) % 4;
    if ($pad > 0) {
        $data .= str_repeat('=', 4 - $pad);
    }
    return base64_decode(strtr($data, '-_', '+/'), true);
}

function signToken(PDO $pdo, array $payload, int $ttlSeconds): string {
    $payload['exp'] = time() + $ttlSeconds;
    $encoded = base64UrlEncode(json_encode($payload, JSON_UNESCAPED_UNICODE));
    $sig = hash_hmac('sha256', $encoded, getAppSecret($pdo));
    return $encoded . '.' . $sig;
}

function verifyToken(PDO $pdo, ?string $token): ?array {
    if (!$token || !str_contains($token, '.')) {
        return null;
    }
    [$encoded, $sig] = explode('.', $token, 2);
    if (!$encoded || !$sig) {
        return null;
    }
    $expected = hash_hmac('sha256', $encoded, getAppSecret($pdo));
    if (!hash_equals($expected, $sig)) {
        return null;
    }
    $raw = base64UrlDecode($encoded);
    if ($raw === false) {
        return null;
    }
    $payload = json_decode($raw, true);
    if (!is_array($payload) || empty($payload['exp']) || time() > (int) $payload['exp']) {
        return null;
    }
    return $payload;
}

function extractBearerToken(): ?string {
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (!$auth && function_exists('getallheaders')) {
        $headers = getallheaders();
        foreach ($headers as $k => $v) {
            if (strtolower((string) $k) === 'authorization') {
                $auth = (string) $v;
                break;
            }
        }
    }
    if (str_starts_with($auth, 'Bearer ')) {
        return trim(substr($auth, 7));
    }
    return null;
}

function readJsonBody(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function getBaseUrl(): string {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    $scheme = $https ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/');
    return $scheme . '://' . $host . $scriptDir;
}

function toIsoUtc(?string $mysqlDatetime): ?string {
    if (!$mysqlDatetime) {
        return null;
    }
    $dt = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', $mysqlDatetime, new DateTimeZone('Asia/Jakarta'));
    if (!$dt) {
        return $mysqlDatetime;
    }
    return $dt->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.000\Z');
}

function formatOutletRow(array $row): array {
    return [
        'id' => $row['id'],
        'name' => $row['name'],
        'address' => $row['address'],
        'isOpen' => (bool) $row['is_open'],
        'openHours' => $row['open_hours'],
        'estimateMinutes' => $row['estimate_minutes'],
    ];
}

function formatMenuRow(array $row): array {
    $portionOpts = null;
    if (!empty($row['portion_options_json'])) {
        $decoded = json_decode((string) $row['portion_options_json'], true);
        if (is_array($decoded)) {
            $portionOpts = $decoded;
        }
    }
    return [
        'id' => $row['id'],
        'name' => $row['name'],
        'category' => $row['category'],
        'price' => (int) $row['price'],
        'description' => $row['description'],
        'imageUrl' => $row['image_url'],
        'badge' => $row['badge'],
        'inStock' => (bool) $row['in_stock'],
        'isActive' => (bool) $row['is_active'],
        'hasPortionOption' => (bool) $row['has_portion_option'],
        'portionLabel' => $row['portion_label'],
        'portionOptions' => $portionOpts,
        'hasSambalOption' => (bool) $row['has_sambal_option'],
        'hasDrinkOption' => (bool) $row['has_drink_option'],
    ];
}

function refreshExpiryIfNeeded(PDO $pdo, array &$orderRow): void {
    if ($orderRow['payment_status'] === 'PENDING' && !empty($orderRow['payment_expires_at'])) {
        $expTs = strtotime($orderRow['payment_expires_at']);
        if ($expTs !== false && time() > $expTs) {
            $stmt = $pdo->prepare("UPDATE orders SET payment_status = 'EXPIRED' WHERE id = ? AND payment_status = 'PENDING'");
            $stmt->execute([$orderRow['id']]);
            $orderRow['payment_status'] = 'EXPIRED';
        }
    }
}

function fetchOrderView(PDO $pdo, array $orderRow): array {
    global $WA_SELLER_NUMBER;
    refreshExpiryIfNeeded($pdo, $orderRow);

    $itemStmt = $pdo->prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC");
    $itemStmt->execute([$orderRow['id']]);
    $itemRows = $itemStmt->fetchAll();

    $items = array_map(function (array $it): array {
        $toppings = [];
        if (!empty($it['extra_toppings_json'])) {
            $decoded = json_decode((string) $it['extra_toppings_json'], true);
            if (is_array($decoded)) {
                $toppings = $decoded;
            }
        }
        return [
            'menuId' => $it['menu_id'],
            'name' => $it['name'],
            'category' => $it['category'],
            'quantity' => (int) $it['quantity'],
            'portion' => $it['portion'] ?: null,
            'sambal' => $it['sambal'] ?: null,
            'drinkName' => $it['drink_name'] ?: null,
            'drinkUpgradeFee' => (int) $it['drink_upgrade_fee'],
            'extraToppings' => $toppings,
            'notes' => $it['notes'] ?: null,
            'unitPrice' => (int) $it['unit_price'],
            'lineTotal' => (int) $it['line_total'],
        ];
    }, $itemRows);

    $address = (string) ($orderRow['outlet_address'] ?? '');
    if ($address === '') {
        $oStmt = $pdo->prepare("SELECT address FROM outlets WHERE id = ? LIMIT 1");
        $oStmt->execute([$orderRow['outlet_id']]);
        $oRow = $oStmt->fetch();
        $address = $oRow ? (string) $oRow['address'] : '';
    }

    $waNum = preg_replace('/[^0-9]/', '', (string) $WA_SELLER_NUMBER);
    if (str_starts_with($waNum, '0')) {
        $waNum = '62' . substr($waNum, 1);
    }

    return [
        'id' => $orderRow['id'],
        'orderCode' => $orderRow['order_code'],
        'accessToken' => $orderRow['access_token'],
        'queueNumber' => (int) $orderRow['queue_number'],
        'outletId' => $orderRow['outlet_id'],
        'outletName' => $orderRow['outlet_name'],
        'outletAddress' => $address,
        'orderType' => $orderRow['order_type'],
        'customerUserId' => $orderRow['customer_user_id'],
        'customerName' => $orderRow['customer_name'],
        'customerEmail' => $orderRow['customer_email'],
        'customerPhone' => $orderRow['customer_phone'],
        'subtotal' => (int) $orderRow['subtotal'],
        'serviceFee' => (int) $orderRow['service_fee'],
        'totalAmount' => (int) $orderRow['total_amount'],
        'kitchenStatus' => $orderRow['kitchen_status'],
        'items' => $items,
        'payment' => [
            'category' => $orderRow['payment_category'],
            'channel' => $orderRow['payment_channel'],
            'status' => $orderRow['payment_status'],
            'mode' => 'sandbox',
            'gatewayReference' => $orderRow['gateway_reference'],
            'vaNumber' => $orderRow['va_number'] ?: null,
            'qrString' => $orderRow['qr_string'] ?: null,
            'deeplinkUrl' => $orderRow['deeplink_url'] ?: null,
            'expiresAt' => toIsoUtc($orderRow['payment_expires_at']) ?? gmdate('Y-m-d\TH:i:s.000\Z'),
            'paidAt' => $orderRow['paid_at'] ? toIsoUtc($orderRow['paid_at']) : null,
        ],
        'createdAt' => toIsoUtc($orderRow['created_at']) ?? gmdate('Y-m-d\TH:i:s.000\Z'),
        'updatedAt' => toIsoUtc($orderRow['updated_at']) ?? gmdate('Y-m-d\TH:i:s.000\Z'),
        'waSellerNumber' => $waNum ?: '62895421850701',
    ];
}

function buildPaymentFields(string $orderCode, string $accessToken, string $category, string $channel): array {
    $expiresMysql = date('Y-m-d H:i:s', time() + 15 * 60);
    $ref = 'SBX-' . strtoupper(bin2hex(random_bytes(4)));

    if ($category === 'QRIS') {
        return [
            'payment_category' => 'QRIS',
            'payment_channel' => 'QRIS',
            'payment_status' => 'PENDING',
            'gateway_reference' => $ref,
            'va_number' => null,
            'qr_string' => getBaseUrl() . '/?order=' . $accessToken . '&qris_scan=1',
            'deeplink_url' => null,
            'payment_expires_at' => $expiresMysql,
        ];
    }

    if ($category === 'VA') {
        $prefixes = ['BCA' => '3901', 'BNI' => '8808', 'BRI' => '2621', 'Mandiri' => '8902', 'Permata' => '8560'];
        $prefix = $prefixes[$channel] ?? '8800';
        $digits = (string) random_int(1000000000, 9999999999);
        return [
            'payment_category' => 'VA',
            'payment_channel' => $channel,
            'payment_status' => 'PENDING',
            'gateway_reference' => $ref,
            'va_number' => $prefix . $digits,
            'qr_string' => null,
            'deeplink_url' => null,
            'payment_expires_at' => $expiresMysql,
        ];
    }

    return [
        'payment_category' => 'EWALLET',
        'payment_channel' => $channel,
        'payment_status' => 'PENDING',
        'gateway_reference' => $ref,
        'va_number' => null,
        'qr_string' => null,
        'deeplink_url' => getBaseUrl() . '/?order=' . $accessToken . '&qris_scan=1',
        'payment_expires_at' => $expiresMysql,
    ];
}

function requireAdmin(PDO $pdo): array {
    $payload = verifyToken($pdo, extractBearerToken());
    if (!$payload || ($payload['role'] ?? '') !== 'admin') {
        sendJson(['error' => 'Akses ditolak. Silakan login admin.'], 401);
    }
    return $payload;
}

// Parse Route
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$route = (string) ($_GET['route'] ?? '');
if ($route === '') {
    $uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $apiPos = strpos($uriPath, '/api/');
    $route = $apiPos !== false ? substr($uriPath, $apiPos) : $uriPath;
}
$route = '/' . ltrim($route, '/');

$pdo = getDb();

// 1. GET /api/catalog
if ($method === 'GET' && $route === '/api/catalog') {
    $outlets = array_map('formatOutletRow', $pdo->query('SELECT * FROM outlets ORDER BY id ASC')->fetchAll());
    $menu = array_map('formatMenuRow', $pdo->query('SELECT * FROM menu_items WHERE is_active = 1')->fetchAll());
    sendJson(['outlets' => $outlets, 'menuItems' => $menu]);
}

// 2. POST /api/auth/register
if ($method === 'POST' && $route === '/api/auth/register') {
    $body = readJsonBody();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');

    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 160) {
        sendJson(['error' => 'Format email tidak valid.'], 400);
    }
    if (strlen($password) < 6 || strlen($password) > 128) {
        sendJson(['error' => 'Password minimal 6 karakter.'], 400);
    }

    $chk = $pdo->prepare('SELECT id FROM customer_users WHERE email = ? LIMIT 1');
    $chk->execute([$email]);
    if ($chk->fetch()) {
        sendJson(['error' => 'Email sudah terdaftar. Silakan masuk dengan password Anda.'], 409);
    }

    $userId = 'usr_' . bin2hex(random_bytes(10));
    $hash = password_hash($password, PASSWORD_BCRYPT);
    $ins = $pdo->prepare('INSERT INTO customer_users (id, email, password_hash) VALUES (?, ?, ?)');
    $ins->execute([$userId, $email, $hash]);

    $token = signToken($pdo, ['sub' => $userId, 'role' => 'customer', 'email' => $email], 7 * 24 * 3600);
    sendJson([
        'token' => $token,
        'user' => ['id' => $userId, 'email' => $email, 'createdAt' => gmdate('Y-m-d\TH:i:s.000\Z')],
    ], 201);
}

// 3. POST /api/auth/login
if ($method === 'POST' && $route === '/api/auth/login') {
    $body = readJsonBody();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');

    $stmt = $pdo->prepare('SELECT * FROM customer_users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, (string) $user['password_hash'])) {
        sendJson(['error' => 'Email atau password salah.'], 401);
    }

    $token = signToken($pdo, ['sub' => $user['id'], 'role' => 'customer', 'email' => $user['email']], 7 * 24 * 3600);
    sendJson([
        'token' => $token,
        'user' => [
            'id' => $user['id'],
            'email' => $user['email'],
            'createdAt' => toIsoUtc($user['created_at']),
        ],
    ]);
}

// 4. GET /api/my-orders
if ($method === 'GET' && $route === '/api/my-orders') {
    $payload = verifyToken($pdo, extractBearerToken());
    if (!$payload || ($payload['role'] ?? '') !== 'customer') {
        sendJson(['error' => 'Silakan masuk terlebih dahulu.'], 401);
    }
    $stmt = $pdo->prepare(
        'SELECT * FROM orders WHERE customer_user_id = ? OR LOWER(customer_email) = LOWER(?) ORDER BY created_at DESC'
    );
    $stmt->execute([(string) $payload['sub'], (string) ($payload['email'] ?? '')]);
    $rows = $stmt->fetchAll();
    $orders = array_map(fn($r) => fetchOrderView($pdo, $r), $rows);
    sendJson(['orders' => $orders]);
}

// 5. POST /api/checkout (Wajib Login + COD hanya Makan Disini)
if ($method === 'POST' && $route === '/api/checkout') {
    $payload = verifyToken($pdo, extractBearerToken());
    if (!$payload || ($payload['role'] ?? '') !== 'customer') {
        sendJson(['error' => 'Anda harus masuk ke akun terlebih dahulu sebelum melakukan checkout.'], 401);
    }
    $uStmt = $pdo->prepare('SELECT id FROM customer_users WHERE id = ? LIMIT 1');
    $uStmt->execute([(string) $payload['sub']]);
    $authUser = $uStmt->fetch();
    if (!$authUser) {
        sendJson(['error' => 'Sesi akun tidak valid atau telah berakhir. Silakan masuk kembali.'], 401);
    }

    $body = readJsonBody();
    $outletId = trim((string) ($body['outletId'] ?? ''));
    $orderType = ($body['orderType'] ?? '') === 'Makan Disini' ? 'Makan Disini' : 'Bungkus';
    $customerName = trim((string) ($body['customerName'] ?? ''));
    $customerEmail = trim((string) ($body['customerEmail'] ?? ''));
    $customerPhone = trim((string) ($body['customerPhone'] ?? ''));
    $paymentCategory = (string) ($body['paymentCategory'] ?? '');
    $paymentChannel = trim((string) ($body['paymentChannel'] ?? ''));
    $rawItems = is_array($body['items'] ?? null) ? $body['items'] : [];

    $oStmt = $pdo->prepare('SELECT * FROM outlets WHERE id = ? LIMIT 1');
    $oStmt->execute([$outletId]);
    $outlet = $oStmt->fetch();
    if (!$outlet) {
        sendJson(['error' => 'Outlet tidak valid.'], 400);
    }
    if (!(bool) $outlet['is_open']) {
        sendJson(['error' => $outlet['name'] . ' sedang tutup sementara.'], 400);
    }

    if (strlen($customerName) < 2 || strlen($customerName) > 120) {
        sendJson(['error' => 'Nama pemesan minimal 2 karakter.'], 400);
    }
    if (!filter_var($customerEmail, FILTER_VALIDATE_EMAIL) || strlen($customerEmail) > 160) {
        sendJson(['error' => 'Format email tidak valid.'], 400);
    }
    $cleanedPhone = preg_replace('/[\s\-().]/', '', $customerPhone);
    if (!preg_match('/^(08|628|\+628)[0-9]{7,12}$/', $cleanedPhone)) {
        sendJson(['error' => 'Nomor WhatsApp harus format Indonesia (08xx / 62xx).'], 400);
    }

    $vaBanks = ['BCA', 'BNI', 'BRI', 'Mandiri', 'Permata'];
    $ewallets = ['GoPay', 'ShopeePay', 'DANA', 'OVO'];
    if (!in_array($paymentCategory, ['QRIS', 'VA', 'EWALLET', 'COD'], true)) {
        sendJson(['error' => 'Metode pembayaran tidak valid.'], 400);
    }
    if ($paymentCategory === 'COD' && $orderType !== 'Makan Disini') {
        sendJson(['error' => 'Pembayaran COD (bayar di tempat) hanya tersedia untuk pesanan Makan Disini.'], 400);
    }
    if ($paymentCategory === 'VA' && !in_array($paymentChannel, $vaBanks, true)) {
        sendJson(['error' => 'Pilihan bank Virtual Account tidak valid.'], 400);
    }
    if ($paymentCategory === 'EWALLET' && !in_array($paymentChannel, $ewallets, true)) {
        sendJson(['error' => 'Pilihan E-Wallet tidak valid.'], 400);
    }
    if (count($rawItems) === 0 || count($rawItems) > 50) {
        sendJson(['error' => 'Keranjang pesanan kosong atau melebihi batas.'], 400);
    }

    $menuRows = $pdo->query('SELECT * FROM menu_items WHERE is_active = 1')->fetchAll();
    $menuMap = [];
    foreach ($menuRows as $mr) {
        $menuMap[$mr['id']] = $mr;
    }

    $sambalOpts = ['Sambal Bawang', 'Sambal Trasi'];
    $freeDrinks = ['Esteh Manis', 'Teh Anget', 'Air Es', 'Air Hangat'];
    $upgradeDrinks = ['Es Jeruk', 'Jeruk Hangat', 'Es Good Day', 'Good Day Panas'];

    $orderItems = [];
    $subtotal = 0;

    foreach ($rawItems as $rawItem) {
        if (!is_array($rawItem)) {
            sendJson(['error' => 'Item pesanan tidak valid.'], 400);
        }
        $menuId = (string) ($rawItem['menuId'] ?? '');
        $qty = (int) ($rawItem['quantity'] ?? 0);
        if ($qty < 1 || $qty > 50 || !isset($menuMap[$menuId])) {
            sendJson(['error' => 'Terdapat menu atau jumlah yang tidak valid.'], 400);
        }
        $menu = $menuMap[$menuId];
        if (!(bool) $menu['in_stock']) {
            sendJson(['error' => 'Maaf, stok ' . $menu['name'] . ' sedang habis.'], 400);
        }

        $portion = null;
        if ((bool) $menu['has_portion_option'] && !empty($menu['portion_options_json'])) {
            $opts = json_decode((string) $menu['portion_options_json'], true);
            if (is_array($opts) && count($opts) > 0) {
                $reqPortion = trim((string) ($rawItem['portion'] ?? ''));
                $portion = in_array($reqPortion, $opts, true) ? $reqPortion : $opts[0];
            }
        }

        $sambal = null;
        if ((bool) $menu['has_sambal_option']) {
            $reqSambal = trim((string) ($rawItem['sambal'] ?? ''));
            $sambal = in_array($reqSambal, $sambalOpts, true) ? $reqSambal : 'Sambal Bawang';
        }

        $drinkName = null;
        $drinkUpgradeFee = 0;
        if ((bool) $menu['has_drink_option']) {
            $reqDrink = trim((string) ($rawItem['drinkName'] ?? ''));
            if (in_array($reqDrink, $upgradeDrinks, true)) {
                $drinkName = $reqDrink;
                $drinkUpgradeFee = 3000;
            } elseif (in_array($reqDrink, $freeDrinks, true)) {
                $drinkName = $reqDrink;
            } else {
                $drinkName = 'Esteh Manis';
            }
        }

        $resolvedToppings = [];
        $topIds = is_array($rawItem['extraToppings'] ?? null) ? array_unique($rawItem['extraToppings']) : [];
        foreach (array_slice($topIds, 0, 15) as $tId) {
            if (is_string($tId) && isset($menuMap[$tId])) {
                $tm = $menuMap[$tId];
                if ($tm['category'] === 'tambahan' && (bool) $tm['in_stock']) {
                    $resolvedToppings[] = ['menuId' => $tm['id'], 'name' => $tm['name'], 'price' => (int) $tm['price']];
                }
            }
        }

        $toppingsSum = array_reduce($resolvedToppings, fn($s, $t) => $s + (int) $t['price'], 0);
        $unitPrice = (int) $menu['price'] + $drinkUpgradeFee + $toppingsSum;
        $lineTotal = $unitPrice * $qty;
        $subtotal += $lineTotal;

        $rawNotes = trim((string) ($rawItem['notes'] ?? ''));
        $notes = function_exists('mb_substr') ? mb_substr($rawNotes, 0, 120) : substr($rawNotes, 0, 120);

        $orderItems[] = [
            'menuId' => $menu['id'],
            'name' => $menu['name'],
            'category' => $menu['category'],
            'quantity' => $qty,
            'portion' => $portion,
            'sambal' => $sambal,
            'drinkName' => $drinkName,
            'drinkUpgradeFee' => $drinkUpgradeFee,
            'extraToppings' => $resolvedToppings,
            'notes' => $notes !== '' ? $notes : null,
            'unitPrice' => $unitPrice,
            'lineTotal' => $lineTotal,
        ];
    }

    $serviceFee = $orderType === 'Bungkus' ? (int) round($subtotal * 0.05) : 0;
    $totalAmount = $subtotal + $serviceFee;

    $orderId = 'ord_' . bin2hex(random_bytes(12));
    $orderCode = 'PJ-' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(2)));
    $accessToken = bin2hex(random_bytes(24));

    $qStmt = $pdo->prepare('SELECT COUNT(*) AS cnt FROM orders WHERE outlet_id = ? AND DATE(created_at) = CURDATE()');
    $qStmt->execute([$outlet['id']]);
    $queueNumber = ((int) ($qStmt->fetch()['cnt'] ?? 0)) + 1;

    if ($paymentCategory === 'COD') {
        $payFields = [
            'payment_category' => 'COD',
            'payment_channel' => 'COD',
            'payment_status' => 'COD_UNPAID',
            'gateway_reference' => 'COD-' . $orderCode,
            'va_number' => null,
            'qr_string' => null,
            'deeplink_url' => null,
            'payment_expires_at' => date('Y-m-d H:i:s', time() + 24 * 3600),
        ];
    } else {
        $payFields = buildPaymentFields(
            $orderCode,
            $accessToken,
            $paymentCategory,
            $paymentCategory === 'QRIS' ? 'QRIS' : $paymentChannel
        );
    }

    $pdo->beginTransaction();
    try {
        $insOrd = $pdo->prepare(
            'INSERT INTO orders (
                id, order_code, access_token, queue_number, outlet_id, outlet_name, outlet_address,
                order_type, customer_user_id, customer_name, customer_email, customer_phone,
                subtotal, service_fee, total_amount, kitchen_status,
                payment_category, payment_channel, payment_status, gateway_reference,
                va_number, qr_string, deeplink_url, payment_expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $insOrd->execute([
            $orderId,
            $orderCode,
            $accessToken,
            $queueNumber,
            $outlet['id'],
            $outlet['name'],
            $outlet['address'],
            $orderType,
            $authUser['id'],
            $customerName,
            $customerEmail,
            $cleanedPhone,
            $subtotal,
            $serviceFee,
            $totalAmount,
            'Baru',
            $payFields['payment_category'],
            $payFields['payment_channel'],
            $payFields['payment_status'],
            $payFields['gateway_reference'],
            $payFields['va_number'],
            $payFields['qr_string'],
            $payFields['deeplink_url'],
            $payFields['payment_expires_at'],
        ]);

        $insItem = $pdo->prepare(
            'INSERT INTO order_items (
                `order_id`, `menu_id`, `name`, `category`, `quantity`, `portion`, `sambal`, `drink_name`,
                `drink_upgrade_fee`, `extra_toppings_json`, `notes`, `unit_price`, `line_total`
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($orderItems as $it) {
            $insItem->execute([
                $orderId,
                $it['menuId'],
                $it['name'],
                $it['category'],
                $it['quantity'],
                $it['portion'],
                $it['sambal'],
                $it['drinkName'],
                $it['drinkUpgradeFee'],
                json_encode($it['extraToppings'], JSON_UNESCAPED_UNICODE),
                $it['notes'],
                $it['unitPrice'],
                $it['lineTotal'],
            ]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        sendJson(['error' => 'Gagal menyimpan pesanan ke database: ' . $e->getMessage()], 500);
    }

    $sel = $pdo->prepare('SELECT * FROM orders WHERE id = ? LIMIT 1');
    $sel->execute([$orderId]);
    $createdRow = $sel->fetch();
    sendJson(['order' => fetchOrderView($pdo, $createdRow)], 201);
}

// 6. GET /api/orders/status/:token
if ($method === 'GET' && preg_match('#^/api/orders/status/([a-f0-9]{48})$#', $route, $m)) {
    $stmt = $pdo->prepare('SELECT * FROM orders WHERE access_token = ? LIMIT 1');
    $stmt->execute([$m[1]]);
    $row = $stmt->fetch();
    if (!$row) {
        sendJson(['error' => 'Pesanan tidak ditemukan.'], 404);
    }
    sendJson(['order' => fetchOrderView($pdo, $row)]);
}

// 7. POST /api/orders/:token/retry-payment
if ($method === 'POST' && preg_match('#^/api/orders/([a-f0-9]{48})/retry-payment$#', $route, $m)) {
    $stmt = $pdo->prepare('SELECT * FROM orders WHERE access_token = ? LIMIT 1');
    $stmt->execute([$m[1]]);
    $orderRow = $stmt->fetch();
    if (!$orderRow) {
        sendJson(['error' => 'Pesanan tidak ditemukan.'], 404);
    }
    if (in_array($orderRow['payment_status'], ['PAID', 'COD_UNPAID'], true)) {
        sendJson(['error' => 'Pesanan ini sudah terkonfirmasi.'], 400);
    }

    $body = readJsonBody();
    $paymentCategory = (string) ($body['paymentCategory'] ?? '');
    $paymentChannel = trim((string) ($body['paymentChannel'] ?? ''));
    if (!in_array($paymentCategory, ['QRIS', 'VA', 'EWALLET', 'COD'], true)) {
        sendJson(['error' => 'Metode pembayaran tidak valid.'], 400);
    }
    if ($paymentCategory === 'COD' && $orderRow['order_type'] !== 'Makan Disini') {
        sendJson(['error' => 'Pembayaran COD (bayar di tempat) hanya tersedia untuk pesanan Makan Disini.'], 400);
    }

    if ($paymentCategory === 'COD') {
        $payFields = [
            'payment_category' => 'COD',
            'payment_channel' => 'COD',
            'payment_status' => 'COD_UNPAID',
            'gateway_reference' => 'COD-' . $orderRow['order_code'],
            'va_number' => null,
            'qr_string' => null,
            'deeplink_url' => null,
            'payment_expires_at' => date('Y-m-d H:i:s', time() + 24 * 3600),
        ];
    } else {
        $payFields = buildPaymentFields(
            $orderRow['order_code'],
            $orderRow['access_token'],
            $paymentCategory,
            $paymentCategory === 'QRIS' ? 'QRIS' : $paymentChannel
        );
    }

    $upd = $pdo->prepare(
        'UPDATE orders SET
            payment_category = ?, payment_channel = ?, payment_status = ?, gateway_reference = ?,
            va_number = ?, qr_string = ?, deeplink_url = ?, payment_expires_at = ?
         WHERE id = ?'
    );
    $upd->execute([
        $payFields['payment_category'],
        $payFields['payment_channel'],
        $payFields['payment_status'],
        $payFields['gateway_reference'],
        $payFields['va_number'],
        $payFields['qr_string'],
        $payFields['deeplink_url'],
        $payFields['payment_expires_at'],
        $orderRow['id'],
    ]);

    $stmt->execute([$m[1]]);
    $updated = $stmt->fetch();
    sendJson(['order' => fetchOrderView($pdo, $updated)]);
}

// 8. POST /api/sandbox/simulate-webhook
if ($method === 'POST' && $route === '/api/sandbox/simulate-webhook') {
    $body = readJsonBody();
    $accessToken = (string) ($body['accessToken'] ?? '');
    $outcome = (string) ($body['outcome'] ?? '');
    if (!preg_match('/^[a-f0-9]{48}$/', $accessToken) || !in_array($outcome, ['paid', 'expired', 'failed'], true)) {
        sendJson(['error' => 'Permintaan simulasi tidak valid.'], 400);
    }

    $stmt = $pdo->prepare('SELECT * FROM orders WHERE access_token = ? LIMIT 1');
    $stmt->execute([$accessToken]);
    $orderRow = $stmt->fetch();
    if (!$orderRow) {
        sendJson(['error' => 'Pesanan tidak ditemukan.'], 404);
    }

    if ($orderRow['payment_status'] === 'PENDING') {
        $nextStatus = $outcome === 'paid' ? 'PAID' : ($outcome === 'expired' ? 'EXPIRED' : 'FAILED');
        $paidAt = $outcome === 'paid' ? date('Y-m-d H:i:s') : null;
        $upd = $pdo->prepare('UPDATE orders SET payment_status = ?, paid_at = ? WHERE id = ?');
        $upd->execute([$nextStatus, $paidAt, $orderRow['id']]);
        $stmt->execute([$accessToken]);
        $orderRow = $stmt->fetch();
    }

    sendJson(['order' => fetchOrderView($pdo, $orderRow)]);
}

// 9. Admin Auth Status & Login (Manual via tabel app_settings di database)
if ($method === 'GET' && $route === '/api/admin/auth-status') {
    sendJson(['mode' => 'claimed']);
}

if ($method === 'POST' && $route === '/api/admin/bootstrap') {
    sendJson(['error' => 'Setup admin otomatis dinonaktifkan. Isi admin_passcode_hash langsung di database.'], 403);
}

if ($method === 'POST' && $route === '/api/admin/login') {
    $stmt = $pdo->query(
        "SELECT setting_key, setting_value FROM app_settings
         WHERE setting_key = 'admin_passcode_hash' OR setting_key LIKE 'admin_passcode_%'"
    );
    $rows = $stmt->fetchAll();
    $activeRows = array_values(array_filter($rows, fn($r) => trim((string) ($r['setting_value'] ?? '')) !== ''));
    if (count($activeRows) === 0) {
        sendJson(['error' => 'Passcode admin belum diisi di database (tabel app_settings).'], 403);
    }
    $body = readJsonBody();
    $passcode = trim((string) ($body['passcode'] ?? ''));
    if ($passcode === '') {
        sendJson(['error' => 'Passcode admin wajib diisi.'], 400);
    }
    $matchedKey = null;
    foreach ($activeRows as $row) {
        $stored = trim((string) $row['setting_value']);
        $isMatch = false;
        if (str_starts_with($stored, '$2y$') || str_starts_with($stored, '$2a$') || str_starts_with($stored, '$argon2')) {
            $isMatch = password_verify($passcode, $stored);
        } elseif (str_starts_with($stored, 'sha256:')) {
            $isMatch = hash_equals(strtolower(substr($stored, 7)), hash('sha256', $passcode));
        } else {
            $isMatch = hash_equals($stored, $passcode);
        }
        if ($isMatch) {
            $matchedKey = (string) $row['setting_key'];
            break;
        }
    }
    if ($matchedKey === null) {
        sendJson(['error' => 'Passcode admin salah.'], 401);
    }
    $token = signToken($pdo, ['sub' => $matchedKey, 'role' => 'admin'], 12 * 3600);
    sendJson(['token' => $token]);
}

// 10. Protected Admin Routes
if ($method === 'GET' && $route === '/api/admin/orders') {
    requireAdmin($pdo);
    $outletId = (string) ($_GET['outletId'] ?? 'all');
    if ($outletId !== 'all') {
        $stmt = $pdo->prepare('SELECT * FROM orders WHERE outlet_id = ? ORDER BY created_at DESC');
        $stmt->execute([$outletId]);
    } else {
        $stmt = $pdo->query('SELECT * FROM orders ORDER BY created_at DESC');
    }
    $rows = $stmt->fetchAll();
    sendJson(['orders' => array_map(fn($r) => fetchOrderView($pdo, $r), $rows)]);
}

if ($method === 'PATCH' && preg_match('#^/api/admin/orders/([^/]+)/status$#', $route, $m)) {
    requireAdmin($pdo);
    $code = urldecode($m[1]);
    $stmt = $pdo->prepare('SELECT * FROM orders WHERE order_code = ? LIMIT 1');
    $stmt->execute([$code]);
    $row = $stmt->fetch();
    if (!$row) {
        sendJson(['error' => 'Pesanan tidak ditemukan.'], 404);
    }
    if (!in_array($row['payment_status'], ['PAID', 'COD_UNPAID'], true)) {
        sendJson(['error' => 'Pesanan belum dibayar atau bukan COD.'], 400);
    }
    $body = readJsonBody();
    $nextStatus = (string) ($body['kitchenStatus'] ?? '');
    if (!in_array($nextStatus, ['Baru', 'Diproses', 'Siap Diambil', 'Selesai'], true)) {
        sendJson(['error' => 'Status dapur tidak valid.'], 400);
    }
    $upd = $pdo->prepare('UPDATE orders SET kitchen_status = ? WHERE id = ?');
    $upd->execute([$nextStatus, $row['id']]);
    $stmt->execute([$code]);
    sendJson(['order' => fetchOrderView($pdo, $stmt->fetch())]);
}

if ($method === 'POST' && preg_match('#^/api/admin/orders/([^/]+)/confirm-cod$#', $route, $m)) {
    requireAdmin($pdo);
    $code = urldecode($m[1]);
    $stmt = $pdo->prepare('SELECT * FROM orders WHERE order_code = ? LIMIT 1');
    $stmt->execute([$code]);
    $row = $stmt->fetch();
    if (!$row) {
        sendJson(['error' => 'Pesanan tidak ditemukan.'], 404);
    }
    if ($row['payment_status'] !== 'COD_UNPAID') {
        sendJson(['error' => 'Pesanan ini tidak berstatus COD belum lunas.'], 400);
    }
    $upd = $pdo->prepare("UPDATE orders SET payment_status = 'PAID', paid_at = NOW() WHERE id = ?");
    $upd->execute([$row['id']]);
    $stmt->execute([$code]);
    sendJson(['order' => fetchOrderView($pdo, $stmt->fetch())]);
}

if ($method === 'GET' && $route === '/api/admin/menu') {
    requireAdmin($pdo);
    $items = array_map('formatMenuRow', $pdo->query('SELECT * FROM menu_items')->fetchAll());
    sendJson(['menuItems' => $items]);
}

if ($method === 'PATCH' && preg_match('#^/api/admin/menu/([^/]+)$#', $route, $m)) {
    requireAdmin($pdo);
    $id = urldecode($m[1]);
    $stmt = $pdo->prepare('SELECT * FROM menu_items WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $item = $stmt->fetch();
    if (!$item) {
        sendJson(['error' => 'Menu tidak ditemukan.'], 404);
    }
    $body = readJsonBody();
    $price = isset($body['price']) ? (int) round((float) $body['price']) : (int) $item['price'];
    if ($price < 500 || $price > 1000000) {
        sendJson(['error' => 'Harga tidak valid.'], 400);
    }
    $inStock = is_bool($body['inStock'] ?? null) ? ($body['inStock'] ? 1 : 0) : (int) $item['in_stock'];
    $isActive = is_bool($body['isActive'] ?? null) ? ($body['isActive'] ? 1 : 0) : (int) $item['is_active'];
    $imageUrl = (string) $item['image_url'];
    if (isset($body['imageUrl']) && is_string($body['imageUrl'])) {
        $trimmed = trim($body['imageUrl']);
        if ($trimmed !== '' && !preg_match('#^(https?://|/)#i', $trimmed)) {
            sendJson(['error' => 'URL gambar tidak valid.'], 400);
        }
        $imageUrl = $trimmed;
    }

    $upd = $pdo->prepare('UPDATE menu_items SET price = ?, in_stock = ?, is_active = ?, image_url = ? WHERE id = ?');
    $upd->execute([$price, $inStock, $isActive, $imageUrl, $id]);
    $stmt->execute([$id]);
    sendJson(['item' => formatMenuRow($stmt->fetch())]);
}

if ($method === 'GET' && $route === '/api/admin/outlets') {
    requireAdmin($pdo);
    $outlets = array_map('formatOutletRow', $pdo->query('SELECT * FROM outlets ORDER BY id ASC')->fetchAll());
    sendJson(['outlets' => $outlets]);
}

if ($method === 'PATCH' && preg_match('#^/api/admin/outlets/([^/]+)$#', $route, $m)) {
    requireAdmin($pdo);
    $id = urldecode($m[1]);
    $stmt = $pdo->prepare('SELECT * FROM outlets WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $outlet = $stmt->fetch();
    if (!$outlet) {
        sendJson(['error' => 'Outlet tidak ditemukan.'], 404);
    }
    $body = readJsonBody();
    $isOpen = is_bool($body['isOpen'] ?? null) ? ($body['isOpen'] ? 1 : 0) : (int) $outlet['is_open'];
    $upd = $pdo->prepare('UPDATE outlets SET is_open = ? WHERE id = ?');
    $upd->execute([$isOpen, $id]);
    $stmt->execute([$id]);
    sendJson(['outlet' => formatOutletRow($stmt->fetch())]);
}

if ($method === 'GET' && $route === '/api/admin/sales-summary') {
    requireAdmin($pdo);
    $todayKey = date('Y-m-d');
    $stmt = $pdo->query('SELECT * FROM orders WHERE DATE(created_at) = CURDATE()');
    $todayOrders = $stmt->fetchAll();

    $paidOrders = array_values(array_filter($todayOrders, fn($o) => $o['payment_status'] === 'PAID'));
    $pendingOrders = array_values(array_filter($todayOrders, fn($o) => in_array($o['payment_status'], ['PENDING', 'COD_UNPAID'], true)));
    $totalRevenue = array_reduce($paidOrders, fn($s, $o) => $s + (int) $o['total_amount'], 0);

    $outlets = $pdo->query('SELECT * FROM outlets ORDER BY id ASC')->fetchAll();
    $byOutlet = array_map(function ($outlet) use ($paidOrders) {
        $list = array_values(array_filter($paidOrders, fn($o) => $o['outlet_id'] === $outlet['id']));
        return [
            'outletId' => $outlet['id'],
            'outletName' => $outlet['name'],
            'ordersCount' => count($list),
            'revenue' => array_reduce($list, fn($s, $o) => $s + (int) $o['total_amount'], 0),
        ];
    }, $outlets);

    $itemMap = [];
    foreach ($paidOrders as $po) {
        $itStmt = $pdo->prepare('SELECT name, quantity, line_total FROM order_items WHERE order_id = ?');
        $itStmt->execute([$po['id']]);
        foreach ($itStmt->fetchAll() as $it) {
            $name = $it['name'];
            if (!isset($itemMap[$name])) {
                $itemMap[$name] = ['name' => $name, 'quantity' => 0, 'revenue' => 0];
            }
            $itemMap[$name]['quantity'] += (int) $it['quantity'];
            $itemMap[$name]['revenue'] += (int) $it['line_total'];
        }
    }
    usort($itemMap, fn($a, $b) => $b['quantity'] <=> $a['quantity']);

    sendJson([
        'summary' => [
            'date' => $todayKey,
            'totalRevenue' => $totalRevenue,
            'paidOrdersCount' => count($paidOrders),
            'pendingOrdersCount' => count($pendingOrders),
            'byOutlet' => $byOutlet,
            'topItems' => array_slice(array_values($itemMap), 0, 8),
        ],
    ]);
}

sendJson(['error' => 'Endpoint tidak ditemukan.'], 404);
