import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const fakeInternalPath = fileURLToPath(new URL("../src/internalBoard.ts", import.meta.url));

function transpileTs(filename) {
    return ts.transpileModule(readFileSync(filename, "utf8"), {
        compilerOptions : {
            target               : ts.ScriptTarget.ES2023,
            module               : ts.ModuleKind.ESNext,
            verbatimModuleSyntax : true,
        },
    }).outputText;
}

function createFakeGl() {
    let seq = 1;
    let isLost = false;
    let failCreateBuffer = false;
    const extensions = new Map();
    const calls = {
        createTexture        : 0,
        deleteTexture        : [],
        createBuffer         : 0,
        bindBuffer           : [],
        createFramebuffer    : 0,
        deleteFramebuffer    : [],
        bindFramebuffer      : [],
        framebufferTex2D     : 0,
        createRenderbuffer   : 0,
        deleteRenderbuffer   : [],
        bindTexture          : [],
        texImage2D           : 0,
        texSubImage2D        : 0,
        compressedTexImage2D : 0,
        drawElements         : 0,
        viewport             : [],
        clear                : 0,
        clearColor           : 0,
        colorMask            : 0,
        disable              : 0,
        enable               : 0,
        activeTexture        : 0,
        pixelStorei          : 0,
        texParameteri        : 0,
        bufferData           : 0,
        bufferDataTargets    : [],
        readPixels           : 0,
        useProgram           : 0,
    };

    const gl = {
        TEXTURE_2D                     : 3553,
        RGBA                           : 6408,
        BYTE                           : 5120,
        UNSIGNED_BYTE                  : 5121,
        SHORT                          : 5122,
        UNSIGNED_SHORT                 : 5123,
        FLOAT                          : 5126,
        FLOAT_VEC2                     : 35664,
        SAMPLER_2D                     : 35678,
        VERTEX_SHADER                  : 35633,
        FRAGMENT_SHADER                : 35632,
        COMPILE_STATUS                 : 35713,
        LINK_STATUS                    : 35714,
        ACTIVE_UNIFORMS                : 35718,
        ACTIVE_ATTRIBUTES              : 35721,
        UNPACK_PREMULTIPLY_ALPHA_WEBGL : 37441,
        TEXTURE_MAG_FILTER             : 10240,
        TEXTURE_MIN_FILTER             : 10241,
        TEXTURE_WRAP_S                 : 10242,
        TEXTURE_WRAP_T                 : 10243,
        LINEAR                         : 9729,
        NEAREST                        : 9728,
        CLAMP_TO_EDGE                  : 33071,
        DEPTH_TEST                     : 2929,
        CULL_FACE                      : 2884,
        BLEND                          : 3042,
        STENCIL_TEST                   : 2960,
        SCISSOR_TEST                   : 3089,
        TEXTURE0                       : 33984,
        TEXTURE1                       : 33985,
        ARRAY_BUFFER                   : 34962,
        ELEMENT_ARRAY_BUFFER           : 34963,
        STREAM_DRAW                    : 35040,
        STATIC_DRAW                    : 35044,
        FRAMEBUFFER                    : 36160,
        RENDERBUFFER                   : 36161,
        COLOR_ATTACHMENT0              : 36064,
        DEPTH_STENCIL                  : 34041,
        DEPTH_STENCIL_ATTACHMENT       : 33306,
        COLOR_BUFFER_BIT               : 16384,
        STENCIL_BUFFER_BIT             : 1024,
        MAX_TEXTURE_SIZE               : 3379,
        TRIANGLES                      : 4,
        calls                          : calls,
        setLost                        : (value) => {
            isLost = value;
        },
        setFailCreateBuffer : (value) => {
            failCreateBuffer = value;
        },
        setExtension : (name, ext) => {
            extensions.set(name, ext);
        },
        resetCalls : () => {
            calls.createTexture = 0;
            calls.deleteTexture.length = 0;
            calls.createBuffer = 0;
            calls.bindBuffer.length = 0;
            calls.createFramebuffer = 0;
            calls.deleteFramebuffer.length = 0;
            calls.bindFramebuffer.length = 0;
            calls.framebufferTex2D = 0;
            calls.createRenderbuffer = 0;
            calls.deleteRenderbuffer.length = 0;
            calls.bindTexture.length = 0;
            calls.texImage2D = 0;
            calls.texSubImage2D = 0;
            calls.compressedTexImage2D = 0;
            calls.drawElements = 0;
            calls.viewport.length = 0;
            calls.clear = 0;
            calls.clearColor = 0;
            calls.colorMask = 0;
            calls.disable = 0;
            calls.enable = 0;
            calls.activeTexture = 0;
            calls.pixelStorei = 0;
            calls.texParameteri = 0;
            calls.bufferData = 0;
            calls.bufferDataTargets.length = 0;
            calls.readPixels = 0;
            calls.useProgram = 0;
        },
        isContextLost : () => isLost,
        getParameter  : (pname) => (pname === 3379 ? 4096 : 0),
        getExtension  : (name) => extensions.get(name) ?? null,
        createTexture : () => {
            if (isLost) {
                return null;
            }
            calls.createTexture++;
            return { id : "tex-" + seq++ };
        },
        deleteTexture : (tex) => {
            calls.deleteTexture.push(tex);
        },
        createBuffer : () => {
            if (isLost || failCreateBuffer) {
                return null;
            }
            calls.createBuffer++;
            return { id : "buf-" + seq++ };
        },
        bindBuffer : (target, buf) => {
            calls.bindBuffer.push([target, buf]);
        },
        bufferData : (target, data) => {
            calls.bufferData++;
            calls.bufferDataTargets.push([target, data]);
        },
        createFramebuffer : () => {
            if (isLost) {
                return null;
            }
            calls.createFramebuffer++;
            return { id : "fb-" + seq++ };
        },
        deleteFramebuffer : (fb) => {
            calls.deleteFramebuffer.push(fb);
        },
        bindFramebuffer : (target, fb) => {
            calls.bindFramebuffer.push([target, fb]);
        },
        framebufferTexture2D : () => {
            calls.framebufferTex2D++;
        },
        createRenderbuffer : () => {
            if (isLost) {
                return null;
            }
            calls.createRenderbuffer++;
            return { id : "rb-" + seq++ };
        },
        deleteRenderbuffer : (rb) => {
            calls.deleteRenderbuffer.push(rb);
        },
        bindRenderbuffer        : () => {},
        renderbufferStorage     : () => {},
        framebufferRenderbuffer : () => {},
        bindTexture             : (target, tex) => {
            calls.bindTexture.push([target, tex]);
        },
        texImage2D : () => {
            calls.texImage2D++;
        },
        texSubImage2D : () => {
            calls.texSubImage2D++;
        },
        compressedTexImage2D : () => {
            calls.compressedTexImage2D++;
        },
        texParameteri : () => {
            calls.texParameteri++;
        },
        pixelStorei : () => {
            calls.pixelStorei++;
        },
        activeTexture : () => {
            calls.activeTexture++;
        },
        viewport : (...args) => {
            calls.viewport.push(args);
        },
        clear : () => {
            calls.clear++;
        },
        clearColor : () => {
            calls.clearColor++;
        },
        colorMask : () => {
            calls.colorMask++;
        },
        disable : () => {
            calls.disable++;
        },
        enable : () => {
            calls.enable++;
        },
        blendFunc  : () => {},
        scissor    : () => {},
        stencilFunc : () => {},
        stencilOp   : () => {},
        createShader : () => ({ id : "shader-" + seq++ }),
        shaderSource : () => {},
        compileShader : () => {},
        getShaderParameter : (_shader, pname) => pname === 35713,
        getShaderInfoLog : () => "",
        createProgram : () => ({ id : "prog-" + seq++ }),
        attachShader : () => {},
        linkProgram : () => {},
        getProgramParameter : (_program, pname) => {
            if (pname === 35714) {
                return true;
            }
            return 0;
        },
        getProgramInfoLog : () => "",
        getActiveUniform : () => null,
        getActiveAttrib : () => null,
        getUniformLocation : () => null,
        getAttribLocation : () => 0,
        vertexAttribPointer : () => {},
        enableVertexAttribArray : () => {},
        useProgram : () => {
            calls.useProgram++;
        },
        drawElements : () => {
            calls.drawElements++;
        },
        readPixels : () => {
            calls.readPixels++;
        },
    };
    return gl;
}

