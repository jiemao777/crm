CREATE FUNCTION "validateProductPricingState"("targetProductId" TEXT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  pricingMode TEXT;
  invalidRows BOOLEAN;
  tierCount INTEGER;
BEGIN
  SELECT "mode" INTO pricingMode FROM "productPricing" WHERE "productId" = "targetProductId";
  IF NOT FOUND THEN RETURN; END IF;
  SELECT count(*) INTO tierCount FROM "productPriceTier" WHERE "productId" = "targetProductId";
  IF (pricingMode = 'tiered' AND (tierCount = 0 OR tierCount > 100)) OR
     (pricingMode <> 'tiered' AND tierCount <> 0) THEN
    RAISE EXCEPTION 'Invalid product pricing tier count' USING ERRCODE = '23514';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM (
      SELECT "position", "minimumQuantity",
        row_number() OVER (ORDER BY "position") - 1 AS expected_position,
        lag("minimumQuantity") OVER (ORDER BY "position") AS previous_quantity
      FROM "productPriceTier" WHERE "productId" = "targetProductId"
    ) tiers
    WHERE "position" <> expected_position OR "minimumQuantity" <= previous_quantity
  ) INTO invalidRows;
  IF invalidRows THEN
    RAISE EXCEPTION 'Invalid product pricing tier order' USING ERRCODE = '23514';
  END IF;
END;
$$;

CREATE FUNCTION "checkProductPricingState"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM "validateProductPricingState"(OLD."productId"); END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM "validateProductPricingState"(NEW."productId"); END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "productPricing_state_check"
AFTER INSERT OR UPDATE OR DELETE ON "productPricing"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "checkProductPricingState"();
CREATE CONSTRAINT TRIGGER "productPriceTier_state_check"
AFTER INSERT OR UPDATE OR DELETE ON "productPriceTier"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "checkProductPricingState"();
