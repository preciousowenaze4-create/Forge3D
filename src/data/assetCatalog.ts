import { ObjectRole, PrimitiveType, VariantConfig } from '../types/scene';

export type AssetCategory =
  | 'all'
  | 'trees'
  | 'lights'
  | 'seating'
  | 'tables'
  | 'vehicles'
  | 'buildings'
  | 'street';

export interface CatalogAssetItem {
  id: string;
  name: string;
  category: Exclude<AssetCategory, 'all'>;
  primitiveType: PrimitiveType;
  color: string;
  metalness: number;
  roughness: number;
  scale: [number, number, number];
  role: ObjectRole;
  variantConfig?: VariantConfig;
  tags: string;
}

interface ArchetypeSeed {
  category: Exclude<AssetCategory, 'all'>;
  primitiveType: PrimitiveType;
  baseNames: string[];
  role: ObjectRole;
  metalness: number;
  roughness: number;
  scales: [number, number, number][];
  foliage?: ('oak' | 'autumn' | 'olive' | 'palm' | 'sakura')[];
  finishes: { label: string; color: string; secondary: string; light?: string }[];
}

const FOLIAGE_FINISHES: {
  label: string;
  color: string;
  secondary: string;
  foliage: 'oak' | 'autumn' | 'olive' | 'palm' | 'sakura';
}[] = [
  { label: 'Emerald Oak', color: '#2d5a27', secondary: '#4a3525', foliage: 'oak' },
  { label: 'Deep Woodland', color: '#1e4620', secondary: '#3b2b1d', foliage: 'oak' },
  { label: 'Mediterranean Olive', color: '#556b2f', secondary: '#5c4632', foliage: 'olive' },
  { label: 'Golden Autumn', color: '#c26d1f', secondary: '#453021', foliage: 'autumn' },
  { label: 'Crimson Maple', color: '#9f2b1c', secondary: '#3d281a', foliage: 'autumn' },
  { label: 'Spring Blossom', color: '#e28ea8', secondary: '#4a3525', foliage: 'sakura' },
  { label: 'Coastal Green', color: '#2e6f40', secondary: '#6b4f35', foliage: 'palm' },
  { label: 'Sage Cypress', color: '#385e3c', secondary: '#483424', foliage: 'olive' },
];

const METAL_WOOD_FINISHES = [
  { label: 'Walnut & Brass', color: '#4f3320', secondary: '#d4af37', light: '#fff2cc' },
  { label: 'White Oak & Matte Black', color: '#b58d63', secondary: '#1b1f27', light: '#fff7e6' },
  { label: 'Obsidian Steel', color: '#1a1e26', secondary: '#94a3b8', light: '#fef3c7' },
  { label: 'Brushed Gold', color: '#c9a34e', secondary: '#18181b', light: '#fde68a' },
  { label: 'Carrara Marble', color: '#e2e4e8', secondary: '#c9a34e', light: '#fffbeb' },
  { label: 'Smoked Espresso', color: '#2e2018', secondary: '#cbd5e1', light: '#ffedd5' },
  { label: 'Saddle Leather', color: '#7c3f23', secondary: '#27272a', light: '#fef08a' },
  { label: 'Boucle Cream', color: '#dcd7cc', secondary: '#523a28', light: '#fffbeb' },
  { label: 'Charcoal Velvet', color: '#2c303a', secondary: '#b8860b', light: '#e0f2fe' },
  { label: 'Navy Linen', color: '#1e3a5f', secondary: '#8b5e3c', light: '#fef9c3' },
  { label: 'Forest Velvet', color: '#1e4332', secondary: '#d4af37', light: '#fef3c7' },
  { label: 'Terracotta Suede', color: '#9c4a35', secondary: '#3f2e21', light: '#ffedd5' },
];

