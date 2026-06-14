-- Veri sağlığı sorguları (B2 panel + portföy rozeti): tenant başına çözülmemiş
-- (WARNING/CRITICAL) anomali sorgusunu hızlandırır.
CREATE INDEX "AnomalyLog_tenantId_resolved_idx" ON "AnomalyLog"("tenantId", "resolved");
