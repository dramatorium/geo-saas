<?php
/**
 * Connector v2 manifest validation, last-known-good state and receipt queue.
 *
 * @package Okami_Injector
 */

defined('ABSPATH') || exit;

if (!class_exists('Okami_Connector_Manifest', false)) {
    final class Okami_Connector_Manifest {
        const LKG_OPTION = 'geo_saas_connector_manifest_lkg';
        const STATE_OPTION = 'geo_saas_connector_state';
        const INSTALLATION_OPTION = 'geo_saas_connector_installation_id';
        const RECEIPTS_OPTION = 'geo_saas_connector_receipts';
        const CHECK_TRANSIENT = 'geo_saas_connector_manifest_checked';
        const RECEIPT_LOCK_TRANSIENT = 'geo_saas_connector_receipt_lock';
        const RETRY_HOOK = 'geo_saas_connector_retry_receipts';
        const MANIFEST_TTL = 300;
        const FAILURE_TTL = 60;
        const MAX_RECEIPTS = 20;

        /** Known, declarative asset types and hard byte limits. */
        private static $asset_limits = array(
            'JSON_LD'   => 1048576,
            'LLMS_TXT'  => 2097152,
            'META_TAGS' => 262144,
        );

        /** In-request memoization only; persistent LKG lives in an option. */
        private static $memory_manifest = null;
        private static $memory_loaded = false;

        /**
         * Stable, non-secret installation UUID.
         *
         * @return string
         */
        public static function installation_id() {
            $stored = get_option(self::INSTALLATION_OPTION, '');
            if (is_string($stored) && preg_match('/^[a-f0-9-]{32,36}$/i', $stored)) {
                return strtolower($stored);
            }
            $uuid = function_exists('wp_generate_uuid4') ? wp_generate_uuid4() : self::fallback_uuid();
            if (get_option(self::INSTALLATION_OPTION, null) === null) {
                add_option(self::INSTALLATION_OPTION, $uuid, '', 'no');
            } else {
                update_option(self::INSTALLATION_OPTION, $uuid, false);
            }
            return $uuid;
        }

        /** @return string */
        private static function fallback_uuid() {
            try {
                $bytes = random_bytes(16);
            } catch (Exception $exception) {
                $bytes = hash('sha256', uniqid('okami', true), true);
                $bytes = substr($bytes, 0, 16);
            }
            $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
            $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
            $hex = bin2hex($bytes);
            return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-' . substr($hex, 12, 4)
                . '-' . substr($hex, 16, 4) . '-' . substr($hex, 20, 12);
        }

        /**
         * Normalize an origin for strict site binding.
         *
         * @param string $raw URL.
         * @return string|false
         */
        private static function site_origin($raw) {
            $parts = wp_parse_url(trim((string) $raw));
            if (!is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
                return false;
            }
            $scheme = strtolower((string) $parts['scheme']);
            if (!in_array($scheme, array('http', 'https'), true)) {
                return false;
            }
            $host = strtolower(rtrim((string) $parts['host'], '.'));
            $port = isset($parts['port']) ? (int) $parts['port'] : null;
            $default_port = $scheme === 'https' ? 443 : 80;
            $port_part = ($port && $port !== $default_port) ? ':' . $port : '';
            $host_part = strpos($host, ':') !== false ? '[' . trim($host, '[]') . ']' : $host;
            return $scheme . '://' . $host_part . $port_part;
        }

        /** @param mixed $value @param int $max @return string */
        private static function text($value, $max) {
            return substr(trim(is_scalar($value) ? (string) $value : ''), 0, $max);
        }

        /**
         * Accept a direct manifest or `{manifest:{...}}` response envelope.
         * Every accepted byte has a declared size and SHA-256 digest.
         *
         * @param mixed $payload Decoded response.
         * @return array|WP_Error Normalized manifest.
         */
        public static function validate($payload) {
            if (is_array($payload) && isset($payload['manifest']) && is_array($payload['manifest'])) {
                $payload = $payload['manifest'];
            }
            if (!is_array($payload)) {
                return new WP_Error('okami_manifest_shape', 'Connector manifest biçimi geçersiz.');
            }

            $site_url = isset($payload['canonicalOrigin'])
                ? $payload['canonicalOrigin']
                : (isset($payload['siteUrl'])
                    ? $payload['siteUrl']
                    : (isset($payload['site_url']) ? $payload['site_url'] : (isset($payload['origin']) ? $payload['origin'] : '')));
            $manifest_origin = self::site_origin($site_url);
            $local_origin = self::site_origin(home_url('/'));
            if (!$manifest_origin || !$local_origin || !hash_equals($local_origin, $manifest_origin)) {
                return new WP_Error('okami_manifest_origin', 'Connector manifest site origin eşleşmedi.');
            }

            $protocol_version = isset($payload['protocolVersion'])
                ? (int) $payload['protocolVersion']
                : (isset($payload['schemaVersion']) ? (int) $payload['schemaVersion'] : 0);
            if ($protocol_version !== 2) {
                return new WP_Error('okami_manifest_protocol', 'Connector manifest protokol sürümü desteklenmiyor.');
            }

            $revision = self::text(isset($payload['revision']) ? $payload['revision'] : '', 160);
            $boost_run_id = self::text(
                isset($payload['boostRunId']) ? $payload['boostRunId'] : (isset($payload['boost_run_id']) ? $payload['boost_run_id'] : (isset($payload['deploymentId']) ? $payload['deploymentId'] : '')),
                160
            );
            if ($revision === '') {
                return new WP_Error('okami_manifest_identity', 'Connector manifest revision bilgisi eksik.');
            }

            $raw_assets = isset($payload['assets']) && is_array($payload['assets']) ? $payload['assets'] : null;
            if ($raw_assets === null) {
                return new WP_Error('okami_manifest_assets', 'Connector manifest asset listesi eksik.');
            }
            $assets = array();
            foreach ($raw_assets as $raw_asset) {
                if (!is_array($raw_asset)) {
                    return new WP_Error('okami_manifest_asset_shape', 'Connector asset biçimi geçersiz.');
                }
                $type = strtoupper(self::text(isset($raw_asset['assetType']) ? $raw_asset['assetType'] : (isset($raw_asset['type']) ? $raw_asset['type'] : ''), 40));
                if (!isset(self::$asset_limits[$type]) || isset($assets[$type])) {
                    return new WP_Error('okami_manifest_asset_type', 'Connector manifest bilinmeyen veya yinelenen asset içeriyor.');
                }
                $content = isset($raw_asset['content']) && is_string($raw_asset['content']) ? $raw_asset['content'] : null;
                if ($content === null) {
                    return new WP_Error('okami_manifest_asset_content', 'Connector asset içeriği geçersiz.');
                }
                $actual_bytes = strlen($content);
                $declared_bytes = isset($raw_asset['bytes']) ? (int) $raw_asset['bytes'] : (isset($raw_asset['size']) ? (int) $raw_asset['size'] : -1);
                if ($declared_bytes < 0 || $actual_bytes !== $declared_bytes || $actual_bytes > self::$asset_limits[$type]) {
                    return new WP_Error('okami_manifest_asset_size', 'Connector asset boyutu doğrulanamadı.');
                }
                $declared_hash = strtolower(self::text(isset($raw_asset['sha256']) ? $raw_asset['sha256'] : (isset($raw_asset['hash']) ? $raw_asset['hash'] : ''), 64));
                $actual_hash = hash('sha256', $content);
                if (!preg_match('/^[a-f0-9]{64}$/', $declared_hash) || !hash_equals($actual_hash, $declared_hash)) {
                    return new WP_Error('okami_manifest_asset_hash', 'Connector asset özeti doğrulanamadı.');
                }
                $version = isset($raw_asset['version']) ? $raw_asset['version'] : null;
                if (!is_int($version) || $version < 0) {
                    return new WP_Error('okami_manifest_asset_version', 'Connector asset sürümü geçersiz.');
                }
                $assets[$type] = array(
                    'assetType' => $type,
                    'version'   => $version,
                    'sha256'    => $actual_hash,
                    'bytes'     => $actual_bytes,
                    'content'   => $content,
                );
            }

            return array(
                'protocolVersion' => 2,
                'tenantId'      => self::text(isset($payload['tenantId']) ? $payload['tenantId'] : '', 160),
                'siteUrl'       => $manifest_origin,
                'revision'      => $revision,
                'boostRunId'    => $boost_run_id,
                'assets'        => array_values($assets),
                'validatedAt'   => gmdate('c'),
            );
        }

        /** @return array|null */
        private static function lkg() {
            if (self::$memory_loaded) {
                return self::$memory_manifest;
            }
            self::$memory_loaded = true;
            $stored = get_option(self::LKG_OPTION, null);
            // Options can outlive a domain/protocol change. Revalidate the
            // persisted bytes before every process starts serving them.
            $validated = is_array($stored) ? self::validate($stored) : null;
            self::$memory_manifest = is_wp_error($validated) ? null : $validated;
            return self::$memory_manifest;
        }

        /** @param array $manifest @param string $etag @return void */
        private static function persist_lkg($manifest, $etag) {
            if (get_option(self::LKG_OPTION, null) === null) {
                add_option(self::LKG_OPTION, $manifest, '', 'no');
            } else {
                update_option(self::LKG_OPTION, $manifest, false);
            }
            $previous_state = get_option(self::STATE_OPTION, array());
            $state = array_merge(is_array($previous_state) ? $previous_state : array(), array(
                'etag'          => substr((string) $etag, 0, 200),
                'revision'      => $manifest['revision'],
                'boostRunId'    => $manifest['boostRunId'],
                'lastSuccessAt' => gmdate('c'),
                'lastError'     => null,
            ));
            if (get_option(self::STATE_OPTION, null) === null) {
                add_option(self::STATE_OPTION, $state, '', 'no');
            } else {
                update_option(self::STATE_OPTION, $state, false);
            }
            self::$memory_manifest = $manifest;
            self::$memory_loaded = true;
        }

        /** Record only a bounded operational code; never credentials or response bodies. */
        private static function record_failure($code) {
            $state = get_option(self::STATE_OPTION, array());
            $state = is_array($state) ? $state : array();
            $state['lastError'] = substr((string) $code, 0, 120);
            $state['lastFailureAt'] = gmdate('c');
            update_option(self::STATE_OPTION, $state, false);
            set_transient(self::CHECK_TRANSIENT, 'failed', self::FAILURE_TTL);
        }

        /**
         * Pull a signed manifest with conditional ETag revalidation.
         * Failures always return the last-known-good value.
         *
         * @param bool $force Ignore the short poll cache.
         * @return array|null
         */
        public static function get($force = false) {
            $lkg = self::lkg();
            if (!geo_saas_is_active()) {
                return null;
            }
            $settings = geo_saas_get_settings();
            $tenant_id = isset($settings['tenant_id']) ? trim((string) $settings['tenant_id']) : '';
            if ($tenant_id === '') {
                return null;
            }
            if (is_array($lkg)
                && (empty($lkg['tenantId']) || !hash_equals($tenant_id, (string) $lkg['tenantId']))) {
                // Never cross tenant boundaries, including when settings were
                // changed through WP-CLI and bypassed the settings form hook.
                $lkg = null;
                self::$memory_manifest = null;
                delete_option(self::LKG_OPTION);
                delete_option(self::STATE_OPTION);
                delete_option(self::RECEIPTS_OPTION);
            }
            if (!$force && get_transient(self::CHECK_TRANSIENT) !== false) {
                return $lkg;
            }
            $path = '/api/v1/edge/connector/' . rawurlencode($tenant_id) . '/manifest';
            $state = get_option(self::STATE_OPTION, array());
            $headers = array();
            if (is_array($lkg) && is_array($state) && !empty($state['etag'])) {
                $headers['If-None-Match'] = (string) $state['etag'];
            }
            $response = Okami_Connector_Client::request('GET', $path, new stdClass(), $headers, $settings);
            if (is_wp_error($response)) {
                self::record_failure($response->get_error_code());
                return $lkg;
            }

            $code = (int) wp_remote_retrieve_response_code($response);
            if ($code === 304 && is_array($lkg)) {
                set_transient(self::CHECK_TRANSIENT, 'not-modified', self::MANIFEST_TTL);
                return $lkg;
            }
            if ($code === 401 || $code === 403 || $code === 410) {
                // Explicit revocation/authorization loss is not an outage.
                // Fail closed so a revoked key or plan downgrade cannot keep
                // serving paid assets indefinitely from the LKG.
                self::clear(false);
                self::record_failure('http_' . $code);
                return null;
            }
            if ($code !== 200) {
                self::record_failure('http_' . $code);
                return $lkg;
            }

            $decoded = json_decode((string) wp_remote_retrieve_body($response), true);
            $manifest = self::validate($decoded);
            if (is_wp_error($manifest)) {
                self::record_failure($manifest->get_error_code());
                return $lkg;
            }
            if ($manifest['tenantId'] === '' || !hash_equals($tenant_id, $manifest['tenantId'])) {
                self::record_failure('okami_manifest_tenant');
                return $lkg;
            }

            $etag = wp_remote_retrieve_header($response, 'etag');
            if (!is_string($etag) || $etag === '') {
                $etag = '"' . hash('sha256', $manifest['revision'] . '|' . $manifest['boostRunId']) . '"';
            }
            $deployment_changed = !is_array($lkg)
                || !isset($lkg['revision'], $lkg['boostRunId'])
                || !hash_equals((string) $lkg['revision'], (string) $manifest['revision'])
                || !hash_equals((string) $lkg['boostRunId'], (string) $manifest['boostRunId']);
            self::persist_lkg($manifest, $etag);
            set_transient(self::CHECK_TRANSIENT, 'fresh', self::MANIFEST_TTL);

            // Revalidating an unchanged manifest should not churn every page/CDN
            // cache. Only a new revision changes the locally served asset set.
            $purge_result = $deployment_changed && function_exists('geo_saas_purge_page_cache')
                ? geo_saas_purge_page_cache()
                : array();
            // A legacy/manual asset state may legitimately have no matching
            // BoostRun. It can still be served safely, but there is no deployment
            // identity against which an immutable receipt can be recorded.
            if ($manifest['boostRunId'] !== '') {
                self::queue_stored_receipt($manifest, $purge_result);
            }
            return $manifest;
        }

        /**
         * Expose a validated manifest asset to the legacy rendering layer.
         *
         * @param string $asset_type Asset type.
         * @return array|null
         */
        public static function asset($asset_type) {
            $type = strtoupper((string) $asset_type);
            if (!isset(self::$asset_limits[$type])) {
                return null;
            }
            $manifest = self::get(false);
            if (!is_array($manifest) || empty($manifest['assets']) || !is_array($manifest['assets'])) {
                return null;
            }
            foreach ($manifest['assets'] as $asset) {
                if (is_array($asset) && isset($asset['assetType']) && $asset['assetType'] === $type) {
                    return $asset;
                }
            }
            return null;
        }

        /** @return array */
        private static function seo_plugins() {
            $plugins = array();
            if (defined('RANK_MATH_VERSION') || class_exists('RankMath')) {
                $plugins[] = 'Rank Math';
            }
            if (defined('WPSEO_VERSION') || class_exists('WPSEO_Options')) {
                $plugins[] = 'Yoast SEO';
            }
            if (defined('AIOSEO_VERSION') || class_exists('AIOSEO\\Plugin\\AIOSEO')) {
                $plugins[] = 'All in One SEO';
            }
            if (defined('SEOPRESS_VERSION') || defined('SEOPRESS_PRO_VERSION')) {
                $plugins[] = 'SEOPress';
            }
            if (defined('THE_SEO_FRAMEWORK_VERSION')) {
                $plugins[] = 'The SEO Framework';
            }
            return array_values(array_unique($plugins));
        }

        /** @return array */
        private static function capabilities() {
            return array(
                'connectorManifestV2' => true,
                'signedReceipts'      => true,
                'lastKnownGood'       => true,
                'jsonLd'              => true,
                'llmsTxt'             => true,
                'metaTags'            => true,
                'pageSchemaOverride'  => true,
                'contentDrafts'       => true,
                'aiReferralTracking'  => true,
                'aiCrawlerTracking'   => true,
                'conversionTracking'  => true,
            );
        }

        /** @param array $purge_result @return bool */
        private static function cache_purged($purge_result) {
            if (!is_array($purge_result)) {
                return false;
            }
            if (!empty($purge_result['succeeded'])) {
                return true;
            }
            return empty($purge_result['attempted']) && empty($purge_result['failed']);
        }

        /** @param array $manifest @param array $purge_result @return void */
        private static function queue_stored_receipt($manifest, $purge_result) {
            $installation_id = self::installation_id();
            $asset_receipts = array();
            foreach ((array) $manifest['assets'] as $asset) {
                $asset_receipts[] = array(
                    'assetType' => $asset['assetType'],
                    'version'   => $asset['version'],
                    'bytes'     => $asset['bytes'],
                    'sha256'    => $asset['sha256'],
                    'status'    => 'STORED',
                );
            }
            $fingerprint = $installation_id . '|' . $manifest['boostRunId'] . '|' . $manifest['revision'];
            foreach ($asset_receipts as $asset) {
                $fingerprint .= '|' . $asset['assetType'] . ':' . $asset['version'] . ':' . $asset['sha256'];
            }
            $idempotency_key = 'wp-stored-' . hash('sha256', $fingerprint);
            $body = array(
                'idempotencyKey' => $idempotency_key,
                'installationId' => $installation_id,
                'revision'       => $manifest['revision'],
                'status'         => 'STORED',
                'storedAt'       => gmdate('c'),
                'siteUrl'        => home_url('/'),
                'plugin'         => array(
                    /* ⚠️ YEDEK BOŞ, SABİT SÜRÜM DEĞİL. Burada elle yazılmış bir
                       sürüm dördüncü kopya olur ve sabit güncellenince
                       eskiyerek YANLIŞ sürüm bildirir; hangisinin doğru
                       olduğu sunucudan anlaşılamaz. Sunucu tarafı boş dizeyi
                       `null`a çeviriyor (`optionalVersion`), yani boş yedek
                       "bilinmiyor" demek: yanlış sayı bildirmekten iyi. */
                    'version'    => defined('GEO_SAAS_VERSION') ? GEO_SAAS_VERSION : '',
                    'wpVersion'  => isset($GLOBALS['wp_version']) ? (string) $GLOBALS['wp_version'] : '',
                    'phpVersion' => PHP_VERSION,
                ),
                'assets'         => $asset_receipts,
                'capabilities'   => self::capabilities(),
                'diagnostics'    => array(
                    'cachePurged' => self::cache_purged($purge_result),
                    'seoPlugins'  => self::seo_plugins(),
                ),
            );
            $queue = get_option(self::RECEIPTS_OPTION, array());
            $queue = is_array($queue) ? $queue : array();
            $state = get_option(self::STATE_OPTION, array());
            if (is_array($state) && isset($state['lastReceiptKey'])
                && hash_equals((string) $state['lastReceiptKey'], $idempotency_key)) {
                return;
            }
            if (is_array($state) && isset($state['lastReceiptDropKey'])
                && hash_equals((string) $state['lastReceiptDropKey'], $idempotency_key)) {
                return;
            }
            // Preserve the exact first body (especially storedAt) across
            // ambiguous network failures. Replacing it would turn a successful
            // but unacknowledged POST into an idempotency conflict on retry.
            if (isset($queue[$idempotency_key])) {
                self::schedule_retry(5);
                return;
            }
            $settings = geo_saas_get_settings();
            $api_origin = Okami_Connector_Client::canonical_api_origin(
                isset($settings['api_base']) ? $settings['api_base'] : ''
            );
            $queue[$idempotency_key] = array(
                'tenantId'   => isset($settings['tenant_id']) ? (string) $settings['tenant_id'] : '',
                'apiOrigin'   => is_wp_error($api_origin) ? '' : $api_origin,
                'boostRunId' => $manifest['boostRunId'],
                'body'       => $body,
                'attempts'   => 0,
                'queuedAt'   => gmdate('c'),
            );
            if (count($queue) > self::MAX_RECEIPTS) {
                $queue = array_slice($queue, -self::MAX_RECEIPTS, null, true);
            }
            update_option(self::RECEIPTS_OPTION, $queue, false);
            self::schedule_retry(5);
        }

        /** @param int $delay Delay seconds. @return void */
        private static function schedule_retry($delay = 300) {
            if (!wp_next_scheduled(self::RETRY_HOOK)) {
                wp_schedule_single_event(time() + max(1, (int) $delay), self::RETRY_HOOK);
            }
        }

        /**
         * Send queued receipts. Failure is fail-open and remains queued.
         *
         * @return void
         */
        public static function flush_receipts() {
            if (!geo_saas_is_active() || get_transient(self::RECEIPT_LOCK_TRANSIENT) !== false) {
                return;
            }
            $queue = get_option(self::RECEIPTS_OPTION, array());
            if (!is_array($queue) || empty($queue)) {
                return;
            }
            set_transient(self::RECEIPT_LOCK_TRANSIENT, '1', 30);
            $settings = geo_saas_get_settings();
            $tenant_id = isset($settings['tenant_id']) ? trim((string) $settings['tenant_id']) : '';
            $api_origin = Okami_Connector_Client::canonical_api_origin(
                isset($settings['api_base']) ? $settings['api_base'] : ''
            );
            foreach ($queue as $key => $entry) {
                if (!is_array($entry) || empty($entry['boostRunId']) || !isset($entry['body']) || !is_array($entry['body'])) {
                    unset($queue[$key]);
                    continue;
                }
                if ((isset($entry['tenantId']) && !hash_equals((string) $entry['tenantId'], $tenant_id))
                    || (isset($entry['apiOrigin']) && !is_wp_error($api_origin)
                        && !hash_equals((string) $entry['apiOrigin'], (string) $api_origin))) {
                    unset($queue[$key]);
                    continue;
                }
                $path = '/api/v1/edge/connector/' . rawurlencode($tenant_id) . '/deployments/'
                    . rawurlencode((string) $entry['boostRunId']) . '/receipt';
                $response = Okami_Connector_Client::request(
                    'POST',
                    $path,
                    $entry['body'],
                    array('x-okami-idempotency-key' => (string) $key),
                    $settings
                );
                $code = is_wp_error($response) ? 0 : (int) wp_remote_retrieve_response_code($response);
                if ($code >= 200 && $code < 300) {
                    unset($queue[$key]);
                    $state = get_option(self::STATE_OPTION, array());
                    $state = is_array($state) ? $state : array();
                    $state['lastReceiptKey'] = (string) $key;
                    $state['lastReceiptRevision'] = isset($entry['body']['revision'])
                        ? (string) $entry['body']['revision']
                        : '';
                    $state['lastReceiptBoostRunId'] = (string) $entry['boostRunId'];
                    $state['lastReceiptAt'] = gmdate('c');
                    update_option(self::STATE_OPTION, $state, false);
                    continue;
                }
                // A signed permanent client error will not heal with retries.
                // Drop/dead-letter this stale entry and continue so a newer
                // deployment can never be blocked behind it. Auth/rate/server
                // failures remain queued for recovery.
                if (in_array($code, array(400, 404, 409, 410, 422), true)) {
                    unset($queue[$key]);
                    $state = get_option(self::STATE_OPTION, array());
                    $state = is_array($state) ? $state : array();
                    $state['lastReceiptDropKey'] = (string) $key;
                    $state['lastReceiptDropCode'] = $code;
                    $state['lastReceiptDropAt'] = gmdate('c');
                    update_option(self::STATE_OPTION, $state, false);
                    continue;
                }
                $queue[$key]['attempts'] = isset($entry['attempts']) ? min(100, (int) $entry['attempts'] + 1) : 1;
                $queue[$key]['lastAttemptAt'] = gmdate('c');
                break; // Preserve order and avoid a slow retry storm.
            }
            update_option(self::RECEIPTS_OPTION, $queue, false);
            delete_transient(self::RECEIPT_LOCK_TRANSIENT);
            if (!empty($queue)) {
                self::schedule_retry(300);
            }
        }

        /**
         * Remove credential-bound connector state. Installation ID is retained
         * across key rotations unless this is a full uninstall.
         *
         * @param bool $drop_installation Also remove installation UUID.
         * @return void
         */
        public static function clear($drop_installation = false) {
            delete_option(self::LKG_OPTION);
            delete_option(self::STATE_OPTION);
            delete_option(self::RECEIPTS_OPTION);
            delete_transient(self::CHECK_TRANSIENT);
            delete_transient(self::RECEIPT_LOCK_TRANSIENT);
            wp_clear_scheduled_hook(self::RETRY_HOOK);
            if ($drop_installation) {
                delete_option(self::INSTALLATION_OPTION);
            }
            self::$memory_manifest = null;
            self::$memory_loaded = true;
        }
    }
}
