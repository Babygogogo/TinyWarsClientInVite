import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const fakeInternalPath = fileURLToPath(new URL("../src/internal.ts", import.meta.url));

function transpileTs(filename) {
    return ts.transpileModule(readFileSync(filename, "utf8"), {
        compilerOptions : {
            target               : ts.ScriptTarget.ES2023,
            module               : ts.ModuleKind.ESNext,
            verbatimModuleSyntax : true,
        },
    }).outputText;
}

function createCanvasTracker() {
    const canvases = [];

    function createCanvas() {
        const ctxCalls = [];
        const resizes = [];
        let _width = 0;
        let _height = 0;

        const record = (op) => (...args) => {
            ctxCalls.push({ op : op, args : args });
        };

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
            setTransform             : record("setTransform"),
            transform                : record("transform"),
            translate                : record("translate"),
            save                     : record("save"),
            restore                  : record("restore"),
            clearRect                : record("clearRect"),
            fillRect                 : record("fillRect"),
            fillText                 : record("fillText"),
            strokeText               : record("strokeText"),
            beginPath                : record("beginPath"),
            moveTo                   : record("moveTo"),
            lineTo                   : record("lineTo"),
            quadraticCurveTo         : record("quadraticCurveTo"),
            bezierCurveTo            : record("bezierCurveTo"),
            rect                     : record("rect"),
            fill                     : record("fill"),
            stroke                   : record("stroke"),
            clip                     : record("clip"),
            setLineDash              : record("setLineDash"),
            measureText              : (text) => ({ width : text.length * 10 }),
        };

        const canvas = {
            ctxCalls : ctxCalls,
            resizes  : resizes,
            get width() {
                return _width;
            },
            set width(v) {
                _width = v;
                resizes.push({ axis : "width", value : v });
            },
            get height() {
                return _height;
            },
            set height(v) {
                _height = v;
                resizes.push({ axis : "height", value : v });
            },
            getContext : (type) => (type === "2d" ? ctx2d : null),
        };
        canvases.push(canvas);
        return canvas;
    }

    return { canvases : canvases, createCanvas : createCanvas };
}

