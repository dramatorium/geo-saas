cmake_minimum_required(VERSION 3.20)
project(okami_site_graph VERSION 1.0.0 LANGUAGES CXX)

# ⚠️ C++20 ZORUNLU, uzantı KAPALI: derleyiciye özgü uzantılar açık kalırsa aynı
#    kaynak farklı derleyicide farklı davranabilir ve bu motorun tek sözü
#    DETERMİNİZM.
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release CACHE STRING "" FORCE)
endif()

# ⚠️ HIZLI MATEMATİK YASAK. -ffast-math / -Ofast kayan nokta işlemlerini yeniden
#    sıralamayı serbest bırakır; PageRank toplamları farklı sırada toplanır ve
#    aynı girdi farklı çıktı verir. Bu motorda hız, determinizmden SONRA gelir.
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang|AppleClang")
  add_compile_options(-Wall -Wextra -Wpedantic -Wshadow -Wconversion -fno-fast-math)
endif()

option(OKAMI_SANITIZE "AddressSanitizer + UndefinedBehaviorSanitizer ile derle" OFF)
if(OKAMI_SANITIZE)
  add_compile_options(-fsanitize=address,undefined -fno-omit-frame-pointer -g -O1)
  add_link_options(-fsanitize=address,undefined)
endif()

add_library(okami_core STATIC
  src/json.cpp
  src/fingerprint.cpp
  src/graph.cpp
  src/similarity.cpp
  src/engine.cpp
)
target_include_directories(okami_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)

# CLI: stdin -> stdout. Node orkestrasyon katmanı bunu SHELL'SİZ spawn eder.
add_executable(okami-site-graph src/main.cpp)
target_link_libraries(okami-site-graph PRIVATE okami_core)

enable_testing()

set(OKAMI_TESTS
  test_json
  test_fingerprint
  test_graph
  test_similarity
  test_engine
  test_determinism
  test_limits
)

foreach(test_name IN LISTS OKAMI_TESTS)
  add_executable(${test_name} tests/${test_name}.cpp)
  target_link_libraries(${test_name} PRIVATE okami_core)
  add_test(NAME ${test_name} COMMAND ${test_name})
endforeach()

# Golden vector testi: derlenmiş CLI'yi gerçek girdiyle koşturur.
add_test(
  NAME golden_contract
  COMMAND ${CMAKE_COMMAND}
    -DENGINE=$<TARGET_FILE:okami-site-graph>
    -DFIXTURES=${CMAKE_CURRENT_SOURCE_DIR}/tests/fixtures
    -P ${CMAKE_CURRENT_SOURCE_DIR}/tests/run_golden.cmake
)
