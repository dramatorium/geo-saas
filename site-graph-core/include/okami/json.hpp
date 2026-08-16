// Minimal, bağımlılıksız JSON okuyucu/yazıcı.
//
// ⚠️⚠️ NEDEN KENDİ AYRIŞTIRICIMIZ: bu motor izole bir CLI olarak, ağı olmayan
//    bir yapı ortamında derleniyor. Dış bir JSON kütüphanesi çekmek (vendor
//    dizini ya da paket yöneticisi) hem yapıyı ağa bağımlı kılar hem de bu
//    programın TEK sözü olan "kontrollü ve deterministik" iddiasını
//    zayıflatırdı. İhtiyacımız olan JSON alt kümesi küçük ve tam olarak
//    sözleşmede tanımlı.
//
// ⚠️ AYRIŞTIRICI SAVUNMACI: derinlik sınırı, dize uzunluğu sınırı ve toplam
//    düğüm sınırı var. Girdi güvenilmez kabul ediliyor (Node katmanı normalize
//    ediyor ama bu program tek başına da güvenli olmalı).
//
// ⚠️ ANAHTAR SIRASI KORUNUR (std::vector, std::map DEĞİL): çıktı kanonik
//    olmalı ve alan sırası sözleşmeye göre sabit kalmalı.

#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace okami::json {

// Ayrıştırıcı güvenlik sınırları.
inline constexpr int kMaxDepth = 64;
inline constexpr std::size_t kMaxStringLength = 4u * 1024u * 1024u;
inline constexpr std::size_t kMaxNodes = 4'000'000u;

enum class Type { Null, Bool, Number, String, Array, Object };

class Value;
using ValuePtr = std::unique_ptr<Value>;

class Value {
 public:
  Type type = Type::Null;
  bool boolean = false;
  double number = 0.0;
  std::string string;
  std::vector<ValuePtr> array;
  // Anahtar sırası KORUNUR; kanonik çıktı için gerekli.
  std::vector<std::pair<std::string, ValuePtr>> object;

  static ValuePtr makeNull();
  static ValuePtr makeBool(bool v);
  static ValuePtr makeNumber(double v);
  static ValuePtr makeString(std::string v);
  static ValuePtr makeArray();
  static ValuePtr makeObject();

  [[nodiscard]] bool isNull() const { return type == Type::Null; }
  [[nodiscard]] bool isObject() const { return type == Type::Object; }
  [[nodiscard]] bool isArray() const { return type == Type::Array; }
  [[nodiscard]] bool isString() const { return type == Type::String; }
  [[nodiscard]] bool isNumber() const { return type == Type::Number; }
  [[nodiscard]] bool isBool() const { return type == Type::Bool; }

  // Nesne alanı arar; yoksa nullptr.
  [[nodiscard]] const Value* find(const std::string& key) const;

  void set(std::string key, ValuePtr value);
  void push(ValuePtr value);
};

struct ParseError {
  bool failed = false;
  std::string message;
  std::size_t offset = 0;
};

// Metni ayrıştırır. Hata durumunda nullptr döner ve `error` doldurulur.
ValuePtr parse(const std::string& text, ParseError& error);

// Kanonik seri hâle getirme.
//
// ⚠️ SAYI BİÇİMİ SABİT: tam sayılar tam sayı olarak, ondalıklar 6 haneye
//    yuvarlanarak yazılır. Varsayılan `std::to_string` yerelden etkilenir
//    (virgüllü ondalık!) ve çıktı platformdan platforma değişirdi.
std::string serialize(const Value& value);

// Sayıyı deterministik biçimde yazar (test ve karşılaştırma için açık).
std::string formatNumber(double value);

}  // namespace okami::json
