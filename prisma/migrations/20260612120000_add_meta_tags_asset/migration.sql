-- SEO meta etiketleri asset tipi (tam SEO paketi — Faz 2): boost çıktısına
-- optimize title/meta description/Open Graph eklenir, AssetCache'te META_TAGS
-- olarak (JSON) saklanır, edge API servis eder, injector basar/değiştirir.
ALTER TYPE "AssetType" ADD VALUE IF NOT EXISTS 'META_TAGS';