const VEHICLE_FINISHES = [
  { label: 'Rosso Corsa', color: '#b91c1c', secondary: '#111827' },
  { label: 'Obsidian Metallic', color: '#141821', secondary: '#94a3b8' },
  { label: 'Arctic Pearl', color: '#e5e7eb', secondary: '#1f2937' },
  { label: 'Amber Racing', color: '#d97706', secondary: '#0f172a' },
  { label: 'British Racing Green', color: '#14532d', secondary: '#d4af37' },
  { label: 'Cobalt Metallic', color: '#1d4ed8', secondary: '#cbd5e1' },
  { label: 'Titanium Silver', color: '#64748b', secondary: '#111827' },
  { label: 'Graphite Matte', color: '#334155', secondary: '#f59e0b' },
];

const ARCH_FINISHES = [
  { label: 'Limestone Concrete', color: '#cbd5e1', secondary: '#334155' },
  { label: 'Red Heritage Brick', color: '#7f3328', secondary: '#475569' },
  { label: 'Modern Charcoal', color: '#272c38', secondary: '#94a3b8' },
  { label: 'Warm Stucco', color: '#d6c5ae', secondary: '#574636' },
  { label: 'Slate Glass', color: '#1e293b', secondary: '#38bdf8' },
  { label: 'Nordic Timber', color: '#8d6442', secondary: '#1e293b' },
];