function createFakeCanvas(glProvider) {
    const listeners = new Map();
    const ctx2d = {
        textAlign                : "left",
        textBaseline             : "middle",
        lineJoin                 : "miter",
        lineCap                  : "butt",
        lineWidth                : 1,
        miterLimit               : 10,
        font                     : "10px sans-serif",
        fillStyle                : "#000000",
        strokeStyle              : "#000000",
        globalAlpha              : 1,
        globalCompositeOperation : "source-over",
        imageSmoothingEnabled    : true,
        setTransform             : () => {},
        transform                : () => {},
        translate                : () => {},
        save                     : () => {},
        restore                  : () => {},
        clearRect                : () => {},
        fillRect                 : () => {},
        fillText                 : () => {},
        strokeText               : () => {},
        beginPath                : () => {},
        moveTo                   : () => {},
        lineTo                   : () => {},
        quadraticCurveTo         : () => {},
        bezierCurveTo            : () => {},
        rect                     : () => {},
        fill                     : () => {},
        stroke                   : () => {},
        clip                     : () => {},
        setLineDash              : () => {},
        measureText              : (text) => ({ width : text.length * 10 }),
    };

    const canvas = {
        width            : 100,
        height           : 100,
        listeners        : listeners,
        addEventListener : (type, fn) => {
            let list = listeners.get(type);
            if (!list) {
                list = [];
                listeners.set(type, list);
            }
            list.push(fn);
        },
        removeEventListener : (type, fn) => {
            const list = listeners.get(type);
            if (!list) {
                return;
            }
            const index = list.indexOf(fn);
            if (index >= 0) {
                list.splice(index, 1);
            }
        },
        dispatchEvent : (event) => {
            const list = listeners.get(event.type);
            if (!list) {
                return;
            }
            for (const fn of list.slice()) {
                fn(event);
            }
        },
        getListenerCount : (type) => listeners.get(type)?.length ?? 0,
        getContext       : (type) => {
            if (type === "2d") {
                return ctx2d;
            }
            if (type === "webgl" || type === "experimental-webgl") {
                return glProvider();
            }
            return null;
        },
    };
    return canvas;
}

async function loadEgretEnv() {
    const gl = createFakeGl();
    let getContextOverride = null;
    const canvases = [];
    const revokedUrls = [];
    const createdImages = [];
    let currentTime = 10000;
    const warnings = [];
    let blobUrlSeq = 1;

    class FakeDate {
        static now() {
            return currentTime;
        }
    }

    class FakeImage {
        constructor() {
            this.onload = null;
            this.onerror = null;
            this.crossOrigin = "";
            this.width = 64;
            this.height = 64;
            this._src = "";
            createdImages.push(this);
        }
        get src() {
            return this._src;
        }
        set src(value) {
            this._src = value;
        }
    }

    class FakeURL {
        static createObjectURL() {
            return "blob:fake-" + blobUrlSeq++;
        }
        static revokeObjectURL(url) {
            revokedUrls.push(url);
        }
    }

    const fakeConsole = {
        log   : () => {},
        info  : () => {},
        error : (...args) => {
            warnings.push(args);
        },
        warn : (...args) => {
            warnings.push(args);
        },
    };

    const noop = () => {};
    const context = vm.createContext({
        console        : fakeConsole,
        Date           : FakeDate,
        Image          : FakeImage,
        URL            : FakeURL,
        XMLHttpRequest : class FakeXMLHttpRequest {
            open() {}
            send() {}
            addEventListener() {}
            removeEventListener() {}
            setRequestHeader() {}
        },
        setTimeout : (fn) => {
            fn();
            return 1;
        },
        clearTimeout : noop,
        navigator    : { userAgent : "", language : "en-US" },
        DOMParser    : class DOMParser {},
        DOMRect      : class DOMRect {},
        document     : {
            createElement : (tag) => {
                if (tag === "canvas") {
                    const canvas = createFakeCanvas(() => (getContextOverride ? getContextOverride() : gl));
                    canvases.push(canvas);
                    return canvas;
                }
                return { setAttribute : noop, appendChild : noop, addEventListener : noop };
            },
        },
        performance : performance,
    });
    vm.runInContext("globalThis.window = globalThis;", context);

    const internalSource = [
        'export * as Egret_Egret from "./egret/Egret.ts";',
        'export * as Egret_Lifecycle from "./egret/Lifecycle.ts";',
        'export * as Egret_Sys from "./egret/Sys.ts";',
        'export * as Egret_Web from "./egret/Web.ts";',
    ].join("\n");

    const modules = new Map();
    function getModule(filename) {
        if (!modules.has(filename)) {
            const source = filename === fakeInternalPath ? internalSource : transpileTs(filename);
            modules.set(filename, new vm.SourceTextModule(source, {
                context    : context,
                identifier : filename,
            }));
        }
        return modules.get(filename);
    }

    async function resolve(specifier, parent) {
        let filename = path.resolve(path.dirname(parent.identifier), specifier);
        if (filename.endsWith(".js") && !filename.endsWith("internalBoard.js")) {
            filename = filename.slice(0, -3) + ".ts";
        }
        return getModule(filename);
    }

    const root = getModule(fakeInternalPath);
    await root.link(resolve);
    await root.evaluate();

    return {
        Egret         : root.namespace.Egret_Egret,
        Sys           : root.namespace.Egret_Sys,
        Web           : root.namespace.Egret_Web,
        gl            : gl,
        canvases      : canvases,
        revokedUrls   : revokedUrls,
        createdImages : createdImages,
        warnings      : warnings,
        setNow        : (value) => {
            currentTime = value;
        },
        advanceTime : (ms) => {
            currentTime += ms;
        },
        setGetContextOverride : (fn) => {
            getContextOverride = fn;
        },
    };
}

function createLostEvent() {
    let prevented = 0;
    return {
        type           : "webglcontextlost",
        preventDefault : () => {
            prevented++;
        },
        get preventedCount() {
            return prevented;
        },
    };
}

