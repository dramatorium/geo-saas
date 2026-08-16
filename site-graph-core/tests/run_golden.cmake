# Golden vektör testi: derlenmiş CLI'yi gerçek girdiyle koşturur ve çıktıyı
# beklenen dosyayla karşılaştırır.
#
# ⚠️⚠️ `timings` ALANI KARŞILAŞTIRMA DIŞI. Süre her koşuda farklı; dâhil
#    edilseydi golden test HER ZAMAN düşerdi ve ekip onu devre dışı bırakırdı.
#    Bu yüzden çıktı karşılaştırmadan önce o alan kırpılıyor.
#
# ⚠️ Bu test motorun DIŞ SÖZLEŞMESİNİ kilitler: stdout'ta tek satır JSON,
#    stderr'de log, exit 0. Biri stdout'a bir "debug" satırı eklerse burada
#    yakalanır (çağıran tarafın JSON.parse'ı bozulmadan önce).

if(NOT DEFINED ENGINE OR NOT DEFINED FIXTURES)
  message(FATAL_ERROR "ENGINE ve FIXTURES tanimlanmali")
endif()

set(input "${FIXTURES}/basic_site.input.json")
set(expected "${FIXTURES}/basic_site.expected.json")

if(NOT EXISTS "${input}")
  message(FATAL_ERROR "Golden girdi yok: ${input}")
endif()

execute_process(
  COMMAND "${ENGINE}"
  INPUT_FILE "${input}"
  OUTPUT_VARIABLE actual_output
  ERROR_VARIABLE actual_error
  RESULT_VARIABLE exit_code
)

if(NOT exit_code EQUAL 0)
  message(FATAL_ERROR "Motor sifir disi cikis kodu verdi: ${exit_code}\nstderr: ${actual_error}")
endif()

if(actual_output STREQUAL "")
  message(FATAL_ERROR "Motor stdout'a hicbir sey yazmadi")
endif()

# stderr BOŞ OLMAMALI (log satırı sözleşmenin parçası) ama stdout'a karışmamalı.
if(actual_error STREQUAL "")
  message(FATAL_ERROR "Motor stderr'e log yazmadi (sozlesme ihlali)")
endif()

# `timings` alanını kırp: "timings":{...}, ya da ,"timings":{...}
string(REGEX REPLACE ",\"timings\":\\{[^}]*\\}" "" normalized "${actual_output}")

if(NOT EXISTS "${expected}")
  # İlk koşuda beklenen dosya üretilir; sonraki koşular buna karşı kilitlenir.
  file(WRITE "${expected}" "${normalized}")
  message(STATUS "Golden dosya olusturuldu: ${expected}")
  return()
endif()

file(READ "${expected}" expected_content)
string(STRIP "${expected_content}" expected_content)
string(STRIP "${normalized}" normalized)

if(NOT normalized STREQUAL expected_content)
  message(FATAL_ERROR
    "GOLDEN UYUSMAZLIGI.\n"
    "Beklenen uzunluk: ${CMAKE_MATCH_COUNT}\n"
    "--- BEKLENEN ---\n${expected_content}\n"
    "--- GELEN ---\n${normalized}\n")
endif()

message(STATUS "golden_contract ok")
