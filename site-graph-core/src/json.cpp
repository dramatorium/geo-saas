#include "okami/json.hpp"

#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <stdexcept>

namespace okami::json {

ValuePtr Value::makeNull() { auto v = std::make_unique<Value>(); v->type = Type::Null; return v; }
ValuePtr Value::makeBool(bool b) { auto v = std::make_unique<Value>(); v->type = Type::Bool; v->boolean = b; return v; }
ValuePtr Value::makeNumber(double n) { auto v = std::make_unique<Value>(); v->type = Type::Number; v->number = n; return v; }
ValuePtr Value::makeString(std::string s) { auto v = std::make_unique<Value>(); v->type = Type::String; v->string = std::move(s); return v; }
ValuePtr Value::makeArray() { auto v = std::make_unique<Value>(); v->type = Type::Array; return v; }
ValuePtr Value::makeObject() { auto v = std::make_unique<Value>(); v->type = Type::Object; return v; }

const Value* Value::find(const std::string& key) const {
  for (const auto& entry : object) {
    if (entry.first == key) return entry.second.get();
  }
  return nullptr;
}

void Value::set(std::string key, ValuePtr value) {
  object.emplace_back(std::move(key), std::move(value));
}

void Value::push(ValuePtr value) {
  array.emplace_back(std::move(value));
}

namespace {

class Parser {
 public:
  Parser(const std::string& text, ParseError& error) : text_(text), error_(error) {}

  ValuePtr run() {
    skipWhitespace();
    ValuePtr root = parseValue(0);
    if (!root) return nullptr;
    skipWhitespace();
    if (pos_ != text_.size()) {
      fail("JSON sonrasinda fazladan veri var");
      return nullptr;
    }
    return root;
  }

 private:
  const std::string& text_;
  ParseError& error_;
  std::size_t pos_ = 0;
  std::size_t nodes_ = 0;

  void fail(const std::string& message) {
    if (!error_.failed) {
      error_.failed = true;
      error_.message = message;
      error_.offset = pos_;
    }
  }

  bool budget() {
    if (++nodes_ > kMaxNodes) {
      fail("JSON dugum sayisi sinirini asti");
      return false;
    }
    return true;
  }

  void skipWhitespace() {
    while (pos_ < text_.size()) {
      const char c = text_[pos_];
      if (c == ' ' || c == '\t' || c == '\n' || c == '\r') { ++pos_; continue; }
      break;
    }
  }

  bool expect(char c) {
    if (pos_ < text_.size() && text_[pos_] == c) { ++pos_; return true; }
    fail(std::string("Beklenen karakter yok: ") + c);
    return false;
  }

  ValuePtr parseValue(int depth) {
    if (depth > kMaxDepth) { fail("JSON derinlik sinirini asti"); return nullptr; }
    if (!budget()) return nullptr;
    if (pos_ >= text_.size()) { fail("Beklenmeyen JSON sonu"); return nullptr; }

    switch (text_[pos_]) {
      case '{': return parseObject(depth);
      case '[': return parseArray(depth);
      case '"': {
        std::string s;
        if (!parseString(s)) return nullptr;
        return Value::makeString(std::move(s));
      }
      case 't':
        if (text_.compare(pos_, 4, "true") == 0) { pos_ += 4; return Value::makeBool(true); }
        fail("Gecersiz belirtec"); return nullptr;
      case 'f':
        if (text_.compare(pos_, 5, "false") == 0) { pos_ += 5; return Value::makeBool(false); }
        fail("Gecersiz belirtec"); return nullptr;
      case 'n':
        if (text_.compare(pos_, 4, "null") == 0) { pos_ += 4; return Value::makeNull(); }
        fail("Gecersiz belirtec"); return nullptr;
      default: return parseNumber();
    }
  }

  ValuePtr parseObject(int depth) {
    if (!expect('{')) return nullptr;
    auto obj = Value::makeObject();
    skipWhitespace();
    if (pos_ < text_.size() && text_[pos_] == '}') { ++pos_; return obj; }

    while (true) {
      skipWhitespace();
      std::string key;
      if (!parseString(key)) return nullptr;
      skipWhitespace();
      if (!expect(':')) return nullptr;
      skipWhitespace();
      ValuePtr value = parseValue(depth + 1);
      if (!value) return nullptr;
      obj->set(std::move(key), std::move(value));
      skipWhitespace();
      if (pos_ >= text_.size()) { fail("Kapanmamis nesne"); return nullptr; }
      if (text_[pos_] == ',') { ++pos_; continue; }
      if (text_[pos_] == '}') { ++pos_; return obj; }
      fail("Nesnede beklenmeyen karakter");
      return nullptr;
    }
  }

