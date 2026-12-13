<?php
// Self-checks for pure API helpers. Run: php tests/api.test.php
declare(strict_types=1);
putenv('CRM_CONFIG=' . __DIR__ . '/php-test-config.php');
$_SERVER['REQUEST_METHOD'] = 'GET';
ob_start();
require __DIR__ . '/../public/api/bootstrap.php';
ob_end_clean();

$failed = 0;
function check(string $name, $actual, $expected): void
{
    global $failed;
    if ($actual === $expected) { echo "ok   $name\n"; return; }
    $failed++;
    echo "FAIL $name\n  expected: " . var_export($expected, true) . "\n  actual:   " . var_export($actual, true) . "\n";
}

// clean_description_html: what the shop site renders with innerHTML
check('keeps editor markup', clean_description_html('<h2>T</h2><p><strong>a</strong> <i>b</i></p><ul><li>x</li></ul>'), '<h2>T</h2><p><strong>a</strong> <i>b</i></p><ul><li>x</li></ul>');
check('keeps callout class', clean_description_html('<p class="desc-callout"><b>!</b></p>'), '<p class="desc-callout"><b>!</b></p>');
check('drops script with body', clean_description_html('<p>a</p><script>alert(1)</script>'), '<p>a</p>');
check('drops img onerror', clean_description_html('<img src=x onerror=alert(1)>hi'), 'hi');
check('drops event attrs on allowed tags', clean_description_html('<p onmouseover=alert(1) style="x">a</p>'), '<p>a</p>');
check('drops javascript links', clean_description_html('<a href="javascript:alert(1)">a</a>'), 'a');
check('drops other classes', clean_description_html('<p class="evil">a</p>'), '<p>a</p>');

// money and discounts
check('money with spaces and comma', money_value('1 234,50 грн'), 1234.5);
check('percent discount', discount_amount('10%', 200.0), 20.0);
check('fixed discount', discount_amount('150', 200.0), 150.0);
check('discount clamped to total', discount_amount('500', 200.0), 200.0);
check('negative discount ignored', discount_amount('-50', 200.0), 0.0);

// sale pricing
check('sale percent wins', variant_prices(['price' => 100, 'salePercent' => 20, 'salePrice' => 90], true), ['price' => 80.0, 'oldPrice' => 100.0, 'percent' => 20.0]);
check('no sale outside window', variant_prices(['price' => 100, 'salePercent' => 20], false), ['price' => 100.0, 'oldPrice' => null, 'percent' => 0]);
check('sale price above price ignored', variant_prices(['price' => 100, 'salePrice' => 120], true), ['price' => 100.0, 'oldPrice' => null, 'percent' => 0]);

// dates
check('valid date', date_or_null('2026-02-28'), '2026-02-28');
check('impossible date rejected', date_or_null('2026-02-30'), null);
check('datetime-local accepted', datetime_or_null('2026-10-31T18:00'), '2026-10-31 18:00:00');

echo $failed ? "\n$failed failed\n" : "\nall passed\n";
exit($failed ? 1 : 0);