test("handleContextLost prevents default, is idempotent, and clears pending GL state", async () => {
    const { Web } = await loadEgretEnv();
    const ctx = Web.WebGLRenderContext.getInstance(200, 150);

    let lostCount = 0;
    const unsubscribe = ctx.addContextLifecycleListener({
        onContextLost : () => {
            lostCount++;
        },
    });

    ctx.drawCmdManager.pushDrawRect();
    ctx.vao.vertexIndex = 4;
    ctx.vao.indexIndex = 6;
    ctx.activatedBuffer = {};
    ctx.currentProgram = {};

    const firstEvent = createLostEvent();
    ctx.handleContextLost(firstEvent);

    assert.equal(firstEvent.preventedCount, 1);
    assert.equal(ctx.contextLost, true);
    assert.equal(ctx.drawCmdManager.drawDataLen, 0);
    assert.equal(ctx.vao.vertexIndex, 0);
    assert.equal(ctx.vao.indexIndex, 0);
    assert.equal(ctx.activatedBuffer, null);
    assert.equal(ctx.currentProgram, undefined);
    assert.equal(lostCount, 1);

    // Repeat lost event still calls preventDefault() without double-notifying listeners.
    const secondEvent = createLostEvent();
    ctx.handleContextLost(secondEvent);
    assert.equal(secondEvent.preventedCount, 1);
    assert.equal(lostCount, 1);

    unsubscribe();
    unsubscribe();
    ctx.destroy();
});

test("initWebGL and handleContextRestored do not duplicate listeners and destroy removes them", async () => {
    const { Egret, Web } = await loadEgretEnv();
    const ctx = Web.WebGLRenderContext.getInstance(128, 128);
    const surface = ctx.surface;

    assert.equal(surface.getListenerCount("webglcontextlost"), 1);
    assert.equal(surface.getListenerCount("webglcontextrestored"), 1);
    assert.equal(typeof Egret.WebGLUtils.isTextureContextActive, "function");

    ctx.initWebGL();
    ctx.initWebGL();
    ctx.handleContextLost(createLostEvent());
    ctx.handleContextRestored({ type : "webglcontextrestored" });

    assert.equal(surface.getListenerCount("webglcontextlost"), 1);
    assert.equal(surface.getListenerCount("webglcontextrestored"), 1);

    ctx.destroy();
    assert.equal(surface.getListenerCount("webglcontextlost"), 0);
    assert.equal(surface.getListenerCount("webglcontextrestored"), 0);
    assert.equal(Egret.WebGLUtils.isTextureContextActive, null);
    assert.equal(Web.WebGLRenderContext.instance, undefined);
});

test("handleContextRestored increments glID on reused gl reference and resets shared GPU objects and bufferStack", async () => {
    const { Sys, Web } = await loadEgretEnv();
    const rootBuffer = new Web.WebGLRenderBuffer(200, 100, true);
    const ctx = rootBuffer.context;
    const offscreenBuffer = new Web.WebGLRenderBuffer(64, 64, false);
    ctx.pushBuffer(offscreenBuffer);

    const oldGl = ctx.context;
    const oldGlID = ctx.glID;
    const oldVertexBuffer = ctx.vertexBuffer;
    const oldIndexBuffer = ctx.indexBuffer;
    const oldDefaultEmptyTex = ctx.defaultEmptyTexture;
    const oldOffscreenTex = offscreenBuffer.rootRenderTarget.texture;
    const oldOffscreenFb = offscreenBuffer.rootRenderTarget.frameBuffer;

    // Populate shared caches and pools before context loss.
    Web.EgretWebGLProgram.programCache.texture = { id : "stale-program" };
    Web.WebGLRenderBuffer.release(new Web.WebGLRenderBuffer(32, 32, false));
    const renderer = new Web.WebGLRenderer();
    Web.WebGLRenderer.rendererBufferPool.push(new Web.WebGLRenderBuffer(32, 32, false));
    renderer.hitTestTexture = { id : "stale-hit-test", glID : oldGlID };
    Web.TextAtlasRender.__textAtlasRender__ = new Web.TextAtlasRender(ctx, 512, 1);
    Web.TextAtlasRender.__textAtlasRender__.textBlockMap[1] = {};
    Web.TextAtlasRender.__textAtlasRender__.textAtlasTextureCache.push({ id : "stale-atlas" });

    assert.equal(rootBuffer.rootRenderTarget.frameBuffer, null);
    assert.ok(oldOffscreenFb);

    let restoredCount = 0;
    ctx.addContextLifecycleListener({
        onContextRestored : () => {
            restoredCount++;
        },
    });

    ctx.handleContextLost(createLostEvent());
    oldGl.resetCalls();
    ctx.handleContextRestored({ type : "webglcontextrestored" });

    assert.equal(restoredCount, 1);
    assert.equal(ctx.contextLost, false);
    assert.equal(ctx.context, oldGl);
    assert.equal(ctx.glID, oldGlID + 1);
    assert.notEqual(ctx.vertexBuffer, oldVertexBuffer);
    assert.notEqual(ctx.indexBuffer, oldIndexBuffer);
    assert.equal(Object.keys(Web.EgretWebGLProgram.programCache).length, 0);
    assert.equal(ctx._defaultEmptyTexture, null);
    assert.equal(Web.WebGLRenderBuffer.bufferPool.length, 0);
    assert.equal(Web.WebGLRenderer.rendererBufferPool.length, 0);
    assert.equal(renderer.hitTestTexture, null);
    assert.equal(Web.TextAtlasRender.__textAtlasRender__, null);
    assert.equal(Sys.RenderHelper.$requestRenderingFlag, true);

    // Root target must remain a backbuffer target without an FBO.
    assert.equal(rootBuffer.rootRenderTarget.glID, ctx.glID);
    assert.equal(rootBuffer.rootRenderTarget.frameBuffer, null);

    // Offscreen target on $bufferStack must rebuild its FBO without deleting stale handles.
    assert.equal(offscreenBuffer.rootRenderTarget.glID, ctx.glID);
    assert.ok(offscreenBuffer.rootRenderTarget.frameBuffer);
    assert.notEqual(offscreenBuffer.rootRenderTarget.frameBuffer, oldOffscreenFb);
    assert.notEqual(offscreenBuffer.rootRenderTarget.texture, oldOffscreenTex);
    assert.equal(offscreenBuffer.rootRenderTarget.$needsContentRedraw, true);
    assert.equal(oldGl.calls.deleteTexture.length, 0);
    assert.equal(oldGl.calls.deleteFramebuffer.length, 0);

    // Accessing defaultEmptyTexture after restore creates a fresh texture with the new glID.
    const newDefaultEmptyTex = ctx.defaultEmptyTexture;
    assert.notEqual(newDefaultEmptyTex, oldDefaultEmptyTex);
    assert.equal(newDefaultEmptyTex.glID, ctx.glID);
    ctx.destroy();
});

