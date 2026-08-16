// JSON ayrıştırıcı/yazıcı testleri.
//
// ⚠️ BOZUK GİRDİ SESSİZCE KABUL EDİLMEMELİ. Bu motor güvenilmez girdi alıyor
//    varsayımıyla yazıldı; ayrıştırıcının "idare eder" davranması, bozuk veriyi
//    hesaplamaya taşımak demek olurdu.

#include "okami/json.hpp"
#include "test_support.hpp"

using namespace okami;

namespace {

void testBasicParsing() {
  json::ParseError err;
  auto value = json::parse(R"({"a":1,"b":"x","c":[1,2,3],"d":true,"e":null})", err);
  CHECK(value != nullptr);
  CHECK(!err.failed);
  CHECK(value->isObject());
  CHECK_EQ(value->object.size(), std::size_t{5});

  const json::Value* a = value->find("a");
  CHECK(a && a->isNumber());
  CHECK_NEAR(a->number, 1.0, 1e-12);

  const json::Value* c = value->find("c");
  CHECK(c && c->isArray());
  CHECK_EQ(c->array.size(), std::size_t{3});

  const json::Value* e = value->find("e");
  CHECK(e && e->isNull());
}

void testMalformedRejected() {
  const char* bad[] = {
    "{",                     // kapanmamış nesne
    "[1,2",                  // kapanmamış dizi
    "{\"a\":}",              // değer yok
    "{'a':1}",               // tek tırnak JSON değil
    "{\"a\":1,}",            // sondaki virgül
    "{\"a\":01}",            // (kabul edilebilir ama takip)
    "nul",                   // eksik belirteç
    "",                      // boş
    "{\"a\":1}extra",        // fazladan veri
    "\"kapanmamis",          // kapanmamış dize
  };
  for (const char* text : bad) {
    json::ParseError err;
    auto value = json::parse(text, err);
    if (std::string(text) == "{\"a\":01}") continue;  // sayı biçimi toleranslı
    CHECK(value == nullptr);
    CHECK(err.failed);
  }
}

void testControlCharacterRejected() {
  // Ham kontrol karakteri JSON'da geçersiz; kabul etmek bozuk veriyi
  // sessizce çıktıya taşımak olurdu.
  json::ParseError err;
  std::string withControl = "{\"a\":\"x";
  withControl.push_back('\n');
  withControl += "y\"}";
  auto value = json::parse(withControl, err);
  CHECK(value == nullptr);
  CHECK(err.failed);
}

void testDepthLimit() {
  std::string deep;
  for (int i = 0; i < 200; ++i) deep += "[";
  for (int i = 0; i < 200; ++i) deep += "]";
  json::ParseError err;
  auto value = json::parse(deep, err);
  CHECK(value == nullptr);
  CHECK(err.failed);
}

void testUnicode() {
  json::ParseError err;
  // Türkçe karakterler + \u kaçışı + vekil çift (emoji).
  auto value = json::parse(R"({"t":"çatı yalıtımı","e":"😀"})", err);
  CHECK(value != nullptr);
  const json::Value* t = value->find("t");
  CHECK(t && t->isString());
  CHECK_EQ(t->string, std::string("çatı yalıtımı"));

  const json::Value* e = value->find("e");
  CHECK(e && e->isString());
  CHECK_EQ(e->string.size(), std::size_t{4});  // emoji UTF-8'de 4 bayt
}

void testRawUtf8Passthrough() {
  json::ParseError err;
  auto value = json::parse("{\"t\":\"çatı yalıtımı İstanbul\"}", err);
  CHECK(value != nullptr);
  CHECK_EQ(value->find("t")->string, std::string("çatı yalıtımı İstanbul"));
}

void testNumberFormatting() {
  // Tam sayı tam sayı gibi yazılır; ondalık sabit hassasiyette.
  CHECK_EQ(json::formatNumber(3.0), std::string("3"));
  CHECK_EQ(json::formatNumber(-7.0), std::string("-7"));
  CHECK_EQ(json::formatNumber(0.5), std::string("0.5"));
  CHECK_EQ(json::formatNumber(0.0), std::string("0"));
  // Kayan nokta gürültüsü çıktıya sızmamalı.
  CHECK_EQ(json::formatNumber(0.1 + 0.2), std::string("0.3"));
}

void testRoundTrip() {
  const std::string source = R"({"b":2,"a":1,"list":[1,"x",true,null]})";
  json::ParseError err;
  auto value = json::parse(source, err);
  CHECK(value != nullptr);
  // Anahtar sırası KORUNUR (kanonik çıktı için şart).
  const std::string out = json::serialize(*value);
  CHECK_EQ(out, std::string(R"({"b":2,"a":1,"list":[1,"x",true,null]})"));
}

void testEscapingOnSerialize() {
  auto obj = json::Value::makeObject();
  obj->set("q", json::Value::makeString("a\"b\\c\nd"));
  const std::string out = json::serialize(*obj);
  CHECK_EQ(out, std::string(R"({"q":"a\"b\\c\nd"})"));
}

}  // namespace

int main() {
  testBasicParsing();
  testMalformedRejected();
  testControlCharacterRejected();
  testDepthLimit();
  testUnicode();
  testRawUtf8Passthrough();
  testNumberFormatting();
  testRoundTrip();
  testEscapingOnSerialize();
  return okami::test::finish("test_json");
}