  ValuePtr parseArray(int depth) {
    if (!expect('[')) return nullptr;
    auto arr = Value::makeArray();
    skipWhitespace();
    if (pos_ < text_.size() && text_[pos_] == ']') { ++pos_; return arr; }

    while (true) {
      skipWhitespace();
      ValuePtr value = parseValue(depth + 1);
      if (!value) return nullptr;
      arr->push(std::move(value));
      skipWhitespace();
      if (pos_ >= text_.size()) { fail("Kapanmamis dizi"); return nullptr; }
      if (text_[pos_] == ',') { ++pos_; continue; }
      if (text_[pos_] == ']') { ++pos_; return arr; }
      fail("Dizide beklenmeyen karakter");
      return nullptr;
    }
  }

  // UTF-16 kod birimini UTF-8'e yazar (vekil çiftler dâhil).
  static void appendUtf8(std::string& out, uint32_t codepoint) {
    if (codepoint <= 0x7F) {
      out.push_back(static_cast<char>(codepoint));
    } else if (codepoint <= 0x7FF) {
      out.push_back(static_cast<char>(0xC0 | (codepoint >> 6)));
      out.push_back(static_cast<char>(0x80 | (codepoint & 0x3F)));
    } else if (codepoint <= 0xFFFF) {
      out.push_back(static_cast<char>(0xE0 | (codepoint >> 12)));
      out.push_back(static_cast<char>(0x80 | ((codepoint >> 6) & 0x3F)));
      out.push_back(static_cast<char>(0x80 | (codepoint & 0x3F)));
    } else {
      out.push_back(static_cast<char>(0xF0 | (codepoint >> 18)));
      out.push_back(static_cast<char>(0x80 | ((codepoint >> 12) & 0x3F)));
      out.push_back(static_cast<char>(0x80 | ((codepoint >> 6) & 0x3F)));
      out.push_back(static_cast<char>(0x80 | (codepoint & 0x3F)));
    }
  }

  bool parseHex4(uint32_t& out) {
    if (pos_ + 4 > text_.size()) { fail("Eksik \\u kacisi"); return false; }
    out = 0;
    for (int i = 0; i < 4; ++i) {
      const char c = text_[pos_ + static_cast<std::size_t>(i)];
      uint32_t digit;
      if (c >= '0' && c <= '9') digit = static_cast<uint32_t>(c - '0');
      else if (c >= 'a' && c <= 'f') digit = static_cast<uint32_t>(c - 'a' + 10);
      else if (c >= 'A' && c <= 'F') digit = static_cast<uint32_t>(c - 'A' + 10);
      else { fail("Gecersiz \\u kacisi"); return false; }
      out = (out << 4) | digit;
    }
    pos_ += 4;
    return true;
  }

  bool parseString(std::string& out) {
    if (!expect('"')) return false;
    out.clear();
    while (true) {
      if (pos_ >= text_.size()) { fail("Kapanmamis dize"); return false; }
      if (out.size() > kMaxStringLength) { fail("Dize uzunluk sinirini asti"); return false; }

      const unsigned char c = static_cast<unsigned char>(text_[pos_]);
      if (c == '"') { ++pos_; return true; }

      if (c == '\\') {
        ++pos_;
        if (pos_ >= text_.size()) { fail("Kapanmamis kacis"); return false; }
        const char esc = text_[pos_++];
        switch (esc) {
          case '"': out.push_back('"'); break;
          case '\\': out.push_back('\\'); break;
          case '/': out.push_back('/'); break;
          case 'b': out.push_back('\b'); break;
          case 'f': out.push_back('\f'); break;
          case 'n': out.push_back('\n'); break;
          case 'r': out.push_back('\r'); break;
          case 't': out.push_back('\t'); break;
          case 'u': {
            uint32_t cp = 0;
            if (!parseHex4(cp)) return false;
            // Vekil çift: yüksek vekil ise düşük vekili de oku.
            if (cp >= 0xD800 && cp <= 0xDBFF) {
              if (pos_ + 1 < text_.size() && text_[pos_] == '\\' && text_[pos_ + 1] == 'u') {
                pos_ += 2;
                uint32_t low = 0;
                if (!parseHex4(low)) return false;
                if (low >= 0xDC00 && low <= 0xDFFF) {
                  cp = 0x10000 + ((cp - 0xD800) << 10) + (low - 0xDC00);
                } else {
                  cp = 0xFFFD;  // eşleşmeyen vekil → değiştirme karakteri
                }
              } else {
                cp = 0xFFFD;
              }
            } else if (cp >= 0xDC00 && cp <= 0xDFFF) {
              cp = 0xFFFD;  // yalnız düşük vekil geçersiz
            }
            appendUtf8(out, cp);
            break;
          }
          default: fail("Bilinmeyen kacis"); return false;
        }
        continue;
      }

      // ⚠️ Ham kontrol karakteri JSON'da GEÇERSİZ. Kabul etmek, bozuk girdiyi
      //    sessizce yutup çıktıya taşımak olurdu.
      if (c < 0x20) { fail("Dizede ham kontrol karakteri"); return false; }

      out.push_back(text_[pos_]);
      ++pos_;
    }
  }

