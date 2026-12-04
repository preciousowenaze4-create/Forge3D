import {
  Content,
  FunctionDeclaration,
  GoogleGenAI,
  Part,
  ThinkingLevel,
  Type,
} from '@google/genai';

export const SCENE_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'transform_object',
    description:
      'Move, rotate, turn to face a direction, level flat on ground, scale, or place ANY object or numbered file (#1, #2...) on the ground or relative to another object. Objects stay balanced on top of the floor (Y=0) or road.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetFileNumber: {
          type: Type.INTEGER,
          description: '1-based file number of an uploaded asset (e.g., 1 for #1, 2 for #2).',
        },
        targetId: { type: Type.STRING },
        targetName: { type: Type.STRING },
        position: {
          type: Type.OBJECT,
          properties: {
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            z: { type: Type.NUMBER },
          },
        },
        deltaPosition: {
          type: Type.OBJECT,
          properties: {
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            z: { type: Type.NUMBER },
          },
        },
        rotationDeg: {
          type: Type.OBJECT,
          properties: {
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            z: { type: Type.NUMBER },
          },
        },
        facingDirection: {
          type: Type.STRING,
          description:
            'Turn object to face one of 4 cardinal directions on the floor: "front" (0 deg), "right" (90 deg), "back" (180 deg), or "left" (270 deg).',
        },
        rotateDeltaDeg: {
          type: Type.NUMBER,
          description: 'Rotate object around Y axis by relative degrees (e.g., 90, -90, 180).',
        },
        levelFlat: {
          type: Type.BOOLEAN,
          description: 'If true, zeroes X/Z tilt so a tilted car/prop sits level and flat on the ground.',
        },
        scaleMultiplier: {
          type: Type.NUMBER,
          description: 'Uniform scale multiplier (e.g., 2.0 doubles size, 10 scales a map up 10x).',
        },
        scale: {
          type: Type.OBJECT,
          properties: {
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            z: { type: Type.NUMBER },
          },
        },
        relativeToFileNumber: {
          type: Type.INTEGER,
          description: 'Reference file number (#N) to place this object beside/near/in front of.',
        },
        relativeToName: {
          type: Type.STRING,
          description: 'Reference object name (e.g., "house", "oak tree", "road") to place this object near.',
        },
        placementRelation: {
          type: Type.STRING,
          description: '"right", "left", "front", "behind", or "on_top".',
        },
        spacing: {
          type: Type.NUMBER,
          description: 'Gap in meters between objects (default 1.5).',
        },
        snapToGround: {
          type: Type.BOOLEAN,
          description: 'If true, lands the object cleanly onto the floor (Y=0) or road below it.',
        },
        stackOnSurface: {
          type: Type.BOOLEAN,
          description: 'Set true ONLY if explicitly placing an object on top of another static object (e.g., lamp on table). Default false lands on floor/road.',
        },
      },
    },
  },
  {
    name: 'create_prop',
    description:
      'Create any realistic 3D asset in the scene: cars/vehicles, realistic trees/plants, lamps/lights, chairs/sofas, tables/desks/beds, houses/buildings/fountains, roads/ramps/gates, or basic primitives.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        propType: {
          type: Type.STRING,
          description:
            'Realistic type: Vehicles ("car", "suv", "truck", "motorcycle", "robot", "drone"), Foliage ("oak_tree", "maple_tree", "palm_tree", "cypress_tree", "bush", "potted_plant", "rock"), Lighting ("floor_lamp", "desk_lamp", "chandelier", "wall_sconce", "street_lamp", "flood_light", "point_light"), Furniture ("armchair", "dining_chair", "office_chair", "sofa", "coffee_table", "dining_table", "desk", "bookshelf", "bed", "bench"), Architecture & Street ("house", "building", "garage", "fountain", "traffic_light", "fence", "road", "road_curve", "ramp", "gate", "cone"), or Primitives ("cube", "sphere", "cylinder").',
        },
        name: { type: Type.STRING },
        position: {
          type: Type.OBJECT,
          properties: {
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            z: { type: Type.NUMBER },
          },
        },
        rotationDeg: {
          type: Type.OBJECT,
          properties: {
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            z: { type: Type.NUMBER },
          },
        },
        facingDirection: {
          type: Type.STRING,
          description: 'Optional initial facing: "front" (0), "right" (90), "back" (180), "left" (270).',
        },
        scale: {
          type: Type.OBJECT,
          properties: {
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            z: { type: Type.NUMBER },
          },
        },
        color: { type: Type.STRING, description: 'Primary hex color (e.g. #b91c1c, #2d5a27, #4f3320).' },
        secondaryColor: { type: Type.STRING, description: 'Optional trim/frame/bark hex color.' },
        lightColor: { type: Type.STRING, description: 'Optional lamp glow hex color.' },
        foliageStyle: {
          type: Type.STRING,
          description: 'Optional leaf palette: "oak", "autumn", "olive", "palm", "sakura".',
        },
        role: {
          type: Type.STRING,
          description: '"static", "track", or "drivable".',
        },
        relativeToFileNumber: { type: Type.INTEGER },
        relativeToName: { type: Type.STRING },
        placementRelation: { type: Type.STRING, description: '"right", "left", "front", "behind", "on_top".' },
        spacing: { type: Type.NUMBER },
      },
      required: ['propType'],
    },
  },
  {
    name: 'write_object_script',
    description:
      'Write and attach a real-time movement behavior script and/or procedural sound profile to any object (#1, #2, car, robot, drone, prop). Use presets OR custom JS scriptCode for any arbitrary motion requested by the user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetFileNumber: { type: Type.INTEGER },
        targetId: { type: Type.STRING },
        targetName: { type: Type.STRING },
        enabled: { type: Type.BOOLEAN },
        preset: {
          type: Type.STRING,
          description:
            '"none", "patrol_loop", "circle_orbit", "hover_bob", "turntable", "follow_target", or "custom_code".',
        },
        scriptCode: {
          type: Type.STRING,
          description:
            'Custom JS body executed every frame with variables: obj (has position {x,y,z}, rotationDeg {x,y,z}), dt (delta seconds), t (elapsed seconds), speed, radius, startPos {x,y,z}, targetPos ({x,y,z} or null), Math. Example to move forward along heading: const rad = obj.rotationDeg.y * Math.PI / 180; obj.position.x += Math.sin(rad) * speed * dt; obj.position.z += Math.cos(rad) * speed * dt;',
        },
        speed: { type: Type.NUMBER, description: 'Movement speed multiplier (default 6).' },
        radius: { type: Type.NUMBER, description: 'Orbit/patrol distance in meters (default 8).' },
        followFileNumber: {
          type: Type.INTEGER,
          description: 'Optional target file number (#N) to follow when preset is follow_target.',
        },
        soundProfile: {
          type: Type.STRING,
          description:
            '"none", "sports_engine", "muscle_v8", "ev_hum", "drone_rotor", "robot_servo", or "ambient_wind".',
        },
        enterPreviewMode: {
          type: Type.BOOLEAN,
          description: 'If true, enters Preview/Play mode immediately so the script and sound run live.',
        },
      },
      required: ['enabled'],
    },
  },
  {
    name: 'track_object',
    description:
      'Lock the camera to smoothly track and follow any object (#1, #2, car, drone, robot) in real time.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetFileNumber: { type: Type.INTEGER },
        targetId: { type: Type.STRING },
        targetName: { type: Type.STRING },
        mode: {
          type: Type.STRING,
          description: '"chase", "side", "top", "orbit", or "off".',
        },
      },
      required: ['mode'],
    },
  },
  {
    name: 'update_material',
    description:
      'Update material color, metalness, roughness, original PBR toggle, or game role ("drivable", "static", "track") of an object.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetFileNumber: { type: Type.INTEGER },
        targetId: { type: Type.STRING },
        targetName: { type: Type.STRING },
        color: { type: Type.STRING },
        metalness: { type: Type.NUMBER },
        roughness: { type: Type.NUMBER },
        useOriginalMaterial: { type: Type.BOOLEAN },
        role: {
          type: Type.STRING,
          description: '"drivable" (for cars/vehicles), "static" (for houses/maps/buildings/trees/furniture), or "track" (for drivable roads).',
        },
      },
    },
  },
  {
    name: 'configure_game_controls',
    description:
      'Add, update, or remove interactive driving/game HUD controls (steering wheel, steer buttons, gas/brake pedals, speedometer, boost button) and bind them to a specific drivable vehicle (#N). Only add controls when the user asks for game controls, driving, or steering/buttons.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: { type: Type.BOOLEAN, description: 'Show or hide the game HUD controls.' },
        targetFileNumber: {
          type: Type.INTEGER,
          description: 'Which uploaded vehicle (#N) the steering and pedals control.',
        },
        targetId: {
          type: Type.STRING,
          description: 'Optional object ID if target is a procedural car instead of a numbered file.',
        },
        steeringStyle: {
          type: Type.STRING,
          description: '"wheel" (rotatable steering wheel), "buttons" (left/right arrows), or "none".',
        },
        showPedals: { type: Type.BOOLEAN, description: 'Show gas & brake/reverse pedals.' },
        showSpeedometer: { type: Type.BOOLEAN, description: 'Show km/h readout.' },
        showBoost: { type: Type.BOOLEAN, description: 'Show nitro boost button.' },
        enterPreviewMode: {
          type: Type.BOOLEAN,
          description: 'If true, switches immediately into Preview/Play mode so user can test the controls.',
        },
      },
      required: ['enabled'],
    },
  },
  {
    name: 'delete_object',
    description: 'Delete a specific object or numbered uploaded file (#1, #2, etc.) without deleting other files.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetFileNumber: { type: Type.INTEGER },
        targetId: { type: Type.STRING },
        targetName: { type: Type.STRING },
      },
    },
  },
  {
    name: 'configure_environment',
    description: 'Adjust sky/lighting mood, sun intensity, grid visibility, floor lock, or camera view/focus.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        skyPreset: {
          type: Type.STRING,
          description: '"studio", "daylight", "sunset", or "night".',
        },
        sunIntensity: { type: Type.NUMBER },
        showGrid: { type: Type.BOOLEAN },
        floorLock: { type: Type.BOOLEAN },
        cameraPreset: {
          type: Type.STRING,
          description: '"hero", "top", "front", "side", "rear", or "focus_selected".',
        },
        focusFileNumber: { type: Type.INTEGER },
      },
    },
  },
  {
    name: 'set_editor_mode',
    description: 'Switch between "edit" (Unity building mode) and "play" (clean Preview / test mode).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: { type: Type.STRING, description: '"edit" or "play".' },
      },
      required: ['mode'],
    },
  },
];