const SEEDS: ArchetypeSeed[] = [
  // Trees & Nature (~240 assets)
  {
    category: 'trees',
    primitiveType: 'oak_tree',
    baseNames: ['English Oak Tree', 'Broadleaf Canopy Oak', 'Mature Park Oak', 'Woodland Oak'],
    role: 'static',
    metalness: 0.02,
    roughness: 0.88,
    scales: [[1, 1, 1], [1.35, 1.35, 1.35], [0.8, 0.85, 0.8]],
    finishes: FOLIAGE_FINISHES.slice(0, 5),
  },
  {
    category: 'trees',
    primitiveType: 'maple_tree',
    baseNames: ['Japanese Maple Tree', 'Redwood Maple', 'Courtyard Leaf Tree', 'Botanical Maple'],
    role: 'static',
    metalness: 0.02,
    roughness: 0.85,
    scales: [[1, 1, 1], [1.25, 1.25, 1.25]],
    finishes: FOLIAGE_FINISHES,
  },
  {
    category: 'trees',
    primitiveType: 'palm_tree',
    baseNames: ['California Fan Palm', 'Coconut Beach Palm', 'Tropical Royal Palm', 'Boulevard Palm'],
    role: 'static',
    metalness: 0.02,
    roughness: 0.84,
    scales: [[1, 1, 1], [1.3, 1.4, 1.3], [0.85, 0.9, 0.85]],
    finishes: FOLIAGE_FINISHES.slice(0, 4),
  },
  {
    category: 'trees',
    primitiveType: 'cypress_tree',
    baseNames: ['Tuscan Cypress', 'Garden Evergreen', 'Alpine Cedar', 'Ornamental Cypress'],
    role: 'static',
    metalness: 0.02,
    roughness: 0.88,
    scales: [[1, 1, 1], [1.2, 1.35, 1.2]],
    finishes: FOLIAGE_FINISHES.slice(0, 4),
  },
  {
    category: 'trees',
    primitiveType: 'bush',
    baseNames: ['Boxwood Hedge Shrub', 'Flowering Garden Bush', 'Trimmed Leaf Shrub', 'Wild Fern Cluster'],
    role: 'static',
    metalness: 0.02,
    roughness: 0.9,
    scales: [[1, 1, 1], [1.4, 1.1, 1.4]],
    finishes: FOLIAGE_FINISHES,
  },
  {
    category: 'trees',
    primitiveType: 'potted_plant',
    baseNames: ['Potted Fiddle-Leaf Fig', 'Ceramic Monstera Planter', 'Interior Olive Tree', 'Lobby Leaf Planter'],
    role: 'static',
    metalness: 0.05,
    roughness: 0.72,
    scales: [[1, 1, 1], [1.3, 1.3, 1.3]],
    finishes: FOLIAGE_FINISHES.slice(0, 6),
  },
  {
    category: 'trees',
    primitiveType: 'rock',
    baseNames: ['Granite Boulder', 'Mossy River Stone', 'Cliff Outcrop Rock', 'Garden Slate Rock'],
    role: 'static',
    metalness: 0.05,
    roughness: 0.92,
    scales: [[1, 1, 1], [1.8, 1.2, 1.5], [0.65, 0.65, 0.65]],
    finishes: ARCH_FINISHES,
  },

  // Lighting Fixtures (~190 assets)
  {
    category: 'lights',
    primitiveType: 'floor_lamp',
    baseNames: ['Architectural Arc Floor Lamp', 'Minimalist Standing Lamp', 'Studio Tripod Lamp', 'Linen Drum Floor Light'],
    role: 'static',
    metalness: 0.82,
    roughness: 0.25,
    scales: [[1, 1, 1], [1.2, 1.25, 1.2]],
    finishes: METAL_WOOD_FINISHES.slice(0, 8),
  },
  {
    category: 'lights',
    primitiveType: 'desk_lamp',
    baseNames: ['Architect Desk Lamp', 'Brass Table Lamp', 'Bedside Ceramic Lamp', 'Task Spot Lamp'],
    role: 'static',
    metalness: 0.8,
    roughness: 0.28,
    scales: [[1, 1, 1], [1.3, 1.3, 1.3]],
    finishes: METAL_WOOD_FINISHES.slice(0, 7),
  },
  {
    category: 'lights',
    primitiveType: 'chandelier',
    baseNames: ['Modern Ring Chandelier', 'Tiered Brass Chandelier', 'Sputnik Pendant Light', 'Atrium Crystal Fixture'],
    role: 'static',
    metalness: 0.88,
    roughness: 0.18,
    scales: [[1, 1, 1], [1.4, 1.3, 1.4]],
    finishes: METAL_WOOD_FINISHES.slice(0, 6),
  },
  {
    category: 'lights',
    primitiveType: 'wall_sconce',
    baseNames: ['Warm Cylinder Sconce', 'Gallery Brass Sconce', 'Minimalist Corridor Light'],
    role: 'static',
    metalness: 0.78,
    roughness: 0.25,
    scales: [[1, 1, 1]],
    finishes: METAL_WOOD_FINISHES.slice(0, 6),
  },
  {
    category: 'lights',
    primitiveType: 'street_lamp',
    baseNames: ['City Boulevard LED Streetlight', 'Dual-Arm Highway Lamp', 'Victorian Park Lantern', 'Modern Plaza Pole Light'],
    role: 'static',
    metalness: 0.82,
    roughness: 0.3,
    scales: [[1, 1, 1], [1.25, 1.35, 1.25]],
    finishes: METAL_WOOD_FINISHES.slice(0, 5),
  },
  {
    category: 'lights',
    primitiveType: 'flood_light',
    baseNames: ['Stadium Floodlight Mast', 'Garage Work Spot Tower', 'Track Paddock Light Rig'],
    role: 'static',
    metalness: 0.85,
    roughness: 0.32,
    scales: [[1, 1, 1], [1.4, 1.5, 1.4]],
    finishes: METAL_WOOD_FINISHES.slice(0, 4),
  },

  // Chairs & Seating (~200 assets)
  {
    category: 'seating',
    primitiveType: 'armchair',
    baseNames: ['Mid-Century Lounge Armchair', 'Tufted Leather Club Chair', 'Scandinavian Accent Chair', 'Velvet Reading Armchair'],
    role: 'static',
    metalness: 0.08,
    roughness: 0.76,
    scales: [[1, 1, 1], [1.15, 1.1, 1.15]],
    finishes: METAL_WOOD_FINISHES.slice(4, 12),
  },
  {
    category: 'seating',
    primitiveType: 'dining_chair',
    baseNames: ['Wishbone Oak Dining Chair', 'Upholstered Bistro Chair', 'Curved Back Cafe Chair', 'Studio Timber Chair'],
    role: 'static',
    metalness: 0.1,
    roughness: 0.72,
    scales: [[1, 1, 1]],
    finishes: METAL_WOOD_FINISHES.slice(0, 10),
  },
  {
    category: 'seating',
    primitiveType: 'office_chair',
    baseNames: ['Executive Mesh Task Chair', 'Ergonomic Studio Swivel Chair', 'Leather Conference Chair'],
    role: 'static',
    metalness: 0.55,
    roughness: 0.42,
    scales: [[1, 1, 1]],
    finishes: METAL_WOOD_FINISHES.slice(2, 10),
  },
  {
    category: 'seating',
    primitiveType: 'sofa',
    baseNames: ['3-Seater Tailored Sofa', 'Modern Chesterfield Couch', 'Low-Profile Modular Sofa', 'Velvet Living Room Sofa'],
    role: 'static',
    metalness: 0.06,
    roughness: 0.8,
    scales: [[1, 1, 1], [1.25, 1, 1.05]],
    finishes: METAL_WOOD_FINISHES.slice(5, 12),
  },
  {
    category: 'seating',
    primitiveType: 'bench',
    baseNames: ['Cast-Iron Park Bench', 'Teak Promenade Bench', 'Gallery Museum Bench'],
    role: 'static',
    metalness: 0.25,
    roughness: 0.68,
    scales: [[1, 1, 1], [1.3, 1, 1]],
    finishes: METAL_WOOD_FINISHES.slice(0, 7),
  },

  // Tables, Desks & Beds (~160 assets)
  {
    category: 'tables',
    primitiveType: 'coffee_table',
    baseNames: ['Marble Plinth Coffee Table', 'Walnut Oval Coffee Table', 'Tempered Glass Lounge Table', 'Low Oak Center Table'],
    role: 'static',
    metalness: 0.22,
    roughness: 0.42,
    scales: [[1, 1, 1], [1.25, 1, 1.25]],
    finishes: METAL_WOOD_FINISHES.slice(0, 8),
  },
  {
    category: 'tables',
    primitiveType: 'dining_table',
    baseNames: ['6-Seat Solid Oak Dining Table', 'Carrara Bistro Table', 'Architectural Studio Table'],
    role: 'static',
    metalness: 0.15,
    roughness: 0.48,
    scales: [[1, 1, 1], [1.3, 1, 1.15]],
    finishes: METAL_WOOD_FINISHES.slice(0, 7),
  },
  {
    category: 'tables',
    primitiveType: 'desk',
    baseNames: ['Executive Walnut Desk', 'Architect Drafting Desk', 'Minimalist Home Office Desk'],
    role: 'static',
    metalness: 0.28,
    roughness: 0.45,
    scales: [[1, 1, 1], [1.2, 1, 1]],
    finishes: METAL_WOOD_FINISHES.slice(0, 7),
  },
  {
    category: 'tables',
    primitiveType: 'bookshelf',
    baseNames: ['Steel & Oak Display Shelf', 'Library Bookcase Unit', 'Architectural Credenza'],
    role: 'static',
    metalness: 0.35,
    roughness: 0.55,
    scales: [[1, 1, 1], [1.2, 1.15, 1]],
    finishes: METAL_WOOD_FINISHES.slice(0, 6),
  },
  {
    category: 'tables',
    primitiveType: 'bed',
    baseNames: ['King Upholstered Platform Bed', 'Oak Frame Suite Bed', 'Boutique Hotel Bed'],
    role: 'static',
    metalness: 0.05,
    roughness: 0.78,
    scales: [[1, 1, 1], [1.15, 1, 1.1]],
    finishes: METAL_WOOD_FINISHES.slice(5, 12),
  },

  // Vehicles & Robots (~120 assets)
  {
    category: 'vehicles',
    primitiveType: 'car',
    baseNames: ['GT3 Touring Coupe', 'Twin-Turbo Supercar', 'Track Sport Sedan', 'Grand Tourer V8'],
    role: 'drivable',
    metalness: 0.72,
    roughness: 0.2,
    scales: [[1, 1, 1]],
    finishes: VEHICLE_FINISHES,
  },
  {
    category: 'vehicles',
    primitiveType: 'suv',
    baseNames: ['Luxury Off-Road SUV', '4x4 Expedition Cruiser', 'Performance Crossover'],
    role: 'drivable',
    metalness: 0.68,
    roughness: 0.24,
    scales: [[1, 1, 1]],
    finishes: VEHICLE_FINISHES,
  },
  {
    category: 'vehicles',
    primitiveType: 'truck',
    baseNames: ['Heavy Duty Pickup 4x4', 'Utility Cargo Hauler', 'Ranch Crew Cab Truck'],
    role: 'drivable',
    metalness: 0.62,
    roughness: 0.28,
    scales: [[1, 1, 1]],
    finishes: VEHICLE_FINISHES,
  },
  {
    category: 'vehicles',
    primitiveType: 'motorcycle',
    baseNames: ['Superbike 1000RR', 'Street Cafe Racer', 'Sport Touring Bike'],
    role: 'drivable',
    metalness: 0.78,
    roughness: 0.2,
    scales: [[1, 1, 1]],
    finishes: VEHICLE_FINISHES.slice(0, 6),
  },
  {
    category: 'vehicles',
    primitiveType: 'drone',
    baseNames: ['Carbon Cinema Quad Drone', 'Autonomous Recon Drone'],
    role: 'static',
    metalness: 0.72,
    roughness: 0.25,
    scales: [[1, 1, 1], [1.4, 1.4, 1.4]],
    finishes: VEHICLE_FINISHES.slice(0, 4),
  },
  {
    category: 'vehicles',
    primitiveType: 'robot',
    baseNames: ['Articulated Utility Bot', 'Security Patrol Droid'],
    role: 'static',
    metalness: 0.68,
    roughness: 0.3,
    scales: [[1, 1, 1]],
    finishes: VEHICLE_FINISHES.slice(1, 6),
  },

  // Buildings & Architecture (~110 assets)
  {
    category: 'buildings',
    primitiveType: 'house',
    baseNames: ['Modern Glass Villa', 'Suburban Two-Story Home', 'Courtyard Residence'],
    role: 'static',
    metalness: 0.12,
    roughness: 0.76,
    scales: [[1, 1, 1], [1.3, 1.2, 1.3]],
    finishes: ARCH_FINISHES,
  },
  {
    category: 'buildings',
    primitiveType: 'building',
    baseNames: ['Downtown Glass Tower', 'Commercial Office High-Rise', 'Mixed-Use City Block'],
    role: 'static',
    metalness: 0.35,
    roughness: 0.4,
    scales: [[1, 1, 1], [1.2, 1.5, 1.2]],
    finishes: ARCH_FINISHES,
  },
  {
    category: 'buildings',
    primitiveType: 'garage',
    baseNames: ['Motorsport Pit Garage', 'Double-Bay Showroom', 'Concrete Carport'],
    role: 'static',
    metalness: 0.25,
    roughness: 0.65,
    scales: [[1, 1, 1], [1.25, 1.15, 1.2]],
    finishes: ARCH_FINISHES,
  },
  {
    category: 'buildings',
    primitiveType: 'fountain',
    baseNames: ['Tiered Stone Plaza Fountain', 'Modern Courtyard Water Basin'],
    role: 'static',
    metalness: 0.12,
    roughness: 0.55,
    scales: [[1, 1, 1], [1.4, 1.2, 1.4]],
    finishes: ARCH_FINISHES.slice(0, 4),
  },

  // Roads & Street Props (~80 assets)
  {
    category: 'street',
    primitiveType: 'road',
    baseNames: ['Asphalt Highway Straight', 'Two-Lane City Road'],
    role: 'track',
    metalness: 0.05,
    roughness: 0.88,
    scales: [[1, 1, 1], [1.5, 1, 1.5]],
    finishes: [
      { label: 'Fresh Asphalt', color: '#1e2430', secondary: '#f59e0b' },
      { label: 'Weathered Tarmac', color: '#2b313d', secondary: '#e2e8f0' },
    ],
  },
  {
    category: 'street',
    primitiveType: 'road_curve',
    baseNames: ['90° Sweeping Road Turn', 'Race Circuit Hairpin'],
    role: 'track',
    metalness: 0.05,
    roughness: 0.88,
    scales: [[1, 1, 1], [1.4, 1, 1.4]],
    finishes: [{ label: 'Fresh Asphalt', color: '#1e2430', secondary: '#f59e0b' }],
  },
  {
    category: 'street',
    primitiveType: 'ramp',
    baseNames: ['Steel Stunt Launch Ramp', 'Loading Curb Ramp'],
    role: 'track',
    metalness: 0.5,
    roughness: 0.45,
    scales: [[1, 1, 1], [1.3, 1.2, 1.3]],
    finishes: VEHICLE_FINISHES.slice(0, 5),
  },
  {
    category: 'street',
    primitiveType: 'gate',
    baseNames: ['Grand Prix Start/Finish Gantry', 'Pit Lane Timing Arch'],
    role: 'static',
    metalness: 0.65,
    roughness: 0.3,
    scales: [[1, 1, 1]],
    finishes: VEHICLE_FINISHES.slice(0, 4),
  },
  {
    category: 'street',
    primitiveType: 'traffic_light',
    baseNames: ['3-Aspect Intersection Signal', 'Pedestrian Crossing Mast'],
    role: 'static',
    metalness: 0.72,
    roughness: 0.35,
    scales: [[1, 1, 1]],
    finishes: METAL_WOOD_FINISHES.slice(2, 5),
  },
  {
    category: 'street',
    primitiveType: 'fence',
    baseNames: ['Timber & Steel Barrier', 'Wrought Iron Estate Fence', 'Track Safety Guardrail'],
    role: 'static',
    metalness: 0.35,
    roughness: 0.65,
    scales: [[1, 1, 1], [1.6, 1, 1]],
    finishes: METAL_WOOD_FINISHES.slice(0, 6),
  },
  {
    category: 'street',
    primitiveType: 'cone',
    baseNames: ['Reflective Safety Cone', 'Apex Track Marker'],
    role: 'static',
    metalness: 0.1,
    roughness: 0.5,
    scales: [[1, 1, 1], [1.5, 1.5, 1.5]],
    finishes: [
      { label: 'Safety Orange', color: '#f97316', secondary: '#ffffff' },
      { label: 'Amber Caution', color: '#f59e0b', secondary: '#111827' },
    ],
  },
];

