import { Geometry, Mesh, Program } from 'ogl';
import { gammaToLinear } from './bloom.js';
import { buildUnityTrailMesh } from './trail-geometry.js';
import trailFragment from './shaders/trail.frag.js';
import trailVertex from './shaders/trail-unity.vert.js';
const nextPowerOfTwo = (value)=>{
    let result = 4;
    while(result < value)result *= 2;
    return result;
};
const parseTextureId = (material, property)=>material.textureIds.find((entry)=>entry.startsWith(`${property}=`))?.slice(property.length + 1);
const firstTextureId = (material)=>material.textureIds[0]?.split('=')[1];
export const createTrailRenderer = (renderer, config, textureById, dimensions)=>{
    const gl = renderer.gl;
    const runtimes = new Map();
    const uniforms = {
        uViewport: {
            value: [
                1,
                1
            ]
        },
        uOrthoSize: {
            value: 0.5
        },
        uTexture: {
            value: textureById.get(parseTextureId(config.scene.trail.material, '_Texture') ?? '') ?? null
        },
        uMaterialColor: {
            value: [
                1,
                1,
                1,
                1
            ]
        },
        uShaderMode: {
            value: 0
        },
        uMultiply: {
            value: 1
        },
        uRgbRgba: {
            value: 0
        },
        uIgnoreMainTextureRgb: {
            value: 0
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
    const program = new Program(gl, {
        vertex: trailVertex,
        fragment: trailFragment,
        uniforms,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        depthFunc: gl.LEQUAL,
        cullFace: gl.BACK
    });
    program.setBlendFunc(gl.ONE, gl.ONE);
    const destroyRuntime = (runtime)=>runtime.geometry.remove();
    const createRuntime = (vertexCapacity, indexCapacity)=>{
        const geometry = new Geometry(gl, {
            position: {
                size: 2,
                data: new Float32Array(vertexCapacity * 2),
                usage: gl.DYNAMIC_DRAW
            },
            uv: {
                size: 2,
                data: new Float32Array(vertexCapacity * 2),
                usage: gl.DYNAMIC_DRAW
            },
            fxColor: {
                size: 4,
                data: new Float32Array(vertexCapacity * 4),
                usage: gl.DYNAMIC_DRAW
            },
            index: {
                data: new Uint32Array(indexCapacity),
                usage: gl.DYNAMIC_DRAW
            }
        });
        const mesh = new Mesh(gl, {
            geometry,
            program
        });
        mesh.frustumCulled = false;
        return {
            geometry,
            mesh,
            vertexCapacity,
            indexCapacity
        };
    };
    const render = (gesture)=>{
        if (!config.scene.trail.emitting || gesture.trail.length < 1) return;
        const source = buildUnityTrailMesh(gesture.trail, gesture.trailHead, config.scene.trail);
        if (!source.index.length) return;
        const vertexCount = source.position.length / 2;
        let runtime = runtimes.get(gesture.id);
        if (!runtime || runtime.vertexCapacity < vertexCount || runtime.indexCapacity < source.index.length) {
            if (runtime) destroyRuntime(runtime);
            runtime = createRuntime(nextPowerOfTwo(vertexCount), nextPowerOfTwo(source.index.length));
            runtimes.set(gesture.id, runtime);
        }
        if (config.scene.activeColorSpace === 'Linear') {
            for(let index = 0; index < source.color.length; index += 4){
                source.color[index] = gammaToLinear(source.color[index]);
                source.color[index + 1] = gammaToLinear(source.color[index + 1]);
                source.color[index + 2] = gammaToLinear(source.color[index + 2]);
            }
        }
        const positionData = runtime.geometry.attributes.position.data;
        const uvData = runtime.geometry.attributes.uv.data;
        const colorData = runtime.geometry.attributes.fxColor.data;
        const indexData = runtime.geometry.attributes.index.data;
        positionData.fill(0);
        positionData.set(source.position);
        uvData.fill(0);
        uvData.set(source.uv);
        colorData.fill(0);
        colorData.set(source.color);
        indexData.fill(0);
        indexData.set(source.index);
        runtime.geometry.attributes.position.needsUpdate = true;
        runtime.geometry.attributes.uv.needsUpdate = true;
        runtime.geometry.attributes.fxColor.needsUpdate = true;
        runtime.geometry.attributes.index.needsUpdate = true;
        renderer.bindVertexArray(null);
        renderer.currentGeometry = null;
        runtime.geometry.updateAttribute(runtime.geometry.attributes.index);
        runtime.geometry.setDrawRange(0, source.index.length);
        uniforms.uViewport.value = [
            dimensions.cssWidth,
            dimensions.cssHeight
        ];
        uniforms.uOrthoSize.value = config.scene.camera.orthographicSize;
        const material = config.scene.trail.material;
        uniforms.uTexture.value = textureById.get(parseTextureId(material, '_Texture') ?? firstTextureId(material) ?? '') ?? null;
        uniforms.uMaterialColor.value = [
            material.color.r,
            material.color.g,
            material.color.b,
            material.color.a
        ];
        uniforms.uShaderMode.value = material.shader.endsWith('/AlphaBlendAdd') ? 1 : material.shader.endsWith('/TriangleDissolve') ? 2 : 0;
        uniforms.uMultiply.value = material.multiply;
        uniforms.uRgbRgba.value = material.rgbRgba;
        uniforms.uIgnoreMainTextureRgb.value = material.ignoreMainTextureRgb;
        const appearance = config.layerAppearance[config.scene.trail.id] ?? {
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
        if (uniforms.uShaderMode.value === 1) program.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        else if (uniforms.uShaderMode.value === 2) program.setBlendFunc(gl.SRC_ALPHA, gl.ONE);
        else program.setBlendFunc(gl.ONE, gl.ONE);
        program.depthTest = material.zTest !== 8;
        program.depthWrite = material.zWrite !== 0;
        program.depthFunc = material.zTest === 4 ? gl.LEQUAL : gl.ALWAYS;
        program.cullFace = material.cull === 0 ? false : material.cull === 1 ? gl.FRONT : gl.BACK;
        runtime.mesh.draw();
    };
    const sweep = (aliveIds)=>runtimes.forEach((runtime, id)=>{
            if (aliveIds.has(id)) return;
            destroyRuntime(runtime);
            runtimes.delete(id);
        });
    const dispose = ()=>{
        runtimes.forEach(destroyRuntime);
        runtimes.clear();
        program.remove();
    };
    return {
        render,
        sweep,
        dispose
    };
};
