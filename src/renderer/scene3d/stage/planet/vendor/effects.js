// SPDX-FileCopyrightText: 2026 BAR Team (Martijn / iX Studios, TimB)
// SPDX-License-Identifier: MIT
import * as THREE from 'three';

/**
 * PLANET EFFECTS MODULE
 * Contains: atmosphere, back glow, gas plume system, planet shader modifiers and the emissive shell.
 */
export const PLANET_EFFECTS = {};

// --- 1. ATMOSPHERE ---
PLANET_EFFECTS.createAtmosphere = (parentMesh, config, shaders, quality) => {
    const geometry = new THREE.SphereGeometry(1.0, quality.segments, quality.segments);
    const material = new THREE.ShaderMaterial({
        vertexShader: shaders.finalVert,
        fragmentShader: shaders.finalFrag,
        uniforms: {
            colorDeep: { value: new THREE.Color(config.AtmosphereDeep) },
            colorShallow: { value: new THREE.Color(config.AtmosphereShallow) },
            opacity: { value: config.AtmosphereOpacity },
            power: { value: config.AtmospherePower },
            sunPosition: { value: new THREE.Vector3() }, 
            rimStart: { value: config.AtmosphereRimStart ?? 0.2 },
            rimSoftness: { value: config.AtmosphereRimSoftness ?? 0.4 },
            sunBoost: { value: config.AtmosphereSunBoost ?? 2.0 },
            sunPower: { value: config.AtmosphereSunPower ?? 2.5 },
            terminatorStart: { value: config.AtmosphereTerminatorStart },
            terminatorWidth: { value: config.AtmosphereTerminatorWidth }
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        depthWrite: false
    });

    const mesh = new THREE.Mesh(geometry, material);
    const s = config.AtmosphereSize;
    mesh.scale.set(s, s, s);
    mesh.renderOrder = 2;
    return mesh;
};

// --- 2. BACK GLOW ---
PLANET_EFFECTS.createGlow = (scene, config, shaders) => {
    const geometry = new THREE.SphereGeometry(1.0, 64, 64);
    const material = new THREE.ShaderMaterial({
        vertexShader: shaders.glowVert,
        fragmentShader: shaders.glowFrag,
        uniforms: {
            glowColor: { value: new THREE.Color(config.BackGlowColor) },
            glowPower: { value: config.BackGlowPower },
            glowAlpha: { value: config.BackGlowAlpha }
        },
        transparent: true,
        blending: THREE.NormalBlending,
        side: THREE.BackSide,
        depthWrite: false
    });

    const mesh = new THREE.Mesh(geometry, material);
    const s = config.BackGlowSize;
    mesh.scale.set(s, s, s);
    return mesh;
};

// --- 3. SHADER MODIFIERS (MAIN PLANET) ---
PLANET_EFFECTS.modifyPlanetShader = (shader, config, shaders, cloudMap, dispMap, quality) => {
    shader.uniforms.sunPosition = { value: new THREE.Vector3() }; 
    shader.uniforms.time = { value: 0 };
    
    // Global Black Hole Toggle
    shader.uniforms.uBlackHoleMode = { value: config.BlackHoleMode ? 1.0 : 0.0 };

    shader.uniforms.emissivePulseSpeed = { value: config.EmissivePulseSpeed }; 
    shader.uniforms.emissivePulseScale = { value: config.EmissivePulseScale };
    shader.uniforms.uPulseBoost = { value: config.EmissivePulseBoost || 1.0 }; 
    shader.uniforms.uEmissiveColor = { value: new THREE.Color(config.EmissiveColor) }; 
    shader.uniforms.uEmissiveIntensity = { value: config.EmissiveIntensity };
    shader.uniforms.uEmissiveShadowOnly = { value: config.EmissiveShadowOnly ? 1.0 : 0.0 };
    shader.uniforms.uStormSeed = { value: Math.random() * 100.0 };

    shader.uniforms.tClouds = { value: cloudMap };
    shader.uniforms.tDisplacement = { value: dispMap };
    shader.uniforms.uCloudOffset = { value: 0.0 }; 
    
    const initShadow = quality.shadows ? config.ShadowOpacity : 0.0;
    shader.uniforms.uShadowOpacity = { value: initShadow }; 
    shader.uniforms.uEnableShadows = { value: quality.shadows ? 1.0 : 0.0 }; 
    shader.uniforms.uShadowShift = { value: config.ShadowShift }; 
    shader.uniforms.uShadowBoost = { value: config.ShadowBoost }; 
    
    shader.uniforms.uFogColor = { value: new THREE.Color(config.FogColor) };
    shader.uniforms.uFogHeight = { value: config.FogHeight };
    shader.uniforms.uFogOpacity = { value: config.FogOpacity };
    shader.uniforms.uFogFalloff = { value: config.FogFalloff };
    
    shader.uniforms.uSurfaceGlowColor = { value: new THREE.Color(config.SurfaceGlowColor) };
    shader.uniforms.uSurfaceGlowIntensity = { value: config.SurfaceGlowIntensity };
    shader.uniforms.uSurfaceGlowPower = { value: config.SurfaceGlowPower };
    shader.uniforms.uSurfaceGlowBias = { value: config.SurfaceGlowBias }; 
    
    shader.uniforms.uEnableStorms = { value: config.EnableStorms ? 1.0 : 0.0 };
    shader.uniforms.uLightningColor = { value: new THREE.Color(config.LightningColor) };
    shader.uniforms.uLightningColor2 = { value: new THREE.Color(config.LightningColor2) };
    shader.uniforms.uLightningIntensity = { value: config.LightningIntensity };
    shader.uniforms.uLightningFrequency = { value: config.LightningFrequency };
    shader.uniforms.uLightningThreshold = { value: config.LightningThreshold };
    shader.uniforms.uLightningDetail = { value: config.LightningDetail };
    
    shader.uniforms.uStormScale = { value: config.StormScale };
    shader.uniforms.uStormSpeed = { value: config.StormSpeed };
    shader.uniforms.uStormThreshold = { value: config.StormThreshold };
    shader.uniforms.uStormSoftness = { value: config.StormSoftness };
    shader.uniforms.uStormFlashRate = { value: config.StormFlashRate };
    shader.uniforms.uStormFlashDepth = { value: config.StormFlashDepth };
    
    shader.uniforms.uMoonPositions = { value: new Array(10).fill(0).map(() => new THREE.Vector3()) };
    shader.uniforms.uMoonSizes = { value: new Array(10).fill(0) };
    shader.uniforms.uMoonCount = { value: 0 };

    shader.fragmentShader = shaders.noiseChunk + '\n' + shader.fragmentShader; 
    
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWorldNormal; varying vec3 vWorldPosition; varying vec2 vUv2;`);
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\nvUv2 = uv;`);
    shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvWorldNormal = normalize(mat3(modelMatrix) * normal);\nvWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
        #include <common>
        varying vec3 vWorldNormal; varying vec3 vWorldPosition; varying vec2 vUv2; 
        uniform vec3 sunPosition; uniform float time; 
        
        uniform float uBlackHoleMode;

        uniform float emissivePulseSpeed; uniform float emissivePulseScale; 
        uniform float uPulseBoost; 
        uniform vec3 uEmissiveColor; uniform float uEmissiveIntensity; 
        uniform float uEmissiveShadowOnly;
        uniform float uStormSeed;
        uniform sampler2D tClouds; uniform sampler2D tDisplacement; 
        uniform float uCloudOffset; uniform float uShadowOpacity; uniform float uShadowShift; uniform float uShadowBoost; uniform float uEnableShadows; 
        uniform vec3 uFogColor; uniform float uFogHeight; uniform float uFogOpacity; uniform float uFogFalloff;
        uniform vec3 uSurfaceGlowColor; uniform float uSurfaceGlowIntensity; uniform float uSurfaceGlowPower; uniform float uSurfaceGlowBias; 
        uniform float uEnableStorms; uniform vec3 uLightningColor; uniform vec3 uLightningColor2; uniform float uLightningIntensity; uniform float uLightningFrequency; uniform float uLightningThreshold; uniform float uLightningDetail;
        uniform float uStormScale; uniform float uStormSpeed; uniform float uStormThreshold; uniform float uStormSoftness; uniform float uStormFlashRate; uniform float uStormFlashDepth;
        uniform vec3 uMoonPositions[10];
        uniform float uMoonSizes[10];
        uniform int uMoonCount;
    `);
    
    // --- MAP FRAGMENT (BASE TEXTURE DISTORTION) ---
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        vec2 finalUV = vUv2;
        if (uBlackHoleMode > 0.5) {
            vec3 lensViewDir = normalize(cameraPosition - vWorldPosition);
            float lensDot = dot(normalize(vWorldNormal), lensViewDir);
            vec2 lensDistortion = normalize(vWorldNormal).xy * 0.3 * (1.0 - abs(lensDot));
            finalUV = vUv2 - lensDistortion;
        }

        vec4 sampledDiffuseColor = vec4( 1.0 );
        #ifdef USE_MAP
            sampledDiffuseColor = texture2D( map, finalUV );
        #endif
        diffuseColor *= sampledDiffuseColor;

        if (uEnableShadows > 0.5) {
            vec2 shadowUv = finalUV; 
            shadowUv.x -= uCloudOffset; shadowUv.x += uShadowShift; 
            vec4 cloudTex = texture2D(tClouds, shadowUv);
            float boostedCloud = min(cloudTex.r * cloudTex.a * uShadowBoost, 1.0);
            float shadowVal = boostedCloud * uShadowOpacity;
            diffuseColor.rgb *= (1.0 - shadowVal);
        }
        
        float dispHeight = texture2D(tDisplacement, finalUV).x;
        float fogFactor = 1.0 - smoothstep(0.0, uFogHeight, dispHeight);
        fogFactor = pow(fogFactor, uFogFalloff);
        fogFactor *= uFogOpacity;
        diffuseColor.rgb = mix(diffuseColor.rgb, uFogColor, fogFactor);
    `);

    // --- NORMAL MAP (INLINE FIX) ---
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP
            vec2 finalUV_N = vUv2;
            if (uBlackHoleMode > 0.5) {
                vec3 lensViewDir = normalize(cameraPosition - vWorldPosition);
                float lensDot = dot(normalize(vWorldNormal), lensViewDir);
                vec2 lensDistortion = normalize(vWorldNormal).xy * 0.3 * (1.0 - abs(lensDot));
                finalUV_N = vUv2 - lensDistortion;
            }

            vec3 mapN = texture2D( normalMap, finalUV_N ).xyz * 2.0 - 1.0;
            mapN.xy *= normalScale;
            
            #ifdef USE_TANGENT
                normal = normalize( vTBN * mapN );
            #else
                vec3 q0 = dFdx( - vViewPosition.xyz );
                vec3 q1 = dFdy( - vViewPosition.xyz );
                vec2 st0 = dFdx( finalUV_N.xy );
                vec2 st1 = dFdy( finalUV_N.xy );
                vec3 N = normal;
                vec3 q1perp = cross( q1, N );
                vec3 q0perp = cross( N, q0 );
                vec3 T = q1perp * st0.x + q0perp * st1.x;
                vec3 B = q1perp * st0.y + q0perp * st1.y;
                float det = max( dot( T, T ), dot( B, B ) );
                float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
                float faceDir = gl_FrontFacing ? 1.0 : -1.0;
                normal = normalize( T * ( mapN.x * scale ) + B * ( mapN.y * scale ) + N * ( mapN.z * faceDir ) );
            #endif
        #endif
    `);

    // --- ROUGHNESS MAP ---
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
            vec2 finalUV_R = vUv2;
            if (uBlackHoleMode > 0.5) {
                vec3 lensViewDir = normalize(cameraPosition - vWorldPosition);
                float lensDot = dot(normalize(vWorldNormal), lensViewDir);
                vec2 lensDistortion = normalize(vWorldNormal).xy * 0.3 * (1.0 - abs(lensDot));
                finalUV_R = vUv2 - lensDistortion;
            }
            vec4 texelRoughness = texture2D( roughnessMap, finalUV_R );
            roughnessFactor *= texelRoughness.g;
        #endif
    `);

    // --- LIGHTING (INVERTED FIX) ---
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', `
        #include <lights_fragment_begin>
        vec3 effectiveNormal = (uBlackHoleMode > 0.5) ? -vWorldNormal : vWorldNormal;
        float geometricSunDot = dot(normalize(effectiveNormal), normalize(sunPosition));
        float shadowMask = smoothstep(-0.1, 0.1, geometricSunDot);
        reflectedLight.directDiffuse *= shadowMask;
        reflectedLight.directSpecular *= shadowMask;
    `);
    
    // --- EMISSIVE (Main Layer) ---
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
    #ifdef USE_EMISSIVEMAP
        vec2 emisUV = vUv2;
        if (uBlackHoleMode > 0.5) {
            vec3 lensViewDirEmis = normalize(cameraPosition - vWorldPosition);
            float lensDotEmis = dot(normalize(vWorldNormal), lensViewDirEmis);
            vec2 lensDistortionEmis = normalize(vWorldNormal).xy * 0.3 * (1.0 - abs(lensDotEmis));
            emisUV = vUv2 - lensDistortionEmis;
        }
        vec4 texEl = texture2D( emissiveMap, emisUV );
        float luma = dot(texEl.rgb, vec3(0.299, 0.587, 0.114));
        vec3 tinted = vec3(luma) * uEmissiveColor;
        vec3 original = texEl.rgb;
        float isWhite = step(0.95, (uEmissiveColor.r + uEmissiveColor.g + uEmissiveColor.b) / 3.0);
        vec3 finalColor = mix(tinted, original, isWhite);
        
        // --- SEAM HIDER FOR THE PULSE ---
        float seamWidthE = 0.05;
        float seamMaskE = smoothstep(0.0, seamWidthE, vUv2.x) * (1.0 - smoothstep(1.0 - seamWidthE, 1.0, vUv2.x));

        float noiseVal = snoise(vec3(emisUV * emissivePulseScale, time * emissivePulseSpeed));
        noiseVal *= seamMaskE;

        float normalizedNoise = clamp(0.5 + 0.5 * noiseVal, 0.0, 1.0);
        float sharpPulse = pow(normalizedNoise, 4.0);
        
        float sunDotE = dot(vWorldNormal, normalize(sunPosition));
        float nightMask = smoothstep(0.2, -0.2, sunDotE);
        float finalEmisFactor = mix(1.0, nightMask, uEmissiveShadowOnly);
        
        // Apply boost
        totalEmissiveRadiance = finalColor * uEmissiveIntensity * mix(0.5, 0.5 + (2.0 * uPulseBoost), sharpPulse) * finalEmisFactor;
    #endif
    `);
    
    // --- REST SHADER (Shadows/Dithering) ---
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        vec3 sunDirSh = normalize(sunPosition);
        float moonShadowC = 1.0;
        for(int i = 0; i < 10; i++) { 
            if(i >= uMoonCount) break;
            float distFrag = distance(vWorldPosition, sunPosition);
            float distMoon = distance(uMoonPositions[i], sunPosition);
            if (distMoon < distFrag) { 
                vec3 toFrag = vWorldPosition - uMoonPositions[i];
                float alongLight = dot(toFrag, sunDirSh); 
                vec3 perp = toFrag - sunDirSh * alongLight;
                float distSq = dot(perp, perp);
                float rad = uMoonSizes[i] * 1.2; 
                if(distSq < rad * rad) {
                    float dist = sqrt(distSq);
                    float shadow = smoothstep(rad, rad * 0.5, dist);
                    moonShadowC *= (1.0 - shadow); 
                }
            }
        }
        float sunFacing = dot(normalize(vWorldNormal), sunDirSh);
        float shadowSideMask = smoothstep(-0.1, 0.1, sunFacing);
        moonShadowC = mix(1.0, moonShadowC, shadowSideMask);
        reflectedLight.directDiffuse *= moonShadowC;
        reflectedLight.directSpecular *= moonShadowC;
        reflectedLight.indirectDiffuse *= moonShadowC;
    `);

    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `
        #include <dithering_fragment>
        vec3 viewDir = normalize(cameraPosition - vWorldPosition);
        float viewDotRaw = dot(normalize(vWorldNormal), viewDir);
        float viewDotNormal = max(0.0, viewDotRaw);
        float rimFactorNormal = clamp((1.0 - viewDotNormal) + uSurfaceGlowBias, 0.0, 1.0);
        float fresnelNormal = pow(rimFactorNormal, uSurfaceGlowPower);
        float viewDotBH = abs(viewDotRaw);
        float rimFactorBH = clamp((1.0 - viewDotBH) * 1.5, 0.0, 1.0);
        float fresnelBH = pow(rimFactorBH, uSurfaceGlowPower * 0.8);
        float fresnel = mix(fresnelNormal, fresnelBH, uBlackHoleMode);
        vec3 sunDirGlow = normalize(sunPosition);
        float sunDot2 = max(0.0, dot(normalize(vWorldNormal), sunDirGlow));
        vec3 surfaceGlow = uSurfaceGlowColor * fresnel * sunDot2 * uSurfaceGlowIntensity;
        surfaceGlow *= moonShadowC;
        gl_FragColor.rgb += surfaceGlow;

        if (uEnableStorms > 0.5) {
            vec2 rotUv = vUv2;
            if (uBlackHoleMode > 0.5) {
                vec3 lensViewDirS = normalize(cameraPosition - vWorldPosition);
                float lensDotS = dot(normalize(vWorldNormal), lensViewDirS);
                vec2 lensDistortionS = normalize(vWorldNormal).xy * 0.3 * (1.0 - abs(lensDotS));
                rotUv -= lensDistortionS;
            }
            rotUv.x -= uCloudOffset; 
            vec4 stormTex = texture2D(tClouds, rotUv);
            float stormDensity = stormTex.r * stormTex.a; 
            float cloudMask = smoothstep(uLightningThreshold, uLightningThreshold + 0.1, stormDensity);
            vec3 stormPos = vec3(rotUv * uStormScale + vec2(uStormSeed, uStormSeed * 0.5), time * uStormSpeed);
            float normStormNoise = snoise(stormPos) * 0.5 + 0.5;
            float systemMask = smoothstep(uStormThreshold, uStormThreshold + max(0.001, uStormSoftness), normStormNoise);
            float strobeVal = snoise(vec3(time * uStormFlashRate + uStormSeed, 123.45, 678.90)) * 0.5 + 0.5;
            systemMask *= mix(1.0, strobeVal, uStormFlashDepth);
            vec3 noisePos = vec3(rotUv * uLightningDetail + vec2(uStormSeed * 2.0, 0.0), time * uLightningFrequency);
            float normNoise = snoise(noisePos) * 0.5 + 0.5;
            float flash = smoothstep(0.6, 1.0, normNoise) * cloudMask * systemMask;
            float seamWidth = 0.05; 
            float seamMask = smoothstep(0.0, seamWidth, vUv2.x) * (1.0 - smoothstep(1.0 - seamWidth, 1.0, vUv2.x));
            float poleWidth = 0.09;
            float poleMask = smoothstep(0.0, poleWidth, vUv2.y) * (1.0 - smoothstep(1.0 - poleWidth, 1.0, vUv2.y));
            float totalMask = seamMask * poleMask;
            vec3 flashColor = mix(uLightningColor, uLightningColor2, snoise(vec3(time * 0.5, rotUv.x + uStormSeed, rotUv.y)));
            gl_FragColor.rgb += flash * flashColor * uLightningIntensity * totalMask;
        }
    `);

    return shader.uniforms;
};

// --- 4. GAS PLUMES SYSTEM ---
PLANET_EFFECTS.GasSystem = class {
    constructor(scene, config, shaders) {
        this.scene = scene;
        this.config = config;
        this.shaders = shaders;
        this.group = new THREE.Group();
        this.group.name = 'GasPlumes';
        this.materials = [];
        this.savedImageData = null; 
        this.rebuild('HIGH');
    }

    init(emissiveTexture) {
        if (emissiveTexture && emissiveTexture.image) {
            const img = emissiveTexture.image;
            const width = 512; 
            const height = 256;
            const canvas = document.createElement('canvas');
            canvas.width = width; canvas.height = height;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if(img.crossOrigin !== "Anonymous") img.crossOrigin = "Anonymous";
            if (this.config.GasBlurPx > 0) ctx.filter = `blur(${this.config.GasBlurPx}px)`;
            try {
                ctx.drawImage(img, 0, 0, width, height);
                const data = ctx.getImageData(0, 0, width, height).data;
                this.savedImageData = { data, width, height };
                this.rebuild('HIGH');
            } catch(e) { console.warn("GasSystem: Texture data access error", e); }
        }
    }

    rebuild(tierName) {
        if (this.group.children) {
             for (let i = this.group.children.length - 1; i >= 0; i--) {
                const child = this.group.children[i];
                this.group.remove(child);
                if(child.geometry) child.geometry.dispose();
            }
        }
        this.materials = [];
        if (!this.savedImageData || !this.config.GasMaxCount) return;
        
        const maxParticles = this.config.GasMaxCount;
        const { data, width, height } = this.savedImageData;
        const thresholdVal = this.config.GasThreshold * 255; 
        const validPositions = [];
        const step = 4; 
        for (let y = 0; y < height; y += step) {
            for (let x = 0; x < width; x += step) {
                const i = (y * width + x) * 4;
                if (data[i] !== undefined) {
                    const brightness = (data[i] + data[i+1] + data[i+2]) / 3;
                    if (brightness > thresholdVal) { validPositions.push({ u: x / width, v: y / height }); }
                }
            }
        }
        if (validPositions.length === 0) return;

        const geometry = new THREE.PlaneGeometry(1, 1);
        geometry.translate(0, 0.5, 0); 
        const count = Math.min(maxParticles, validPositions.length * 5); 
        const defaultVert = `varying vec2 vUv; void main() { vUv = uv; vec4 worldPosition = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * worldPosition; }`;
        const defaultFrag = `uniform float time; uniform float speed; uniform vec3 color; uniform float opacity; varying vec2 vUv; float random (in vec2 st) { return fract(sin(dot(st.xy, vec2(12.9898,78.233))) * 43758.5453123); } float noise (in vec2 st) { vec2 i = floor(st); vec2 f = fract(st); float a = random(i); float b = random(i + vec2(1.0, 0.0)); float c = random(i + vec2(0.0, 1.0)); float d = random(i + vec2(1.0, 1.0)); vec2 u = f*f*(3.0-2.0*f); return mix(a, b, u.x) + (c - a)* u.y * (1.0 - u.x) + (d - b) * u.x * u.y; } void main() { float vFade = smoothstep(0.0, 0.5, vUv.y) * (1.0 - smoothstep(0.2, 1.0, vUv.y)); float hFade = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x)); float totalFade = vFade * hFade; float n = noise(vec2(vUv.x * 6.5, vUv.y * 3.5 - time * speed * 0.6)); gl_FragColor = vec4(color, n * totalFade * opacity); }`;

        for (let k = 0; k < count; k++) {
            const randomPixel = validPositions[Math.floor(Math.random() * validPositions.length)];
            const phi = randomPixel.v * Math.PI; 
            const theta = (randomPixel.u * 2 * Math.PI) + (this.config.GasRotationOffset || -1.57); 
            const position = new THREE.Vector3().setFromSphericalCoords(5.0, phi, theta);
            const material = new THREE.ShaderMaterial({
                vertexShader: this.shaders.gasVert || defaultVert,
                fragmentShader: this.shaders.gasFrag || defaultFrag,
                uniforms: {
                    time: { value: Math.random() * 100 },
                    speed: { value: 0.5 + Math.random() },
                    color: { value: new THREE.Color(this.config.GasColor) },
                    opacity: { value: this.config.GasOpacity }
                },
                transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
            });
            const mesh = new THREE.Mesh(geometry, material);
            mesh.position.copy(position);
            mesh.frustumCulled = false;
            mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), position.clone().normalize());
            mesh.rotateY(Math.random() * Math.PI * 2);
            const w = this.config.GasBaseWidth * (0.8 + Math.random() * 0.4);
            const l = this.config.GasBaseLength * (0.8 + Math.random() * 0.4);
            mesh.scale.set(w, l, 1);
            mesh.renderOrder = 3; 
            this.group.add(mesh);
            this.materials.push(material);
        }
    }

    update(elapsed) {
        this.materials.forEach(m => {
            m.uniforms.time.value = elapsed;
            m.uniforms.opacity.value = this.config.GasOpacity;
            m.uniforms.color.value.setHex(this.config.GasColor);
        });
    }
};

// --- 5. EMISSIVE SHELL (SEPARATE GLOW LAYER) ---
PLANET_EFFECTS.createEmissiveShell = (config, shaders, emissiveMap) => {
    // Sphere geometry (radius 5.0 to match the planet), 128 segments
    const geometry = new THREE.SphereGeometry(5.0, 128, 128);
    
    // Custom shader for the separate emissive layer
    const customVert = `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;
        varying vec3 vViewDirection; // computed in the vertex shader
        
        void main() {
            vUv = uv;
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldPosition = worldPos.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            
            // Compute the view direction here (cameraPosition is always available in the vertex shader)
            vViewDirection = cameraPosition - worldPos.xyz;
            
            gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
    `;

    const customFrag = `
        uniform sampler2D tEmissive;
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uIntensity;
        uniform float uPulseSpeed;
        uniform float uPulseScale;
        uniform float uPulseBoost;
        uniform float uDistort; // 0.0 = Off, 1.0 = On
        uniform float uVortexStrength; 
        uniform float uDopplerStrength; 
        // Do not declare cameraPosition here; it is built in and causes a redefinition error
        
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;
        varying vec3 vViewDirection; // use the varying
        
        // NOISE (Simplified for shell)
        vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
        vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
        vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
        vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
        float snoise(vec3 v) { 
          const vec2  C = vec2(1.0/6.0, 1.0/3.0) ;
          const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);
          vec3 i  = floor(v + dot(v, C.yyy) );
          vec3 x0 = v - i + dot(i, C.xxx) ;
          vec3 g = step(x0.yzx, x0.xyz);
          vec3 l = 1.0 - g;
          vec3 i1 = min( g.xyz, l.zxy );
          vec3 i2 = max( g.xyz, l.zxy );
          vec3 x1 = x0 - i1 + C.xxx;
          vec3 x2 = x0 - i2 + C.yyy;
          vec3 x3 = x0 - D.yyy;
          i = mod289(i); 
          vec4 p = permute( permute( permute( 
                      i.z + vec4(0.0, i1.z, i2.z, 1.0 ))
                    + i.y + vec4(0.0, i1.y, i2.y, 1.0 )) 
                    + i.x + vec4(0.0, i1.x, i2.x, 1.0 ));
          float n_ = 0.142857142857; 
          vec3  ns = n_ * D.wyz - D.xzx;
          vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
          vec4 x_ = floor(j * ns.z);
          vec4 y_ = floor(j - 7.0 * x_ );
          vec4 x = x_ *ns.x + ns.yyyy;
          vec4 y = y_ *ns.x + ns.yyyy;
          vec4 h = 1.0 - abs(x) - abs(y);
          vec4 b0 = vec4( x.xy, y.xy );
          vec4 b1 = vec4( x.zw, y.zw );
          vec4 s0 = floor(b0)*2.0 + 1.0;
          vec4 s1 = floor(b1)*2.0 + 1.0;
          vec4 sh = -step(h, vec4(0.0));
          vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy ;
          vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww ;
          vec3 p0 = vec3(a0.xy,h.x);
          vec3 p1 = vec3(a0.zw,h.y);
          vec3 p2 = vec3(a1.xy,h.z);
          vec3 p3 = vec3(a1.zw,h.w);
          vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
          p0 *= norm.x;
          p1 *= norm.y;
          p2 *= norm.z;
          p3 *= norm.w;
          vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
          m = m * m;
          return 42.0 * dot( m*m, vec4( dot(p0,x0), dot(p1,x1), 
                                        dot(p2,x2), dot(p3,x3) ) );
        }

        void main() {
            vec3 viewDir = normalize(vViewDirection); // use the varying
            vec2 finalUV = vUv;
            
            // LENS DISTORTION
            if (uDistort > 0.5) {
                // vec3 lensViewDir = normalize(cameraPosition - vWorldPosition); // replaced by the varying
                float lensDot = dot(normalize(vWorldNormal), viewDir);
                vec2 lensDistortion = normalize(vWorldNormal).xy * 0.3 * (1.0 - abs(lensDot));
                finalUV = vUv - lensDistortion;
            }
            
            // --- VORTEX LOGIC START ---
            if (uVortexStrength > 0.001) {
                vec2 centered = finalUV - 0.5;
                float dist = length(centered);
                float angle = atan(centered.y, centered.x);
                angle += uVortexStrength * (1.0 / (dist + 0.1)) * uTime * 0.1;
                finalUV = vec2(cos(angle), sin(angle)) * dist + 0.5;
            }
            // --- VORTEX LOGIC END ---
            
            vec4 tex = texture2D(tEmissive, finalUV);
            
            // SEAM HIDER FOR THE SHELL
            float seamWidth = 0.05;
            float seamMask = smoothstep(0.0, seamWidth, vUv.x) * (1.0 - smoothstep(1.0 - seamWidth, 1.0, vUv.x));

            // Pulse Logic
            float noiseVal = snoise(vec3(finalUV * uPulseScale, uTime * uPulseSpeed));
            noiseVal *= seamMask;

            float pulse = clamp(0.5 + 0.5 * noiseVal, 0.0, 1.0);
            float sharpPulse = pow(pulse, 3.0);
            
            // Apply boost
            vec3 finalColor = tex.rgb * uColor * uIntensity * mix(0.8, 0.8 + (0.7 * uPulseBoost), sharpPulse);
            
            // --- DOPPLER BEAMING ---
            if (uDopplerStrength > 0.001) {
                vec3 up = vec3(0.0, 1.0, 0.0);
                vec3 tangent = cross(up, vWorldNormal);
                
                // float velocityTowardsCamera = dot(normalize(tangent), viewDir); 
                // viewDir comes from the varying
                float velocityTowardsCamera = dot(normalize(tangent), viewDir);
                
                float dopplerFactor = 1.0 + (velocityTowardsCamera * uDopplerStrength);
                finalColor *= max(0.0, dopplerFactor);
                
                finalColor.b += max(0.0, velocityTowardsCamera * 0.2 * uDopplerStrength);
                finalColor.r += max(0.0, -velocityTowardsCamera * 0.2 * uDopplerStrength);
            }
            
            // Alpha: Based on brightness (black = transparent)
            float luma = dot(finalColor, vec3(0.299, 0.587, 0.114));
            float alpha = smoothstep(0.01, 0.1, luma); 
            
            gl_FragColor = vec4(finalColor, alpha);
        }
    `;

    const material = new THREE.ShaderMaterial({
        vertexShader: customVert,
        fragmentShader: customFrag,
        uniforms: {
            tEmissive: { value: emissiveMap },
            uTime: { value: 0 },
            uColor: { value: new THREE.Color(config.EmissiveColor) },
            uIntensity: { value: config.EmissiveShellIntensity !== undefined ? config.EmissiveShellIntensity : config.EmissiveIntensity },
            uPulseSpeed: { value: config.EmissivePulseSpeed },
            uPulseScale: { value: config.EmissivePulseScale },
            uPulseBoost: { value: config.EmissivePulseBoost || 1.0 }, 
            uDistort: { value: (config.EmissiveDistortion || config.BlackHoleMode) ? 1.0 : 0.0 },
            uVortexStrength: { value: config.EmissiveVortexSpeed || 0.0 },
            uDopplerStrength: { value: config.EmissiveDoppler || 0.0 },
            cameraPosition: { value: new THREE.Vector3() } // JS update keeps working
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        // side: THREE.DoubleSide // Replaced with config
        side: config.EmissiveDoubleSide ? THREE.DoubleSide : THREE.FrontSide, 
        depthWrite: false
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 3; 
    // Initial visibility check
    mesh.visible = (config.EmissiveShellIntensity > 0.001);
    
    return mesh;
};