test("deleteWebGLTexture and WebGLRenderTarget.dispose skip GL deletion for lost or stale handles", async () => {
    const { Egret, Web } = await loadEgretEnv();
    const ctx = Web.WebGLRenderContext.getInstance(128, 128);
    const gl = ctx.context;

    const validTex = ctx.createTexture({ width : 16, height : 16 });
    const target = new Web.WebGLRenderTarget(gl, 32, 32);
    target.initFrameBuffer(ctx);
    const staleTarget = new Web.WebGLRenderTarget(gl, 32, 32);
    staleTarget.initFrameBuffer(ctx);
    const staleTex = ctx.createTexture({ width : 16, height : 16 });

    // During contextLost, deletion calls must be skipped.
    ctx.handleContextLost(createLostEvent());
    gl.setLost(true);
    Egret.WebGLUtils.deleteWebGLTexture(validTex);
    target.dispose();
    assert.equal(gl.calls.deleteTexture.length, 0);
    assert.equal(gl.calls.deleteFramebuffer.length, 0);
    assert.equal(target.texture, null);
    assert.equal(target.frameBuffer, null);

    // After restore, stale glID handles still skip GL deletion, while new handles delete normally.
    gl.setLost(false);
    ctx.handleContextRestored({ type : "webglcontextrestored" });
    gl.resetCalls();

    Egret.WebGLUtils.deleteWebGLTexture(staleTex);
    staleTarget.dispose();
    assert.equal(gl.calls.deleteTexture.length, 0);
    assert.equal(gl.calls.deleteFramebuffer.length, 0);
    assert.equal(staleTarget.texture, null);
    assert.equal(staleTarget.frameBuffer, null);

    const activeTex = ctx.createTexture({ width : 16, height : 16 });
    Egret.WebGLUtils.deleteWebGLTexture(activeTex);
    assert.deepEqual(gl.calls.deleteTexture, [activeTex]);
    ctx.destroy();
});

test("WebImageLoader preserves original URL on blob path and BitmapData.$dispose clears $sourceUrl", async () => {
    const { Egret, Web, revokedUrls, createdImages } = await loadEgretEnv();
    Web.Html5Capatibility._canUseBlob = true;

    const loader = new Web.WebImageLoader();
    loader.load("assets/board/unit_res02.png");
    loader.request = { response : {} };
    loader.onBlobLoaded({});

    const image = createdImages[createdImages.length - 1];
    assert.ok(image.src.startsWith("blob:fake-"));

    loader.onImageComplete({ target : image });
    assert.equal(revokedUrls.length, 1);
    assert.ok(loader.data);
    assert.equal(loader.data.$sourceUrl, "assets/board/unit_res02.png");
    assert.equal(loader.data.$isDisposed, false);

    // Direct loadImage with non-blob URL also stores $sourceUrl.
    const directLoader = new Web.WebImageLoader();
    directLoader.loadImage("https://cdn.example.com/tile.png");
    const directImage = createdImages[createdImages.length - 1];
    directLoader.onImageComplete({ target : directImage });
    assert.equal(directLoader.data.$sourceUrl, "https://cdn.example.com/tile.png");

    // BitmapData.create stores data URL.
    const createdBitmap = Egret.BitmapData.create("base64", "iVBORw0KGgo=");
    assert.ok(createdBitmap.$sourceUrl.startsWith("data:image/png;base64,"));

    // $dispose clears $sourceUrl and sets $isDisposed.
    loader.data.$dispose();
    assert.equal(loader.data.$isDisposed, true);
    assert.equal(loader.data.$sourceUrl, null);
});

test("drawImage and drawMesh trigger single-flight $sourceUrl reload and drop disposed results", async () => {
    const { Egret, Sys, Web } = await loadEgretEnv();
    const rootBuffer = new Web.WebGLRenderBuffer(200, 100, true);
    const ctx = rootBuffer.context;

    const bitmapData = new Egret.BitmapData({ width : 32, height : 32, src : "initial" });
    bitmapData.$sourceUrl = "assets/tile.png";
    // Initial upload clears source ($deleteSource = true) while preserving $sourceUrl.
    const initialTex = ctx.getWebGLTexture(bitmapData);
    assert.ok(initialTex);
    assert.equal(bitmapData.source, null);
    assert.equal(bitmapData.$sourceUrl, "assets/tile.png");

    // Simulate context loss + restore (invalidating initialTex).
    ctx.handleContextLost(createLostEvent());
    ctx.handleContextRestored({ type : "webglcontextrestored" });
    Sys.RenderHelper.$requestRenderingFlag = false;

    let loadCalls = 0;
    let resolveLoad = null;
    ctx.setBitmapSourceLoaderForTest((url) => {
        assert.equal(url, "assets/tile.png");
        loadCalls++;
        return new Promise((resolve) => {
            resolveLoad = resolve;
        });
    });

    let reloadedCount = 0;
    ctx.addContextLifecycleListener({
        onTextureReloaded : () => {
            reloadedCount++;
        },
    });

    // Multi-frame drawImage + drawMesh must deduplicate into a single reload request.
    ctx.drawImage(bitmapData, 0, 0, 32, 32, 0, 0, 32, 32, 32, 32);
    ctx.drawMesh(bitmapData, 0, 0, 32, 32, 0, 0, 32, 32, 32, 32, [0, 0, 1, 0, 1, 1], [0, 0, 10, 0, 10, 10], [0, 1, 2], {
        x : 0, y : 0, width : 10, height : 10, 
    });
    ctx.drawImage(bitmapData, 0, 0, 32, 32, 0, 0, 32, 32, 32, 32);
    assert.equal(loadCalls, 1);
    assert.equal(bitmapData.webGLTexture, null);

    // Resolve reload and verify source backfill + redraw flag + callback + upload on next draw.
    resolveLoad({ width : 32, height : 32, src : "assets/tile.png" });
    for (let i = 0; i < 4; i++) {
        await Promise.resolve();
    }

    assert.equal(reloadedCount, 1);
    assert.equal(Sys.RenderHelper.$requestRenderingFlag, true);
    assert.ok(bitmapData.source);

    const restoredTex = ctx.getWebGLTexture(bitmapData);
    assert.ok(restoredTex);
    assert.equal(restoredTex.glID, ctx.glID);
    assert.equal(bitmapData.source, null);
    assert.equal(bitmapData.$sourceUrl, "assets/tile.png");

    // Disposed BitmapData drops late reload completion without notifying.
    const disposedBitmap = Object.create(bitmapData);
    disposedBitmap.$sourceUrl = "assets/disposed.png";
    disposedBitmap.$isDisposed = false;
    disposedBitmap.source = null;
    disposedBitmap.webGLTexture = null;
    let resolveDisposed = null;
    ctx.setBitmapSourceLoaderForTest(() => new Promise((resolve) => {
        resolveDisposed = resolve;
    }));
    ctx.drawImage(disposedBitmap, 0, 0, 16, 16, 0, 0, 16, 16, 16, 16);
    disposedBitmap.$isDisposed = true;
    disposedBitmap.$sourceUrl = null;
    const lateSource = { width : 16, height : 16, src : "assets/disposed.png" };
    resolveDisposed(lateSource);
    for (let i = 0; i < 4; i++) {
        await Promise.resolve();
    }
    assert.equal(reloadedCount, 1);
    assert.equal(lateSource.src, "");
    assert.equal(disposedBitmap.source, null);
    ctx.destroy();
});

