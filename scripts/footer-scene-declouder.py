# Footer sahnesi: hero karesindeki BULUTLARI sil, gökyüzünü PÜRÜZSÜZ dikey gradyana çevir.
# Ağaçlar (koyu teal) ve tepeler (yeşil) korunur.
#
# Piksel sınıflandırma:
#   gök/bulut  = luminans > 165  VE  b >= g - 10   (mavi ya da beyaz, ve AÇIK)
#   ağaç       = aynı renk testini geçer ama KOYU -> luminans testi koruyor
#   tepe       = b < g - 10 (yeşil baskın)         -> korunur
#
# 3 aşama:
#   1) her satırda uygun piksellerin P. persentil rengi (bulut değil, saf gök)
#   2) güvenilmez satırlar (uygun piksel az = ufuk hizası) komşulardan DOLDURULUR,
#      sonra geniş hareketli ortalama -> ufuktaki bulut bankası kalıntısı ve
#      satır gürültüsü tamamen silinir, gradyan matematiksel olarak pürüzsüz olur
#   3) uygun pikseller o satırın rengine boyanır
import subprocess, sys

# ★ 07-29 "footer kalitesiz gözüküyor": çıktı 2560x1464 idi ve ffmpeg'in VARSAYILAN webp
# kalitesiyle yazılıyordu -> 86KB. O boyutta bu bitrate, de-clouder'ın matematiksel olarak
# pürüzsüz yaptığı gökyüzü gradyanını bantlıyordu (en kötü senaryo: düz gradyan + düşük kalite).
# Şimdi crop'un NATIVE boyutu (2850x1630) -> yeniden örnekleme YOK, ve dışa aktarım cwebp -q92.
# ⚠️ 2850 bir tavan: kaynak crop 2850x1630, daha büyüğü UPSCALE olur, detay getirmez.
# Kullanım: python3 scripts/footer-scene-declouder.py out.png && cwebp -q 92 out.png -o public/img/footer-scene.webp
W, H = 2850, 1630
VF = "hflip,crop=2850:1630:1002:250,scale=%d:%d" % (W, H)
PCTL = 35          # 10 çok "elektrik mavisi" veriyordu; 35 hero'nun puslu tonuna yakın
SMOOTH = 45        # ± satır, hareketli ortalama yarıçapı

raw = bytearray(subprocess.run(
    ['ffmpeg', '-loglevel', 'error', '-ss', '0.1', '-i', 'public/img/hero-clay-4k.mp4',
     '-frames:v', '1', '-vf', VF, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    capture_output=True, check=True).stdout)
assert len(raw) == W * H * 3, (len(raw), W * H * 3)

# --- 1) satır başına aday gök rengi + uygun piksel listesi ---
elig_rows = []                       # y -> [x, ...]
row_col = [None] * H                 # y -> (r,g,b) ya da None (güvenilmez)
for y in range(H):
    base = y * W * 3
    elig = []
    for x in range(W):
        i = base + 3 * x
        g, b = raw[i + 1], raw[i + 2]
        if b >= g - 10:
            lum = (299 * raw[i] + 587 * g + 114 * b) // 1000
            if lum > 165:
                elig.append((lum, x))
    elig_rows.append([x for _, x in elig])
    if len(elig) >= W // 3:          # yalnız BOL gök olan satırlar güvenilir
        elig.sort()
        j = base + 3 * elig[len(elig) * PCTL // 100][1]
        row_col[y] = (raw[j], raw[j + 1], raw[j + 2])

known = [y for y in range(H) if row_col[y] is not None]
if not known:
    sys.exit('gök satırı bulunamadı')
lo, hi = known[0], known[-1]
print('güvenilir gök satırı: %d..%d (%d adet)' % (lo, hi, len(known)), file=sys.stderr)

# --- 2) boşlukları komşulardan doldur, sonra yumuşat ---
for y in range(H):
    if row_col[y] is None:
        row_col[y] = row_col[min(max(y, lo), hi)] if lo <= y <= hi else row_col[lo if y < lo else hi]
# aradaki delikler: en yakın bilinen satırdan
for y in range(lo, hi + 1):
    if row_col[y] is None:
        row_col[y] = row_col[y - 1]

sm = []
for y in range(H):
    a, b2 = max(0, y - SMOOTH), min(H, y + SMOOTH + 1)
    n = b2 - a
    sm.append(tuple(sum(row_col[k][c] for k in range(a, b2)) // n for c in range(3)))

# --- 3) boya ---
touched = 0
for y in range(H):
    base = y * W * 3
    sr, sg, sb = sm[y]
    for x in elig_rows[y]:
        i = base + 3 * x
        raw[i], raw[i + 1], raw[i + 2] = sr, sg, sb
    touched += len(elig_rows[y])
print('boyanan piksel: %.1fM' % (touched / 1e6), file=sys.stderr)

subprocess.run(
    ['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
     '-s', '%dx%d' % (W, H), '-i', '-', sys.argv[1]],
    input=bytes(raw), check=True)