  ValuePtr parseNumber() {
    const std::size_t start = pos_;
    if (pos_ < text_.size() && (text_[pos_] == '-' || text_[pos_] == '+')) ++pos_;
    bool digits = false;
    while (pos_ < text_.size() && text_[pos_] >= '0' && text_[pos_] <= '9') { ++pos_; digits = true; }
    if (pos_ < text_.size() && text_[pos_] == '.') {
      ++pos_;
      while (pos_ < text_.size() && text_[pos_] >= '0' && text_[pos_] <= '9') { ++pos_; digits = true; }
    }
    if (digits && pos_ < text_.size() && (text_[pos_] == 'e' || text_[pos_] == 'E')) {
      ++pos_;
      if (pos_ < text_.size() && (text_[pos_] == '-' || text_[pos_] == '+')) ++pos_;
      bool expDigits = false;
      while (pos_ < text_.size() && text_[pos_] >= '0' && text_[pos_] <= '9') { ++pos_; expDigits = true; }
      if (!expDigits) { fail("Gecersiz sayi ussu"); return nullptr; }
    }
    if (!digits) { fail("Gecersiz sayi"); return nullptr; }

    const std::string slice = text_.substr(start, pos_ - start);
    // ⚠️ strtod YEREL'e duyarlı; program başında LC_NUMERIC "C" olarak
    //    sabitleniyor (main.cpp). Aksi hâlde "1.5" bazı yerellerde 1 okunurdu.
    const double value = std::strtod(slice.c_str(), nullptr);
    if (!std::isfinite(value)) { fail("Sonlu olmayan sayi"); return nullptr; }
    return Value::makeNumber(value);
  }
};

void escapeInto(const std::string& in, std::string& out) {
  out.push_back('"');
  for (const char raw : in) {
    const unsigned char c = static_cast<unsigned char>(raw);
    switch (c) {
      case '"': out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\b': out += "\\b"; break;
      case '\f': out += "\\f"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          std::array<char, 8> buf{};
          std::snprintf(buf.data(), buf.size(), "\\u%04x", c);
          out += buf.data();
        } else {
          out.push_back(raw);
        }
    }
  }
  out.push_back('"');
}

void serializeInto(const Value& value, std::string& out) {
  switch (value.type) {
    case Type::Null: out += "null"; break;
    case Type::Bool: out += value.boolean ? "true" : "false"; break;
    case Type::Number: out += formatNumber(value.number); break;
    case Type::String: escapeInto(value.string, out); break;
    case Type::Array: {
      out.push_back('[');
      for (std::size_t i = 0; i < value.array.size(); ++i) {
        if (i) out.push_back(',');
        serializeInto(*value.array[i], out);
      }
      out.push_back(']');
      break;
    }
    case Type::Object: {
      out.push_back('{');
      for (std::size_t i = 0; i < value.object.size(); ++i) {
        if (i) out.push_back(',');
        escapeInto(value.object[i].first, out);
        out.push_back(':');
        serializeInto(*value.object[i].second, out);
      }
      out.push_back('}');
      break;
    }
  }
}

}  // namespace

std::string formatNumber(double value) {
  if (!std::isfinite(value)) return "0";

  // Tam sayıysa tam sayı olarak yaz: "3" ile "3.000000" arasındaki fark golden
  // vektör karşılaştırmasında gürültü üretirdi.
  const double rounded = std::nearbyint(value);
  if (std::fabs(value - rounded) < 1e-12 && std::fabs(value) < 1e15) {
    std::array<char, 32> buf{};
    std::snprintf(buf.data(), buf.size(), "%lld", static_cast<long long>(rounded));
    return buf.data();
  }

  // ⚠️ SABİT 6 HANE: kayan nokta gürültüsü (0.30000000000000004) çıktıya
  //    sızmasın ve iki koşunun karşılaştırması bit-bit aynı olsun.
  std::array<char, 64> buf{};
  std::snprintf(buf.data(), buf.size(), "%.6f", value);
  std::string s = buf.data();
  // Sondaki sıfırları kırp ("0.500000" -> "0.5"), ama en az bir hane bırak.
  const std::size_t dot = s.find('.');
  if (dot != std::string::npos) {
    std::size_t last = s.size();
    while (last > dot + 2 && s[last - 1] == '0') --last;
    s.resize(last);
  }
  return s;
}

ValuePtr parse(const std::string& text, ParseError& error) {
  error = ParseError{};
  Parser parser(text, error);
  ValuePtr root = parser.run();
  if (error.failed) return nullptr;
  return root;
}

std::string serialize(const Value& value) {
  std::string out;
  out.reserve(1024);
  serializeInto(value, out);
  return out;
}

}  // namespace okami::json
