-- 013: nursery warehouses (المشتل) — plants and seedlings
ALTER TABLE warehouse DROP CONSTRAINT IF EXISTS warehouse_warehouse_type_check;
ALTER TABLE warehouse ADD CONSTRAINT warehouse_warehouse_type_check
  CHECK (warehouse_type IN ('central','site','spare_parts','consumables','assets','scrap','nursery'));
