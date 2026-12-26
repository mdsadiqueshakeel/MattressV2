-- Synthetic integration fixture only. Load into a disposable empty database.
INSERT INTO foam_materials(id,name,category,pricing_strategy) VALUES
('00000000-0000-4000-8000-000000000001','Memory foam','Comfort','density_range'),
('00000000-0000-4000-8000-000000000002','Natural latex','Transition','per_density'),
('00000000-0000-4000-8000-000000000003','High-resilience foam','Support','fixed_thickness');
INSERT INTO foam_thickness_options
SELECT gen_random_uuid(),f.id,t FROM foam_materials f CROSS JOIN unnest(array[25,50,75,100]) t WHERE f.id::text LIKE '00000000-0000-4000-8000-%';
INSERT INTO foam_density_ranges (id,foam_id,range_name,min_density,max_density,price_per_mm_minor)
VALUES ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','Soft',40,60,1000);
INSERT INTO foam_density_prices (id,foam_id,density,price_per_mm_minor)
VALUES ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',65,2000);
INSERT INTO foam_thickness_prices (id,foam_id,thickness_mm,fixed_price_minor)
VALUES ('10000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000003',100,150000);
INSERT INTO fabrics (id,name,price_per_meter_minor,roll_width_ft)
VALUES ('20000000-0000-4000-8000-000000000001','Cotton knit',20000,7);
INSERT INTO fabric_colors (id,fabric_id,color_name,hex_color,display_order) VALUES
('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Ivory','#faf6eb',0),
('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','Sand','#d8c9b7',1),
('30000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001','Sage','#a1b098',2);
INSERT INTO studio_policy(version,enabled,rules) VALUES ('test-only',true,
'{
  "length_mm": [
    1500,
    2400
  ],
  "width_mm": [
    700,
    2200
  ],
  "height_mm": [
    50,
    300
  ],
  "stacks": [
    [
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000003"
    ],
    [
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000003"
    ],
    [
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000003"
    ]
  ],
  "covers": [
    [
      "30000000-0000-4000-8000-000000000001",
      "30000000-0000-4000-8000-000000000002",
      "30000000-0000-4000-8000-000000000001"
    ],
    [
      "30000000-0000-4000-8000-000000000003",
      "30000000-0000-4000-8000-000000000002",
      "30000000-0000-4000-8000-000000000001"
    ]
  ],
  "finishes": [
    {"name":"Pillow stitch","quilt":"tufted","piping":true,"charge_minor":25000},
    {"name":"Wave","quilt":"wave","piping":true,"charge_minor":25000},
    {"name":"Channel","quilt":"channel","piping":true,"charge_minor":25000},
    {
      "name": "Diamond quilt",
      "quilt": "diamond",
      "charge_minor": 25000,
      "piping": true
    },
    {
      "name": "Smooth",
      "quilt": "plain",
      "charge_minor": 0,
      "piping": true
    }
  ],
  "pricing": {
    "labour": {
      "basis": "fixed",
      "amount": 20000
    },
    "packaging": {
      "basis": "fixed",
      "amount": 5000
    },
    "stitching": {
      "basis": "fixed",
      "amount": 5000
    },
    "quilting": {
      "basis": "fixed",
      "amount": 0
    },
    "finishing": {
      "basis": "fixed",
      "amount": 0
    },
    "markup_bps": 1000,
    "tax_bps": 500
  },
  "currency": "INR",
  "sizes": [
    {
      "label": "Single",
      "length_mm": 1981,
      "width_mm": 914
    },
    {
      "label": "Double",
      "length_mm": 1981,
      "width_mm": 1372
    },
    {
      "label": "Queen",
      "length_mm": 1981,
      "width_mm": 1524
    },
    {
      "label": "King",
      "length_mm": 1981,
      "width_mm": 1829
    }
  ],
  "max_layers": 10,
  "foams": {
    "00000000-0000-4000-8000-000000000001": {
      "sku": "TEST-0",
      "firmness": "Soft",
      "thickness_mm": [
        25,
        100
      ],
      "billing": {
        "method": "proportional_area",
        "waste_bps": 0
      }
    },
    "00000000-0000-4000-8000-000000000002": {
      "sku": "TEST-1",
      "firmness": "Medium",
      "thickness_mm": [
        25,
        100
      ],
      "billing": {
        "method": "proportional_area",
        "waste_bps": 0
      }
    },
    "00000000-0000-4000-8000-000000000003": {
      "sku": "TEST-2",
      "firmness": "Firm",
      "thickness_mm": [
        25,
        100
      ],
      "billing": {
        "method": "proportional_area",
        "waste_bps": 0
      }
    }
  },
  "fabrics": {
    "20000000-0000-4000-8000-000000000001": {
      "sku": "TEST-C",
      "billing": {
        "orientation": "lengthwise",
        "seam_mm": 10,
        "quilt_mm": 0,
        "repeat_mm": 0,
        "round_mm": 1,
        "waste_bps": 0
      }
    }
  }
}');
