// Okami Site Graph & Similarity Core — CLI giriş noktası.
//
// SÖZLEŞME:
//   stdin  : snapshot JSON (UTF-8)
//   stdout : YALNIZCA sonuç JSON (tek satır, makine-okur)
//   stderr : insan-okur tek satır log (SIR VE İÇERİK İÇERMEZ)
//   exit   : okami::ExitCode
//
// ⚠️⚠️ stdout'a BAŞKA HİÇBİR ŞEY YAZILMAZ. Tek bir "debug" printf, çağıran
//    tarafın JSON.parse'ını bozar ve motoru sessizce kullanılamaz hâle getirir.
//    Bu yüzden loglar bilerek stderr'e ayrıldı.
//
// ⚠️ ARGÜMAN ALMIYOR (dosya yolu, URL, bayrak yok). Alsaydı çağıran taraf
//    kullanıcı girdisini argümana koymaya heveslenirdi; argümansız bir sözleşme
//    o sınıfı tamamen kapatıyor.

#include <clocale>
#include <iostream>
#include <string>

#include "okami/engine.hpp"

int main(int argc, char** argv) {
  // ⚠️ YEREL "C" OLARAK SABİTLENİYOR. Aksi hâlde bazı yerellerde ondalık
  //    ayırıcı virgül olur; "0.85" → 0 okunur, PageRank tamamen bozulur ve
  //    hata hiçbir yerde görünmez. Determinizm iddiası bu satıra bağlı.
  std::setlocale(LC_ALL, "C");

  if (argc > 1) {
    std::cerr << "usage: okami-site-graph < snapshot.json > result.json\n";
    std::cerr << "argument_not_supported arg=" << (argv[1] ? "1" : "0") << "\n";
    return okami::kMalformedInput;
  }

  std::ios::sync_with_stdio(false);

  std::string input;
  {
    // Girdiyi parça parça okuyup sınırı AŞTIĞI ANDA duruyoruz: önce tamamını
    // belleğe alıp sonra bakmak, 10 GB'lık bir girdide süreci öldürürdü.
    constexpr std::size_t kChunk = 1u << 16;
    std::string buffer(kChunk, '\0');
    while (std::cin.read(buffer.data(), static_cast<std::streamsize>(kChunk)) || std::cin.gcount() > 0) {
      const std::size_t got = static_cast<std::size_t>(std::cin.gcount());
      if (input.size() + got > okami::kMaxInputBytes) {
        std::cerr << "input_too_large\n";
        return okami::kInputTooLarge;
      }
      input.append(buffer.data(), got);
      if (std::cin.eof()) break;
    }
  }

  try {
    const okami::RunResult result = okami::run(input);
    if (!result.logLine.empty()) std::cerr << result.logLine << "\n";
    if (result.exitCode == okami::kOk) {
      std::cout << result.output;
      std::cout.flush();
    }
    return result.exitCode;
  } catch (const std::exception& err) {
    // ⚠️ İSTİSNA MESAJI stderr'e, kısaltılmış. Girdi içeriği taşıyabilecek
    //    hiçbir şey yazılmıyor.
    std::cerr << "internal_error type=exception\n";
    (void)err;
    return okami::kInternalError;
  } catch (...) {
    std::cerr << "internal_error type=unknown\n";
    return okami::kInternalError;
  }
}
