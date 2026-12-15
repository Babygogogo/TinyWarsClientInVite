import type { CSSProperties, ReactNode } from "react";
import userAvatarSheet from "../../assets/resource/assets/texture/common/userAvatar.json";
import userAvatarImg from "../../assets/resource/assets/texture/common/userAvatar.webp";
import coHeadSheet from "../../assets/resource/assets/texture/co/coHead.json";
import coHeadImg from "../../assets/resource/assets/texture/co/coHead.webp";
import coBust0001Sheet from "../../assets/resource/assets/texture/co/coBust0001.json";
import coBust0001Img from "../../assets/resource/assets/texture/co/coBust0001.webp";
import coBust0002Sheet from "../../assets/resource/assets/texture/co/coBust0002.json";
import coBust0002Img from "../../assets/resource/assets/texture/co/coBust0002.webp";
import coBust0004Sheet from "../../assets/resource/assets/texture/co/coBust0004.json";
import coBust0004Img from "../../assets/resource/assets/texture/co/coBust0004.webp";
import medalSheet from "../../assets/resource/assets/texture/common/medal.json";
import medalImg from "../../assets/resource/assets/texture/common/medal.webp";
import tutorialSheet from "../../assets/resource/assets/texture/common/tutorial.json";
import tutorialImg from "../../assets/resource/assets/texture/common/tutorial.webp";

interface SpriteFrame {
    x       : number;
    y       : number;
    w       : number;
    h       : number;
    offX?   : number;
    offY?   : number;
    sourceW?: number;
    sourceH?: number;
}

interface SpriteAtlas {
    frames : Record<string, SpriteFrame>;
    meta   : {
        sheetsize : string;
    };
}

interface LoadedAtlas {
    imgUrl  : string;
    atlas   : SpriteAtlas;
    sheetW  : number;
    sheetH  : number;
}

function parseAtlas(imgUrl: string, atlas: SpriteAtlas): LoadedAtlas {
    const [wStr, hStr] = atlas.meta.sheetsize.split("x");
    return {
        imgUrl : imgUrl,
        atlas  : atlas,
        sheetW : Number(wStr),
        sheetH : Number(hStr),
    };
}

const ATLASES: Record<SpriteAtlasId, LoadedAtlas> = {
    userAvatar : parseAtlas(userAvatarImg, userAvatarSheet as unknown as SpriteAtlas),
    coHead     : parseAtlas(coHeadImg, coHeadSheet as unknown as SpriteAtlas),
    coBust0001 : parseAtlas(coBust0001Img, coBust0001Sheet as unknown as SpriteAtlas),
    coBust0002 : parseAtlas(coBust0002Img, coBust0002Sheet as unknown as SpriteAtlas),
    coBust0004 : parseAtlas(coBust0004Img, coBust0004Sheet as unknown as SpriteAtlas),
    medal      : parseAtlas(medalImg, medalSheet as unknown as SpriteAtlas),
    tutorial   : parseAtlas(tutorialImg, tutorialSheet as unknown as SpriteAtlas),
};

export type SpriteAtlasId = "userAvatar" | "coHead" | "coBust0001" | "coBust0002" | "coBust0004" | "medal" | "tutorial";

export interface SpriteImageProps {
    atlas       : SpriteAtlasId;
    frameKey    : string;
    size?       : number;
    width?      : number;
    height?     : number;
    className?  : string;
    style?      : CSSProperties;
    alt?        : string;
}

export function SpriteImage({
    atlas,
    frameKey,
    size,
    width,
    height,
    className = "",
    style,
    alt,
}: SpriteImageProps): ReactNode {
    const loaded    = ATLASES[atlas];
    const frame     = loaded.atlas.frames[frameKey];
    if (!frame) {
        return (
            <div
                className={`inline-flex items-center justify-center text-[10px] font-mono ${className}`}
                style={{
                    width      : width ?? size ?? 48,
                    height     : height ?? size ?? 48,
                    background : "var(--tw-bg-subtle)",
                    color      : "var(--tw-text-muted)",
                    ...style,
                }}
            >
                {frameKey}
            </div>
        );
    }

    const sourceW   = frame.sourceW ?? frame.w;
    const sourceH   = frame.sourceH ?? frame.h;
    const offX      = frame.offX ?? 0;
    const offY      = frame.offY ?? 0;

    const targetW   = width ?? size ?? sourceW;
    const targetH   = height ?? (size != null ? Math.round((size * sourceH) / sourceW) : sourceH);
    const scale     = Math.min(targetW / sourceW, targetH / sourceH);
    const drawW     = sourceW * scale;
    const drawH     = sourceH * scale;

    return (
        <div
            role={alt ? "img" : undefined}
            aria-label={alt}
            className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden select-none ${className}`}
            style={{
                width  : targetW,
                height : targetH,
                ...style,
            }}
        >
            <div
                style={{
                    position : "relative",
                    width    : drawW,
                    height   : drawH,
                    flexShrink : 0,
                }}
            >
                <div
                    style={{
                        position        : "absolute",
                        left            : 0,
                        top             : 0,
                        width           : sourceW,
                        height          : sourceH,
                        transform       : `scale(${scale})`,
                        transformOrigin : "top left",
                    }}
                >
                    <div
                        style={{
                            position           : "absolute",
                            left               : offX,
                            top                : offY,
                            width              : frame.w,
                            height             : frame.h,
                            backgroundImage    : `url(${loaded.imgUrl})`,
                            backgroundRepeat   : "no-repeat",
                            backgroundSize     : `${loaded.sheetW}px ${loaded.sheetH}px`,
                            backgroundPosition : `-${frame.x}px -${frame.y}px`,
                        }}
                    />
                </div>
            </div>
        </div>
    );
}
