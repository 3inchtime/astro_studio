CREATE TABLE promo_model_assets(
  id TEXT PRIMARY KEY,
  file_path TEXT NOT NULL UNIQUE
);
CREATE TABLE promo_asset_refs(
  document_id TEXT NOT NULL REFERENCES canvas_documents(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('image','model')),
  asset_id TEXT NOT NULL,
  PRIMARY KEY(document_id,role,kind,asset_id)
);
CREATE INDEX idx_promo_asset_usage ON promo_asset_refs(kind,asset_id);