async function loadEgretEngine() {
    const tracker = createCanvasTracker();
    const noop = () => {};
    const context = vm.createContext({
        console   : console,
        URL       : URL,
        navigator : { userAgent : "", language : "en-US" },
        DOMParser : class DOMParser {},
        DOMRect   : class DOMRect {},
        document  : {
            createElement : (tag) => {
                if (tag === "canvas") {
                    return tracker.createCanvas();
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
        if (filename.endsWith(".js") && !filename.endsWith("internal.js")) {
            filename = filename.slice(0, -3) + ".ts";
        }
        return getModule(filename);
    }

    const root = getModule(fakeInternalPath);
    await root.link(resolve);
    await root.evaluate();

    return {
        Egret   : root.namespace.Egret_Egret,
        Sys     : root.namespace.Egret_Sys,
        Web     : root.namespace.Egret_Web,
        tracker : tracker,
    };
}

function createMockWebGLBuffer(Egret) {
    const glCalls = {
        createTexture      : [],
        updateTexture      : [],
        deleteTexture      : [],
        deleteFramebuffer  : [],
        deleteRenderbuffer : [],
        drawTexture        : [],
        getWebGLTexture    : [],
    };
    const bufferTransforms = [];
    let textureSeq = 1;

    const fakeGl = {
        TEXTURE_2D                     : 3553,
        RGBA                           : 6408,
        UNSIGNED_BYTE                  : 5121,
        UNPACK_PREMULTIPLY_ALPHA_WEBGL : 37441,
        deleteTexture                  : (tex) => {
            glCalls.deleteTexture.push(tex);
        },
        deleteFramebuffer : (fb) => {
            glCalls.deleteFramebuffer.push(fb);
        },
        deleteRenderbuffer : (rb) => {
            glCalls.deleteRenderbuffer.push(rb);
        },
    };

    const webglContext = {
        $maxTextureSize : 4096,
        context         : fakeGl,
        createTexture   : (surface) => {
            const tex = {
                id                                                      : textureSeq++,
                surfaceWidth                                            : surface.width,
                surfaceHeight                                           : surface.height,
                [Egret.DefinitionHelper.glContext]                      : fakeGl,
                [Egret.DefinitionHelper.UNPACK_PREMULTIPLY_ALPHA_WEBGL] : true,
            };
            glCalls.createTexture.push(tex);
            return tex;
        },
        updateTexture : (texture, surface) => {
            glCalls.updateTexture.push({ texture : texture, width : surface.width, height : surface.height });
        },
        getWebGLTexture : (surface) => {
            const tex = {
                id                                 : textureSeq++,
                surfaceWidth                       : surface.width,
                surfaceHeight                      : surface.height,
                [Egret.DefinitionHelper.glContext] : fakeGl,
            };
            glCalls.getWebGLTexture.push(tex);
            return tex;
        },
        drawTexture : (...args) => {
            glCalls.drawTexture.push(args);
        },
    };

    const buffer = {
        context   : webglContext,
        transform : (...args) => {
            bufferTransforms.push(args);
        },
    };

    return {
        buffer           : buffer,
        fakeGl           : fakeGl,
        glCalls          : glCalls,
        bufferTransforms : bufferTransforms,
    };
}

test("WebGLRenderer.renderText performs zero scratch-canvas 2D ops on idle frames", async () => {
    const { Egret, Sys, Web } = await loadEgretEngine();
    Egret.Capabilities.renderMode = "webgl";
    Sys.DisplayList.$setCanvasScale(1.5, 1.5);

    const renderer = new Web.WebGLRenderer();
    const { buffer, glCalls, bufferTransforms } = createMockWebGLBuffer(Egret);

    const node = new Sys.TextNode();
    node.x = -2;
    node.y = -2;
    node.width = 40;
    node.height = 20;
    node.drawText(0, 10, "Hello", {});

    renderer.renderText(node, buffer);
    const scratchCanvas = renderer.canvasRenderBuffer.surface;

    assert.equal(node.dirtyRender, false);
    assert.equal(glCalls.createTexture.length, 1);
    assert.equal(glCalls.updateTexture.length, 0);
    assert.equal(glCalls.drawTexture.length, 1);
    assert.deepEqual(bufferTransforms, [
        [1, 0, 0, 1, -2, -2],
        [1, 0, 0, 1, 2, 2],
    ]);

    const firstFrameSetTransforms = scratchCanvas.ctxCalls.filter((c) => c.op === "setTransform");
    const firstFrameFillTexts = scratchCanvas.ctxCalls.filter((c) => c.op === "fillText");
    assert.equal(firstFrameFillTexts.length, 1);
    assert.deepEqual(firstFrameSetTransforms, [
        { op : "setTransform", args : [1, 0, 0, 1, 0, 0] },
        { op : "setTransform", args : [1.5, 0, 0, 1.5, 3, 3] },
    ]);
    assert.equal(scratchCanvas.ctxCalls[scratchCanvas.ctxCalls.length - 1].op, "fillText");

    scratchCanvas.ctxCalls.length = 0;
    scratchCanvas.resizes.length = 0;
    bufferTransforms.length = 0;
    glCalls.drawTexture.length = 0;

    for (let i = 0; i < 100; i++) {
        renderer.renderText(node, buffer);
    }

    assert.equal(scratchCanvas.ctxCalls.length, 0);
    assert.equal(scratchCanvas.resizes.length, 0);
    assert.equal(glCalls.createTexture.length, 1);
    assert.equal(glCalls.updateTexture.length, 0);
    assert.equal(glCalls.drawTexture.length, 100);
    assert.equal(bufferTransforms.length, 200);

    const nodeOrigin = new Sys.TextNode();
    nodeOrigin.x = 0;
    nodeOrigin.y = 0;
    nodeOrigin.width = 50;
    nodeOrigin.height = 24;
    nodeOrigin.drawText(0, 12, "World", {});
    renderer.renderText(nodeOrigin, buffer);

    scratchCanvas.ctxCalls.length = 0;
    scratchCanvas.resizes.length = 0;
    for (let i = 0; i < 50; i++) {
        renderer.renderText(nodeOrigin, buffer);
    }
    assert.equal(scratchCanvas.ctxCalls.length, 0);
    assert.equal(scratchCanvas.resizes.length, 0);

    Sys.DisplayList.$setCanvasScale(2, 2);
    renderer.renderText(nodeOrigin, buffer);
    assert.equal(glCalls.updateTexture.length, 1);
    const postUpdateTransforms = scratchCanvas.ctxCalls.filter((c) => c.op === "setTransform");
    assert.deepEqual(postUpdateTransforms, [
        { op : "setTransform", args : [1, 0, 0, 1, 0, 0] },
        { op : "setTransform", args : [2, 0, 0, 2, 0, 0] },
    ]);
    assert.equal(scratchCanvas.ctxCalls[scratchCanvas.ctxCalls.length - 1].op, "fillText");
});

test("WebGLRenderer.renderGraphics performs zero scratch-canvas 2D ops on idle frames and applies scaled offset", async () => {
    const { Egret, Sys, Web } = await loadEgretEngine();
    Egret.Capabilities.renderMode = "webgl";
    Sys.DisplayList.$setCanvasScale(1.5, 1.5);

    const renderer = new Web.WebGLRenderer();
    const { buffer, glCalls, bufferTransforms } = createMockWebGLBuffer(Egret);

    const node = new Sys.GraphicsNode();
    node.x = -3;
    node.y = 4;
    node.width = 21;
    node.height = 15;
    const fillPath = node.beginFill(0xff0000, 1);
    fillPath.drawRect(-3, 4, 21, 15);

    renderer.renderGraphics(node, buffer);
    const scratchCanvas = renderer.canvasRenderBuffer.surface;

    assert.equal(node.dirtyRender, false);
    assert.equal(glCalls.createTexture.length, 1);
    assert.equal(glCalls.drawTexture.length, 1);
    assert.deepEqual(bufferTransforms, [
        [1, 0, 0, 1, -3, 4],
        [1, 0, 0, 1, 3, -4],
    ]);

    const firstFrameTranslates = scratchCanvas.ctxCalls.filter((c) => c.op === "translate");
    assert.equal(firstFrameTranslates.length, 0);

    const expectedScaleX = 1.5 * (Math.ceil(21 * 1.5) / (21 * 1.5));
    const expectedScaleY = 1.5 * (Math.ceil(15 * 1.5) / (15 * 1.5));
    const firstFrameSetTransforms = scratchCanvas.ctxCalls.filter((c) => c.op === "setTransform");
    assert.deepEqual(firstFrameSetTransforms, [
        { op : "setTransform", args : [1, 0, 0, 1, 0, 0] },
        { op : "setTransform", args : [expectedScaleX, 0, 0, expectedScaleY, 3 * expectedScaleX, -4 * expectedScaleY] },
    ]);

    scratchCanvas.ctxCalls.length = 0;
    scratchCanvas.resizes.length = 0;
    bufferTransforms.length = 0;
    glCalls.drawTexture.length = 0;

    for (let i = 0; i < 100; i++) {
        renderer.renderGraphics(node, buffer);
    }

    assert.equal(scratchCanvas.ctxCalls.length, 0);
    assert.equal(scratchCanvas.resizes.length, 0);
    assert.equal(glCalls.drawTexture.length, 100);
    assert.equal(bufferTransforms.length, 200);
});

test("WebGLRenderTarget.dispose and WebGLRenderer pool eviction release GL resources", async () => {
    const { Egret, Web } = await loadEgretEngine();
    const { fakeGl, glCalls } = createMockWebGLBuffer(Egret);

    const tex = { id : 99, [Egret.DefinitionHelper.glContext] : fakeGl };
    const fb = { id : "fb-1" };
    const rb = { id : "rb-1" };
    const target = new Web.WebGLRenderTarget(fakeGl, 100, 100);
    target.texture = tex;
    target.frameBuffer = fb;
    target.stencilBuffer = rb;

    target.dispose();
    assert.deepEqual(glCalls.deleteTexture, [tex]);
    assert.deepEqual(glCalls.deleteFramebuffer, [fb]);
    assert.deepEqual(glCalls.deleteRenderbuffer, [rb]);
    assert.equal(target.texture, null);
    assert.equal(target.frameBuffer, null);
    assert.equal(target.stencilBuffer, null);

    target.dispose();
    assert.equal(glCalls.deleteTexture.length, 1);

    const renderer = new Web.WebGLRenderer();
    const disposedTargets = [];
    const pool = [];
    const noop = () => {};
    for (let i = 0; i < 8; i++) {
        pool.push({
            resize           : noop,
            rootRenderTarget : {
                dispose : () => {
                    disposedTargets.push(i);
                },
            },
        });
    }
    Web.WebGLRenderer.rendererBufferPool.length = 0;
    Web.WebGLRenderer.rendererBufferPool.push(...pool);

    const noopBuffer = {
        $drawCalls     : 0,
        globalMatrix   : new Egret.Matrix(),
        transform      : noop,
        onRenderFinish : noop,
        context        : {
            pushBuffer : noop,
            popBuffer  : noop,
            $drawWebGL : noop,
        },
    };
    const displayObject = new Egret.DisplayObject();
    renderer.render(displayObject, noopBuffer, new Egret.Matrix());

    assert.equal(Web.WebGLRenderer.rendererBufferPool.length, 6);
    assert.deepEqual(disposedTargets, [7, 6]);
    Web.WebGLRenderer.rendererBufferPool.length = 0;
});

test("TextField.$onRemoveFromStage cleans both textNode and $graphicsNode", async () => {
    const { Egret, Sys, Web } = await loadEgretEngine();
    Egret.Capabilities.renderMode = "webgl";
    Sys.RenderHelper.canvasHitTestBuffer = new Web.CanvasRenderBuffer(3, 3);

    const deletedTextures = [];
    const fakeGl = {
        deleteTexture : (tex) => {
            deletedTextures.push(tex);
        },
    };

    const tf = new Egret.TextField();
    tf.text = "Underlined";
    tf.border = true;
    tf.fillBackground([0, 10, 40, 0xffffff]);

    const tex1 = { id : "textTex", [Egret.DefinitionHelper.glContext] : fakeGl };
    const tex2 = { id : "gfxTex", [Egret.DefinitionHelper.glContext] : fakeGl };
    tf.textNode.$texture = tex1;
    tf.$graphicsNode.$texture = tex2;

    tf.$onRemoveFromStage();

    assert.deepEqual(deletedTextures, [tex1, tex2]);
    assert.equal(tf.textNode.$texture, null);
    assert.equal(tf.$graphicsNode.$texture, null);
});
