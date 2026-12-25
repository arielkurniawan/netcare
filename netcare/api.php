<?php
require __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
// Login tetap tersimpan 7 hari walau browser ditutup
ini_set('session.gc_maxlifetime', '604800');
session_set_cookie_params(['lifetime' => 604800, 'httponly' => true, 'samesite' => 'Lax']);
session_start();

const KOLOM = ['id', 'name', 'email', 'phone', 'address', 'package', 'status', 'bill', 'dueLabel',
    'period', 'paid', 'paidMethod', 'whatsapp', 'whatsappActive', 'password', 'paymentCode'];

function balas($data, $kode = 200) {
    http_response_code($kode);
    echo json_encode($data);
    exit;
}
function bersih($v) { return str_replace(['<', '>', '"'], '', (string) $v); }
function q($sql, $p = []) {
    global $db;
    $s = $db->prepare($sql);
    $s->execute($p);
    return $s;
}

// Koneksi; database dan tabel dibuat otomatis saat pertama kali dibuka
function sambung() {
    $opsi = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC];
    $dsn = 'mysql:host=' . DB_HOST . ';charset=utf8mb4';
    try {
        return new PDO($dsn . ';dbname=' . DB_NAME, DB_USER, DB_PASS, $opsi);
    } catch (PDOException $e) {
        if (($e->errorInfo[1] ?? $e->getCode()) != 1049) throw $e; // 1049 = database belum ada
        $pdo = new PDO($dsn, DB_USER, DB_PASS, $opsi);
        $pdo->exec('CREATE DATABASE `' . DB_NAME . '` CHARACTER SET utf8mb4');
        $pdo->exec('USE `' . DB_NAME . '`');
        return $pdo;
    }
}

function siapkanTabel() {
    global $db;
    if (q("SHOW TABLES LIKE 'paket'")->fetch()) return;
    $db->exec('CREATE TABLE IF NOT EXISTS pelanggan (
        `id` VARCHAR(20) PRIMARY KEY, `name` VARCHAR(100), `email` VARCHAR(100), `phone` VARCHAR(30),
        `address` VARCHAR(255), `package` VARCHAR(100), `status` VARCHAR(10), `bill` INT,
        `dueLabel` VARCHAR(30), `period` VARCHAR(30), `paid` TINYINT(1), `paidMethod` VARCHAR(20),
        `whatsapp` VARCHAR(30), `whatsappActive` TINYINT(1), `password` VARCHAR(100), `paymentCode` VARCHAR(30))');
    $db->exec('CREATE TABLE IF NOT EXISTS pengaduan (
        `id` VARCHAR(20) PRIMARY KEY, `customer_id` VARCHAR(20), `type` VARCHAR(50),
        `description` TEXT, `status` VARCHAR(20), `created` DATETIME DEFAULT CURRENT_TIMESTAMP)');
    $db->exec('CREATE TABLE IF NOT EXISTS wa_log (
        `no` INT AUTO_INCREMENT PRIMARY KEY, `time` VARCHAR(10), `phone` VARCHAR(30), `message` TEXT, `tag` VARCHAR(40))');

    $awal = [
        ['CUST-001', 'Muhammad Rizky', 'rizky@mail.com', '628123456789', 'Jl. Merdeka 10, Jepara', 'Paket Home 20 Mbps', 'aktif', 250000, '20 Nov 2026', 'November 2026', 0, '', '628123456789', 1, 'RZK-4821', 'NETCARE-001'],
        ['CUST-002', 'Sinta Wati', 'sinta.wati@mail.com', '628987654321', 'Jl. Ahmad Yani 5, Jepara', 'Paket Home 30 Mbps', 'aktif', 350000, '20 Des 2026', 'Desember 2026', 1, '', '628987654321', 1, 'SNT-7356', 'NETCARE-002'],
        ['CUST-003', 'Andi Prasetyo', 'andi.p@mail.com', '628176543210', 'Jl. Kartini 22, Jepara', 'Paket Home 50 Mbps', 'aktif', 475000, '18 Jan 2027', 'Januari 2027', 0, '', '628176543210', 1, 'AND-9104', 'NETCARE-003'],
    ];
    foreach ($awal as $baris) simpanPelanggan(array_combine(KOLOM, $baris));

    // Tabel paket dibuat paling akhir sebagai penanda penyiapan selesai
    $db->exec('CREATE TABLE paket (`name` VARCHAR(100) PRIMARY KEY, `price` INT)');
    foreach ([20 => 250000, 30 => 350000, 50 => 475000] as $mbps => $harga) {
        q('INSERT INTO paket VALUES (?, ?)', ["Paket Home $mbps Mbps", $harga]);
    }
}

function simpanPelanggan($c) {
    $nilai = [];
    foreach (KOLOM as $k) {
        if ($k === 'paid' || $k === 'whatsappActive') $nilai[] = empty($c[$k]) ? 0 : 1;
        elseif ($k === 'bill') $nilai[] = (int) ($c[$k] ?? 0);
        else $nilai[] = bersih($c[$k] ?? '');
    }
    $kolom = '`' . implode('`,`', KOLOM) . '`';
    $tanya = implode(',', array_fill(0, count(KOLOM), '?'));
    q("REPLACE INTO pelanggan ($kolom) VALUES ($tanya)", $nilai);
}