function buildCatalog(): CatalogAssetItem[] {
  const items: CatalogAssetItem[] = [];
  let idx = 1;

  for (const seed of SEEDS) {
    for (const baseName of seed.baseNames) {
      for (const fin of seed.finishes) {
        for (let sIdx = 0; sIdx < seed.scales.length; sIdx += 1) {
          const sc = seed.scales[sIdx];
          const sizeTag =
            sIdx === 0 ? '' : sc[0] > 1.05 ? ' (Large)' : ' (Compact)';
          const name = `${fin.label} ${baseName}${sizeTag}`;
          items.push({
            id: `cat-${idx}`,
            name,
            category: seed.category,
            primitiveType: seed.primitiveType,
            color: fin.color,
            metalness: seed.metalness,
            roughness: seed.roughness,
            scale: sc,
            role: seed.role,
            variantConfig: {
              secondaryColor: fin.secondary,
              lightColor: fin.light,
              foliageStyle: (fin as { foliage?: 'oak' | 'autumn' | 'olive' | 'palm' | 'sakura' })
                .foliage,
            },
            tags: `${name} ${seed.category} ${seed.primitiveType} ${fin.label}`.toLowerCase(),
          });
          idx += 1;
        }
      }
    }
  }
  return items;
}

export const REALISTIC_ASSET_CATALOG: CatalogAssetItem[] = buildCatalog();

export const ASSET_CATEGORIES: { id: AssetCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'trees', label: 'Trees & Leaf' },
  { id: 'lights', label: 'Lights & Lamps' },
  { id: 'seating', label: 'Chairs & Sofas' },
  { id: 'tables', label: 'Tables & Beds' },
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'buildings', label: 'Architecture' },
  { id: 'street', label: 'Roads & Street' },
];