test("texture reload applies exponential backoff (1s -> 2s -> 4s, max 3 retries) and resets on unlock", async () => {
    const { Egret, Web, setNow, advanceTime } = await loadEgretEnv();
    const rootBuffer = new Web.WebGLRenderBuffer(200, 100, true);
    const ctx = rootBuffer.context;

    setNow(1000);
    let attempts = 0;
    ctx.setBitmapSourceLoaderForTest(() => {
        attempts++;
        return Promise.reject(new Error("network down " + attempts));
    });

    const bitmapData = new Egret.BitmapData(null);
    bitmapData.$sourceUrl = "assets/retry.png";

    const flushPromises = async () => {
        for (let i = 0; i < 4; i++) {
            await Promise.resolve();
        }
    };

    // Attempt 1 (initial) fails -> wait 1000ms.
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 1);

    advanceTime(999);
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 1);

    // Retry 1 at +1000ms fails -> wait 2000ms.
    advanceTime(1);
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 2);

    advanceTime(1999);
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 2);

    // Retry 2 at +2000ms fails -> wait 4000ms.
    advanceTime(1);
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 3);

    advanceTime(3999);
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 3);

    // Retry 3 at +4000ms fails -> exhausted, no more automatic retries.
    advanceTime(1);
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 4);

    advanceTime(60000);
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 4);

    // resetTextureReloadFailures unlocks reloading.
    ctx.resetTextureReloadFailures();
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 5);

    // handleContextRestored also resets failure state.
    ctx.handleContextLost(createLostEvent());
    ctx.handleContextRestored({ type : "webglcontextrestored" });
    ctx.getWebGLTexture(bitmapData);
    await flushPromises();
    assert.equal(attempts, 6);
    ctx.destroy();
});

test("TextNode, GraphicsNode, hitTestTexture, and cacheAsBitmap DisplayList lazily heal after glID change", async () => {
    const { Egret, Sys, Web } = await loadEgretEnv();
    Egret.Capabilities.renderMode = "webgl";
    Sys.DisplayList.$setCanvasScale(1, 1);

    const rootBuffer = new Web.WebGLRenderBuffer(200, 100, true);
    const ctx = rootBuffer.context;
    const gl = ctx.context;
    const renderer = new Web.WebGLRenderer();

    // Seed TextNode, GraphicsNode, and hitTestTexture on the initial glID.
    const textNode = new Sys.TextNode();
    textNode.x = 0;
    textNode.y = 0;
    textNode.width = 40;
    textNode.height = 20;
    textNode.drawText(0, 10, "Hi", {});
    renderer.renderText(textNode, rootBuffer);
    const oldTextTex = textNode.$texture;
    assert.equal(oldTextTex.glID, ctx.glID);
    assert.equal(textNode.dirtyRender, false);

    const gfxNode = new Sys.GraphicsNode();
    gfxNode.x = 0;
    gfxNode.y = 0;
    gfxNode.width = 20;
    gfxNode.height = 20;
    gfxNode.beginFill(0xff0000, 1).drawRect(0, 0, 20, 20);
    renderer.renderGraphics(gfxNode, rootBuffer);
    const oldGfxTex = gfxNode.$texture;
    assert.equal(oldGfxTex.glID, ctx.glID);
    assert.equal(gfxNode.dirtyRender, false);

    renderer.renderGraphics(gfxNode, rootBuffer, true);
    const oldHitTestTex = renderer.hitTestTexture;
    assert.equal(oldHitTestTex.glID, ctx.glID);

    // Seed a cacheAsBitmap DisplayList with an offscreen WebGLRenderBuffer.
    const cachedObj = new Egret.DisplayObject();
    const displayList = new Sys.DisplayList(cachedObj);
    const cachedBuffer = new Web.WebGLRenderBuffer(64, 64, false);
    const oldCachedTargetFb = cachedBuffer.rootRenderTarget.frameBuffer;
    const oldCachedTargetTex = cachedBuffer.rootRenderTarget.texture;
    displayList.renderBuffer = cachedBuffer;
    displayList.$canvasScaleX = 1;
    displayList.$canvasScaleY = 1;
    cachedObj.$displayList = displayList;
    cachedObj.$cacheDirty = false;
    cachedObj.$renderDirty = false;
    let drawToSurfaceCount = 0;
    displayList.drawToSurface = () => {
        drawToSurfaceCount++;
        return 1;
    };

    // Lose and restore context (reusing the same gl reference).
    ctx.handleContextLost(createLostEvent());
    gl.resetCalls();
    ctx.handleContextRestored({ type : "webglcontextrestored" });

    // TextNode re-rasterizes and creates a texture stamped with the new glID.
    renderer.renderText(textNode, rootBuffer);
    assert.ok(textNode.$texture);
    assert.notEqual(textNode.$texture, oldTextTex);
    assert.equal(textNode.$texture.glID, ctx.glID);
    assert.equal(textNode.dirtyRender, false);

    // GraphicsNode re-rasterizes for both normal render and hitTest.
    renderer.renderGraphics(gfxNode, rootBuffer);
    assert.ok(gfxNode.$texture);
    assert.notEqual(gfxNode.$texture, oldGfxTex);
    assert.equal(gfxNode.$texture.glID, ctx.glID);
    assert.equal(gfxNode.dirtyRender, false);

    renderer.renderGraphics(gfxNode, rootBuffer, true);
    assert.ok(renderer.hitTestTexture);
    assert.notEqual(renderer.hitTestTexture, oldHitTestTex);
    assert.equal(renderer.hitTestTexture.glID, ctx.glID);

    // cacheAsBitmap DisplayList rebuilds its FBO and triggers drawToSurface().
    renderer.drawDisplayObject(cachedObj, rootBuffer, 0, 0, false);
    assert.equal(drawToSurfaceCount, 1);
    assert.equal(cachedBuffer.rootRenderTarget.glID, ctx.glID);
    assert.ok(cachedBuffer.rootRenderTarget.frameBuffer);
    assert.notEqual(cachedBuffer.rootRenderTarget.frameBuffer, oldCachedTargetFb);
    assert.notEqual(cachedBuffer.rootRenderTarget.texture, oldCachedTargetTex);
    assert.equal(cachedBuffer.rootRenderTarget.$needsContentRedraw, false);

    // No dead GPU handles were passed to delete*.
    assert.equal(gl.calls.deleteTexture.length, 0);
    assert.equal(gl.calls.deleteFramebuffer.length, 0);
    ctx.destroy();
});