function ambilData() {
    $admin = $_SESSION['role'] === 'admin';
    $id = $_SESSION['id'] ?? '';
    $rows = $admin ? q('SELECT * FROM pelanggan ORDER BY LENGTH(id), id')->fetchAll()
                   : q('SELECT * FROM pelanggan WHERE id = ?', [$id])->fetchAll();
    foreach ($rows as &$r) {
        $r['bill'] = (int) $r['bill'];
        $r['paid'] = (bool) $r['paid'];
        $r['whatsappActive'] = (bool) $r['whatsappActive'];
    }
    $paket = q('SELECT name, price FROM paket ORDER BY price')->fetchAll();
    foreach ($paket as &$p) $p['price'] = (int) $p['price'];
    $tiket = $admin ? null : (q('SELECT * FROM pengaduan WHERE customer_id = ? ORDER BY created DESC, id DESC LIMIT 1', [$id])->fetch() ?: null);
    $wa = $admin ? q('SELECT `time`, phone, message, tag FROM wa_log ORDER BY no DESC LIMIT 30')->fetchAll() : [];
    return ['role' => $_SESSION['role'], 'customerId' => $id, 'customers' => $rows, 'pakets' => $paket, 'ticket' => $tiket, 'waHistory' => $wa];
}

try {
    $db = sambung();
    siapkanTabel();

    $aksi = $_GET['aksi'] ?? '';
    $in = [];
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) balas(['error' => 'Permintaan ditolak.'], 400);
        $in = json_decode(file_get_contents('php://input'), true) ?: [];
    } elseif ($aksi !== 'data') {
        balas(['error' => 'Permintaan ditolak.'], 405);
    }

    if ($aksi === 'login') {
        $identity = trim((string) ($in['identity'] ?? ''));
        $password = (string) ($in['password'] ?? '');
        if ($identity === ADMIN_EMAIL && $password === ADMIN_PASSWORD) {
            session_regenerate_id(true);
            $_SESSION = ['role' => 'admin'];
            balas(ambilData());
        }
        $cocok = null;
        foreach (q('SELECT id, name, password, status FROM pelanggan WHERE LOWER(id) = LOWER(?) OR LOWER(name) = LOWER(?)', [$identity, $identity]) as $c) {
            if ($c['password'] === $password) { $cocok = $c; break; }
        }
        if (!$cocok) balas(['error' => 'Nama/ID atau password tidak sesuai dengan data dari WhatsApp.'], 401);
        if ($cocok['status'] !== 'aktif') balas(['error' => 'Akun Anda sedang nonaktif. Hubungi admin NetCare.'], 403);
        session_regenerate_id(true);
        $_SESSION = ['role' => 'user', 'id' => $cocok['id']];
        balas(ambilData());
    }

    if ($aksi === 'logout') {
        $_SESSION = [];
        session_destroy();
        balas(['ok' => true]);
    }

    if (empty($_SESSION['role'])) balas(['error' => 'Silakan login.'], 401);
    if ($aksi === 'data') balas(ambilData());

    if ($aksi === 'simpan') {
        $db->beginTransaction();
        if ($_SESSION['role'] === 'admin') {
            foreach ($in['customers'] ?? [] as $c) simpanPelanggan($c);
            if (!empty($in['pakets'])) {
                q('DELETE FROM paket');
                foreach ($in['pakets'] as $p) q('INSERT INTO paket VALUES (?, ?)', [bersih($p['name']), (int) $p['price']]);
            }
        } else {
            // Pelanggan hanya boleh mengubah status bayar, pengaturan WA, dan pengaduannya sendiri
            $id = $_SESSION['id'];
            foreach ($in['customers'] ?? [] as $c) {
                if (($c['id'] ?? '') !== $id) continue;
                q('UPDATE pelanggan SET paid = GREATEST(paid, ?), paidMethod = ?, whatsappActive = ? WHERE id = ?',
                    [empty($c['paid']) ? 0 : 1, bersih($c['paidMethod'] ?? ''), empty($c['whatsappActive']) ? 0 : 1, $id]);
            }
            if (!empty($in['ticket'])) {
                $t = $in['ticket'];
                q('INSERT IGNORE INTO pengaduan (id, customer_id, type, description, status) VALUES (?, ?, ?, ?, ?)',
                    [bersih($t['id']), $id, bersih($t['type']), bersih($t['description']), 'Diproses']);
            }
        }
        foreach ($in['waBaru'] ?? [] as $w) {
            q('INSERT INTO wa_log (`time`, phone, message, tag) VALUES (?, ?, ?, ?)',
                [bersih($w['time']), bersih($w['phone']), str_replace(['<', '>'], '', $w['message']), bersih($w['tag'])]);
        }
        $db->commit();
        balas(['ok' => true]);
    }

    balas(['error' => 'Aksi tidak dikenal.'], 404);
} catch (Throwable $e) {
    error_log($e->getMessage());
    balas(['error' => 'Database bermasalah. Pastikan MySQL menyala dan config.php benar.'], 500);
}
