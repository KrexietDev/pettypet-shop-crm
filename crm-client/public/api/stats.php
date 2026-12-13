<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
$auth = require_auth();

$pdo = db();

$completedWhere = "LOWER(status) IN ('отримано', 'завершен', 'завершено')";

$orderStats = $pdo->query("
    SELECT
        COUNT(*) AS total_orders,
        COALESCE(SUM(CASE WHEN $completedWhere THEN 1 ELSE 0 END), 0) AS completed_orders,
        COALESCE(SUM(CASE WHEN $completedWhere THEN sum ELSE 0 END), 0) AS turnover,
        COALESCE(SUM(CASE WHEN $completedWhere THEN order_salary ELSE 0 END), 0) AS salary_accrued,
        COALESCE(SUM(CASE WHEN $completedWhere AND salary_status = 'paid' THEN order_salary ELSE 0 END), 0) AS salary_paid
    FROM orders
")->fetch();

$sideStats = $pdo->query("
    SELECT
        (SELECT COUNT(*) FROM clients) AS total_clients,
        (SELECT COUNT(*) FROM products) AS total_products,
        (SELECT COALESCE(SUM(amount), 0) FROM expenses) AS manual_expenses,
        (SELECT COUNT(*) FROM website_orders WHERE status = 'new') AS website_new,
        (SELECT COUNT(*) FROM website_orders WHERE status = 'processing') AS website_processing
")->fetch();

$totalOrders = (int)$orderStats['total_orders'];
$completedOrders = (int)$orderStats['completed_orders'];
$turnover = (float)$orderStats['turnover'];
$salaryAccrued = (float)$orderStats['salary_accrued'];
$salaryPaid = (float)$orderStats['salary_paid'];
$salaryUnpaid = $salaryAccrued - $salaryPaid;
$totalClients = (int)$sideStats['total_clients'];
$totalProducts = (int)$sideStats['total_products'];
$manualExpenses = (float)$sideStats['manual_expenses'];
$websiteOrdersNew = (int)$sideStats['website_new'];
$websiteOrdersProcessing = (int)$sideStats['website_processing'];

$salaryRows = $pdo->query("
    SELECT
        users.id,
        users.login,
        COALESCE(SUM(CASE WHEN LOWER(orders.status) IN ('отримано', 'завершен', 'завершено') THEN orders.order_salary ELSE 0 END), 0) AS earned,
        COALESCE(SUM(CASE WHEN LOWER(orders.status) IN ('отримано', 'завершен', 'завершено') AND orders.salary_status = 'paid' THEN orders.order_salary ELSE 0 END), 0) AS paid,
        COALESCE(SUM(CASE WHEN LOWER(orders.status) IN ('отримано', 'завершен', 'завершено') AND orders.salary_status <> 'paid' THEN orders.order_salary ELSE 0 END), 0) AS unpaid,
        SUM(CASE WHEN LOWER(orders.status) IN ('отримано', 'завершен', 'завершено') THEN 1 ELSE 0 END) AS orders_count
    FROM users
    LEFT JOIN orders ON orders.accepted_by_user_id = users.id
    GROUP BY users.id, users.login
    ORDER BY earned DESC, users.login ASC
")->fetchAll();

$currentUserId = (int)($auth['id'] ?? 0);
$mySalary = null;
foreach ($salaryRows as $row) {
    if ((int)$row['id'] === $currentUserId) {
        $mySalary = $row;
        break;
    }
}

json_response([
    'totalOrders' => $totalOrders,
    'totalClients' => $totalClients,
    'totalProducts' => $totalProducts,
    'totalSum' => $turnover,
    'turnover' => $turnover,
    'manualExpenses' => $manualExpenses,
    'expenses' => $manualExpenses + $salaryPaid,
    'salaryAccrued' => $salaryAccrued,
    'salaryPaid' => $salaryPaid,
    'salaryUnpaid' => $salaryUnpaid,
    'profit' => $turnover - $manualExpenses - $salaryPaid,
    'completedOrders' => $completedOrders,
    'websiteOrdersNew' => $websiteOrdersNew,
    'websiteOrdersProcessing' => $websiteOrdersProcessing,
    'salaryByUser' => array_map(fn($row) => [
        'id' => (int)$row['id'],
        'login' => $row['login'],
        'earned' => (float)$row['earned'],
        'paid' => (float)$row['paid'],
        'unpaid' => (float)$row['unpaid'],
        'ordersCount' => (int)$row['orders_count'],
    ], $salaryRows),
    'mySalary' => $mySalary ? [
        'id' => (int)$mySalary['id'],
        'login' => $mySalary['login'],
        'earned' => (float)$mySalary['earned'],
        'paid' => (float)$mySalary['paid'],
        'unpaid' => (float)$mySalary['unpaid'],
        'ordersCount' => (int)$mySalary['orders_count'],
    ] : null,
]);
