<?php
// Eklenti tamamen silinince temizlik.
defined('WP_UNINSTALL_PLUGIN') || exit;

delete_option('geo_saas_settings');
delete_transient('geo_saas_jsonld');
delete_transient('geo_saas_llmstxt');
delete_transient('geo_saas_coaching');
delete_transient('geo_saas_last_cache_purge');
