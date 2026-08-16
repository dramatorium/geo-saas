<?php
/**
 * Connector v2 signed HTTP client.
 *
 * Requests use the existing tenant edge bearer over HTTPS and bind every
 * method/path/body to an HMAC signature with timestamp + nonce replay inputs.
 * The key is never placed in a URL, body, log entry or response.
 *
 * @package Okami_Injector
 */

defined('ABSPATH') || exit;

if (!class_exists('Okami_Connector_Client', false)) {
    final class Okami_Connector_Client {
        const MAX_RESPONSE_BYTES = 8388608; // 8 MiB envelope; validated again per asset.

        /**
         * Recursively sort object/map keys while preserving JSON array order.
         *
         * @param mixed $value Input value.
         * @return mixed
         */
        private static function canonical_value($value) {
            if (is_object($value)) {
                $properties = get_object_vars($value);
                foreach (array_keys($properties) as $key) {
                    if (!preg_match('/^[\x20-\x7e]+$/', (string) $key)) {
                        return new WP_Error('okami_connector_json_key', 'Connector JSON anahtarları ASCII olmalı.');
                    }
                }
                ksort($properties, SORT_STRING);
                $object = new stdClass();
                foreach ($properties as $key => $item) {
                    $normalized = self::canonical_value($item);
                    if (is_wp_error($normalized)) {
                        return $normalized;
                    }
                    $object->{$key} = $normalized;
                }
                return $object;
            }

            if (!is_array($value)) {
                return $value;
            }

            if (self::is_list($value)) {
                $items = array();
                foreach ($value as $item) {
                    $normalized = self::canonical_value($item);
                    if (is_wp_error($normalized)) {
                        return $normalized;
                    }
                    $items[] = $normalized;
                }
                return $items;
            }

            foreach (array_keys($value) as $key) {
                if (!preg_match('/^[\x20-\x7e]+$/', (string) $key)) {
                    return new WP_Error('okami_connector_json_key', 'Connector JSON anahtarları ASCII olmalı.');
                }
            }
            ksort($value, SORT_STRING);
            $sorted = array();
            foreach ($value as $key => $item) {
                $normalized = self::canonical_value($item);
                if (is_wp_error($normalized)) {
                    return $normalized;
                }
                $sorted[$key] = $normalized;
            }
            return $sorted;
        }

        /**
         * PHP 7.4-compatible list check (array_is_list arrived in PHP 8.1).
         *
         * @param array $value Input array.
         * @return bool
         */
        private static function is_list($value) {
            $expected = 0;
            foreach ($value as $key => $_item) {
                if ($key !== $expected) {
                    return false;
                }
                $expected++;
            }
            return true;
        }

        /**
         * Produce the exact JSON representation used by the HMAC contract.
         *
         * @param mixed $body Request body.
         * @param bool  $root_object Force an empty/root map to JSON object form.
         * @return string|WP_Error
         */
        public static function canonical_json($body, $root_object = true) {
            $normalized = self::canonical_value($body);
            if (is_wp_error($normalized)) {
                return $normalized;
            }
            if ($root_object && is_array($normalized) && !self::is_list($normalized)) {
                $normalized = (object) $normalized;
            }
            if ($root_object && is_array($normalized) && empty($normalized)) {
                $normalized = new stdClass();
            }

            $flags = 0;
            if (defined('JSON_UNESCAPED_SLASHES')) {
                $flags |= JSON_UNESCAPED_SLASHES;
            }
            if (defined('JSON_UNESCAPED_UNICODE')) {
                $flags |= JSON_UNESCAPED_UNICODE;
            }
            if (defined('JSON_UNESCAPED_LINE_TERMINATORS')) {
                $flags |= JSON_UNESCAPED_LINE_TERMINATORS;
            }
            $json = function_exists('wp_json_encode')
                ? wp_json_encode($normalized, $flags)
                : json_encode($normalized, $flags);

            if (!is_string($json)) {
                return new WP_Error('okami_connector_json', 'Connector isteği kodlanamadı.');
            }
            return $json;
        }

        /**
         * Normalize and validate an API base as a canonical HTTP origin.
         * HTTPS is mandatory except for loopback development hosts.
         *
         * @param string $raw_base Configured API base.
         * @return string|WP_Error
         */
        public static function canonical_api_origin($raw_base) {
            $parts = wp_parse_url(trim((string) $raw_base));
            if (!is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
                return new WP_Error('okami_connector_origin', 'Connector API adresi geçersiz.');
            }

            $scheme = strtolower((string) $parts['scheme']);
            $host = strtolower(rtrim((string) $parts['host'], '.'));
            $loopback = in_array($host, array('localhost', '127.0.0.1', '::1'), true);
            if ($scheme !== 'https' && !($scheme === 'http' && $loopback)) {
                return new WP_Error('okami_connector_protocol', 'Connector API adresi HTTPS olmalı.');
            }
            if (!empty($parts['user']) || !empty($parts['pass']) || !empty($parts['query']) || !empty($parts['fragment'])) {
                return new WP_Error('okami_connector_origin_parts', 'Connector API adresi yalnız origin içermeli.');
            }
            $path = isset($parts['path']) ? trim((string) $parts['path']) : '';
            if ($path !== '' && $path !== '/') {
                return new WP_Error('okami_connector_origin_path', 'Connector API adresi path içermemeli.');
            }

            $port = isset($parts['port']) ? (int) $parts['port'] : null;
            $default_port = ($scheme === 'https') ? 443 : 80;
            $port_part = ($port && $port !== $default_port) ? ':' . $port : '';
            $host_part = strpos($host, ':') !== false ? '[' . trim($host, '[]') . ']' : $host;
            return $scheme . '://' . $host_part . $port_part;
        }

        /**
         * Return a cryptographically random, single-use request nonce.
         *
         * @return string
         */
        private static function nonce() {
            try {
                return bin2hex(random_bytes(16));
            } catch (Exception $exception) {
                return wp_generate_password(32, false, false);
            }
        }

        /**
         * Create a signed Connector v2 request.
         *
         * Canonical input:
         * METHOD\nPATH\nTIMESTAMP\nNONCE\nCANONICAL_JSON_BODY
         *
         * @param string $method HTTP method.
         * @param string $path Absolute request path (no query string).
         * @param mixed  $body JSON object body. GET is signed as {}.
         * @param array  $extra_headers Additional safe headers.
         * @param array  $settings Optional settings override.
         * @return array|WP_Error WordPress HTTP response.
         */
        public static function request($method, $path, $body = array(), $extra_headers = array(), $settings = null) {
            $method = strtoupper((string) $method);
            if (!in_array($method, array('GET', 'POST'), true) || !is_string($path) || substr($path, 0, 1) !== '/') {
                return new WP_Error('okami_connector_request', 'Connector isteği geçersiz.');
            }
            if (strpos($path, "\n") !== false || strpos($path, '?') !== false || strpos($path, '#') !== false) {
                return new WP_Error('okami_connector_path', 'Connector istek yolu geçersiz.');
            }

            $settings = is_array($settings) ? $settings : geo_saas_get_settings();
            $edge_key = isset($settings['api_key']) ? trim((string) $settings['api_key']) : '';
            if ($edge_key === '') {
                return new WP_Error('okami_connector_credentials', 'Connector kimlik bilgileri eksik.');
            }
            $origin = self::canonical_api_origin(isset($settings['api_base']) ? $settings['api_base'] : '');
            if (is_wp_error($origin)) {
                return $origin;
            }

            $json = self::canonical_json($method === 'GET' ? new stdClass() : $body, true);
            if (is_wp_error($json)) {
                return $json;
            }
            $timestamp = (string) time();
            $nonce = self::nonce();
            $canonical = $method . "\n" . $path . "\n" . $timestamp . "\n" . $nonce . "\n" . $json;
            $signature = hash_hmac('sha256', $canonical, $edge_key);

            $headers = array(
                'Accept'              => 'application/json',
                'x-edge-key'          => $edge_key,
                'x-okami-timestamp'   => $timestamp,
                'x-okami-nonce'       => $nonce,
                'x-okami-signature'   => $signature,
                'x-okami-installation'=> Okami_Connector_Manifest::installation_id(),
            );
            foreach ((array) $extra_headers as $name => $value) {
                if (is_string($name) && is_scalar($value) && strtolower($name) !== 'authorization') {
                    $headers[$name] = (string) $value;
                }
            }

            $args = array(
                'method'              => $method,
                'timeout'             => $method === 'GET' ? 5 : 4,
                'redirection'         => 0,
                'reject_unsafe_urls'  => true,
                'headers'             => $headers,
                'limit_response_size' => self::MAX_RESPONSE_BYTES,
            );
            if ($method === 'POST') {
                $args['headers']['Content-Type'] = 'application/json';
                $args['body'] = $json;
                $args['data_format'] = 'body';
            }

            // The bearer and HMAC travel only as HTTPS headers; never in URL/body.
            return wp_remote_request($origin . $path, $args);
        }
    }
}
