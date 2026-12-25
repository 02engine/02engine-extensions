// Name: EasyShaderwebGL
// ID: EasyShadergl
// Description: 允许在你的作品上使用着色器，支持裁剪混合与画布效果扩展
// By: ObviousAlexC <https://scratch.mit.edu/users/pinksheep2917/>
// Extra version by: DustDot <https://space.bilibili.com/302475547>((部分代码借鉴DustDot的shaderextra扩展))
// by：YL_YOLO <https://space.bilibili.com/1444083784>
// v1.0
// v1.01 设置默认画布颜色黑色
// v1.02 副着色器随作品保存开关
// v1.05 加入纹理绑定，以及副着色器是否保存开关，以及测试API可用性(可用)
// v1.06 兼容EasyShadergl专属副外观扩展
// v1.1 修复副扩展兼容问题
// v1.11 加入图层保护以及画质锁定,并兼容CCW
// v1.12 兼容CCW
// v1.121 兼容动态积木
// v1.13 修复了一些东西
// v1.131 加入缓存纹理返回对象
// v1.132 加入多重渲染大小，所有功能正常
// v1.13201 修复着色器加载问题
// v1.33 加入图层 ID 的纹理图章到注册纹理表
// v1.3305 加入颜色像素获取
// sZ3sLl8HxBtQSqwt-w3ej1sJTvXvUGARnk5cZxgrZa
// v1.331 修复保存赋值问题以及更新着色器
(function(Scratch) {
    "use strict";

    if (!Scratch.extensions.unsandboxed) {
        throw new Error("此扩展必须在无沙盒模式下运行");
    }

    const vm = Scratch.vm || {};
    const runtime = vm.runtime || {};
    const renderer = vm.renderer || runtime.renderer || null;
    const gl = renderer && renderer.gl ? renderer.gl : null;
    const twgl = renderer && renderer.exports && renderer.exports.twgl ? renderer.exports.twgl : null;

    const IDENTITY_MATRIX = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const IDENTITY_UNIFORM_MATRIX = {
        u_projectionMatrix: IDENTITY_MATRIX,
        u_modelMatrix: IDENTITY_MATRIX
    };
    const SCREEN_CLEAR_UNIFORMS = {
        u_applyScratchEffects: 0.0,
        u_transform: [1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        u_position: [0, 0],
        u_direction: 0,
        u_rotationAdjusted: [0, 0],
        u_color: 0,
        u_fisheye: 0,
        u_whirl: 0,
        u_pixelate: 0,
        u_mosaic: 0,
        u_brightness: 0,
        u_ghost: 1,
        u_time: 0,
        u_timer: 0
    };

    const BLEND_MODES = {
        'default': [gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.FUNC_ADD],
        'default behind': [gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.FUNC_ADD],
        'additive': [gl.ONE, gl.ONE, gl.ZERO, gl.ONE, gl.FUNC_ADD],
        'additive with alpha': [gl.ONE, gl.ONE, gl.ONE, gl.ONE, gl.FUNC_ADD],
        'additive legacy': [gl.ONE, gl.ONE, gl.ONE, gl.ONE, gl.FUNC_ADD],
        'subtract': [gl.ONE, gl.ONE, gl.ZERO, gl.ONE, gl.FUNC_REVERSE_SUBTRACT],
        'subtract with alpha': [gl.ONE, gl.ONE, gl.ONE, gl.ONE, gl.FUNC_REVERSE_SUBTRACT],
        'subtract legacy': [gl.ONE, gl.ONE, gl.ONE, gl.ONE, gl.FUNC_REVERSE_SUBTRACT],
        'multiply': [gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.FUNC_ADD],
        'invert': [gl.ONE_MINUS_DST_COLOR, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE, gl.FUNC_ADD],
        'invert legacy': [gl.ONE_MINUS_DST_COLOR, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE, gl.FUNC_ADD],
        'mask': [gl.ZERO, gl.SRC_ALPHA, gl.ZERO, gl.SRC_ALPHA, gl.FUNC_ADD],
        'erase': [gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.FUNC_ADD]
    };

    function applyBlendMode(blendMode) {
        const blend = BLEND_MODES[blendMode] || BLEND_MODES['default'];
        gl.blendEquation(blend[4]);
        gl.blendFuncSeparate(blend[0], blend[1], blend[2], blend[3]);
    }

    const NAME_PATTERN = /^[a-zA-Z0-9\u4e00-\u9fa5]+$/;

    function isValidName(name) {
        return typeof name === 'string' && NAME_PATTERN.test(name);
    }

    function parseShaderName(fullName) {
        const idx = fullName.indexOf('_');
        if (idx === -1) return {
            mainName: fullName,
            subId: null
        };
        return {
            mainName: fullName.substring(0, idx),
            subId: fullName.substring(idx + 1)
        };
    }

    const AUTO_UNIFORMS = new Set([
        'u_skin', 'u_timer', 'u_time', 'u_res', 'u_skinSize',
        'u_position', 'u_direction', 'u_rotationAdjusted',
        'u_transform', 'u_projectionMatrix', 'u_modelMatrix',
        'u_applyScratchEffects',
        'u_color', 'u_fisheye', 'u_whirl', 'u_pixelate',
        'u_mosaic', 'u_brightness', 'u_ghost'
    ]);

    const scratchEffectsShaderPrefix100 = `uniform highp float u_fisheye;
uniform highp float u_whirl;
uniform highp float u_pixelate;
uniform highp vec2 u_skinSize;
uniform highp float u_mosaic;
uniform highp float u_ghost;
uniform highp float u_brightness;
uniform highp float u_color;
uniform highp float u_applyScratchEffects;
const highp vec2 scratch3_kCenter = vec2(0.5, 0.5);
const highp float scratch3_epsilon = 1e-3;
highp vec2 scratch3_uv_replacement = vec2(0,0);
highp vec3 scratch3_convertRGB2HSV(highp vec3 rgb)
{
  const highp vec4 hueOffsets = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  highp vec4 temp1 = rgb.b > rgb.g ? vec4(rgb.bg, hueOffsets.wz) : vec4(rgb.gb, hueOffsets.xy);
  highp vec4 temp2 = rgb.r > temp1.x ? vec4(rgb.r, temp1.yzx) : vec4(temp1.xyw, rgb.r);
  highp float m = min(temp2.y, temp2.w);
  highp float C = temp2.x - m;
  highp float V = temp2.x;
  return vec3(
    abs(temp2.z + (temp2.w - temp2.y) / (6.0 * C + scratch3_epsilon)),
    C / (temp2.x + scratch3_epsilon),
    V);
}
highp vec3 scratch3_convertHue2RGB(highp float hue)
{
  highp float r = abs(hue * 6.0 - 3.0) - 1.0;
  highp float g = 2.0 - abs(hue * 6.0 - 2.0);
  highp float b = 2.0 - abs(hue * 6.0 - 4.0);
  return clamp(vec3(r, g, b), 0.0, 1.0);
}
highp vec3 scratch3_convertHSV2RGB(highp vec3 hsv)
{
  highp vec3 rgb = scratch3_convertHue2RGB(hsv.x);
  highp float c = hsv.z * hsv.y;
  return rgb * c + hsv.z - c;
}
highp vec2 scratch3_apply_UV_Effects(highp vec2 scratch3_input_uv) {
  if (u_mosaic > 0.0) {
    scratch3_input_uv = fract(u_mosaic * scratch3_input_uv);
  }
  if (u_pixelate > 0.0) {
    highp vec2 pixelTexelSize = u_skinSize / u_pixelate;
    scratch3_input_uv = (floor(scratch3_input_uv * pixelTexelSize) + scratch3_kCenter) / pixelTexelSize;
  }
  if (u_whirl != 0.0) {
    const highp float kRadius = 0.5;
    highp vec2 offset = scratch3_input_uv - scratch3_kCenter;
    highp float offsetMagnitude = length(offset);
    highp float whirlFactor = max(1.0 - (offsetMagnitude / kRadius), 0.0);
    highp float whirlActual = u_whirl * whirlFactor * whirlFactor;
    highp float sinWhirl = sin(whirlActual);
    highp float cosWhirl = cos(whirlActual);
    highp mat2 rotationMatrix = mat2(
      cosWhirl, -sinWhirl,
      sinWhirl, cosWhirl
    );
    scratch3_input_uv = rotationMatrix * offset + scratch3_kCenter;
  }
  if (u_fisheye != 0.0) {
    highp vec2 vec = (scratch3_input_uv - scratch3_kCenter) / scratch3_kCenter;
    highp float vecLength = length(vec);
    highp float r = pow(min(vecLength, 1.0), u_fisheye) * max(1.0, vecLength);
    highp vec2 unit = vec / vecLength;
    scratch3_input_uv = scratch3_kCenter + r * unit * scratch3_kCenter;
  }
  return scratch3_input_uv;
}
highp vec4 scratch3_apply_color_Effects(highp vec4 color) {
  if (u_color != 0.0) {
    highp vec3 hsv = scratch3_convertRGB2HSV(color.rgb);
    hsv.x = fract(hsv.x + u_color);
    color.rgb = scratch3_convertHSV2RGB(hsv);
  }
  if (u_brightness > 0.0) {
    color.rgb = mix(color.rgb, vec3(1.0, 1.0, 1.0) * color.a, u_brightness);
  } else if (u_brightness < 0.0) {
    color.rgb = mix(color.rgb, vec3(0.0), -u_brightness);
  }
  if (u_brightness != 0.0) {
    color.rgb = (color.rgb - vec3(0.5) * color.a) * (1.0 + abs(u_brightness) * 1.5) + vec3(0.5) * color.a;
  }
  color.rgb = clamp(color.rgb, 0.0, 1.0);
  color *= u_ghost;
  return color;

}`;

    const scratchEffectsShaderPrefix300 = scratchEffectsShaderPrefix100;
    class FullEasyShadergl {
        constructor() {
            this._lockedCanvasW = null;
            this._lockedCanvasH = null;
            this._startCanvasSizeChecker();
            this._ready = false;
            this.customShaders = {};
            this.subShaders = {};
            this.uniformValues = {};

            this.spriteShaders = {};
            this.spriteShadersCount = 0;
            this.screenShaders = new Map();

            this.multiRenderLayers = new Set();
            this.cacheTextures = new Map();

            // ★ 新增：每图层多重渲染质量（临时，不持久化）
            this.multiRenderQuality = new Map(); // drawableID -> { w, h }
            this.layerPingPongFBOs = new Map(); // drawableID -> [fboInfo0, fboInfo1]
            this.DEFAULT_MULTI_RENDER_W = 400;
            this.DEFAULT_MULTI_RENDER_H = 400;

            this.originalDrawThese = renderer._drawThese;
            this.isHooked = false;
            this.isRenderingToScreen = true;

            // ★ 原 publicFBO 改为 twgl 的 FramebufferInfo，便于动态 resize
            this.publicFBOInfo = null;
            this.publicTexture = null;
            this.screenTexture = null;
            this.screenPingPongFBOs = [null, null];
            // ★ 原来的 this.pingPongFBOs = [null, null]; 和 this.pingPongSize = 400; 删除

            this._shaderCache = new Map();

            this._initBufferInfos();
            this._initDefaultShaders();
            this._initTextures();
            this._initPassthrough();

            this._setupStorage();
            this._sequencerPaused = false;
            this._originalStepThread = null;
            this._pausedThreads = new Map();
            this.textureBindings = new Map();
            this.textureRegistry = new Map();
            this.subShaderSaveFlags = {};
            this.protectedLayers = new Set();
            this._setupSequencerPause();
            const originalAllDrawables = renderer._allDrawables;
            const self = this;
            renderer._allDrawables = new Proxy(originalAllDrawables, {
                deleteProperty: function(target, property) {
                    self._cleanupDrawable(property);
                    //console.log("图层已删除");
                    return Reflect.deleteProperty(target, property);

                }
            });

            this._setupHook();
            this.currentFrameBuffer = null;

            this._initScreenFBO();

            runtime.on("PROJECT_LOADED", () => {
                for (const [, tex] of this.textureRegistry) {
                    gl.deleteTexture(tex);
                }
                this.textureRegistry.clear();
                this.textureBindings.clear();

                //新增：清空多重渲染质量与每图层 FBO
                this._clearAllMultiRenderQuality();

                runtime.ext_EasyShadergl_api = this._getPublicAPI();

                this._ready = false;
                this._tryLoadFromStorage();
            });
            const storage = runtime.extensionStorage?.EasyShadergl;
            const hasStored = storage && (
                (storage.customShaders && Object.keys(storage.customShaders).length > 0) ||
                (storage.subShaders && Object.keys(storage.subShaders).length > 0) ||
                (storage.uniformValues && Object.keys(storage.uniformValues).length > 0)
            );

            if (!hasStored) {
                // 没存过着色器：立刻 ready
                this._markReady();
            }
            runtime.ext_EasyShadergl_api = this._getPublicAPI();
        }
        _initScreenFBO() {
            const w = gl.drawingBufferWidth;
            const h = gl.drawingBufferHeight;

            if (this.currentFrameBuffer) {
                gl.deleteFramebuffer(this.currentFrameBuffer.framebuffer);
            }

            this.currentFrameBuffer = twgl.createFramebufferInfo(gl, null, w, h);
        }
        _setupSequencerPause() {
            const sequencer = runtime.sequencer;
            if (!sequencer || this._originalStepThread) return;

            this._originalStepThread = sequencer.stepThread;
            const self = this;

            sequencer.stepThread = function(thread) {
                if (self._sequencerPaused) {
                    if (!self._pausedThreads.has(thread)) {
                        self._pausedThreads.set(thread, thread.status);
                    }
                    thread.status = 1;
                    return false;
                }
                return self._originalStepThread.call(this, thread);
            };
        }

        _pauseSequencer() {
            if (this._sequencerPaused) return;
            this._sequencerPaused = true;
        }

        _resumeSequencer() {
            if (!this._sequencerPaused) return;
            this._sequencerPaused = false;

            for (const [thread, status] of this._pausedThreads) {
                thread.status = status;
            }
            this._pausedThreads.clear();
            runtime.requestRedraw();
        } // ========== 存储 ==========
        _setupStorage() {
            if (!runtime.extensionStorage) runtime.extensionStorage = {};
            if (!runtime.extensionStorage.EasyShadergl) {
                runtime.extensionStorage.EasyShadergl = {
                    version: '1.1',
                    customShaders: {},
                    subShaders: {},
                    uniformValues: {},
                    subShaderSaveFlags: {}
                };
            }
            const storage = runtime.extensionStorage.EasyShadergl;

            if (!storage.subShaderSaveFlags) storage.subShaderSaveFlags = {};


            this.subShaders = JSON.parse(JSON.stringify(storage.subShaders || {}));
            this.uniformValues = JSON.parse(JSON.stringify(storage.uniformValues || {}));
            this.subShaderSaveFlags = {
                ...(storage.subShaderSaveFlags || {})
            };
            if (Scratch.extensions.isPenguinMod) {
                const self = this;
                this.serialize = () => {
                    self._syncToStorage();
                    return JSON.stringify(runtime.extensionStorage.EasyShadergl);
                };
                this.deserialize = (serialized) => {
                    try {
                        const data = JSON.parse(serialized);
                        runtime.extensionStorage.EasyShadergl = data;
                        if (!data.subShaderSaveFlags) data.subShaderSaveFlags = {};
                        self.subShaders = JSON.parse(JSON.stringify(data.subShaders || {}));
                        self.uniformValues = JSON.parse(JSON.stringify(data.uniformValues || {}));
                        self.subShaderSaveFlags = {
                            ...(data.subShaderSaveFlags || {})
                        };
                        self._fullReload(data.customShaders || {});
                    } catch (e) {
                        console.error('着色器扩展：反序列化失败', e);
                    }
                };
            }
        }

        _syncToStorage() {
            if (!runtime.extensionStorage) runtime.extensionStorage = {};
            if (!runtime.extensionStorage.EasyShadergl) {
                runtime.extensionStorage.EasyShadergl = {
                    version: '1.1',
                    customShaders: {},
                    subShaders: {},
                    uniformValues: {},
                    subShaderSaveFlags: {}
                };
            }
            const storage = runtime.extensionStorage.EasyShadergl;
            if (!storage.subShaderSaveFlags) storage.subShaderSaveFlags = {};

            const exported = {};
            for (const name in this.customShaders) {
                const def = this.customShaders[name];
                exported[name] = {
                    vertex: def.vertex,
                    fragment: def.fragment
                };
            }
            storage.customShaders = exported;

            const filteredSubShaders = {};
            for (const mainName in this.subShaders) {
                if (this.subShaderSaveFlags[mainName]) {
                    filteredSubShaders[mainName] = this.subShaders[mainName];
                }
            }
            storage.subShaders = filteredSubShaders;
            storage.subShaderSaveFlags = this.subShaderSaveFlags;

            const filteredUniformValues = {};
            for (const fullName in this.uniformValues) {
                const parsed = parseShaderName(fullName);
                if (parsed.subId === null || this.subShaderSaveFlags[parsed.mainName]) {
                    filteredUniformValues[fullName] = this.uniformValues[fullName];
                }
            }
            storage.uniformValues = filteredUniformValues;
        }

        _tryLoadFromStorage() {
            const storage = runtime.extensionStorage?.EasyShadergl;
            if (!storage) {
                this._markReady();
                return;
            }

            const hasCustom = storage.customShaders && Object.keys(storage.customShaders).length > 0;
            const hasSub = storage.subShaders && Object.keys(storage.subShaders).length > 0;
            const hasUniform = storage.uniformValues && Object.keys(storage.uniformValues).length > 0;

            if (!hasCustom && !hasSub && !hasUniform) {
                this._markReady();
                return;
            }

            this._fullReload(storage.customShaders || {});
        }

        _fullReload(exportedCustomShaders) {
            this.textureBindings.clear();
            const storage = runtime.extensionStorage.EasyShadergl;

            const storedSubShaders = JSON.parse(JSON.stringify(storage.subShaders || {}));
            const storedUniformValues = JSON.parse(JSON.stringify(storage.uniformValues || {}));
            const storedFlags = {
                ...(storage.subShaderSaveFlags || {})
            };

            const shaderNames = [];
            for (const name in exportedCustomShaders) {
                shaderNames.push(name);
                const subs = storedSubShaders[name] || [];
                for (const subId of subs) {
                    shaderNames.push(`${name}_${subId}`);
                }
            }

            this._pauseSequencer();

            this._showLoadingOverlay(shaderNames, () => {
                this._clearAllShaders();

                this.subShaders = {};
                this.uniformValues = {};
                this.subShaderSaveFlags = {
                    ...storedFlags
                };

                const names = Object.keys(exportedCustomShaders);
                let index = 0;

                const compileNext = () => {
                    if (index >= names.length) {
                        try {
                            for (const mainName in storedSubShaders) {
                                if (!this.customShaders[mainName]) continue;
                                this.subShaders[mainName] = [...storedSubShaders[mainName]];
                            }
                            for (const fullName in storedUniformValues) {
                                this.uniformValues[fullName] = {
                                    ...storedUniformValues[fullName]
                                };
                            }
                            renderer.dirty = true;
                            runtime.requestRedraw();
                        } finally {
                            this._resumeSequencer();
                            if (this._onLoadingComplete) this._onLoadingComplete();
                        }
                        this._markReady();
                        return;
                    }

                    const name = names[index];
                    try {
                        const {
                            vertex,
                            fragment
                        } = exportedCustomShaders[name];
                        this._createShaderInternal(name, vertex, fragment);
                        this._updateLoadingProgress(name);
                    } catch (e) {
                        console.error('编译失败', name, e);
                    }
                    index++;
                    requestAnimationFrame(compileNext);
                };

                compileNext();
            });
        }
        _markReady() {
            if (this._ready) return;
            this._ready = true;
            console.log("[EasyShader] 主扩展已就绪");
            runtime.emit("EASYSHADER_READY");
        }
        _clearAllShaders() {
            for (const name in this.customShaders) {
                const def = this.customShaders[name];
                if (def.program?.program) gl.deleteProgram(def.program.program);
            }
            this.customShaders = {};

            for (const [, cached] of this._shaderCache) {
                if (cached.program?.program) gl.deleteProgram(cached.program.program);
            }
            this._shaderCache.clear();

            for (const key in this.subShaders) delete this.subShaders[key];
            for (const key in this.uniformValues) delete this.uniformValues[key];

            this.spriteShaders = {};
            this.spriteShadersCount = 0;
            this.screenShaders.clear();

            this.multiRenderLayers.clear();

            for (const [, tex] of this.cacheTextures) gl.deleteTexture(tex);
            this.cacheTextures.clear();
            this.textureBindings.clear();
        }

        _showLoadingOverlay(shaderNames, onComplete) {
            if (this._loadingOverlay && this._loadingOverlay.parentNode) {
                this._loadingOverlay.parentNode.removeChild(this._loadingOverlay);
            }

            const overlay = document.createElement('div');
            overlay.style.cssText = `
        position: fixed;
        top: 0; left: 0; right: 0; bottom: 0;
        background: #7F7AFF;
        opacity: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        z-index: 99999;
        transition: opacity 1s ease;
        font-family: sans-serif;
        color: white;
        pointer-events: all;
    `;

            const title = document.createElement('div');
            title.textContent = '此作品包含着色器';
            title.style.cssText = `
        font-size: 36px;
        font-weight: bold;
        margin-bottom: 30px;
        text-align: center;
    `;
            overlay.appendChild(title);

            const barOuter = document.createElement('div');
            barOuter.style.cssText = `
        width: 42%;
        max-width: 350px;
        height: 14px;
        background: rgba(255,255,255,0.15);
        border: 1px solid rgba(255,255,255,0.8);
        border-radius: 7px;
        overflow: hidden;
        margin-bottom: 16px;
        box-sizing: border-box;
    `;

            const barInner = document.createElement('div');
            barInner.style.cssText = `
        height: 100%;
        width: 0%;
        background: #ffffff;
        transition: width 0.2s ease;
    `;
            barOuter.appendChild(barInner);

            const text = document.createElement('div');
            text.style.cssText = `
        font-size: 22px;
        opacity: 0.9;
        text-align: center;
    `;

            const signature = document.createElement('div');
            signature.textContent = 'EasyShadergl by:YL_YOLO';
            signature.style.cssText = `
        position: absolute;
        right: 16px;
        bottom: 12px;
        font-size: 25px;
        opacity: 0.8;
    `;

            overlay.appendChild(barOuter);
            overlay.appendChild(text);
            overlay.appendChild(signature);
            document.body.appendChild(overlay);
            this._loadingOverlay = overlay;

            requestAnimationFrame(() => {
                overlay.style.opacity = '1';
            });

            const total = shaderNames.length || 1;
            let loaded = 0;
            const updateText = (name) => {
                const percent = Math.min(100, Math.round((loaded / total) * 100));
                barInner.style.width = percent + '%';
                if (name) {
                    text.textContent = `正在编译着色器 ${name} (${loaded}/${total})`;
                } else {
                    text.textContent = `正在编译着色器 (${loaded}/${total})`;
                }
            };

            updateText('');

            this._updateLoadingProgress = (name) => {
                loaded++;
                updateText(name);
            };

            this._onLoadingComplete = () => {
                loaded = total;
                updateText('');
                setTimeout(() => {
                    overlay.style.opacity = '0';
                    setTimeout(() => {
                        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
                        this._loadingOverlay = null;
                        this._onLoadingComplete = null;
                    }, 1000);
                }, 500);
            };

            setTimeout(() => {
                try {
                    onComplete();
                } catch (e) {
                    console.error('加载着色器失败', e);
                    this._resumeSequencer();
                    this._onLoadingComplete();
                }
            }, 50);
        }

        _createShaderInternal(name, vertex, fragment) {
            const old = this.customShaders[name];
            if (old && old.program && old.program.program) {
                gl.deleteProgram(old.program.program);
                this._shaderCache.delete(`custom_${name}`);
            }
            const result = this._compileShader(vertex, fragment, `custom_${name}`);
            if (!result) return false;
            this.customShaders[name] = {
                vertex: vertex,
                fragment: fragment,
                program: result.program,
                uniformNames: result.uniformNames,
                uniformTypes: result.uniformTypes
            };
            return true;
        }
        _initTextures() {
            this._initScreenFBO();
            const w = gl.drawingBufferWidth;
            const h = gl.drawingBufferHeight;
            const S = this.DEFAULT_MULTI_RENDER_W;

            // ★ 清理旧的 publicFBOInfo
            if (this.publicFBOInfo) {
                if (this.publicFBOInfo.attachments) {
                    for (const tex of this.publicFBOInfo.attachments) {
                        if (tex instanceof WebGLTexture) gl.deleteTexture(tex);
                    }
                }
                if (this.publicFBOInfo.framebuffer instanceof WebGLFramebuffer) {
                    gl.deleteFramebuffer(this.publicFBOInfo.framebuffer);
                }
                this.publicFBOInfo = null;
                this.publicTexture = null;
            }

            if (this.screenTexture instanceof WebGLTexture) gl.deleteTexture(this.screenTexture);
            if (this.screenPingPongFBOs[0]) {
                if (this.screenPingPongFBOs[0].attachments) {
                    for (const tex of this.screenPingPongFBOs[0].attachments) {
                        if (tex instanceof WebGLTexture) gl.deleteTexture(tex);
                    }
                }
                if (this.screenPingPongFBOs[0].framebuffer instanceof WebGLFramebuffer) {
                    gl.deleteFramebuffer(this.screenPingPongFBOs[0].framebuffer);
                }
            }
            if (this.screenPingPongFBOs[1]) {
                if (this.screenPingPongFBOs[1].attachments) {
                    for (const tex of this.screenPingPongFBOs[1].attachments) {
                        if (tex instanceof WebGLTexture) gl.deleteTexture(tex);
                    }
                }
                if (this.screenPingPongFBOs[1].framebuffer instanceof WebGLFramebuffer) {
                    gl.deleteFramebuffer(this.screenPingPongFBOs[1].framebuffer);
                }
            }

            // ★ 清理所有每图层 ping-pong FBO
            for (const [, pair] of this.layerPingPongFBOs) {
                for (const fbo of pair) {
                    if (fbo.attachments) {
                        for (const tex of fbo.attachments) {
                            if (tex instanceof WebGLTexture) gl.deleteTexture(tex);
                        }
                    }
                    if (fbo.framebuffer instanceof WebGLFramebuffer) {
                        gl.deleteFramebuffer(fbo.framebuffer);
                    }
                }
            }
            this.layerPingPongFBOs.clear();

            // ★ publicFBO 改为 twgl FramebufferInfo
            this.publicFBOInfo = twgl.createFramebufferInfo(gl, null, S, S);
            this.publicTexture = this.publicFBOInfo.attachments[0];

            // screenTexture
            this.screenTexture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, this.screenTexture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

            this.screenPingPongFBOs = [
                twgl.createFramebufferInfo(gl, null, w, h),
                twgl.createFramebufferInfo(gl, null, w, h)
            ];

            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.bindTexture(gl.TEXTURE_2D, null);
        }
        // ========== 多重渲染质量（临时，不持久化） ==========
        _getMultiRenderSize(drawableID) {
            const id = Number(drawableID);
            const cfg = this.multiRenderQuality.get(id);
            if (cfg) return {
                w: cfg.w,
                h: cfg.h
            };
            return {
                w: this.DEFAULT_MULTI_RENDER_W,
                h: this.DEFAULT_MULTI_RENDER_H
            };
        }

        _setMultiRenderSize(drawableID, w, h) {
            const id = Number(drawableID);
            w = Math.max(1, Math.min(Math.floor(w), gl.MAX_TEXTURE_SIZE));
            h = Math.max(1, Math.min(Math.floor(h), gl.MAX_TEXTURE_SIZE));
            this.multiRenderQuality.set(id, {
                w,
                h
            });

            const key = String(id);
            const oldTex = this.cacheTextures.get(key);
            if (oldTex) {
                gl.deleteTexture(oldTex);
                this.cacheTextures.delete(key);
            }

            this._cleanupLayerPingPong(id);
            this._ensurePingPongForLayer(id, w, h);

            renderer.dirty = true;
            runtime.requestRedraw();
        }

        _ensurePingPongForLayer(id, w, h) {
            const key = String(id);
            let pair = this.layerPingPongFBOs.get(key);
            if (!pair) {
                pair = [
                    twgl.createFramebufferInfo(gl, null, w, h),
                    twgl.createFramebufferInfo(gl, null, w, h)
                ];
                this.layerPingPongFBOs.set(key, pair);
                return pair;
            }
            if (pair[0].width !== w || pair[0].height !== h) {
                twgl.resizeFramebufferInfo(gl, pair[0], null, w, h);
                twgl.resizeFramebufferInfo(gl, pair[1], null, w, h);
            }
            return pair;
        }

        _cleanupLayerPingPong(id) {
            const key = String(id);
            const pair = this.layerPingPongFBOs.get(key);
            if (!pair) return;
            for (const fbo of pair) {
                if (fbo.attachments) {
                    for (const tex of fbo.attachments) {
                        if (tex instanceof WebGLTexture) gl.deleteTexture(tex);
                    }
                }
                if (fbo.framebuffer instanceof WebGLFramebuffer) {
                    gl.deleteFramebuffer(fbo.framebuffer);
                }
            }
            this.layerPingPongFBOs.delete(key);
        }

        _clearAllMultiRenderQuality() {
            for (const [, pair] of this.layerPingPongFBOs) {
                for (const fbo of pair) {
                    if (fbo.attachments) {
                        for (const tex of fbo.attachments) {
                            if (tex instanceof WebGLTexture) gl.deleteTexture(tex);
                        }
                    }
                    if (fbo.framebuffer instanceof WebGLFramebuffer) {
                        gl.deleteFramebuffer(fbo.framebuffer);
                    }
                }
            }
            this.layerPingPongFBOs.clear();
            this.multiRenderQuality.clear();
        }
        _initBufferInfos() {
            this.spriteBufferInfo = twgl.createBufferInfoFromArrays(gl, {
                a_position: {
                    numComponents: 2,
                    data: [-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5]
                },
                a_texCoord: {
                    numComponents: 2,
                    data: [1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1]
                },
                a_texCoord_downy: {
                    numComponents: 2,
                    data: [1, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0]
                }
            });

            this.screenBufferInfo = twgl.createBufferInfoFromArrays(gl, {
                a_position: {
                    numComponents: 2,
                    data: [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]
                },
                a_texCoord: {
                    numComponents: 2,
                    data: [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]
                },
                a_texCoord_downy: {
                    numComponents: 2,
                    data: [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]
                }
            });

            this.firstPassBufferInfo = twgl.createBufferInfoFromArrays(gl, {
                a_position: {
                    numComponents: 2,
                    data: [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]
                },
                a_texCoord: {
                    numComponents: 2,
                    data: [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]
                },
                a_texCoord_downy: {
                    numComponents: 2,
                    data: [0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0]
                }
            });

            this.middleBufferInfo = twgl.createBufferInfoFromArrays(gl, {
                a_position: {
                    numComponents: 2,
                    data: [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]
                },
                a_texCoord: {
                    numComponents: 2,
                    data: [0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]
                },
                a_texCoord_downy: {
                    numComponents: 2,
                    data: [0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0]
                }
            });
        }

        _initDefaultShaders() {
            this.defaultVertexShader100 = `attribute vec2 a_position;
attribute vec2 a_texCoord;
uniform mat4 u_projectionMatrix;
uniform mat4 u_modelMatrix;
varying vec2 v_texCoord;
void main() {
    gl_Position = u_projectionMatrix * u_modelMatrix * vec4(a_position, 0.0, 1.0);
    v_texCoord = a_texCoord;
}`;

            this.defaultFragmentShader100 = `precision mediump float;
varying vec2 v_texCoord;
uniform sampler2D u_skin;
void main() {
    gl_FragColor = texture2D(u_skin, v_texCoord);
}`;

            this.defaultVertexShader300 = `#version 300 es
precision highp float;

in vec2 a_position;
in vec2 a_texCoord;
uniform mat4 u_projectionMatrix;
uniform mat4 u_modelMatrix;
out vec2 v_texCoord;

void main() {
    gl_Position = u_projectionMatrix * u_modelMatrix * vec4(a_position, 0.0, 1.0);
    v_texCoord = a_texCoord;
}`;

            this.defaultFragmentShader300 = `#version 300 es
precision highp float;

in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_skin;

void main() {
    fragColor = texture(u_skin, v_texCoord);
}`;
        }

        _initPassthrough() {
            this.passthroughProgram = twgl.createProgramInfo(gl, [
                `attribute vec2 a_position;
attribute vec2 a_texCoord;
uniform mat4 u_projectionMatrix;
uniform mat4 u_modelMatrix;
varying vec2 v_texCoord;
void main() {
    gl_Position = u_projectionMatrix * u_modelMatrix * vec4(a_position, 0.0, 1.0);
    v_texCoord = a_texCoord;
}`,
                `precision mediump float;
varying vec2 v_texCoord;
uniform sampler2D u_skin;
void main() {
    gl_FragColor = texture2D(u_skin, v_texCoord);
}`
            ]);
        }

        _compileShader(vertexSrc, fragmentSrc, cacheKey, targetGL = null) {
            console.log("[EasyShader] _compileShader，this =", this);
            const useGL = targetGL || gl;
            const useCache = !targetGL && !String(cacheKey).startsWith('custom_');

            if (useCache && this._shaderCache.has(cacheKey)) {
                return this._shaderCache.get(cacheKey);
            }

            try {
                const vIs300 = vertexSrc.includes("#version 300 es");
                const fIs300 = fragmentSrc.includes("#version 300 es");

                if (vIs300 !== fIs300) {
                    if (!targetGL) {
                        alert("顶点和片元着色器语法版本不匹配！\n必须都是 GLSL 1.0 或都是 GLSL 3.0");
                    }
                    return null;
                }

                const isGLSL300 = vIs300 && fIs300;

                if (isGLSL300 && !twgl.isWebGL2(useGL)) {
                    if (!targetGL) {
                        alert("此着色器需要 WebGL 2.0 环境");
                    }
                    return null;
                }

                let vSrc = vertexSrc;
                let fSrc = fragmentSrc;

                if (isGLSL300) {
                    vSrc = vSrc.replace(/#version\s+300\s+es\s*/g, '');
                    vSrc = vSrc.replace(/precision\s+(highp|mediump|lowp)\s+float\s*;/g, '');
                    vSrc = vSrc.replace(/precision\s+(highp|mediump|lowp)\s+int\s*;/g, '');

                    if (!vSrc.includes("a_texCoord_downy")) {
                        vSrc = vSrc.replace(/in\s+vec2\s+a_texCoord\s*;/,
                            'in vec2 a_texCoord;\nin vec2 a_texCoord_downy;');
                    }
                    if (!vSrc.includes("v_texCoord_downy")) {
                        vSrc = vSrc.replace(/out\s+vec2\s+v_texCoord\s*;/,
                            'out vec2 v_texCoord;\nout vec2 v_texCoord_downy;');
                    }
                    if (!vSrc.includes("v_texCoord_downy =")) {
                        vSrc = vSrc.replace(/v_texCoord\s*=\s*a_texCoord\s*;/,
                            'v_texCoord = a_texCoord;\n    v_texCoord_downy = a_texCoord_downy;');
                    }

                    fSrc = fSrc.replace(/#version\s+300\s+es\s*/g, '');
                    fSrc = fSrc.replace(/precision\s+(highp|mediump|lowp)\s+float\s*;/g, '');
                    fSrc = fSrc.replace(/precision\s+(highp|mediump|lowp)\s+int\s*;/g, '');

                    if (!fSrc.includes("v_texCoord_downy")) {
                        fSrc = fSrc.replace(/in\s+vec2\s+v_texCoord\s*;/,
                            'in vec2 v_texCoord;\nin vec2 v_texCoord_downy;');
                    }

                    let outVarName = 'fragColor';
                    const outMatch = fSrc.match(/out\s+(?:highp\s+|mediump\s+|lowp\s+)?vec4\s+(\w+)\s*;/);
                    if (outMatch) {
                        outVarName = outMatch[1];
                    } else {
                        fSrc = 'out vec4 fragColor;\n' + fSrc;
                    }

                    fSrc = fSrc.replace(
                        /texture\s*\(\s*u_skin\s*,\s*([^)]+)\)/g,
                        'texture(u_skin, scratch3_apply_UV_Effects($1))'
                    );

                    fSrc = fSrc.replace(
                        new RegExp(`(${outVarName}\\s*=\\s*[^;]+;)`, 'g'),
                        `$1
    if (u_applyScratchEffects > 0.5) {
        ${outVarName} = scratch3_apply_color_Effects(${outVarName});
    }`
                    );

                    fSrc = '#version 300 es\nprecision highp float;\nprecision highp int;\n' +
                        scratchEffectsShaderPrefix300 + '\n' + fSrc;

                    vSrc = '#version 300 es\nprecision highp float;\nprecision highp int;\n' + vSrc;

                } else {
                    if (!vSrc.includes("a_texCoord_downy")) {
                        vSrc = vSrc.replace("attribute vec2 a_texCoord;",
                            "attribute vec2 a_texCoord;\nattribute vec2 a_texCoord_downy;");
                    }
                    if (!vSrc.includes("v_texCoord_downy")) {
                        vSrc = vSrc.replace("varying vec2 v_texCoord;",
                            "varying vec2 v_texCoord;\nvarying vec2 v_texCoord_downy;");
                    }
                    if (!vSrc.includes("v_texCoord_downy =")) {
                        vSrc = vSrc.replace(/v_texCoord\s*=\s*a_texCoord\s*;/,
                            'v_texCoord = a_texCoord;\n    v_texCoord_downy = a_texCoord_downy;');
                    }

                    if (!fSrc.includes("v_texCoord_downy")) {
                        fSrc = fSrc.replace("varying vec2 v_texCoord;",
                            "varying vec2 v_texCoord;\nvarying vec2 v_texCoord_downy;");
                    }

                    fSrc = fSrc.replace(
                        /texture2D\s*\(\s*u_skin\s*,\s*([^)]+)\)/g,
                        'texture2D(u_skin, scratch3_apply_UV_Effects($1))'
                    );

                    fSrc = fSrc.replace(
                        /(gl_FragColor\s*=\s*[^;]+;)/g,
                        `$1
    if (u_applyScratchEffects > 0.5) {
        gl_FragColor = scratch3_apply_color_Effects(gl_FragColor);
    }`
                    );

                    fSrc = scratchEffectsShaderPrefix100 + "\n" + fSrc;
                }

                const program = twgl.createProgramInfo(useGL, [vSrc, fSrc]);

                const uniformNames = [];
                const uniformTypes = {};
                const numUniforms = useGL.getProgramParameter(program.program, useGL.ACTIVE_UNIFORMS);
                for (let i = 0; i < numUniforms; i++) {
                    const info = useGL.getActiveUniform(program.program, i);
                    const name = info.name.replace(/\[\d+\]$/, '');
                    if (!AUTO_UNIFORMS.has(name)) {
                        uniformNames.push(name);
                        uniformTypes[name] = info.type;
                    }
                }

                const result = {
                    program,
                    uniformNames,
                    uniformTypes
                };
                if (useCache) this._shaderCache.set(cacheKey, result);
                return result;
            } catch (e) {
                console.error("着色器编译失败:", e);
                if (!targetGL) alert("着色器编译失败:\n" + (e.message || e));
                return null;
            }
        }

        _cleanupDrawable(drawableID) {
            const id = Number(drawableID);

            // ★ 清保护记录
            this.protectedLayers.delete(id);
            if (this.spriteShaders[id]) {
                delete this.spriteShaders[id];
                this.spriteShadersCount--;
            }
            this.multiRenderLayers.delete(id);

            const cacheTex = this.cacheTextures.get(String(id));
            if (cacheTex) {
                gl.deleteTexture(cacheTex);
                this.cacheTextures.delete(String(id));
            }

            // ★ 新增：清理该图层的多重渲染质量配置与 FBO
            this.multiRenderQuality.delete(id);
            this._cleanupLayerPingPong(id);

            // ★ 派发自定义事件
            if (typeof runtime.emit === "function") {
                runtime.emit("EASYSHADER_LAYER_REMOVED", id);
            }
        }

        _setupHook() {
            if (this.isHooked) return;
            this.isHooked = true;

            const self = this;

            if (gl.canvas) {
                gl.canvas.style.backgroundColor = '#000000';
            }

            const originalResize = renderer.resize.bind(renderer);
            renderer.resize = function(width, height) {
                originalResize(width, height);
                self._initTextures();
            };

            const originalBindFramebuffer = gl.bindFramebuffer.bind(gl);
            gl.bindFramebuffer = function(target, framebuffer) {
                if (target === gl.FRAMEBUFFER) self.isRenderingToScreen = (framebuffer === null);
                originalBindFramebuffer(target, framebuffer);
            };

            renderer._drawThese = function(drawables, drawMode, projection, opts) {
                const hasScreenShader = self.screenShaders.size > 0 && self.isRenderingToScreen;
                const hasProtected = self.protectedLayers.size > 0;

                if (!hasScreenShader) {
                    self._advDrawThese(drawables, drawMode, projection, opts);
                    return;
                }

                const w = gl.drawingBufferWidth;
                const h = gl.drawingBufferHeight;

                // 1. 绑定我们的 FBO
                twgl.resizeFramebufferInfo(gl, self.currentFrameBuffer, null, w, h);
                twgl.bindFramebufferInfo(gl, self.currentFrameBuffer);
                gl.viewport(0, 0, w, h);

                // ★ 关键：用 Gandi 的背景色清屏
                const bgColor = renderer._backgroundColor4f || [0, 0, 0, 0];
                gl.clearColor(bgColor[0], bgColor[1], bgColor[2], bgColor[3]);
                gl.clear(gl.COLOR_BUFFER_BIT);

                self.isRenderingToScreen = false;

                // 2. 画场景到我们的 FBO
                if (hasProtected) {
                    // 分离保护图层
                    const unprotected = [];
                    const protectedList = [];
                    for (const id of drawables) {
                        if (self.protectedLayers.has(id)) {
                            protectedList.push(id);
                        } else {
                            unprotected.push(id);
                        }
                    }

                    if (unprotected.length > 0) {
                        self._advDrawThese(unprotected, drawMode, projection, opts);
                    }

                    // 屏幕着色器处理
                    self._renderScreenFromFBO();

                    // 画保护图层（直接画到屏幕）
                    if (protectedList.length > 0) {
                        twgl.bindFramebufferInfo(gl, null);
                        gl.viewport(0, 0, w, h);
                        self._advDrawThese(protectedList, drawMode, projection, opts);
                    }
                } else {
                    self._advDrawThese(drawables, drawMode, projection, opts);
                    self._renderScreenFromFBO();
                }

                self.isRenderingToScreen = true;
            };

            renderer.dirty = true;
            runtime.requestRedraw();
        }
        _startCanvasSizeChecker() {
            const self = this;
            const check = () => {
                if (self._lockedCanvasW !== null && self._lockedCanvasH !== null) {
                    const dpr = window.devicePixelRatio || 1;
                    const canvas = renderer.canvas;
                    const wantPx = self._lockedCanvasW;
                    const wantPy = self._lockedCanvasH;
                    if (Math.abs(canvas.width - wantPx) > 2 ||
                        Math.abs(canvas.height - wantPy) > 2) {
                        try {
                            renderer.resize(wantPx / dpr, wantPy / dpr);
                        } catch (e) {}
                    }
                }
                requestAnimationFrame(check);
            };
            requestAnimationFrame(check);
        }
        _advDrawThese(drawables, drawMode, projection, opts = {}) {
            if (this.spriteShadersCount === 0 && this.screenShaders.size === 0) {
                this.originalDrawThese.call(renderer, drawables, drawMode, projection, opts);
                return;
            }

            this._processAllMultiRender(drawables, projection);

            const framebufferSpaceScaleDiffers = (
                'framebufferWidth' in opts && 'framebufferHeight' in opts &&
                opts.framebufferWidth !== renderer._nativeSize[0] &&
                opts.framebufferHeight !== renderer._nativeSize[1]
            );

            let currentShader = null;
            const multiRenderSet = this.multiRenderLayers;

            for (const drawableID of drawables) {
                if (opts.filter && !opts.filter(drawableID)) continue;

                const drawable = renderer._allDrawables[drawableID];
                if (!drawable || (!drawable.getVisible() && !opts.ignoreVisibility)) continue;

                const drawableScale = framebufferSpaceScaleDiffers ? [
                    drawable.scale[0] * opts.framebufferWidth / renderer._nativeSize[0],
                    drawable.scale[1] * opts.framebufferHeight / renderer._nativeSize[1]
                ] : drawable.scale;

                if (!drawable.skin || !drawable.skin.getTexture(drawableScale)) continue;
                if (opts.skipPrivateSkins && drawable.skin.private) continue;

                const shaderTracks = this.spriteShaders[drawableID];
                const hasCustomShader = shaderTracks !== undefined;
                const isMultiRender = hasCustomShader &&
                    multiRenderSet.has(drawableID) &&
                    shaderTracks.size > 1;

                let effectBits = drawable.enabledEffects || 0;
                effectBits &= opts.effectMask !== undefined ? opts.effectMask : effectBits;

                if (isMultiRender) {
                    const cacheTex = this.cacheTextures.get(String(drawableID));
                    if (!cacheTex) continue;

                    drawable.getUniforms();

                    if (renderer._regionId !== this.passthroughProgram) {
                        renderer._doExitDrawRegion();
                        renderer._regionId = this.passthroughProgram;
                        gl.useProgram(this.passthroughProgram.program);
                    }

                    const uniforms = {
                        u_projectionMatrix: projection,
                        u_modelMatrix: drawable._uniforms?.u_modelMatrix,
                        u_skin: cacheTex
                    };

                    gl.enable(gl.BLEND);
                    applyBlendMode(drawable.blendMode);

                    twgl.setBuffersAndAttributes(gl, this.passthroughProgram, this.spriteBufferInfo);
                    twgl.setUniforms(this.passthroughProgram, uniforms);
                    twgl.drawBufferInfo(gl, this.spriteBufferInfo, gl.TRIANGLES);
                    continue;
                }

                let newShader;
                if (hasCustomShader) {
                    const sortedTracks = [...shaderTracks.keys()].sort((a, b) => a - b);
                    const firstFullName = shaderTracks.get(sortedTracks[0]);
                    const {
                        mainName
                    } = parseShaderName(firstFullName);
                    const mainDef = this.customShaders[mainName];
                    newShader = mainDef?.program ?
                        mainDef.program :
                        renderer._shaderManager.getShader(drawMode, effectBits);
                } else {
                    newShader = renderer._shaderManager.getShader(drawMode, effectBits);
                }

                if (renderer._regionId !== newShader) {
                    renderer._doExitDrawRegion();
                    renderer._regionId = newShader;
                    currentShader = newShader;
                    gl.useProgram(currentShader.program);
                }

                const uniforms = {
                    u_projectionMatrix: projection,
                    ...drawable.skin.getUniforms(drawableScale),
                    ...drawable.getUniforms()
                };

                if (opts.extraUniforms) Object.assign(uniforms, opts.extraUniforms);

                if (hasCustomShader) {
                    this._fillCustomUniforms(uniforms, drawable, shaderTracks, 1.0);
                }

                if (uniforms.u_skin) {
                    twgl.setTextureParameters(gl, uniforms.u_skin, {
                        minMag: drawable.skin.useNearest(drawableScale, drawable) ? gl.NEAREST : gl.LINEAR
                    });
                }

                gl.enable(gl.BLEND);
                applyBlendMode(drawable.blendMode);

                const bufferInfo = hasCustomShader ? this.spriteBufferInfo : renderer._bufferInfo;
                twgl.setBuffersAndAttributes(gl, currentShader, bufferInfo);
                twgl.setUniforms(currentShader, uniforms);
                twgl.drawBufferInfo(gl, bufferInfo, gl.TRIANGLES);
            }

            renderer._regionId = null;
        }

        _processAllMultiRender(drawables, projection) {
            if (this.multiRenderLayers.size === 0) return;

            const savedFramebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING);
            const savedViewport = gl.getParameter(gl.VIEWPORT);

            const drawableSet = new Set(drawables);

            for (const drawableID of this.multiRenderLayers) {
                if (!drawableSet.has(drawableID)) continue;

                const drawable = renderer._allDrawables[drawableID];
                if (!drawable) continue;

                const shaderTracks = this.spriteShaders[drawableID];
                if (!shaderTracks || shaderTracks.size < 2) continue;

                this._processMultiRender(String(drawableID), drawable, shaderTracks);
            }

            gl.bindFramebuffer(gl.FRAMEBUFFER, savedFramebuffer);
            gl.viewport(savedViewport[0], savedViewport[1], savedViewport[2], savedViewport[3]);
        }

        _processMultiRender(id, drawable, shaderTracks) {
            const drawableID = parseInt(id);
            const sortedTracks = [...shaderTracks.keys()].sort((a, b) => a - b);

            // ★ 按图层取尺寸和 ping-pong
            const {
                w: S_w,
                h: S_h
            } = this._getMultiRenderSize(drawableID);
            const pingPong = this._ensurePingPongForLayer(drawableID, S_w, S_h);

            gl.disable(gl.SCISSOR_TEST);

            const validShaders = [];
            for (const track of sortedTracks) {
                const fullName = shaderTracks.get(track);
                const {
                    mainName
                } = parseShaderName(fullName);
                const mainDef = this.customShaders[mainName];
                if (mainDef?.program) {
                    validShaders.push({
                        track,
                        fullName,
                        mainDef
                    });
                }
            }
            if (validShaders.length === 0) return;

            const savedDirection = drawable._direction;
            drawable.updateDirection(90);
            drawable.updateMatrix();

            const projection = twgl.m4.ortho(
                drawable._position[0] - drawable._skinScale[0] / 2,
                drawable._position[0] + drawable._skinScale[0] / 2,
                drawable._position[1] + drawable._skinScale[1] / 2,
                drawable._position[1] - drawable._skinScale[1] / 2,
                -1, 1
            );

            // ★ 首通：publicFBOInfo 按当前图层尺寸 resize
            twgl.resizeFramebufferInfo(gl, this.publicFBOInfo, null, S_w, S_h);
            this.publicTexture = this.publicFBOInfo.attachments[0];
            twgl.bindFramebufferInfo(gl, this.publicFBOInfo);
            gl.viewport(0, 0, S_w, S_h);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);

            this.originalDrawThese.call(renderer, [drawableID], 'default', projection, {
                framebufferWidth: S_w,
                framebufferHeight: S_h,
                effectMask: 0
            });

            drawable.updateDirection(savedDirection);
            drawable.updateMatrix();

            let inputTexture = this.publicTexture;
            let finalIndex = -1;

            for (let i = 0; i < validShaders.length; i++) {
                const {
                    track,
                    fullName,
                    mainDef
                } = validShaders[i];
                const isLast = (i === validShaders.length - 1);

                if (i > 0) {
                    inputTexture = pingPong[(i - 1) % 2].attachments[0];
                }
                const outIdx = i % 2;

                gl.bindFramebuffer(gl.FRAMEBUFFER, pingPong[outIdx].framebuffer);
                gl.disable(gl.BLEND);
                gl.viewport(0, 0, S_w, S_h);
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);

                const uniforms = {
                    u_projectionMatrix: IDENTITY_MATRIX,
                    u_modelMatrix: IDENTITY_MATRIX,
                    u_skin: inputTexture,
                    u_res: [S_w, S_h],
                    u_skinSize: [S_w, S_h]
                };
                this._fillCustomUniforms(
                    uniforms, drawable,
                    new Map([
                        [track, fullName]
                    ]),
                    isLast ? 1.0 : 0.0
                );

                const bufferInfo = (i === 0) ? this.firstPassBufferInfo : this.middleBufferInfo;
                gl.useProgram(mainDef.program.program);
                twgl.setBuffersAndAttributes(gl, mainDef.program, bufferInfo);
                twgl.setUniforms(mainDef.program, uniforms);
                twgl.drawBufferInfo(gl, bufferInfo, gl.TRIANGLES);

                finalIndex = outIdx;
            }

            // 复制到 cacheTexture（尺寸 = S_w × S_h）
            let cacheTex = this.cacheTextures.get(String(drawableID));
            if (!cacheTex) {
                cacheTex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, cacheTex);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                this.cacheTextures.set(String(drawableID), cacheTex);
            }
            gl.bindTexture(gl.TEXTURE_2D, cacheTex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S_w, S_h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

            gl.bindFramebuffer(gl.FRAMEBUFFER, pingPong[finalIndex].framebuffer);
            gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, S_w, S_h, 0);
            gl.bindTexture(gl.TEXTURE_2D, null);
        }
        _fillCustomUniforms(uniforms, drawable, shaderTracks, applyScratch = 1.0) {
            if (shaderTracks) {
                const sortedTracks = [...shaderTracks.keys()].sort((a, b) => a - b);
                for (const track of sortedTracks) {
                    const fullName = shaderTracks.get(track);
                    const values = this.uniformValues[fullName];
                    if (values) {
                        for (const key in values) {
                            uniforms[key] = values[key];
                        }
                    }
                }
            }

            if (shaderTracks) {
                const sortedTracks = [...shaderTracks.keys()].sort((a, b) => a - b);
                for (const track of sortedTracks) {
                    const fullName = shaderTracks.get(track);
                    const bindings = this.textureBindings.get(fullName);
                    if (bindings) {
                        for (const [uniformName, binding] of bindings) {
                            const texture = this._resolveBindingTexture(binding);
                            if (texture) {
                                uniforms[uniformName] = texture;
                            }
                        }
                    }
                }
            }

            uniforms.u_applyScratchEffects = applyScratch;
            uniforms.u_skinSize = [drawable._skinScale[0], drawable._skinScale[1]];
            uniforms.u_res = [gl.canvas.width, gl.canvas.height];
            uniforms.u_transform = [1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
            uniforms.u_position = [drawable._position[0], drawable._position[1]];
            uniforms.u_direction = 90 - drawable._direction;
            uniforms.u_rotationAdjusted = [drawable._rotationAdjusted[0], drawable._rotationAdjusted[1]];

            const timer = runtime.ioDevices.clock.projectTimer();
            uniforms.u_timer = timer;
            uniforms.u_time = timer;

            if (drawable._uniforms) {
                const effectKeys = ['u_color', 'u_fisheye', 'u_whirl', 'u_pixelate', 'u_mosaic', 'u_brightness', 'u_ghost'];
                for (const key of effectKeys) {
                    if (drawable._uniforms[key] !== undefined) {
                        uniforms[key] = drawable._uniforms[key];
                    }
                }
            }
        }

        _renderScreenFromFBO() {
            const sortedTracks = [...this.screenShaders.keys()].sort((a, b) => a - b);
            if (sortedTracks.length === 0) return;
            if (!this.currentFrameBuffer) return;

            gl.disable(gl.SCISSOR_TEST);

            const cw = gl.drawingBufferWidth;
            const ch = gl.drawingBufferHeight;

            for (let i = 0; i < sortedTracks.length; i++) {
                const fullName = this.screenShaders.get(sortedTracks[i]);
                const {
                    mainName
                } = parseShaderName(fullName);
                const mainDef = this.customShaders[mainName];
                if (!mainDef?.program) continue;

                const isLast = (i === sortedTracks.length - 1);

                // 输入纹理：第一次用我们的 FBO，后面用 ping-pong
                const inputTexture = (i === 0) ?
                    this.currentFrameBuffer.attachments[0] :
                    this.screenPingPongFBOs[(i - 1) % 2].attachments[0];

                // 输出目标：最后一次输出到屏幕，其他输出到 ping-pong
                if (isLast) {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                } else {
                    twgl.resizeFramebufferInfo(gl, this.screenPingPongFBOs[i % 2], null, cw, ch);
                    twgl.bindFramebufferInfo(gl, this.screenPingPongFBOs[i % 2]);
                }

                gl.viewport(0, 0, cw, ch);
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);

                gl.useProgram(mainDef.program.program);
                twgl.setBuffersAndAttributes(gl, mainDef.program, this.screenBufferInfo);

                const uniforms = {
                    ...IDENTITY_UNIFORM_MATRIX,
                    ...SCREEN_CLEAR_UNIFORMS,
                    u_skin: inputTexture,
                    u_skinSize: [cw, ch],
                    u_res: [cw, ch]
                };

                const values = this.uniformValues[fullName];
                if (values) {
                    for (const key in values) {
                        uniforms[key] = values[key];
                    }
                }

                const bindings = this.textureBindings.get(fullName);
                if (bindings) {
                    for (const [uniformName, binding] of bindings) {
                        const texture = this._resolveBindingTexture(binding);
                        if (texture) {
                            uniforms[uniformName] = texture;
                        }
                    }
                }

                const timer = runtime.ioDevices.clock.projectTimer();
                uniforms.u_timer = timer;
                uniforms.u_time = timer;

                twgl.setUniforms(mainDef.program, uniforms);
                twgl.drawBufferInfo(gl, this.screenBufferInfo, gl.TRIANGLES);
            }

            // 恢复
            twgl.bindFramebufferInfo(gl, null);
        }
        _getPublicAPI() {
            const self = this;
            return {
                createShader(name, vert, frag) {
                    if (!isValidName(name)) return false;
                    const ok = self._createShaderInternal(name, vert, frag);
                    if (ok) self._syncToStorage();
                    if (ok) runtime.emit("EASYSHADER_SHADER_CHANGED"); // ★ 加这行
                    return ok;
                },
                deleteShader(name) {
                    self._deleteShaderInternal(name);
                    self._syncToStorage();
                    runtime.emit("EASYSHADER_SHADER_CHANGED"); // ★ 加这行
                },
                hasShader(name) {
                    return self.customShaders[name] !== undefined;
                },
                getAllMainShaders() {
                    return Object.keys(self.customShaders);
                },
                createSubShader(mainName, subId) {
                    return self._createSubShaderInternal(mainName, subId);
                },
                deleteSubShader(mainName, subId) {
                    self._deleteSubShaderInternal(mainName, subId);
                },
                hasSubShader(mainName, subId) {
                    const list = self.subShaders[mainName];
                    return Array.isArray(list) && list.includes(subId);
                },
                getSubShaderList(mainName) {
                    return [...(self.subShaders[mainName] || [])];
                },
                getSubShaderCount(mainName) {
                    return (self.subShaders[mainName] || []).length;
                },
                getAllShaderNames() {
                    return self._getAllShaderNames();
                },
                applyToLayer(drawableID, shaderName, track) {
                    self._applyToLayerInternal(Number(drawableID), shaderName, track);
                },
                applyToScreen(shaderName, track) {
                    self._applyToScreenInternal(shaderName, track);
                    self._setupHook();
                    renderer.dirty = true;
                    runtime.requestRedraw();
                },
                removeLayerTrack(drawableID, track) {
                    const id = Number(drawableID);
                    if (self.spriteShaders[id]) {
                        self.spriteShaders[id].delete(track);
                        if (self.spriteShaders[id].size === 0) {
                            delete self.spriteShaders[id];
                            self.spriteShadersCount--;
                        }
                    }
                },
                removeScreenTrack(track) {
                    self.screenShaders.delete(track);
                },
                clearLayer(drawableID) {
                    const id = Number(drawableID);
                    if (self.spriteShaders[id]) {
                        delete self.spriteShaders[id];
                        self.spriteShadersCount--;
                    }
                },
                clearScreen() {
                    self.screenShaders.clear();
                },
                setUniform(name, uniformName, value) {
                    if (!name || !uniformName) return;
                    if (!self.uniformValues[name]) self.uniformValues[name] = {};

                    if (value instanceof Float32Array || value instanceof Int32Array) {
                        value = Array.from(value);
                    }
                    self.uniformValues[name][uniformName] = value;
                },
                getUniform(name, uniformName) {
                    return self.uniformValues[name]?.[uniformName];
                },
                getUniformNames(name) {
                    const {
                        mainName
                    } = parseShaderName(name);
                    const def = self.customShaders[mainName];
                    return def ? def.uniformNames : [];
                },
                removeAllLayerShaders() {
                    self._clearAllLayerShaders();
                },
                removeAllShaders() {
                    self._clearAllLayerShaders();
                    self._clearAllScreenShaders();
                },
                setMultiRender(drawableID, enabled) {
                    const id = Number(drawableID);
                    if (enabled) self.multiRenderLayers.add(id);
                    else self.multiRenderLayers.delete(id);
                },
                setSubShaderSave(mainName, enabled) {
                    if (!self.customShaders[mainName]) return;
                    self.subShaderSaveFlags[mainName] = !!enabled;
                    self._syncToStorage();
                },
                getSubShaderSave(mainName) {
                    return !!self.subShaderSaveFlags[mainName];
                },
                clearTextureBinding(shaderName, uniformName) {
                    const bindings = self.textureBindings.get(shaderName);
                    if (bindings) {
                        bindings.delete(uniformName);
                        if (bindings.size === 0) {
                            self.textureBindings.delete(shaderName);
                        }
                    }
                },
                clearShaderBindings(shaderName) {
                    self.textureBindings.delete(shaderName);
                },
                clearAllBindings() {
                    self.textureBindings.clear();
                },
                createTexture(name, data) {
                    return self.createTexture({
                        NAME: name,
                        DATA: data
                    });
                },
                bindLayerTexture(shaderName, uniformName, layerID) {
                    if (!self.textureBindings.has(shaderName)) {
                        self.textureBindings.set(shaderName, new Map());
                    }
                    self.textureBindings.get(shaderName).set(uniformName, {
                        type: 'layer',
                        layerID: Number(layerID)
                    });
                },
                bindRegisteredTexture(shaderName, uniformName, input) {
                    if (!self.textureBindings.has(shaderName)) {
                        self.textureBindings.set(shaderName, new Map());
                    }
                    const map = self.textureBindings.get(shaderName);

                    const isTexture = (input instanceof WebGLTexture) ||
                        (input && typeof input === 'object' &&
                            input.constructor && input.constructor.name === 'WebGLTexture');

                    if (isTexture) {
                        map.set(uniformName, {
                            type: 'direct',
                            texture: input
                        });
                        return;
                    }

                    const texName = String(input);
                    if (texName) {
                        map.set(uniformName, {
                            type: 'registered',
                            name: texName
                        });
                    }
                },
                getCostumeTexture(costumeStr, targetName) {
                    let target = runtime._editingTarget;

                    if (targetName) {
                        const tn = String(targetName);
                        if (tn === "_myself_" || tn === "") {
                            target = runtime._editingTarget;
                        } else if (tn === "_stage_") {
                            target = runtime.getTargetForStage();
                        } else if (tn === "_pen_" || tn === "_video_") {
                            return null;
                        } else {
                            const found = runtime.getSpriteTargetByName(tn);
                            if (found) target = found;
                        }
                    }

                    if (!target) return null;
                    if (!target.sprite) return null;

                    const costumeStr_s = String(costumeStr);
                    let costume = null;

                    const costIndex = target.getCostumeIndexByName(costumeStr_s);
                    if (costIndex >= 0) {
                        costume = target.sprite.costumes[costIndex];
                    } else {
                        const num = parseInt(costumeStr_s, 10);
                        if (!isNaN(num) && num >= 1 && num <= target.sprite.costumes.length) {
                            costume = target.sprite.costumes[num - 1];
                        }
                    }

                    if (!costume) return null;

                    const skin = renderer._allSkins[costume.skinId];
                    if (!skin) return null;

                    const texture = skin._texture || skin.getTexture();
                    if (!texture) return null;

                    const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
                    gl.bindTexture(gl.TEXTURE_2D, texture);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    gl.bindTexture(gl.TEXTURE_2D, prevTex);

                    return texture;
                },
                clearTexture(name) {
                    self.clearTexture({
                        NAME: name
                    });
                },
                clearAllTextures() {
                    self.clearAllTextures();
                },
                copyLayerTextureToRegistry(layerID, name) {
                    const tex = self._snapshotLayerToRegistry(layerID, name);
                    if (tex) {
                        const sz = self._getMultiRenderSize(parseInt(layerID));
                        self._registerTextureSize(tex, sz.w, sz.h);
                    }
                    return tex;
                },
                getShaderSource(name, part) {
                    const {
                        mainName
                    } = parseShaderName(name);
                    const def = self.customShaders[mainName];
                    if (!def) return "";
                    return part === "vertex" ? def.vertex : def.fragment;
                },
                isReady() {
                    return self._ready === true;
                },
                createShaderText(name, vert, frag) {
                    if (!isValidName(name)) return false;
                    const old = self.customShaders[name];
                    if (old && old.program && old.program.program) {
                        gl.deleteProgram(old.program.program);
                    }
                    self._shaderCache.delete(`custom_${name}`);
                    const result = self._compileShader(vert, frag, `custom_${name}`);
                    if (!result) return false;
                    self.customShaders[name] = {
                        vertex: vert,
                        fragment: frag,
                        program: result.program,
                        uniformNames: result.uniformNames,
                        uniformTypes: result.uniformTypes
                    };
                    self._syncToStorage();
                    renderer.dirty = true;
                    runtime.requestRedraw();
                    runtime.emit("EASYSHADER_SHADER_CHANGED");
                    return true;
                },
                getShaderSource(name, part) {
                    const {
                        mainName
                    } = parseShaderName(name);
                    const def = self.customShaders[mainName];
                    if (!def) return "";
                    return part === "vertex" ? def.vertex : def.fragment;
                },
                setLayerMultiRenderQuality(drawableID, w, h) {
                    self._setMultiRenderSize(Number(drawableID), Number(w), Number(h));
                },
                getLayerMultiRenderQuality(drawableID) {
                    return self._getMultiRenderSize(Number(drawableID));
                },
                clearLayerMultiRenderQuality(drawableID) {
                    const id = Number(drawableID);
                    self.multiRenderQuality.delete(id);
                    self._cleanupLayerPingPong(id);
                    const oldTex = self.cacheTextures.get(String(id));
                    if (oldTex) {
                        gl.deleteTexture(oldTex);
                        self.cacheTextures.delete(String(id));
                    }
                    renderer.dirty = true;
                    runtime.requestRedraw();
                },
                clearAllLayerMultiRenderQuality() {
                    self._clearAllMultiRenderQuality();
                    renderer.dirty = true;
                    runtime.requestRedraw();
                },
                getUniformTypes(name) {
                    const {
                        mainName
                    } = parseShaderName(name);
                    const def = self.customShaders[mainName];
                    return def ? def.uniformTypes : {};
                }
            };
        }

        // ========== 内部 API ==========
        _createSubShaderInternal(mainName, subId) {
            if (!isValidName(mainName) || !isValidName(subId)) return false;
            if (!this.customShaders[mainName]) return false;
            if (!this.subShaders[mainName]) this.subShaders[mainName] = [];
            if (this.subShaders[mainName].includes(subId)) return false;
            this.subShaders[mainName].push(subId);

            const fullName = `${mainName}_${subId}`;
            const mainValues = this.uniformValues[mainName];
            if (mainValues) {
                this.uniformValues[fullName] = JSON.parse(JSON.stringify(mainValues));
            } else {
                this.uniformValues[fullName] = {};
            }

            this._syncToStorage();
            return true;
        }

        _deleteSubShaderInternal(mainName, subId) {
            if (!this.subShaders[mainName]) return;
            const idx = this.subShaders[mainName].indexOf(subId);
            if (idx === -1) return;
            this.subShaders[mainName].splice(idx, 1);
            if (this.subShaders[mainName].length === 0) {
                delete this.subShaders[mainName];
            }

            const fullName = `${mainName}_${subId}`;
            delete this.uniformValues[fullName];
            this.textureBindings.delete(fullName);
            for (const id in this.spriteShaders) {
                const tracks = this.spriteShaders[id];
                for (const [track, name] of tracks) {
                    if (name === fullName) tracks.delete(track);
                }
                if (tracks.size === 0) {
                    delete this.spriteShaders[id];
                    this.spriteShadersCount--;
                }
            }
            for (const [track, name] of this.screenShaders) {
                if (name === fullName) this.screenShaders.delete(track);
            }

            this._syncToStorage();
        }

        _deleteShaderInternal(name) {
            const def = this.customShaders[name];
            if (!def) return;

            if (def.program?.program) gl.deleteProgram(def.program.program);
            delete this.customShaders[name];
            this._shaderCache.delete(`custom_${name}`);
            this.textureBindings.delete(name);
            const subIds = this.subShaders[name] || [];
            for (const subId of subIds) {
                this.textureBindings.delete(`${name}_${subId}`);
            }
            delete this.subShaders[name];
            for (const subId of subIds) {
                delete this.uniformValues[`${name}_${subId}`];
            }
            delete this.uniformValues[name];
            delete this.subShaderSaveFlags[name];

            for (const id in this.spriteShaders) {
                const tracks = this.spriteShaders[id];
                for (const [track, fullName] of tracks) {
                    const {
                        mainName
                    } = parseShaderName(fullName);
                    if (mainName === name) tracks.delete(track);
                }
                if (tracks.size === 0) {
                    delete this.spriteShaders[id];
                    this.spriteShadersCount--;
                }
            }
            for (const [track, fullName] of this.screenShaders) {
                const {
                    mainName
                } = parseShaderName(fullName);
                if (mainName === name) this.screenShaders.delete(track);
            }
        }

        _getAllShaderNames() {
            const result = [];
            for (const name in this.customShaders) {
                result.push(name);
                const subIds = this.subShaders[name] || [];
                for (const subId of subIds) {
                    result.push(`${name}_${subId}`);
                }
            }
            return result;
        }

        _applyToLayerInternal(id, fullName, track) {
            const {
                mainName,
                subId
            } = parseShaderName(fullName);
            if (!this.customShaders[mainName]) return;
            if (subId !== null) {
                const list = this.subShaders[mainName] || [];
                if (!list.includes(subId)) return;
            }
            if (!this.spriteShaders[id]) {
                this.spriteShaders[id] = new Map();
                this.spriteShadersCount++;
            }
            this.spriteShaders[id].set(track, fullName);
        }

        _applyToScreenInternal(fullName, track) {
            const {
                mainName,
                subId
            } = parseShaderName(fullName);
            if (!this.customShaders[mainName]) return;
            if (subId !== null) {
                const list = this.subShaders[mainName] || [];
                if (!list.includes(subId)) return;
            }
            this.screenShaders.set(track, fullName);
        }

        createShaderText(args) {
            const name = Scratch.Cast.toString(args.NAME);
            if (!isValidName(name)) {
                alert("着色器名字只能包含字母 / 数字 / 中文");
                return;
            }

            // ★ 先删旧的 program 和缓存条目
            const old = this.customShaders[name];
            if (old && old.program && old.program.program) {
                gl.deleteProgram(old.program.program);
            }
            this._shaderCache.delete(`custom_${name}`);

            const result = this._compileShader(args.VERTEX, args.FRAGMENT, `custom_${name}`);
            if (!result) return;

            this.customShaders[name] = {
                vertex: args.VERTEX,
                fragment: args.FRAGMENT,
                program: result.program,
                uniformNames: result.uniformNames,
                uniformTypes: result.uniformTypes
            };
            this._syncToStorage();
            renderer.dirty = true;
            runtime.requestRedraw();
            runtime.emit("EASYSHADER_SHADER_CHANGED");
        }

        deleteShader(args) {
            this._deleteShaderInternal(Scratch.Cast.toString(args.NAME));
            this._syncToStorage();
            renderer.dirty = true;
            runtime.requestRedraw();
            runtime.emit("EASYSHADER_SHADER_CHANGED"); // ★ 加这行
        }
        createSubShader(args) {
            const mainName = Scratch.Cast.toString(args.MAIN);
            const subId = Scratch.Cast.toString(args.ID);
            if (!isValidName(subId)) {
                alert("副着色器 ID 只能包含字母 / 数字 / 中文");
                return;
            }
            this._createSubShaderInternal(mainName, subId);
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        deleteSubShader(args) {
            const mainName = Scratch.Cast.toString(args.MAIN);
            const subId = Scratch.Cast.toString(args.ID);
            this._deleteSubShaderInternal(mainName, subId);
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        hasSubShader(args) {
            const mainName = Scratch.Cast.toString(args.MAIN);
            const subId = Scratch.Cast.toString(args.ID);
            const list = this.subShaders[mainName];
            return Array.isArray(list) && list.includes(subId);
        }

        getSubShaderList(args) {
            const mainName = Scratch.Cast.toString(args.MAIN);
            return JSON.stringify(this.subShaders[mainName] || []);
        }

        getSubShaderCount(args) {
            const mainName = Scratch.Cast.toString(args.MAIN);
            return (this.subShaders[mainName] || []).length;
        }

        setSubShaderSave(args) {
            const mainName = Scratch.Cast.toString(args.MAIN);
            if (!this.customShaders[mainName]) return;
            this.subShaderSaveFlags[mainName] = (args.STATE === "on");
            this._syncToStorage();
        }

        getSubShaderSave(args) {
            const mainName = Scratch.Cast.toString(args.MAIN);
            return !!this.subShaderSaveFlags[mainName];
        }

        applyToLayer(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            const fullName = Scratch.Cast.toString(args.NAME);
            const track = parseFloat(args.TRACK) || 0;

            const {
                mainName,
                subId
            } = parseShaderName(fullName);
            if (!this.customShaders[mainName]) {
                alert("着色器不存在: " + mainName);
                return;
            }
            if (subId !== null) {
                const list = this.subShaders[mainName] || [];
                if (!list.includes(subId)) {
                    alert("副着色器不存在: " + fullName);
                    return;
                }
            }

            this._applyToLayerInternal(id, fullName, track);
            this._setupHook();
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        applyToScreen(args) {
            const fullName = Scratch.Cast.toString(args.NAME);
            const track = parseFloat(args.TRACK) || 0;

            const {
                mainName,
                subId
            } = parseShaderName(fullName);
            if (!this.customShaders[mainName]) {
                alert("着色器不存在: " + mainName);
                return;
            }
            if (subId !== null) {
                const list = this.subShaders[mainName] || [];
                if (!list.includes(subId)) {
                    alert("副着色器不存在: " + fullName);
                    return;
                }
            }

            this._applyToScreenInternal(fullName, track);
            this._setupHook();
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        setMultiRender(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            if (args.STATE === "on") this.multiRenderLayers.add(id);
            else this.multiRenderLayers.delete(id);
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        removeLayerTrack(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            const track = parseFloat(args.TRACK) || 0;
            if (this.spriteShaders[id]) {
                this.spriteShaders[id].delete(track);
                if (this.spriteShaders[id].size === 0) {
                    delete this.spriteShaders[id];
                    this.spriteShadersCount--;
                }
            }
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        removeScreenTrack(args) {
            const track = parseFloat(args.TRACK) || 0;
            this.screenShaders.delete(track);
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        clearLayerAll(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            if (this.spriteShaders[id]) {
                delete this.spriteShaders[id];
                this.spriteShadersCount--;
            }
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        clearScreenAll() {
            this.screenShaders.clear();
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        removeAll() {
            this._clearAllShaders();
            if (this.isHooked) {
                renderer._drawThese = this.originalDrawThese;
                this.isHooked = false;
            }
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        setUniformNumber(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const uniformName = Scratch.Cast.toString(args.UNIFORM);
            if (!name || !uniformName) return;
            if (!this.uniformValues[name]) this.uniformValues[name] = {};
            this.uniformValues[name][uniformName] = Scratch.Cast.toNumber(args.VALUE);
        }

        setUniformVec2(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const uniformName = Scratch.Cast.toString(args.UNIFORM);
            if (!name || !uniformName) return;
            if (!this.uniformValues[name]) this.uniformValues[name] = {};
            this.uniformValues[name][uniformName] = [
                Scratch.Cast.toNumber(args.X), Scratch.Cast.toNumber(args.Y)
            ];
        }

        setUniformVec3(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const uniformName = Scratch.Cast.toString(args.UNIFORM);
            if (!name || !uniformName) return;
            if (!this.uniformValues[name]) this.uniformValues[name] = {};
            this.uniformValues[name][uniformName] = [
                Scratch.Cast.toNumber(args.X), Scratch.Cast.toNumber(args.Y), Scratch.Cast.toNumber(args.Z)
            ];
        }

        setUniformVec4(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const uniformName = Scratch.Cast.toString(args.UNIFORM);
            if (!name || !uniformName) return;
            if (!this.uniformValues[name]) this.uniformValues[name] = {};
            this.uniformValues[name][uniformName] = [
                Scratch.Cast.toNumber(args.X), Scratch.Cast.toNumber(args.Y),
                Scratch.Cast.toNumber(args.Z), Scratch.Cast.toNumber(args.W)
            ];
        }

        getUniformValue(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const uniformName = Scratch.Cast.toString(args.UNIFORM);
            const value = this.uniformValues[name]?.[uniformName];
            if (Array.isArray(value)) return value.join(",");
            return value !== undefined ? value : "";
        }

        getUniformNames(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const {
                mainName
            } = parseShaderName(name);
            const def = this.customShaders[mainName];
            return def ? def.uniformNames.join(",") : "";
        }

        getUniformNameAt(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const {
                mainName
            } = parseShaderName(name);
            const def = this.customShaders[mainName];
            if (!def) return "";
            const index = Scratch.Cast.toNumber(args.INDEX) - 1;
            return def.uniformNames[index] || "";
        }

        getUniformCount(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const {
                mainName
            } = parseShaderName(name);
            const def = this.customShaders[mainName];
            return def ? def.uniformNames.length : 0;
        }

        getLayerID(args, util) {
            if (args.TARGET === "_myself_") return util.target.drawableID;
            if (args.TARGET === "_stage_") return runtime.getTargetForStage().drawableID;
            if (args.TARGET === "_pen_") return runtime.ext_pen?._penDrawableId || "";
            const videoL = runtime.ioDevices.video._drawable;
            if (args.TARGET === "_video_") return videoL !== -1 ? videoL : "";
            const target = runtime.getSpriteTargetByName(args.TARGET);
            return target ? target.drawableID : "";
        }

        getLayerShadersJSON(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            if (!this.spriteShaders[id]) return "{}";
            const result = {};
            for (const [track, name] of this.spriteShaders[id]) result[track] = name;
            return JSON.stringify(result);
        }

        getScreenShadersJSON() {
            const result = {};
            for (const [track, name] of this.screenShaders) result[track] = name;
            return JSON.stringify(result);
        }

        getDefaultShader(args) {
            switch (args.TYPE) {
                case "vertex_100":
                    return this.defaultVertexShader100;
                case "fragment_100":
                    return this.defaultFragmentShader100;
                case "vertex_300":
                    return this.defaultVertexShader300;
                case "fragment_300":
                    return this.defaultFragmentShader300;
                default:
                    return "";
            }
        }

        getShaderSource(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const {
                mainName
            } = parseShaderName(name);
            const def = this.customShaders[mainName];
            if (!def) return "";
            return args.PART === "vertex" ? def.vertex : def.fragment;
        }

        isWebGL2Supported() {
            return twgl.isWebGL2(gl);
        }

        _getTargets() {
            const list = [{
                    text: "自己",
                    value: "_myself_"
                },
                {
                    text: "舞台",
                    value: "_stage_"
                },
                {
                    text: "视频图层",
                    value: "_video_"
                },
                {
                    text: "画笔图层",
                    value: "_pen_"
                }
            ];
            for (const target of runtime.targets) {
                if (target.isOriginal && !target.isStage) list.push({
                    text: target.getName(),
                    value: target.getName()
                });
            }
            return list;
        }

        _getAllShaders() {
            const list = [];
            for (const name of this._getAllShaderNames()) {
                list.push({
                    text: name,
                    value: name
                });
            }
            return list.length > 0 ? list : [{
                text: "(无)",
                value: ""
            }];
        }

        _getAllMainShaders() {
            const list = [];
            for (const name in this.customShaders) {
                list.push({
                    text: name,
                    value: name
                });
            }
            return list.length > 0 ? list : [{
                text: "(无)",
                value: ""
            }];
        }
        _clearAllLayerShaders() {
            this.spriteShaders = {};
            this.spriteShadersCount = 0;
            //this.multiRenderLayers.clear();
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        _clearAllScreenShaders() {
            this.screenShaders.clear();
            renderer.dirty = true;
            runtime.requestRedraw();
        }
        removeAllLayerShaders() {
            this._clearAllLayerShaders();
        }

        removeAllShaders() {
            this._clearAllLayerShaders();
            this._clearAllScreenShaders();
        }
        previewShaderDialog(args) {
            const fullName = Scratch.Cast.toString(args.NAME);
            this._showPreviewDialog(fullName);
        }
        importShaderDialog() {
            this._showImportDialog();
        }
        createTexture(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const data = args.DATA;

            if (!name) return;
            if (!data) return;

            const isTexture = (data instanceof WebGLTexture) ||
                (data && typeof data === 'object' &&
                    data.constructor && data.constructor.name === 'WebGLTexture');

            if (isTexture) {
                console.warn('createTexture: 不接受纹理对象，请改用"绑定纹理"积木直传');
                return;
            }

            const url = Scratch.Cast.toString(data);
            if (!url) return;

            const oldTexture = this.textureRegistry.get(name);

            return new Promise((resolve) => {
                const image = new Image();
                image.crossOrigin = "Anonymous";
                image.onload = () => {
                    if (this.textureRegistry.get(name) !== oldTexture) {
                        resolve();
                        return;
                    }

                    const newTexture = gl.createTexture();
                    gl.bindTexture(gl.TEXTURE_2D, newTexture);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    gl.bindTexture(gl.TEXTURE_2D, null);

                    this.textureRegistry.set(name, newTexture);
                    this._registerTextureSize(newTexture, image.width, image.height);

                    if (oldTexture && oldTexture !== newTexture) {
                        gl.deleteTexture(oldTexture);
                    }

                    renderer.dirty = true;
                    runtime.requestRedraw();
                    resolve();
                };
                image.onerror = () => resolve();
                image.src = url;
            });
        }
        copyLayerTextureToRegistry(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            const name = Scratch.Cast.toString(args.NAME);
            if (!name) return;
            this._snapshotLayerToRegistry(id, name);
        }
        // 将某图层的“当前纹理”（造型 + 已应用的全部着色器、若是多重着色器则为最终渲染结果）
        // 渲染到一张离屏纹理，并登记到纹理注册表（textureRegistry）的指定名称下。
        _snapshotLayerToRegistry(id, name) {
            const drawableID = parseInt(id);
            const drawable = renderer._allDrawables[drawableID];
            if (!drawable || !drawable.skin) return null;

            const shaderTracks = this.spriteShaders[drawableID];
            const sortedTracks = shaderTracks ? [...shaderTracks.keys()].sort((a, b) => a - b) : [];

            const {
                w: S_w,
                h: S_h
            } = this._getMultiRenderSize(drawableID);
            const pingPong = this._ensurePingPongForLayer(drawableID, S_w, S_h);

            const savedFramebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING);
            const savedViewport = gl.getParameter(gl.VIEWPORT);

            gl.disable(gl.SCISSOR_TEST);

            const validShaders = [];
            for (const track of sortedTracks) {
                const fullName = shaderTracks.get(track);
                const {
                    mainName
                } = parseShaderName(fullName);
                const mainDef = this.customShaders[mainName];
                if (mainDef?.program) {
                    validShaders.push({
                        track,
                        fullName,
                        mainDef
                    });
                }
            }

            const savedDirection = drawable._direction;
            drawable.updateDirection(90);
            drawable.updateMatrix();

            const projection = twgl.m4.ortho(
                drawable._position[0] - drawable._skinScale[0] / 2,
                drawable._position[0] + drawable._skinScale[0] / 2,
                drawable._position[1] + drawable._skinScale[1] / 2,
                drawable._position[1] - drawable._skinScale[1] / 2,
                -1, 1
            );

            // 首通：把造型画到 publicFBOInfo
            twgl.resizeFramebufferInfo(gl, this.publicFBOInfo, null, S_w, S_h);
            this.publicTexture = this.publicFBOInfo.attachments[0];
            twgl.bindFramebufferInfo(gl, this.publicFBOInfo);
            gl.viewport(0, 0, S_w, S_h);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);

            this.originalDrawThese.call(renderer, [drawableID], 'default', projection, {
                framebufferWidth: S_w,
                framebufferHeight: S_h,
                effectMask: 0
            });

            drawable.updateDirection(savedDirection);
            drawable.updateMatrix();

            let inputTexture = this.publicTexture;
            let finalIndex = -1;

            for (let i = 0; i < validShaders.length; i++) {
                const {
                    track,
                    fullName,
                    mainDef
                } = validShaders[i];
                const isLast = (i === validShaders.length - 1);

                if (i > 0) {
                    inputTexture = pingPong[(i - 1) % 2].attachments[0];
                }
                const outIdx = i % 2;

                gl.bindFramebuffer(gl.FRAMEBUFFER, pingPong[outIdx].framebuffer);
                gl.disable(gl.BLEND);
                gl.viewport(0, 0, S_w, S_h);
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);

                const uniforms = {
                    u_projectionMatrix: IDENTITY_MATRIX,
                    u_modelMatrix: IDENTITY_MATRIX,
                    u_skin: inputTexture,
                    u_res: [S_w, S_h],
                    u_skinSize: [S_w, S_h]
                };
                this._fillCustomUniforms(
                    uniforms, drawable,
                    new Map([
                        [track, fullName]
                    ]),
                    isLast ? 1.0 : 0.0
                );

                const bufferInfo = (i === 0) ? this.firstPassBufferInfo : this.middleBufferInfo;
                gl.useProgram(mainDef.program.program);
                twgl.setBuffersAndAttributes(gl, mainDef.program, bufferInfo);
                twgl.setUniforms(mainDef.program, uniforms);
                twgl.drawBufferInfo(gl, bufferInfo, gl.TRIANGLES);

                finalIndex = outIdx;
            }

            // 确定最终结果所在 FBO：有着色器则取最后一个 ping-pong，否则取首通画出的造型
            let sourceFboInfo;
            if (validShaders.length > 0) {
                sourceFboInfo = pingPong[finalIndex];
            } else {
                sourceFboInfo = this.publicFBOInfo;
            }
            twgl.bindFramebufferInfo(gl, sourceFboInfo);

            // 复制到一张新的注册表纹理
            const newTex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, newTex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, S_w, S_h, 0);
            gl.bindTexture(gl.TEXTURE_2D, null);

            if (name) {
                const oldTex = this.textureRegistry.get(name);
                this.textureRegistry.set(name, newTex);
                if (oldTex && oldTex !== newTex) {
                    gl.deleteTexture(oldTex);
                }
            }

            gl.bindFramebuffer(gl.FRAMEBUFFER, savedFramebuffer);
            gl.viewport(savedViewport[0], savedViewport[1], savedViewport[2], savedViewport[3]);

            this._registerTextureSize(newTex, S_w, S_h);

            renderer.dirty = true;
            runtime.requestRedraw();
            return newTex;
        }
        _registerTextureSize(texture, w, h) {
            if (!this._texSizes) this._texSizes = new Map();
            if (texture) this._texSizes.set(texture, {
                w: w,
                h: h
            });
        }
        _getTextureSize(texture) {
            if (this._texSizes && this._texSizes.has(texture)) {
                return this._texSizes.get(texture);
            }
            return {
                w: gl.drawingBufferWidth,
                h: gl.drawingBufferHeight
            };
        }
        // 读取一张 WebGLTexture 在 (u,v) 处（默认 0.5,0.5）的像素，返回 [R,G,B,A]（0~255）
        _texturePixelAt(texture, u, v) {
            if (!texture || !gl) return null;
            const size = this._getTextureSize(texture);
            const w = Math.max(1, size.w | 0);
            const h = Math.max(1, size.h | 0);

            const prevFb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
            const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);

            const fb = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
            const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;

            let result = null;
            if (complete) {
                const pixels = new Uint8Array(w * h * 4);
                gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                const x = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
                // 纹理坐标 v=0 在图片顶部（Scratch 约定），而 GL 像素原点在左下，所以翻转
                const y = Math.min(h - 1, Math.max(0, Math.floor((1 - v) * h)));
                const idx = (y * w + x) * 4;
                result = [pixels[idx], pixels[idx + 1], pixels[idx + 2], pixels[idx + 3]];
            }

            gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
            gl.bindTexture(gl.TEXTURE_2D, prevTex);
            gl.deleteFramebuffer(fb);

            return result;
        }
        // 读取纹理对象在 (u,v) 处（默认 0.5,0.5）的像素 [R,G,B,A]；TEXTURE 可以是纹理对象或注册表里的名字
        getTexturePixelColor(args) {
            const input = args.TEXTURE;
            const u = Scratch.Cast.toNumber(args.X);
            const v = Scratch.Cast.toNumber(args.Y);
            const isTexture = (input instanceof WebGLTexture) ||
                (input && typeof input === 'object' &&
                    input.constructor && input.constructor.name === 'WebGLTexture');
            const tex = isTexture ? input : this.textureRegistry.get(Scratch.Cast.toString(input));
            if (!tex) return [0, 0, 0, 0];
            const uu = Number.isFinite(u) ? u : 0.5;
            const vv = Number.isFinite(v) ? v : 0.5;
            const res = this._texturePixelAt(tex, uu, vv);
            return res || [0, 0, 0, 0];
        }
        // 读取某图层的像素（含该图层的着色器最终结果），瞬时快照，不改动注册表
        getLayerPixelColor(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            const u = Scratch.Cast.toNumber(args.X);
            const v = Scratch.Cast.toNumber(args.Y);
            const tex = this._snapshotLayerToRegistry(id, null);
            if (!tex) return [0, 0, 0, 0];
            const uu = Number.isFinite(u) ? u : 0.5;
            const vv = Number.isFinite(v) ? v : 0.5;
            const res = this._texturePixelAt(tex, uu, vv);
            gl.deleteTexture(tex);
            if (this._texSizes) this._texSizes.delete(tex);
            return res || [0, 0, 0, 0];
        }
        bindLayerTexture(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            const name = Scratch.Cast.toString(args.NAME);
            const uniformName = Scratch.Cast.toString(args.UNIFORM) || 'u_mask';

            if (!this.textureBindings.has(name)) {
                this.textureBindings.set(name, new Map());
            }
            this.textureBindings.get(name).set(uniformName, {
                type: 'layer',
                layerID: id
            });

            renderer.dirty = true;
            runtime.requestRedraw();
        }
        bindRegisteredTexture(args) {
            const input = args.TEXTURE;
            const name = Scratch.Cast.toString(args.NAME);
            const uniformName = Scratch.Cast.toString(args.UNIFORM) || 'u_mask';

            if (!this.textureBindings.has(name)) {
                this.textureBindings.set(name, new Map());
            }
            const map = this.textureBindings.get(name);

            const isTexture = (input instanceof WebGLTexture) ||
                (input && typeof input === 'object' &&
                    input.constructor && input.constructor.name === 'WebGLTexture');

            if (isTexture) {
                map.set(uniformName, {
                    type: 'direct',
                    texture: input
                });
                renderer.dirty = true;
                runtime.requestRedraw();
                return;
            }

            const texName = Scratch.Cast.toString(input);
            if (texName) {
                map.set(uniformName, {
                    type: 'registered',
                    name: texName
                });
                renderer.dirty = true;
                runtime.requestRedraw();
                return;
            }

        }
        getCostumeTexture(args, util) {
            let target = util.target;

            const targetArg = Scratch.Cast.toString(args.TARGET);
            if (targetArg === "_myself_") {
                target = util.target;
            } else if (targetArg === "_stage_") {
                target = runtime.getTargetForStage();
            } else if (targetArg === "_pen_") {
                return null;
            } else if (targetArg === "_video_") {
                return null;
            } else {
                const found = runtime.getSpriteTargetByName(targetArg);
                if (found) target = found;
            }

            if (!target) return null;
            if (!target.sprite) return null;

            const costumeStr = Scratch.Cast.toString(args.COSTUME);
            let costume = null;

            const costIndex = target.getCostumeIndexByName(costumeStr);
            if (costIndex >= 0) {
                costume = target.sprite.costumes[costIndex];
            } else {
                const num = parseInt(costumeStr, 10);
                if (!isNaN(num) && num >= 1 && num <= target.sprite.costumes.length) {
                    costume = target.sprite.costumes[num - 1];
                }
            }

            if (!costume) {
                console.warn('找不到造型:', costumeStr, '在角色:', target.getName());
                return null;
            }

            const skin = renderer._allSkins[costume.skinId];
            if (!skin) {
                console.warn('皮肤不存在:', costume.name, costume.skinId);
                return null;
            }

            let texture = skin._texture || skin.getTexture();
            if (!texture) {
                console.warn('纹理未生成:', costume.name);
                return null;
            }
            const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.bindTexture(gl.TEXTURE_2D, prevTex);
            return texture;
        }
        clearTexture(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const tex = this.textureRegistry.get(name);
            if (tex) {
                gl.deleteTexture(tex);
                this.textureRegistry.delete(name);
            }
            renderer.dirty = true;
            runtime.requestRedraw();
        }
        clearAllTextures() {
            for (const [, tex] of this.textureRegistry) {
                gl.deleteTexture(tex);
            }
            this.textureRegistry.clear();
            renderer.dirty = true;
            runtime.requestRedraw();
        }
        _resolveBindingTexture(binding) {
            if (!binding) return null;

            if (binding.type === 'layer') {
                const id = binding.layerID;
                const cacheTex = this.cacheTextures.get(String(id));
                if (cacheTex) return cacheTex;
                const drawableB = renderer._allDrawables[id];
                if (drawableB && drawableB.skin) {
                    return drawableB.skin.getTexture(drawableB.scale);
                }
                return null;
            }

            if (binding.type === 'registered') {
                return this.textureRegistry.get(binding.name) || null;
            }

            if (binding.type === 'direct') {
                return binding.texture || null;
            }

            return null;
        }
        lockCanvasSize(args) {
            const w = Scratch.Cast.toNumber(args.W);
            const h = Scratch.Cast.toNumber(args.H);
            if (w <= 0 || h <= 0) return;
            this._lockedCanvasW = w;
            this._lockedCanvasH = h;
            const dpr = window.devicePixelRatio || 1;
            try {
                renderer.resize(w / dpr, h / dpr);
            } catch (e) {}
        }

        unlockCanvasSize() {
            this._lockedCanvasW = null;
            this._lockedCanvasH = null;
        }

        getCanvasInfo(args) {
            const type = Scratch.Cast.toString(args.TYPE);
            const canvas = renderer.canvas;
            if (type === "renderWidth") return canvas.width;
            if (type === "renderHeight") return canvas.height;
            return 0;
        }

        getStageInfo(args) {
            const type = Scratch.Cast.toString(args.TYPE);
            if (type === "stageWidth") return runtime.stageWidth;
            if (type === "stageHeight") return runtime.stageHeight;
            return 0;
        }

        isCanvasSizeLocked() {
            return this._lockedCanvasW !== null && this._lockedCanvasH !== null;
        }
        protectLayer(args) {
            this.protectedLayers.add(Scratch.Cast.toNumber(args.ID));
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        unprotectLayer(args) {
            this.protectedLayers.delete(Scratch.Cast.toNumber(args.ID));
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        clearProtectedLayers() {
            this.protectedLayers.clear();
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        isLayerProtected(args) {
            return this.protectedLayers.has(Scratch.Cast.toNumber(args.ID));
        }
        getProtectedLayers() {
            return JSON.stringify([...this.protectedLayers]);
        }
        getRegisteredTexture(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const tex = this.textureRegistry.get(name);
            return tex || null;
        }
        setLayerMultiRenderQuality(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            const w = Scratch.Cast.toNumber(args.W);
            const h = Scratch.Cast.toNumber(args.H);
            if (w <= 0 || h <= 0) return;
            this._setMultiRenderSize(id, w, h);
        }

        getLayerMultiRenderQuality(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            const {
                w,
                h
            } = this._getMultiRenderSize(id);
            return `${w}×${h}`;
        }

        clearLayerMultiRenderQuality(args) {
            const id = Scratch.Cast.toNumber(args.ID);
            this.multiRenderQuality.delete(id);
            this._cleanupLayerPingPong(id);
            const oldTex = this.cacheTextures.get(String(id));
            if (oldTex) {
                gl.deleteTexture(oldTex);
                this.cacheTextures.delete(String(id));
            }
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        clearAllLayerMultiRenderQuality() {
            this._clearAllMultiRenderQuality();
            renderer.dirty = true;
            runtime.requestRedraw();
        }
        getInfo() {
            return {
                id: "EasyShadergl",
                name: "EasyShaderwebGL",
                color1: "#7F7AFF",
                color2: "#7F7AFF",
                color3: "#7F7AFF",
                blockIconURI: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAYAAACM/rhtAAAAAXNSR0IArs4c6QAAAARzQklUCAgICHwIZIgAAAAJcEhZcwAAHtUAAB7VAXWAw4sAAAF8SURBVFiF7ZnPagMhEMY/l5CnKX2aQt9lA9lN86e3HAI55AF66OuU0r5Be2rvgcDmEGxdHUe3aqOwPwgkMzp+jjiKEbDQ1F1n86VgsRGCshvG/xamowv9+XFtYTpSaHVtIS4qwD977TqtGBWpKVkGY02m4rLXrn8/nN8FFUd+5/o3dddN2KAz2g5cfNKvttUH9PXZsC5xO6MzpAaksqIKp9r12jvEAYA1g2oAbqZyIj5x/gK7xK4BdHE2sUOzpiJyK9A6ZRTqnMleoLFJbm6Bu/u+7XQCVg0doG6A6bRve3wAjkfLhhm4SYwMvr6YjSZMMdLFARdxsSCXmDtBnLaAmkfBniSGTRE0X/r1CYXdJJ8fTEet5/NTDDnEOJzzsDdtthvM+1ssSX2cZcZn2VIsrcSrDnICUooDBhRqSsj3V0wpNEEnyW4bS4ad8o661Ay93GaVweXctI0X1lBGgaGMAkMRQH5vg5LFRogyMgjkl8ViXljLeUTXyeVviDNtPIrxCUg+ZAAAAABJRU5ErkJggg==",
                docsURI: "https://b23.tv/tzCklRb",
                blocks: [{
                        opcode: "createShaderText",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "创建着色器 [NAME] 顶点 [VERTEX] 片元 [FRAGMENT]",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "我的着色器"
                            },
                            VERTEX: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: ""
                            },
                            FRAGMENT: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: ""
                            }
                        }
                    },
                    {
                        opcode: "importShaderDialog",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "导入着色器（可视化）"
                    },
                    {
                        opcode: "deleteShader",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "删除着色器 [NAME]",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allMainShaders"
                            }
                        }
                    },
                    {
                        opcode: "removeAll",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "删除所有着色器"
                    },
                    {
                        opcode: "previewShaderDialog",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "预览并修改着色器 [NAME] 的变量",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            }
                        }
                    },
                    {
                        blockType: Scratch.BlockType.LABEL,
                        text: "画布尺寸锁定"
                    },
                    {
                        opcode: "lockCanvasSize",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "锁定画布渲染尺寸为 宽 [W] 高 [H]",
                        arguments: {
                            W: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 800
                            },
                            H: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 360
                            }
                        }
                    },
                    {
                        opcode: "unlockCanvasSize",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "解除画布尺寸锁定"
                    },
                    {
                        opcode: "isCanvasSizeLocked",
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: "画布尺寸已锁定？"
                    },
                    {
                        opcode: "getCanvasInfo",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取舞台实际渲染尺寸 [TYPE]",
                        arguments: {
                            TYPE: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "canvasInfo"
                            }
                        }
                    },
                    {
                        opcode: "getStageInfo",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取舞台长宽高 [TYPE]",
                        arguments: {
                            TYPE: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "stageInfo"
                            }
                        }
                    },
                    {
                        blockType: Scratch.BlockType.LABEL,
                        text: "图层保护"
                    },
                    {
                        opcode: "protectLayer",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "保护图层 [ID] 不受屏幕着色器影响",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "unprotectLayer",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "解除图层 [ID] 的保护",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "clearProtectedLayers",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除所有图层保护"
                    },
                    {
                        opcode: "isLayerProtected",
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: "图层 [ID] 被保护了吗？",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "getProtectedLayers",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取所有被保护的图层（JSON数组）"
                    },
                    "---",
                    {
                        opcode: "createSubShader",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "创建 [MAIN] 的副着色器 [ID]",
                        arguments: {
                            MAIN: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allMainShaders"
                            },
                            ID: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "副1"
                            }
                        }
                    },
                    {
                        opcode: "deleteSubShader",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "删除 [MAIN] 的副着色器 [ID]",
                        arguments: {
                            MAIN: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allMainShaders"
                            },
                            ID: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "副1"
                            }
                        }
                    },
                    {
                        opcode: "hasSubShader",
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: "[MAIN] 有副着色器 [ID] 吗？",
                        arguments: {
                            MAIN: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allMainShaders"
                            },
                            ID: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "副1"
                            }
                        }
                    },
                    {
                        opcode: "getSubShaderList",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取 [MAIN] 的所有副着色器 ID",
                        arguments: {
                            MAIN: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allMainShaders"
                            }
                        }
                    },
                    {
                        opcode: "getSubShaderCount",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取 [MAIN] 的副着色器数量",
                        arguments: {
                            MAIN: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allMainShaders"
                            }
                        }
                    },
                    "---",
                    {
                        opcode: "setSubShaderSave",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "设置主着色器 [MAIN] 的副着色器随作品保存 [STATE]",
                        arguments: {
                            MAIN: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allMainShaders"
                            },
                            STATE: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "onOff"
                            }
                        }
                    },
                    {
                        opcode: "getSubShaderSave",
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: "主着色器 [MAIN] 的副着色器随作品保存吗？",
                        arguments: {
                            MAIN: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allMainShaders"
                            }
                        }
                    },
                    "---",
                    {
                        opcode: "applyToScreen",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "给屏幕应用着色器 [NAME] 位于轨道 [TRACK]",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            TRACK: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "applyToLayer",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "给图层 [ID] 应用着色器 [NAME] 位于轨道 [TRACK]",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            TRACK: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    "---",
                    {
                        opcode: "setMultiRender",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "设置图层 [ID] 多重渲染 [STATE]",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            STATE: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "onOff"
                            }
                        }
                    },
                    {
                        opcode: "setLayerMultiRenderQuality",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "设置图层 [ID] 的多重渲染质量为 宽 [W] × 高 [H]",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            W: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 400
                            },
                            H: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 400
                            }
                        }
                    },
                    {
                        opcode: "getLayerMultiRenderQuality",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "图层 [ID] 的多重渲染质量",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "clearLayerMultiRenderQuality",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "重置图层 [ID] 的多重渲染质量为默认",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "clearAllLayerMultiRenderQuality",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "重置所有图层的多重渲染质量为默认"
                    },
                    "---",
                    {
                        opcode: "removeScreenTrack",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "移除屏幕轨道 [TRACK] 的着色器",
                        arguments: {
                            TRACK: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "removeLayerTrack",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "移除图层 [ID] 轨道 [TRACK] 的着色器",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            TRACK: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "clearScreenAll",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除屏幕所有着色器"
                    },
                    {
                        opcode: "clearLayerAll",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除图层 [ID] 所有着色器",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "removeAllLayerShaders",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除所有图层的着色器"
                    },
                    {
                        opcode: "removeAllShaders",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除所有屏幕及图层的着色器"
                    },
                    "---",
                    {
                        opcode: "setUniformNumber",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "设置着色器 [NAME] 变量 [UNIFORM] 为数字 [VALUE]",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            UNIFORM: {
                                type: Scratch.ArgumentType.STRING
                            },
                            VALUE: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "setUniformVec2",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "设置着色器 [NAME] 变量 [UNIFORM] 为二维 [X] [Y]",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            UNIFORM: {
                                type: Scratch.ArgumentType.STRING
                            },
                            X: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            Y: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "setUniformVec3",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "设置着色器 [NAME] 变量 [UNIFORM] 为三维 [X] [Y] [Z]",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            UNIFORM: {
                                type: Scratch.ArgumentType.STRING
                            },
                            X: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            Y: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            Z: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "setUniformVec4",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "设置着色器 [NAME] 变量 [UNIFORM] 为四维 [X] [Y] [Z] [W]",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            UNIFORM: {
                                type: Scratch.ArgumentType.STRING
                            },
                            X: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            Y: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            Z: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            W: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "bindLayerTexture",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "绑定图层 [ID] 的纹理到着色器 [NAME] 变量 [UNIFORM]",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            UNIFORM: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "u_skin1"
                            }
                        }
                    },
                    {
                        opcode: "bindRegisteredTexture",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "绑定纹理 [TEXTURE] 到着色器 [NAME] 变量 [UNIFORM]",
                        arguments: {
                            TEXTURE: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: ""
                            },
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            UNIFORM: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "u_skin1"
                            }
                        }
                    },
                    {
                        opcode: "clearTextureBinding",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除着色器 [NAME] 变量 [UNIFORM] 的纹理绑定",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            UNIFORM: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "u_mask"
                            }
                        }
                    },
                    {
                        opcode: "clearShaderBindings",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除着色器 [NAME] 的所有纹理绑定",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            }
                        }
                    },
                    {
                        opcode: "clearAllBindings",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除所有纹理绑定"
                    },

                    {
                        opcode: "createTexture",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "创建/替换纹理 [NAME] 为 [DATA]",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "myTex"
                            },
                            DATA: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "https://extensions.turbowarp.org/dango.png"
                            }
                        }
                    },
                    {
                        opcode: "clearTexture",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除纹理 [NAME]",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "myTex"
                            }
                        }
                    },
                    {
                        opcode: "clearAllTextures",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "清除所有纹理"
                    },
                    {
                        opcode: "copyLayerTextureToRegistry",
                        blockType: Scratch.BlockType.COMMAND,
                        text: "将图层 [ID] 的当前纹理（含着色器效果）复制到纹理 [NAME]",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "myTex"
                            }
                        }
                    },
                    {
                        opcode: "getTexturePixelColor",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取纹理 [TEXTURE] 在 [X] , [Y] 的像素颜色（RGB透明度数组）",
                        disableMonitor: true,
                        arguments: {
                            TEXTURE: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "myTex"
                            },
                            X: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0.5
                            },
                            Y: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0.5
                            }
                        }
                    },
                    {
                        opcode: "getLayerPixelColor",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取图层 [ID] 在 [X] , [Y] 的像素颜色（含当前着色器）",
                        disableMonitor: true,
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            },
                            X: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0.5
                            },
                            Y: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0.5
                            }
                        }
                    },
                    {
                        opcode: "getCostumeTexture",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取 [TARGET] 的造型 [COSTUME] 的纹理（名称或编号）",
                        arguments: {
                            TARGET: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "targets",
                                defaultValue: "_myself_"
                            },
                            COSTUME: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "1"
                            }
                        }
                    },
                    {
                        opcode: "getRegisteredTexture",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取纹理 [NAME] 的纹理对象",
                        disableMonitor: true,
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: "myTex"
                            }
                        }
                    },
                    {
                        opcode: "getUniformValue",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取着色器 [NAME] 变量 [UNIFORM] 的值",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            UNIFORM: {
                                type: Scratch.ArgumentType.STRING
                            }
                        }
                    },
                    {
                        opcode: "getUniformNames",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取着色器 [NAME] 的所有变量名",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            }
                        }
                    },
                    {
                        opcode: "getUniformNameAt",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取着色器 [NAME] 第 [INDEX] 个变量名",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            INDEX: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 1
                            }
                        }
                    },
                    {
                        opcode: "getUniformCount",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取着色器 [NAME] 的变量数量",
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            }
                        }
                    },
                    "---",
                    {
                        opcode: "getLayerID",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取图层 [TARGET] 的 ID",
                        disableMonitor: true,
                        arguments: {
                            TARGET: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "targets"
                            }
                        }
                    },
                    {
                        opcode: "getLayerShadersJSON",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取图层 [ID] 的着色器(JSON)",
                        arguments: {
                            ID: {
                                type: Scratch.ArgumentType.NUMBER,
                                defaultValue: 0
                            }
                        }
                    },
                    {
                        opcode: "getScreenShadersJSON",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取屏幕着色器(JSON)"
                    },
                    "---",
                    {
                        opcode: "getDefaultShader",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取默认 [TYPE]",
                        disableMonitor: true,
                        arguments: {
                            TYPE: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "defaultShaderType"
                            }
                        }
                    },
                    {
                        opcode: "getShaderSource",
                        blockType: Scratch.BlockType.REPORTER,
                        text: "获取着色器 [NAME] 的 [PART] 源码",
                        disableMonitor: true,
                        arguments: {
                            NAME: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "allShaders"
                            },
                            PART: {
                                type: Scratch.ArgumentType.STRING,
                                menu: "shaderPart"
                            }
                        }
                    },
                    {
                        opcode: "isWebGL2Supported",
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: "支持 WebGL 2.0?"
                    }
                ],
                menus: {
                    targets: {
                        acceptReporters: true,
                        items: "_getTargets"
                    },
                    allShaders: {
                        acceptReporters: true,
                        items: "_getAllShaders"
                    },
                    allMainShaders: {
                        acceptReporters: true,
                        items: "_getAllMainShaders"
                    },
                    onOff: {
                        items: [{
                            text: "开启",
                            value: "on"
                        }, {
                            text: "关闭",
                            value: "off"
                        }]
                    },
                    defaultShaderType: {
                        items: [{
                                text: "顶点着色器 (GLSL 1.0)",
                                value: "vertex_100"
                            },
                            {
                                text: "片元着色器 (GLSL 1.0)",
                                value: "fragment_100"
                            },
                            {
                                text: "顶点着色器 (GLSL 3.0)",
                                value: "vertex_300"
                            },
                            {
                                text: "片元着色器 (GLSL 3.0)",
                                value: "fragment_300"
                            }
                        ]
                    },
                    shaderPart: {
                        items: [{
                                text: "顶点",
                                value: "vertex"
                            },
                            {
                                text: "片元",
                                value: "fragment"
                            }
                        ]
                    },
                    canvasInfo: {
                        items: [{
                                text: "实际渲染宽度",
                                value: "renderWidth"
                            },
                            {
                                text: "实际渲染高度",
                                value: "renderHeight"
                            }
                        ]
                    },
                    stageInfo: {
                        items: [{
                                text: "逻辑宽度",
                                value: "stageWidth"
                            },
                            {
                                text: "逻辑高度",
                                value: "stageHeight"
                            }
                        ]
                    }

                }
            };
        }
        _showPreviewDialog(fullName) {
            // 解析
            const {
                mainName,
                subId
            } = parseShaderName(fullName);
            const mainDef = this.customShaders[mainName];
            if (!mainDef) {
                alert("着色器不存在: " + mainName);
                return;
            }
            if (subId !== null) {
                const list = this.subShaders[mainName] || [];
                if (!list.includes(subId)) {
                    alert("副着色器不存在: " + fullName);
                    return;
                }
            }

            // 移除已有弹窗
            if (this._previewDialog) {
                this._previewDialog.destroy();
            }

            // 创建独立 GL
            const canvas = document.createElement('canvas');
            canvas.width = 256;
            canvas.height = 256;
            canvas.style.cssText = 'width:256px;height:256px;background:#000;border-radius:4px;';

            const offGL = canvas.getContext('webgl2', {
                    preserveDrawingBuffer: false
                }) ||
                canvas.getContext('webgl', {
                    preserveDrawingBuffer: false
                }) ||
                canvas.getContext('experimental-webgl', {
                    preserveDrawingBuffer: false
                });
            if (!offGL) {
                alert("无法创建 WebGL 上下文");
                return;
            }

            // 编译用户的着色器（用预览专用方法）
            let program = this._compileForPreview(offGL, mainDef.vertex, mainDef.fragment);
            if (!program) {
                offGL.getExtension('WEBGL_lose_context')?.loseContext();
                return;
            }

            // 创建棋盘纹理
            const checkerTex = this._createCheckerTexture(offGL);

            // 创建全屏 quad
            const quad = offGL.createBuffer();
            offGL.bindBuffer(offGL.ARRAY_BUFFER, quad);
            offGL.bufferData(offGL.ARRAY_BUFFER, new Float32Array([
                -1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1
            ]), offGL.STATIC_DRAW);

            // 创建 UV buffer
            const uvBuf = offGL.createBuffer();
            offGL.bindBuffer(offGL.ARRAY_BUFFER, uvBuf);
            offGL.bufferData(offGL.ARRAY_BUFFER, new Float32Array([
                0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1
            ]), offGL.STATIC_DRAW);
            // ★ a_texCoord_downy 用的 buffer（Y 翻转）
            const uvDownyBuf = offGL.createBuffer();
            offGL.bindBuffer(offGL.ARRAY_BUFFER, uvDownyBuf);
            offGL.bufferData(offGL.ARRAY_BUFFER, new Float32Array([
                0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0
            ]), offGL.STATIC_DRAW);
            // 读取 uniform 名
            const uniformNames = mainDef.uniformNames || [];

            // 当前值（从 uniformValues 读，默认 0.5）
            const currentValues = {};
            const stored = this.uniformValues[fullName] || {};
            for (const name of uniformNames) {
                const t = mainDef.uniformTypes[name];
                let compCount = 1;
                if (t === 35664) compCount = 2; // vec2
                else if (t === 35665) compCount = 3; // vec3
                else if (t === 35666) compCount = 4; // vec4

                const storedVal = stored[name];
                if (Array.isArray(storedVal)) {
                    currentValues[name] = storedVal.slice(0, compCount);
                } else if (typeof storedVal === 'number') {
                    currentValues[name] = [storedVal];
                } else {
                    currentValues[name] = new Array(compCount).fill(0.5);
                }
            }

            // ---------- DOM ----------
            const overlay = document.createElement('div');
            overlay.style.cssText = `
        position:fixed;top:0;left:0;right:0;bottom:0;
        background:rgba(0,0,0,0.6);
        z-index:99998;
        display:flex;align-items:center;justify-content:center;
        font-family:sans-serif;
    `;

            const dialog = document.createElement('div');
            dialog.style.cssText = `
        background:#2a2a3a;color:#fff;
        border-radius:8px;
        box-shadow:0 8px 32px rgba(0,0,0,0.5);
        padding:16px;
        display:flex;flex-direction:column;
        gap:12px;
        min-width:600px;
    `;

            // 顶栏
            const header = document.createElement('div');
            header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-size:16px;';
            header.innerHTML = `<span>预览着色器：<b>${fullName}</b></span>`;
            const closeBtn = document.createElement('button');
            closeBtn.textContent = '✕';
            closeBtn.style.cssText = `
        width:28px;height:28px;border-radius:50%;border:none;
        background:rgba(255,255,255,0.15);color:#fff;cursor:pointer;
        font-size:14px;
    `;
            header.appendChild(closeBtn);
            dialog.appendChild(header);

            // 主体
            const body = document.createElement('div');
            body.style.cssText = 'display:flex;gap:16px;';

            // 左侧：预览
            const leftBox = document.createElement('div');
            leftBox.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
            leftBox.appendChild(canvas);
            body.appendChild(leftBox);

            // 右侧：uniform
            const rightBox = document.createElement('div');
            rightBox.style.cssText = `
        flex:1;
        max-height:280px;
        overflow-y:auto;
        background:rgba(255,255,255,0.05);
        border-radius:4px;
        padding:8px;
    `;

            if (uniformNames.length === 0) {
                rightBox.innerHTML = '<div style="opacity:0.5;">（没有可编辑的 uniform）</div>';
            } else {
                const inputs = {};
                for (const name of uniformNames) {
                    const compCount = currentValues[name].length;
                    const row = document.createElement('div');
                    row.style.cssText = 'margin-bottom:8px;display:flex;align-items:center;gap:8px;';

                    const label = document.createElement('span');
                    label.textContent = name;
                    label.style.cssText = 'width:140px;font-size:12px;opacity:0.85;';
                    row.appendChild(label);

                    for (let i = 0; i < compCount; i++) {
                        const input = document.createElement('input');
                        input.type = 'number';
                        input.step = '0.01';
                        input.value = currentValues[name][i];
                        input.style.cssText = `
                    width:60px;padding:2px 4px;font-size:12px;
                    background:rgba(0,0,0,0.3);color:#fff;border:1px solid rgba(255,255,255,0.2);
                    border-radius:3px;
                `;
                        input.addEventListener('input', () => {
                            currentValues[name][i] = parseFloat(input.value) || 0;
                            needsRedraw = true;
                        });
                        row.appendChild(input);
                    }
                    rightBox.appendChild(row);
                }
            }

            body.appendChild(rightBox);
            dialog.appendChild(body);

            // 底部按钮
            const footer = document.createElement('div');
            footer.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';

            const cancelBtn = document.createElement('button');
            cancelBtn.textContent = '取消';
            cancelBtn.style.cssText = `
        padding:6px 16px;border-radius:4px;border:none;
        background:rgba(255,255,255,0.15);color:#fff;cursor:pointer;font-size:14px;
    `;

            const okBtn = document.createElement('button');
            okBtn.textContent = '确定';
            okBtn.style.cssText = `
        padding:6px 16px;border-radius:4px;border:none;
        background:#4a8cff;color:#fff;cursor:pointer;font-size:14px;
    `;

            footer.appendChild(cancelBtn);
            footer.appendChild(okBtn);
            dialog.appendChild(footer);

            overlay.appendChild(dialog);
            document.body.appendChild(overlay);

            // ---------- 渲染循环 ----------
            let needsRedraw = true;
            let animId = null;
            const startTime = performance.now();

            const aPosLoc = offGL.getAttribLocation(program.program, 'a_position');
            const aUvLoc = offGL.getAttribLocation(program.program, 'a_texCoord');
            const uSkinLoc = offGL.getUniformLocation(program.program, 'u_skin');
            const uTimerLoc = offGL.getUniformLocation(program.program, 'u_timer');
            const uApplyLoc = offGL.getUniformLocation(program.program, 'u_applyScratchEffects');
            const aUvDownyLoc = offGL.getAttribLocation(program.program, 'a_texCoord_downy');

            const uProjLoc = offGL.getUniformLocation(program.program, 'u_projectionMatrix');
            const uModelLoc = offGL.getUniformLocation(program.program, 'u_modelMatrix');
            const uniformLocations = {};
            for (const name of uniformNames) {
                uniformLocations[name] = offGL.getUniformLocation(program.program, name);
            }
            const render = () => {
                const hasTimer = true;

                if (needsRedraw || hasTimer) {
                    needsRedraw = false;

                    offGL.viewport(0, 0, 256, 256);
                    offGL.clearColor(0.1, 0.1, 0.1, 1);
                    offGL.clear(offGL.COLOR_BUFFER_BIT);

                    offGL.useProgram(program.program);

                    offGL.bindBuffer(offGL.ARRAY_BUFFER, quad);
                    if (aPosLoc >= 0) {
                        offGL.enableVertexAttribArray(aPosLoc);
                        offGL.vertexAttribPointer(aPosLoc, 2, offGL.FLOAT, false, 0, 0);
                    }

                    offGL.bindBuffer(offGL.ARRAY_BUFFER, uvBuf);
                    if (aUvLoc >= 0) {
                        offGL.enableVertexAttribArray(aUvLoc);
                        offGL.vertexAttribPointer(aUvLoc, 2, offGL.FLOAT, false, 0, 0);
                    }
                    if (aUvDownyLoc >= 0) {
                        offGL.enableVertexAttribArray(aUvDownyLoc);
                        offGL.vertexAttribPointer(aUvDownyLoc, 2, offGL.FLOAT, false, 0, 0);
                    }

                    offGL.activeTexture(offGL.TEXTURE0);
                    offGL.bindTexture(offGL.TEXTURE_2D, checkerTex);
                    if (uSkinLoc) offGL.uniform1i(uSkinLoc, 0);

                    if (uProjLoc) offGL.uniformMatrix4fv(uProjLoc, false, IDENTITY_MATRIX);
                    if (uModelLoc) offGL.uniformMatrix4fv(uModelLoc, false, IDENTITY_MATRIX);

                    const uPosLoc = offGL.getUniformLocation(program.program, 'u_position');
                    const uDirLoc = offGL.getUniformLocation(program.program, 'u_direction');
                    const uRotLoc = offGL.getUniformLocation(program.program, 'u_rotationAdjusted');
                    const uResLoc = offGL.getUniformLocation(program.program, 'u_res');
                    if (uPosLoc) offGL.uniform2f(uPosLoc, 0, 0);
                    if (uDirLoc) offGL.uniform1f(uDirLoc, 90);
                    if (uRotLoc) offGL.uniform2f(uRotLoc, 0, 0);
                    if (uResLoc) offGL.uniform2f(uResLoc, 256, 256);

                    const scratchDefaults = {
                        'u_color': 0,
                        'u_brightness': 0,
                        'u_ghost': 1,
                        'u_mosaic': 0,
                        'u_pixelate': 0,
                        'u_whirl': 0,
                        'u_fisheye': 0,
                        'u_applyScratchEffects': 0
                    };
                    for (const name in scratchDefaults) {
                        const loc = offGL.getUniformLocation(program.program, name);
                        if (loc) offGL.uniform1f(loc, scratchDefaults[name]);
                    }

                    const uSkinSizeLoc = offGL.getUniformLocation(program.program, 'u_skinSize');
                    if (uSkinSizeLoc) offGL.uniform2f(uSkinSizeLoc, 256, 256);

                    const timerVal = (performance.now() - startTime) / 1000;
                    if (uTimerLoc) offGL.uniform1f(uTimerLoc, timerVal);
                    const uTimeLoc = offGL.getUniformLocation(program.program, 'u_time');
                    if (uTimeLoc) offGL.uniform1f(uTimeLoc, timerVal);
                    for (const name of uniformNames) {
                        const loc = uniformLocations[name];
                        if (!loc) continue;
                        const val = currentValues[name];
                        const t = mainDef.uniformTypes[name];
                        if (t === 35664) offGL.uniform2fv(loc, val);
                        else if (t === 35665) offGL.uniform3fv(loc, val);
                        else if (t === 35666) offGL.uniform4fv(loc, val);
                        else offGL.uniform1f(loc, val[0]);
                    }

                    offGL.drawArrays(offGL.TRIANGLES, 0, 6);

                    const px = new Uint8Array(4);
                    offGL.readPixels(128, 128, 1, 1, offGL.RGBA, offGL.UNSIGNED_BYTE, px);
                    console.log('[预览] 中心像素:', Array.from(px));
                }

                animId = requestAnimationFrame(render);
            };
            render();

            const destroy = () => {
                if (animId) cancelAnimationFrame(animId);
                if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
                if (uvDownyBuf) offGL.deleteBuffer(uvDownyBuf);
                if (program?.program) offGL.deleteProgram(program.program);
                offGL.deleteBuffer(quad);
                offGL.deleteBuffer(uvBuf);
                offGL.deleteTexture(checkerTex);
                offGL.getExtension('WEBGL_lose_context')?.loseContext();
                this._previewDialog = null;
            };

            this._previewDialog = {
                destroy
            };

            closeBtn.onclick = destroy;
            cancelBtn.onclick = destroy;
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) destroy();
            });
            document.addEventListener('keydown', function escHandler(e) {
                if (e.key === 'Escape') {
                    destroy();
                    document.removeEventListener('keydown', escHandler);
                }
            });

            okBtn.onclick = () => {
                if (!this.uniformValues[fullName]) this.uniformValues[fullName] = {};
                for (const name of uniformNames) {
                    const val = currentValues[name];
                    const t = mainDef.uniformTypes[name];
                    if (t === 35664 || t === 35665 || t === 35666) {
                        this.uniformValues[fullName][name] = val.slice();
                    } else {
                        this.uniformValues[fullName][name] = val[0];
                    }
                }
                destroy();
                renderer.dirty = true;
                runtime.requestRedraw();
            };
        }
        _compileForPreview(offGL, vertSrc, fragSrc) {
            const result = this._compileShader(vertSrc, fragSrc, '', offGL);
            if (!result) return null;
            return {
                program: result.program.program,
                programInfo: result.program,
                uniformNames: result.uniformNames,
                uniformTypes: result.uniformTypes
            };
        }
        _createCheckerTexture(offGL) {
            const size = 64;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            const cell = 8;
            for (let y = 0; y < size; y += cell) {
                for (let x = 0; x < size; x += cell) {
                    const isWhite = ((x / cell) + (y / cell)) % 2 === 0;
                    ctx.fillStyle = isWhite ? '#ffffff' : '#808080';
                    ctx.fillRect(x, y, cell, cell);
                }
            }

            const tex = offGL.createTexture();
            offGL.bindTexture(offGL.TEXTURE_2D, tex);
            offGL.texImage2D(offGL.TEXTURE_2D, 0, offGL.RGBA, offGL.RGBA, offGL.UNSIGNED_BYTE, canvas);
            offGL.texParameteri(offGL.TEXTURE_2D, offGL.TEXTURE_MIN_FILTER, offGL.LINEAR);
            offGL.texParameteri(offGL.TEXTURE_2D, offGL.TEXTURE_MAG_FILTER, offGL.LINEAR);
            offGL.texParameteri(offGL.TEXTURE_2D, offGL.TEXTURE_WRAP_S, offGL.CLAMP_TO_EDGE);
            offGL.texParameteri(offGL.TEXTURE_2D, offGL.TEXTURE_WRAP_T, offGL.CLAMP_TO_EDGE);
            return tex;
        }
        _showImportDialog() {
            document.querySelectorAll('[data-shader-import]').forEach(el => el.remove());
            if (this._importDialog) {
                try {
                    this._importDialog.destroy();
                } catch (e) {}
                this._importDialog = null;
            }

            const canvas = document.createElement('canvas');
            canvas.width = 256;
            canvas.height = 256;
            canvas.style.cssText = 'width:256px;height:256px;background:#000;border-radius:4px;display:block;';

            const offGL = canvas.getContext('webgl2', {
                    preserveDrawingBuffer: false
                }) ||
                canvas.getContext('webgl', {
                    preserveDrawingBuffer: false
                }) ||
                canvas.getContext('experimental-webgl', {
                    preserveDrawingBuffer: false
                });
            if (!offGL) {
                alert("无法创建 WebGL 上下文");
                return;
            }

            const checkerTex = this._createCheckerTexture(offGL);

            const quad = offGL.createBuffer();
            offGL.bindBuffer(offGL.ARRAY_BUFFER, quad);
            offGL.bufferData(offGL.ARRAY_BUFFER, new Float32Array([
                -1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1
            ]), offGL.STATIC_DRAW);

            const uvBuf = offGL.createBuffer();
            offGL.bindBuffer(offGL.ARRAY_BUFFER, uvBuf);
            offGL.bufferData(offGL.ARRAY_BUFFER, new Float32Array([
                0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1
            ]), offGL.STATIC_DRAW);

            const uvDownyBuf = offGL.createBuffer();
            offGL.bindBuffer(offGL.ARRAY_BUFFER, uvDownyBuf);
            offGL.bufferData(offGL.ARRAY_BUFFER, new Float32Array([
                0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0
            ]), offGL.STATIC_DRAW);

            let currentProgram = null;
            let currentUniformNames = [];
            let currentUniformTypes = {};
            let currentValues = {};
            let aPosLoc = -1,
                aUvLoc = -1,
                aUvDownyLoc = -1;
            let uSkinLoc = null,
                uTimerLoc = null;
            let uProjLoc = null,
                uModelLoc = null;
            let destroyed = false;
            let animId = null;
            let needsRedraw = true;
            const startTime = performance.now();
            let compileTimer = null;

            const overlay = document.createElement('div');
            overlay.dataset.shaderImport = '1';
            overlay.style.cssText = `
        position:fixed;top:0;left:0;right:0;bottom:0;
        background:rgba(0,0,0,0.6);
        z-index:2147483647;
        display:flex;align-items:center;justify-content:center;
        font-family:sans-serif;
    `;

            const dialog = document.createElement('div');
            dialog.style.cssText = `
        background:#2a2a3a;color:#fff;
        border-radius:8px;
        box-shadow:0 8px 32px rgba(0,0,0,0.5);
        padding:16px;
        display:flex;flex-direction:column;
        gap:12px;
        width:1100px;
        max-width:95vw;
        max-height:95vh;
    `;

            const header = document.createElement('div');
            header.style.cssText = 'display:flex;align-items:center;gap:12px;';
            const nameLabel = document.createElement('span');
            nameLabel.textContent = '名称：';
            nameLabel.style.cssText = 'font-size:14px;';
            const nameInput = document.createElement('input');
            nameInput.type = 'text';
            nameInput.placeholder = '只允许字母/数字/中文';
            nameInput.style.cssText = `
        flex:1;padding:6px 10px;font-size:14px;
        background:rgba(0,0,0,0.3);color:#fff;border:1px solid rgba(255,255,255,0.2);
        border-radius:4px;
    `;
            const closeBtn = document.createElement('button');
            closeBtn.textContent = '✕';
            closeBtn.style.cssText = `
        width:28px;height:28px;border-radius:50%;border:none;
        background:rgba(255,255,255,0.15);color:#fff;cursor:pointer;
        font-size:14px;
    `;
            header.appendChild(nameLabel);
            header.appendChild(nameInput);
            header.appendChild(closeBtn);
            dialog.appendChild(header);

            const body = document.createElement('div');
            body.style.cssText = 'display:flex;gap:10px;height:400px;';

            const uniformBox = document.createElement('div');
            uniformBox.style.cssText = `
        width:200px;
        background:rgba(255,255,255,0.05);
        border-radius:4px;
        padding:8px;
        overflow-y:auto;
        font-size:12px;
    `;
            uniformBox.innerHTML = '<div style="opacity:0.5;">（编辑代码后自动检测 uniform）</div>';

            const previewBox = document.createElement('div');
            previewBox.style.cssText = 'display:flex;flex-direction:column;gap:6px;align-items:center;';
            previewBox.appendChild(canvas);

            const vertBox = document.createElement('div');
            vertBox.style.cssText = 'flex:1;display:flex;flex-direction:column;gap:4px;';
            const vertBar = document.createElement('div');
            vertBar.style.cssText = 'display:flex;gap:4px;';
            const vertUpload = document.createElement('button');
            vertUpload.textContent = '上传';
            const vertDefault1 = document.createElement('button');
            vertDefault1.textContent = '默认1.0';
            const vertDefault3 = document.createElement('button');
            vertDefault3.textContent = '默认3.0';
            for (const btn of [vertUpload, vertDefault1, vertDefault3]) {
                btn.style.cssText = `
            padding:4px 10px;font-size:12px;border:none;border-radius:3px;
            background:rgba(255,255,255,0.15);color:#fff;cursor:pointer;
        `;
                vertBar.appendChild(btn);
            }
            const vertLabel = document.createElement('div');
            vertLabel.textContent = '顶点着色器';
            vertLabel.style.cssText = 'font-size:12px;opacity:0.7;';
            const vertArea = document.createElement('textarea');
            vertArea.style.cssText = `
        flex:1;resize:none;font-family:monospace;font-size:12px;
        background:rgba(0,0,0,0.3);color:#fff;border:1px solid rgba(255,255,255,0.2);
        border-radius:4px;padding:6px;
    `;
            vertArea.value = this.defaultVertexShader100;
            vertBox.appendChild(vertBar);
            vertBox.appendChild(vertLabel);
            vertBox.appendChild(vertArea);

            const fragBox = document.createElement('div');
            fragBox.style.cssText = 'flex:1;display:flex;flex-direction:column;gap:4px;';
            const fragBar = document.createElement('div');
            fragBar.style.cssText = 'display:flex;gap:4px;';
            const fragUpload = document.createElement('button');
            fragUpload.textContent = '上传';
            fragUpload.style.cssText = `
        padding:4px 10px;font-size:12px;border:none;border-radius:3px;
        background:rgba(255,255,255,0.15);color:#fff;cursor:pointer;
    `;
            fragBar.appendChild(fragUpload);
            const fragLabel = document.createElement('div');
            fragLabel.textContent = '片元着色器';
            fragLabel.style.cssText = 'font-size:12px;opacity:0.7;';
            const fragArea = document.createElement('textarea');
            fragArea.style.cssText = `
        flex:1;resize:none;font-family:monospace;font-size:12px;
        background:rgba(0,0,0,0.3);color:#fff;border:1px solid rgba(255,255,255,0.2);
        border-radius:4px;padding:6px;
    `;
            fragArea.value = this.defaultFragmentShader100;
            fragBox.appendChild(fragBar);
            fragBox.appendChild(fragLabel);
            fragBox.appendChild(fragArea);

            body.appendChild(uniformBox);
            body.appendChild(previewBox);
            body.appendChild(vertBox);
            body.appendChild(fragBox);
            dialog.appendChild(body);

            const footer = document.createElement('div');
            footer.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';

            const cancelBtn = document.createElement('button');
            cancelBtn.textContent = '取消';
            cancelBtn.style.cssText = `
        padding:6px 20px;border-radius:4px;border:none;
        background:rgba(255,255,255,0.15);color:#fff;cursor:pointer;font-size:14px;
    `;

            const importBtn = document.createElement('button');
            importBtn.textContent = '导入';
            importBtn.style.cssText = `
        padding:6px 20px;border-radius:4px;border:none;
        background:#4a8cff;color:#fff;cursor:pointer;font-size:14px;
    `;

            footer.appendChild(cancelBtn);
            footer.appendChild(importBtn);
            dialog.appendChild(footer);

            overlay.appendChild(dialog);
            document.body.appendChild(overlay);

            const rebuildUniformList = () => {
                uniformBox.innerHTML = '';
                if (currentUniformNames.length === 0) {
                    uniformBox.innerHTML = '<div style="opacity:0.5;">（没有可编辑的 uniform）</div>';
                    return;
                }
                for (const name of currentUniformNames) {
                    const t = currentUniformTypes[name];
                    let compCount = 1;
                    if (t === 35664) compCount = 2;
                    else if (t === 35665) compCount = 3;
                    else if (t === 35666) compCount = 4;

                    const old = currentValues[name];
                    if (!old || old.length !== compCount) {
                        currentValues[name] = new Array(compCount).fill(0.5);
                    }

                    const row = document.createElement('div');
                    row.style.cssText = 'margin-bottom:6px;';

                    const label = document.createElement('div');
                    label.textContent = name;
                    label.style.cssText = 'font-size:11px;opacity:0.8;margin-bottom:2px;';
                    row.appendChild(label);

                    const inputRow = document.createElement('div');
                    inputRow.style.cssText = 'display:flex;gap:3px;';

                    for (let i = 0; i < compCount; i++) {
                        const input = document.createElement('input');
                        input.type = 'number';
                        input.step = '0.01';
                        input.value = currentValues[name][i];
                        input.style.cssText = `
                    width:50px;padding:2px 4px;font-size:11px;
                    background:rgba(0,0,0,0.3);color:#fff;border:1px solid rgba(255,255,255,0.2);
                    border-radius:3px;
                `;
                        input.addEventListener('input', () => {
                            currentValues[name][i] = parseFloat(input.value) || 0;
                            needsRedraw = true;
                        });
                        inputRow.appendChild(input);
                    }
                    row.appendChild(inputRow);
                    uniformBox.appendChild(row);
                }
            };

            const compileNow = () => {
                if (currentProgram?.program) {
                    offGL.deleteProgram(currentProgram.program);
                    currentProgram = null;
                }

                const vert = vertArea.value;
                const frag = fragArea.value;

                const result = this._compileShader(vert, frag, '', offGL);
                if (!result) {
                    uniformBox.innerHTML = '<div style="color:#ff6b6b;">❌ 编译失败<br>查看控制台</div>';
                    return;
                }

                currentProgram = result.program;
                currentUniformNames = result.uniformNames;
                currentUniformTypes = result.uniformTypes;

                const realProgram = currentProgram.program;
                aPosLoc = offGL.getAttribLocation(realProgram, 'a_position');
                aUvLoc = offGL.getAttribLocation(realProgram, 'a_texCoord');
                aUvDownyLoc = offGL.getAttribLocation(realProgram, 'a_texCoord_downy');
                uSkinLoc = offGL.getUniformLocation(realProgram, 'u_skin');
                uTimerLoc = offGL.getUniformLocation(realProgram, 'u_timer');
                uProjLoc = offGL.getUniformLocation(realProgram, 'u_projectionMatrix');
                uModelLoc = offGL.getUniformLocation(realProgram, 'u_modelMatrix');

                rebuildUniformList();

                needsRedraw = true;
            };

            const scheduleCompile = () => {
                if (compileTimer) clearTimeout(compileTimer);
                compileTimer = setTimeout(compileNow, 500);
            };

            vertArea.addEventListener('input', scheduleCompile);
            fragArea.addEventListener('input', scheduleCompile);

            compileNow();

            const uploadFile = (callback) => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = '.glsl,.vert,.frag,.txt,.vs,.fs';
                input.onchange = () => {
                    const file = input.files[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => callback(reader.result);
                    reader.readAsText(file);
                };
                input.click();
            };

            vertUpload.addEventListener('click', () => {
                uploadFile(text => {
                    vertArea.value = text;
                    compileNow();
                });
            });

            fragUpload.addEventListener('click', () => {
                uploadFile(text => {
                    fragArea.value = text;
                    compileNow();
                });
            });

            vertDefault1.addEventListener('click', () => {
                vertArea.value = this.defaultVertexShader100;
                compileNow();
            });

            vertDefault3.addEventListener('click', () => {
                vertArea.value = this.defaultVertexShader300;
                compileNow();
            });

            const render = () => {
                if (destroyed) return;

                const needsTimer = currentUniformNames.includes('u_timer') ||
                    (currentProgram && true);

                if (currentProgram && (needsRedraw || needsTimer)) {
                    needsRedraw = false;
                    offGL.viewport(0, 0, 256, 256);
                    offGL.clearColor(0.1, 0.1, 0.1, 1);
                    offGL.clear(offGL.COLOR_BUFFER_BIT);
                    offGL.useProgram(currentProgram.program);

                    if (aPosLoc >= 0) {
                        offGL.bindBuffer(offGL.ARRAY_BUFFER, quad);
                        offGL.enableVertexAttribArray(aPosLoc);
                        offGL.vertexAttribPointer(aPosLoc, 2, offGL.FLOAT, false, 0, 0);
                    }
                    if (aUvLoc >= 0) {
                        offGL.bindBuffer(offGL.ARRAY_BUFFER, uvBuf);
                        offGL.enableVertexAttribArray(aUvLoc);
                        offGL.vertexAttribPointer(aUvLoc, 2, offGL.FLOAT, false, 0, 0);
                    }
                    if (aUvDownyLoc >= 0) {
                        offGL.bindBuffer(offGL.ARRAY_BUFFER, uvDownyBuf);
                        offGL.enableVertexAttribArray(aUvDownyLoc);
                        offGL.vertexAttribPointer(aUvDownyLoc, 2, offGL.FLOAT, false, 0, 0);
                    }

                    offGL.activeTexture(offGL.TEXTURE0);
                    offGL.bindTexture(offGL.TEXTURE_2D, checkerTex);
                    if (uSkinLoc) offGL.uniform1i(uSkinLoc, 0);

                    if (uProjLoc) offGL.uniformMatrix4fv(uProjLoc, false, IDENTITY_MATRIX);
                    if (uModelLoc) offGL.uniformMatrix4fv(uModelLoc, false, IDENTITY_MATRIX);
                    const timerVal = (performance.now() - startTime) / 1000;
                    if (uTimerLoc) offGL.uniform1f(uTimerLoc, timerVal);
                    const uTimeLoc = offGL.getUniformLocation(currentProgram.program, 'u_time');
                    if (uTimeLoc) offGL.uniform1f(uTimeLoc, timerVal);

                    const scratchDefaults = {
                        'u_color': 0,
                        'u_brightness': 0,
                        'u_ghost': 1,
                        'u_mosaic': 0,
                        'u_pixelate': 0,
                        'u_whirl': 0,
                        'u_fisheye': 0,
                        'u_applyScratchEffects': 0
                    };
                    for (const name in scratchDefaults) {
                        const loc = offGL.getUniformLocation(currentProgram.program, name);
                        if (loc) offGL.uniform1f(loc, scratchDefaults[name]);
                    }
                    const uSkinSizeLoc = offGL.getUniformLocation(currentProgram.program, 'u_skinSize');
                    if (uSkinSizeLoc) offGL.uniform2f(uSkinSizeLoc, 256, 256);

                    const uPosLoc = offGL.getUniformLocation(currentProgram.program, 'u_position');
                    const uDirLoc = offGL.getUniformLocation(currentProgram.program, 'u_direction');
                    const uRotLoc = offGL.getUniformLocation(currentProgram.program, 'u_rotationAdjusted');
                    const uResLoc = offGL.getUniformLocation(currentProgram.program, 'u_res');
                    if (uPosLoc) offGL.uniform2f(uPosLoc, 0, 0);
                    if (uDirLoc) offGL.uniform1f(uDirLoc, 90);
                    if (uRotLoc) offGL.uniform2f(uRotLoc, 0, 0);
                    if (uResLoc) offGL.uniform2f(uResLoc, 256, 256);

                    for (const name of currentUniformNames) {
                        const loc = offGL.getUniformLocation(currentProgram.program, name);
                        if (!loc) continue;
                        const val = currentValues[name];
                        const t = currentUniformTypes[name];
                        if (t === 35664) offGL.uniform2fv(loc, val);
                        else if (t === 35665) offGL.uniform3fv(loc, val);
                        else if (t === 35666) offGL.uniform4fv(loc, val);
                        else offGL.uniform1f(loc, val[0]);
                    }

                    offGL.drawArrays(offGL.TRIANGLES, 0, 6);
                }

                if (currentUniformNames.includes('u_timer') || currentProgram) {
                    animId = requestAnimationFrame(render);
                } else {
                    animId = requestAnimationFrame(render);
                }
            };
            render();

            const destroy = () => {
                if (destroyed) return;
                destroyed = true;

                if (animId) {
                    cancelAnimationFrame(animId);
                    animId = null;
                }
                if (compileTimer) clearTimeout(compileTimer);

                try {
                    overlay.remove();
                } catch (e) {}

                try {
                    if (currentProgram?.program) offGL.deleteProgram(currentProgram.program);
                    if (quad) offGL.deleteBuffer(quad);
                    if (uvBuf) offGL.deleteBuffer(uvBuf);
                    if (uvDownyBuf) offGL.deleteBuffer(uvDownyBuf);
                    if (checkerTex) offGL.deleteTexture(checkerTex);
                    offGL.getExtension('WEBGL_lose_context')?.loseContext();
                } catch (e) {}

                this._importDialog = null;
            };

            this._importDialog = {
                destroy
            };

            closeBtn.addEventListener('click', destroy);
            cancelBtn.addEventListener('click', destroy);
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) destroy();
            });
            document.addEventListener('keydown', function escHandler(e) {
                if (e.key === 'Escape') {
                    destroy();
                    document.removeEventListener('keydown', escHandler);
                }
            });

            importBtn.addEventListener('click', () => {
                const name = nameInput.value.trim();
                if (!isValidName(name)) {
                    alert('名称只能包含字母 / 数字 / 中文');
                    return;
                }
                if (this.customShaders[name]) {
                    if (!confirm(`着色器 "${name}" 已存在，是否覆盖？`)) return;
                }

                const vert = vertArea.value;
                const frag = fragArea.value;
                const result = this._compileShader(vert, frag, `custom_${name}`);
                if (!result) {
                    alert('编译失败，无法导入');
                    return;
                }

                if (this.customShaders[name]?.program?.program) {
                    gl.deleteProgram(this.customShaders[name].program.program);
                }
                this.customShaders[name] = {
                    vertex: vert,
                    fragment: frag,
                    program: result.program,
                    uniformNames: result.uniformNames,
                    uniformTypes: result.uniformTypes
                };

                if (!this.uniformValues[name]) this.uniformValues[name] = {};
                for (const uname of currentUniformNames) {
                    const t = currentUniformTypes[uname];
                    if (t === 35664 || t === 35665 || t === 35666) {
                        this.uniformValues[name][uname] = currentValues[uname].slice();
                    } else {
                        this.uniformValues[name][uname] = currentValues[uname][0];
                    }
                }

                this._syncToStorage();
                renderer.dirty = true;
                runtime.requestRedraw();
                runtime.emit("EASYSHADER_SHADER_CHANGED"); // ★ 加这行
                destroy();
            });
        }

        clearTextureBinding(args) {
            const name = Scratch.Cast.toString(args.NAME);
            const uniformName = Scratch.Cast.toString(args.UNIFORM);
            const bindings = this.textureBindings.get(name);
            if (bindings) {
                bindings.delete(uniformName);
                if (bindings.size === 0) {
                    this.textureBindings.delete(name);
                }
            }
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        clearShaderBindings(args) {
            const name = Scratch.Cast.toString(args.NAME);
            this.textureBindings.delete(name);
            renderer.dirty = true;
            runtime.requestRedraw();
        }

        clearAllBindings() {
            this.textureBindings.clear();
            renderer.dirty = true;
            runtime.requestRedraw();
        }
    }

    Scratch.extensions.register(new FullEasyShadergl());
})(Scratch);