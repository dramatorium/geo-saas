# GEO Semantic Service — Python NLP (modeller build sırasında image'a gömülü)
FROM python:3.12-slim

WORKDIR /app

# CPU-only torch (varsayılan CUDA wheel'i ~2GB; VPS'te gereksiz) + diğer bağımlılıklar.
# torch'u CPU index'ten, geri kalanı PyPI'dan çek.
COPY requirements.txt .
RUN pip install --no-cache-dir \
      --index-url https://download.pytorch.org/whl/cpu \
      --extra-index-url https://pypi.org/simple \
      -r requirements.txt \
    && pip install --no-cache-dir \
      https://github.com/explosion/spacy-models/releases/download/xx_ent_wiki_sm-3.8.0/xx_ent_wiki_sm-3.8.0-py3-none-any.whl

COPY . .

# Modelleri build sırasında indir + cache'le (ilk istekte ~900MB indirme/bekleme yok).
# Build host'unda ~2GB RAM gerekir.
RUN python -c "import nlp; print('models:', nlp.warm_up())"

ENV TOKENIZERS_PARALLELISM=false HF_HUB_DISABLE_TELEMETRY=1
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
