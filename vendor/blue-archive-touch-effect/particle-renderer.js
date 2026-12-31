import { Geometry, Mesh, Program } from 'ogl';
import { gammaToLinear } from './bloom.js';
import { unityMeshById, unityMeshFrontFace } from './geometry.js';
import { evaluateParticle } from './state.js';
import alphaBlendAddFragment from './shaders/core.frag.js';
import dissolveFragment from './shaders/dissolve.frag.js';
import additiveFragment from './shaders/sprite.frag.js';
import worldVertex from './shaders/world.vert.js';
const firstTextureId = (material)=>material.textureIds[0]?.split('=')[1];
const parseTextureId = (material, property)=>material.textureIds.find((entry)=>entry.startsWith(`${property}=`))?.slice(property.length + 1);
const linearVertexColor = (color, convert)=>convert ? [
        gammaToLinear(color.r),
        gammaToLinear(color.g),
        gammaToLinear(color.b),
        color.a
    ] : [
        color.r,
        color.g,
        color.b,
        color.a
    ];
export const createParticleRenderer = (renderer, config, textureById, dimensions, getTime)=>{
    const gl = renderer.gl;
    const quadGeometry = new Geometry(gl, {
        position: {
            size: 3,
            data: new Float32Array([
                -0.5,
                -0.5,
                0,
                0.5,
                -0.5,
                0,
                -0.5,
                0.5,
                0,
                0.5,
                0.5,
                0
            ])
        },
        uv: {
            size: 2,
            data: new Float32Array([
                0,
                0,
                1,
                0,
                0,
                1,
                1,
                1
            ])
        },
        index: {
            data: new Uint16Array([
                0,
                1,
                2,
                2,
                1,
                3
            ])
        }
    });
    const meshGeometries = new Map();
    const meshFrontFaces = new Map();
    const particleMeshes = new Map();
    const getGeometry = (system)=>{
        if (system.renderer.renderMode !== 'Mesh') return quadGeometry;
        const id = system.renderer.meshId;
        if (!meshGeometries.has(id)) {
            const source = unityMeshById(id);
            meshGeometries.set(id, new Geometry(gl, {
                position: {
                    size: 3,
                    data: source.position
                },
                uv: {
                    size: 2,
                    data: source.uv
                },
                index: {
                    data: source.index
                }
            }));
        }
        return meshGeometries.get(id);
    };
    const additiveUniforms = {
        uOrigin: {
            value: [
                0,
                0
            ]
        },
        uViewport: {
            value: [
                1,
                1
            ]
        },
        uScale: {
            value: 1
        },
        uRotation: {
            value: 0
        },
        uUvRect: {
            value: [
                0,
                0,
                1,
                1
            ]
        },
        uOrthoSize: {
            value: 0.5
        },
        uTexture: {
            value: null
        },
        uParticleColor: {
            value: [
                1,
                1,
                1,
                1
            ]
        },
        uMaterialColor: {
            value: [
                1,
                1,
                1,
                1
            ]
        },
        uLayerTint: {
            value: [
                1,
                1,
                1
            ]
        },
        uLayerIntensity: {
            value: 1
        },
        uLayerOpacity: {
            value: 1
        }
    };
    const alphaUniforms = {
        ...additiveUniforms,
        uMultiply: {
            value: 1
        },
        uRgbRgba: {
            value: 0
        },
        uIgnoreMainTextureRgb: {
            value: 0
        }
    };
    const dissolveUniforms = {
        ...additiveUniforms,
        uDissolve: {
            value: 0
        }
    };
    const makeProgram = (fragment, uniforms)=>new Program(gl, {
            vertex: worldVertex,
            fragment,
            uniforms,
            transparent: true,
            depthTest: true,
            depthWrite: false,
            depthFunc: gl.LEQUAL,
            cullFace: gl.BACK
        });
    const additiveProgram = makeProgram(additiveFragment, additiveUniforms);
    additiveProgram.setBlendFunc(gl.ONE, gl.ONE);
    const alphaProgram = makeProgram(alphaBlendAddFragment, alphaUniforms);
    alphaProgram.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const dissolveProgram = makeProgram(dissolveFragment, dissolveUniforms);
    dissolveProgram.setBlendFunc(gl.SRC_ALPHA, gl.ONE);
    const setRasterState = (program, material)=>{
        program.depthTest = material.zTest !== 8;
        program.depthWrite = material.zWrite !== 0;
        program.depthFunc = material.zTest === 4 ? gl.LEQUAL : gl.ALWAYS;
        program.cullFace = material.cull === 0 ? false : material.cull === 1 ? gl.FRONT : gl.BACK;
    };
    const render = (gesture, system)=>{
        const data = system.data;
        const material = data.renderer.material;
        if (!data.renderer.enabled || !material) return;
        let program;
        let uniforms;
        if (material.shader.endsWith('/AlphaBlendAdd')) {
            program = alphaProgram;
            uniforms = alphaUniforms;
        } else if (material.shader.endsWith('/TriangleDissolve')) {
            program = dissolveProgram;
            uniforms = dissolveUniforms;
        } else {
            program = additiveProgram;
            uniforms = additiveUniforms;
        }
        setRasterState(program, material);
        if (data.renderer.renderMode === 'Mesh') {
            if (!meshFrontFaces.has(data.renderer.meshId)) meshFrontFaces.set(data.renderer.meshId, unityMeshFrontFace(data.renderer.meshId));
            program.frontFace = meshFrontFaces.get(data.renderer.meshId) === 'cw' ? gl.CW : gl.CCW;
        } else program.frontFace = gl.CCW;
        const textureProperty = material.shader.endsWith('/TriangleDissolve') ? 'Texture2D_59799BE' : '_Texture';
        uniforms.uTexture.value = textureById.get(parseTextureId(material, textureProperty) ?? firstTextureId(material) ?? '') ?? null;
        uniforms.uMaterialColor.value = [
            material.color.r,
            material.color.g,
            material.color.b,
            material.color.a
        ];
        const appearance = config.layerAppearance[data.id] ?? {
            tint: {
                r: 1,
                g: 1,
                b: 1
            },
            intensity: 1,
            opacity: 1
        };
        const tint = appearance.tint;
        uniforms.uLayerTint.value = config.scene.activeColorSpace === 'Linear' ? [
            gammaToLinear(tint.r),
            gammaToLinear(tint.g),
            gammaToLinear(tint.b)
        ] : [
            tint.r,
            tint.g,
            tint.b
        ];
        uniforms.uLayerIntensity.value = appearance.intensity;
        uniforms.uLayerOpacity.value = appearance.opacity;
        if (program === alphaProgram) {
            alphaUniforms.uMultiply.value = material.multiply;
            alphaUniforms.uRgbRgba.value = material.rgbRgba;
            alphaUniforms.uIgnoreMainTextureRgb.value = material.ignoreMainTextureRgb;
        }
        const key = `${data.id}:${program.id}`;
        let mesh = particleMeshes.get(key);
        if (!mesh) {
            mesh = new Mesh(gl, {
                geometry: getGeometry(data),
                program
            });
            mesh.frustumCulled = false;
            particleMeshes.set(key, mesh);
        }
        for (const particle of system.particles){
            const evaluated = evaluateParticle(system, particle, gesture.position, getTime());
            uniforms.uOrigin.value = [
                evaluated.position[0],
                evaluated.position[1]
            ];
            uniforms.uViewport.value = [
                dimensions.cssWidth,
                dimensions.cssHeight
            ];
            uniforms.uScale.value = evaluated.size;
            uniforms.uRotation.value = evaluated.rotation;
            const tilesX = data.textureSheetAnimation.enabled ? Math.max(1, data.textureSheetAnimation.tilesX) : 1;
            const tilesY = data.textureSheetAnimation.enabled ? Math.max(1, data.textureSheetAnimation.tilesY) : 1;
            const column = evaluated.frame % tilesX;
            const row = Math.floor(evaluated.frame / tilesX) % tilesY;
            uniforms.uUvRect.value = [
                column / tilesX,
                row / tilesY,
                1 / tilesX,
                1 / tilesY
            ];
            uniforms.uOrthoSize.value = config.scene.camera.orthographicSize;
            uniforms.uParticleColor.value = linearVertexColor(evaluated.color, data.renderer.applyActiveColorSpace && config.scene.activeColorSpace === 'Linear');
            if (program === dissolveProgram) dissolveUniforms.uDissolve.value = evaluated.custom[0] ?? 0;
            mesh.draw();
        }
    };
    const dispose = ()=>{
        quadGeometry.remove();
        meshGeometries.forEach((geometry)=>geometry.remove());
        particleMeshes.clear();
        [
            additiveProgram,
            alphaProgram,
            dissolveProgram
        ].forEach((program)=>program.remove());
    };
    return {
        render,
        dispose
    };
};