test("contextLost short-circuits render/buffer commands and reports restore failures", async () => {
    const { Egret, Web, setGetContextOverride } = await loadEgretEnv();
    const rootBuffer = new Web.WebGLRenderBuffer(200, 100, true);
    const ctx = rootBuffer.context;
    const gl = ctx.context;
    const renderer = new Web.WebGLRenderer();

    ctx.handleContextLost(createLostEvent());
    gl.resetCalls();

    const drawCalls = renderer.render(new Egret.DisplayObject(), rootBuffer, new Egret.Matrix());
    assert.equal(drawCalls, 0);
    assert.equal(renderer.nestLevel, 0);
    assert.equal(ctx.drawCmdManager.drawDataLen, 0);
    assert.equal(gl.calls.drawElements, 0);
    assert.equal(gl.calls.bufferData, 0);

    rootBuffer.resize(320, 240);
    assert.equal(rootBuffer.width, 320);
    assert.equal(rootBuffer.height, 240);
    assert.equal(ctx.surface.width, 320);
    assert.equal(ctx.surface.height, 240);
    assert.equal(ctx.drawCmdManager.drawDataLen, 0);
    assert.equal(gl.calls.viewport.length, 0);

    rootBuffer.clear();
    assert.equal(ctx.drawCmdManager.drawDataLen, 0);

    const failedEvents = [];
    ctx.addContextLifecycleListener({
        onContextRestoreFailed : (error) => {
            failedEvents.push(error);
        },
    });

    // Case 1: getContext returns null (Egret_Sys.getContextWebGL throws #1021).
    setGetContextOverride(() => null);
    ctx.handleContextRestored({ type : "webglcontextrestored" });
    assert.equal(ctx.contextLost, true);
    assert.equal(failedEvents.length, 1);

    // Case 2: getContext throws directly.
    setGetContextOverride(() => {
        throw new Error("gpu crashed");
    });
    ctx.handleContextRestored({ type : "webglcontextrestored" });
    assert.equal(ctx.contextLost, true);
    assert.equal(failedEvents.length, 2);

    // Case 3: getContext returns a context whose isContextLost() is still true.
    gl.setLost(true);
    setGetContextOverride(() => gl);
    ctx.handleContextRestored({ type : "webglcontextrestored" });
    assert.equal(ctx.contextLost, true);
    assert.equal(failedEvents.length, 3);

    // Recover cleanly once gl is healthy again.
    gl.setLost(false);
    ctx.handleContextRestored({ type : "webglcontextrestored" });
    assert.equal(ctx.contextLost, false);
    assert.equal(failedEvents.length, 3);
    ctx.destroy();
});

test("post-restore first frame executes full $drawWebGL with ELEMENT_ARRAY_BUFFER and survives consecutive 2nd loss/restore via DOM events", async () => {
    const { Egret, Web } = await loadEgretEnv();
    const rootBuffer = new Web.WebGLRenderBuffer(200, 100, true);
    const ctx = rootBuffer.context;
    const gl = ctx.context;
    const initialGlID = ctx.glID;

    // Initial frame binds indices, activates rootBuffer, and caches the texture program.
    const initialBitmap = new Egret.BitmapData({ width : 16, height : 16, src : "init" });
    ctx.drawImage(initialBitmap, 0, 0, 16, 16, 0, 0, 16, 16, 16, 16);
    ctx.$drawWebGL();
    assert.equal(ctx.activatedBuffer, rootBuffer);
    assert.equal(ctx.bindIndices, true);
    const initialProgram = Web.EgretWebGLProgram.programCache.texture;
    assert.ok(initialProgram);

    // Cycle 1 via real DOM events on ctx.surface.
    const lostEvent1 = createLostEvent();
    ctx.surface.dispatchEvent(lostEvent1);
    assert.equal(lostEvent1.preventedCount, 1);
    assert.equal(ctx.contextLost, true);

    gl.resetCalls();
    rootBuffer.$drawCalls = 0;
    ctx.surface.dispatchEvent({ type : "webglcontextrestored" });
    assert.equal(ctx.contextLost, false);
    assert.equal(ctx.glID, initialGlID + 1);
    assert.equal(ctx.activatedBuffer, null);
    assert.equal(ctx.bindIndices, false);

    // Immediately clear + draw + flush WITHOUT pushing a different buffer first.
    rootBuffer.clear();
    const cycle1Bitmap = new Egret.BitmapData({ width : 16, height : 16, src : "cycle1" });
    ctx.drawImage(cycle1Bitmap, 0, 0, 16, 16, 0, 0, 16, 16, 16, 16);
    ctx.$drawWebGL();

    assert.equal(ctx.bindIndices, true);
    assert.equal(ctx.activatedBuffer, rootBuffer);
    assert.equal(
        gl.calls.bufferDataTargets.some(([target]) => target === gl.ELEMENT_ARRAY_BUFFER),
        true,
    );
    assert.ok(gl.calls.clear >= 1);
    assert.ok(gl.calls.drawElements >= 1);
    assert.ok(rootBuffer.$drawCalls >= 1);
    assert.ok(gl.calls.useProgram >= 1);
    const cycle1Program = Web.EgretWebGLProgram.programCache.texture;
    assert.ok(cycle1Program);
    assert.notEqual(cycle1Program, initialProgram);
    const cycle1Tex = cycle1Bitmap.webGLTexture;
    assert.equal(cycle1Tex.glID, initialGlID + 1);

    // Cycle 2 consecutive loss/restore via DOM events.
    const lostEvent2 = createLostEvent();
    ctx.surface.dispatchEvent(lostEvent2);
    assert.equal(lostEvent2.preventedCount, 1);
    gl.resetCalls();
    rootBuffer.$drawCalls = 0;
    ctx.surface.dispatchEvent({ type : "webglcontextrestored" });

    assert.equal(ctx.glID, initialGlID + 2);
    assert.equal(ctx.surface.getListenerCount("webglcontextlost"), 1);
    assert.equal(ctx.surface.getListenerCount("webglcontextrestored"), 1);
    assert.equal(ctx.isTextureValid(cycle1Tex), false);
    Egret.WebGLUtils.deleteWebGLTexture(cycle1Tex);
    assert.equal(gl.calls.deleteTexture.length, 0);

    rootBuffer.clear();
    const cycle2Bitmap = new Egret.BitmapData({ width : 16, height : 16, src : "cycle2" });
    ctx.drawImage(cycle2Bitmap, 0, 0, 16, 16, 0, 0, 16, 16, 16, 16);
    ctx.$drawWebGL();
    assert.equal(ctx.bindIndices, true);
    assert.equal(ctx.activatedBuffer, rootBuffer);
    assert.ok(gl.calls.drawElements >= 1);
    assert.ok(rootBuffer.$drawCalls >= 1);
    ctx.destroy();
});

