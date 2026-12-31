import { Mesh, Program, RenderTarget, Triangle } from 'ogl';
import { computeBloomLayout, computeFinalBloomIntensity, computeThresholdVector, gammaToLinear } from './bloom.js';
import { destroyRenderTarget } from './gpu-lifecycle.js';
import bloomDownsampleFragment from './shaders/bloom-downsample.frag.js';
import bloomFinalFragment from './shaders/bloom-final.frag.js';
import bloomPrefilterFragment from './shaders/bloom-prefilter.frag.js';
import bloomUpsampleFragment from './shaders/bloom-upsample.frag.js';
import copyFragment from './shaders/copy.frag.js';
import fullscreenVertex from './shaders/fullscreen.vert.js';
const setViewport = (renderer, width, height)=>{
    renderer.gl.viewport(0, 0, width, height);
    Object.assign(renderer.state.viewport, {
        x: 0,
        y: 0,
        width,
        height
    });
};
const clear = (gl)=>{
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
};
export const createPostProcessPipeline = (renderer, config, renderTargetOptions)=>{
    const gl = renderer.gl;
    const isWebgl2 = renderer.isWebgl2;
    const geometry = new Triangle(gl);
    const copyUniforms = {
        uMainTexture: {
            value: null
        },
        uEncodeSrgb: {
            value: config.scene.activeColorSpace === 'Linear' ? 1 : 0
        },
        uAppearanceTint: {
            value: [
                1,
                1,
                1
            ]
        },
        uAppearanceIntensity: {
            value: 1
        },
        uAppearanceOpacity: {
            value: 1
        }
    };
    const copyProgram = new Program(gl, {
        vertex: fullscreenVertex,
        fragment: copyFragment,
        uniforms: copyUniforms,
        depthTest: false,
        depthWrite: false
    });
    const copyMesh = new Mesh(gl, {
        geometry,
        program: copyProgram
    });
    const prefilterUniforms = {
        uMainTexture: {
            value: null
        },
        uMainTexel: {
            value: [
                1,
                1
            ]
        },
        uThreshold: {
            value: [
                1,
                1,
                0.00002,
                25000
            ]
        },
        uClamp: {
            value: 65472
        }
    };
    const prefilterProgram = new Program(gl, {
        vertex: fullscreenVertex,
        fragment: bloomPrefilterFragment,
        uniforms: prefilterUniforms,
        depthTest: false,
        depthWrite: false
    });
    const prefilterMesh = new Mesh(gl, {
        geometry,
        program: prefilterProgram
    });
    const downUniforms = {
        uMainTexture: {
            value: null
        },
        uMainTexel: {
            value: [
                1,
                1
            ]
        }
    };
    const downProgram = new Program(gl, {
        vertex: fullscreenVertex,
        fragment: bloomDownsampleFragment,
        uniforms: downUniforms,
        depthTest: false,
        depthWrite: false
    });
    const downMesh = new Mesh(gl, {
        geometry,
        program: downProgram
    });
    const upUniforms = {
        uMainTexture: {
            value: null
        },
        uBloomTexture: {
            value: null
        },
        uMainTexel: {
            value: [
                1,
                1
            ]
        },
        uSampleScale: {
            value: 1
        }
    };
    const upProgram = new Program(gl, {
        vertex: fullscreenVertex,
        fragment: bloomUpsampleFragment,
        uniforms: upUniforms,
        depthTest: false,
        depthWrite: false
    });
    const upMesh = new Mesh(gl, {
        geometry,
        program: upProgram
    });
    const finalUniforms = {
        uMainTexture: {
            value: null
        },
        uBloomTexture: {
            value: null
        },
        uBloomTexel: {
            value: [
                1,
                1
            ]
        },
        uSampleScale: {
            value: 1
        },
        uIntensity: {
            value: 1
        },
        uBloomColor: {
            value: [
                1,
                1,
                1
            ]
        }
    };
    const finalProgram = new Program(gl, {
        vertex: fullscreenVertex,
        fragment: bloomFinalFragment,
        uniforms: finalUniforms,
        depthTest: false,
        depthWrite: false,
        transparent: true
    });
    finalProgram.setBlendFunc(gl.ONE, gl.ZERO);
    const finalMesh = new Mesh(gl, {
        geometry,
        program: finalProgram
    });
    const compositeTarget = new RenderTarget(gl, {
        ...renderTargetOptions,
        depth: false
    });
    const bloomOptions = {
        width: 1,
        height: 1,
        depth: false,
        stencil: false,
        wrapS: gl.CLAMP_TO_EDGE,
        wrapT: gl.CLAMP_TO_EDGE,
        minFilter: gl.LINEAR,
        magFilter: gl.LINEAR,
        format: gl.RGBA,
        type: gl.UNSIGNED_BYTE
    };
    if (isWebgl2) bloomOptions.internalFormat = gl.SRGB8_ALPHA8;
    const bloomDown = [];
    const bloomUp = [];
    const targetAt = (list, index)=>{
        if (!list[index]) list[index] = new RenderTarget(gl, bloomOptions);
        return list[index];
    };
    const ensureSize = (target, width, height)=>{
        width = Math.max(1, Math.floor(width));
        height = Math.max(1, Math.floor(height));
        if (target.width !== width || target.height !== height) target.setSize(width, height);
    };
    const drawTo = (target, width, height, mesh)=>{
        renderer.bindFramebuffer(target);
        setViewport(renderer, width, height);
        clear(gl);
        mesh.draw();
    };
    const copyToCanvas = (texture, width, height)=>{
        const toSceneColor = (value)=>config.scene.activeColorSpace === 'Linear' ? gammaToLinear(value) : value;
        copyUniforms.uAppearanceTint.value = [
            toSceneColor(config.appearance.tint.r),
            toSceneColor(config.appearance.tint.g),
            toSceneColor(config.appearance.tint.b)
        ];
        copyUniforms.uAppearanceIntensity.value = config.appearance.intensity;
        copyUniforms.uAppearanceOpacity.value = config.appearance.opacity;
        copyUniforms.uMainTexture.value = texture;
        drawTo(undefined, width, height, copyMesh);
    };
    const render = (sceneTarget, width, height)=>{
        if (!config.scene.bloom.enabled) {
            copyToCanvas(sceneTarget.texture, width, height);
            return;
        }
        const bloom = config.scene.bloom;
        const layout = computeBloomLayout(width, height, bloom);
        const threshold = computeThresholdVector(bloom.threshold, bloom.softKnee);
        let currentTexture = sceneTarget.texture;
        let currentWidth = sceneTarget.width;
        let currentHeight = sceneTarget.height;
        for(let index = 0; index < layout.iterations; index += 1){
            const output = targetAt(bloomDown, index);
            ensureSize(output, Math.max(1, layout.width >> index), Math.max(1, layout.height >> index));
            if (index === 0) {
                prefilterUniforms.uMainTexture.value = currentTexture;
                prefilterUniforms.uMainTexel.value = [
                    1 / currentWidth,
                    1 / currentHeight
                ];
                prefilterUniforms.uThreshold.value = [
                    ...threshold
                ];
                prefilterUniforms.uClamp.value = gammaToLinear(bloom.clamp);
                drawTo(output, output.width, output.height, prefilterMesh);
            } else {
                downUniforms.uMainTexture.value = currentTexture;
                downUniforms.uMainTexel.value = [
                    1 / currentWidth,
                    1 / currentHeight
                ];
                drawTo(output, output.width, output.height, downMesh);
            }
            currentTexture = output.texture;
            currentWidth = output.width;
            currentHeight = output.height;
        }
        for(let index = layout.iterations - 2; index >= 0; index -= 1){
            const high = bloomDown[index];
            const output = targetAt(bloomUp, index);
            ensureSize(output, high.width, high.height);
            upUniforms.uMainTexture.value = high.texture;
            upUniforms.uBloomTexture.value = currentTexture;
            upUniforms.uMainTexel.value = [
                1 / high.width,
                1 / high.height
            ];
            upUniforms.uSampleScale.value = layout.sampleScale;
            drawTo(output, output.width, output.height, upMesh);
            currentTexture = output.texture;
            currentWidth = output.width;
            currentHeight = output.height;
        }
        ensureSize(compositeTarget, width, height);
        finalUniforms.uMainTexture.value = sceneTarget.texture;
        finalUniforms.uBloomTexture.value = currentTexture;
        finalUniforms.uBloomTexel.value = [
            1 / currentWidth,
            1 / currentHeight
        ];
        finalUniforms.uSampleScale.value = layout.sampleScale;
        finalUniforms.uIntensity.value = computeFinalBloomIntensity(bloom.intensity);
        finalUniforms.uBloomColor.value = [
            gammaToLinear(bloom.color.r),
            gammaToLinear(bloom.color.g),
            gammaToLinear(bloom.color.b)
        ];
        drawTo(compositeTarget, width, height, finalMesh);
        copyToCanvas(compositeTarget.texture, width, height);
    };
    const dispose = ()=>{
        geometry.remove();
        [
            copyProgram,
            prefilterProgram,
            downProgram,
            upProgram,
            finalProgram
        ].forEach((program)=>program.remove());
        [
            compositeTarget,
            ...bloomDown,
            ...bloomUp
        ].forEach((target)=>destroyRenderTarget(gl, target));
    };
    return {
        render,
        dispose
    };
};
