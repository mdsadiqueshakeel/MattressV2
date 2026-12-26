-- A single statement takes one consistent snapshot of the admin catalog and policy.
SELECT jsonb_build_object(
 'policy', (SELECT rules || jsonb_build_object('version',version) FROM studio_policy WHERE enabled),
 'sizes', ARRAY(SELECT DISTINCT jsonb_build_object('label',label,'length_mm',round(length_cm*10),'width_mm',round(width_cm*10))
                FROM mattress_sizes JOIN mattresses m ON mattress_id=m.id WHERE m.is_active AND code <> 'custom' ORDER BY 1),
 'foams', ARRAY(
   SELECT jsonb_build_object(
     'id',f.id,'name',f.name,'category',f.category,'texture',f.texture_image_url,'description',f.description,
     'length_um',round(f.base_sheet_length_ft*304800),'width_um',round(f.base_sheet_width_ft*304800),
     'available',ARRAY(SELECT thickness_mm FROM foam_thickness_options WHERE foam_id=f.id ORDER BY 1),
     'options',ARRAY(
       SELECT jsonb_build_object('id',o.id,'label',o.label,'rate',o.rate,'fixed',o.fixed,'density',o.density,
         'thicknesses', CASE WHEN o.fixed AND NOT EXISTS(SELECT FROM foam_thickness_options WHERE foam_id=f.id) THEN ARRAY[o.mm]
            ELSE ARRAY(SELECT t.thickness_mm FROM foam_thickness_options t
             WHERE t.foam_id=f.id AND (o.mm IS NULL OR t.thickness_mm=o.mm) ORDER BY 1) END)
       FROM (
         SELECT id, range_name || ' · ' || trim_scale(min_density) || '–' || trim_scale(max_density) AS label,
           price_per_mm_minor AS rate, false AS fixed, NULL::int AS mm, NULL::bigint AS density
         FROM foam_density_ranges WHERE foam_id=f.id AND f.pricing_strategy='density_range'
         UNION ALL
         SELECT id, 'Density ' || trim_scale(density), price_per_mm_minor, false, NULL, round(density*100)::bigint
         FROM foam_density_prices WHERE foam_id=f.id AND f.pricing_strategy='per_density'
         UNION ALL
         SELECT id, thickness_mm || ' mm', fixed_price_minor, true, thickness_mm,NULL
         FROM foam_thickness_prices WHERE foam_id=f.id AND f.pricing_strategy='fixed_thickness'
       ) o ORDER BY o.mm, o.label, o.id)
   ) FROM foam_materials f WHERE f.is_active AND NOT f.is_deleted ORDER BY f.name,f.id),
 'fabrics', ARRAY(
   SELECT jsonb_build_object('id',c.id,'fabric_id',f.id,'name',f.name,'brand',f.brand,
      'color',c.color_name,'hex',c.hex_color,'texture',coalesce(c.texture_image_url,img.image_url),
      'currency',f.currency,'width_um',round(f.roll_width_ft*304800),'rate',f.price_per_meter_minor)
   FROM fabrics f JOIN fabric_colors c ON c.fabric_id=f.id
   LEFT JOIN LATERAL (SELECT image_url FROM fabric_images WHERE fabric_id=f.id AND is_primary LIMIT 1) img ON TRUE
   WHERE f.is_active AND NOT f.is_deleted
   ORDER BY f.name,c.display_order,c.id)
)
