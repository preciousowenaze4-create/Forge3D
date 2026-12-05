export type ForgeCategory =
  | 'car'
  | 'suv'
  | 'coupe'
  | 'truck'
  | 'house'
  | 'building'
  | 'human'
  | 'custom';

export type ForgePartShape =
  | 'box'
  | 'rounded_box'
  | 'cylinder'
  | 'sphere'
  | 'capsule'
  | 'cone'
  | 'torus'
  | 'extrude';

export type ForgePartMotion =
  | 'none'
  | 'spin_x'
  | 'spin_y'
  | 'spin_z'
  | 'swing_door'
  | 'swing_lid'
  | 'bob';

export interface ForgePartSpec {
  id: string;
  name: string;
  parentId?: string;
  shape: ForgePartShape;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  profile2d?: [number, number][];
  material: {
    color: string;
    metalness: number;
    roughness: number;
    emissive?: string;
    emissiveIntensity?: number;
    opacity?: number;
  };
  motion?: ForgePartMotion;
}

export interface ForgeBlueprint {
  category: ForgeCategory;
  title: string;
  summary: string;
  styleMode: 'realistic' | 'anime';
  aggressionLevel: number; // 1..10
  colors: {
    primaryBody: string;
    secondaryTrim: string;
    accentGlow: string;
    interiorLeather: string;
    caliper: string;
    rimMetal: string;
  };
  dimensions: {
    length: number;
    width: number;
    height: number;
    rideHeight: number;
  };
  vehicleSpec: {
    bodyStyle: 'suv' | 'coupe' | 'sedan' | 'supercar' | 'truck';
    doorCount: 2 | 4;
    headlightStyle: 'slash_drl' | 'quad_led' | 'aggressive_halo';
    grilleStyle: 'panamericana' | 'honeycomb_wide' | 'cyber_slit';
    spoilerStyle: 'gt_wing' | 'ducktail' | 'roof_wing' | 'none';
    exhaustStyle: 'quad_round' | 'dual_titanium' | 'center_f1';
    wheelSpokes: number;
    hasWidebody: boolean;
    hasHoodScoop: boolean;
    hasSunroof: boolean;
  };
  houseSpec: {
    floors: 1 | 2;
    roofStyle: 'modern_flat' | 'gabled' | 'villa_terrace';
    hasGarage: boolean;
    hasBalcony: boolean;
    interiorTheme: 'modern_luxury' | 'anime_studio' | 'cozy_wood';
  };
  humanSpec: {
    buildType: 'athletic' | 'slim' | 'heavy' | 'armored';
    height: number;
    hairStyle: 'short' | 'long' | 'fade' | 'helmet' | 'cap' | 'none';
    outfitStyle: 'streetwear' | 'suit' | 'tactical' | 'sportswear' | 'casual';
    skinTone: string;
    hairColor: string;
    shirtColor: string;
    pantsColor: string;
    shoesColor: string;
    hasJacket: boolean;
    hasGlasses: boolean;
    hasBackpack: boolean;
  };
  customParts: ForgePartSpec[];
  hfPrompt: string;
}

export interface GitHubCatalogItem {
  slug: string;
  name: string;
  category: string;
  categoryName: string;
  style: string;
  triangles: number;
  meshes: number;
  glbUrl: string;
  imageUrl?: string;
  description: string;
}