test("$sourceUrl reload invalidates cacheAsBitmap ancestors, runs default Image loader, drops mid-flight destroy, resets backoff on success, and handles WebImageLoader URL edge cases", async () => {
    const { Egret, Web, createdImages, setNow, advanceTime } = await loadEgretEnv();
    const rootBuffer = new Web.WebGLRenderBuffer(200, 100, true);
    const ctx = rootBuffer.context;

    const flushPromises = async () => {
        for (let i = 0; i < 6; i++) {
            await Promise.resolve();
        }
    };

    // 1. Async reload invalidates parent cacheAsBitmap flag and child bitmap $renderDirty.
    const parent = new Egret.DisplayObjectContainer();
    const bitmapData = new Egret.BitmapData({ width : 32, height : 32, src : "init" });
    bitmapData.$sourceUrl = "assets/cached-child.png";
    const bitmap = new Egret.Bitmap();
    parent.addChild(bitmap);
    Egret.BitmapData.$addDisplayObject(bitmap, bitmapData);
    ctx.getWebGLTexture(bitmapData);
    parent.$cacheDirty = false;
    bitmap.$renderDirty = false;

    ctx.handleContextLost(createLostEvent());
    ctx.handleContextRestored({ type : "webglcontextrestored" });

    let resolveReload = null;
    ctx.setBitmapSourceLoaderForTest(() => new Promise((resolve) => {
        resolveReload = resolve;
    }));
    ctx.drawImage(bitmapData, 0, 0, 32, 32, 0, 0, 32, 32, 32, 32);
    resolveReload({ width : 32, height : 32, src : "assets/cached-child.png" });
    await flushPromises();
    assert.equal(bitmap.$renderDirty, true);
    assert.equal(parent.$cacheDirty, true);

    // 2. Default _loadBitmapSource (new Image()) with crossOrigin onload & onerror backoff.
    ctx.setBitmapSourceLoaderForTest(null);
    Web.WebImageLoader.crossOrigin = "anonymous";
    let reloadedCount = 0;
    ctx.addContextLifecycleListener({
        onTextureReloaded : () => {
            reloadedCount++;
        },
    });
    const defaultLoaderBitmap = new Egret.BitmapData(null);
    defaultLoaderBitmap.$sourceUrl = "assets/default-image.png";
    const imgCountBefore = createdImages.length;
    ctx.getWebGLTexture(defaultLoaderBitmap);
    assert.equal(createdImages.length, imgCountBefore + 1);
    const loadedImg = createdImages[createdImages.length - 1];
    assert.equal(loadedImg.crossOrigin, "anonymous");
    assert.equal(loadedImg.src, "assets/default-image.png");
    loadedImg.onload();
    await flushPromises();
    assert.equal(defaultLoaderBitmap.source, loadedImg);
    assert.equal(reloadedCount, 1);

    setNow(5000);
    const failingBitmap = new Egret.BitmapData(null);
    failingBitmap.$sourceUrl = "assets/missing-image.png";
    ctx.getWebGLTexture(failingBitmap);
    const failingImg1 = createdImages[createdImages.length - 1];
    failingImg1.onerror(new Error("404"));
    await flushPromises();
    const countAfterFail1 = createdImages.length;
    advanceTime(999);
    ctx.getWebGLTexture(failingBitmap);
    assert.equal(createdImages.length, countAfterFail1);
    advanceTime(1);
    ctx.getWebGLTexture(failingBitmap);
    assert.equal(createdImages.length, countAfterFail1 + 1);
    createdImages[createdImages.length - 1].onerror(new Error("404 again"));
    await flushPromises();

    // 3. Backoff resets after a successful reload (next failure waits 1000ms, not 2000ms).
    setNow(10000);
    let mode = "fail";
    let loaderCalls = 0;
    ctx.setBitmapSourceLoaderForTest(() => {
        loaderCalls++;
        return mode === "fail"
            ? Promise.reject(new Error("transient"))
            : Promise.resolve({ width : 16, height : 16, src : "assets/recovered.png" });
    });
    const resetBackoffBitmap = new Egret.BitmapData(null);
    resetBackoffBitmap.$sourceUrl = "assets/recovered.png";
    // Fail #1 -> wait 1000ms.
    ctx.getWebGLTexture(resetBackoffBitmap);
    await flushPromises();
    assert.equal(loaderCalls, 1);
    // Retry at +1000ms succeeds -> clears failure state.
    mode = "ok";
    advanceTime(1000);
    ctx.getWebGLTexture(resetBackoffBitmap);
    await flushPromises();
    assert.equal(loaderCalls, 2);
    assert.ok(resetBackoffBitmap.source);
    // Clear source again and fail -> must wait 1000ms (fresh cycle), not 2000ms.
    resetBackoffBitmap.source = null;
    resetBackoffBitmap.webGLTexture = null;
    mode = "fail";
    ctx.getWebGLTexture(resetBackoffBitmap);
    await flushPromises();
    assert.equal(loaderCalls, 3);
    advanceTime(999);
    ctx.getWebGLTexture(resetBackoffBitmap);
    await flushPromises();
    assert.equal(loaderCalls, 3);
    advanceTime(1);
    ctx.getWebGLTexture(resetBackoffBitmap);
    await flushPromises();
    assert.equal(loaderCalls, 4);

    // 4. WebImageLoader non-blob and blob: URL edge cases.
    Web.Html5Capatibility._canUseBlob = false;
    const nonBlobLoader = new Web.WebImageLoader();
    nonBlobLoader.load("assets/relative-no-blob.png");
    const nonBlobImg = createdImages[createdImages.length - 1];
    nonBlobLoader.onImageComplete({ target : nonBlobImg });
    assert.equal(nonBlobLoader.data.$sourceUrl, "assets/relative-no-blob.png");

    const alreadyBlobLoader = new Web.WebImageLoader();
    alreadyBlobLoader.load("blob:already-revoked");
    const alreadyBlobImg = createdImages[createdImages.length - 1];
    alreadyBlobLoader.onImageComplete({ target : alreadyBlobImg });
    assert.equal(alreadyBlobLoader.data.$sourceUrl, null);

    // 5. ctx.destroy() mid-flight drops reload result and clears src.
    const destroyedBitmap = new Egret.BitmapData(null);
    destroyedBitmap.$sourceUrl = "assets/mid-flight.png";
    let resolveMidFlight = null;
    ctx.setBitmapSourceLoaderForTest(() => new Promise((resolve) => {
        resolveMidFlight = resolve;
    }));
    ctx.drawImage(destroyedBitmap, 0, 0, 16, 16, 0, 0, 16, 16, 16, 16);
    const reloadedBeforeDestroy = reloadedCount;
    ctx.destroy();
    const lateSource = { width : 16, height : 16, src : "assets/mid-flight.png" };
    resolveMidFlight(lateSource);
    await flushPromises();
    assert.equal(destroyedBitmap.source, null);
    assert.equal(lateSource.src, "");
    assert.equal(reloadedCount, reloadedBeforeDestroy);
});

