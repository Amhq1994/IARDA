-- 012 · Lite mode (الوضع المبسّط) for a small warehouse or site.
-- One setting switches the UI to items & balances, material requests with approval, and counting.
-- Lite mode adds two shortcuts: a direct receipt (no PO / ASN / inspection) and a one-step
-- issue (reserve + pick + deliver with the receiver's signature).
INSERT INTO setting (key, value, description_ar, description_en)
VALUES ('app.mode', '"full"', 'وضع التشغيل: full كامل، lite مبسّط', 'Operating mode: full or lite')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE direct_receipt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  drc_no text NOT NULL UNIQUE,
  warehouse_id uuid NOT NULL REFERENCES warehouse(id),
  reference text,                     -- invoice / delivery note / letter number
  supplier_name text,
  notes text,
  total_value numeric(18,2) NOT NULL DEFAULT 0,
  received_by uuid NOT NULL REFERENCES app_user(id),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid,
  version int NOT NULL DEFAULT 1
);

CREATE TABLE direct_receipt_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  direct_receipt_id uuid NOT NULL REFERENCES direct_receipt(id),
  line_no int NOT NULL,
  item_id uuid NOT NULL REFERENCES item(id),
  location_id uuid NOT NULL REFERENCES location(id),
  lot_id uuid REFERENCES stock_lot(id),
  qty numeric(18,4) NOT NULL CHECK (qty > 0),
  unit_cost numeric(18,6) NOT NULL CHECK (unit_cost >= 0),
  value numeric(18,2) NOT NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid,
  version int NOT NULL DEFAULT 1,
  UNIQUE (direct_receipt_id, line_no)
);
CREATE INDEX direct_receipt_wh_idx ON direct_receipt (warehouse_id, created_at DESC);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['direct_receipt','direct_receipt_line'] LOOP
    PERFORM attach_standard_triggers(t, true);
  END LOOP;
END $$;

