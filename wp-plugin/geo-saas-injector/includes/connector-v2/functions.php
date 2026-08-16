<?php
/**
 * Connector v2 bootstrap and public helper functions.
 *
 * @package Okami_Injector
 */

defined('ABSPATH') || exit;

require_once __DIR__ . '/class-okami-connector-manifest.php';
require_once __DIR__ . '/class-okami-connector-client.php';

/**
 * Get a normalized, cryptographically validated manifest asset.
 *
 * @param string $asset_type JSON_LD, LLMS_TXT or META_TAGS.
 * @return array|null
 */
function geo_saas_connector_asset($asset_type) {
    return Okami_Connector_Manifest::asset($asset_type);
}

/** @return array|null */
function geo_saas_connector_manifest() {
    return Okami_Connector_Manifest::get(false);
}

/**
 * Read one asset from an already-fetched manifest without causing another
 * manifest poll in the same render path.
 *
 * @param array|null $manifest Validated manifest.
 * @param string     $asset_type Asset type.
 * @return array|null
 */
function geo_saas_connector_asset_from_manifest($manifest, $asset_type) {
    $type = strtoupper((string) $asset_type);
    if (!is_array($manifest) || !isset($manifest['assets']) || !is_array($manifest['assets'])) {
        return null;
    }
    foreach ($manifest['assets'] as $asset) {
        if (is_array($asset) && isset($asset['assetType']) && $asset['assetType'] === $type) {
            return $asset;
        }
    }
    return null;
}

/** Clear all credential-bound cache/queue state without changing installation identity. */
function geo_saas_connector_clear_cache() {
    Okami_Connector_Manifest::clear(false);
}

/**
 * Detect a credential rotation without comparing or exposing secrets elsewhere.
 *
 * @param array $before Previous settings.
 * @param array $after New settings.
 * @return bool
 */
function geo_saas_connector_credentials_changed($before, $after) {
    foreach (array('api_base', 'tenant_id', 'api_key') as $key) {
        $old = isset($before[$key]) ? (string) $before[$key] : '';
        $new = isset($after[$key]) ? (string) $after[$key] : '';
        if (!hash_equals($old, $new)) {
            return true;
        }
    }
    return false;
}

add_action(Okami_Connector_Manifest::RETRY_HOOK, array('Okami_Connector_Manifest', 'flush_receipts'));

// Repair a lost cron schedule without performing a potentially multi-second
// receipt POST in a visitor's synchronous request path.
add_action('init', function () {
    $queue = get_option(Okami_Connector_Manifest::RECEIPTS_OPTION, array());
    if (is_array($queue) && !empty($queue)
        && !wp_next_scheduled(Okami_Connector_Manifest::RETRY_HOOK)) {
        wp_schedule_single_event(time() + 5, Okami_Connector_Manifest::RETRY_HOOK);
    }
}, 20);
