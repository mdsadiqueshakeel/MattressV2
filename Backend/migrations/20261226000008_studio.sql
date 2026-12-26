-- One active, manufacturer-approved policy. No pricing defaults or seeds.
CREATE TABLE studio_policy (
    singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    version text NOT NULL CHECK (length(trim(version)) > 0),
    rules jsonb NOT NULL CHECK (jsonb_typeof(rules) = 'object'),
    enabled boolean NOT NULL DEFAULT FALSE
);
ALTER TABLE studio_policy ENABLE ROW LEVEL SECURITY;

ALTER TABLE cart_items
    ALTER COLUMN product_id DROP NOT NULL,
    ADD COLUMN studio_snapshot jsonb,
    ADD CONSTRAINT cart_item_source CHECK (
       (product_id IS NOT NULL AND studio_snapshot IS NULL)
       OR (product_id IS NULL AND studio_snapshot IS NOT NULL AND jsonb_typeof(studio_snapshot) = 'object')
    );
