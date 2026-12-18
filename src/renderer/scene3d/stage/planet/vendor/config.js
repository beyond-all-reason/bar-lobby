// SPDX-FileCopyrightText: 2026 BAR Team (Martijn / iX Studios, TimB)
// SPDX-License-Identifier: MIT

/**
 * Default planet settings. The JSON from the Planet Creator / CMS
 * ({ config: {...}, textures: {...} }) is merged on top of these.
 */
export const DEFAULT_CONFIG = Object.freeze({
    // --- INITIAL ROTATION & ZOOM ---
    InitialRotation:    0.0,
    LockInitialDistance: true, 
    InitialCameraDistance: 20.0,
    RotationSpeed:      0.05, 
    
    // --- BLACK HOLE / SINGULARITY MODE ---
    BlackHoleMode:      false, 

    // --- EMISSIVE SHELL ---
    EmissiveScale:      1.005,
    EmissiveDistortion: true,
    EmissiveShellIntensity: 0.0, 
    EmissiveDoubleSide: false,
    EmissivePulseBoost: 1.0,
    EmissiveVortexSpeed: 0.0,
    EmissiveDoppler:    0.0, // Doppler effect strength

    // Shell Rotation
    EmissiveShellRotateX: 0.0,
    EmissiveShellRotateY: 0.0,
    EmissiveShellRotateZ: 0.0,

    // Planet Orientation
    PlanetTiltX: 0.0, 

    // SYSTEM ORIENTATION
    SystemTiltX:        12.06,
    SystemTiltZ:        16.74,

    // SUN SETTINGS
    SunAngle:           0.4,
    SunHeight:          10.0, 
    SunColor:           0xe3eef2, 
    SunStrength:        10.0,
    SunAutoRotateSpeed: 0.0,      

    // Surface Glow
    SurfaceGlowColor:     0x88ffff, 
    SurfaceGlowIntensity: 1.5,      
    SurfaceGlowPower:     4.0,      
    SurfaceGlowBias:      0.0,      

    // --- LIGHTNING / STORMS ---
    EnableStorms:         false,    
    LightningColor:       0xffffff, 
    LightningColor2:      0xcdb4ff, 
    LightningIntensity:   7.0,      
    LightningFrequency:   1.1,      
    LightningThreshold:   0.50,     
    LightningDetail:      4.4,
    
    // Storm Systems
    StormScale:           3.5,      
    StormSpeed:           0.05,     
    StormThreshold:       0.54,     
    StormSoftness:        0.17,
    StormFlashRate:       8.5,     
    StormFlashDepth:      1.0,      

    // Atmosphere
    AtmosphereDeep:     0x84ceea,      
    AtmosphereShallow:  0x88ffff,    
    AtmosphereSize:     6.0,      
    AtmosphereOpacity:  0.6,      
    AtmospherePower:    2.0,
    AtmosphereRimStart:   0.75,  
    AtmosphereRimSoftness: 0.225,  
    AtmosphereSunBoost:   5.0,   
    AtmosphereSunPower:   2.5,    
    AtmosphereTerminatorStart: -0.015, 
    AtmosphereTerminatorWidth:  0.4, 

    BackGlowColor:      0x395660,
    BackGlowSize:       6.7,
    BackGlowPower:      10, 
    BackGlowAlpha:      1.0,      
    
    EmissiveIntensity:  6.0, 
    EmissiveColor:      0xffffff, 
    EmissivePulseSpeed: 0.2,      
    EmissivePulseScale: 8.0, 
    EmissiveShadowOnly: false,
    
    CloudsOpacity:      0.8,      
    CloudsColor:        0xffffff, 
    CloudsDisplacement: 0.05,      
    CloudsBumpScale:    1.5,      
    CloudsSpeed:        0.0005, 
    CloudsTilt:         0.2,    
    CloudsSize:         5.65, 
    CloudsUseAlphaMap:  true, 
    
    ShadowOpacity:      0.8,   
    ShadowBoost:        1.5,   
    ShadowShift:        0.0,   

    FogColor:           0xaaaaaa, 
    FogHeight:          0.01,      
    FogOpacity:         0.1,      
    FogFalloff:         1.5,      
    
    // --- GAS PLUMES SETTINGS ---
    GasColor:           0xa0f0ff,
    GasOpacity:         0.15,      
    DisplacementScale:  0.5,
    DisplacementBias:   -0.1,
    NormalScale:        0.7,
    AmbientColor:       0x66c8d7,
    AmbientStrength:    0.5, 
    GasThreshold:       0.02, 
    GasMaxCount:        120,
    GasBaseWidth:       1.3,
    GasBaseLength:      1.2,
    GasRotationOffset:  -1.57,
    
    // FADE SETTINGS 
    GasFadeStart:       0.2, 
    GasFadeEnd:         0.5,

    GasBlurPx:          0, 
    ExportWidth:        3840,

    // --- RINGS ---
    RingsEnabled:       false,    
    RingsInnerRadius:   7.0,      
    RingsOuterRadius:   12.0,     
    RingsColor1:        0xcfb997, 
    RingsColor2:        0x5c4e3d, 
    RingsOpacity:       0.771,    
    RingsDetail:        12.593,   
    RingsBandwidth:     2.455,    
    RingsGrain:         0.351,    
    RingsGrainScale:    1000.0,   
    RingsGrainScale2:   1169.61,  
    RingsGrainContrast: 0.147,    
    RingsGrainBalance:  0.58,     
    RingsBrightnessBoost: 1.0,    
    RingsSpecularPower:     80.0,
    RingsSpecularIntensity: 8.0,
    RingsRotationSpeed: 0.02,    
    RingsAxisX:         12.06,    
    RingsAxisZ:         16.74,

    // --- MOONS ---
    MoonsEnabled:       false,    
    MoonsCount:         3,        
    MoonsTint:          0xcccccc, 
    MoonsVariant:       0x886644, 
    MoonsSizeMain:      1.0,      
    MoonsSizeMin:       0.4,      
    MoonsSizeMax:       0.8,      
    MoonsOrbitStart:    14.0,     
    MoonsOrbitSpacing:  4.0,      
    MoonsOrbitJitter:   0.3,      
    MoonsOrbitSpeed:    0.001,    
    MoonsGravityFactor: 1.5,      
    MoonsChaosMode:     false,    
    MoonsBumpStrength:  0.5,
    MoonsRandomRotation: 0.0,     
    MoonsAsteroidFactor: 0.0,     
    MoonsAsteroidNoiseScale: 2.0  
});

