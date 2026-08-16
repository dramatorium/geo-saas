<?php
// Eklenti tamamen silinince temizlik.
defined('WP_UNINSTALL_PLUGIN') || exit;

delete_option('geo_saas_settings');
delete_transient('geo_saas_jsonld');
delete_transient('geo_saas_llmstxt');
delete_transient('geo_saas_coaching');
delete_transient('geo_saas_last_cache_purge');
delete_option('geo_saas_connector_manifest_lkg');
delete_option('geo_saas_connector_state');
delete_option('geo_saas_connector_installation_id');
delete_option('geo_saas_connector_receipts');
delete_transient('geo_saas_connector_manifest_checked');
delete_transient('geo_saas_connector_receipt_lock');
wp_clear_scheduled_hook('geo_saas_connector_retry_receipts');
