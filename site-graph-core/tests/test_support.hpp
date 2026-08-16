// Küçük test yardımcısı.
//
// ⚠️ Dış test çerçevesi (Catch2, GoogleTest) BİLEREK YOK: bu motor ağı olmayan
//    bir yapı ortamında derlenebilmeli. CTest zaten koşucu; ihtiyacımız olan
//    tek şey birkaç iddia makrosu.

#pragma once

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>

namespace okami::test {

inline int g_failures = 0;

inline void report(const char* file, int line, const std::string& message) {
  std::fprintf(stderr, "FAIL %s:%d  %s\n", file, line, message.c_str());
  ++g_failures;
}

inline int finish(const char* suite) {
  if (g_failures == 0) {
    std::fprintf(stderr, "ok %s\n", suite);
    return 0;
  }
  std::fprintf(stderr, "FAILED %s (%d)\n", suite, g_failures);
  return 1;
}

}  // namespace okami::test

#define CHECK(cond)                                                              \
  do {                                                                           \
    if (!(cond)) ::okami::test::report(__FILE__, __LINE__, "CHECK(" #cond ")");   \
  } while (0)

#define CHECK_EQ(a, b)                                                           \
  do {                                                                           \
    const auto lhs_ = (a);                                                       \
    const auto rhs_ = (b);                                                       \
    if (!(lhs_ == rhs_)) {                                                       \
      ::okami::test::report(__FILE__, __LINE__, "CHECK_EQ(" #a ", " #b ")");      \
    }                                                                            \
  } while (0)

#define CHECK_NEAR(a, b, eps)                                                    \
  do {                                                                           \
    const double lhs_ = static_cast<double>(a);                                  \
    const double rhs_ = static_cast<double>(b);                                  \
    if (std::fabs(lhs_ - rhs_) > (eps)) {                                        \
      ::okami::test::report(__FILE__, __LINE__,                                  \
        "CHECK_NEAR(" #a ", " #b ") got=" + std::to_string(lhs_)                 \
        + " want=" + std::to_string(rhs_));                                      \
    }                                                                            \
  } while (0)