/** Empty texture set; all URLs come from the planet JSON or options.textures. */
export const DEFAULT_TEXTURES = Object.freeze({
    diffuse: '', displacement: '', normal: '', roughness: '',
    emissive: '', clouds: '', moon1: '', moon2: ''
});

/** Planet sphere radius in world units. */
export const PLANET_RADIUS = 5.0;

/**
 * Black inner sphere that hides seams/holes in the displaced surface.
 * The lowest possible surface point is PLANET_RADIUS + DisplacementBias (heightmap value 0),
 * so the sphere sits 0.1 below that, but never above BLACKOUT_MAX_RADIUS — a larger sphere
 * showed through on planets with a high bias.
 */
export const BLACKOUT_MAX_RADIUS = 4.9;
export function blackoutRadius(config) {
    const bias = Number(config.DisplacementBias || 0);
    return Math.max(0.1, Math.min(BLACKOUT_MAX_RADIUS, PLANET_RADIUS + bias - 0.1));
}

const STATIC_SHADERS = {
    gasFrag: `uniform float time; uniform float speed; uniform vec3 color; uniform float opacity; varying vec2 vUv; varying float vViewFade; float random (in vec2 st) { return fract(sin(dot(st.xy, vec2(12.9898,78.233))) * 43758.5453123); } float noise (in vec2 st) { vec2 i = floor(st); vec2 f = fract(st); float a = random(i); float b = random(i + vec2(1.0, 0.0)); float c = random(i + vec2(0.0, 1.0)); float d = random(i + vec2(1.0, 1.0)); vec2 u = f*f*(3.0-2.0*f); return mix(a, b, u.x) + (c - a)* u.y * (1.0 - u.x) + (d - b) * u.x * u.y; } void main() { float vFade = smoothstep(0.0, 0.5, vUv.y) * (1.0 - smoothstep(0.2, 1.0, vUv.y)); float hFade = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x)); float totalFade = vFade * hFade * vViewFade; float n = noise(vec2(vUv.x * 6.5, vUv.y * 3.5 - time * speed * 0.6)); gl_FragColor = vec4(color, n * totalFade * opacity); }`,
    glowVert: `varying vec3 vNormal; void main() { vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    glowFrag: `uniform vec3 glowColor; uniform float glowPower; uniform float glowAlpha; varying vec3 vNormal; void main() { float intensity = pow(max(0.55 - dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0), glowPower); gl_FragColor = vec4(glowColor, intensity * glowAlpha); }`,
    finalVert: `varying vec3 vWorldNormal; varying vec3 vViewNormal; void main() { vWorldNormal = normalize(mat3(modelMatrix) * normal); vViewNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    finalFrag: `uniform vec3 colorDeep; uniform vec3 colorShallow; uniform float opacity; uniform float power; uniform vec3 sunPosition; uniform float rimStart; uniform float rimSoftness; uniform float sunBoost; uniform float sunPower; uniform float terminatorStart; uniform float terminatorWidth; varying vec3 vWorldNormal; varying vec3 vViewNormal; void main() { vec3 viewDir = vec3(0.0, 0.0, 1.0); vec3 viewNormal = normalize(vViewNormal); vec3 worldNormal = normalize(vWorldNormal); float ndv = clamp(dot(viewNormal, viewDir), 0.0, 1.0); float rimRaw = 1.0 - ndv; float fres = pow(rimRaw, power); float rim = smoothstep(rimStart, rimStart + max(rimSoftness, 0.0001), rimRaw); vec3 sunDir = normalize(sunPosition); float sunDot = dot(worldNormal, sunDir); float dayMask = smoothstep(terminatorStart, terminatorStart + max(terminatorWidth, 0.0001), sunDot); float terminatorGlow = pow(clamp(1.0 - sunDot, 0.0, 1.0), sunPower) * step(0.0, sunDot); vec3 baseColor = mix(colorDeep, colorShallow, fres); vec3 finalColor = baseColor * (1.0 + sunBoost * terminatorGlow); float alpha = opacity * rim * dayMask; gl_FragColor = vec4(finalColor, alpha); }`,
    noiseChunk: `vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; } vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; } vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); } vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; } float snoise(vec3 v) { const vec2 C = vec2(1.0/6.0, 1.0/3.0); const vec4 D = vec4(0.0, 0.5, 1.0, 2.0); vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx); vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1.0 - g; vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy); vec3 x1 = x0 - i1 + C.xxx; vec3 x2 = x0 - i2 + C.yyy; vec3 x3 = x0 - D.yyy; i = mod289(i); vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0)); float n_ = 0.142857142857; vec3 ns = n_ * D.wyz - D.xzx; vec4 j = p - 49.0 * floor(p * ns.z * ns.z); vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7.0 * x_); vec4 x = x_ * ns.x + ns.yyyy; vec4 y = y_ * ns.x + ns.yyyy; vec4 h = 1.0 - abs(x) - abs(y); vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw); vec4 s0 = floor(b0)*2.0 + 1.0; vec4 s1 = floor(b1)*2.0 + 1.0; vec4 sh = -step(h, vec4(0.0)); vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww; vec3 p0 = vec3(a0.xy, h.x); vec3 p1 = vec3(a0.zw, h.y); vec3 p2 = vec3(a1.xy, h.z); vec3 p3 = vec3(a1.zw, h.w); vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3))); p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w; vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0); m = m * m; return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3))); }`
};

/**
 * Builds the shader set for one planet. gasVert depends on GasFadeStart/End and
 * supports InstancedMesh (same as the "hard override" in the old Webflow main script).
 */
export function createShaders(config) {
    const fadeStart = config.GasFadeStart || 0.1;
    const fadeEnd = config.GasFadeEnd || 0.4;
    return {
        ...STATIC_SHADERS,
        gasVert: `
            varying vec2 vUv;
            varying float vViewFade;

            void main() {
                vUv = uv;
                #ifdef USE_INSTANCING
                    mat4 instanceMat = instanceMatrix;
                    vec3 localNormal = mat3(instanceMat) * normal;
                    vec4 worldPosRaw = modelMatrix * instanceMat * vec4(position, 1.0);
                #else
                    vec3 localNormal = normal;
                    vec4 worldPosRaw = modelMatrix * vec4(position, 1.0);
                #endif
                vec3 worldNormal = normalize(mat3(modelMatrix) * localNormal);
                vec3 worldPos = worldPosRaw.xyz;
                vec3 viewDir = normalize(cameraPosition - worldPos);
                float viewDot = abs(dot(worldNormal, viewDir));
                vViewFade = smoothstep(${fadeStart}, ${fadeEnd}, viewDot);
                gl_Position = projectionMatrix * viewMatrix * worldPosRaw;
            }
        `
    };
}