export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface ImageAttachment {
  mimeType: string;
  data: string;
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return {
      status: 429,
      message:
        'Your attached Gemini API key hit its rate/quota limit (429). Please wait a few seconds or select a billing-enabled key in Settings > Secrets or Vercel Environment Variables.',
    };
  }
  if (/503|UNAVAILABLE|high demand/i.test(raw)) {
    return {
      status: 503,
      message:
        'Gemini is experiencing temporary high demand (503). Please try sending your message again in a moment.',
    };
  }
  if (/403|PERMISSION_DENIED/i.test(raw)) {
    return {
      status: 403,
      message:
        'Gemini API access was denied (403). Please verify your GEMINI_API_KEY in Settings > Secrets or Vercel Environment Variables.',
    };
  }
  if (/400|API_KEY_INVALID/i.test(raw)) {
    return {
      status: 400,
      message:
        'Invalid Gemini API key (400). Please check your GEMINI_API_KEY in Settings > Secrets or Vercel Environment Variables.',
    };
  }
  return { status: 500, message: raw.slice(0, 260) };
}

export async function handleGeminiChatRequest(body: unknown): Promise<{
  status: number;
  payload: Record<string, unknown>;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      status: 503,
      payload: {
        error:
          'GEMINI_API_KEY is not set. Add GEMINI_API_KEY in Settings > Secrets or Vercel Environment Variables.',
      },
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const reqBody = (body ?? {}) as {
    message?: unknown;
    history?: unknown;
    images?: unknown;
    method?: unknown;
    modelChoice?: unknown;
    sceneState?: unknown;
  };

  const agentMethod =
    reqBody?.method === 'script' || reqBody?.method === 'ask' ? reqBody.method : 'agent';
  const modelChoice = reqBody?.modelChoice === 'lite' ? 'lite' : 'hydrogen';

  const messageText =
    typeof reqBody?.message === 'string' ? reqBody.message.trim().slice(0, 4000) : '';
  const rawImages = Array.isArray(reqBody?.images) ? reqBody.images : [];
  const images: ImageAttachment[] = rawImages
    .filter(
      (img): img is ImageAttachment =>
        Boolean(img) &&
        typeof img.mimeType === 'string' &&
        /^image\/(png|jpeg|jpg|webp|gif)$/i.test(img.mimeType) &&
        typeof img.data === 'string' &&
        img.data.length > 0 &&
        img.data.length < 8_000_000,
    )
    .slice(0, 3);

  if (!messageText && images.length === 0) {
    return {
      status: 400,
      payload: { error: 'Please enter a message or attach an image.' },
    };
  }

  const history: ChatHistoryItem[] = Array.isArray(reqBody.history)
    ? reqBody.history
        .filter(
          (h): h is ChatHistoryItem =>
            Boolean(h) &&
            (h.role === 'user' || h.role === 'assistant') &&
            typeof h.text === 'string',
        )
        .slice(-6)
    : [];

  const sceneState = (reqBody.sceneState ?? {}) as {
    mode?: string;
    selectedId?: string | null;
    trackingTargetId?: string | null;
    trackingMode?: string;
    environment?: Record<string, unknown>;
    gameHud?: Record<string, unknown>;
    objects?: unknown[];
  };

  const objectsSummary = Array.isArray(sceneState.objects)
    ? sceneState.objects.slice(0, 50)
    : [];

  const methodInstruction =
    agentMethod === 'script'
      ? 'Focus on writing real-time JavaScript movement & sound scripts via write_object_script (and set enterPreviewMode=true if user wants to test live).'
      : agentMethod === 'ask'
        ? 'Answer the user clearly based on the scene state, attached screenshots, or web search. Only call tools if explicitly asked to edit.'
        : 'You are a general-purpose 3D architect. Understand any natural-language request (placing/moving/turning objects relative to others, creating furniture/trees/lights/vehicles/buildings, scripting movement, tracking camera, adding driving controls) and compose the exact tool calls dynamically.';

  const systemInstruction = [
    'You are the Gemini 3D Scene & Behavior Architect inside Forge3D Studio.',
    methodInstruction,
    'General Rules:',
    '1. Uploaded files carry numbers (#1, #2, #3...). Read exact coordinates, dimensions, names, and roles from the live Objects JSON below.',
    '2. Ground Y=0 is a solid floor. All placed/created objects rest flat and balanced on top of the floor or road surface unless stackOnSurface=true is explicitly requested.',
    '3. To turn a car or any object to face a corner or direction, use facingDirection ("front"=0, "right"=90, "back"=180, "left"=270), rotateDeltaDeg (+90/-90/180), or rotationDeg. Use levelFlat=true if an object looks tilted.',
    '4. To place any object near another object (whether numbered file #N or named object like "house", "oak_tree", "road"), use relativeToFileNumber or relativeToName with placementRelation.',
    '5. When asked to make ANY object move, drive, patrol, orbit, hover, spin, or follow, call write_object_script (use presets OR write custom JS scriptCode for arbitrary trajectories) and set enterPreviewMode=true if user wants to see it move live.',
    '6. Use create_prop with realistic types (oak_tree, maple_tree, palm_tree, floor_lamp, chandelier, sofa, armchair, dining_table, house, garage, fountain, car, suv, truck, road, etc.) whenever building environments or props.',
    '7. Keep replies crisp (1-3 sentences).',
    '',
    `Mode: ${sceneState.mode ?? 'edit'}`,
    `Selected: ${sceneState.selectedId ?? 'none'}`,
    `Tracking: ${sceneState.trackingTargetId ?? 'none'} (${sceneState.trackingMode ?? 'off'})`,
    `HUD: ${JSON.stringify(sceneState.gameHud ?? {})}`,
    `Env: ${JSON.stringify(sceneState.environment ?? {})}`,
    `Objects (${objectsSummary.length}): ${JSON.stringify(objectsSummary)}`,
  ].join('\n');

  const userParts: Part[] = [];
  for (const img of images) {
    userParts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.data,
      },
    });
  }
  userParts.push({
    text: messageText || 'Look at this image/screenshot and advise or adjust the 3D scene.',
  });

  const contents: Content[] = [
    ...history.map((item) => ({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: item.text }] as Part[],
    })),
    {
      role: 'user',
      parts: userParts,
    },
  ];

  const wantsSearch =
    agentMethod === 'ask' ||
    /\b(search|look up|real|spec|dimensions|size of|length of|width of|track|circuit|wikipedia|find out)\b/i.test(
      messageText,
    );

  const runAttempt = async (model: string, withSearch: boolean, lowLatency: boolean) => {
    const tools =
      agentMethod === 'ask'
        ? withSearch
          ? [{ googleSearch: {} }]
          : []
        : withSearch
          ? [{ googleSearch: {} }, { functionDeclarations: SCENE_TOOL_DECLARATIONS }]
          : [{ functionDeclarations: SCENE_TOOL_DECLARATIONS }];
    return ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        ...(tools.length > 0 ? { tools } : {}),
        abortSignal: AbortSignal.timeout(15000),
        ...(lowLatency && model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        ...(withSearch ? { toolConfig: { includeServerSideToolInvocations: true } } : {}),
      },
    });
  };

  try {
    let response;
    if (modelChoice === 'lite') {
      response = await runAttempt('gemini-3.1-flash-lite', false, false);
    } else {
      try {
        response = await runAttempt('gemini-4-hydrogen', wantsSearch, true);
      } catch (firstErr) {
        const raw = firstErr instanceof Error ? firstErr.message : String(firstErr ?? '');
        const parsed = formatGeminiError(firstErr);
        if (parsed.status === 429 || parsed.status === 503 || /abort|timeout/i.test(raw)) {
          response = await runAttempt('gemini-3.1-flash-lite', false, false);
        } else {
          throw firstErr;
        }
      }
    }

    const functionCalls = response.functionCalls ?? [];
    const groundingChunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];

    const sources = groundingChunks
      .map((chunk) => {
        const web = (chunk as { web?: { uri?: string; title?: string } }).web;
        if (!web?.uri) return null;
        return { title: web.title || web.uri, uri: web.uri };
      })
      .filter((s): s is { title: string; uri: string } => Boolean(s));

    const actionNames = functionCalls.map((fc) => fc.name).filter(Boolean);
    const replyText =
      (response.text ?? '').trim() ||
      (actionNames.length > 0
        ? `Applied ${actionNames.join(', ')} in the 3D preview.`
        : 'Done.');

    return {
      status: 200,
      payload: {
        reply: replyText,
        actions: functionCalls.map((fc) => ({
          name: fc.name,
          args: fc.args ?? {},
        })),
        sources,
      },
    };
  } catch (err: unknown) {
    const formatted = formatGeminiError(err);
    console.error('Gemini API error:', formatted.message);
    return {
      status: formatted.status,
      payload: { error: formatted.message },
    };
  }
}
