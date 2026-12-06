(function (sc) {
    const runtime = sc.vm.runtime;
    const renderer = runtime.renderer;
    const ArgumentType = sc.ArgumentType;

    const i18n = {
        'zh-cn': { 'name': 'Ink 渲染模糊', 'set': '设置 [target] 的模糊为 [n]', 'get': '[target] 的模糊值', 'reset': '还原 [target]', 'clear': '清理所有', 'this': '当前角色', 'stage': '舞台', 'all': '全局' },
        'en': { 'name': 'Ink Render Blur', 'set': 'Set [target] blur to [n]', 'get': 'Get [target] blur', 'reset': 'Reset [target]', 'clear': 'Clear All', 'this': 'this sprite', 'stage': 'Stage', 'all': 'all sprites' }
    };
    const t = (k) => (i18n[sc.translate.language] || i18n['en'])[k];

    class InkRenderBlur {
        constructor() {
            this.db = {};
            runtime.on("PROJECT_STOP_ALL", () => this.clearAll());
        }

        getInfo() {
            return {
                id: 'inkRenderBlur',
                name: t('name'),
                color1: '#1e88e5', color2: '#1565c0',
                blocks: [
                    { opcode: 'setBlur', blockType: 'command', text: t('set'), arguments: { target: { type: ArgumentType.STRING, menu: 'targets', defaultValue: '_self_' }, n: { type: ArgumentType.NUMBER, defaultValue: 10 } } },
                    { opcode: 'getBlur', blockType: 'reporter', text: t('get'), arguments: { target: { type: ArgumentType.STRING, menu: 'targets', defaultValue: '_self_' } } },
                    { opcode: 'reset', blockType: 'command', text: t('reset'), arguments: { target: { type: ArgumentType.STRING, menu: 'targets', defaultValue: '_self_' } } },
                    { opcode: 'clear', blockType: 'command', text: t('clear') }
                ],
                menus: { targets: { acceptReporters: true, items: 'getTargets' } }
            };
        }

        getTargets() {
            const m = [{ text: t('this'), value: '_self_' }, { text: t('stage'), value: '_stage_' }, { text: t('all'), value: '_all_' }];
            for (const t of runtime.targets) {
                if (t.isOriginal && !t.isStage) m.push({ text: t.getName(), value: t.getName() });
            }
            return m;
        }

        _resolveIds(val, util) {
            if (val === '_self_') return [util.target.drawableID];
            if (val === '_stage_') return [runtime.getTargetForStage().drawableID];
            if (val === '_all_') return runtime.targets.map(t => t.drawableID).filter(id => id !== undefined);
            const t = runtime.targets.find(x => x.getName() === val && !x.isStage);
            return t ? [t.drawableID] : [];
        }

        _getBaseURI(skin) {
            if (skin._svgImage && skin._svgImage.src) return skin._svgImage.src;
            if (skin._silhouette) {
                if (skin._silhouette._lazyData) return skin._silhouette._lazyData.toDataURL();
                if (skin._silhouette._colorData) {
                    const { _colorData: data, _width: w, _height: h } = skin._silhouette;
                    const cv = document.createElement('canvas');
                    cv.width = w; cv.height = h;
                    cv.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
                    return cv.toDataURL();
                }
            }
            return null;
        }

        async _process(drawableId, blur) {
            const drawable = renderer._allDrawables[drawableId];
            if (!drawable || !drawable.skin) return;

            if (!this.db[drawableId]) {
                this.db[drawableId] = { baseSkinId: drawable.skin.id, fxSkinId: null, value: 0 };
            }
            const data = this.db[drawableId];

            if (blur <= 0 || isNaN(blur)) return this._restore(drawableId);
            blur = Math.min(blur, 50);

            const baseSkin = renderer._allSkins[data.baseSkinId];
            const uri = this._getBaseURI(baseSkin);
            if (!uri) return;

            const margin = Math.ceil(blur * 2);
            const w = baseSkin.size[0] + margin * 2;
            const h = baseSkin.size[1] + margin * 2;

            const cvs = document.createElement('canvas');
            cvs.width = Math.round(w); cvs.height = Math.round(h);
            const ctx = cvs.getContext('2d');

            const img = new Image();
            img.src = uri;
            await img.decode();

            ctx.filter = `blur(${blur}px)`;
            ctx.drawImage(img, margin, margin, baseSkin.size[0], baseSkin.size[1]);

            const fxDataURL = cvs.toDataURL('image/png');

            const svgWrapper = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><image href="${fxDataURL}" width="${w}" height="${h}"/></svg>`;
            const rc = baseSkin.rotationCenter.map(v => v + margin);

            if (data.fxSkinId && renderer._allSkins[data.fxSkinId]) {
                renderer.destroySkin(data.fxSkinId);
            }
            data.fxSkinId = renderer.createSVGSkin(svgWrapper, rc);
            data.value = blur;

            const newSkin = renderer._allSkins[data.fxSkinId];
            if (newSkin) {
                await new Promise(resolve => {
                    const check = () => {
                        if (newSkin._svgImage && newSkin._svgImage.complete) {
                            drawable.skin = newSkin;
                            runtime.requestRedraw();
                            resolve();
                        } else requestAnimationFrame(check);
                    };
                    check();
                });
            }
        }

        _restore(id) {
            const data = this.db[id];
            const drawable = renderer._allDrawables[id];
            if (data && drawable) {
                drawable.skin = renderer._allSkins[data.baseSkinId];
                data.value = 0;
                runtime.requestRedraw();
            }
        }

        clearAll() {
            for (const id in this.db) {
                this._restore(id);
                if (this.db[id].fxSkinId && renderer._allSkins[this.db[id].fxSkinId]) {
                    renderer.destroySkin(this.db[id].fxSkinId);
                }
            }
            this.db = {};
            runtime.requestRedraw();
        }

        async setBlur(args, util) {
            const ids = this._resolveIds(args.target, util);
            for (const id of ids) await this._process(id, Number(args.n));
        }
        getBlur(args, util) {
            const ids = this._resolveIds(args.target, util);
            return ids.length === 1 && this.db[ids[0]] ? this.db[ids[0]].value : 0;
        }
        reset(args, util) {
            const ids = this._resolveIds(args.target, util);
            for (const id of ids) this._restore(id);
        }
        clear(args, util) { this.clearAll(); }
    }

    sc.extensions.register(new InkRenderBlur());
})(Scratch);