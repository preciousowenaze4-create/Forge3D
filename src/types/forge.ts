export interface ForgeBlueprint {
  category: 'car' | 'suv' | 'coupe' | 'truck' | 'house' | 'building' | 'prop';
  title: string;
  summary: string;
  styleMode: 'anime' | 'realistic';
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
