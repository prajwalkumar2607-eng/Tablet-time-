-- Keep integer storage for exact stock deduction while displaying quantities
-- in units, mL, or drops. Values are stored as thousandths (2.5 units => 2500).
ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS stock_unit varchar(12) NOT NULL DEFAULT 'legacy';

UPDATE public.medicines
  SET stock_quantity = stock_quantity * 1000,
      refill_threshold = refill_threshold * 1000,
      units_per_dose = units_per_dose * 1000,
      stock_unit = 'units'
  WHERE stock_unit = 'legacy';

ALTER TABLE public.medicines ALTER COLUMN stock_unit SET DEFAULT 'units';

ALTER TABLE public.medicines
  DROP CONSTRAINT IF EXISTS medicines_stock_unit_check;
ALTER TABLE public.medicines
  ADD CONSTRAINT medicines_stock_unit_check CHECK (stock_unit IN ('units','mL','drops'));

CREATE TABLE IF NOT EXISTS public.stock_quantity_scale_migrations (
  version integer PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

WITH scaled AS (
  INSERT INTO public.stock_quantity_scale_migrations(version) VALUES (1)
  ON CONFLICT (version) DO NOTHING
  RETURNING version
)
UPDATE public.stock_transactions
  SET previous_quantity = previous_quantity * 1000,
      next_quantity = next_quantity * 1000,
      delta = delta * 1000
  WHERE EXISTS (SELECT 1 FROM scaled);