test("WebGLRenderTarget, TextAtlasRender, compressed textures, deleteWebGLTexture fallback, createBuffer failure, lost short-circuits, and SystemTicker continuity", async () => {
    const { Egret, Sys, Web, setNow, advanceTime } = await loadEgretEnv();
    Egret.Capabilities.renderMode = "webgl";
    Sys.DisplayList.$setCanvasScale(1, 1);

    const rootBuffer = new Web.WebGLRenderBuffer(200, 100, true);
    const ctx = rootBuffer.context;
    const gl = ctx.context;
    gl.setExtension("WEBGL_compressed_texture_etc1", {
        name                      : "WEBGL_compressed_texture_etc1",
        COMPRESSED_RGB_ETC1_WEBGL : 0x8D64,
    });
    ctx.initWebGL();

    // Active creation guards stamp glID.
    const sysTex = Sys.createTexture(ctx, { width : 8, height : 8 });
    const sysRawTex = Sys._createTexture(ctx, 8, 8, null);
    const compTex = ctx.createCompressedTexture(new Uint8Array(8), 4, 4, 0, 0x8D64);
    assert.equal(sysTex.glID, ctx.glID);
    assert.equal(sysRawTex.glID, ctx.glID);
    assert.equal(compTex.glID, ctx.glID);
    assert.equal(gl.calls.compressedTexImage2D, 1);

    // Seed TextAtlasRender via ___renderText____.
    Sys.RenderHelper.canvasHitTestBuffer = new Web.CanvasRenderBuffer(3, 3);
    const renderer = new Web.WebGLRenderer();
    const atlasTextNode = new Sys.TextNode();
    atlasTextNode.x = 0;
    atlasTextNode.y = 0;
    atlasTextNode.width = 40;
    atlasTextNode.height = 20;
    atlasTextNode.drawText(0, 10, "A", {});
    renderer.___renderText____(atlasTextNode, rootBuffer);
    const oldAtlasTex = atlasTextNode[Web.WebGLRenderer.property_drawLabel][0].textBlocks[0].line.page.webGLTexture;
    assert.equal(oldAtlasTex.glID, ctx.glID);

    // Seed an offscreen WebGLRenderTarget with stencil.
    const target = new Web.WebGLRenderTarget(gl, 32, 32);
    target.initFrameBuffer(ctx);
    target.enabledStencil();
    const oldTargetFb = target.frameBuffer;
    const oldTargetTex = target.texture;

    // Enter contextLost and verify short-circuits + SystemTicker timer continuity.
    const beforeLostGlID = ctx.glID;
    ctx.handleContextLost(createLostEvent());
    gl.setLost(true);
    gl.resetCalls();

    assert.equal(Sys.createTexture(ctx, { width : 8, height : 8 }), undefined);
    assert.equal(Sys._createTexture(ctx, 8, 8, null), null);
    assert.equal(ctx.createCompressedTexture(new Uint8Array(8), 4, 4, 0, 0x8D64), undefined);
    assert.equal(ctx.defaultEmptyTexture, undefined);

    target.activate();
    target.resize(64, 64);
    target.clear(true);
    target.enabledStencil();
    assert.equal(gl.calls.bindFramebuffer.length, 0);
    assert.equal(gl.calls.createFramebuffer, 0);
    assert.equal(gl.calls.clear, 0);

    const pixels = rootBuffer.getPixels(0, 0, 2, 2);
    assert.equal(pixels.length, 16);
    assert.equal(pixels.every((v) => v === 0), true);
    assert.equal(gl.calls.readPixels, 0);

    const textNode = new Sys.TextNode();
    textNode.width = 40;
    textNode.height = 20;
    textNode.drawText(0, 10, "Lost", {});
    const gfxNode = new Sys.GraphicsNode();
    gfxNode.width = 20;
    gfxNode.height = 20;
    gfxNode.beginFill(0xff0000, 1).drawRect(0, 0, 20, 20);
    renderer.renderText(textNode, rootBuffer);
    renderer.renderGraphics(gfxNode, rootBuffer);
    renderer.drawNodeToBuffer(textNode, rootBuffer, new Egret.Matrix());
    assert.equal(renderer.drawDisplayToBuffer(new Egret.DisplayObject(), rootBuffer), 0);
    ctx.updateTexture(sysTex, { width : 8, height : 8 });
    ctx.$drawWebGL();
    assert.equal(gl.calls.createTexture, 0);
    assert.equal(gl.calls.texImage2D, 0);
    assert.equal(gl.calls.drawElements, 0);
    assert.equal(gl.calls.bufferData, 0);

    // SystemTicker timers continue firing during contextLost (Decision #3 invariant).
    const ticker = Sys.SystemTicker.instance;
    setNow(20000);
    ticker.isPaused = false;
    ticker.lastTimeStamp = Egret.getTimer();
    let timerFired = 0;
    Egret.setTimeout(() => {
        timerFired++;
    }, null, 100);
    advanceTime(50);
    ticker.update(true);
    assert.equal(timerFired, 0);
    advanceTime(60);
    ticker.update(true);
    assert.equal(timerFired, 1);

    // createBuffer() returning null during restore keeps contextLost = true and emits restoreFailed.
    gl.setLost(false);
    gl.setFailCreateBuffer(true);
    const failedEvents = [];
    ctx.addContextLifecycleListener({
        onContextRestoreFailed : (error) => {
            failedEvents.push(error);
        },
    });
    ctx.handleContextRestored({ type : "webglcontextrestored" });
    assert.equal(ctx.contextLost, true);
    assert.equal(failedEvents.length, 1);

    // Complete restoration and verify lazy self-healing for target, stencil, TextAtlasRender, and stale WebGLRenderTarget draws.
    gl.setFailCreateBuffer(false);
    gl.resetCalls();
    ctx.handleContextRestored({ type : "webglcontextrestored" });
    assert.equal(ctx.contextLost, false);
    assert.equal(ctx.glID, beforeLostGlID + 2);

    // Passing stale WebGLRenderTarget texture to drawImage / drawMesh / drawTexture pushes zero draw commands.
    ctx.drawCmdManager.clear();
    ctx.drawImage(target, 0, 0, 32, 32, 0, 0, 32, 32, 32, 32);
    ctx.drawMesh(target, 0, 0, 32, 32, 0, 0, 32, 32, 32, 32, [0, 0, 1, 0, 1, 1], [0, 0, 10, 0, 10, 10], [0, 1, 2], {
        x : 0, y : 0, width : 10, height : 10,
    });
    ctx.drawTexture(oldTargetTex, 0, 0, 32, 32, 0, 0, 32, 32, 32, 32);
    assert.equal(ctx.drawCmdManager.drawDataLen, 0);

    // WebGLRenderTarget lazily rebuilds FBO + stencil without deleting stale handles.
    target.activate();
    target.enabledStencil();
    assert.equal(target.glID, ctx.glID);
    assert.ok(target.frameBuffer);
    assert.notEqual(target.frameBuffer, oldTargetFb);
    assert.notEqual(target.texture, oldTargetTex);
    assert.ok(target.stencilBuffer);
    assert.equal(gl.calls.deleteTexture.length, 0);
    assert.equal(gl.calls.deleteFramebuffer.length, 0);

    // TextAtlasRender rebuilds page texture with new glID and re-uploads glyph pixels.
    renderer.___renderText____(atlasTextNode, rootBuffer);
    const newAtlasTex = atlasTextNode[Web.WebGLRenderer.property_drawLabel][0].textBlocks[0].line.page.webGLTexture;
    assert.ok(newAtlasTex);
    assert.notEqual(newAtlasTex, oldAtlasTex);
    assert.equal(newAtlasTex.glID, ctx.glID);
    assert.ok(gl.calls.texSubImage2D > 0);

    // deleteWebGLTexture fallback guard when isTextureContextActive is null and gl.isContextLost() is true.
    ctx.destroy();
    assert.equal(Egret.WebGLUtils.isTextureContextActive, null);
    gl.setLost(true);
    gl.resetCalls();
    Egret.WebGLUtils.deleteWebGLTexture({
        id                              : "lost-fallback-tex",
        [Egret.DefinitionHelper.glContext] : gl,
    });
    assert.equal(gl.calls.deleteTexture.length, 0);
});
